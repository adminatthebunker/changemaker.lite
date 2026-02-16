import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, sql, and, count, desc, asc, inArray, isNotNull, gte, like } from 'drizzle-orm';
import { REACTION_EMOJIS, formatVideoTime, broadcastCommentToVideo } from './reactions.js';
import { getVideoMetadata, generateThumbnail } from '../services/ffprobe.js';
import { readdir, stat } from 'fs/promises';
import { existsSync, createReadStream } from 'fs';
import { join, basename } from 'path';
import { sessionBanMiddleware, approvedUserMiddleware, optionalAuthMiddleware, geoBlockingMiddleware } from '../middleware/auth.js';
import {
  checkAndAwardAchievements,
  incrementUserStat,
  updateDayStreak,
  updateTimeBasedStats,
  updateSessionDuration,
  recordFinish,
} from '../services/achievements.js';
import { queueSafetyCheck } from '../services/contentSafety.js';
import { runPrePublishChecks, getModerationSettings } from '../services/moderationSettings.js';
import { updateUserPresence } from './friends.js';
import { autoTagPublicMediaWithPerformers } from './faces.js';
import { batchGetPrivacySettings } from '../services/privacy.js';
import { lookupIP } from '../services/geoip.js';
import { getFaceCropServePath } from '../services/faceCropper.js';

// Escape SQL LIKE special characters to prevent wildcard injection
function escapeLikePattern(str: string): string {
  return str.replace(/[%_\\]/g, '\\$&');
}

const PUBLIC_DIR = process.env.PUBLIC_DIR || '/media/public/curated';
const PLAYBACK_PATH = process.env.PLAYBACK_PATH || '/media/playback';
const COMPILATIONS_PATH = process.env.COMPILATIONS_PATH || '/media/compilations';
const VIDEOS_PATH = process.env.VIDEOS_PATH || '/media/videos';
const QUICKIES_PATH = process.env.QUICKIES_PATH || '/media/quickies';
const THUMBNAILS_DIR = process.env.DATA_DIR
  ? join(process.env.DATA_DIR, 'thumbnails')
  : '/media/bunker-admin/Internal/plex/xxx/media-manager/data/thumbnails';

type MediaCategory = 'compilations' | 'curated' | 'playback' | 'videos' | 'quickies';

const CATEGORY_PATHS: Record<MediaCategory, string> = {
  curated: PUBLIC_DIR,
  playback: PLAYBACK_PATH,
  compilations: COMPILATIONS_PATH,
  videos: VIDEOS_PATH,
  quickies: QUICKIES_PATH,
};

// Maps category to nginx video URL prefix for direct file serving
const CATEGORY_NGINX_PREFIX: Record<MediaCategory, string> = {
  curated: '/videos/public/',
  playback: '/videos/playback/',
  compilations: '/videos/compilations/',
  videos: '/videos/videos/',
  quickies: '/videos/quickies/',
};

// Build a direct nginx video URL from the file path and category
function buildNginxVideoUrl(filePath: string, category: string): string {
  const filename = basename(filePath);
  const prefix = CATEGORY_NGINX_PREFIX[category as MediaCategory] || '/videos/';
  return prefix + encodeURIComponent(filename);
}

// Build a direct nginx thumbnail URL from the full thumbnail path
function buildNginxThumbnailUrl(thumbnailPath: string): string {
  const filename = basename(thumbnailPath);
  return '/thumbnails/' + encodeURIComponent(filename);
}

// Rate limiting map for comments (sessionId -> timestamps)
const commentRateLimit = new Map<string, number[]>();
const COMMENT_RATE_LIMIT = 5; // max comments
const COMMENT_RATE_WINDOW = 60000; // per minute

// User agent parser helper
function parseUserAgent(ua: string): { deviceType: string; browser: string; os: string } {
  // Default values
  let deviceType = 'desktop';
  let browser = 'Unknown';
  let os = 'Unknown';

  // Device type detection
  if (/mobile/i.test(ua)) {
    deviceType = 'mobile';
  } else if (/tablet|ipad/i.test(ua)) {
    deviceType = 'tablet';
  }

  // Browser detection
  if (/firefox/i.test(ua)) {
    browser = 'Firefox';
  } else if (/edg/i.test(ua)) {
    browser = 'Edge';
  } else if (/chrome/i.test(ua)) {
    browser = 'Chrome';
  } else if (/safari/i.test(ua)) {
    browser = 'Safari';
  } else if (/opera|opr/i.test(ua)) {
    browser = 'Opera';
  }

  // OS detection
  if (/windows/i.test(ua)) {
    os = 'Windows';
  } else if (/mac os|macos/i.test(ua)) {
    os = 'macOS';
  } else if (/linux/i.test(ua)) {
    os = 'Linux';
  } else if (/android/i.test(ua)) {
    os = 'Android';
  } else if (/ios|iphone|ipad/i.test(ua)) {
    os = 'iOS';
  }

  return { deviceType, browser, os };
}

// ==========================================
// Activity Feed SSE Infrastructure
// ==========================================

interface ActivityEvent {
  type: 'finish' | 'comment' | 'view' | 'new_media' | 'reaction';
  mediaId: number;
  mediaTitle: string;
  username: string;
  timestamp: string;
  preview?: string;
  category?: MediaCategory;
  isTrusted?: boolean;
  // Reaction-specific fields
  reactionType?: string;
  reactionEmoji?: string;
  videoTimestamp?: number;
  formattedTime?: string;
}

const activitySubscribers = new Set<(data: string) => void>();

// Exported for use by other routes (e.g., reactions)
export function broadcastActivityEvent(event: ActivityEvent) {
  const message = JSON.stringify({ type: 'event', event });
  for (const subscriber of activitySubscribers) {
    try {
      subscriber(message);
    } catch {
      // Subscriber might be disconnected
    }
  }
}

// ==========================================
// Chat Reply Notification SSE Infrastructure
// ==========================================

interface ChatNotification {
  type: 'chat_reply';
  mediaId: number;
  mediaTitle: string;
  username: string;
  preview: string;
  timestamp: string;
  category: MediaCategory;
}

// Map of userId -> subscriber function for targeted notifications
const chatNotificationSubscribers = new Map<number, (data: string) => void>();

function broadcastChatReplyNotification(targetUserId: number, notification: ChatNotification) {
  const subscriber = chatNotificationSubscribers.get(targetUserId);
  if (subscriber) {
    try {
      subscriber(JSON.stringify(notification));
    } catch {
      // Subscriber might be disconnected
      chatNotificationSubscribers.delete(targetUserId);
    }
  }
}

// Cache for session -> username mapping (TTL: 5 minutes)
const usernameCache = new Map<string, { username: string | null; expires: number }>();
const USERNAME_CACHE_TTL = 5 * 60 * 1000;

async function getUsernameFromSession(sessionId: string): Promise<string> {
  const cached = usernameCache.get(sessionId);
  if (cached && cached.expires > Date.now()) {
    return cached.username || 'Anonymous';
  }

  // Look up user linked to this session
  const user = await db.query.users.findFirst({
    where: eq(schema.users.linkedSessionId, sessionId),
  });

  const username = user?.username || null;
  usernameCache.set(sessionId, { username, expires: Date.now() + USERNAME_CACHE_TTL });

  return username || 'Anonymous';
}

// Batch fetch usernames for multiple session IDs (eliminates N+1 queries)
async function batchGetUsernamesFromSessions(sessionIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uncachedIds: string[] = [];
  const now = Date.now();

  // Check cache first
  for (const sessionId of sessionIds) {
    const cached = usernameCache.get(sessionId);
    if (cached && cached.expires > now) {
      result.set(sessionId, cached.username || 'Anonymous');
    } else {
      uncachedIds.push(sessionId);
    }
  }

  // Batch fetch uncached users
  if (uncachedIds.length > 0) {
    const users = await db.select({
      linkedSessionId: schema.users.linkedSessionId,
      username: schema.users.username,
    })
      .from(schema.users)
      .where(inArray(schema.users.linkedSessionId, uncachedIds));

    // Create lookup map from results
    const userMap = new Map(users.map(u => [u.linkedSessionId, u.username]));

    // Update cache and results
    for (const sessionId of uncachedIds) {
      const username = userMap.get(sessionId) || null;
      usernameCache.set(sessionId, { username, expires: now + USERNAME_CACHE_TTL });
      result.set(sessionId, username || 'Anonymous');
    }
  }

  return result;
}

function checkCommentRateLimit(sessionId: string): boolean {
  const now = Date.now();
  const timestamps = commentRateLimit.get(sessionId) || [];
  const recentTimestamps = timestamps.filter(t => now - t < COMMENT_RATE_WINDOW);

  if (recentTimestamps.length >= COMMENT_RATE_LIMIT) {
    return false;
  }

  recentTimestamps.push(now);
  commentRateLimit.set(sessionId, recentTimestamps);
  return true;
}

export async function publicRoutes(fastify: FastifyInstance) {
  // Apply geo-blocking to all public routes
  fastify.addHook('preHandler', geoBlockingMiddleware);

  // Helper: batch fetch performers for a set of media IDs
  async function batchFetchPerformers(mediaIds: number[]) {
    const map = new Map<number, { id: number; name: string; slug: string; profileImageUrl: string | null }[]>();
    if (mediaIds.length === 0) return map;

    const rows = await db.select({
      mediaId: schema.publicMediaPerformers.mediaId,
      performerId: schema.performers.id,
      name: schema.performers.name,
      slug: schema.performers.slug,
      faceCropPath: schema.performerFaces.faceCropPath,
    })
      .from(schema.publicMediaPerformers)
      .innerJoin(schema.performers, eq(schema.publicMediaPerformers.performerId, schema.performers.id))
      .leftJoin(schema.performerFaces, eq(schema.performers.primaryFaceId, schema.performerFaces.id))
      .where(and(
        inArray(schema.publicMediaPerformers.mediaId, mediaIds),
        eq(schema.performers.isPublic, true)
      ));

    for (const row of rows) {
      if (!map.has(row.mediaId)) {
        map.set(row.mediaId, []);
      }
      map.get(row.mediaId)!.push({
        id: row.performerId,
        name: row.name,
        slug: row.slug,
        profileImageUrl: row.faceCropPath ? getFaceCropServePath(row.faceCropPath) : null,
      });
    }
    return map;
  }

  // ==========================================
  // Age Verification Mode (Public)
  // ==========================================

  // Get current age verification mode (no auth required)
  fastify.get('/age-verification-mode', async (request, reply) => {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'age_verification_mode'),
    });

    return {
      mode: (setting?.value as 'none' | 'challenge' | 'verified') || 'none',
    };
  });

  // ==========================================
  // Session Management
  // ==========================================

  // Create or update session
  fastify.post('/session', async (request, reply) => {
    const { deviceId } = request.body as { deviceId?: string };

    if (!deviceId || typeof deviceId !== 'string' || deviceId.length < 10) {
      return reply.status(400).send({ error: 'Valid deviceId required' });
    }

    // Get client info
    const ip = request.ip;
    const userAgent = request.headers['user-agent'] || '';
    const { deviceType, browser, os } = parseUserAgent(userAgent);

    // Lookup geographic info from IP
    const geo = lookupIP(ip);

    // Upsert session
    const existing = await db.query.sessions.findFirst({
      where: eq(schema.sessions.id, deviceId),
    });

    if (existing) {
      // Return visit - increment counter and update device info
      await db.update(schema.sessions)
        .set({
          lastSeenAt: new Date(),
          ipAddress: ip,
          userAgent: userAgent,
          deviceType,
          browser,
          os,
          visitCount: sql`COALESCE(visit_count, 1) + 1`,
          // Update geo if missing from previous visits
          ...(existing.country ? {} : {
            country: geo?.country ?? null,
            countryName: geo?.countryName ?? null,
            region: geo?.region ?? null,
            city: geo?.city ?? null,
            timezone: geo?.timezone ?? null,
            latitude: geo?.latitude ?? null,
            longitude: geo?.longitude ?? null,
          }),
        })
        .where(eq(schema.sessions.id, deviceId));
    } else {
      // New session
      const now = new Date();
      await db.insert(schema.sessions).values({
        id: deviceId,
        createdAt: now,
        lastSeenAt: now,
        firstSeenAt: now,
        ipAddress: ip,
        userAgent: userAgent,
        deviceType,
        browser,
        os,
        visitCount: 1,
        // Geographic info from GeoIP
        country: geo?.country ?? null,
        countryName: geo?.countryName ?? null,
        region: geo?.region ?? null,
        city: geo?.city ?? null,
        timezone: geo?.timezone ?? null,
        latitude: geo?.latitude ?? null,
        longitude: geo?.longitude ?? null,
      });
    }

    return { success: true, sessionId: deviceId };
  });

  // Heartbeat - updates lastSeenAt and device info
  fastify.post('/session/heartbeat', async (request, reply) => {
    const deviceId = request.headers['x-device-id'] as string;

    if (!deviceId || typeof deviceId !== 'string' || deviceId.length < 10) {
      return reply.status(400).send({ error: 'Valid x-device-id header required' });
    }

    // Check if session exists
    const existing = await db.query.sessions.findFirst({
      where: eq(schema.sessions.id, deviceId),
    });

    if (!existing) {
      return reply.status(404).send({ error: 'Session not found' });
    }

    // Get client info
    const ip = request.ip;
    const userAgent = request.headers['user-agent'] || '';
    const { deviceType, browser, os } = parseUserAgent(userAgent);

    // Update session
    await db.update(schema.sessions)
      .set({
        lastSeenAt: new Date(),
        ipAddress: ip,
        userAgent: userAgent,
        deviceType,
        browser,
        os,
      })
      .where(eq(schema.sessions.id, deviceId));

    return { success: true };
  });

  // ==========================================
  // Activity Feed SSE
  // ==========================================

  // Get recent activity from existing tables (last 24 hours)
  // Optimized: Uses batch username lookups instead of N+1 queries
  async function getRecentActivity(limit: number): Promise<ActivityEvent[]> {
    const events: ActivityEvent[] = [];
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Fetch all data in parallel for better performance
    const [recentUpvotes, recentComments, recentViews, recentReactions, recentMedia] = await Promise.all([
      // Get recent upvotes (finish events) - last 24 hours
      db.select({
        mediaId: schema.upvotes.mediaId,
        sessionId: schema.upvotes.sessionId,
        createdAt: schema.upvotes.createdAt,
        mediaTitle: schema.publicMedia.filename,
        category: schema.publicMedia.category,
      })
        .from(schema.upvotes)
        .innerJoin(schema.publicMedia, eq(schema.upvotes.mediaId, schema.publicMedia.id))
        .where(gte(schema.upvotes.createdAt, twentyFourHoursAgo))
        .orderBy(desc(schema.upvotes.createdAt))
        .limit(limit),

      // Get recent comments - last 24 hours
      db.select({
        mediaId: schema.comments.mediaId,
        sessionId: schema.comments.sessionId,
        userId: schema.comments.userId,
        content: schema.comments.content,
        createdAt: schema.comments.createdAt,
        mediaTitle: schema.publicMedia.filename,
        category: schema.publicMedia.category,
        username: schema.users.username,
      })
        .from(schema.comments)
        .innerJoin(schema.publicMedia, eq(schema.comments.mediaId, schema.publicMedia.id))
        .leftJoin(schema.users, eq(schema.comments.userId, schema.users.id))
        .where(gte(schema.comments.createdAt, twentyFourHoursAgo))
        .orderBy(desc(schema.comments.createdAt))
        .limit(limit),

      // Get recent views - last 24 hours
      db.select({
        mediaId: schema.views.mediaId,
        sessionId: schema.views.sessionId,
        createdAt: schema.views.createdAt,
        mediaTitle: schema.publicMedia.filename,
        category: schema.publicMedia.category,
      })
        .from(schema.views)
        .innerJoin(schema.publicMedia, eq(schema.views.mediaId, schema.publicMedia.id))
        .where(gte(schema.views.createdAt, twentyFourHoursAgo))
        .orderBy(desc(schema.views.createdAt))
        .limit(limit),

      // Get recent reactions - last 24 hours
      db.select({
        mediaId: schema.videoReactions.mediaId,
        userId: schema.videoReactions.userId,
        reactionType: schema.videoReactions.reactionType,
        videoTimestamp: schema.videoReactions.videoTimestamp,
        createdAt: schema.videoReactions.createdAt,
        mediaTitle: schema.publicMedia.filename,
        category: schema.publicMedia.category,
        username: schema.users.username,
      })
        .from(schema.videoReactions)
        .innerJoin(schema.publicMedia, eq(schema.videoReactions.mediaId, schema.publicMedia.id))
        .innerJoin(schema.users, eq(schema.videoReactions.userId, schema.users.id))
        .where(gte(schema.videoReactions.createdAt, twentyFourHoursAgo))
        .orderBy(desc(schema.videoReactions.createdAt))
        .limit(limit),

      // Get new media - last 24 hours
      db.select({
        id: schema.publicMedia.id,
        filename: schema.publicMedia.filename,
        category: schema.publicMedia.category,
        createdAt: schema.publicMedia.createdAt,
      })
        .from(schema.publicMedia)
        .where(gte(schema.publicMedia.createdAt, twentyFourHoursAgo))
        .orderBy(desc(schema.publicMedia.createdAt))
        .limit(limit),
    ]);

    // Collect all unique sessionIds that need username lookup
    const sessionIds = new Set<string>();
    for (const upvote of recentUpvotes) sessionIds.add(upvote.sessionId);
    for (const view of recentViews) sessionIds.add(view.sessionId);

    // Batch fetch all usernames at once (eliminates N+1 queries)
    const usernameMap = await batchGetUsernamesFromSessions([...sessionIds]);

    // Collect all user IDs that have privacy settings to check
    const userIdsToCheck = new Set<number>();
    for (const comment of recentComments) {
      if (comment.userId) userIdsToCheck.add(comment.userId);
    }
    for (const reaction of recentReactions) {
      if (reaction.userId) userIdsToCheck.add(reaction.userId);
    }

    // Batch fetch privacy settings for all users
    const privacySettingsMap = await batchGetPrivacySettings([...userIdsToCheck]);

    // Build events using the pre-fetched username map and privacy settings
    for (const upvote of recentUpvotes) {
      // For finishes (upvotes), we check hidePublicFinishes
      // But upvotes are tied to sessions, not users, so we need to find the user
      // Skip if we can't determine the user (anonymous) - they default to visible
      events.push({
        type: 'finish',
        mediaId: upvote.mediaId,
        mediaTitle: upvote.mediaTitle,
        username: usernameMap.get(upvote.sessionId) || 'Anonymous',
        timestamp: upvote.createdAt?.toISOString() || new Date().toISOString(),
        category: upvote.category as MediaCategory,
      });
    }

    for (const comment of recentComments) {
      // Check if user wants to anonymize their public comments
      const privacySettings = comment.userId ? privacySettingsMap.get(comment.userId) : null;
      const shouldAnonymize = privacySettings?.anonymizePublicComments === true;

      events.push({
        type: 'comment',
        mediaId: comment.mediaId,
        mediaTitle: comment.mediaTitle,
        username: shouldAnonymize ? 'Anonymous' : (comment.username || 'Anonymous'),
        timestamp: comment.createdAt?.toISOString() || new Date().toISOString(),
        preview: comment.content.substring(0, 50) + (comment.content.length > 50 ? '...' : ''),
        category: comment.category as MediaCategory,
      });
    }

    for (const view of recentViews) {
      events.push({
        type: 'view',
        mediaId: view.mediaId,
        mediaTitle: view.mediaTitle,
        username: usernameMap.get(view.sessionId) || 'Anonymous',
        timestamp: view.createdAt?.toISOString() || new Date().toISOString(),
        category: view.category as MediaCategory,
      });
    }

    for (const reaction of recentReactions) {
      // Check if user wants to hide their public reactions
      const privacySettings = reaction.userId ? privacySettingsMap.get(reaction.userId) : null;
      if (privacySettings?.hidePublicReactions === true) {
        continue; // Skip this reaction
      }

      events.push({
        type: 'reaction',
        mediaId: reaction.mediaId,
        mediaTitle: reaction.mediaTitle,
        username: reaction.username,
        timestamp: reaction.createdAt?.toISOString() || new Date().toISOString(),
        reactionType: reaction.reactionType,
        reactionEmoji: REACTION_EMOJIS[reaction.reactionType as keyof typeof REACTION_EMOJIS] || '👍',
        videoTimestamp: reaction.videoTimestamp,
        formattedTime: formatVideoTime(reaction.videoTimestamp),
        category: reaction.category as MediaCategory,
      });
    }

    for (const media of recentMedia) {
      events.push({
        type: 'new_media',
        mediaId: media.id,
        mediaTitle: media.filename,
        username: 'System',
        timestamp: media.createdAt?.toISOString() || new Date().toISOString(),
        category: media.category as MediaCategory,
      });
    }

    // Sort all events by timestamp descending and take the limit
    events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return events.slice(0, limit);
  }

  // SSE endpoint for activity stream
  fastify.get('/activity/stream', async (request, reply) => {
    // Set SSE headers
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    // Send initial batch of recent activity
    try {
      const initialEvents = await getRecentActivity(20);
      reply.raw.write(`data: ${JSON.stringify({ type: 'initial', events: initialEvents })}\n\n`);
    } catch (err) {
      console.error('Error fetching initial activity:', err);
      reply.raw.write(`data: ${JSON.stringify({ type: 'initial', events: [] })}\n\n`);
    }

    // Subscribe to new events
    const subscriber = (data: string) => {
      reply.raw.write(`data: ${data}\n\n`);
    };

    activitySubscribers.add(subscriber);

    // Heartbeat to keep connection alive
    const heartbeat = setInterval(() => {
      reply.raw.write(': heartbeat\n\n');
    }, 30000);

    // Clean up on disconnect
    request.raw.on('close', () => {
      activitySubscribers.delete(subscriber);
      clearInterval(heartbeat);
    });
  });

  // SSE endpoint for chat notifications (authenticated users only)
  // Note: EventSource doesn't support custom headers, so we accept token as query param
  fastify.get('/chat-notifications/stream', async (request, reply) => {
    const query = request.query as { token?: string };
    let userId: number | null = null;

    // Try to get userId from Authorization header first (for fetch-based clients)
    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      try {
        // Import jwt verification
        const jwt = await import('jsonwebtoken');
        if (!process.env.JWT_SECRET) {
          return reply.status(500).send({ error: 'Server configuration error' });
        }
        const decoded = jwt.default.verify(token, process.env.JWT_SECRET) as { userId: number };
        userId = decoded.userId;
      } catch {
        // Token invalid, try query param
      }
    }

    // Fallback to query param token (for EventSource clients)
    if (!userId && query.token) {
      try {
        const jwt = await import('jsonwebtoken');
        if (!process.env.JWT_SECRET) {
          return reply.status(500).send({ error: 'Server configuration error' });
        }
        const decoded = jwt.default.verify(query.token, process.env.JWT_SECRET) as { userId: number };
        userId = decoded.userId;
      } catch {
        return reply.status(401).send({ error: 'Invalid token' });
      }
    }

    if (!userId) {
      return reply.status(401).send({ error: 'Authentication required for chat notifications' });
    }

    // Set SSE headers
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    // Send initial connection confirmation
    reply.raw.write(`data: ${JSON.stringify({ type: 'connected', userId })}\n\n`);

    // Subscribe to notifications
    const subscriber = (data: string) => {
      reply.raw.write(`data: ${data}\n\n`);
    };

    chatNotificationSubscribers.set(userId, subscriber);

    // Heartbeat to keep connection alive
    const heartbeat = setInterval(() => {
      reply.raw.write(': heartbeat\n\n');
    }, 30000);

    // Clean up on disconnect
    request.raw.on('close', () => {
      chatNotificationSubscribers.delete(userId);
      clearInterval(heartbeat);
    });
  });

  // ==========================================
  // Public Media Scan
  // ==========================================

  // Scan public directories and populate publicMedia table
  fastify.post('/scan', async (request, reply) => {
    const results = {
      scanned: 0,
      added: 0,
      updated: 0,
      removed: 0,
      errors: [] as string[],
    };

    for (const [category, dirPath] of Object.entries(CATEGORY_PATHS) as [MediaCategory, string][]) {
      try {
        const files = await readdir(dirPath);
        const videoFiles = files.filter(f =>
          f.endsWith('.mp4') || f.endsWith('.webm') || f.endsWith('.mkv')
        );

        for (const filename of videoFiles) {
          const filePath = join(dirPath, filename);
          results.scanned++;

          try {
            // Check if already exists
            const existing = await db.query.publicMedia.findFirst({
              where: eq(schema.publicMedia.path, filePath),
            });

            // Get metadata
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
            };

            if (existing) {
              await db.update(schema.publicMedia)
                .set(mediaData)
                .where(eq(schema.publicMedia.id, existing.id));
              results.updated++;
            } else {
              const [inserted] = await db.insert(schema.publicMedia).values({
                ...mediaData,
                viewCount: 0,
                upvoteCount: 0,
                commentCount: 0,
                totalWatchTime: 0,
                createdAt: new Date(),
              }).returning();
              results.added++;

              // Auto-tag with performers from digest (if any)
              try {
                await autoTagPublicMediaWithPerformers(inserted.id, filePath);
              } catch (perfTagErr) {
                console.warn('Auto-tagging performers failed:', perfTagErr);
              }

              // Broadcast activity event for new media
              broadcastActivityEvent({
                type: 'new_media',
                mediaId: inserted.id,
                mediaTitle: filename,
                username: 'System',
                timestamp: new Date().toISOString(),
                category,
              });
            }
          } catch (err) {
            results.errors.push(`${filename}: ${err instanceof Error ? err.message : 'Unknown error'}`);
          }
        }
      } catch (err) {
        results.errors.push(`${category}: ${err instanceof Error ? err.message : 'Directory not accessible'}`);
      }
    }

    // Clean up stale entries - remove entries for files that no longer exist
    const allMedia = await db.select({ id: schema.publicMedia.id, path: schema.publicMedia.path })
      .from(schema.publicMedia);

    for (const media of allMedia) {
      if (!existsSync(media.path)) {
        await db.delete(schema.publicMedia).where(eq(schema.publicMedia.id, media.id));
        results.removed++;
      }
    }

    return results;
  });

  // ==========================================
  // Public Media List/Detail
  // ==========================================

  // List public media with optional category filter
  fastify.get('/media', { preHandler: optionalAuthMiddleware }, async (request, reply) => {
    const deviceId = request.headers['x-device-id'] as string | undefined;

    // Check if user is approved (unlocks locked content)
    // Use JWT status if available (avoids DB query), fall back to DB lookup for older tokens
    let isApprovedUser = false;
    if (request.user) {
      if (request.user.status) {
        isApprovedUser = request.user.status === 'approved';
      } else {
        const user = await db.query.users.findFirst({
          where: eq(schema.users.id, request.user.userId),
        });
        isApprovedUser = user?.status === 'approved';
      }
    }
    const query = request.query as {
      category?: MediaCategory;
      sort?: 'recent' | 'popular' | 'most_viewed' | 'random';
      search?: string;
      orientation?: 'horizontal' | 'vertical';
      quality?: string;
      tags?: string; // comma-separated tag IDs
      performer?: string; // performer ID
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 200);
    const offset = parseInt(query.offset || '0');

    // Parse tag IDs if provided
    const tagIds = query.tags
      ? query.tags.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id))
      : [];

    const conditions = [];
    if (query.category) {
      conditions.push(eq(schema.publicMedia.category, query.category));
    }
    if (query.search && query.search.trim()) {
      conditions.push(like(schema.publicMedia.filename, `%${escapeLikePattern(query.search.trim())}%`));
    }
    if (query.orientation) {
      // Convert 'horizontal'/'vertical' to 'H'/'V' for database
      const orientationValue = query.orientation === 'vertical' ? 'V' : 'H';
      conditions.push(eq(schema.publicMedia.orientation, orientationValue));
    }
    if (query.quality) {
      conditions.push(eq(schema.publicMedia.quality, query.quality));
    }

    // Filter by tags if provided (media must have ALL selected tags)
    if (tagIds.length > 0) {
      // Subquery: find media IDs that have all the selected tags
      const mediaWithAllTags = db.select({ mediaId: schema.publicMediaTags.mediaId })
        .from(schema.publicMediaTags)
        .where(inArray(schema.publicMediaTags.tagId, tagIds))
        .groupBy(schema.publicMediaTags.mediaId)
        .having(sql`count(DISTINCT ${schema.publicMediaTags.tagId}) = ${tagIds.length}`);

      conditions.push(inArray(schema.publicMedia.id, mediaWithAllTags));
    }

    // Filter by performer if provided
    const performerId = query.performer ? parseInt(query.performer) : null;
    if (performerId && !isNaN(performerId)) {
      const mediaWithPerformer = db.select({ mediaId: schema.publicMediaPerformers.mediaId })
        .from(schema.publicMediaPerformers)
        .where(eq(schema.publicMediaPerformers.performerId, performerId));
      conditions.push(inArray(schema.publicMedia.id, mediaWithPerformer));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    // Determine sort order
    let orderBy;
    switch (query.sort) {
      case 'popular':
        orderBy = desc(schema.publicMedia.upvoteCount);
        break;
      case 'most_viewed':
        orderBy = desc(schema.publicMedia.viewCount);
        break;
      case 'random':
        orderBy = sql`RANDOM()`;
        break;
      case 'recent':
      default:
        // For curated category, default to position-based ordering (playlist order)
        if (query.category === 'curated') {
          orderBy = asc(schema.publicMedia.position);
        } else {
          orderBy = desc(schema.publicMedia.createdAt);
        }
    }

    const [media, [{ total }]] = await Promise.all([
      db.select({
        id: schema.publicMedia.id,
        path: schema.publicMedia.path,
        filename: schema.publicMedia.filename,
        category: schema.publicMedia.category,
        durationSeconds: schema.publicMedia.durationSeconds,
        quality: schema.publicMedia.quality,
        orientation: schema.publicMedia.orientation,
        thumbnailPath: schema.publicMedia.thumbnailPath,
        viewCount: schema.publicMedia.viewCount,
        upvoteCount: schema.publicMedia.upvoteCount,
        commentCount: schema.publicMedia.commentCount,
        finishCount: schema.publicMedia.finishCount,
        totalWatchTime: schema.publicMedia.totalWatchTime,
        createdAt: schema.publicMedia.createdAt,
        isLocked: schema.publicMedia.isLocked,
        position: schema.publicMedia.position,
        uploaderId: schema.publicMedia.uploaderId,
      })
        .from(schema.publicMedia)
        .where(where)
        .limit(limit)
        .offset(offset)
        .orderBy(orderBy),
      db.select({ total: count() })
        .from(schema.publicMedia)
        .where(where),
    ]);

    // Fetch tags for all returned media items
    const mediaIds = media.map(m => m.id);
    let mediaTagsMap = new Map<number, { id: number; name: string; categoryId: number }[]>();

    if (mediaIds.length > 0) {
      const mediaTags = await db.select({
        mediaId: schema.publicMediaTags.mediaId,
        tagId: schema.tags.id,
        tagName: schema.tags.name,
        categoryId: schema.tags.categoryId,
      })
        .from(schema.publicMediaTags)
        .innerJoin(schema.tags, eq(schema.publicMediaTags.tagId, schema.tags.id))
        .where(inArray(schema.publicMediaTags.mediaId, mediaIds));

      // Group tags by media ID
      for (const mt of mediaTags) {
        if (!mediaTagsMap.has(mt.mediaId)) {
          mediaTagsMap.set(mt.mediaId, []);
        }
        mediaTagsMap.get(mt.mediaId)!.push({
          id: mt.tagId,
          name: mt.tagName,
          categoryId: mt.categoryId,
        });
      }
    }

    // Fetch performers for all returned media items
    const mediaPerformersMap = await batchFetchPerformers(mediaIds);

    // Add userUpvoted status if deviceId is present
    let mediaWithExtras;

    // Helper to enrich a media item with nginx URLs and exclude internal path
    const enrichMedia = (m: typeof media[number], userUpvoted: boolean) => {
      const isLocked = isApprovedUser ? false : m.isLocked;
      return {
        id: m.id,
        filename: m.filename,
        category: m.category,
        durationSeconds: m.durationSeconds,
        quality: m.quality,
        orientation: m.orientation,
        thumbnailPath: m.thumbnailPath,
        viewCount: m.viewCount,
        upvoteCount: m.upvoteCount,
        commentCount: m.commentCount,
        finishCount: m.finishCount,
        totalWatchTime: m.totalWatchTime,
        createdAt: m.createdAt,
        isLocked,
        position: m.position,
        uploaderId: m.uploaderId,
        userUpvoted,
        tags: mediaTagsMap.get(m.id) || [],
        performers: mediaPerformersMap.get(m.id) || [],
        // Direct nginx URLs for efficient serving
        thumbnailUrl: m.thumbnailPath ? buildNginxThumbnailUrl(m.thumbnailPath) : null,
        videoUrl: !isLocked ? buildNginxVideoUrl(m.path, m.category) : null,
      };
    };

    if (deviceId && media.length > 0) {
      const userUpvotes = await db.select({ mediaId: schema.upvotes.mediaId })
        .from(schema.upvotes)
        .where(and(
          eq(schema.upvotes.sessionId, deviceId),
          inArray(schema.upvotes.mediaId, mediaIds)
        ));

      const upvotedIds = new Set(userUpvotes.map(u => u.mediaId));
      mediaWithExtras = media.map(m => enrichMedia(m, upvotedIds.has(m.id)));
    } else {
      mediaWithExtras = media.map(m => enrichMedia(m, false));
    }

    return {
      data: mediaWithExtras,
      total,
      limit,
      offset,
    };
  });

  // List quickies with uploader info (for TikTok-style feed)
  fastify.get('/quickies', { preHandler: optionalAuthMiddleware }, async (request, reply) => {
    const deviceId = request.headers['x-device-id'] as string | undefined;

    const query = request.query as {
      sort?: 'recent' | 'popular' | 'random';
      limit?: string;
      offset?: string;
      orientation?: 'vertical' | 'horizontal';
      tags?: string; // Comma-separated tag IDs
      performer?: string; // performer ID
      search?: string;
      quality?: string;
    };

    const limit = Math.min(parseInt(query.limit || '20'), 100);
    const offset = parseInt(query.offset || '0');

    // Determine sort order
    let orderBy;
    switch (query.sort) {
      case 'popular':
        orderBy = desc(schema.publicMedia.upvoteCount);
        break;
      case 'random':
        orderBy = sql`RANDOM()`;
        break;
      case 'recent':
      default:
        orderBy = desc(schema.publicMedia.createdAt);
    }

    // Build where conditions
    const conditions: ReturnType<typeof eq>[] = [eq(schema.publicMedia.category, 'quickies')];

    // Add orientation filter if specified
    if (query.orientation) {
      const orientationValue = query.orientation === 'vertical' ? 'V' : 'H';
      conditions.push(eq(schema.publicMedia.orientation, orientationValue));
    }

    // Add quality filter
    if (query.quality && query.quality !== 'all') {
      conditions.push(eq(schema.publicMedia.quality, query.quality));
    }

    // Add search filter
    if (query.search) {
      conditions.push(like(schema.publicMedia.filename, `%${escapeLikePattern(query.search)}%`));
    }

    // Parse tag IDs
    const tagIds = query.tags
      ? query.tags.split(',').map(id => parseInt(id)).filter(id => !isNaN(id))
      : [];

    // If tags are specified, filter by tag
    let mediaIdsWithTags: number[] | null = null;
    if (tagIds.length > 0) {
      // Get media IDs that have ALL specified tags
      const mediaWithTags = await db.select({ mediaId: schema.publicMediaTags.mediaId })
        .from(schema.publicMediaTags)
        .where(inArray(schema.publicMediaTags.tagId, tagIds))
        .groupBy(schema.publicMediaTags.mediaId)
        .having(sql`count(distinct ${schema.publicMediaTags.tagId}) = ${tagIds.length}`);

      mediaIdsWithTags = mediaWithTags.map(m => m.mediaId);

      if (mediaIdsWithTags.length === 0) {
        // No media matches the tag filter
        return { data: [], total: 0, limit, offset };
      }

      conditions.push(inArray(schema.publicMedia.id, mediaIdsWithTags));
    }

    // Filter by performer if provided
    const performerId = query.performer ? parseInt(query.performer) : null;
    if (performerId && !isNaN(performerId)) {
      const mediaWithPerformer = db.select({ mediaId: schema.publicMediaPerformers.mediaId })
        .from(schema.publicMediaPerformers)
        .where(eq(schema.publicMediaPerformers.performerId, performerId));
      conditions.push(inArray(schema.publicMedia.id, mediaWithPerformer));
    }

    // Query quickies with left join to users for uploader info
    const quickies = await db.select({
      id: schema.publicMedia.id,
      path: schema.publicMedia.path,
      filename: schema.publicMedia.filename,
      category: schema.publicMedia.category,
      durationSeconds: schema.publicMedia.durationSeconds,
      quality: schema.publicMedia.quality,
      orientation: schema.publicMedia.orientation,
      thumbnailPath: schema.publicMedia.thumbnailPath,
      viewCount: schema.publicMedia.viewCount,
      upvoteCount: schema.publicMedia.upvoteCount,
      commentCount: schema.publicMedia.commentCount,
      finishCount: schema.publicMedia.finishCount,
      totalWatchTime: schema.publicMedia.totalWatchTime,
      createdAt: schema.publicMedia.createdAt,
      isLocked: schema.publicMedia.isLocked,
      position: schema.publicMedia.position,
      uploaderId: schema.publicMedia.uploaderId,
      uploaderUsername: schema.users.username,
    })
      .from(schema.publicMedia)
      .leftJoin(schema.users, eq(schema.publicMedia.uploaderId, schema.users.id))
      .where(and(...conditions))
      .orderBy(orderBy)
      .limit(limit)
      .offset(offset);

    // Get total count with same filters
    const [{ total }] = await db.select({ total: count() })
      .from(schema.publicMedia)
      .where(and(...conditions));

    // Fetch tags for all quickies
    const mediaIds = quickies.map(q => q.id);
    let mediaTagsMap = new Map<number, { id: number; name: string; categoryId: number }[]>();

    if (mediaIds.length > 0) {
      const mediaTags = await db.select({
        mediaId: schema.publicMediaTags.mediaId,
        tagId: schema.tags.id,
        tagName: schema.tags.name,
        categoryId: schema.tags.categoryId,
      })
        .from(schema.publicMediaTags)
        .innerJoin(schema.tags, eq(schema.publicMediaTags.tagId, schema.tags.id))
        .where(inArray(schema.publicMediaTags.mediaId, mediaIds));

      // Group tags by media ID
      for (const mt of mediaTags) {
        if (!mediaTagsMap.has(mt.mediaId)) {
          mediaTagsMap.set(mt.mediaId, []);
        }
        mediaTagsMap.get(mt.mediaId)!.push({
          id: mt.tagId,
          name: mt.tagName,
          categoryId: mt.categoryId,
        });
      }
    }

    // Fetch performers for all quickies
    const quickiePerformersMap = await batchFetchPerformers(mediaIds);

    // Add userUpvoted status, tags, and direct nginx URLs
    let quickiesWithExtras;

    const enrichQuickie = (q: typeof quickies[number], userUpvoted: boolean) => ({
      ...q,
      userUpvoted,
      tags: mediaTagsMap.get(q.id) || [],
      performers: quickiePerformersMap.get(q.id) || [],
      thumbnailUrl: q.thumbnailPath ? buildNginxThumbnailUrl(q.thumbnailPath) : null,
      videoUrl: buildNginxVideoUrl(q.path, q.category),
    });

    if (deviceId && quickies.length > 0) {
      const userUpvotes = await db.select({ mediaId: schema.upvotes.mediaId })
        .from(schema.upvotes)
        .where(and(
          eq(schema.upvotes.sessionId, deviceId),
          inArray(schema.upvotes.mediaId, mediaIds)
        ));

      const upvotedIds = new Set(userUpvotes.map(u => u.mediaId));
      quickiesWithExtras = quickies.map(q => enrichQuickie(q, upvotedIds.has(q.id)));
    } else {
      quickiesWithExtras = quickies.map(q => enrichQuickie(q, false));
    }

    return {
      data: quickiesWithExtras,
      total,
      limit,
      offset,
    };
  });

  // Get single media item
  fastify.get('/media/:id', { preHandler: optionalAuthMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const deviceId = request.headers['x-device-id'] as string | undefined;

    // Check if user is approved (unlocks locked content)
    let isApprovedUser = false;
    if (request.user) {
      if (request.user.status) {
        isApprovedUser = request.user.status === 'approved';
      } else {
        const user = await db.query.users.findFirst({
          where: eq(schema.users.id, request.user.userId),
        });
        isApprovedUser = user?.status === 'approved';
      }
    }

    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, parseInt(id)),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Check if current user has upvoted
    let userUpvoted = false;
    if (deviceId) {
      const upvote = await db.query.upvotes.findFirst({
        where: and(
          eq(schema.upvotes.mediaId, media.id),
          eq(schema.upvotes.sessionId, deviceId)
        ),
      });
      userUpvoted = !!upvote;
    }

    // Fetch tags and performers for this media
    const [mediaTags, mediaPerformersMap] = await Promise.all([
      db.select({
        id: schema.tags.id,
        name: schema.tags.name,
        categoryId: schema.tags.categoryId,
      })
        .from(schema.publicMediaTags)
        .innerJoin(schema.tags, eq(schema.publicMediaTags.tagId, schema.tags.id))
        .where(eq(schema.publicMediaTags.mediaId, media.id)),
      batchFetchPerformers([media.id]),
    ]);

    const isLocked = isApprovedUser ? false : media.isLocked;

    return {
      ...media,
      userUpvoted,
      isLocked,
      tags: mediaTags,
      performers: mediaPerformersMap.get(media.id) || [],
      thumbnailUrl: media.thumbnailPath ? buildNginxThumbnailUrl(media.thumbnailPath) : null,
      videoUrl: !isLocked ? buildNginxVideoUrl(media.path, media.category) : null,
    };
  });

  // ==========================================
  // Upvotes
  // ==========================================

  // Toggle upvote
  fastify.post('/media/:id/upvote', { preHandler: [sessionBanMiddleware, optionalAuthMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const deviceId = request.headers['x-device-id'] as string;

    if (!deviceId) {
      return reply.status(401).send({ error: 'X-Device-ID header required' });
    }

    const mediaId = parseInt(id);

    // Verify media exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Ensure session exists
    const session = await db.query.sessions.findFirst({
      where: eq(schema.sessions.id, deviceId),
    });

    if (!session) {
      await db.insert(schema.sessions).values({
        id: deviceId,
        createdAt: new Date(),
        lastSeenAt: new Date(),
      });
    }

    // Check existing upvote
    const existing = await db.query.upvotes.findFirst({
      where: and(
        eq(schema.upvotes.mediaId, mediaId),
        eq(schema.upvotes.sessionId, deviceId)
      ),
    });

    let upvoted: boolean;
    let newCount: number;

    if (existing) {
      // Remove upvote
      await db.delete(schema.upvotes).where(eq(schema.upvotes.id, existing.id));
      newCount = Math.max(0, (media.upvoteCount || 0) - 1);
      upvoted = false;
    } else {
      // Add upvote
      await db.insert(schema.upvotes).values({
        mediaId,
        sessionId: deviceId,
        createdAt: new Date(),
      });
      newCount = (media.upvoteCount || 0) + 1;
      upvoted = true;

      // Broadcast activity event - use authenticated username if available
      let username = 'Anonymous';
      let isTrusted = false;
      if (request.user) {
        const user = await db.query.users.findFirst({
          where: eq(schema.users.id, request.user.userId),
        });
        username = user?.username || 'Anonymous';
        isTrusted = user?.isTrusted || false;
      } else {
        username = await getUsernameFromSession(deviceId);
      }
      broadcastActivityEvent({
        type: 'finish',
        mediaId,
        mediaTitle: media.filename,
        username,
        timestamp: new Date().toISOString(),
        category: media.category,
        isTrusted,
      });
    }

    // Update denormalized count
    await db.update(schema.publicMedia)
      .set({ upvoteCount: newCount })
      .where(eq(schema.publicMedia.id, mediaId));

    // Track achievement progress for authenticated users
    // Upvoting = "I finished to this" - record as a finish event
    if (request.user && upvoted) {
      try {
        // Record finish event (this also updates streak and checks achievements)
        await recordFinish(request.user.userId, mediaId, deviceId);
      } catch (err) {
        // Don't fail the request if achievement tracking fails
        console.error('Failed to track finish:', err);
      }
    }

    return { upvoted, upvoteCount: newCount };
  });

  // Get upvote status
  fastify.get('/media/:id/upvote', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deviceId = request.headers['x-device-id'] as string;

    if (!deviceId) {
      return { upvoted: false };
    }

    const upvote = await db.query.upvotes.findFirst({
      where: and(
        eq(schema.upvotes.mediaId, parseInt(id)),
        eq(schema.upvotes.sessionId, deviceId)
      ),
    });

    return { upvoted: !!upvote };
  });

  // ==========================================
  // Comments
  // ==========================================

  // List comments for media
  fastify.get('/media/:id/comments', async (request) => {
    const { id } = request.params as { id: string };
    const query = request.query as { limit?: string; offset?: string };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const mediaId = parseInt(id);

    // Get moderation settings for placeholder visibility
    const settings = await getModerationSettings();

    // Query includes isHidden field to determine visibility
    const [allComments, [{ total }]] = await Promise.all([
      db.select({
        id: schema.comments.id,
        mediaId: schema.comments.mediaId,
        sessionId: schema.comments.sessionId,
        userId: schema.comments.userId,
        content: schema.comments.content,
        createdAt: schema.comments.createdAt,
        username: schema.users.username,
        isTrusted: schema.users.isTrusted,
        safetyStatus: schema.comments.safetyStatus,
        safetyCategories: schema.comments.safetyCategories,
        moderationStatus: schema.commentModeration.status,
        moderatedAt: schema.commentModeration.moderatedAt,
        isHidden: schema.comments.isHidden,
        hiddenReason: schema.comments.hiddenReason,
      })
        .from(schema.comments)
        .leftJoin(schema.users, eq(schema.comments.userId, schema.users.id))
        .leftJoin(schema.commentModeration, eq(schema.comments.id, schema.commentModeration.commentId))
        .where(eq(schema.comments.mediaId, mediaId))
        .limit(limit)
        .offset(offset)
        .orderBy(desc(schema.comments.createdAt)),
      db.select({ total: count() })
        .from(schema.comments)
        .where(eq(schema.comments.mediaId, mediaId)),
    ]);

    // Filter or transform hidden comments based on settings
    type CommentRow = typeof allComments[number];

    // Map hidden reasons to user-friendly messages
    const hiddenReasonMessages: Record<string, string> = {
      ai_flagged: '[Comment flagged by safety filter]',
      word_filter: '[Comment contains prohibited content]',
      spam: '[Comment flagged as spam]',
      manual: '[Comment removed by moderator]',
      rate_limit: '[Comment flagged for rate limiting]',
      duplicate: '[Duplicate comment removed]',
      link: '[Comment contains prohibited links]',
    };

    const comments = allComments.map((comment: CommentRow) => {
      if (comment.isHidden) {
        if (settings.showHiddenPlaceholder) {
          // Show placeholder with reason instead of generic message
          const placeholder = comment.hiddenReason
            ? hiddenReasonMessages[comment.hiddenReason] || '[Comment under review]'
            : '[Comment under review]';
          return {
            ...comment,
            content: placeholder,
            isPlaceholder: true,
          };
        }
        // Hide completely - will be filtered out
        return null;
      }
      return { ...comment, isPlaceholder: false };
    }).filter((c): c is NonNullable<typeof c> => c !== null);

    // Calculate visible total if not showing placeholders
    const visibleTotal = settings.showHiddenPlaceholder
      ? total
      : allComments.filter((c: CommentRow) => !c.isHidden).length;

    return { data: comments, total: visibleTotal, limit, offset };
  });

  // Add comment (requires approved user)
  fastify.post('/media/:id/comments', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { content } = request.body as { content?: string };

    // User is verified by middleware
    const userId = request.user!.userId;
    const deviceId = request.deviceId;

    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      return reply.status(400).send({ error: 'Comment content required' });
    }

    if (content.length > 124) {
      return reply.status(400).send({ error: 'Comment too long (max 124 characters)' });
    }

    // Rate limiting (use sessionId if available, otherwise use string version of userId)
    const rateLimitKey = deviceId || `user_${userId}`;
    if (!checkCommentRateLimit(rateLimitKey)) {
      return reply.status(429).send({ error: 'Too many comments. Please wait a moment.' });
    }

    const mediaId = parseInt(id);

    // Verify media exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Ensure session exists if deviceId is provided
    if (deviceId) {
      const session = await db.query.sessions.findFirst({
        where: eq(schema.sessions.id, deviceId),
      });

      if (!session) {
        await db.insert(schema.sessions).values({
          id: deviceId,
          createdAt: new Date(),
          lastSeenAt: new Date(),
        });
      }
    }

    // Get user's username for immediate response
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    // Run pre-publish moderation checks (word filter, spam detection)
    const moderationResult = await runPrePublishChecks(
      content.trim(),
      userId,
      deviceId || `user_${userId}`
    );

    // Block submission if required
    if (moderationResult.shouldBlock) {
      const reason = moderationResult.hiddenReason;
      if (reason === 'rate_limit') {
        return reply.status(429).send({ error: 'Comment rate limit exceeded. Please wait before posting again.' });
      } else if (reason === 'duplicate') {
        return reply.status(400).send({ error: 'Duplicate comment detected. Please write something different.' });
      } else if (reason === 'word_filter') {
        return reply.status(400).send({ error: 'Your comment contains prohibited content.' });
      } else if (reason === 'link') {
        return reply.status(400).send({ error: 'External links are not allowed in comments.' });
      }
      return reply.status(400).send({ error: 'Comment could not be posted.' });
    }

    // Insert comment with userId (may be hidden based on moderation)
    const [comment] = await db.insert(schema.comments).values({
      mediaId,
      sessionId: deviceId || `user_${userId}`,
      userId,
      content: content.trim(),
      createdAt: new Date(),
      safetyStatus: 'pending',
      // Apply pre-publish moderation
      isHidden: moderationResult.shouldHide,
      hiddenAt: moderationResult.shouldHide ? new Date() : null,
      hiddenReason: moderationResult.hiddenReason,
    }).returning();

    // Queue async AI safety check (may additionally hide based on AI categories)
    queueSafetyCheck(comment.id);

    // If word filter flagged the comment, create a moderation record for review
    if (moderationResult.shouldFlag && moderationResult.details.wordFilter?.matched) {
      await db.insert(schema.commentModeration).values({
        commentId: comment.id,
        status: 'pending',
        reason: `Word filter: ${moderationResult.details.wordFilter.words.join(', ')}`,
      }).onConflictDoNothing();
    }

    // Update denormalized count
    await db.update(schema.publicMedia)
      .set({ commentCount: (media.commentCount || 0) + 1 })
      .where(eq(schema.publicMedia.id, mediaId));

    // Broadcast activity event
    broadcastActivityEvent({
      type: 'comment',
      mediaId,
      mediaTitle: media.filename,
      username: user?.username || 'Anonymous',
      timestamp: new Date().toISOString(),
      preview: content.trim().substring(0, 50) + (content.trim().length > 50 ? '...' : ''),
      category: media.category,
      isTrusted: user?.isTrusted || false,
    });

    // Broadcast comment to users watching this chat via SSE
    broadcastCommentToVideo(mediaId, {
      id: comment.id,
      mediaId,
      username: user?.username || null,
      content: content.trim(),
      createdAt: comment.createdAt instanceof Date
        ? comment.createdAt.toISOString()
        : comment.createdAt,
      safetyStatus: comment.safetyStatus || 'pending',
      safetyCategories: null,
    });

    // Notify other users who have commented on this thread
    try {
      // Find all other users who have commented on this media
      const otherParticipants = await db
        .selectDistinct({ participantUserId: schema.comments.userId })
        .from(schema.comments)
        .where(and(
          eq(schema.comments.mediaId, mediaId),
          isNotNull(schema.comments.userId)
        ));

      const notification: ChatNotification = {
        type: 'chat_reply',
        mediaId,
        mediaTitle: media.filename,
        username: user?.username || 'Anonymous',
        preview: content.trim().substring(0, 50) + (content.trim().length > 50 ? '...' : ''),
        timestamp: new Date().toISOString(),
        category: media.category as MediaCategory,
      };

      // Send notification to each participant (except the commenter)
      for (const participant of otherParticipants) {
        if (participant.participantUserId && participant.participantUserId !== userId) {
          broadcastChatReplyNotification(participant.participantUserId, notification);
        }
      }
    } catch (err) {
      console.error('Failed to send chat reply notifications:', err);
    }

    // Track achievement progress
    try {
      await incrementUserStat(userId, 'comments', 1);
      await checkAndAwardAchievements(userId, 'comment');
    } catch (err) {
      console.error('Failed to track comment achievement:', err);
    }

    return {
      comment: {
        ...comment,
        username: user?.username || null,
        safetyStatus: comment.safetyStatus,
        safetyCategories: comment.safetyCategories,
      }
    };
  });

  // ==========================================
  // Views & Watch Time
  // ==========================================

  // Record view / update watch time
  fastify.post('/media/:id/view', { preHandler: [sessionBanMiddleware, optionalAuthMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const deviceId = request.headers['x-device-id'] as string;
    const { watchTimeSeconds } = request.body as { watchTimeSeconds?: number };

    if (!deviceId) {
      return reply.status(401).send({ error: 'X-Device-ID header required' });
    }

    const mediaId = parseInt(id);

    // Verify media exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Ensure session exists
    const session = await db.query.sessions.findFirst({
      where: eq(schema.sessions.id, deviceId),
    });

    if (!session) {
      await db.insert(schema.sessions).values({
        id: deviceId,
        createdAt: new Date(),
        lastSeenAt: new Date(),
      });
    }

    // Check existing view
    const existingView = await db.query.views.findFirst({
      where: and(
        eq(schema.views.mediaId, mediaId),
        eq(schema.views.sessionId, deviceId)
      ),
    });

    let isNewView = false;
    const newWatchTime = Math.max(0, Math.floor(watchTimeSeconds || 0));

    if (existingView) {
      // Update watch time (only if greater - no decreasing)
      const updatedWatchTime = Math.max(existingView.watchTimeSeconds || 0, newWatchTime);
      const watchTimeDiff = updatedWatchTime - (existingView.watchTimeSeconds || 0);

      await db.update(schema.views)
        .set({
          watchTimeSeconds: updatedWatchTime,
          lastUpdated: new Date(),
        })
        .where(eq(schema.views.id, existingView.id));

      // Update total watch time on media
      if (watchTimeDiff > 0) {
        await db.update(schema.publicMedia)
          .set({ totalWatchTime: (media.totalWatchTime || 0) + watchTimeDiff })
          .where(eq(schema.publicMedia.id, mediaId));
      }
    } else {
      // New view
      isNewView = true;
      await db.insert(schema.views).values({
        mediaId,
        sessionId: deviceId,
        watchTimeSeconds: newWatchTime,
        createdAt: new Date(),
        lastUpdated: new Date(),
      });

      // Update view count and total watch time
      await db.update(schema.publicMedia)
        .set({
          viewCount: (media.viewCount || 0) + 1,
          totalWatchTime: (media.totalWatchTime || 0) + newWatchTime,
        })
        .where(eq(schema.publicMedia.id, mediaId));

      // Broadcast activity event for new view - use authenticated username if available
      let username = 'Anonymous';
      let isTrusted = false;
      if (request.user) {
        const user = await db.query.users.findFirst({
          where: eq(schema.users.id, request.user.userId),
        });
        username = user?.username || 'Anonymous';
        isTrusted = user?.isTrusted || false;
      } else {
        username = await getUsernameFromSession(deviceId);
      }
      broadcastActivityEvent({
        type: 'view',
        mediaId,
        mediaTitle: media.filename,
        username,
        timestamp: new Date().toISOString(),
        category: media.category,
        isTrusted,
      });
    }

    // Track achievement progress for authenticated users
    if (request.user) {
      try {
        const userId = request.user.userId;
        const currentHour = new Date().getHours();

        // Update watch time
        if (newWatchTime > 0) {
          await incrementUserStat(userId, 'watchTime', newWatchTime);
        }

        // Track new video watched
        if (isNewView) {
          await incrementUserStat(userId, 'videosWatched', 1);
        }

        // Update day streak and time-based stats
        await updateDayStreak(userId);
        await updateTimeBasedStats(userId, currentHour);

        // Update session duration if watch time is significant
        if (newWatchTime >= 60) {
          await updateSessionDuration(userId, newWatchTime);
        }

        // Check and award relevant achievements
        await checkAndAwardAchievements(userId, 'view');
      } catch (err) {
        console.error('Failed to track view achievement:', err);
      }

      // Update user presence for friends feature (always update when watching a video)
      try {
        await updateUserPresence(request.user.userId, mediaId, true);
      } catch (err) {
        console.error('Failed to update user presence:', err);
      }
    }

    return {
      viewCount: isNewView ? (media.viewCount || 0) + 1 : media.viewCount || 0,
      isNewView,
    };
  });

  // Get view stats for media
  fastify.get('/media/:id/stats', async (request, reply) => {
    const { id } = request.params as { id: string };

    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, parseInt(id)),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    return {
      viewCount: media.viewCount || 0,
      upvoteCount: media.upvoteCount || 0,
      commentCount: media.commentCount || 0,
      totalWatchTime: media.totalWatchTime || 0,
    };
  });

  // ==========================================
  // Curated Playlist
  // ==========================================

  // Get curated playlist (all curated videos ordered by position)
  fastify.get('/curated/playlist', { preHandler: optionalAuthMiddleware }, async (request, reply) => {
    const deviceId = request.headers['x-device-id'] as string | undefined;

    // Check if user is approved (unlocks locked content)
    let isApprovedUser = false;
    if (request.user) {
      const user = await db.query.users.findFirst({
        where: eq(schema.users.id, request.user.userId),
      });
      isApprovedUser = user?.status === 'approved';
    }

    const media = await db.select()
      .from(schema.publicMedia)
      .where(eq(schema.publicMedia.category, 'curated'))
      .orderBy(asc(schema.publicMedia.position));

    // Add userUpvoted status if deviceId is present
    let mediaWithUpvotes;
    if (deviceId && media.length > 0) {
      const mediaIds = media.map(m => m.id);
      const userUpvotes = await db.select({ mediaId: schema.upvotes.mediaId })
        .from(schema.upvotes)
        .where(and(
          eq(schema.upvotes.sessionId, deviceId),
          inArray(schema.upvotes.mediaId, mediaIds)
        ));

      const upvotedIds = new Set(userUpvotes.map(u => u.mediaId));
      mediaWithUpvotes = media.map(m => ({
        ...m,
        userUpvoted: upvotedIds.has(m.id),
        isLocked: isApprovedUser ? false : m.isLocked,
      }));
    } else {
      mediaWithUpvotes = media.map(m => ({
        ...m,
        userUpvoted: false,
        isLocked: isApprovedUser ? false : m.isLocked,
      }));
    }

    return {
      data: mediaWithUpvotes,
      total: media.length,
    };
  });

  // ==========================================
  // Content Reports
  // ==========================================

  // Rate limiting map for reports (sessionId -> timestamps)
  const reportRateLimit = new Map<string, number[]>();
  const REPORT_RATE_LIMIT = 5; // max reports
  const REPORT_RATE_WINDOW = 3600000; // per hour (1 hour)

  function checkReportRateLimit(key: string): boolean {
    const now = Date.now();
    const timestamps = reportRateLimit.get(key) || [];
    const recentTimestamps = timestamps.filter(t => now - t < REPORT_RATE_WINDOW);

    if (recentTimestamps.length >= REPORT_RATE_LIMIT) {
      return false;
    }

    recentTimestamps.push(now);
    reportRateLimit.set(key, recentTimestamps);
    return true;
  }

  // Submit content report
  fastify.post('/media/:id/report', { preHandler: [sessionBanMiddleware, optionalAuthMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const deviceId = request.headers['x-device-id'] as string;
    const { reportType, description } = request.body as {
      reportType: string;
      description?: string;
    };

    // Validate report type
    const validTypes = ['inappropriate', 'spam', 'copyright', 'illegal', 'false_info', 'other'];
    if (!reportType || !validTypes.includes(reportType)) {
      return reply.status(400).send({ error: 'Invalid report type' });
    }

    // Validate description length
    if (description && description.length > 500) {
      return reply.status(400).send({ error: 'Description too long (max 500 characters)' });
    }

    // Require at least session ID
    if (!deviceId && !request.user) {
      return reply.status(401).send({ error: 'Session or authentication required' });
    }

    const mediaId = parseInt(id);

    // Verify media exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Rate limiting - use userId if authenticated, otherwise sessionId
    const rateLimitKey = request.user ? `user_${request.user.userId}` : deviceId;
    if (!checkReportRateLimit(rateLimitKey)) {
      return reply.status(429).send({ error: 'Report rate limit exceeded. Please try again later.' });
    }

    // Check for duplicate pending report from same reporter on same media
    const existingReport = await db.query.contentReports.findFirst({
      where: and(
        eq(schema.contentReports.mediaId, mediaId),
        request.user
          ? eq(schema.contentReports.userId, request.user.userId)
          : eq(schema.contentReports.sessionId, deviceId),
        eq(schema.contentReports.status, 'pending')
      ),
    });

    if (existingReport) {
      return reply.status(400).send({ error: 'You have already reported this content' });
    }

    // Ensure session exists if deviceId is provided
    if (deviceId) {
      const session = await db.query.sessions.findFirst({
        where: eq(schema.sessions.id, deviceId),
      });

      if (!session) {
        await db.insert(schema.sessions).values({
          id: deviceId,
          createdAt: new Date(),
          lastSeenAt: new Date(),
        });
      }
    }

    // Insert report
    const [report] = await db.insert(schema.contentReports).values({
      mediaId,
      sessionId: deviceId || null,
      userId: request.user?.userId || null,
      reportType: reportType as 'inappropriate' | 'spam' | 'copyright' | 'illegal' | 'false_info' | 'other',
      description: description?.trim() || null,
      status: 'pending',
      createdAt: new Date(),
    }).returning();

    return {
      success: true,
      reportId: report.id,
      message: 'Report submitted successfully. Thank you for helping keep our community safe.'
    };
  });

  // Check if user has already reported a media item
  fastify.get('/media/:id/report/status', { preHandler: optionalAuthMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const deviceId = request.headers['x-device-id'] as string;

    if (!deviceId && !request.user) {
      return { hasReported: false };
    }

    const mediaId = parseInt(id);

    const existingReport = await db.query.contentReports.findFirst({
      where: and(
        eq(schema.contentReports.mediaId, mediaId),
        request.user
          ? eq(schema.contentReports.userId, request.user.userId)
          : eq(schema.contentReports.sessionId, deviceId)
      ),
    });

    return {
      hasReported: !!existingReport,
      reportId: existingReport?.id || null,
      status: existingReport?.status || null,
    };
  });

  // ==========================================
  // Video/Thumbnail Proxy by ID
  // ==========================================
  // Serves video files by database ID to avoid URL encoding issues with special characters

  // Helper to detect MIME type from file extension
  const getVideoMimeType = (filePath: string): string => {
    const ext = filePath.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'webm':
        return 'video/webm';
      case 'mkv':
        return 'video/x-matroska';
      case 'ogv':
        return 'video/ogg';
      case 'mov':
        return 'video/quicktime';
      case 'avi':
        return 'video/x-msvideo';
      case 'mp4':
      default:
        return 'video/mp4';
    }
  };

  fastify.get<{ Params: { id: string } }>('/media/:id/video', async (request, reply) => {
    const { id } = request.params;
    const mediaId = parseInt(id, 10);

    if (isNaN(mediaId)) {
      return reply.status(400).send({ error: 'Invalid media ID' });
    }

    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    const filePath = media.path;
    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'Video file not found' });
    }

    // Get file stats for content-length
    const fileStats = await stat(filePath);
    const fileSize = fileStats.size;
    const mimeType = getVideoMimeType(filePath);

    // Handle range requests for video seeking
    const range = request.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;

      const stream = createReadStream(filePath, { start, end });

      return reply
        .status(206)
        .header('Content-Range', `bytes ${start}-${end}/${fileSize}`)
        .header('Accept-Ranges', 'bytes')
        .header('Content-Length', chunkSize)
        .header('Content-Type', mimeType)
        .header('Cache-Control', 'public, max-age=604800')
        .header('Access-Control-Allow-Origin', '*')
        .send(stream);
    } else {
      const stream = createReadStream(filePath);

      return reply
        .header('Content-Length', fileSize)
        .header('Content-Type', mimeType)
        .header('Accept-Ranges', 'bytes')
        .header('Cache-Control', 'public, max-age=604800')
        .header('Access-Control-Allow-Origin', '*')
        .send(stream);
    }
  });

  // ==========================================
  // Continue Watching
  // ==========================================

  // Get videos the user has partially watched (10-90% progress)
  fastify.get('/continue-watching', { preHandler: optionalAuthMiddleware }, async (request, reply) => {
    const deviceId = request.headers['x-device-id'] as string | undefined;

    if (!deviceId) {
      return { data: [] };
    }

    const query = request.query as { limit?: string };
    const limit = Math.min(parseInt(query.limit || '10'), 20);

    try {
      // Get views with watch time between 10% and 90% of video duration
      // Ordered by most recently updated
      const continueWatching = await db
        .select({
          id: schema.publicMedia.id,
          path: schema.publicMedia.path,
          filename: schema.publicMedia.filename,
          category: schema.publicMedia.category,
          durationSeconds: schema.publicMedia.durationSeconds,
          quality: schema.publicMedia.quality,
          orientation: schema.publicMedia.orientation,
          thumbnailPath: schema.publicMedia.thumbnailPath,
          viewCount: schema.publicMedia.viewCount,
          upvoteCount: schema.publicMedia.upvoteCount,
          commentCount: schema.publicMedia.commentCount,
          finishCount: schema.publicMedia.finishCount,
          totalWatchTime: schema.publicMedia.totalWatchTime,
          createdAt: schema.publicMedia.createdAt,
          isLocked: schema.publicMedia.isLocked,
          position: schema.publicMedia.position,
          watchTimeSeconds: schema.views.watchTimeSeconds,
          lastWatched: schema.views.lastUpdated,
        })
        .from(schema.views)
        .innerJoin(schema.publicMedia, eq(schema.views.mediaId, schema.publicMedia.id))
        .where(
          and(
            eq(schema.views.sessionId, deviceId),
            isNotNull(schema.publicMedia.durationSeconds),
            // Watch time > 10% of duration
            sql`${schema.views.watchTimeSeconds} > (${schema.publicMedia.durationSeconds} * 0.1)`,
            // Watch time < 90% of duration (not finished)
            sql`${schema.views.watchTimeSeconds} < (${schema.publicMedia.durationSeconds} * 0.9)`
          )
        )
        .orderBy(desc(schema.views.lastUpdated))
        .limit(limit);

      // Calculate progress percentage and remaining time for each item
      const dataWithProgress = continueWatching.map(item => {
        const duration = item.durationSeconds || 0;
        const watchTime = item.watchTimeSeconds || 0;
        const progressPercent = duration > 0 ? Math.round((watchTime / duration) * 100) : 0;
        const remainingSeconds = Math.max(0, duration - watchTime);

        return {
          id: item.id,
          filename: item.filename,
          category: item.category,
          durationSeconds: item.durationSeconds,
          quality: item.quality,
          orientation: item.orientation,
          thumbnailPath: item.thumbnailPath,
          viewCount: item.viewCount,
          upvoteCount: item.upvoteCount,
          commentCount: item.commentCount,
          finishCount: item.finishCount,
          totalWatchTime: item.totalWatchTime,
          createdAt: item.createdAt,
          isLocked: item.isLocked,
          position: item.position,
          // Direct nginx URLs
          thumbnailUrl: item.thumbnailPath ? buildNginxThumbnailUrl(item.thumbnailPath) : null,
          videoUrl: !item.isLocked ? buildNginxVideoUrl(item.path, item.category) : null,
          // Continue watching specific fields
          watchTimeSeconds: watchTime,
          progressPercent,
          remainingSeconds,
          lastWatched: item.lastWatched,
        };
      });

      return { data: dataWithProgress };
    } catch (err) {
      console.error('Failed to fetch continue watching:', err);
      return { data: [] };
    }
  });

  fastify.get<{ Params: { id: string } }>('/media/:id/thumbnail', async (request, reply) => {
    const { id } = request.params;
    const mediaId = parseInt(id, 10);

    if (isNaN(mediaId)) {
      return reply.status(400).send({ error: 'Invalid media ID' });
    }

    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media || !media.thumbnailPath) {
      return reply.status(404).send({ error: 'Thumbnail not found' });
    }

    const thumbnailPath = media.thumbnailPath;
    if (!existsSync(thumbnailPath)) {
      return reply.status(404).send({ error: 'Thumbnail file not found' });
    }

    const fileStats = await stat(thumbnailPath);
    const stream = createReadStream(thumbnailPath);

    return reply
      .header('Content-Length', fileStats.size)
      .header('Content-Type', 'image/jpeg')
      .header('Cache-Control', 'public, max-age=604800')
      .header('Access-Control-Allow-Origin', '*')
      .send(stream);
  });
}
