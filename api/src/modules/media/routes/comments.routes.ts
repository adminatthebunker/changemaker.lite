import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { broadcastCommentToVideo } from './chat-stream.routes.js';
import { v4 as uuidv4 } from 'uuid';

const prisma = new PrismaClient();

// Rate limiting map: userId/sessionId -> array of timestamps
const commentRateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 5; // 5 comments per minute

interface CreateCommentBody {
  content: string;
}

interface GetCommentsQuery {
  limit?: string;
  offset?: string;
}

export async function commentsRoutes(fastify: FastifyInstance) {
  /**
   * GET /public/:id/comments
   * List comments for a video (non-hidden, paginated)
   */
  fastify.get(
    '/public/:id/comments',
    async (
      request: FastifyRequest<{
        Params: { id: string };
        Querystring: GetCommentsQuery;
      }>,
      reply: FastifyReply
    ) => {
      try {
        const videoId = parseInt(request.params.id, 10);
        const limit = parseInt(request.query.limit || '50', 10);
        const offset = parseInt(request.query.offset || '0', 10);

        if (isNaN(videoId)) {
          return reply.code(400).send({ message: 'Invalid video ID' });
        }

        // Fetch comments with user info (if userId is set)
        const comments = await prisma.comment.findMany({
          where: {
            mediaId: videoId,
            isHidden: false,
          },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
          },
          orderBy: {
            createdAt: 'asc',
          },
          take: limit,
          skip: offset,
        });

        // Transform for frontend
        const transformedComments = comments.map((comment) => ({
          id: comment.id,
          content: comment.content,
          createdAt: comment.createdAt.toISOString(),
          safetyStatus: comment.safetyStatus,
          safetyCategories: comment.safetyCategories,
          user: comment.user
            ? {
                id: comment.user.id,
                name: comment.user.name || comment.user.email,
              }
            : null,
        }));

        return reply.send({
          comments: transformedComments,
          total: await prisma.comment.count({
            where: { mediaId: videoId, isHidden: false },
          }),
        });
      } catch (error) {
        console.error('Failed to fetch comments:', error);
        return reply.code(500).send({ message: 'Failed to fetch comments' });
      }
    }
  );

  /**
   * POST /public/:id/comments
   * Create a new comment (rate limited, requires session or auth)
   */
  fastify.post(
    '/public/:id/comments',
    async (
      request: FastifyRequest<{
        Params: { id: string };
        Body: CreateCommentBody;
      }>,
      reply: FastifyReply
    ) => {
      try {
        const videoId = parseInt(request.params.id, 10);
        const { content } = request.body;

        if (isNaN(videoId)) {
          return reply.code(400).send({ message: 'Invalid video ID' });
        }

        if (!content || content.trim().length === 0) {
          return reply.code(400).send({ message: 'Comment content is required' });
        }

        if (content.length > 1000) {
          return reply.code(400).send({
            message: 'Comment must be 1000 characters or less',
          });
        }

        // Get or create session
        let sessionId = request.session?.sessionId;
        let userId: string | null = null;

        // Check if user is authenticated (from JWT or session)
        if (request.user) {
          userId = request.user.id;
        }

        // If no session exists, create one
        if (!sessionId) {
          sessionId = uuidv4();
          // Create a minimal session record
          await prisma.session.create({
            data: {
              id: sessionId,
              ipAddress: request.ip,
              userAgent: request.headers['user-agent'] || '',
            },
          });
        }

        // Rate limiting check
        const rateLimitKey = userId || sessionId;
        const now = Date.now();
        const timestamps = commentRateLimitMap.get(rateLimitKey) || [];
        const recentTimestamps = timestamps.filter(
          (ts) => now - ts < RATE_LIMIT_WINDOW
        );

        if (recentTimestamps.length >= RATE_LIMIT_MAX) {
          return reply.code(429).send({
            message: `Rate limit exceeded. Maximum ${RATE_LIMIT_MAX} comments per minute.`,
          });
        }

        recentTimestamps.push(now);
        commentRateLimitMap.set(rateLimitKey, recentTimestamps);

        // Create comment
        const newComment = await prisma.comment.create({
          data: {
            mediaId: videoId,
            sessionId,
            userId,
            content: content.trim(),
            safetyStatus: 'pending', // Will be checked by moderation system
          },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
          },
        });

        // Broadcast to SSE subscribers
        const broadcastData = {
          id: newComment.id,
          content: newComment.content,
          createdAt: newComment.createdAt.toISOString(),
          safetyStatus: newComment.safetyStatus,
          user: newComment.user
            ? {
                id: newComment.user.id,
                name: newComment.user.name || newComment.user.email,
              }
            : null,
        };

        broadcastCommentToVideo(videoId, broadcastData);

        return reply.code(201).send(broadcastData);
      } catch (error) {
        console.error('Failed to create comment:', error);
        return reply.code(500).send({ message: 'Failed to create comment' });
      }
    }
  );

  /**
   * Cleanup rate limit map periodically (every 5 minutes)
   */
  setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of commentRateLimitMap.entries()) {
      const recentTimestamps = timestamps.filter(
        (ts) => now - ts < RATE_LIMIT_WINDOW
      );
      if (recentTimestamps.length === 0) {
        commentRateLimitMap.delete(key);
      } else {
        commentRateLimitMap.set(key, recentTimestamps);
      }
    }
  }, 5 * 60 * 1000);
}
