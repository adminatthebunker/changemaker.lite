import { FastifyInstance } from 'fastify';
import { eq, and, sql, desc, ne, gte } from 'drizzle-orm';
import { authMiddleware } from '../middleware/auth.js';
import { REACTION_TYPES, type ReactionType } from '../db/schema.js';
import {
  getDashboardData,
  recordFinish,
  getUnnotifiedAchievements,
  markAchievementsNotified,
  getUserAchievementsWithProgress,
  recalculateUserStats,
} from '../services/achievements.js';
import { getAchievementsByCategory, getTotalAchievementCount } from '../config/achievements.js';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';

export async function dashboardRoutes(fastify: FastifyInstance) {
  // All dashboard routes require authentication
  fastify.addHook('preHandler', authMiddleware);

  // Get full dashboard data (stats + achievements + progress)
  fastify.get('/stats', async (request, reply) => {
    const userId = request.user!.userId;

    try {
      const data = await getDashboardData(userId);
      return data;
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to load dashboard data' });
    }
  });

  // Get all achievements with progress
  fastify.get('/achievements', async (request, reply) => {
    const userId = request.user!.userId;

    try {
      const achievements = await getUserAchievementsWithProgress(userId);

      // Group by category
      const byCategory: Record<string, typeof achievements> = {};
      const categories = getAchievementsByCategory();

      for (const [category, achList] of Object.entries(categories)) {
        byCategory[category] = achievements.filter(a =>
          achList.some(c => c.id === a.id)
        );
      }

      return {
        achievements,
        byCategory,
        summary: {
          unlocked: achievements.filter(a => a.isUnlocked).length,
          total: getTotalAchievementCount(),
        },
      };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to load achievements' });
    }
  });

  // Get recently unlocked achievements (for notifications/toasts)
  fastify.get('/achievements/recent', async (request, reply) => {
    const userId = request.user!.userId;

    try {
      const achievements = await getUnnotifiedAchievements(userId);
      return { achievements };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to load recent achievements' });
    }
  });

  // Record a finish event
  fastify.post('/finish', async (request, reply) => {
    const userId = request.user!.userId;
    const { mediaId, sessionId, watchTimeSeconds } = request.body as {
      mediaId?: number;
      sessionId?: string;
      watchTimeSeconds?: number;
    };

    try {
      const newAchievements = await recordFinish(
        userId,
        mediaId || null,
        sessionId || null,
        watchTimeSeconds
      );

      // Get updated stats
      const data = await getDashboardData(userId);

      // Get updated media finish count if mediaId was provided
      let mediaFinishCount: number | undefined;
      if (mediaId) {
        const media = await db.query.publicMedia.findFirst({
          where: eq(schema.publicMedia.id, mediaId),
        });
        mediaFinishCount = media?.finishCount || 0;
      }

      return {
        success: true,
        totalFinishes: data.stats.totalFinishes,
        mediaFinishCount,
        newAchievements,
      };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to record finish' });
    }
  });

  // Acknowledge achievement notifications
  fastify.post('/achievements/acknowledge', async (request, reply) => {
    const userId = request.user!.userId;
    const { achievementIds } = request.body as { achievementIds: string[] };

    if (!achievementIds || !Array.isArray(achievementIds)) {
      return reply.status(400).send({ error: 'achievementIds array required' });
    }

    try {
      await markAchievementsNotified(userId, achievementIds);
      return { success: true };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to acknowledge achievements' });
    }
  });

  // Acknowledge a single achievement
  fastify.post('/achievements/:id/acknowledge', async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };

    try {
      await markAchievementsNotified(userId, [id]);
      return { success: true };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to acknowledge achievement' });
    }
  });

  // Force recalculate stats (admin/debug use)
  fastify.post('/recalculate', async (request, reply) => {
    const userId = request.user!.userId;

    try {
      await recalculateUserStats(userId);
      const data = await getDashboardData(userId);
      return { success: true, stats: data.stats };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to recalculate stats' });
    }
  });

  // ============================================
  // Chat Thread Endpoints
  // ============================================

  // Get user's chat threads with unread counts
  fastify.get('/chats', async (request, reply) => {
    const userId = request.user!.userId;

    try {
      // Find all media IDs where the user has commented
      const userMediaIds = await db
        .selectDistinct({ mediaId: schema.comments.mediaId })
        .from(schema.comments)
        .where(eq(schema.comments.userId, userId));

      if (userMediaIds.length === 0) {
        return { threads: [], totalUnread: 0 };
      }

      const mediaIds = userMediaIds.map(r => r.mediaId);

      // Get thread data for each media
      const threads = await Promise.all(
        mediaIds.map(async (mediaId) => {
          // Get media info
          const media = await db.query.publicMedia.findFirst({
            where: eq(schema.publicMedia.id, mediaId),
          });

          if (!media) return null;

          // Get last seen timestamp for this thread
          const readStatus = await db.query.chatThreadReadStatus.findFirst({
            where: and(
              eq(schema.chatThreadReadStatus.userId, userId),
              eq(schema.chatThreadReadStatus.mediaId, mediaId)
            ),
          });

          const lastSeenAt = readStatus?.lastSeenAt || new Date(0);

          // Count user's comments in this thread
          const userCommentCountResult = await db
            .select({ count: sql<number>`count(*)` })
            .from(schema.comments)
            .where(and(
              eq(schema.comments.mediaId, mediaId),
              eq(schema.comments.userId, userId)
            ));
          const userCommentCount = userCommentCountResult[0]?.count || 0;

          // Count other users' comments (replies)
          const repliesResult = await db
            .select({ count: sql<number>`count(*)` })
            .from(schema.comments)
            .where(and(
              eq(schema.comments.mediaId, mediaId),
              ne(schema.comments.userId, userId)
            ));
          const totalReplies = repliesResult[0]?.count || 0;

          // Count unread comments (from others, after lastSeenAt)
          const unreadResult = await db
            .select({ count: sql<number>`count(*)` })
            .from(schema.comments)
            .where(and(
              eq(schema.comments.mediaId, mediaId),
              ne(schema.comments.userId, userId),
              sql`${schema.comments.createdAt} > ${lastSeenAt.getTime()}`
            ));
          const unreadCount = unreadResult[0]?.count || 0;

          // Get last activity timestamp
          const lastActivityResult = await db
            .select({ lastActivity: sql<number>`max(${schema.comments.createdAt})` })
            .from(schema.comments)
            .where(eq(schema.comments.mediaId, mediaId));
          const lastActivityAt = lastActivityResult[0]?.lastActivity
            ? new Date(lastActivityResult[0].lastActivity).toISOString()
            : new Date().toISOString();

          return {
            mediaId,
            mediaTitle: media.filename,
            thumbnailPath: media.thumbnailPath,
            category: media.category,
            userCommentCount,
            totalReplies,
            unreadCount,
            lastActivityAt,
          };
        })
      );

      // Filter out nulls and sort by last activity
      const validThreads = threads
        .filter((t): t is NonNullable<typeof t> => t !== null)
        .sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime());

      const totalUnread = validThreads.reduce((sum, t) => sum + t.unreadCount, 0);

      return { threads: validThreads, totalUnread };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to load chat threads' });
    }
  });

  // Mark a thread as read
  fastify.post('/chats/:mediaId/read', async (request, reply) => {
    const userId = request.user!.userId;
    const { mediaId } = request.params as { mediaId: string };
    const mediaIdNum = parseInt(mediaId, 10);

    if (isNaN(mediaIdNum)) {
      return reply.status(400).send({ error: 'Invalid mediaId' });
    }

    try {
      const now = new Date();

      // Check if record exists
      const existing = await db.query.chatThreadReadStatus.findFirst({
        where: and(
          eq(schema.chatThreadReadStatus.userId, userId),
          eq(schema.chatThreadReadStatus.mediaId, mediaIdNum)
        ),
      });

      if (existing) {
        // Update existing record
        await db
          .update(schema.chatThreadReadStatus)
          .set({ lastSeenAt: now })
          .where(eq(schema.chatThreadReadStatus.id, existing.id));
      } else {
        // Insert new record
        await db.insert(schema.chatThreadReadStatus).values({
          userId,
          mediaId: mediaIdNum,
          lastSeenAt: now,
        });
      }

      return { success: true, lastSeenAt: now.toISOString() };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to mark thread as read' });
    }
  });

  // ============================================
  // My Reactions Endpoints
  // ============================================

  // Helper to format video timestamp as MM:SS or H:MM:SS
  function formatVideoTime(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;

    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  // Get user's reactions grouped by type
  fastify.get('/reactions', async (request, reply) => {
    const userId = request.user!.userId;
    const { days: daysParam } = request.query as { days?: string };

    const days = daysParam ? parseInt(daysParam, 10) : 30;
    if (isNaN(days) || days < 1 || days > 365) {
      return reply.status(400).send({ error: 'days must be between 1 and 365' });
    }

    try {
      const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      // Get grouped reactions with counts
      const groups = await db
        .select({
          reactionType: schema.videoReactions.reactionType,
          count: sql<number>`count(*)`,
          latestAt: sql<string>`max(${schema.videoReactions.createdAt})`,
        })
        .from(schema.videoReactions)
        .where(
          and(
            eq(schema.videoReactions.userId, userId),
            gte(schema.videoReactions.createdAt, cutoffDate)
          )
        )
        .groupBy(schema.videoReactions.reactionType)
        .orderBy(desc(sql`max(${schema.videoReactions.createdAt})`));

      // Get total count
      const [{ totalCount }] = await db
        .select({ totalCount: sql<number>`count(*)` })
        .from(schema.videoReactions)
        .where(
          and(
            eq(schema.videoReactions.userId, userId),
            gte(schema.videoReactions.createdAt, cutoffDate)
          )
        );

      return {
        groups: groups.map(g => ({
          reactionType: g.reactionType as ReactionType,
          count: Number(g.count),
          latestAt: g.latestAt ? new Date(Number(g.latestAt)).toISOString() : null,
        })),
        totalCount: Number(totalCount),
        daysIncluded: days,
      };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to load reactions' });
    }
  });

  // Get user's individual reactions by type
  fastify.get('/reactions/:reactionType', async (request, reply) => {
    const userId = request.user!.userId;
    const { reactionType } = request.params as { reactionType: string };
    const { days: daysParam, limit: limitParam, offset: offsetParam } = request.query as {
      days?: string;
      limit?: string;
      offset?: string;
    };

    // Validate reaction type
    if (!REACTION_TYPES.includes(reactionType as ReactionType)) {
      return reply.status(400).send({ error: 'Invalid reactionType' });
    }

    const days = daysParam ? parseInt(daysParam, 10) : 30;
    const limit = Math.min(parseInt(limitParam || '20', 10), 100);
    const offset = parseInt(offsetParam || '0', 10);

    if (isNaN(days) || days < 1 || days > 365) {
      return reply.status(400).send({ error: 'days must be between 1 and 365' });
    }

    try {
      const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      // Get individual reactions with media info
      const reactions = await db
        .select({
          id: schema.videoReactions.id,
          mediaId: schema.videoReactions.mediaId,
          videoTimestamp: schema.videoReactions.videoTimestamp,
          createdAt: schema.videoReactions.createdAt,
          mediaFilename: schema.publicMedia.filename,
          thumbnailPath: schema.publicMedia.thumbnailPath,
          durationSeconds: schema.publicMedia.durationSeconds,
        })
        .from(schema.videoReactions)
        .innerJoin(schema.publicMedia, eq(schema.videoReactions.mediaId, schema.publicMedia.id))
        .where(
          and(
            eq(schema.videoReactions.userId, userId),
            eq(schema.videoReactions.reactionType, reactionType as ReactionType),
            gte(schema.videoReactions.createdAt, cutoffDate)
          )
        )
        .orderBy(desc(schema.videoReactions.createdAt))
        .limit(limit + 1) // Fetch one extra to determine hasMore
        .offset(offset);

      // Check if there are more results
      const hasMore = reactions.length > limit;
      const reactionsToReturn = hasMore ? reactions.slice(0, limit) : reactions;

      // Get total count for this type
      const [{ total }] = await db
        .select({ total: sql<number>`count(*)` })
        .from(schema.videoReactions)
        .innerJoin(schema.publicMedia, eq(schema.videoReactions.mediaId, schema.publicMedia.id))
        .where(
          and(
            eq(schema.videoReactions.userId, userId),
            eq(schema.videoReactions.reactionType, reactionType as ReactionType),
            gte(schema.videoReactions.createdAt, cutoffDate)
          )
        );

      return {
        reactions: reactionsToReturn.map(r => ({
          id: r.id,
          mediaId: r.mediaId,
          mediaFilename: r.mediaFilename,
          thumbnailPath: r.thumbnailPath,
          videoTimestamp: r.videoTimestamp,
          formattedTime: formatVideoTime(r.videoTimestamp),
          createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : new Date(r.createdAt as number).toISOString(),
          durationSeconds: r.durationSeconds,
        })),
        total: Number(total),
        hasMore,
      };
    } catch (error) {
      fastify.log.error(error);
      return reply.status(500).send({ error: 'Failed to load reactions' });
    }
  });
}
