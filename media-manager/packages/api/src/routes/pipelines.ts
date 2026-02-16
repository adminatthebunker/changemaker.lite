/**
 * Pipeline API Routes
 *
 * Endpoints for managing AI pipelines, monitoring progress, and accessing GPU status.
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { eq, desc, asc, and, count } from 'drizzle-orm';
import { pipelineManager } from '../services/pipelineManager.js';
import { gpuMonitor } from '../services/gpuMonitor.js';
import type { PipelineStatus } from '../db/schema.js';

export async function pipelineRoutes(fastify: FastifyInstance) {
  // ============================================
  // Pipeline CRUD
  // ============================================

  /**
   * List pipelines with optional filtering
   */
  fastify.get('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as {
      status?: string;
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    let whereClause = undefined;
    if (query.status) {
      whereClause = eq(schema.pipelines.status, query.status as PipelineStatus);
    }

    const [pipelines, [{ total }]] = await Promise.all([
      db.select()
        .from(schema.pipelines)
        .where(whereClause)
        .orderBy(desc(schema.pipelines.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() })
        .from(schema.pipelines)
        .where(whereClause),
    ]);

    return { data: pipelines, total, limit, offset };
  });

  /**
   * Get pipeline by ID with all steps
   */
  fastify.get('/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const pipelineId = parseInt(id);

    if (isNaN(pipelineId)) {
      return reply.status(400).send({ error: 'Invalid pipeline ID' });
    }

    const result = await pipelineManager.getPipelineWithSteps(pipelineId);

    if (!result) {
      return reply.status(404).send({ error: 'Pipeline not found' });
    }

    return result;
  });

  /**
   * Create a new pipeline from a template
   */
  fastify.post('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as {
      template: string;
      context: Record<string, unknown>;
      priority?: number;
      autoStart?: boolean;
    };

    if (!body.template || !body.context) {
      return reply.status(400).send({ error: 'template and context are required' });
    }

    try {
      const pipeline = await pipelineManager.createPipelineFromTemplate(
        body.template,
        body.context,
        body.priority || 5
      );

      // Auto-enqueue unless explicitly disabled
      if (body.autoStart !== false) {
        await pipelineManager.enqueuePipeline(pipeline.id);
      }

      return {
        id: pipeline.id,
        status: body.autoStart !== false ? 'queued' : 'pending',
        message: body.autoStart !== false ? 'Pipeline created and queued' : 'Pipeline created',
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create pipeline';
      return reply.status(400).send({ error: message });
    }
  });

  /**
   * Cancel a pipeline
   */
  fastify.post('/:id/cancel', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const pipelineId = parseInt(id);

    if (isNaN(pipelineId)) {
      return reply.status(400).send({ error: 'Invalid pipeline ID' });
    }

    const pipeline = await db.query.pipelines.findFirst({
      where: eq(schema.pipelines.id, pipelineId),
    });

    if (!pipeline) {
      return reply.status(404).send({ error: 'Pipeline not found' });
    }

    if (pipeline.status === 'completed' || pipeline.status === 'cancelled') {
      return reply.status(400).send({ error: `Cannot cancel pipeline in '${pipeline.status}' status` });
    }

    await pipelineManager.cancelPipeline(pipelineId);

    return { success: true, message: 'Pipeline cancelled' };
  });

  /**
   * Pause a queued pipeline
   */
  fastify.post('/:id/pause', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const pipelineId = parseInt(id);

    if (isNaN(pipelineId)) {
      return reply.status(400).send({ error: 'Invalid pipeline ID' });
    }

    await pipelineManager.pausePipeline(pipelineId);

    return { success: true, message: 'Pipeline paused' };
  });

  /**
   * Resume a paused pipeline
   */
  fastify.post('/:id/resume', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const pipelineId = parseInt(id);

    if (isNaN(pipelineId)) {
      return reply.status(400).send({ error: 'Invalid pipeline ID' });
    }

    await pipelineManager.resumePipeline(pipelineId);

    return { success: true, message: 'Pipeline resumed' };
  });

  /**
   * Delete a pipeline
   */
  fastify.delete('/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const query = request.query as { force?: string };
    const pipelineId = parseInt(id);

    if (isNaN(pipelineId)) {
      return reply.status(400).send({ error: 'Invalid pipeline ID' });
    }

    const pipeline = await db.query.pipelines.findFirst({
      where: eq(schema.pipelines.id, pipelineId),
    });

    if (!pipeline) {
      return reply.status(404).send({ error: 'Pipeline not found' });
    }

    if (pipeline.status === 'running' && query.force !== 'true') {
      return reply.status(400).send({
        error: 'Cannot delete running pipeline. Use ?force=true to force delete.',
      });
    }

    // Delete will cascade to steps and events
    await db.delete(schema.pipelines)
      .where(eq(schema.pipelines.id, pipelineId));

    return { success: true, message: 'Pipeline deleted' };
  });

  // ============================================
  // SSE Streaming
  // ============================================

  /**
   * SSE stream for a specific pipeline's progress
   */
  fastify.get('/:id/stream', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const pipelineId = parseInt(id);

    if (isNaN(pipelineId)) {
      return reply.status(400).send({ error: 'Invalid pipeline ID' });
    }

    // Set SSE headers
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no', // Disable nginx buffering
    });

    // Subscribe to pipeline events
    const unsubscribe = pipelineManager.subscribe(pipelineId, (event) => {
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    // Send current state immediately
    const result = await pipelineManager.getPipelineWithSteps(pipelineId);
    if (result) {
      reply.raw.write(`data: ${JSON.stringify({
        type: 'pipeline_status',
        pipelineId,
        data: {
          status: result.pipeline.status,
          progress: result.pipeline.progress,
          completedSteps: result.pipeline.completedSteps,
          totalSteps: result.pipeline.totalSteps,
        },
        timestamp: new Date().toISOString(),
      })}\n\n`);

      // Send step statuses
      for (const step of result.steps) {
        reply.raw.write(`data: ${JSON.stringify({
          type: 'step_status',
          pipelineId,
          stepId: step.id,
          data: {
            name: step.name,
            status: step.status,
            progress: step.progress,
          },
          timestamp: new Date().toISOString(),
        })}\n\n`);
      }
    }

    // Keep connection alive with heartbeat
    const heartbeatInterval = setInterval(() => {
      reply.raw.write(`: heartbeat\n\n`);
    }, 30000);

    // Cleanup on disconnect
    request.raw.on('close', () => {
      clearInterval(heartbeatInterval);
      unsubscribe();
    });
  });

  /**
   * Global monitoring stream for all pipeline events
   */
  fastify.get('/monitor/stream', async (request: FastifyRequest, reply: FastifyReply) => {
    // Set SSE headers
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Subscribe to all pipeline events
    const unsubscribe = pipelineManager.subscribeGlobal((event) => {
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    // Send connected message
    reply.raw.write(`data: ${JSON.stringify({
      type: 'connected',
      data: { message: 'Connected to pipeline monitor' },
      timestamp: new Date().toISOString(),
    })}\n\n`);

    // Keep connection alive
    const heartbeatInterval = setInterval(() => {
      reply.raw.write(`: heartbeat\n\n`);
    }, 30000);

    // Cleanup on disconnect
    request.raw.on('close', () => {
      clearInterval(heartbeatInterval);
      unsubscribe();
    });
  });

  // ============================================
  // Step Events
  // ============================================

  /**
   * Get events for a specific step (for debugging)
   */
  fastify.get('/steps/:stepId/events', async (request: FastifyRequest, reply: FastifyReply) => {
    const { stepId } = request.params as { stepId: string };
    const query = request.query as { limit?: string };
    const stepIdNum = parseInt(stepId);

    if (isNaN(stepIdNum)) {
      return reply.status(400).send({ error: 'Invalid step ID' });
    }

    const limit = Math.min(parseInt(query.limit || '500'), 1000);

    const events = await db.select()
      .from(schema.pipelineStepEvents)
      .where(eq(schema.pipelineStepEvents.stepId, stepIdNum))
      .orderBy(asc(schema.pipelineStepEvents.createdAt))
      .limit(limit);

    return { data: events, count: events.length };
  });

  // ============================================
  // Templates
  // ============================================

  /**
   * List available pipeline templates
   */
  fastify.get('/templates', async (request: FastifyRequest, reply: FastifyReply) => {
    const templates = await db.query.pipelineTemplates.findMany();
    return { data: templates };
  });

  /**
   * Get a specific template
   */
  fastify.get('/templates/:name', async (request: FastifyRequest, reply: FastifyReply) => {
    const { name } = request.params as { name: string };

    const template = await db.query.pipelineTemplates.findFirst({
      where: eq(schema.pipelineTemplates.name, name),
    });

    if (!template) {
      return reply.status(404).send({ error: 'Template not found' });
    }

    return template;
  });

  // ============================================
  // Resources
  // ============================================

  /**
   * Get real-time GPU status
   */
  fastify.get('/resources/gpu', async (request: FastifyRequest, reply: FastifyReply) => {
    const status = await gpuMonitor.getStatus(true); // Force refresh
    return status;
  });

  /**
   * Get resource snapshots history
   */
  fastify.get('/resources/history', async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as {
      limit?: string;
      pipelineId?: string;
    };

    const limit = Math.min(parseInt(query.limit || '100'), 500);
    const pipelineId = query.pipelineId ? parseInt(query.pipelineId) : undefined;

    let whereClause = undefined;
    if (pipelineId && !isNaN(pipelineId)) {
      whereClause = eq(schema.resourceSnapshots.pipelineId, pipelineId);
    }

    const snapshots = await db.select()
      .from(schema.resourceSnapshots)
      .where(whereClause)
      .orderBy(desc(schema.resourceSnapshots.createdAt))
      .limit(limit);

    return { data: snapshots };
  });

  // ============================================
  // Admin Operations
  // ============================================

  /**
   * Resync pipeline manager state from database
   */
  fastify.post('/admin/resync', async (request: FastifyRequest, reply: FastifyReply) => {
    await pipelineManager.syncFromDatabase();
    return { success: true, message: 'Pipeline manager state resynced' };
  });

  /**
   * Get registered step executor types
   */
  fastify.get('/admin/executors', async (request: FastifyRequest, reply: FastifyReply) => {
    return {
      executors: pipelineManager.getRegisteredTypes(),
    };
  });
}
