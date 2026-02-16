/**
 * Inbox File Watcher Service
 *
 * Watches the inbox directory for new video files, waits for them to be
 * fully written (stable size check), then triggers scanning and auto-digest.
 */

import chokidar, { type FSWatcher } from 'chokidar';
import { stat } from 'fs/promises';
import { basename, extname } from 'path';
import { db, schema } from '../db/index.js';
import { eq, and, ne } from 'drizzle-orm';

// Configuration
const INBOX_PATH = process.env.INBOX_PATH || '/media/inbox';
const WATCH_ENABLED_KEY = 'file_watcher_enabled';
const WATCH_DEBOUNCE_KEY = 'file_watcher_debounce_ms';

// File stability detection settings
const DEFAULT_STABLE_THRESHOLD = 2000; // ms to wait for size stability
const DEFAULT_POLL_INTERVAL = 100; // ms between size checks
const MAX_WAIT_TIME = 30 * 60 * 1000; // 30 minutes max wait

// Supported video extensions
const VIDEO_EXTENSIONS = ['.mp4', '.mkv', '.webm', '.avi', '.mov'];

// Service state
let watcher: FSWatcher | null = null;
let isInitialized = false;
let executeJobFn: ((jobId: number) => Promise<void>) | null = null;
let scanSingleFileFn: ((filePath: string) => Promise<{ videoId: number | null; error?: string }>) | null = null;

// Pending files being monitored for stability
const pendingFiles = new Map<string, {
  lastSize: number;
  checkCount: number;
  timeoutId: NodeJS.Timeout | null;
}>();

// Statistics
const stats = {
  filesDetected: 0,
  filesProcessed: 0,
  filesSkipped: 0,
  errors: 0,
  lastActivity: null as Date | null,
};

/**
 * Get a setting value from appSettings table
 */
async function getSetting(key: string): Promise<string | null> {
  const setting = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, key),
  });
  return setting?.value ?? null;
}

/**
 * Set a setting value in appSettings table (upsert)
 */
async function setSetting(key: string, value: string): Promise<void> {
  const existing = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, key),
  });

  if (existing) {
    await db.update(schema.appSettings)
      .set({ value, updatedAt: new Date() })
      .where(eq(schema.appSettings.key, key));
  } else {
    await db.insert(schema.appSettings).values({
      key,
      value,
      updatedAt: new Date(),
    });
  }
}

/**
 * Check if file watcher is configured to run
 */
export async function isWatcherEnabled(): Promise<boolean> {
  // Check environment variable first
  if (process.env.FILE_WATCHER_ENABLED === 'true') {
    return true;
  }
  // Fall back to database setting
  const setting = await getSetting(WATCH_ENABLED_KEY);
  return setting === 'true';
}

/**
 * Get debounce setting from database or return default
 */
async function getDebounceMs(): Promise<number> {
  const envValue = process.env.FILE_WATCHER_DEBOUNCE_MS;
  if (envValue) {
    return parseInt(envValue);
  }
  const setting = await getSetting(WATCH_DEBOUNCE_KEY);
  return parseInt(setting || String(DEFAULT_STABLE_THRESHOLD));
}

/**
 * Set the executeJob function (avoids circular imports)
 */
export function setExecuteJobFn(fn: (jobId: number) => Promise<void>) {
  executeJobFn = fn;
}

/**
 * Set the scanSingleFile function (avoids circular imports)
 */
export function setScanSingleFileFn(fn: (filePath: string) => Promise<{ videoId: number | null; error?: string }>) {
  scanSingleFileFn = fn;
}

/**
 * Check if a file is a video based on extension
 */
function isVideoFile(filePath: string): boolean {
  const ext = extname(filePath).toLowerCase();
  return VIDEO_EXTENSIONS.includes(ext);
}

/**
 * Check if a video is a generated output (clip or compilation) that should not be auto-digested
 */
export function isGeneratedOutput(filename: string, path: string): boolean {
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

/**
 * Wait for file to have stable size (not being written to)
 */
async function waitForStableFile(
  filePath: string,
  stableThresholdMs: number = DEFAULT_STABLE_THRESHOLD
): Promise<boolean> {
  let lastSize = -1;
  let stableTime = 0;
  const pollInterval = DEFAULT_POLL_INTERVAL;
  const startTime = Date.now();

  while (stableTime < stableThresholdMs) {
    // Timeout check
    if (Date.now() - startTime > MAX_WAIT_TIME) {
      console.warn(`[FileWatcher] File ${basename(filePath)} took too long to stabilize, giving up`);
      return false;
    }

    try {
      const fileStats = await stat(filePath);
      const currentSize = fileStats.size;

      if (currentSize === lastSize) {
        stableTime += pollInterval;
      } else {
        stableTime = 0;
        lastSize = currentSize;
      }

      await new Promise(resolve => setTimeout(resolve, pollInterval));
    } catch {
      // File might have been deleted or moved
      console.warn(`[FileWatcher] File ${basename(filePath)} became inaccessible`);
      return false;
    }
  }

  console.log(`[FileWatcher] File ${basename(filePath)} is stable (${lastSize} bytes)`);
  return true;
}

/**
 * Trigger auto-digest for a specific video if enabled
 */
async function triggerAutoDigestForFile(videoId: number, filename: string): Promise<void> {
  // Check if auto-digest is enabled
  const enabledSetting = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, 'auto_digest_enabled'),
  });

  if (enabledSetting?.value !== 'true') {
    console.log(`[FileWatcher] Auto-digest disabled, skipping digest for ${filename}`);
    return;
  }

  // Get video details
  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, videoId),
  });

  if (!video) return;

  // Skip short videos
  const minDuration = 60;
  if (video.durationSeconds !== null && video.durationSeconds < minDuration) {
    console.log(`[FileWatcher] Skipping auto-digest for short video: ${filename}`);
    return;
  }

  // Skip generated outputs
  if (isGeneratedOutput(filename, video.path)) {
    console.log(`[FileWatcher] Skipping auto-digest for generated output: ${filename}`);
    return;
  }

  // Check if already has a digest
  const existingDigest = await db.query.videoDigests.findFirst({
    where: and(
      eq(schema.videoDigests.videoId, videoId),
      ne(schema.videoDigests.status, 'failed')
    ),
  });

  if (existingDigest) {
    console.log(`[FileWatcher] Video already has digest, skipping: ${filename}`);
    return;
  }

  // Create digest and job
  const [digest] = await db.insert(schema.videoDigests).values({
    videoId: videoId,
    status: 'pending',
    createdAt: new Date(),
  }).returning();

  const [job] = await db.insert(schema.jobs).values({
    type: 'digest',
    status: 'pending',
    params: { digestId: digest.id, videoId: videoId },
    createdAt: new Date(),
  }).returning();

  await db.update(schema.videoDigests)
    .set({ jobId: job.id })
    .where(eq(schema.videoDigests.id, digest.id));

  console.log(`[FileWatcher] Auto-digest queued for ${filename} (job ${job.id})`);

  // Execute via queue manager
  if (executeJobFn) {
    // Dynamic import to avoid circular dependency
    const { jobQueueManager } = await import('./jobQueueManager.js');
    if (jobQueueManager.isDisabled()) {
      setImmediate(() => executeJobFn!(job.id));
    } else {
      await jobQueueManager.enqueue(job.id);
    }
  }
}

/**
 * Process a newly detected stable file
 */
async function processNewFile(filePath: string): Promise<void> {
  const filename = basename(filePath);
  console.log(`[FileWatcher] Processing stable file: ${filename}`);

  try {
    // Check if file already exists in database
    const existing = await db.query.videos.findFirst({
      where: eq(schema.videos.path, filePath),
    });

    if (existing) {
      console.log(`[FileWatcher] File already in database: ${filename}`);
      stats.filesSkipped++;
      return;
    }

    // Scan the single file
    if (!scanSingleFileFn) {
      console.error('[FileWatcher] scanSingleFile function not set');
      stats.errors++;
      return;
    }

    const scanResult = await scanSingleFileFn(filePath);

    if (scanResult.error) {
      console.error(`[FileWatcher] Scan error for ${filename}: ${scanResult.error}`);
      stats.errors++;
      return;
    }

    if (!scanResult.videoId) {
      console.log(`[FileWatcher] File not added (invalid/duplicate): ${filename}`);
      stats.filesSkipped++;
      return;
    }

    console.log(`[FileWatcher] Added to database: ${filename} (ID: ${scanResult.videoId})`);
    stats.filesProcessed++;

    // Check if auto-digest is enabled and trigger
    await triggerAutoDigestForFile(scanResult.videoId, filename);

  } catch (err) {
    console.error(`[FileWatcher] Error processing ${filename}:`, err);
    stats.errors++;
  }
}

/**
 * Handle file add event from chokidar
 */
async function onFileAdd(filePath: string): Promise<void> {
  // Filter non-video files
  if (!isVideoFile(filePath)) {
    return;
  }

  console.log(`[FileWatcher] New file detected: ${basename(filePath)}`);
  stats.filesDetected++;
  stats.lastActivity = new Date();

  // Wait for file to be fully written
  const debounceMs = await getDebounceMs();
  const isStable = await waitForStableFile(filePath, debounceMs);

  if (isStable) {
    await processNewFile(filePath);
  } else {
    console.log(`[FileWatcher] File unstable or removed, skipping: ${basename(filePath)}`);
    stats.filesSkipped++;
  }
}

/**
 * Initialize the file watcher
 */
export async function initializeFileWatcher(): Promise<void> {
  if (isInitialized) {
    console.log('[FileWatcher] Already initialized');
    return;
  }

  const enabled = await isWatcherEnabled();
  if (!enabled) {
    console.log('[FileWatcher] File watcher is disabled');
    return;
  }

  const debounceMs = await getDebounceMs();

  console.log(`[FileWatcher] Initializing watcher on ${INBOX_PATH}`);
  console.log(`[FileWatcher] Stability threshold: ${debounceMs}ms`);

  watcher = chokidar.watch(INBOX_PATH, {
    persistent: true,
    ignoreInitial: true, // Don't process existing files on startup
    depth: 0, // Only watch top-level files, not subdirectories (avoids digest output clips)
    usePolling: true, // Required for Docker volumes / network mounts
    interval: 1000, // Polling interval
    awaitWriteFinish: false, // We handle this ourselves for more control
    ignorePermissionErrors: true,
  });

  watcher.on('add', (filePath) => {
    // Run async handler without blocking
    onFileAdd(filePath).catch(err => {
      console.error('[FileWatcher] Error in onFileAdd:', err);
      stats.errors++;
    });
  });

  watcher.on('error', (error) => {
    console.error('[FileWatcher] Watcher error:', error);
    stats.errors++;
  });

  watcher.on('ready', () => {
    console.log('[FileWatcher] Initial scan complete, watching for changes');
  });

  isInitialized = true;
  console.log('[FileWatcher] Watcher initialized');
}

/**
 * Shutdown the file watcher gracefully
 */
export async function shutdownFileWatcher(): Promise<void> {
  if (watcher) {
    await watcher.close();
    watcher = null;
  }

  // Clear all pending file monitors
  for (const [, pending] of pendingFiles) {
    if (pending.timeoutId) {
      clearTimeout(pending.timeoutId);
    }
  }
  pendingFiles.clear();

  isInitialized = false;
  console.log('[FileWatcher] Watcher shut down');
}

/**
 * Get watcher status for API endpoint
 */
export function getWatcherStatus(): {
  initialized: boolean;
  watchPath: string;
  stats: typeof stats;
  pendingFileCount: number;
} {
  return {
    initialized: isInitialized,
    watchPath: INBOX_PATH,
    stats: { ...stats },
    pendingFileCount: pendingFiles.size,
  };
}

/**
 * Update watcher settings and restart if needed
 */
export async function updateWatcherSettings(settings: {
  enabled?: boolean;
  debounceMs?: number;
}): Promise<void> {
  if (settings.enabled !== undefined) {
    await setSetting(WATCH_ENABLED_KEY, settings.enabled ? 'true' : 'false');
  }
  if (settings.debounceMs !== undefined) {
    await setSetting(WATCH_DEBOUNCE_KEY, String(settings.debounceMs));
  }

  // Restart watcher with new settings
  await shutdownFileWatcher();
  if (settings.enabled !== false) {
    const shouldRun = await isWatcherEnabled();
    if (shouldRun) {
      await initializeFileWatcher();
    }
  }
}
