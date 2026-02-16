/**
 * Tag Generation Routes
 *
 * API endpoints for generating tags using AI vision analysis.
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, and, sql, inArray } from 'drizzle-orm';
import { adminMiddleware } from '../middleware/auth.js';
import type {
  TagGenerationContentType,
  TagGenerationOptions,
  ContentTagResult,
  JobType,
} from '../db/schema.js';
import {
  runTagGenerationJob,
  getContentForTagGeneration,
  applyTagsToContent,
} from '../services/tagGenerator.js';
import { jobQueueManager } from '../services/jobQueueManager.js';
import { getJoyTagBackend } from '../services/digest/joytagBackend.js';
import { getContainerStatus } from '../services/containerManager.js';

// Store for SSE subscribers - exported for use by jobs.ts tag_generation handler
export const tagGenSubscribers = new Map<number, Set<(data: string) => void>>();
export const tagGenLogs = new Map<number, string>();

/**
 * Emit log message to subscribers
 */
function emitToSubscribers(jobId: number, data: object): void {
  const message = JSON.stringify(data);

  // Store log for late joiners
  if (data && typeof data === 'object' && 'type' in data && data.type === 'log') {
    const existing = tagGenLogs.get(jobId) || '';
    tagGenLogs.set(jobId, existing + (data as { data?: string }).data + '\n');
  }

  // Notify subscribers
  const subscribers = tagGenSubscribers.get(jobId);
  if (subscribers) {
    for (const subscriber of subscribers) {
      try {
        subscriber(message);
      } catch {
        // Subscriber disconnected
      }
    }
  }
}

export async function tagGenerationRoutes(fastify: FastifyInstance) {
  // All routes require admin auth
  fastify.addHook('preHandler', adminMiddleware);

  // Get content items for tag generation with filtering
  // GET /api/tag-generation/content?type=public&filter=untagged&limit=50&offset=0
  fastify.get('/tag-generation/content', async (request, reply) => {
    const query = request.query as {
      type?: TagGenerationContentType;
      filter?: 'all' | 'tagged' | 'untagged';
      limit?: string;
      offset?: string;
    };

    const contentType = query.type || 'public';
    const filter = query.filter || 'all';
    const limit = parseInt(query.limit || '50');
    const offset = parseInt(query.offset || '0');

    const result = await getContentForTagGeneration(contentType, filter, limit, offset);
    return result;
  });

  // Get JoyTag service status
  // GET /api/tag-generation/joytag-status
  fastify.get('/tag-generation/joytag-status', async (request, reply) => {
    try {
      // Get container status
      const containerStatus = await getContainerStatus('joytag');

      const joytagBackend = await getJoyTagBackend();

      if (!joytagBackend.isEnabled()) {
        return {
          available: false,
          reason: 'disabled',
          containerRunning: containerStatus.running,
          containerExists: containerStatus.exists,
        };
      }

      const health = await joytagBackend.healthCheck();
      return {
        available: health.status === 'ok' && health.modelLoaded,
        status: health.status,
        modelLoaded: health.modelLoaded,
        gpuAvailable: health.gpuAvailable,
        provider: health.provider,
        tagCount: health.tagCount,
        containerRunning: containerStatus.running,
        containerExists: containerStatus.exists,
      };
    } catch (err) {
      // Still try to get container status even if health check fails
      let containerInfo = { running: false, exists: false };
      try {
        const containerStatus = await getContainerStatus('joytag');
        containerInfo = { running: containerStatus.running, exists: containerStatus.exists };
      } catch {
        // Ignore container status errors
      }

      return {
        available: false,
        reason: 'error',
        error: err instanceof Error ? err.message : String(err),
        containerRunning: containerInfo.running,
        containerExists: containerInfo.exists,
      };
    }
  });

  // Start tag generation job
  // POST /api/tag-generation/start
  // Now uses main jobs table and integrates with job queue manager for GPU resource management
  fastify.post('/tag-generation/start', async (request, reply) => {
    const body = request.body as {
      contentType: TagGenerationContentType;
      contentIds: number[];
      options?: TagGenerationOptions;
    };

    if (!body.contentType || !body.contentIds || !Array.isArray(body.contentIds)) {
      return reply.status(400).send({
        error: 'contentType and contentIds array are required',
      });
    }

    if (body.contentIds.length === 0) {
      return reply.status(400).send({
        error: 'At least one content ID is required',
      });
    }

    if (body.contentIds.length > 50) {
      return reply.status(400).send({
        error: 'Maximum 50 items per job',
      });
    }

    // Create job in main jobs table (job queue manager handles resource scheduling)
    const [job] = await db.insert(schema.jobs).values({
      type: 'tag_generation' as JobType,
      status: 'pending',
      params: {
        contentType: body.contentType,
        contentIds: body.contentIds,
        options: body.options || {},
        totalItems: body.contentIds.length,
      },
      createdAt: new Date(),
    }).returning();

    // Initialize log storage for SSE streaming
    tagGenLogs.set(job.id, '');

    // Enqueue via job queue manager (handles GPU resource scheduling)
    if (jobQueueManager.isDisabled()) {
      // Fallback: immediate execution via the main job executor in jobs.ts
      // The executeJob function is registered with jobQueueManager
      const { executeJob } = await import('./jobs.js');
      setImmediate(() => executeJob(job.id));
    } else {
      await jobQueueManager.enqueue(job.id);
    }

    return {
      jobId: job.id,
      status: 'queued',
      totalItems: body.contentIds.length,
    };
  });

  // Get job status and results
  // GET /api/tag-generation/:jobId
  // Supports both new main jobs table and legacy tagGenerationJobs table
  fastify.get('/tag-generation/:jobId', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const jobIdNum = parseInt(jobId);

    // First try the main jobs table (new system)
    const mainJob = await db.query.jobs.findFirst({
      where: and(
        eq(schema.jobs.id, jobIdNum),
        eq(schema.jobs.type, 'tag_generation')
      ),
    });

    if (mainJob) {
      const params = mainJob.params as {
        contentType?: TagGenerationContentType;
        contentIds?: number[];
        totalItems?: number;
        results?: ContentTagResult[];
      } | null;

      return {
        id: mainJob.id,
        status: mainJob.status,
        contentType: params?.contentType,
        progress: mainJob.progress,
        currentItem: params?.contentIds ? Math.floor((mainJob.progress || 0) * (params.contentIds.length || 0) / 100) : 0,
        totalItems: params?.totalItems || params?.contentIds?.length || 0,
        results: params?.results,
        error: mainJob.status === 'failed' ? 'Job failed - check logs for details' : null,
        createdAt: mainJob.createdAt,
        completedAt: mainJob.completedAt,
        queuePosition: mainJob.queuePosition,
        waitingReason: mainJob.waitingReason,
      };
    }

    // Fall back to legacy tagGenerationJobs table
    const legacyJob = await db.query.tagGenerationJobs.findFirst({
      where: eq(schema.tagGenerationJobs.id, jobIdNum),
    });

    if (!legacyJob) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    return {
      id: legacyJob.id,
      status: legacyJob.status,
      contentType: legacyJob.contentType,
      progress: legacyJob.progress,
      currentItem: legacyJob.currentItem,
      totalItems: legacyJob.totalItems,
      results: legacyJob.results,
      error: legacyJob.error,
      createdAt: legacyJob.createdAt,
      completedAt: legacyJob.completedAt,
    };
  });

  // SSE stream for job progress
  // GET /api/tag-generation/:jobId/stream?token=xxx
  // Supports both new main jobs table and legacy tagGenerationJobs table
  fastify.get('/tag-generation/:jobId/stream', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const jobIdNum = parseInt(jobId);

    // Try to find job in main jobs table first
    const mainJob = await db.query.jobs.findFirst({
      where: and(
        eq(schema.jobs.id, jobIdNum),
        eq(schema.jobs.type, 'tag_generation')
      ),
    });

    // Fall back to legacy table if not found
    const legacyJob = mainJob ? null : await db.query.tagGenerationJobs.findFirst({
      where: eq(schema.tagGenerationJobs.id, jobIdNum),
    });

    const job = mainJob || legacyJob;

    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    // Extract job info (handle both job types)
    const isMainJob = !!mainJob;
    const params = isMainJob ? (mainJob.params as { contentIds?: number[]; totalItems?: number; results?: ContentTagResult[] } | null) : null;
    const jobStatus = job.status;
    const jobProgress = isMainJob ? mainJob.progress : legacyJob!.progress;
    const totalItems = isMainJob ? (params?.totalItems || params?.contentIds?.length || 0) : (legacyJob!.totalItems || 0);
    const currentItem = isMainJob ? Math.floor((jobProgress || 0) * totalItems / 100) : (legacyJob!.currentItem || 0);
    const results = isMainJob ? params?.results : legacyJob!.results;

    // Set up SSE headers
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });

    // Send current status
    reply.raw.write(`data: ${JSON.stringify({
      type: 'status',
      status: jobStatus,
      progress: jobProgress,
      currentItem,
      totalItems,
    })}\n\n`);

    // Send existing log (from in-memory buffer or main job's log field)
    const existingLog = tagGenLogs.get(jobIdNum) || (isMainJob ? mainJob.log : null);
    if (existingLog) {
      reply.raw.write(`data: ${JSON.stringify({
        type: 'existing_log',
        data: existingLog,
      })}\n\n`);
    }

    // If already done, send results and close
    if (jobStatus === 'completed' || jobStatus === 'failed') {
      if (results) {
        reply.raw.write(`data: ${JSON.stringify({
          type: 'results',
          results,
        })}\n\n`);
      }
      reply.raw.end();
      return;
    }

    // Subscribe to updates
    const subscriber = (data: string) => {
      try {
        reply.raw.write(`data: ${data}\n\n`);
      } catch {
        // Connection closed
      }
    };

    if (!tagGenSubscribers.has(jobIdNum)) {
      tagGenSubscribers.set(jobIdNum, new Set());
    }
    tagGenSubscribers.get(jobIdNum)!.add(subscriber);

    // Send keep-alive every 15 seconds
    const keepAliveInterval = setInterval(() => {
      try {
        reply.raw.write(`: keep-alive\n\n`);
      } catch {
        // Connection closed
      }
    }, 15000);

    // Cleanup on disconnect
    request.raw.on('close', () => {
      clearInterval(keepAliveInterval);
      tagGenSubscribers.get(jobIdNum)?.delete(subscriber);
      if (tagGenSubscribers.get(jobIdNum)?.size === 0) {
        tagGenSubscribers.delete(jobIdNum);
      }
    });
  });

  // Apply approved tags to content
  // POST /api/tag-generation/:jobId/apply
  // Supports both new main jobs table and legacy tagGenerationJobs table
  fastify.post('/tag-generation/:jobId/apply', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const jobIdNum = parseInt(jobId);
    const body = request.body as {
      approvals: Array<{ contentId: number; tagIds: number[] }>;
      autoApplyThreshold?: number;
    };

    // Try main jobs table first
    const mainJob = await db.query.jobs.findFirst({
      where: and(
        eq(schema.jobs.id, jobIdNum),
        eq(schema.jobs.type, 'tag_generation')
      ),
    });

    // Fall back to legacy table
    const legacyJob = mainJob ? null : await db.query.tagGenerationJobs.findFirst({
      where: eq(schema.tagGenerationJobs.id, jobIdNum),
    });

    if (!mainJob && !legacyJob) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    // Extract job info
    const jobStatus = mainJob?.status || legacyJob!.status;
    if (jobStatus !== 'completed') {
      return reply.status(400).send({ error: 'Job not yet completed' });
    }

    // Get results and content type
    const params = mainJob ? (mainJob.params as { contentType?: TagGenerationContentType; results?: ContentTagResult[] } | null) : null;
    const results = mainJob ? params?.results : legacyJob!.results as ContentTagResult[] | null;
    const contentType = mainJob ? params?.contentType : legacyJob!.contentType;

    if (!contentType) {
      return reply.status(400).send({ error: 'Job missing content type' });
    }

    let totalApplied = 0;

    // If autoApplyThreshold is set, auto-apply high-confidence tags
    if (body.autoApplyThreshold && results) {
      for (const result of results) {
        const highConfidenceTags = result.suggestedTags
          .filter(t => t.tagId && t.confidence >= body.autoApplyThreshold!)
          .map(t => t.tagId!);

        if (highConfidenceTags.length > 0) {
          const { applied } = await applyTagsToContent(
            result.contentId,
            contentType,
            highConfidenceTags
          );
          totalApplied += applied;
        }
      }
    }

    // Apply manually selected tags
    if (body.approvals) {
      for (const approval of body.approvals) {
        if (approval.tagIds.length > 0) {
          const { applied } = await applyTagsToContent(
            approval.contentId,
            contentType,
            approval.tagIds
          );
          totalApplied += applied;
        }
      }
    }

    return { applied: totalApplied };
  });

  // List all tag generation jobs
  // GET /api/tag-generation/jobs?limit=20&offset=0
  // Returns jobs from both new main jobs table and legacy tagGenerationJobs table
  fastify.get('/tag-generation/jobs', async (request, reply) => {
    const query = request.query as { limit?: string; offset?: string };
    const limit = parseInt(query.limit || '20');
    const offset = parseInt(query.offset || '0');

    // Get jobs from main jobs table
    const mainJobs = await db.query.jobs.findMany({
      where: eq(schema.jobs.type, 'tag_generation'),
      orderBy: [desc(schema.jobs.createdAt)],
      limit,
      offset,
    });

    // Transform main jobs to match legacy format
    const transformedMainJobs = mainJobs.map(job => {
      const params = job.params as {
        contentType?: TagGenerationContentType;
        contentIds?: number[];
        totalItems?: number;
        results?: ContentTagResult[];
      } | null;

      return {
        id: job.id,
        status: job.status,
        contentType: params?.contentType,
        contentIds: params?.contentIds || [],
        progress: job.progress,
        currentItem: Math.floor((job.progress || 0) * (params?.contentIds?.length || 0) / 100),
        totalItems: params?.totalItems || params?.contentIds?.length || 0,
        results: params?.results,
        createdAt: job.createdAt,
        completedAt: job.completedAt,
        queuePosition: job.queuePosition,
        waitingReason: job.waitingReason,
        isMainJob: true, // Flag to identify source
      };
    });

    // Also get legacy jobs if we have room
    const remainingLimit = Math.max(0, limit - transformedMainJobs.length);
    let legacyJobs: unknown[] = [];
    if (remainingLimit > 0) {
      legacyJobs = await db.query.tagGenerationJobs.findMany({
        orderBy: [desc(schema.tagGenerationJobs.createdAt)],
        limit: remainingLimit,
        offset: Math.max(0, offset - mainJobs.length),
      });
    }

    // Combine and sort by creation date
    const allJobs = [...transformedMainJobs, ...legacyJobs].sort((a, b) => {
      const dateA = (a as { createdAt?: Date }).createdAt?.getTime() || 0;
      const dateB = (b as { createdAt?: Date }).createdAt?.getTime() || 0;
      return dateB - dateA;
    }).slice(0, limit);

    return { data: allJobs };
  });

  // Cancel a running job
  // POST /api/tag-generation/:jobId/cancel
  // Supports both new main jobs table and legacy tagGenerationJobs table
  fastify.post('/tag-generation/:jobId/cancel', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const jobIdNum = parseInt(jobId);

    // Try main jobs table first
    const mainJob = await db.query.jobs.findFirst({
      where: and(
        eq(schema.jobs.id, jobIdNum),
        eq(schema.jobs.type, 'tag_generation')
      ),
    });

    if (mainJob) {
      // Cancel via the main job system
      if (mainJob.status === 'completed' || mainJob.status === 'failed' || mainJob.status === 'cancelled') {
        return reply.status(400).send({ error: 'Job already finished' });
      }

      // Use the cancelJobById function from jobs.ts
      const { cancelJobById } = await import('./jobs.js');
      const result = await cancelJobById(jobIdNum);

      if (!result.success) {
        return reply.status(400).send({ error: result.error });
      }

      emitToSubscribers(jobIdNum, { type: 'cancelled' });
      return { status: 'cancelled' };
    }

    // Fall back to legacy table
    const legacyJob = await db.query.tagGenerationJobs.findFirst({
      where: eq(schema.tagGenerationJobs.id, jobIdNum),
    });

    if (!legacyJob) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    if (legacyJob.status === 'completed' || legacyJob.status === 'failed' || legacyJob.status === 'cancelled') {
      return reply.status(400).send({ error: 'Job already finished' });
    }

    await db.update(schema.tagGenerationJobs)
      .set({
        status: 'cancelled',
        completedAt: new Date(),
      })
      .where(eq(schema.tagGenerationJobs.id, jobIdNum));

    emitToSubscribers(jobIdNum, { type: 'cancelled' });

    return { status: 'cancelled' };
  });

  // Delete a job
  // DELETE /api/tag-generation/:jobId
  // Supports both new main jobs table and legacy tagGenerationJobs table
  fastify.delete('/tag-generation/:jobId', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const jobIdNum = parseInt(jobId);

    // Try main jobs table first
    const mainJob = await db.query.jobs.findFirst({
      where: and(
        eq(schema.jobs.id, jobIdNum),
        eq(schema.jobs.type, 'tag_generation')
      ),
    });

    if (mainJob) {
      await db.delete(schema.jobs).where(eq(schema.jobs.id, jobIdNum));
    } else {
      await db.delete(schema.tagGenerationJobs)
        .where(eq(schema.tagGenerationJobs.id, jobIdNum));
    }

    // Cleanup log storage
    tagGenLogs.delete(jobIdNum);
    tagGenSubscribers.delete(jobIdNum);

    return { deleted: true };
  });
}
