import { FastifyInstance } from 'fastify';
import { eq, and, desc, asc, sql } from 'drizzle-orm';
import { db, schema } from '../db/index.js';
import { approvedUserMiddleware, optionalAuthMiddleware } from '../middleware/auth.js';
import { REACTION_TYPES, type ReactionType } from '../db/schema.js';
import { broadcastActivityEvent } from './public.js';

const COOLDOWN_SECONDS = 30;
const DEFAULT_AGGREGATION_WINDOW = 10;

// ==========================================
// Reaction SSE Infrastructure
// ==========================================

interface ReactionEvent {
  type: 'reaction';
  mediaId: number;
  mediaTitle: string;
  username: string;
  reactionType: ReactionType;
  reactionEmoji: string;
  videoTimestamp: number;
  formattedTime: string;
  timestamp: string;
  category?: string;
  isTrusted?: boolean;
}

// Map of mediaId -> Set of subscriber functions for per-video reaction streams
const videoReactionSubscribers = new Map<number, Set<(data: string) => void>>();

function broadcastReactionToVideo(mediaId: number, event: ReactionEvent) {
  const subscribers = videoReactionSubscribers.get(mediaId);
  if (subscribers) {
    const message = JSON.stringify({ type: 'new_reaction', reaction: event });
    for (const subscriber of subscribers) {
      try {
        subscriber(message);
      } catch {
        // Subscriber might be disconnected
      }
    }
  }
}

// Comment event for SSE streaming
interface CommentEvent {
  id: number;
  mediaId: number;
  username: string | null;
  content: string;
  createdAt: string;
  safetyStatus: string;
  safetyCategories?: string[] | null;
}

// Broadcast new comment to all subscribers watching a specific video
function broadcastCommentToVideo(mediaId: number, comment: CommentEvent) {
  const subscribers = videoReactionSubscribers.get(mediaId);
  if (subscribers) {
    const message = JSON.stringify({ type: 'new_comment', comment });
    for (const subscriber of subscribers) {
      try {
        subscriber(message);
      } catch {
        // Subscriber might be disconnected
      }
    }
  }
}

// Reaction emoji mapping
const REACTION_EMOJIS: Record<ReactionType, string> = {
  finish: '💦',
  ass: '🍑',
  cock: '🍆',
  tits: '🍒',
  head: '👅',
  sexy: '🫦',
  kinky: '😈',
};

// Format video timestamp as MM:SS or H:MM:SS
function formatVideoTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// Aggregate reactions into time windows
interface AggregatedReaction {
  timestamp: number;
  reactions: {
    type: ReactionType;
    count: number;
    users: string[];
  }[];
}

async function getAggregatedReactions(
  mediaId: number,
  windowSeconds: number = DEFAULT_AGGREGATION_WINDOW
): Promise<AggregatedReaction[]> {
  // Fetch all reactions for this media with usernames
  const reactions = await db
    .select({
      id: schema.videoReactions.id,
      reactionType: schema.videoReactions.reactionType,
      videoTimestamp: schema.videoReactions.videoTimestamp,
      username: schema.users.username,
      createdAt: schema.videoReactions.createdAt,
    })
    .from(schema.videoReactions)
    .innerJoin(schema.users, eq(schema.videoReactions.userId, schema.users.id))
    .where(eq(schema.videoReactions.mediaId, mediaId))
    .orderBy(asc(schema.videoReactions.videoTimestamp));

  // Group into windows
  const windows = new Map<number, typeof reactions>();

  for (const reaction of reactions) {
    // Calculate window bucket (floor to nearest windowSeconds)
    const windowBucket = Math.floor(reaction.videoTimestamp / windowSeconds) * windowSeconds;

    if (!windows.has(windowBucket)) {
      windows.set(windowBucket, []);
    }
    windows.get(windowBucket)!.push(reaction);
  }

  // Convert to aggregated format
  return Array.from(windows.entries()).map(([timestamp, windowReactions]) => {
    const byType: Record<string, { count: number; users: string[] }> = {};

    for (const r of windowReactions) {
      if (!byType[r.reactionType]) {
        byType[r.reactionType] = { count: 0, users: [] };
      }
      byType[r.reactionType].count++;
      // Limit to first 3 usernames
      if (byType[r.reactionType].users.length < 3) {
        byType[r.reactionType].users.push(r.username);
      }
    }

    return {
      timestamp: timestamp + Math.floor(windowSeconds / 2), // center of window
      reactions: Object.entries(byType).map(([type, data]) => ({
        type: type as ReactionType,
        ...data,
      })),
    };
  });
}

export async function reactionsRoutes(fastify: FastifyInstance) {
  // ==========================================
  // Create a reaction (requires approved user)
  // ==========================================
  fastify.post('/', {
    preHandler: approvedUserMiddleware,
  }, async (request, reply) => {
    const userId = request.user!.userId;
    const { mediaId, reactionType, videoTimestamp } = request.body as {
      mediaId: number;
      reactionType: ReactionType;
      videoTimestamp: number;
    };

    // Validate inputs
    if (!mediaId || typeof mediaId !== 'number') {
      return reply.status(400).send({ error: 'mediaId is required' });
    }

    if (!reactionType || !REACTION_TYPES.includes(reactionType)) {
      return reply.status(400).send({ error: 'Invalid reactionType' });
    }

    if (typeof videoTimestamp !== 'number' || videoTimestamp < 0) {
      return reply.status(400).send({ error: 'videoTimestamp must be a non-negative number' });
    }

    // Verify media exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Check cooldown - find last reaction of this type by this user on this media
    const lastReaction = await db.query.videoReactions.findFirst({
      where: and(
        eq(schema.videoReactions.userId, userId),
        eq(schema.videoReactions.mediaId, mediaId),
        eq(schema.videoReactions.reactionType, reactionType)
      ),
      orderBy: desc(schema.videoReactions.createdAt),
    });

    const now = new Date();

    if (lastReaction) {
      const lastTime = lastReaction.createdAt instanceof Date
        ? lastReaction.createdAt.getTime()
        : new Date(lastReaction.createdAt).getTime();
      const cooldownEnds = lastTime + (COOLDOWN_SECONDS * 1000);

      if (Date.now() < cooldownEnds) {
        return reply.status(429).send({
          error: 'Cooldown active',
          cooldownEndsAt: new Date(cooldownEnds).toISOString(),
          remainingSeconds: Math.ceil((cooldownEnds - Date.now()) / 1000),
        });
      }
    }

    // Get user info for broadcast
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    // Create the reaction
    const [reaction] = await db
      .insert(schema.videoReactions)
      .values({
        userId,
        mediaId,
        reactionType,
        videoTimestamp: Math.floor(videoTimestamp),
        createdAt: now,
      })
      .returning();

    // Calculate cooldown end time
    const cooldownEndsAt = new Date(now.getTime() + COOLDOWN_SECONDS * 1000).toISOString();

    // Prepare broadcast event
    const reactionEvent: ReactionEvent = {
      type: 'reaction',
      mediaId,
      mediaTitle: media.filename,
      username: user?.username || 'Anonymous',
      reactionType,
      reactionEmoji: REACTION_EMOJIS[reactionType],
      videoTimestamp: Math.floor(videoTimestamp),
      formattedTime: formatVideoTime(Math.floor(videoTimestamp)),
      timestamp: now.toISOString(),
      category: media.category,
      isTrusted: user?.isTrusted || false,
    };

    // Broadcast to video-specific subscribers and main activity feed
    broadcastReactionToVideo(mediaId, reactionEvent);
    broadcastActivityEvent(reactionEvent);

    return {
      success: true,
      reaction: {
        id: reaction.id,
        reactionType,
        videoTimestamp: Math.floor(videoTimestamp),
        username: user?.username || 'Anonymous',
        createdAt: now.toISOString(),
      },
      cooldownEndsAt,
    };
  });

  // ==========================================
  // Get aggregated reactions for a video
  // ==========================================
  fastify.get('/:mediaId', async (request, reply) => {
    const { mediaId } = request.params as { mediaId: string };
    const { window: windowParam } = request.query as { window?: string };

    const mediaIdNum = parseInt(mediaId, 10);
    if (isNaN(mediaIdNum)) {
      return reply.status(400).send({ error: 'Invalid mediaId' });
    }

    const windowSeconds = windowParam ? parseInt(windowParam, 10) : DEFAULT_AGGREGATION_WINDOW;
    if (isNaN(windowSeconds) || windowSeconds < 1 || windowSeconds > 60) {
      return reply.status(400).send({ error: 'window must be between 1 and 60 seconds' });
    }

    const reactions = await getAggregatedReactions(mediaIdNum, windowSeconds);

    // Get total counts
    const [{ rawCount }] = await db
      .select({ rawCount: sql<number>`count(*)` })
      .from(schema.videoReactions)
      .where(eq(schema.videoReactions.mediaId, mediaIdNum));

    const [{ uniqueUsers }] = await db
      .select({ uniqueUsers: sql<number>`count(distinct ${schema.videoReactions.userId})` })
      .from(schema.videoReactions)
      .where(eq(schema.videoReactions.mediaId, mediaIdNum));

    return {
      reactions,
      rawCount: Number(rawCount),
      uniqueUsers: Number(uniqueUsers),
    };
  });

  // ==========================================
  // Get user's cooldown states for a video
  // ==========================================
  fastify.get('/:mediaId/user', {
    preHandler: optionalAuthMiddleware,
  }, async (request, reply) => {
    const { mediaId } = request.params as { mediaId: string };
    const userId = request.user?.userId;

    const mediaIdNum = parseInt(mediaId, 10);
    if (isNaN(mediaIdNum)) {
      return reply.status(400).send({ error: 'Invalid mediaId' });
    }

    if (!userId) {
      // Return empty cooldowns for non-authenticated users
      return { cooldowns: [] };
    }

    // Get the most recent reaction of each type for this user on this media
    const recentReactions = await db
      .select({
        reactionType: schema.videoReactions.reactionType,
        createdAt: schema.videoReactions.createdAt,
      })
      .from(schema.videoReactions)
      .where(
        and(
          eq(schema.videoReactions.userId, userId),
          eq(schema.videoReactions.mediaId, mediaIdNum)
        )
      )
      .orderBy(desc(schema.videoReactions.createdAt));

    // Group by reaction type and get the most recent
    const latestByType = new Map<ReactionType, Date>();
    for (const r of recentReactions) {
      if (!latestByType.has(r.reactionType as ReactionType)) {
        const createdAt = r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt);
        latestByType.set(r.reactionType as ReactionType, createdAt);
      }
    }

    const now = Date.now();
    const cooldowns = Array.from(latestByType.entries())
      .map(([reactionType, lastUsedAt]) => {
        const cooldownEnds = lastUsedAt.getTime() + COOLDOWN_SECONDS * 1000;
        return {
          reactionType,
          lastUsedAt: lastUsedAt.toISOString(),
          cooldownEndsAt: new Date(cooldownEnds).toISOString(),
          isActive: now < cooldownEnds,
          remainingSeconds: Math.max(0, Math.ceil((cooldownEnds - now) / 1000)),
        };
      })
      .filter(c => c.isActive); // Only return active cooldowns

    return { cooldowns };
  });

  // ==========================================
  // Get reactions for chat display (not aggregated)
  // ==========================================
  fastify.get('/:mediaId/chat', async (request, reply) => {
    const { mediaId } = request.params as { mediaId: string };
    const { limit: limitParam, offset: offsetParam } = request.query as {
      limit?: string;
      offset?: string;
    };

    const mediaIdNum = parseInt(mediaId, 10);
    if (isNaN(mediaIdNum)) {
      return reply.status(400).send({ error: 'Invalid mediaId' });
    }

    const limit = Math.min(parseInt(limitParam || '50', 10), 100);
    const offset = parseInt(offsetParam || '0', 10);

    const reactions = await db
      .select({
        id: schema.videoReactions.id,
        reactionType: schema.videoReactions.reactionType,
        videoTimestamp: schema.videoReactions.videoTimestamp,
        username: schema.users.username,
        createdAt: schema.videoReactions.createdAt,
      })
      .from(schema.videoReactions)
      .innerJoin(schema.users, eq(schema.videoReactions.userId, schema.users.id))
      .where(eq(schema.videoReactions.mediaId, mediaIdNum))
      .orderBy(asc(schema.videoReactions.createdAt))
      .limit(limit)
      .offset(offset);

    return {
      reactions: reactions.map(r => ({
        id: r.id,
        reactionType: r.reactionType,
        reactionEmoji: REACTION_EMOJIS[r.reactionType as ReactionType],
        videoTimestamp: r.videoTimestamp,
        formattedTime: formatVideoTime(r.videoTimestamp),
        username: r.username,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
      })),
    };
  });

  // ==========================================
  // SSE stream for real-time reaction updates
  // ==========================================
  fastify.get('/:mediaId/stream', async (request, reply) => {
    const { mediaId } = request.params as { mediaId: string };
    const mediaIdNum = parseInt(mediaId, 10);

    if (isNaN(mediaIdNum)) {
      return reply.status(400).send({ error: 'Invalid mediaId' });
    }

    // Get origin from request for CORS
    const origin = request.headers.origin || '*';

    // Set SSE headers with CORS
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
    });

    // Send initial reactions
    const initialReactions = await getAggregatedReactions(mediaIdNum);
    reply.raw.write(`data: ${JSON.stringify({ type: 'initial', reactions: initialReactions })}\n\n`);

    // Create subscriber
    const subscriber = (data: string) => {
      reply.raw.write(`data: ${data}\n\n`);
    };

    // Add to subscribers
    if (!videoReactionSubscribers.has(mediaIdNum)) {
      videoReactionSubscribers.set(mediaIdNum, new Set());
    }
    videoReactionSubscribers.get(mediaIdNum)!.add(subscriber);

    // Keep-alive ping every 30 seconds
    const pingInterval = setInterval(() => {
      reply.raw.write(': ping\n\n');
    }, 30000);

    // Cleanup on disconnect
    request.raw.on('close', () => {
      clearInterval(pingInterval);
      videoReactionSubscribers.get(mediaIdNum)?.delete(subscriber);
      if (videoReactionSubscribers.get(mediaIdNum)?.size === 0) {
        videoReactionSubscribers.delete(mediaIdNum);
      }
    });
  });
}

// Export for use by other modules
export { REACTION_EMOJIS, formatVideoTime, broadcastCommentToVideo };
