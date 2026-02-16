/**
 * PornDB Routes
 *
 * Admin API endpoints for PornDB metadata enrichment.
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { adminMiddleware } from '../middleware/auth.js';
import {
  isPornDBConfigured,
  searchVideos,
  enrichVideoFromPornDB,
  getCacheStats,
} from '../services/porndbService.js';

export async function porndbRoutes(fastify: FastifyInstance) {
  // All routes require admin
  fastify.addHook('onRequest', adminMiddleware);

  // POST /porndb/search - Search PornDB by keyword
  fastify.post('/search', async (
    request: FastifyRequest<{ Body: { searchword: string; take?: number; page?: number } }>,
    reply: FastifyReply
  ) => {
    if (!isPornDBConfigured()) {
      return reply.status(503).send({ error: 'PornDB API key not configured' });
    }

    const { searchword, take, page } = request.body;
    if (!searchword || typeof searchword !== 'string') {
      return reply.status(400).send({ error: 'searchword is required' });
    }

    const results = await searchVideos(searchword, take || 20, page || 1);
    return { results, count: results.length };
  });

  // POST /porndb/lookup/:videoId - Auto-lookup for a specific video
  fastify.post('/lookup/:videoId', async (
    request: FastifyRequest<{ Params: { videoId: string } }>,
    reply: FastifyReply
  ) => {
    if (!isPornDBConfigured()) {
      return reply.status(503).send({ error: 'PornDB API key not configured' });
    }

    const videoId = parseInt(request.params.videoId, 10);
    if (isNaN(videoId)) {
      return reply.status(400).send({ error: 'Invalid videoId' });
    }

    const logs: string[] = [];
    const log = (msg: string) => logs.push(msg);

    const result = await enrichVideoFromPornDB(videoId, undefined, log);

    return { ...result, logs };
  });

  // GET /porndb/status - Check if PornDB is configured + cache stats
  fastify.get('/status', async () => {
    return {
      configured: isPornDBConfigured(),
      cache: getCacheStats(),
    };
  });
}
