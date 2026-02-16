import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and } from 'drizzle-orm';
import { approvedUserMiddleware } from '../middleware/auth.js';
import { verifyToken } from '../services/auth.js';
import { calculateClipBounds } from '../services/quickieGenerator.js';
import { jobSubscribers, jobLogs } from './jobs.js';
import type { QuickieGenerateParams } from '../db/schema.js';

// Cooldown duration in milliseconds (1 minute)
const COOLDOWN_MS = 60 * 1000;

export default async function quickiesRoutes(fastify: FastifyInstance) {
  /**
   * GET /api/quickies/cooldown
   * Check if user can generate a quickie (cooldown status)
   */
  fastify.get('/cooldown', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;

    // Check if user is trusted or admin
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    const canUseFeature = user.isTrusted || user.role === 'admin';
    if (!canUseFeature) {
      return {
        canGenerate: false,
        reason: 'Feature requires trusted user or admin status',
      };
    }

    // Check cooldown
    const cooldown = await db.query.quickieCooldowns.findFirst({
      where: eq(schema.quickieCooldowns.userId, userId),
    });

    if (!cooldown) {
      return {
        canGenerate: true,
      };
    }

    const cooldownEndsAt = new Date(cooldown.lastGeneratedAt.getTime() + COOLDOWN_MS);
    const now = new Date();

    if (cooldownEndsAt > now) {
      const remainingSeconds = Math.ceil((cooldownEndsAt.getTime() - now.getTime()) / 1000);
      return {
        canGenerate: false,
        cooldownEndsAt: cooldownEndsAt.toISOString(),
        remainingSeconds,
      };
    }

    return {
      canGenerate: true,
    };
  });

  /**
   * POST /api/quickies/generate
   * Generate a quickie from a reaction
   */
  fastify.post('/generate', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { reactionId } = request.body as { reactionId: number };

    if (!reactionId || typeof reactionId !== 'number') {
      return reply.status(400).send({ error: 'reactionId is required' });
    }

    // Check if user is trusted or admin
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    const isAdmin = user.role === 'admin';
    const canUseFeature = user.isTrusted || isAdmin;

    if (!canUseFeature) {
      return reply.status(403).send({
        error: 'This feature requires trusted user or admin status',
      });
    }

    // Check cooldown
    const cooldown = await db.query.quickieCooldowns.findFirst({
      where: eq(schema.quickieCooldowns.userId, userId),
    });

    if (cooldown) {
      const cooldownEndsAt = new Date(cooldown.lastGeneratedAt.getTime() + COOLDOWN_MS);
      const now = new Date();

      if (cooldownEndsAt > now) {
        const remainingSeconds = Math.ceil((cooldownEndsAt.getTime() - now.getTime()) / 1000);
        return reply.status(429).send({
          error: 'Please wait before generating another quickie',
          cooldownEndsAt: cooldownEndsAt.toISOString(),
          remainingSeconds,
        });
      }
    }

    // Get the reaction
    const reaction = await db.query.videoReactions.findFirst({
      where: eq(schema.videoReactions.id, reactionId),
    });

    if (!reaction) {
      return reply.status(404).send({ error: 'Reaction not found' });
    }

    // Verify ownership (unless admin)
    if (reaction.userId !== userId && !isAdmin) {
      return reply.status(403).send({
        error: 'Can only generate quickies from your own reactions',
      });
    }

    // Get the source media
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, reaction.mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Source video not found' });
    }

    if (!media.durationSeconds) {
      return reply.status(400).send({ error: 'Source video has no duration information' });
    }

    // Calculate clip bounds
    const bounds = calculateClipBounds(reaction.videoTimestamp, media.durationSeconds);

    // Update or create cooldown
    if (cooldown) {
      await db.update(schema.quickieCooldowns)
        .set({ lastGeneratedAt: new Date() })
        .where(eq(schema.quickieCooldowns.userId, userId));
    } else {
      await db.insert(schema.quickieCooldowns).values({
        userId,
        lastGeneratedAt: new Date(),
      });
    }

    // Create the job params
    const params: QuickieGenerateParams = {
      reactionId,
      mediaId: reaction.mediaId,
      userId,
      timestamp: reaction.videoTimestamp,
      actualStartTime: bounds.start,
      actualEndTime: bounds.end,
      sourceMediaPath: media.path,
      username: user.username,
    };

    // Create the job
    const [job] = await db.insert(schema.jobs).values({
      type: 'quickie_generate',
      status: 'pending',
      params,
      createdAt: new Date(),
    }).returning();

    // Import executeJob dynamically to avoid circular dependency
    const { executeJob } = await import('./jobs.js');

    // Execute job asynchronously
    setImmediate(() => executeJob(job.id));

    return {
      jobId: job.id,
      clipDuration: bounds.end - bounds.start,
      clipStart: bounds.start,
      clipEnd: bounds.end,
    };
  });

  /**
   * GET /api/quickies/jobs/:id/stream
   * SSE stream for quickie job progress (allows users to monitor their own jobs)
   */
  fastify.get('/jobs/:id/stream', async (request, reply) => {
    const { id } = request.params as { id: string };
    const jobId = parseInt(id);

    // Get token from query string (SSE can't send headers)
    const token = (request.query as { token?: string }).token;
    if (!token) {
      return reply.status(401).send({ error: 'Authentication required' });
    }

    const payload = verifyToken(token);
    if (!payload) {
      return reply.status(401).send({ error: 'Invalid or expired token' });
    }

    // Get the job
    const job = await db.query.jobs.findFirst({
      where: eq(schema.jobs.id, jobId),
    });

    if (!job) {
      return reply.status(404).send({ error: 'Job not found' });
    }

    // Only allow streaming quickie_generate jobs
    if (job.type !== 'quickie_generate') {
      return reply.status(403).send({ error: 'Can only stream quickie generation jobs' });
    }

    // Verify the user owns this job
    const params = job.params as QuickieGenerateParams | null;
    if (!params || params.userId !== payload.userId) {
      // Check if admin
      const user = await db.query.users.findFirst({
        where: eq(schema.users.id, payload.userId),
      });
      if (!user || user.role !== 'admin') {
        return reply.status(403).send({ error: 'Not authorized to view this job' });
      }
    }

    // Set up SSE
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    // Send existing log if available
    const existingLog = jobLogs.get(jobId) || job.log || '';
    reply.raw.write(`data: ${JSON.stringify({ type: 'existing_log', data: existingLog })}\n\n`);

    // If job is already complete, send status and close
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      reply.raw.write(`data: ${JSON.stringify({ type: 'status', status: job.status })}\n\n`);
      reply.raw.end();
      return;
    }

    // Subscribe to updates
    if (!jobSubscribers.has(jobId)) {
      jobSubscribers.set(jobId, new Set());
    }

    const subscriber = (data: string) => {
      try {
        reply.raw.write(`data: ${data}\n\n`);
      } catch {
        // Connection closed
      }
    };

    jobSubscribers.get(jobId)!.add(subscriber);

    // Clean up on disconnect
    request.raw.on('close', () => {
      jobSubscribers.get(jobId)?.delete(subscriber);
    });

    // Keep connection alive with periodic pings
    const pingInterval = setInterval(() => {
      try {
        reply.raw.write(`: ping\n\n`);
      } catch {
        clearInterval(pingInterval);
      }
    }, 30000);

    request.raw.on('close', () => {
      clearInterval(pingInterval);
    });
  });
}
