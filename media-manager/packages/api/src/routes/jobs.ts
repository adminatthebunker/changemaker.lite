import { FastifyInstance } from 'fastify';
import { spawn, ChildProcess } from 'child_process';
import { existsSync } from 'fs';
import { readdir, stat } from 'fs/promises';
import { join, resolve, sep } from 'path';
import { db, schema } from '../db/index.js';
import { eq, desc, and, ne, asc, isNull, inArray } from 'drizzle-orm';
import { scanLibrary, scanCompilations } from '../services/scanner.js';
import { getVideoMetadata, generateThumbnail } from '../services/ffprobe.js';
import { createCompilation, CompilationParams, CompilationProgress } from '../services/compilation.js';
import type { JobType, ReencodeParams, ClipCountParams, ClipSetsParams, DurationOverlayParams, CreatorParams, GenerateGifParams, FetchParams, DigestParams, DigestGenerateParams, ClipGenerateParams, TagGenerationContentType, TagGenerationOptions } from '../db/schema.js';
import { adminMiddleware } from '../middleware/auth.js';
import { jobQueueManager } from '../services/jobQueueManager.js';
import { setExecuteJobFn as setAutoScanExecuteJobFn } from '../services/autoScanScheduler.js';
import { setExecuteJobFn as setFileWatcherExecuteJobFn } from '../services/fileWatcher.js';
import { ensureContainerRunning } from '../services/containerManager.js';

// Input sanitization for shell command parameters
function sanitizeEnvValue(value: string): string {
  // Whitelist: only allow alphanumeric, underscores, hyphens, colons, dots, slashes
  return value.replace(/[^a-zA-Z0-9_:.\-\/]/g, '');
}

function sanitizeEnvArray(values: unknown): string {
  if (!Array.isArray(values)) return '';
  return values
    .filter((v): v is string => typeof v === 'string')
    .map(sanitizeEnvValue)
    .join(':');
}

/**
 * Sanitize and validate a URL for safe shell usage.
 * Returns the URL if valid, or null if the URL is invalid or contains shell metacharacters.
 * This prevents command injection via URLs like "$(whoami)" or "; rm -rf /".
 */
function sanitizeUrl(url: string): string | null {
  if (!url || typeof url !== 'string') {
    return null;
  }

  // Trim whitespace
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  // Validate URL structure - must be valid HTTP(S) URL
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return null;
    }
  } catch {
    return null;
  }

  // Reject any shell metacharacters that could enable command injection
  // This includes: backticks, $, semicolons, pipes, ampersands, redirects,
  // parentheses, braces, brackets, backslashes, exclamation marks, hash
  if (/[`$;|&<>(){}[\]\\!#]/.test(trimmed)) {
    return null;
  }

  return trimmed;
}

// Allowed base paths for file operations (prevents path traversal)
const ALLOWED_BASE_PATHS = [
  process.env.SOURCE_LIBRARY || '/media/local/studios',
  process.env.GIFS_PATH || '/media/local/gifs',
  process.env.PRIVATE_PATH || '/media/local/private',
  process.env.INBOX_PATH || '/media/local/inbox',
  process.env.PUBLIC_DIR || '/media/public/curated',
  process.env.PLAYBACK_PATH || '/media/playback',
  process.env.COMPILATIONS_PATH || '/media/compilations',
  process.env.VIDEOS_PATH || '/media/videos',
  process.env.QUICKIES_PATH || '/media/quickies',
  '/media/local',
  '/media/public',
  '/media',
];

// Validate file path is within allowed directories
function sanitizeFilePath(value: string): string | null {
  if (!value) return null;
  const resolved = resolve(value);
  // Check if path is within any allowed base path
  for (const basePath of ALLOWED_BASE_PATHS) {
    const resolvedBase = resolve(basePath);
    if (resolved.startsWith(resolvedBase + sep) || resolved === resolvedBase) {
      return resolved;
    }
  }
  return null;
}

// Public media paths
const PUBLIC_DIR = process.env.PUBLIC_DIR || '/media/public/curated';
const PLAYBACK_PATH = process.env.PLAYBACK_PATH || '/media/playback';
const COMPILATIONS_PATH = process.env.COMPILATIONS_PATH || '/media/compilations';
const VIDEOS_PATH = process.env.VIDEOS_PATH || '/media/videos';
const QUICKIES_PATH = process.env.QUICKIES_PATH || '/media/quickies';
const THUMBNAILS_DIR = process.env.DATA_DIR
  ? join(process.env.DATA_DIR, 'thumbnails')
  : '/app/data/thumbnails';

type MediaCategory = 'compilations' | 'curated' | 'playback' | 'videos' | 'quickies';

const CATEGORY_PATHS: Record<MediaCategory, string> = {
  curated: PUBLIC_DIR,
  playback: PLAYBACK_PATH,
  compilations: COMPILATIONS_PATH,
  videos: VIDEOS_PATH,
  quickies: QUICKIES_PATH,
};

// Store for active job streams (job ID -> subscribers)
export const jobSubscribers = new Map<number, Set<(data: string) => void>>();

// Store for in-memory logs of active jobs (job ID -> accumulated log)
export const jobLogs = new Map<number, string>();

// Store for active job processes (job ID -> child process)
// Exported for use by other routes (e.g., digests.ts) that need to cancel jobs
export const activeJobProcesses = new Map<number, ChildProcess>();

// Scripts path from environment
const SCRIPTS_PATH = process.env.SCRIPTS_PATH || '/app/scripts';

// Script configuration map
interface ScriptConfig {
  script: string;
  buildArgs: (params: Record<string, unknown>) => string[];
  buildEnv?: (params: Record<string, unknown>) => Record<string, string>;
}

const SCRIPT_CONFIGS: Record<string, ScriptConfig> = {
  organize_studio: {
    script: 'organize_by_studio.sh',
    buildArgs: () => [],
  },
  reencode_streaming: {
    script: 'reencode_for_streaming.sh',
    buildArgs: (params: Record<string, unknown>) => {
      const args: string[] = [];
      const p = params as ReencodeParams;
      if (p.dryRun) args.push('--dry-run');
      if (p.forceCpu) args.push('--cpu');
      if (p.debug) args.push('--debug');
      if (p.skipHevc !== false) args.push('--skip-hevc');
      if (p.forceAll) args.push('--force-all');
      if (p.targetDir) {
        const sanitizedDir = sanitizeFilePath(String(p.targetDir));
        if (!sanitizedDir) {
          throw new Error('Invalid target directory: path must be within allowed directories');
        }
        args.push('--dir', sanitizedDir);
      }
      if (p.singleFile) {
        const sanitizedFile = sanitizeFilePath(String(p.singleFile));
        if (!sanitizedFile) {
          throw new Error('Invalid single file path: path must be within allowed directories');
        }
        args.push('--single', sanitizedFile);
      }
      return args;
    },
  },
  compile_random: {
    script: 'create_random_compilation.sh',
    buildArgs: () => [],
    buildEnv: (params: Record<string, unknown>) => {
      const p = params as ClipCountParams;
      const clipCount = Math.max(1, Math.min(10000, parseInt(String(p.clipCount)) || 100));
      return {
        NUM_CLIPS: String(clipCount),
        EXCLUDED_DIRS: sanitizeEnvArray(p.excludedDirs),
      };
    },
  },
  compile_quad: {
    script: 'create_quad_compilation.sh',
    buildArgs: () => [],
    buildEnv: (params: Record<string, unknown>) => {
      const p = params as DurationOverlayParams;
      const duration = Math.max(60, Math.min(36000, parseInt(String(p.duration)) || 60));
      return {
        TARGET_DURATION: String(duration * 60),
        OVERLAY_SOURCE: sanitizeEnvValue(String(p.overlaySource || '')),
        EXCLUDED_DIRS: sanitizeEnvArray(p.excludedDirs),
      };
    },
  },
  compile_quad_horizontal: {
    script: 'create_quad_horizontal_compilation.sh',
    buildArgs: () => [],
    buildEnv: (params: Record<string, unknown>) => {
      const p = params as ClipSetsParams;
      const clipSets = Math.max(1, Math.min(10000, parseInt(String(p.clipSets)) || 100));
      return {
        NUM_SETS: String(clipSets),
        EXCLUDED_DIRS: sanitizeEnvArray(p.excludedDirs),
      };
    },
  },
  compile_triple_vertical: {
    script: 'create_triple_vertical_compilation.sh',
    buildArgs: () => [],
    buildEnv: (params: Record<string, unknown>) => {
      const p = params as ClipSetsParams;
      const clipSets = Math.max(1, Math.min(10000, parseInt(String(p.clipSets)) || 100));
      return {
        NUM_SETS: String(clipSets),
        EXCLUDED_DIRS: sanitizeEnvArray(p.excludedDirs),
      };
    },
  },
  compile_mega: {
    script: 'create_mega_compilation.sh',
    buildArgs: () => [],
    buildEnv: (params: Record<string, unknown>) => {
      const p = params as DurationOverlayParams;
      const duration = Math.max(60, Math.min(36000, parseInt(String(p.duration)) || 60));
      return {
        TARGET_DURATION: String(duration * 60),
        OVERLAY_SOURCE: sanitizeEnvValue(String(p.overlaySource || '')),
        EXCLUDED_DIRS: sanitizeEnvArray(p.excludedDirs),
      };
    },
  },
  compile_gif: {
    script: 'create_gif_compilations.sh',
    buildArgs: () => [],
    buildEnv: (params: Record<string, unknown>) => {
      const p = params as CreatorParams;
      return {
        CREATOR_SELECTION: p.creator === 'all' ? 'all' : sanitizeEnvValue(String(p.creator || '')),
        EXCLUDED_DIRS: sanitizeEnvArray(p.excludedDirs),
      };
    },
  },
  generate_gif: {
    script: 'generate_gifs_from_video.sh',
    buildArgs: () => [],
    buildEnv: (params: Record<string, unknown>) => {
      const p = params as GenerateGifParams;
      const sanitizedPath = p.videoPath ? sanitizeFilePath(String(p.videoPath)) : null;
      if (p.videoPath && !sanitizedPath) {
        throw new Error('Invalid video path: path must be within allowed directories');
      }
      return {
        SOURCE_VIDEO: sanitizedPath || '',
        SEGMENT_DURATION: String(p.segmentDuration || 59),
      };
    },
  },
  fetch: {
    script: 'fetch_content.sh',
    buildArgs: () => [],
    buildEnv: (params: Record<string, unknown>) => {
      const p = params as FetchParams;

      // Sanitize all URLs to prevent command injection
      const rawUrls = p.urls || [];
      const sanitizedUrls = rawUrls
        .map((url) => sanitizeUrl(String(url)))
        .filter((url): url is string => url !== null);

      if (sanitizedUrls.length === 0) {
        throw new Error('No valid URLs provided. URLs must be valid HTTP(S) URLs without shell metacharacters.');
      }

      // Log if some URLs were rejected
      if (sanitizedUrls.length < rawUrls.length) {
        console.warn(
          `[fetch job] Rejected ${rawUrls.length - sanitizedUrls.length} invalid URLs out of ${rawUrls.length}`
        );
      }

      return {
        FETCH_URLS: sanitizedUrls.join('\n'),
        FETCH_MODE: p.mode || 'single',
      };
    },
  },
};

export async function jobsRoutes(fastify: FastifyInstance) {
  // Apply admin authentication to all job routes
  fastify.addHook('preHandler', adminMiddleware);

  // Register executeJob function with queue manager (avoids circular imports)
  jobQueueManager.setExecuteJobFn(executeJob);

  // Register executeJob function with auto-scan scheduler (avoids circular imports)
  setAutoScanExecuteJobFn(executeJob);

  // Register executeJob function with file watcher (avoids circular imports)
  setFileWatcherExecuteJobFn(executeJob);

  // Sync queue manager state from database on startup
  await jobQueueManager.syncFromDatabase();

  // Get queue status (GPU/resource utilization)
  fastify.get('/queue-status', async () => {
    return jobQueueManager.getQueueStatus();
  });

  // Resync queue state from database (recovery endpoint)
  fastify.post('/queue-resync', async () => {
    await jobQueueManager.resync();
    return { success: true, message: 'Queue state resynced from database' };
  });

  // List jobs
  fastify.get('/', async (request) => {
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(parseInt(query.limit || '20'), 100);
    const offset = parseInt(query.offset || '0');

    const jobs = await db.select()
      .from(schema.jobs)
      .orderBy(desc(schema.jobs.createdAt))
      .limit(limit)
      .offset(offset);

    return { data: jobs, limit, offset };
  });

  // Get job by ID
  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const job = await db.query.jobs.findFirst({
      where: eq(schema.jobs.id, parseInt(id)),
    });

    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    return job;
  });

  // Delete all completed jobs
  fastify.delete('/completed', async () => {
    const completedJobs = await db.select({ id: schema.jobs.id })
      .from(schema.jobs)
      .where(eq(schema.jobs.status, 'completed'));

    const jobIds = completedJobs.map(j => j.id);

    if (jobIds.length > 0) {
      await db.delete(schema.jobs)
        .where(eq(schema.jobs.status, 'completed'));

      // Clean up in-memory data for all deleted jobs
      for (const jobId of jobIds) {
        jobLogs.delete(jobId);
        jobSubscribers.delete(jobId);
      }
    }

    return { success: true, deleted: jobIds.length };
  });

  // Delete job by ID
  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = request.query as { force?: string };
    const jobId = parseInt(id);
    const forceDelete = query.force === 'true';

    const job = await db.query.jobs.findFirst({
      where: eq(schema.jobs.id, jobId),
    });

    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    // For running jobs, require force flag or cancel first
    if (job.status === 'running') {
      if (!forceDelete) {
        return reply.status(400).send({ error: 'Cannot delete a running job. Use force=true or cancel the job first.' });
      }
      // Force delete: kill process if active
      const process = activeJobProcesses.get(jobId);
      if (process) {
        process.kill('SIGKILL');
        activeJobProcesses.delete(jobId);
      }
    }

    // Release queue manager resources BEFORE deleting from DB
    // (onJobComplete needs to read the job to know its resource category)
    if ((job.status === 'running' || job.status === 'queued') && !jobQueueManager.isDisabled()) {
      await jobQueueManager.onJobComplete(jobId);
    }

    await db.delete(schema.jobs).where(eq(schema.jobs.id, jobId));

    // Clean up any in-memory data
    jobLogs.delete(jobId);
    jobSubscribers.delete(jobId);

    return { success: true };
  });

  // Cancel a running job
  fastify.post('/:id/cancel', async (request, reply) => {
    const { id } = request.params as { id: string };
    const jobId = parseInt(id);

    const job = await db.query.jobs.findFirst({
      where: eq(schema.jobs.id, jobId),
    });

    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    if (job.status !== 'running' && job.status !== 'pending' && job.status !== 'queued') {
      return reply.status(400).send({ error: 'Can only cancel running, pending, or queued jobs' });
    }

    // Kill the process if active (for running jobs)
    const process = activeJobProcesses.get(jobId);
    if (process) {
      process.kill('SIGTERM');
      // Give it a moment, then force kill if still running
      setTimeout(() => {
        try {
          process.kill('SIGKILL');
        } catch {
          // Process already dead
        }
      }, 2000);
      activeJobProcesses.delete(jobId);
    }

    // Append cancellation message to log
    const currentLog = jobLogs.get(jobId) || job.log || '';
    const finalLog = currentLog + '\n\n=== JOB CANCELLED BY USER ===\n';

    // Update job status
    await db.update(schema.jobs)
      .set({
        status: 'cancelled',
        completedAt: new Date(),
        log: finalLog,
        queuePosition: null,
        waitingReason: null,
      })
      .where(eq(schema.jobs.id, jobId));

    // Release queue manager resources (for running or queued jobs)
    if ((job.status === 'running' || job.status === 'queued') && !jobQueueManager.isDisabled()) {
      await jobQueueManager.onJobComplete(jobId);
    }

    // Notify subscribers
    notifySubscribers(jobId, { type: 'log', data: '\n=== JOB CANCELLED BY USER ===' });
    notifySubscribers(jobId, { type: 'status', status: 'cancelled' });

    // Clean up in-memory data
    jobLogs.delete(jobId);

    return { success: true, message: 'Job cancelled' };
  });

  // Create new job
  fastify.post('/', async (request, reply) => {
    const body = request.body as { type: JobType; params?: Record<string, unknown> };

    if (!body.type) {
      return reply.status(400).send({ error: 'Job type is required' });
    }

    // Validate job type
    const validTypes: JobType[] = [
      'scan', 'public_scan', 'compilation', 'organize',
      'organize_studio', 'reencode_streaming',
      'compile_random', 'compile_quad', 'compile_quad_horizontal',
      'compile_triple_vertical', 'compile_mega', 'compile_gif',
      'generate_gif', 'fetch', 'tag_generation'
    ];

    if (!validTypes.includes(body.type)) {
      return reply.status(400).send({ error: `Invalid job type: ${body.type}` });
    }

    const [job] = await db.insert(schema.jobs).values({
      type: body.type,
      status: 'pending',
      params: body.params,
      createdAt: new Date(),
    }).returning();

    // Enqueue the job (queue manager handles resource scheduling)
    if (jobQueueManager.isDisabled()) {
      // Fallback: immediate execution (legacy behavior)
      setImmediate(() => executeJob(job.id));
    } else {
      await jobQueueManager.enqueue(job.id);
    }

    return { id: job.id, status: job.status };
  });

  // SSE stream for job logs
  fastify.get('/:id/stream', async (request, reply) => {
    const { id } = request.params as { id: string };
    const jobId = parseInt(id);

    const job = await db.query.jobs.findFirst({
      where: eq(schema.jobs.id, jobId),
    });

    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    // Set up SSE headers
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });

    // Send existing log - check in-memory buffer first (for running jobs), then database
    // Use 'existing_log' type so frontend can replace rather than append
    const existingLog = jobLogs.get(jobId) || job.log;
    if (existingLog) {
      reply.raw.write(`data: ${JSON.stringify({ type: 'existing_log', data: existingLog })}\n\n`);
    }

    // If job is already done, send completion and close
    if (job.status === 'completed' || job.status === 'failed') {
      reply.raw.write(`data: ${JSON.stringify({ type: 'status', status: job.status })}\n\n`);
      reply.raw.end();
      return;
    }

    // Subscribe to updates
    const subscriber = (data: string) => {
      try {
        reply.raw.write(`data: ${data}\n\n`);
      } catch {
        // Connection may have been closed, clean up
        cleanup();
      }
    };

    if (!jobSubscribers.has(jobId)) {
      jobSubscribers.set(jobId, new Set());
    }
    jobSubscribers.get(jobId)!.add(subscriber);

    // Cleanup function to remove subscriber and close connection
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      jobSubscribers.get(jobId)?.delete(subscriber);
      if (jobSubscribers.get(jobId)?.size === 0) {
        jobSubscribers.delete(jobId);
      }
      clearTimeout(timeoutId);
    };

    // Clean up on disconnect
    request.raw.on('close', cleanup);
    request.raw.on('error', cleanup);

    // Safety timeout: close connection after 2 hours of inactivity
    // Jobs taking longer than this are likely stale
    const SSE_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours
    const timeoutId = setTimeout(() => {
      cleanup();
      try {
        reply.raw.end();
      } catch {
        // Already closed
      }
    }, SSE_TIMEOUT_MS);
  });
}

/**
 * Cancel a job by ID - exported for use by other routes (e.g., digests.ts)
 * Handles process termination, status update, queue release, and SSE notification
 */
export async function cancelJobById(jobId: number): Promise<{ success: boolean; error?: string }> {
  const job = await db.query.jobs.findFirst({
    where: eq(schema.jobs.id, jobId),
  });

  if (!job) {
    return { success: false, error: 'Job not found' };
  }

  if (!['running', 'pending', 'queued'].includes(job.status)) {
    return { success: false, error: 'Job not in cancellable state' };
  }

  // Kill the process if active (for running jobs)
  const process = activeJobProcesses.get(jobId);
  if (process) {
    process.kill('SIGTERM');
    // Give it a moment, then force kill if still running
    setTimeout(() => {
      try {
        process.kill('SIGKILL');
      } catch {
        // Process already dead
      }
    }, 2000);
    activeJobProcesses.delete(jobId);
  }

  // Append cancellation message to log
  const currentLog = jobLogs.get(jobId) || job.log || '';
  const finalLog = currentLog + '\n\n=== JOB CANCELLED BY USER ===\n';

  // Update job status
  await db.update(schema.jobs)
    .set({
      status: 'cancelled',
      completedAt: new Date(),
      log: finalLog,
      queuePosition: null,
      waitingReason: null,
    })
    .where(eq(schema.jobs.id, jobId));

  // Release queue manager resources (for running or queued jobs)
  if ((job.status === 'running' || job.status === 'queued') && !jobQueueManager.isDisabled()) {
    await jobQueueManager.onJobComplete(jobId);
  }

  // Notify subscribers
  notifySubscribers(jobId, { type: 'log', data: '\n=== JOB CANCELLED BY USER ===' });
  notifySubscribers(jobId, { type: 'status', status: 'cancelled' });

  // Clean up in-memory data
  jobLogs.delete(jobId);

  return { success: true };
}

/**
 * Check if auto-organize should be triggered after a clip job completes.
 * Waits until ALL clip_extract_only and clip_generate jobs for this digest
 * are completed before triggering, and prevents duplicate triggers.
 */
async function checkAutoOrganizeTrigger(digestId: number, appendLog: (msg: string) => void) {
  try {
    // Check if auto-organize is enabled
    const autoOrganizeSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'auto_organize_enabled'),
    });

    if (autoOrganizeSetting?.value !== 'true') return;

    // Find all clip_extract_only and clip_generate jobs for this digest
    const clipJobTypes: Array<'clip_extract_only' | 'clip_generate'> = ['clip_extract_only', 'clip_generate'];
    const allClipJobs = await db.query.jobs.findMany({
      where: inArray(schema.jobs.type, clipJobTypes),
    });

    // Filter to jobs for this digestId by checking params
    const digestClipJobs = allClipJobs.filter((j) => {
      const params = j.params as { digestId?: number } | null;
      return params?.digestId === digestId;
    });

    if (digestClipJobs.length === 0) return;

    // Check if all are completed
    const allCompleted = digestClipJobs.every((j) => j.status === 'completed');
    if (!allCompleted) {
      appendLog(`[Auto-Organize] Waiting for other clip jobs to complete for digest ${digestId}`);
      return;
    }

    // Check if an auto_organize_publish job already exists for this digest
    const existingAutoJobs = await db.query.jobs.findMany({
      where: eq(schema.jobs.type, 'auto_organize_publish'),
    });

    const alreadyExists = existingAutoJobs.some((j) => {
      const params = j.params as { digestId?: number } | null;
      if (params?.digestId !== digestId) return false;
      if (j.status === 'pending' || j.status === 'running') return true;
      // Also consider recently completed jobs to prevent duplicates from race conditions
      if (j.status === 'completed' && j.completedAt) {
        const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
        return new Date(j.completedAt) > fiveMinAgo;
      }
      return false;
    });

    if (alreadyExists) {
      appendLog(`[Auto-Organize] Auto-organize job already exists for digest ${digestId}, skipping`);
      return;
    }

    // Create and enqueue auto_organize_publish job
    appendLog(`[Auto-Organize] All clip jobs complete for digest ${digestId}, triggering auto organize & publish`);

    const [autoJob] = await db.insert(schema.jobs).values({
      type: 'auto_organize_publish',
      status: 'pending',
      params: { digestId },
      createdAt: new Date(),
    }).returning();

    if (jobQueueManager.isDisabled()) {
      setImmediate(() => executeJob(autoJob.id));
    } else {
      await jobQueueManager.enqueue(autoJob.id);
    }

    appendLog(`[Auto-Organize] Created auto_organize_publish job #${autoJob.id}`);
  } catch (err) {
    console.error('[Auto-Organize] Error checking auto-organize trigger:', err);
    appendLog(`[Auto-Organize] Error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function executeJob(jobId: number) {
  const job = await db.query.jobs.findFirst({
    where: eq(schema.jobs.id, jobId),
  });

  if (!job) return;

  // Update job to running
  await db.update(schema.jobs)
    .set({ status: 'running', startedAt: new Date() })
    .where(eq(schema.jobs.id, jobId));

  notifySubscribers(jobId, { type: 'status', status: 'running' });

  // Initialize in-memory log buffer
  jobLogs.set(jobId, '');

  // Helper to append log and notify subscribers
  const appendLog = (message: string) => {
    const currentLog = jobLogs.get(jobId) || '';
    jobLogs.set(jobId, currentLog + message + '\n');
    notifySubscribers(jobId, { type: 'log', data: message });
  };

  try {
    switch (job.type) {
      case 'scan':
        await executeScanJob(jobId, appendLog);
        break;

      case 'public_scan':
        await executePublicScanJob(jobId, appendLog);
        break;

      case 'organize':
        await executeShellScript(jobId, '../organize_by_studio.sh', [], appendLog);
        break;

      case 'compilation':
        await executeCompilationJob(jobId, job.params as CompilationParams | null, (message, progress) => {
          appendLog(message);
          if (progress !== undefined) {
            db.update(schema.jobs)
              .set({ progress })
              .where(eq(schema.jobs.id, jobId))
              .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
            notifySubscribers(jobId, { type: 'progress', progress });
          }
        });
        break;

      // Script-based jobs
      case 'organize_studio':
      case 'reencode_streaming':
      case 'compile_random':
      case 'compile_quad':
      case 'compile_quad_horizontal':
      case 'compile_triple_vertical':
      case 'compile_mega':
      case 'compile_gif':
      case 'generate_gif':
      case 'fetch': {
        const config = SCRIPT_CONFIGS[job.type];
        if (!config) throw new Error(`Unknown job type: ${job.type}`);

        const scriptPath = join(SCRIPTS_PATH, config.script);
        const args = config.buildArgs(job.params || {});
        const additionalEnv = config.buildEnv?.(job.params || {}) || {};

        await executeShellScriptWithEnv(
          jobId,
          scriptPath,
          args,
          appendLog,
          additionalEnv
        );
        break;
      }

      // Digest analysis jobs (v2 segment pipeline)
      case 'digest': {
        const params = job.params as DigestParams;
        appendLog(`Starting segment pipeline for video ${params.videoId}...`);
        appendLog(`Pipeline v2: Frame extraction → Scene detection → JoyTag timeline → Face detection → Transcription → Segmenting → Sequencing`);

        const { executeDigestWithMode } = await import('../services/digest/index.js');
        const { notifyDigestSubscribers } = await import('./digests.js');

        // Execute v2 segment pipeline with jobId for cancellation support
        await executeDigestWithMode(params.digestId, (progress) => {
          appendLog(`[${progress.stage}] ${progress.message}`);

          // Update job progress
          db.update(schema.jobs)
            .set({ progress: progress.percent })
            .where(eq(schema.jobs.id, jobId))
            .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
          notifySubscribers(jobId, { type: 'progress', progress: progress.percent });

          // Also notify digest-specific subscribers
          notifyDigestSubscribers(params.digestId, {
            type: 'progress',
            stage: progress.stage,
            percent: progress.percent,
            message: progress.message,
          });
        }, jobId);  // Pass jobId for cancellation support

        appendLog('Digest analysis complete!');

        // Check if auto-abstract is enabled and trigger clip generation
        try {
          const autoGenSetting = await db.query.appSettings.findFirst({
            where: eq(schema.appSettings.key, 'auto_abstract_enabled'),
          });

          if (autoGenSetting?.value === 'true') {
            const minClipsSetting = await db.query.appSettings.findFirst({
              where: eq(schema.appSettings.key, 'abstract_min_clips'),
            });
            const minClips = parseInt(minClipsSetting?.value || '3');

            // Check if digest has enough selected segments (v2 uses videoSegments table)
            const includedSegments = await db.query.videoSegments.findMany({
              where: and(
                eq(schema.videoSegments.digestId, params.digestId),
                eq(schema.videoSegments.isIncluded, true)
              ),
            });

            const includedClips = includedSegments;

            if (includedClips.length >= minClips) {
              appendLog(`Auto-Abstract: ${includedClips.length} clips found (min: ${minClips}), triggering generation...`);

              // Get default settings
              const defaultCaptionsSetting = await db.query.appSettings.findFirst({
                where: eq(schema.appSettings.key, 'abstract_default_captions'),
              });
              const defaultAdPathSetting = await db.query.appSettings.findFirst({
                where: eq(schema.appSettings.key, 'abstract_default_ad_path'),
              });
              const defaultAdDurationSetting = await db.query.appSettings.findFirst({
                where: eq(schema.appSettings.key, 'abstract_default_ad_duration'),
              });

              const generationOptions = {
                burnCaptions: defaultCaptionsSetting?.value === 'true',
                captionStyle: { position: 'bottom' as const, fontSize: 'medium' as const },
                closingAdImagePath: defaultAdPathSetting?.value || undefined,
                closingAdDuration: parseInt(defaultAdDurationSetting?.value || '5'),
                sequenceOnly: true,  // Use smart sequence (isIncluded), not all clips
              };

              // Create auto-generation job
              const [autoJob] = await db.insert(schema.jobs).values({
                type: 'clip_generate',
                status: 'pending',
                params: {
                  digestId: params.digestId,
                  options: generationOptions,
                },
                createdAt: new Date(),
              }).returning();

              appendLog(`Auto-Abstract: Created job ${autoJob.id} for clip generation`);

              // Enqueue the job (queue manager handles resource scheduling)
              if (jobQueueManager.isDisabled()) {
                setImmediate(() => executeJob(autoJob.id));
              } else {
                await jobQueueManager.enqueue(autoJob.id);
              }
            } else {
              appendLog(`Auto-Abstract: Only ${includedClips.length} clips (min: ${minClips}), skipping auto-generation`);
            }
          }
        } catch (autoErr) {
          appendLog(`Auto-Abstract: Error checking settings: ${autoErr}`);
          // Don't fail the digest job due to auto-abstract errors
        }

        // Check if auto-clip is enabled and trigger clip extraction
        try {
          const autoClipSetting = await db.query.appSettings.findFirst({
            where: eq(schema.appSettings.key, 'auto_clip_enabled'),
          });

          if (autoClipSetting?.value === 'true') {
            // Count segments with includeInClips=true (default for all segments)
            const includedSegments = await db.query.videoSegments.findMany({
              where: and(
                eq(schema.videoSegments.digestId, params.digestId),
                eq(schema.videoSegments.includeInClips, true)
              ),
            });

            if (includedSegments.length >= 1) {
              appendLog(`Auto-Clip: ${includedSegments.length} segments found, triggering clip extraction...`);

              // Check if scene cuts exist for this video
              const sceneCuts = await db.query.videoSceneCuts.findFirst({
                where: eq(schema.videoSceneCuts.videoId, params.videoId),
              });
              const hasScenes = sceneCuts?.cuts && sceneCuts.cuts.length >= 2;
              if (hasScenes) {
                appendLog(`Auto-Clip: Scene cuts found (${sceneCuts.cuts.length} cuts), will also extract scenes`);
              }

              const [autoClipJob] = await db.insert(schema.jobs).values({
                type: 'clip_extract_only',
                status: 'pending',
                params: {
                  digestId: params.digestId,
                  videoId: params.videoId,
                  generateScenes: hasScenes,
                  generateClips: true,
                },
                createdAt: new Date(),
              }).returning();

              appendLog(`Auto-Clip: Created job ${autoClipJob.id} for ${hasScenes ? 'scene + clip' : 'clip'} extraction`);

              if (jobQueueManager.isDisabled()) {
                setImmediate(() => executeJob(autoClipJob.id));
              } else {
                await jobQueueManager.enqueue(autoClipJob.id);
              }
            } else {
              appendLog('Auto-Clip: No segments with includeInClips=true, skipping');
            }
          }
        } catch (autoClipErr) {
          appendLog(`Auto-Clip: Error: ${autoClipErr}`);
          // Don't fail the digest job due to auto-clip errors
        }

        break;
      }

      case 'digest_generate': {
        const params = job.params as DigestGenerateParams;
        appendLog(`Generating ad video from digest ${params.digestId}...`);

        const { generateAdFromSpec } = await import('../services/digest/index.js');

        if (!params.adCutSpec) {
          throw new Error('No ad cut spec provided');
        }

        const outputPath = await generateAdFromSpec(
          params.videoId,
          params.adCutSpec,
          (progress) => {
            appendLog(`[${progress.stage}] ${progress.message}`);
            db.update(schema.jobs)
              .set({ progress: progress.percent })
              .where(eq(schema.jobs.id, jobId))
              .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
          }
        );

        appendLog(`Ad video generated: ${outputPath}`);
        break;
      }

      case 'clip_generate': {
        const params = job.params as ClipGenerateParams;
        appendLog(`Starting clip generation for digest ${params.digestId}...`);

        // Log generation options if present
        if (params.options) {
          appendLog(`Options: burnCaptions=${params.options.burnCaptions}, closingAd=${!!params.options.closingAdImagePath}`);
        }

        const { executeGeneration } = await import('../services/clipGenerator.js');

        const result = await executeGeneration(params.digestId, (progress) => {
          appendLog(`[${progress.stage}] ${progress.message}`);
          db.update(schema.jobs)
            .set({ progress: progress.percent })
            .where(eq(schema.jobs.id, jobId))
            .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
          notifySubscribers(jobId, { type: 'progress', progress: progress.percent });
        }, params.options);

        if (result.compilation) {
          appendLog(`Compilation created: ${result.compilation.filename}`);
          if (result.compilation.hasCaptions) {
            appendLog(`  - Captions: enabled`);
          }
          if (result.compilation.hasClosingAd) {
            appendLog(`  - Closing ad frame: enabled`);
          }
        }
        appendLog(`Extracted ${result.clips.length} clips`);
        for (const clip of result.clips) {
          appendLog(`  - Clip: ${clip.clipPath}${clip.gifPath ? ' (GIF)' : ''}`);
        }

        break;
      }

      case 'scene_extract': {
        const params = job.params as import('../db/schema.js').SceneExtractParams;
        appendLog(`Starting scene extraction for digest ${params.digestId}...`);

        const { extractScenes } = await import('../services/sceneExtractor.js');

        const sceneResult = await extractScenes(params.digestId, (progress) => {
          appendLog(`[${progress.stage}] ${progress.message}`);
          db.update(schema.jobs)
            .set({ progress: progress.percent })
            .where(eq(schema.jobs.id, jobId))
            .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
          notifySubscribers(jobId, { type: 'progress', progress: progress.percent });
        }, { sceneIds: params.sceneIds });

        appendLog(`Extracted ${sceneResult.scenes.length} scenes to ${sceneResult.folderPath}`);
        for (const scene of sceneResult.scenes) {
          appendLog(`  - Scene ${scene.sceneNumber}: ${scene.outputPath}`);
        }
        break;
      }

      case 'clip_extract_only': {
        const params = job.params as import('../db/schema.js').ClipExtractOnlyParams;
        appendLog(`Starting clip-only extraction for digest ${params.digestId}...`);

        // Handle combined scene + clip extraction if both flags are set
        if (params.generateScenes) {
          appendLog(`Also extracting scenes...`);
          const { extractScenes } = await import('../services/sceneExtractor.js');

          const sceneResult = await extractScenes(params.digestId, (progress) => {
            appendLog(`[scenes][${progress.stage}] ${progress.message}`);
            // Use half progress for scenes
            const adjustedPercent = Math.floor(progress.percent / 2);
            db.update(schema.jobs)
              .set({ progress: adjustedPercent })
              .where(eq(schema.jobs.id, jobId))
              .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
            notifySubscribers(jobId, { type: 'progress', progress: adjustedPercent });
          });

          appendLog(`Extracted ${sceneResult.scenes.length} scenes to ${sceneResult.folderPath}`);
        }

        if (params.generateClips !== false) {
          const { extractClipsOnly } = await import('../services/clipGenerator.js');

          const clipResult = await extractClipsOnly(params.digestId, (progress) => {
            appendLog(`[clips][${progress.stage}] ${progress.message}`);
            // Use second half of progress for clips
            const adjustedPercent = params.generateScenes
              ? 50 + Math.floor(progress.percent / 2)
              : progress.percent;
            db.update(schema.jobs)
              .set({ progress: adjustedPercent })
              .where(eq(schema.jobs.id, jobId))
              .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
            notifySubscribers(jobId, { type: 'progress', progress: adjustedPercent });
          }, { clipIds: params.clipIds });

          appendLog(`Extracted ${clipResult.clips.length} clips to ${clipResult.folderPath}`);
          for (const clip of clipResult.clips) {
            appendLog(`  - ${clip.clipType}: ${clip.clipPath}`);
          }
        }

        break;
      }

      case 'quickie_generate': {
        const params = job.params as import('../db/schema.js').QuickieGenerateParams;
        appendLog(`Generating quickie from reaction at ${params.timestamp}s...`);
        appendLog(`Source: ${params.sourceMediaPath}`);
        appendLog(`Clip range: ${params.actualStartTime}s - ${params.actualEndTime}s`);

        const { executeQuickieGeneration } = await import('../services/quickieGenerator.js');

        const result = await executeQuickieGeneration(params, (progress) => {
          appendLog(`[${progress.stage}] ${progress.message}`);
          db.update(schema.jobs)
            .set({ progress: progress.percent })
            .where(eq(schema.jobs.id, jobId))
            .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
          notifySubscribers(jobId, { type: 'progress', progress: progress.percent });
        });

        appendLog(`Quickie created: ${result.filename}`);
        appendLog(`Added to playlist ID: ${result.playlistId}`);
        appendLog(`New media ID: ${result.mediaId}`);
        break;
      }

      case 'tag_generation': {
        const params = job.params as {
          contentType: TagGenerationContentType;
          contentIds: number[];
          options?: TagGenerationOptions;
          totalItems?: number;
        };
        appendLog(`Starting tag generation for ${params.contentIds.length} items...`);

        // Auto-start JoyTag container if needed
        appendLog('Ensuring JoyTag container is running...');
        const containerResult = await ensureContainerRunning('joytag');

        if (!containerResult.success) {
          throw new Error(`JoyTag container unavailable: ${containerResult.error}`);
        }

        if (containerResult.wasStarted) {
          appendLog(`JoyTag container started (${containerResult.timeToHealthyMs}ms to healthy)`);
        } else {
          appendLog('JoyTag container already running');
        }

        // Import and run tag generation
        const { runTagGenerationForJob } = await import('../services/tagGenerator.js');
        const { tagGenSubscribers, tagGenLogs } = await import('./tagGeneration.js');

        // Run tag generation with callbacks that notify both job and tag-gen subscribers
        const results = await runTagGenerationForJob(
          params.contentType,
          params.contentIds,
          params.options || {},
          {
            onLog: (message) => {
              appendLog(message);
              // Also emit to tag generation SSE subscribers
              const tagGenSubs = tagGenSubscribers.get(jobId);
              if (tagGenSubs) {
                const msg = JSON.stringify({ type: 'log', data: message });
                for (const sub of tagGenSubs) {
                  try { sub(msg); } catch { /* disconnected */ }
                }
              }
            },
            onProgress: (current, total) => {
              const percent = Math.round((current / total) * 100);
              db.update(schema.jobs)
                .set({ progress: percent })
                .where(eq(schema.jobs.id, jobId))
                .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
              notifySubscribers(jobId, { type: 'progress', progress: percent });

              // Also emit to tag generation SSE subscribers
              const tagGenSubs = tagGenSubscribers.get(jobId);
              if (tagGenSubs) {
                const msg = JSON.stringify({ type: 'progress', current, total });
                for (const sub of tagGenSubs) {
                  try { sub(msg); } catch { /* disconnected */ }
                }
              }
            },
            onContentStart: (contentId, filename) => {
              const tagGenSubs = tagGenSubscribers.get(jobId);
              if (tagGenSubs) {
                const msg = JSON.stringify({ type: 'content_start', contentId, filename });
                for (const sub of tagGenSubs) {
                  try { sub(msg); } catch { /* disconnected */ }
                }
              }
            },
            onContentComplete: (result) => {
              const tagGenSubs = tagGenSubscribers.get(jobId);
              if (tagGenSubs) {
                const msg = JSON.stringify({ type: 'content_complete', result });
                for (const sub of tagGenSubs) {
                  try { sub(msg); } catch { /* disconnected */ }
                }
              }
            },
          }
        );

        // Store results in job params for retrieval
        await db.update(schema.jobs)
          .set({
            params: {
              ...params,
              results,
            },
          })
          .where(eq(schema.jobs.id, jobId));

        appendLog(`Tag generation complete: ${results.length} items processed`);

        // Emit completion to tag generation subscribers
        const tagGenSubs = tagGenSubscribers.get(jobId);
        if (tagGenSubs) {
          const msg = JSON.stringify({ type: 'complete', results });
          for (const sub of tagGenSubs) {
            try { sub(msg); } catch { /* disconnected */ }
          }
        }

        // Clean up tag generation logs
        tagGenLogs.delete(jobId);

        break;
      }

      case 'auto_organize_publish': {
        appendLog('Starting auto organize & publish...');

        const { performOrganizePublish } = await import('../services/organizePublisher.js');

        const publishResults = await performOrganizePublish(
          {
            runOrganize: true,
            publishClips: true,
            publishScenes: true,
            publishVideos: true,
            runScansAfter: true,
            destructive: false,
            excludeShortVideos: true,
            deleteShortVideos: false,
            includePreviouslyPublished: false,
          },
          [], // No explicit tagIds for auto mode - rely on tag inheritance
          (event) => {
            if (event.type === 'phase_start') {
              appendLog(`\n--- ${event.message} ---`);
            } else if (event.type === 'progress') {
              appendLog(`  [${event.current}/${event.total}] ${event.file} → ${event.category}`);
            } else if (event.type === 'file_complete') {
              appendLog(`  ✓ ${event.filename} (${event.category})`);
            } else if (event.type === 'file_skipped') {
              appendLog(`  ⊘ ${event.filename}: ${event.reason}`);
            } else if (event.type === 'file_error') {
              appendLog(`  ✗ ${event.filename}: ${event.error}`);
            } else if (event.type === 'phase_warning') {
              appendLog(`  ⚠ WARNING: ${event.message}`);
            } else if (event.type === 'file_deleted') {
              appendLog(`  ✗ ${event.filename}: ${event.reason}`);
            } else if (event.type === 'phase_complete') {
              appendLog(`  Phase complete: ${event.phase} ${JSON.stringify(event.stats || '')}`);
            } else if (event.type === 'complete') {
              appendLog(`\nOrganize & publish complete.`);
            }
          },
        );

        appendLog(`\nResults:`);
        appendLog(`  Organize: ${publishResults.organize.success ? 'success' : publishResults.organize.error || 'skipped'}`);
        appendLog(`  Clips: curated=${publishResults.clips.curated}, quickies=${publishResults.clips.quickies}, videos=${publishResults.clips.videos}, failed=${publishResults.clips.failed}, skipped=${publishResults.clips.skipped}`);
        appendLog(`  Scenes: quickies=${publishResults.scenes.quickies}, videos=${publishResults.scenes.videos}, failed=${publishResults.scenes.failed}, skipped=${publishResults.scenes.skipped}`);
        appendLog(`  Videos: published=${publishResults.videos.published}, failed=${publishResults.videos.failed}, skipped=${publishResults.videos.skipped}`);
        appendLog(`  Scans: library=${publishResults.scans.library}, public=${publishResults.scans.public}`);
        break;
      }

    }

    // Get final log from buffer
    const finalLog = jobLogs.get(jobId) || '';

    // Mark as completed
    await db.update(schema.jobs)
      .set({ status: 'completed', completedAt: new Date(), log: finalLog, progress: 100 })
      .where(eq(schema.jobs.id, jobId));

    notifySubscribers(jobId, { type: 'status', status: 'completed' });

    // Check auto-organize AFTER status is committed to DB, so other completed
    // clip jobs for the same digest are visible as 'completed'
    if (job.type === 'clip_generate' || job.type === 'clip_extract_only') {
      const jobParams = job.params as { digestId?: number } | null;
      if (jobParams?.digestId) {
        await checkAutoOrganizeTrigger(jobParams.digestId, appendLog);
        // Persist any auto-organize log lines
        const updatedLog = jobLogs.get(jobId) || '';
        if (updatedLog !== finalLog) {
          await db.update(schema.jobs)
            .set({ log: updatedLog })
            .where(eq(schema.jobs.id, jobId));
        }
      }
    }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);

    // Check if job was cancelled (already handled by cancel endpoint)
    if (error === 'Job cancelled') {
      // Job was cancelled, status already updated by cancel endpoint
      return;
    }

    appendLog(`\nERROR: ${error}`);

    // Get final log from buffer
    const finalLog = jobLogs.get(jobId) || '';

    await db.update(schema.jobs)
      .set({ status: 'failed', completedAt: new Date(), log: finalLog })
      .where(eq(schema.jobs.id, jobId));

    notifySubscribers(jobId, { type: 'status', status: 'failed', error });
  } finally {
    // Clean up in-memory log buffer after job completes
    jobLogs.delete(jobId);

    // Clean up SSE subscribers for this job (they've received completion status)
    // Use setTimeout to allow final status message to be sent first
    setTimeout(() => {
      jobSubscribers.delete(jobId);
    }, 1000);

    // Notify queue manager that job completed (releases resources, starts next job)
    if (!jobQueueManager.isDisabled()) {
      await jobQueueManager.onJobComplete(jobId);
    }
  }
}

async function executeScanJob(jobId: number, onLog: (message: string) => void) {
  onLog('Starting library scan...');

  const result = await scanLibrary(
    (progress) => {
      onLog(`[${progress.processed}/${progress.total}] ${progress.current}`);

      // Update progress in database periodically
      const percent = Math.floor((progress.processed / progress.total) * 100);
      db.update(schema.jobs)
        .set({ progress: percent })
        .where(eq(schema.jobs.id, jobId))
        .catch((err) => console.error(`Failed to update job ${jobId} progress:`, err));
    },
    { skipExisting: true, validateFiles: true, scanSource: 'library' }
  );

  onLog(`\nVideo scan complete:`);
  onLog(`  Imported: ${result.imported}`);
  onLog(`  Skipped: ${result.skipped}`);
  onLog(`  Errors: ${result.errors}`);
  onLog(`  Removed (deleted from disk): ${result.removed}`);

  // Also scan compilations to sync playback directory
  onLog(`\nScanning compilations...`);
  const compResult = await scanCompilations((progress) => {
    onLog(`[${progress.processed}/${progress.total}] ${progress.current}`);
  });

  onLog(`\nCompilations scan complete:`);
  onLog(`  Imported: ${compResult.imported}`);
  onLog(`  Skipped: ${compResult.skipped}`);
  onLog(`  Errors: ${compResult.errors}`);
  onLog(`  Removed (deleted from disk): ${compResult.removed}`);

  // Trigger auto-digest for inbox files if enabled
  try {
    await triggerAutoDigestForInbox(onLog);
  } catch (err) {
    onLog(`\nAuto-Digest error: ${err instanceof Error ? err.message : 'Unknown error'}`);
  }
}

/**
 * Check if a video is a generated output (clip or compilation) that should not be auto-digested
 */
function isGeneratedOutput(filename: string, path: string): boolean {
  // Digest output folders (clips and scenes subfolders)
  if (path.includes('/Digest - ')) return true;
  if (path.includes('/Clips - ')) return true;
  if (path.includes('/Scenes - ')) return true;

  // Numbered clips (01, 02, etc.) - clips in folders
  if (/^\d{2} /.test(filename)) return true;

  // Highlight compilations
  if (/ - Highlights /.test(filename)) return true;

  // Generic compilations: Any file with [DD-MM-YYYY] timestamp AND [E] encoded marker
  // This catches all digest-generated compilations regardless of custom name
  if (/\[\d{2}-\d{2}-\d{4}\].*\[E\]/.test(filename)) return true;

  return false;
}

async function triggerAutoDigestForInbox(
  onLog: (message: string) => void
): Promise<{ triggered: number; skipped: number }> {
  // Check if auto-digest is enabled
  const enabledSetting = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, 'auto_digest_enabled'),
  });

  if (enabledSetting?.value !== 'true') {
    return { triggered: 0, skipped: 0 };
  }

  onLog('\n=== Auto-Digest ===');

  const maxPerScan = 5;
  const minDuration = 60; // seconds

  // Find inbox videos without any digest (completed, pending, or in-progress)
  const inboxVideos = await db.select({
    id: schema.videos.id,
    filename: schema.videos.filename,
    path: schema.videos.path,
    durationSeconds: schema.videos.durationSeconds,
  })
    .from(schema.videos)
    .where(and(
      eq(schema.videos.directoryType, 'inbox'),
      eq(schema.videos.isValid, true),
    ))
    .orderBy(asc(schema.videos.createdAt))
    .limit(maxPerScan * 2); // Fetch extra for filtering

  let triggered = 0;
  let skipped = 0;

  for (const video of inboxVideos) {
    if (triggered >= maxPerScan) break;

    // Skip videos that are too short
    if (video.durationSeconds !== null && video.durationSeconds < minDuration) {
      skipped++;
      continue;
    }

    // Skip generated clips and compilations
    if (isGeneratedOutput(video.filename, video.path)) {
      onLog(`  - Skipping generated output: ${video.filename}`);
      skipped++;
      continue;
    }

    // Check if video already has a digest (any status except failed)
    const existingDigest = await db.query.videoDigests.findFirst({
      where: and(
        eq(schema.videoDigests.videoId, video.id),
        ne(schema.videoDigests.status, 'failed')
      ),
    });

    if (existingDigest) {
      skipped++;
      continue;
    }

    // Create digest record
    const [digest] = await db.insert(schema.videoDigests).values({
      videoId: video.id,
      status: 'pending',
      createdAt: new Date(),
    }).returning();

    // Create job
    const [job] = await db.insert(schema.jobs).values({
      type: 'digest',
      status: 'pending',
      params: { digestId: digest.id, videoId: video.id },
      createdAt: new Date(),
    }).returning();

    // Link job to digest
    await db.update(schema.videoDigests)
      .set({ jobId: job.id })
      .where(eq(schema.videoDigests.id, digest.id));

    // Enqueue job
    if (jobQueueManager.isDisabled()) {
      setImmediate(() => executeJob(job.id));
    } else {
      await jobQueueManager.enqueue(job.id);
    }

    onLog(`  + Queued digest for: ${video.filename} (job ${job.id})`);
    triggered++;
  }

  onLog(`Auto-Digest: Triggered ${triggered}, Skipped ${skipped} (generated output, has digest, or too short)`);

  return { triggered, skipped };
}

async function executePublicScanJob(jobId: number, onLog: (message: string) => void) {
  onLog('Starting public media scan...');

  const results = {
    scanned: 0,
    added: 0,
    updated: 0,
    skipped: 0,
    removed: 0,
    errors: 0,
  };

  // Bulk pre-load all known public media into a Map (eliminates N+1 queries)
  const knownMedia = new Map<string, { id: number; fileSize: number | null }>();
  const allExisting = await db.select({
    id: schema.publicMedia.id,
    path: schema.publicMedia.path,
    fileSize: schema.publicMedia.fileSize,
  }).from(schema.publicMedia);
  for (const row of allExisting) {
    knownMedia.set(row.path, { id: row.id, fileSize: row.fileSize });
  }
  onLog(`Pre-loaded ${knownMedia.size} known public media paths`);

  // Track all discovered files for cleanup
  const discoveredFiles = new Set<string>();

  for (const [category, dirPath] of Object.entries(CATEGORY_PATHS) as [MediaCategory, string][]) {
    onLog(`\nScanning ${category} (${dirPath})...`);

    try {
      const files = await readdir(dirPath);
      const videoFiles = files.filter(f =>
        f.endsWith('.mp4') || f.endsWith('.webm') || f.endsWith('.mkv')
      );

      onLog(`  Found ${videoFiles.length} video files`);

      for (const filename of videoFiles) {
        const filePath = join(dirPath, filename);
        discoveredFiles.add(filePath);
        results.scanned++;

        try {
          // Check if already exists via Map lookup (O(1))
          const existing = knownMedia.get(filePath);

          if (existing) {
            // Quick stat check — skip ffprobe if file size hasn't changed
            const fileStat = await stat(filePath);
            if (existing.fileSize !== null && fileStat.size === existing.fileSize) {
              results.skipped++;
              continue;
            }
          }

          // Get metadata (only for new files or files with changed size)
          const metadata = await getVideoMetadata(filePath);

          // Generate thumbnail if needed
          const thumbnailFilename = `public_${category}_${filename.replace(/\.[^.]+$/, '')}.jpg`;
          const thumbnailPath = join(THUMBNAILS_DIR, thumbnailFilename);

          try {
            const thumbnailStats = await stat(thumbnailPath);
            if (!thumbnailStats.isFile()) throw new Error('Not a file');
          } catch {
            await generateThumbnail(filePath, thumbnailPath, metadata.duration);
          }

          const mediaData = {
            path: filePath,
            filename,
            category,
            durationSeconds: metadata.duration,
            quality: metadata.quality,
            orientation: metadata.orientation,
            thumbnailPath,
            fileSize: metadata.fileSize,
          };

          if (existing) {
            await db.update(schema.publicMedia)
              .set(mediaData)
              .where(eq(schema.publicMedia.id, existing.id));
            results.updated++;
          } else {
            const inserted = await db.insert(schema.publicMedia)
              .values({
                ...mediaData,
                viewCount: 0,
                upvoteCount: 0,
                commentCount: 0,
                totalWatchTime: 0,
                createdAt: new Date(),
              })
              .onConflictDoNothing({ target: schema.publicMedia.path })
              .returning();

            if (inserted.length > 0) {
              results.added++;
              onLog(`  + Added: ${filename}`);
            } else {
              onLog(`  ~ Skipped duplicate: ${filename}`);
            }
          }
        } catch (err) {
          results.errors++;
          onLog(`  ! Error: ${filename} - ${err instanceof Error ? err.message : 'Unknown error'}`);
        }
      }
    } catch (err) {
      onLog(`  ! Directory error: ${err instanceof Error ? err.message : 'Directory not accessible'}`);
    }

    // Update progress
    const categories = Object.keys(CATEGORY_PATHS);
    const currentIndex = categories.indexOf(category);
    const percent = Math.floor(((currentIndex + 1) / categories.length) * 80);
    db.update(schema.jobs)
      .set({ progress: percent })
      .where(eq(schema.jobs.id, jobId))
      .catch((err: Error) => console.error(`Failed to update job ${jobId} progress:`, err));
  }

  // Clean up stale entries using discovered file set (no per-file existsSync)
  onLog(`\nCleaning up stale entries...`);
  for (const [path, media] of knownMedia) {
    if (!discoveredFiles.has(path)) {
      await db.delete(schema.publicMedia).where(eq(schema.publicMedia.id, media.id));
      results.removed++;
      onLog(`  - Removed: ${path}`);
    }
  }

  onLog(`\nPublic scan complete:`);
  onLog(`  Scanned: ${results.scanned}`);
  onLog(`  Added: ${results.added}`);
  onLog(`  Updated: ${results.updated}`);
  onLog(`  Skipped (unchanged): ${results.skipped}`);
  onLog(`  Removed: ${results.removed}`);
  onLog(`  Errors: ${results.errors}`);
}

async function executeCompilationJob(
  jobId: number,
  params: CompilationParams | null,
  onLog: (message: string, progress?: number) => void
) {
  if (!params || !params.targetDuration) {
    throw new Error('Compilation requires targetDuration parameter');
  }

  onLog(`Starting compilation job...`);
  onLog(`Target duration: ${Math.floor(params.targetDuration / 60)} minutes`);
  if (params.middleOverlaySource) {
    onLog(`Middle overlay source: ${params.middleOverlaySource}`);
  }

  const result = await createCompilation(params, (progress) => {
    const logMessage = progress.eta
      ? `[${progress.stage}] ${progress.message} (${progress.eta})`
      : `[${progress.stage}] ${progress.message}`;
    onLog(logMessage, progress.percent);
  });

  onLog(`\nCompilation complete!`);
  onLog(`  Output: ${result.outputPath}`);
  onLog(`  Compilation ID: ${result.compilationId}`);
}

async function executeShellScript(
  jobId: number,
  scriptPath: string,
  args: string[],
  onLog: (message: string) => void
): Promise<void> {
  return executeShellScriptWithEnv(jobId, scriptPath, args, onLog, {});
}

async function executeShellScriptWithEnv(
  jobId: number,
  scriptPath: string,
  args: string[],
  onLog: (message: string) => void,
  additionalEnv: Record<string, string> = {}
): Promise<void> {
  return new Promise((resolve, reject) => {
    // Use SOURCE_LIBRARY as cwd for scripts that need to operate on library
    const cwd = process.env.SOURCE_LIBRARY || '/media/studios';

    const child = spawn('bash', [scriptPath, ...args], {
      cwd,
      env: {
        ...process.env,
        NONINTERACTIVE: '1',
        ...additionalEnv
      },
    });

    // Store process reference for cancellation
    activeJobProcesses.set(jobId, child);

    child.stdout.on('data', (data) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        if (line.trim()) {
          onLog(line);
        }
      }
    });

    child.stderr.on('data', (data) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        if (line.trim()) {
          onLog(`[stderr] ${line}`);
        }
      }
    });

    child.on('close', (code, signal) => {
      // Clean up process reference
      activeJobProcesses.delete(jobId);

      if (signal === 'SIGTERM' || signal === 'SIGKILL') {
        // Job was cancelled
        reject(new Error('Job cancelled'));
      } else if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Script exited with code ${code}`));
      }
    });

    child.on('error', (err) => {
      activeJobProcesses.delete(jobId);
      reject(err);
    });
  });
}

function notifySubscribers(jobId: number, data: Record<string, unknown>) {
  const subscribers = jobSubscribers.get(jobId);
  if (subscribers) {
    const message = JSON.stringify(data);
    for (const subscriber of subscribers) {
      subscriber(message);
    }
  }
}
