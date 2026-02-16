import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, and, or, count, like, notInArray, sql, inArray, ne } from 'drizzle-orm';
import { approvedUserMiddleware } from '../middleware/auth.js';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { join, extname, basename } from 'path';
import { randomUUID } from 'crypto';
import {
  sendFriendRequestEmail,
  sendFriendRequestAcceptedEmail,
  sendPokeEmail,
  sendVideoRecommendationEmail,
  isSmtpConfigured,
} from '../services/email.js';
import {
  notifyFriendRequest,
  notifyFriendRequestAccepted,
  notifyPoke,
  notifyVideoRecommendation,
} from '../services/notification.js';
import {
  getPrivacySettings,
  updatePrivacySettings,
  isCloseFriend,
  getCloseFriendIds,
  addCloseFriend,
  removeCloseFriend,
  getCloseFriendsWithDetails,
  canSeeOnlineStatus,
  canSeeCurrentlyWatching,
  allowsFriendRequests,
  batchGetPrivacySettings,
} from '../services/privacy.js';

const GALLERY_DIR = process.env.DATA_DIR
  ? join(process.env.DATA_DIR, 'gallery')
  : '/app/data/gallery';

// Validate filename is safe (no path traversal)
function isValidFilename(filename: string): boolean {
  // Only allow alphanumeric, hyphens, underscores, and single dot for extension
  const safePattern = /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/;
  return safePattern.test(filename) &&
         !filename.includes('..') &&
         basename(filename) === filename;
}

// Validate file content by checking magic bytes
function validateImageContent(buffer: Buffer): { valid: boolean; type?: string } {
  if (buffer.length < 8) {
    return { valid: false };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
    return { valid: true, type: 'jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47 &&
      buffer[4] === 0x0D && buffer[5] === 0x0A && buffer[6] === 0x1A && buffer[7] === 0x0A) {
    return { valid: true, type: 'png' };
  }

  // GIF: 47 49 46 38
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) {
    return { valid: true, type: 'gif' };
  }

  // WebP: 52 49 46 46 ... 57 45 42 50
  if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
      buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50) {
    return { valid: true, type: 'webp' };
  }

  return { valid: false };
}

const MAX_GALLERY_IMAGES = 10;

// In-memory rate limiting for pokes (max 3 pokes to same user per hour)
const pokeRateLimit = new Map<string, number[]>();

// In-memory SSE subscribers for friend activity
const friendActivitySubscribers = new Map<number, Set<(data: string) => void>>();

// Types
export interface FriendActivityEvent {
  type: 'friend_online' | 'friend_watching' | 'friend_offline' | 'poke_received' | 'friend_request' | 'watch_party_invite' | 'video_recommendation';
  friendId: number;
  friendUsername: string;
  mediaId?: number;
  mediaTitle?: string;
  timestamp: string;
  // Watch party invite specific fields
  inviteId?: number;
  partyId?: number;
  mediaThumbnail?: string | null;
  // Video recommendation specific fields
  recommendationId?: number;
  recommendationMessage?: string;
}

// Helper functions

async function ensureGalleryDir(userId: number) {
  const userDir = join(GALLERY_DIR, userId.toString());
  try {
    await mkdir(userDir, { recursive: true });
  } catch {
    // Directory may already exist
  }
  return userDir;
}

export async function areFriends(userId1: number, userId2: number): Promise<boolean> {
  const friendship = await db.query.friendships.findFirst({
    where: and(
      or(
        and(eq(schema.friendships.userId, userId1), eq(schema.friendships.friendId, userId2)),
        and(eq(schema.friendships.userId, userId2), eq(schema.friendships.friendId, userId1))
      ),
      eq(schema.friendships.status, 'accepted')
    ),
  });
  return !!friendship;
}

export async function isBlocked(userId: number, targetId: number): Promise<boolean> {
  const block = await db.query.userBlocks.findFirst({
    where: or(
      and(eq(schema.userBlocks.userId, userId), eq(schema.userBlocks.blockedUserId, targetId)),
      and(eq(schema.userBlocks.userId, targetId), eq(schema.userBlocks.blockedUserId, userId))
    ),
  });
  return !!block;
}

function checkPokeRateLimit(userId: number, targetId: number): boolean {
  const key = `${userId}-${targetId}`;
  const now = Date.now();
  const timestamps = pokeRateLimit.get(key) || [];
  const recentPokes = timestamps.filter(t => now - t < 3600000); // 1 hour

  if (recentPokes.length >= 3) {
    return false;
  }

  recentPokes.push(now);
  pokeRateLimit.set(key, recentPokes);
  return true;
}

async function getFriendIds(userId: number): Promise<number[]> {
  const friendships = await db
    .select({
      friendId: sql<number>`CASE WHEN ${schema.friendships.userId} = ${userId} THEN ${schema.friendships.friendId} ELSE ${schema.friendships.userId} END`,
    })
    .from(schema.friendships)
    .where(
      and(
        or(
          eq(schema.friendships.userId, userId),
          eq(schema.friendships.friendId, userId)
        ),
        eq(schema.friendships.status, 'accepted')
      )
    );

  return friendships.map(f => f.friendId);
}

// Broadcast to a user's friends
export async function broadcastToFriends(userId: number, event: FriendActivityEvent) {
  const friendIds = await getFriendIds(userId);

  for (const friendId of friendIds) {
    const subscribers = friendActivitySubscribers.get(friendId);
    if (subscribers) {
      const eventData = JSON.stringify(event);
      for (const subscriber of subscribers) {
        try {
          subscriber(eventData);
        } catch {
          // Subscriber may have disconnected
        }
      }
    }
  }
}

// Broadcast to a specific user
export function broadcastToUser(userId: number, event: FriendActivityEvent) {
  const subscribers = friendActivitySubscribers.get(userId);
  if (subscribers) {
    const eventData = JSON.stringify(event);
    for (const subscriber of subscribers) {
      try {
        subscriber(eventData);
      } catch {
        // Subscriber may have disconnected
      }
    }
  }
}

// Helper to get mutual friends between two users
async function getMutualFriends(userId1: number, userId2: number): Promise<Array<{ id: number; username: string }>> {
  // Get friends of user1
  const user1Friends = await db
    .select({
      friendId: sql<number>`CASE WHEN ${schema.friendships.userId} = ${userId1} THEN ${schema.friendships.friendId} ELSE ${schema.friendships.userId} END`,
    })
    .from(schema.friendships)
    .where(
      and(
        or(
          eq(schema.friendships.userId, userId1),
          eq(schema.friendships.friendId, userId1)
        ),
        eq(schema.friendships.status, 'accepted')
      )
    );

  // Get friends of user2
  const user2Friends = await db
    .select({
      friendId: sql<number>`CASE WHEN ${schema.friendships.userId} = ${userId2} THEN ${schema.friendships.friendId} ELSE ${schema.friendships.userId} END`,
    })
    .from(schema.friendships)
    .where(
      and(
        or(
          eq(schema.friendships.userId, userId2),
          eq(schema.friendships.friendId, userId2)
        ),
        eq(schema.friendships.status, 'accepted')
      )
    );

  const user1FriendIds = new Set(user1Friends.map(f => f.friendId));
  const user2FriendIds = new Set(user2Friends.map(f => f.friendId));

  // Find intersection (mutual friends), excluding both users themselves
  const mutualIds = [...user1FriendIds].filter(id =>
    user2FriendIds.has(id) && id !== userId1 && id !== userId2
  );

  if (mutualIds.length === 0) {
    return [];
  }

  // Get user details for mutual friends
  const mutualUsers = await db
    .select({ id: schema.users.id, username: schema.users.username })
    .from(schema.users)
    .where(inArray(schema.users.id, mutualIds));

  return mutualUsers;
}

// Helper to get mutual friend count
async function getMutualFriendCount(userId1: number, userId2: number): Promise<number> {
  const mutual = await getMutualFriends(userId1, userId2);
  return mutual.length;
}

export async function friendsRoutes(fastify: FastifyInstance) {
  // Ensure gallery directory exists
  try {
    await mkdir(GALLERY_DIR, { recursive: true });
  } catch {
    // Directory may already exist
  }

  // ==========================================
  // Friend Management Routes
  // ==========================================

  // List all accepted friends
  fastify.get('/', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const friendships = await db
      .select({
        friendshipId: schema.friendships.id,
        friendId: sql<number>`CASE WHEN ${schema.friendships.userId} = ${userId} THEN ${schema.friendships.friendId} ELSE ${schema.friendships.userId} END`,
        acceptedAt: schema.friendships.acceptedAt,
      })
      .from(schema.friendships)
      .where(
        and(
          or(
            eq(schema.friendships.userId, userId),
            eq(schema.friendships.friendId, userId)
          ),
          eq(schema.friendships.status, 'accepted')
        )
      );

    if (friendships.length === 0) {
      return { data: [] };
    }

    const friendIds = friendships.map(f => f.friendId);

    // Get user details
    const users = await db
      .select({
        id: schema.users.id,
        username: schema.users.username,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .where(inArray(schema.users.id, friendIds));

    // Get presence info
    const presences = await db
      .select()
      .from(schema.userPresence)
      .where(inArray(schema.userPresence.userId, friendIds));

    const presenceMap = new Map(presences.map(p => [p.userId, p]));

    // Get media titles for those watching
    const watchingMediaIds = presences
      .filter(p => p.isOnline && p.currentMediaId)
      .map(p => p.currentMediaId!);

    let mediaMap = new Map<number, string>();
    if (watchingMediaIds.length > 0) {
      const medias = await db
        .select({ id: schema.publicMedia.id, filename: schema.publicMedia.filename })
        .from(schema.publicMedia)
        .where(inArray(schema.publicMedia.id, watchingMediaIds));
      mediaMap = new Map(medias.map(m => [m.id, m.filename]));
    }

    const data = users.map(user => {
      const friendship = friendships.find(f => f.friendId === user.id);
      const presence = presenceMap.get(user.id);

      return {
        id: user.id,
        username: user.username,
        friendsSince: friendship?.acceptedAt,
        memberSince: user.createdAt,
        isOnline: presence?.isOnline ?? false,
        currentMediaId: presence?.currentMediaId ?? null,
        currentMediaTitle: presence?.currentMediaId ? mediaMap.get(presence.currentMediaId) : null,
        lastActivityAt: presence?.lastActivityAt ?? null,
      };
    });

    return { data };
  });

  // Get mutual friends with another user
  fastify.get('/:userId/mutual', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const currentUserId = request.user!.userId;
    const targetUserId = parseInt((request.params as { userId: string }).userId);

    if (!targetUserId || isNaN(targetUserId)) {
      return reply.status(400).send({ error: 'Invalid user ID' });
    }

    if (targetUserId === currentUserId) {
      return reply.status(400).send({ error: 'Cannot get mutual friends with yourself' });
    }

    // Check if target user exists
    const targetUser = await db.query.users.findFirst({
      where: eq(schema.users.id, targetUserId),
      columns: { id: true, username: true },
    });

    if (!targetUser) {
      return reply.status(404).send({ error: 'User not found' });
    }

    // Check if target user allows friend requests (privacy setting)
    const canView = await allowsFriendRequests(targetUserId);
    if (!canView) {
      return { data: [], count: 0, message: 'User has disabled friend requests' };
    }

    // Check if blocked
    if (await isBlocked(currentUserId, targetUserId)) {
      return { data: [], count: 0 };
    }

    const mutualFriends = await getMutualFriends(currentUserId, targetUserId);

    return {
      data: mutualFriends,
      count: mutualFriends.length,
    };
  });

  // Search users
  fastify.get('/search', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const query = (request.query as { q?: string }).q;

    if (!query || query.length < 2) {
      return reply.status(400).send({ error: 'Search query must be at least 2 characters' });
    }

    // Get blocked user IDs (both directions)
    const blockedIds = await db
      .select({ id: schema.userBlocks.blockedUserId })
      .from(schema.userBlocks)
      .where(eq(schema.userBlocks.userId, userId));

    const blockingIds = await db
      .select({ id: schema.userBlocks.userId })
      .from(schema.userBlocks)
      .where(eq(schema.userBlocks.blockedUserId, userId));

    const excludeIds = new Set([
      userId,
      ...blockedIds.map(b => b.id),
      ...blockingIds.map(b => b.id),
    ]);

    // Search users excluding blocked and self
    const users = await db
      .select({
        id: schema.users.id,
        username: schema.users.username,
      })
      .from(schema.users)
      .where(
        and(
          like(schema.users.username, `%${query}%`),
          eq(schema.users.status, 'approved'),
          notInArray(schema.users.id, Array.from(excludeIds))
        )
      )
      .limit(20);

    // Check existing friendship status for each user and get mutual friend count
    const usersWithStatus = await Promise.all(
      users.map(async (user) => {
        const [friendship, mutualCount] = await Promise.all([
          db.query.friendships.findFirst({
            where: or(
              and(eq(schema.friendships.userId, userId), eq(schema.friendships.friendId, user.id)),
              and(eq(schema.friendships.userId, user.id), eq(schema.friendships.friendId, userId))
            ),
          }),
          getMutualFriendCount(userId, user.id),
        ]);

        let friendshipStatus: 'none' | 'pending_sent' | 'pending_received' | 'accepted' = 'none';
        if (friendship) {
          if (friendship.status === 'accepted') {
            friendshipStatus = 'accepted';
          } else if (friendship.status === 'pending') {
            friendshipStatus = friendship.userId === userId ? 'pending_sent' : 'pending_received';
          }
        }

        return {
          ...user,
          friendshipStatus,
          mutualFriendCount: mutualCount,
        };
      })
    );

    return { data: usersWithStatus };
  });

  // Send friend request
  fastify.post('/request', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { userId: targetUserId } = request.body as { userId: number };

    if (!targetUserId || targetUserId === userId) {
      return reply.status(400).send({ error: 'Invalid user ID' });
    }

    // Check if target user exists and is approved
    const targetUser = await db.query.users.findFirst({
      where: and(eq(schema.users.id, targetUserId), eq(schema.users.status, 'approved')),
    });

    if (!targetUser) {
      return reply.status(404).send({ error: 'User not found' });
    }

    // Check for blocks
    if (await isBlocked(userId, targetUserId)) {
      return reply.status(403).send({ error: 'Cannot send friend request' });
    }

    // Check if target user allows friend requests
    if (!(await allowsFriendRequests(targetUserId))) {
      return reply.status(403).send({ error: 'User is not accepting friend requests' });
    }

    // Check for existing friendship
    const existingFriendship = await db.query.friendships.findFirst({
      where: or(
        and(eq(schema.friendships.userId, userId), eq(schema.friendships.friendId, targetUserId)),
        and(eq(schema.friendships.userId, targetUserId), eq(schema.friendships.friendId, userId))
      ),
    });

    if (existingFriendship) {
      if (existingFriendship.status === 'accepted') {
        return reply.status(400).send({ error: 'Already friends' });
      }
      if (existingFriendship.status === 'pending') {
        // If they sent us a request, auto-accept
        if (existingFriendship.userId === targetUserId) {
          await db
            .update(schema.friendships)
            .set({ status: 'accepted', acceptedAt: new Date() })
            .where(eq(schema.friendships.id, existingFriendship.id));

          // Get requester info for notification
          const requester = await db.query.users.findFirst({
            where: eq(schema.users.id, userId),
          });

          // Send acceptance email (legacy - kept for backward compatibility)
          if (isSmtpConfigured() && requester) {
            sendFriendRequestAcceptedEmail(targetUser.email, targetUser.username, requester.username);
          }

          // Broadcast to both users (legacy SSE)
          if (requester) {
            broadcastToUser(targetUserId, {
              type: 'friend_request',
              friendId: userId,
              friendUsername: requester.username,
              timestamp: new Date().toISOString(),
            });

            // Create unified notification for the original requester (they get notified their request was accepted)
            notifyFriendRequestAccepted(targetUserId, userId, requester.username);
          }

          return { success: true, message: 'Friend request accepted' };
        }
        return reply.status(400).send({ error: 'Friend request already pending' });
      }
      if (existingFriendship.status === 'declined') {
        // Allow re-sending after decline
        await db
          .update(schema.friendships)
          .set({ status: 'pending', userId, friendId: targetUserId, createdAt: new Date(), acceptedAt: null })
          .where(eq(schema.friendships.id, existingFriendship.id));
      }
    } else {
      // Create new friend request
      await db.insert(schema.friendships).values({
        userId,
        friendId: targetUserId,
        status: 'pending',
        createdAt: new Date(),
      });
    }

    // Get requester info for email
    const requester = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    // Send email notification (legacy - kept for backward compatibility)
    if (isSmtpConfigured() && requester) {
      sendFriendRequestEmail(targetUser.email, targetUser.username, requester.username);
    }

    // Broadcast to target user (legacy SSE)
    if (requester) {
      broadcastToUser(targetUserId, {
        type: 'friend_request',
        friendId: userId,
        friendUsername: requester.username,
        timestamp: new Date().toISOString(),
      });

      // Create unified notification (handles email/in-app preferences)
      notifyFriendRequest(targetUserId, userId, requester.username);
    }

    return { success: true };
  });

  // Get incoming friend requests
  fastify.get('/requests/incoming', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const requests = await db
      .select({
        id: schema.friendships.id,
        userId: schema.friendships.userId,
        createdAt: schema.friendships.createdAt,
      })
      .from(schema.friendships)
      .where(
        and(
          eq(schema.friendships.friendId, userId),
          eq(schema.friendships.status, 'pending')
        )
      )
      .orderBy(desc(schema.friendships.createdAt));

    if (requests.length === 0) {
      return { data: [] };
    }

    // Get user details
    const userIds = requests.map(r => r.userId);
    const users = await db
      .select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(inArray(schema.users.id, userIds));

    const userMap = new Map(users.map(u => [u.id, u.username]));

    // Get mutual friend counts for each requester
    const data = await Promise.all(
      requests.map(async (r) => {
        const mutualCount = await getMutualFriendCount(userId, r.userId);
        return {
          id: r.id,
          userId: r.userId,
          username: userMap.get(r.userId),
          createdAt: r.createdAt,
          mutualFriendCount: mutualCount,
        };
      })
    );

    return { data };
  });

  // Get outgoing friend requests
  fastify.get('/requests/outgoing', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const requests = await db
      .select({
        id: schema.friendships.id,
        friendId: schema.friendships.friendId,
        createdAt: schema.friendships.createdAt,
      })
      .from(schema.friendships)
      .where(
        and(
          eq(schema.friendships.userId, userId),
          eq(schema.friendships.status, 'pending')
        )
      )
      .orderBy(desc(schema.friendships.createdAt));

    if (requests.length === 0) {
      return { data: [] };
    }

    // Get user details
    const friendIds = requests.map(r => r.friendId);
    const users = await db
      .select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(inArray(schema.users.id, friendIds));

    const userMap = new Map(users.map(u => [u.id, u.username]));

    const data = requests.map(r => ({
      id: r.id,
      userId: r.friendId,
      username: userMap.get(r.friendId),
      createdAt: r.createdAt,
    }));

    return { data };
  });

  // Accept friend request
  fastify.post('/accept/:requestId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const requestId = parseInt((request.params as { requestId: string }).requestId);

    const friendRequest = await db.query.friendships.findFirst({
      where: and(
        eq(schema.friendships.id, requestId),
        eq(schema.friendships.friendId, userId),
        eq(schema.friendships.status, 'pending')
      ),
    });

    if (!friendRequest) {
      return reply.status(404).send({ error: 'Friend request not found' });
    }

    await db
      .update(schema.friendships)
      .set({ status: 'accepted', acceptedAt: new Date() })
      .where(eq(schema.friendships.id, requestId));

    // Get both users for notifications
    const [requester, accepter] = await Promise.all([
      db.query.users.findFirst({ where: eq(schema.users.id, friendRequest.userId) }),
      db.query.users.findFirst({ where: eq(schema.users.id, userId) }),
    ]);

    // Send acceptance email (legacy - kept for backward compatibility)
    if (isSmtpConfigured() && requester && accepter) {
      sendFriendRequestAcceptedEmail(requester.email, requester.username, accepter.username);
    }

    // Broadcast to requester (legacy SSE)
    if (requester && accepter) {
      broadcastToUser(friendRequest.userId, {
        type: 'friend_request',
        friendId: userId,
        friendUsername: accepter.username,
        timestamp: new Date().toISOString(),
      });

      // Create unified notification for the requester (they get notified their request was accepted)
      notifyFriendRequestAccepted(friendRequest.userId, userId, accepter.username);
    }

    return { success: true };
  });

  // Decline friend request
  fastify.post('/decline/:requestId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const requestId = parseInt((request.params as { requestId: string }).requestId);

    const friendRequest = await db.query.friendships.findFirst({
      where: and(
        eq(schema.friendships.id, requestId),
        eq(schema.friendships.friendId, userId),
        eq(schema.friendships.status, 'pending')
      ),
    });

    if (!friendRequest) {
      return reply.status(404).send({ error: 'Friend request not found' });
    }

    await db
      .update(schema.friendships)
      .set({ status: 'declined' })
      .where(eq(schema.friendships.id, requestId));

    return { success: true };
  });

  // Cancel outgoing friend request
  fastify.delete('/requests/:requestId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const requestId = parseInt((request.params as { requestId: string }).requestId);

    const friendRequest = await db.query.friendships.findFirst({
      where: and(
        eq(schema.friendships.id, requestId),
        eq(schema.friendships.userId, userId),
        eq(schema.friendships.status, 'pending')
      ),
    });

    if (!friendRequest) {
      return reply.status(404).send({ error: 'Friend request not found' });
    }

    await db.delete(schema.friendships).where(eq(schema.friendships.id, requestId));

    return { success: true };
  });

  // Remove friend
  fastify.delete('/:friendId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);

    const friendship = await db.query.friendships.findFirst({
      where: and(
        or(
          and(eq(schema.friendships.userId, userId), eq(schema.friendships.friendId, friendId)),
          and(eq(schema.friendships.userId, friendId), eq(schema.friendships.friendId, userId))
        ),
        eq(schema.friendships.status, 'accepted')
      ),
    });

    if (!friendship) {
      return reply.status(404).send({ error: 'Friendship not found' });
    }

    await db.delete(schema.friendships).where(eq(schema.friendships.id, friendship.id));

    return { success: true };
  });

  // ==========================================
  // Blocking Routes
  // ==========================================

  // List blocked users
  fastify.get('/blocked', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const blocks = await db
      .select({
        id: schema.userBlocks.id,
        blockedUserId: schema.userBlocks.blockedUserId,
        createdAt: schema.userBlocks.createdAt,
      })
      .from(schema.userBlocks)
      .where(eq(schema.userBlocks.userId, userId));

    if (blocks.length === 0) {
      return { data: [] };
    }

    const blockedIds = blocks.map(b => b.blockedUserId);
    const users = await db
      .select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(inArray(schema.users.id, blockedIds));

    const userMap = new Map(users.map(u => [u.id, u.username]));

    const data = blocks.map(b => ({
      id: b.id,
      userId: b.blockedUserId,
      username: userMap.get(b.blockedUserId),
      createdAt: b.createdAt,
    }));

    return { data };
  });

  // Block user
  fastify.post('/block', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { userId: targetUserId } = request.body as { userId: number };

    if (!targetUserId || targetUserId === userId) {
      return reply.status(400).send({ error: 'Invalid user ID' });
    }

    // Check if already blocked
    const existingBlock = await db.query.userBlocks.findFirst({
      where: and(
        eq(schema.userBlocks.userId, userId),
        eq(schema.userBlocks.blockedUserId, targetUserId)
      ),
    });

    if (existingBlock) {
      return reply.status(400).send({ error: 'User already blocked' });
    }

    // Create block
    await db.insert(schema.userBlocks).values({
      userId,
      blockedUserId: targetUserId,
      createdAt: new Date(),
    });

    // Remove any existing friendship
    await db.delete(schema.friendships).where(
      or(
        and(eq(schema.friendships.userId, userId), eq(schema.friendships.friendId, targetUserId)),
        and(eq(schema.friendships.userId, targetUserId), eq(schema.friendships.friendId, userId))
      )
    );

    return { success: true };
  });

  // Unblock user
  fastify.delete('/block/:userId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const targetUserId = parseInt((request.params as { userId: string }).userId);

    const block = await db.query.userBlocks.findFirst({
      where: and(
        eq(schema.userBlocks.userId, userId),
        eq(schema.userBlocks.blockedUserId, targetUserId)
      ),
    });

    if (!block) {
      return reply.status(404).send({ error: 'Block not found' });
    }

    await db.delete(schema.userBlocks).where(eq(schema.userBlocks.id, block.id));

    return { success: true };
  });

  // ==========================================
  // Poke Routes
  // ==========================================

  // Poke a friend
  fastify.post('/poke/:friendId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);

    // Check if they are friends
    if (!(await areFriends(userId, friendId))) {
      return reply.status(403).send({ error: 'You must be friends to poke' });
    }

    // Check rate limit
    if (!checkPokeRateLimit(userId, friendId)) {
      return reply.status(429).send({ error: 'Too many pokes. Wait a bit before poking again.' });
    }

    // Create poke
    await db.insert(schema.pokes).values({
      fromUserId: userId,
      toUserId: friendId,
      isRead: false,
      createdAt: new Date(),
    });

    // Get user info for notification
    const [poker, pokee] = await Promise.all([
      db.query.users.findFirst({ where: eq(schema.users.id, userId) }),
      db.query.users.findFirst({ where: eq(schema.users.id, friendId) }),
    ]);

    // Send email notification (legacy - kept for backward compatibility)
    if (isSmtpConfigured() && poker && pokee) {
      sendPokeEmail(pokee.email, pokee.username, poker.username);
    }

    // Broadcast real-time notification (legacy SSE)
    if (poker) {
      broadcastToUser(friendId, {
        type: 'poke_received',
        friendId: userId,
        friendUsername: poker.username,
        timestamp: new Date().toISOString(),
      });

      // Create unified notification
      notifyPoke(friendId, userId, poker.username);
    }

    return { success: true };
  });

  // Get unread pokes
  fastify.get('/pokes', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const pokes = await db
      .select({
        id: schema.pokes.id,
        fromUserId: schema.pokes.fromUserId,
        createdAt: schema.pokes.createdAt,
        isRead: schema.pokes.isRead,
      })
      .from(schema.pokes)
      .where(eq(schema.pokes.toUserId, userId))
      .orderBy(desc(schema.pokes.createdAt))
      .limit(50);

    if (pokes.length === 0) {
      return { data: [] };
    }

    const fromUserIds = pokes.map(p => p.fromUserId);
    const users = await db
      .select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(inArray(schema.users.id, fromUserIds));

    const userMap = new Map(users.map(u => [u.id, u.username]));

    const data = pokes.map(p => ({
      id: p.id,
      fromUserId: p.fromUserId,
      fromUsername: userMap.get(p.fromUserId),
      createdAt: p.createdAt,
      isRead: p.isRead,
    }));

    return { data };
  });

  // Mark poke as read
  fastify.post('/pokes/:pokeId/read', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const pokeId = parseInt((request.params as { pokeId: string }).pokeId);

    const poke = await db.query.pokes.findFirst({
      where: and(eq(schema.pokes.id, pokeId), eq(schema.pokes.toUserId, userId)),
    });

    if (!poke) {
      return reply.status(404).send({ error: 'Poke not found' });
    }

    await db.update(schema.pokes).set({ isRead: true }).where(eq(schema.pokes.id, pokeId));

    return { success: true };
  });

  // Mark all pokes as read
  fastify.post('/pokes/read-all', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    await db
      .update(schema.pokes)
      .set({ isRead: true })
      .where(and(eq(schema.pokes.toUserId, userId), eq(schema.pokes.isRead, false)));

    return { success: true };
  });

  // ==========================================
  // Friend Activity & Presence
  // ==========================================

  // Get online friends
  fastify.get('/online', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const friendIds = await getFriendIds(userId);

    if (friendIds.length === 0) {
      return { data: [] };
    }

    // Get online friends with presence
    const presences = await db
      .select()
      .from(schema.userPresence)
      .where(
        and(
          inArray(schema.userPresence.userId, friendIds),
          eq(schema.userPresence.isOnline, true)
        )
      );

    if (presences.length === 0) {
      return { data: [] };
    }

    const onlineFriendIds = presences.map(p => p.userId);

    // Get privacy settings for all online friends (batch for efficiency)
    const privacySettingsMap = await batchGetPrivacySettings(onlineFriendIds);

    // Filter out friends who have showOnlineStatus disabled
    const visiblePresences = presences.filter(p => {
      const settings = privacySettingsMap.get(p.userId);
      return settings?.showOnlineStatus !== false;
    });

    if (visiblePresences.length === 0) {
      return { data: [] };
    }

    const visibleFriendIds = visiblePresences.map(p => p.userId);

    // Get user details
    const users = await db
      .select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(inArray(schema.users.id, visibleFriendIds));

    const userMap = new Map(users.map(u => [u.id, u]));

    // Get user's close friends for checking watching visibility
    const userCloseFriendIds = await getCloseFriendIds(userId);
    const closeFriendSet = new Set(userCloseFriendIds);

    // Get media details
    const mediaIds = visiblePresences.filter(p => p.currentMediaId).map(p => p.currentMediaId!);
    let mediaMap = new Map<number, { id: number; filename: string }>();
    if (mediaIds.length > 0) {
      const medias = await db
        .select({ id: schema.publicMedia.id, filename: schema.publicMedia.filename })
        .from(schema.publicMedia)
        .where(inArray(schema.publicMedia.id, mediaIds));
      mediaMap = new Map(medias.map(m => [m.id, m]));
    }

    const data = visiblePresences.map(p => {
      const user = userMap.get(p.userId);
      const settings = privacySettingsMap.get(p.userId);

      // Check if we can see what they're watching
      let canSeeWatching = settings?.showCurrentlyWatching !== false;
      if (canSeeWatching && settings?.closeFriendsOnlyWatching) {
        // Only show if current user is in their close friends list
        // We need to check if userId is in p.userId's close friends (inverted check)
        // For now, we'll hide it if closeFriendsOnlyWatching is enabled and they're not in our close friends
        // This is a simplification - ideally we'd batch check the reverse direction
        canSeeWatching = closeFriendSet.has(p.userId);
      }

      const media = canSeeWatching && p.currentMediaId ? mediaMap.get(p.currentMediaId) : null;

      return {
        id: p.userId,
        username: user?.username,
        isOnline: true,
        currentMediaId: canSeeWatching ? p.currentMediaId : null,
        currentMediaTitle: media?.filename ?? null,
        lastActivityAt: p.lastActivityAt,
        lastVideoChangeAt: canSeeWatching ? p.lastVideoChangeAt : null,
      };
    });

    return { data };
  });

  // SSE stream for friend activity
  fastify.get('/activity/stream', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    // Mark user as online
    const existingPresence = await db.query.userPresence.findFirst({
      where: eq(schema.userPresence.userId, userId),
    });

    if (existingPresence) {
      await db
        .update(schema.userPresence)
        .set({ isOnline: true, lastActivityAt: new Date() })
        .where(eq(schema.userPresence.userId, userId));
    } else {
      await db.insert(schema.userPresence).values({
        userId,
        isOnline: true,
        lastActivityAt: new Date(),
      });
    }

    // Notify friends that user is online (if privacy allows)
    const currentUser = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });
    const currentUserPrivacy = await getPrivacySettings(userId);

    if (currentUser && currentUserPrivacy.showOnlineStatus) {
      await broadcastToFriends(userId, {
        type: 'friend_online',
        friendId: userId,
        friendUsername: currentUser.username,
        timestamp: new Date().toISOString(),
      });
    }

    // Send initial online friends list (filtered by privacy settings)
    const friendIds = await getFriendIds(userId);
    if (friendIds.length > 0) {
      const onlinePresences = await db
        .select()
        .from(schema.userPresence)
        .where(
          and(
            inArray(schema.userPresence.userId, friendIds),
            eq(schema.userPresence.isOnline, true)
          )
        );

      const onlineFriendIds = onlinePresences.map(p => p.userId);
      if (onlineFriendIds.length > 0) {
        // Get privacy settings for all online friends
        const friendPrivacySettings = await batchGetPrivacySettings(onlineFriendIds);

        // Filter out friends who don't want to show online status
        const visiblePresences = onlinePresences.filter(p => {
          const settings = friendPrivacySettings.get(p.userId);
          return settings?.showOnlineStatus !== false;
        });

        if (visiblePresences.length > 0) {
          const visibleFriendIds = visiblePresences.map(p => p.userId);
          const onlineUsers = await db
            .select({ id: schema.users.id, username: schema.users.username })
            .from(schema.users)
            .where(inArray(schema.users.id, visibleFriendIds));

          // Get user's close friends for watching visibility
          const userCloseFriendIds = await getCloseFriendIds(userId);
          const closeFriendSet = new Set(userCloseFriendIds);

          const mediaIds = visiblePresences.filter(p => p.currentMediaId).map(p => p.currentMediaId!);
          let mediaMap = new Map<number, string>();
          if (mediaIds.length > 0) {
            const medias = await db
              .select({ id: schema.publicMedia.id, filename: schema.publicMedia.filename })
              .from(schema.publicMedia)
              .where(inArray(schema.publicMedia.id, mediaIds));
            mediaMap = new Map(medias.map(m => [m.id, m.filename]));
          }

          const userMap = new Map(onlineUsers.map(u => [u.id, u.username]));

          const initialData = visiblePresences.map(p => {
            const settings = friendPrivacySettings.get(p.userId);

            // Check if we can see what they're watching
            let canSeeWatching = settings?.showCurrentlyWatching !== false;
            if (canSeeWatching && settings?.closeFriendsOnlyWatching) {
              canSeeWatching = closeFriendSet.has(p.userId);
            }

            return {
              friendId: p.userId,
              friendUsername: userMap.get(p.userId),
              isOnline: true,
              currentMediaId: canSeeWatching ? p.currentMediaId : null,
              currentMediaTitle: canSeeWatching && p.currentMediaId ? mediaMap.get(p.currentMediaId) : null,
            };
          });

          reply.raw.write(`data: ${JSON.stringify({ type: 'initial', friends: initialData })}\n\n`);
        } else {
          reply.raw.write(`data: ${JSON.stringify({ type: 'initial', friends: [] })}\n\n`);
        }
      } else {
        reply.raw.write(`data: ${JSON.stringify({ type: 'initial', friends: [] })}\n\n`);
      }
    } else {
      reply.raw.write(`data: ${JSON.stringify({ type: 'initial', friends: [] })}\n\n`);
    }

    // Subscribe to updates
    const subscriber = (data: string) => {
      try {
        reply.raw.write(`data: ${data}\n\n`);
      } catch {
        // Connection may be closed
      }
    };

    if (!friendActivitySubscribers.has(userId)) {
      friendActivitySubscribers.set(userId, new Set());
    }
    friendActivitySubscribers.get(userId)!.add(subscriber);

    // Heartbeat every 30 seconds
    const heartbeat = setInterval(() => {
      try {
        reply.raw.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 30000);

    // Cleanup on disconnect
    request.raw.on('close', async () => {
      friendActivitySubscribers.get(userId)?.delete(subscriber);
      clearInterval(heartbeat);

      // Only mark user as offline when ALL their connections are closed
      // (multiple components may use useFriendActivity, creating multiple connections)
      const remainingSubscribers = friendActivitySubscribers.get(userId)?.size ?? 0;
      if (remainingSubscribers === 0) {
        friendActivitySubscribers.delete(userId);

        // Mark user as offline
        await db
          .update(schema.userPresence)
          .set({ isOnline: false, lastActivityAt: new Date() })
          .where(eq(schema.userPresence.userId, userId));

        // Notify friends that user is offline (if privacy allows)
        if (currentUser && currentUserPrivacy.showOnlineStatus) {
          await broadcastToFriends(userId, {
            type: 'friend_offline',
            friendId: userId,
            friendUsername: currentUser.username,
            timestamp: new Date().toISOString(),
          });
        }
      }
    });
  });

  // ==========================================
  // Friend Profile Access
  // ==========================================

  // Get friend's stats
  fastify.get('/:friendId/stats', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);

    if (!(await areFriends(userId, friendId))) {
      return reply.status(403).send({ error: 'You must be friends to view stats' });
    }

    const stats = await db.query.userStats.findFirst({
      where: eq(schema.userStats.userId, friendId),
    });

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, friendId),
      columns: { id: true, username: true, createdAt: true },
    });

    return {
      user,
      stats: stats || {
        totalWatchTimeSeconds: 0,
        totalVideosWatched: 0,
        totalUpvotesGiven: 0,
        totalCommentsMade: 0,
        totalFinishes: 0,
        currentDayStreak: 0,
        longestDayStreak: 0,
      },
    };
  });

  // Get friend's public playlists
  fastify.get('/:friendId/playlists', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);

    if (!(await areFriends(userId, friendId))) {
      return reply.status(403).send({ error: 'You must be friends to view playlists' });
    }

    const playlists = await db
      .select()
      .from(schema.playlists)
      .where(
        and(
          eq(schema.playlists.userId, friendId),
          eq(schema.playlists.isPublic, true)
        )
      )
      .orderBy(desc(schema.playlists.updatedAt));

    return { data: playlists };
  });

  // Get friend's recent activity/interactions
  fastify.get('/:friendId/activity', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);
    const limit = Math.min(parseInt((request.query as { limit?: string }).limit || '20'), 50);

    if (!(await areFriends(userId, friendId))) {
      return reply.status(403).send({ error: 'You must be friends to view activity' });
    }

    // Get recent comments by friend
    const recentComments = await db
      .select({
        id: schema.comments.id,
        mediaId: schema.comments.mediaId,
        content: schema.comments.content,
        createdAt: schema.comments.createdAt,
        mediaFilename: schema.publicMedia.filename,
        mediaThumbnail: schema.publicMedia.thumbnailPath,
        mediaCategory: schema.publicMedia.category,
      })
      .from(schema.comments)
      .leftJoin(schema.publicMedia, eq(schema.comments.mediaId, schema.publicMedia.id))
      .where(
        and(
          eq(schema.comments.userId, friendId),
          eq(schema.comments.safetyStatus, 'safe')
        )
      )
      .orderBy(desc(schema.comments.createdAt))
      .limit(limit);

    // Get recent reactions by friend
    const recentReactions = await db
      .select({
        id: schema.videoReactions.id,
        mediaId: schema.videoReactions.mediaId,
        reactionType: schema.videoReactions.reactionType,
        videoTimestamp: schema.videoReactions.videoTimestamp,
        createdAt: schema.videoReactions.createdAt,
        mediaFilename: schema.publicMedia.filename,
        mediaThumbnail: schema.publicMedia.thumbnailPath,
        mediaCategory: schema.publicMedia.category,
      })
      .from(schema.videoReactions)
      .leftJoin(schema.publicMedia, eq(schema.videoReactions.mediaId, schema.publicMedia.id))
      .where(eq(schema.videoReactions.userId, friendId))
      .orderBy(desc(schema.videoReactions.createdAt))
      .limit(limit);

    // Get friend's linked session for upvotes
    const friend = await db.query.users.findFirst({
      where: eq(schema.users.id, friendId),
      columns: { linkedSessionId: true },
    });

    let recentUpvotes: Array<{
      id: number;
      mediaId: number;
      createdAt: Date | null;
      mediaFilename: string | null;
      mediaThumbnail: string | null;
      mediaCategory: string | null;
    }> = [];

    if (friend?.linkedSessionId) {
      recentUpvotes = await db
        .select({
          id: schema.upvotes.id,
          mediaId: schema.upvotes.mediaId,
          createdAt: schema.upvotes.createdAt,
          mediaFilename: schema.publicMedia.filename,
          mediaThumbnail: schema.publicMedia.thumbnailPath,
          mediaCategory: schema.publicMedia.category,
        })
        .from(schema.upvotes)
        .leftJoin(schema.publicMedia, eq(schema.upvotes.mediaId, schema.publicMedia.id))
        .where(eq(schema.upvotes.sessionId, friend.linkedSessionId))
        .orderBy(desc(schema.upvotes.createdAt))
        .limit(limit);
    }

    // Combine and sort all activities by time
    const activities = [
      ...recentComments.map(c => ({
        type: 'comment' as const,
        id: c.id,
        mediaId: c.mediaId,
        mediaFilename: c.mediaFilename,
        mediaThumbnail: c.mediaThumbnail,
        mediaCategory: c.mediaCategory,
        createdAt: c.createdAt,
        content: c.content,
      })),
      ...recentReactions.map(r => ({
        type: 'reaction' as const,
        id: r.id,
        mediaId: r.mediaId,
        mediaFilename: r.mediaFilename,
        mediaThumbnail: r.mediaThumbnail,
        mediaCategory: r.mediaCategory,
        createdAt: r.createdAt,
        reactionType: r.reactionType,
        videoTimestamp: r.videoTimestamp,
      })),
      ...recentUpvotes.map(u => ({
        type: 'upvote' as const,
        id: u.id,
        mediaId: u.mediaId,
        mediaFilename: u.mediaFilename,
        mediaThumbnail: u.mediaThumbnail,
        mediaCategory: u.mediaCategory,
        createdAt: u.createdAt,
      })),
    ].sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bTime - aTime;
    }).slice(0, limit);

    return { data: activities };
  });

  // ==========================================
  // Gallery Routes
  // ==========================================

  // Get own gallery
  fastify.get('/gallery/my', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const images = await db
      .select()
      .from(schema.userGalleryImages)
      .where(eq(schema.userGalleryImages.userId, userId))
      .orderBy(schema.userGalleryImages.position);

    return { data: images };
  });

  // Upload gallery image
  fastify.post('/gallery/upload', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;

    const contentType = request.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      return reply.status(400).send({ error: 'Content-Type must be multipart/form-data' });
    }

    // Check current image count
    const [{ imageCount }] = await db
      .select({ imageCount: count() })
      .from(schema.userGalleryImages)
      .where(eq(schema.userGalleryImages.userId, userId));

    if (imageCount >= MAX_GALLERY_IMAGES) {
      return reply.status(400).send({ error: `Maximum ${MAX_GALLERY_IMAGES} gallery images allowed` });
    }

    try {
      const parts = request.parts();
      let imageBuffer: Buffer | null = null;
      let imageExt = '';
      let originalFilename = '';

      for await (const part of parts) {
        if (part.type === 'file' && part.fieldname === 'image') {
          const chunks: Buffer[] = [];
          for await (const chunk of part.file) {
            chunks.push(chunk);
          }
          imageBuffer = Buffer.concat(chunks);
          originalFilename = part.filename || 'image.jpg';
          imageExt = extname(originalFilename).toLowerCase();

          const allowedExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
          if (!allowedExts.includes(imageExt)) {
            return reply.status(400).send({ error: 'Invalid image format. Allowed: jpg, png, gif, webp' });
          }
        }
      }

      if (!imageBuffer) {
        return reply.status(400).send({ error: 'Image file required' });
      }

      // Validate actual file content (not just extension)
      const contentValidation = validateImageContent(imageBuffer);
      if (!contentValidation.valid) {
        return reply.status(400).send({ error: 'Invalid image file content' });
      }

      // Ensure user gallery directory exists
      const userDir = await ensureGalleryDir(userId);

      // Generate filename using server-side UUID (prevents path traversal)
      const filename = `${randomUUID()}${imageExt}`;
      const filePath = join(userDir, filename);
      await writeFile(filePath, imageBuffer);

      // Get next position
      const [{ maxPos }] = await db
        .select({ maxPos: sql<number>`coalesce(max(${schema.userGalleryImages.position}), -1)` })
        .from(schema.userGalleryImages)
        .where(eq(schema.userGalleryImages.userId, userId));

      // Insert record
      const [image] = await db
        .insert(schema.userGalleryImages)
        .values({
          userId,
          filename,
          originalFilename,
          position: (maxPos || -1) + 1,
          uploadedAt: new Date(),
        })
        .returning();

      return {
        success: true,
        image: {
          ...image,
          url: `/gallery/${userId}/${filename}`,
        },
      };
    } catch (err) {
      console.error('Error uploading gallery image:', err);
      return reply.status(500).send({ error: 'Failed to upload image' });
    }
  });

  // Delete gallery image
  fastify.delete('/gallery/:imageId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const imageId = parseInt((request.params as { imageId: string }).imageId);

    const image = await db.query.userGalleryImages.findFirst({
      where: and(
        eq(schema.userGalleryImages.id, imageId),
        eq(schema.userGalleryImages.userId, userId)
      ),
    });

    if (!image) {
      return reply.status(404).send({ error: 'Image not found' });
    }

    // Validate filename before constructing path (defense in depth)
    if (!isValidFilename(image.filename)) {
      console.error('Invalid filename detected in database:', image.filename);
      return reply.status(500).send({ error: 'Invalid image filename' });
    }

    // Delete file
    const filePath = join(GALLERY_DIR, userId.toString(), image.filename);
    try {
      await unlink(filePath);
    } catch {
      // File may not exist
    }

    // Delete record
    await db.delete(schema.userGalleryImages).where(eq(schema.userGalleryImages.id, imageId));

    return { success: true };
  });

  // Reorder gallery images
  fastify.put('/gallery/reorder', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { imageIds } = request.body as { imageIds: number[] };

    if (!Array.isArray(imageIds) || imageIds.length === 0) {
      return reply.status(400).send({ error: 'imageIds array required' });
    }

    // Verify all images belong to user
    const images = await db
      .select({ id: schema.userGalleryImages.id })
      .from(schema.userGalleryImages)
      .where(
        and(
          eq(schema.userGalleryImages.userId, userId),
          inArray(schema.userGalleryImages.id, imageIds)
        )
      );

    if (images.length !== imageIds.length) {
      return reply.status(400).send({ error: 'Invalid image IDs' });
    }

    // Update positions
    for (let i = 0; i < imageIds.length; i++) {
      await db
        .update(schema.userGalleryImages)
        .set({ position: i })
        .where(eq(schema.userGalleryImages.id, imageIds[i]));
    }

    return { success: true };
  });

  // View friend's gallery
  fastify.get('/:friendId/gallery', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);

    if (!(await areFriends(userId, friendId))) {
      return reply.status(403).send({ error: 'You must be friends to view gallery' });
    }

    const images = await db
      .select()
      .from(schema.userGalleryImages)
      .where(eq(schema.userGalleryImages.userId, friendId))
      .orderBy(schema.userGalleryImages.position);

    const data = images.map(img => ({
      ...img,
      url: `/gallery/${friendId}/${img.filename}`,
    }));

    return { data };
  });

  // ==========================================
  // Social Links Routes
  // ==========================================

  const MAX_SOCIAL_LINKS = 10;

  // Helper to validate URL
  function isValidUrl(string: string): boolean {
    try {
      const url = new URL(string);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }

  // Get own social links
  fastify.get('/social-links/my', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const links = await db
      .select()
      .from(schema.userSocialLinks)
      .where(eq(schema.userSocialLinks.userId, userId))
      .orderBy(schema.userSocialLinks.position);

    // Get visibility setting
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { socialLinksPublic: true },
    });

    return {
      data: links,
      isPublic: user?.socialLinksPublic ?? false,
    };
  });

  // Add a new social link
  fastify.post('/social-links', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { platform, url, displayName } = request.body as {
      platform: string;
      url: string;
      displayName?: string;
    };

    // Validate platform
    if (!schema.SOCIAL_PLATFORMS.includes(platform as any)) {
      return reply.status(400).send({ error: 'Invalid platform' });
    }

    // Validate URL format
    if (!isValidUrl(url)) {
      return reply.status(400).send({ error: 'Invalid URL. Must start with http:// or https://' });
    }

    // Check max links limit
    const [{ linkCount }] = await db
      .select({ linkCount: count() })
      .from(schema.userSocialLinks)
      .where(eq(schema.userSocialLinks.userId, userId));

    if (linkCount >= MAX_SOCIAL_LINKS) {
      return reply.status(400).send({ error: `Maximum ${MAX_SOCIAL_LINKS} social links allowed` });
    }

    // Get next position
    const [{ maxPos }] = await db
      .select({ maxPos: sql<number>`coalesce(max(${schema.userSocialLinks.position}), -1)` })
      .from(schema.userSocialLinks)
      .where(eq(schema.userSocialLinks.userId, userId));

    const [link] = await db
      .insert(schema.userSocialLinks)
      .values({
        userId,
        platform,
        url,
        displayName: displayName?.trim() || null,
        position: (maxPos || -1) + 1,
        createdAt: new Date(),
      })
      .returning();

    return { success: true, link };
  });

  // Update a social link
  fastify.put('/social-links/:linkId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const linkId = parseInt((request.params as { linkId: string }).linkId);
    const { platform, url, displayName } = request.body as {
      platform?: string;
      url?: string;
      displayName?: string;
    };

    // Verify ownership
    const existing = await db.query.userSocialLinks.findFirst({
      where: and(
        eq(schema.userSocialLinks.id, linkId),
        eq(schema.userSocialLinks.userId, userId)
      ),
    });

    if (!existing) {
      return reply.status(404).send({ error: 'Social link not found' });
    }

    // Validate if updating platform
    if (platform && !schema.SOCIAL_PLATFORMS.includes(platform as any)) {
      return reply.status(400).send({ error: 'Invalid platform' });
    }

    // Validate if updating URL
    if (url && !isValidUrl(url)) {
      return reply.status(400).send({ error: 'Invalid URL. Must start with http:// or https://' });
    }

    const [updated] = await db
      .update(schema.userSocialLinks)
      .set({
        ...(platform && { platform }),
        ...(url && { url }),
        ...(displayName !== undefined && { displayName: displayName?.trim() || null }),
      })
      .where(eq(schema.userSocialLinks.id, linkId))
      .returning();

    return { success: true, link: updated };
  });

  // Delete a social link
  fastify.delete('/social-links/:linkId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const linkId = parseInt((request.params as { linkId: string }).linkId);

    const existing = await db.query.userSocialLinks.findFirst({
      where: and(
        eq(schema.userSocialLinks.id, linkId),
        eq(schema.userSocialLinks.userId, userId)
      ),
    });

    if (!existing) {
      return reply.status(404).send({ error: 'Social link not found' });
    }

    await db.delete(schema.userSocialLinks).where(eq(schema.userSocialLinks.id, linkId));

    return { success: true };
  });

  // Reorder social links
  fastify.put('/social-links/reorder', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { linkIds } = request.body as { linkIds: number[] };

    if (!Array.isArray(linkIds) || linkIds.length === 0) {
      return reply.status(400).send({ error: 'linkIds array required' });
    }

    // Verify all links belong to user
    const links = await db
      .select({ id: schema.userSocialLinks.id })
      .from(schema.userSocialLinks)
      .where(
        and(
          eq(schema.userSocialLinks.userId, userId),
          inArray(schema.userSocialLinks.id, linkIds)
        )
      );

    if (links.length !== linkIds.length) {
      return reply.status(400).send({ error: 'Invalid link IDs' });
    }

    // Update positions
    for (let i = 0; i < linkIds.length; i++) {
      await db
        .update(schema.userSocialLinks)
        .set({ position: i })
        .where(eq(schema.userSocialLinks.id, linkIds[i]));
    }

    return { success: true };
  });

  // Toggle social links visibility (public/friends-only)
  fastify.put('/social-links/visibility', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { isPublic } = request.body as { isPublic: boolean };

    if (typeof isPublic !== 'boolean') {
      return reply.status(400).send({ error: 'isPublic must be a boolean' });
    }

    await db
      .update(schema.users)
      .set({ socialLinksPublic: isPublic })
      .where(eq(schema.users.id, userId));

    return { success: true, isPublic };
  });

  // View friend's social links (requires friendship OR public visibility)
  fastify.get('/:friendId/social-links', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);

    // Check if user has public social links
    const targetUser = await db.query.users.findFirst({
      where: eq(schema.users.id, friendId),
      columns: { socialLinksPublic: true },
    });

    if (!targetUser) {
      return reply.status(404).send({ error: 'User not found' });
    }

    // Allow access if public OR if they are friends
    const isFriend = await areFriends(userId, friendId);
    if (!targetUser.socialLinksPublic && !isFriend) {
      return reply.status(403).send({ error: 'Social links are private' });
    }

    const links = await db
      .select()
      .from(schema.userSocialLinks)
      .where(eq(schema.userSocialLinks.userId, friendId))
      .orderBy(schema.userSocialLinks.position);

    return { data: links };
  });

  // ==========================================
  // Privacy Settings Routes
  // ==========================================

  // Get privacy settings
  fastify.get('/privacy', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const settings = await getPrivacySettings(userId);
    return { data: settings };
  });

  // Update privacy settings
  fastify.put('/privacy', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const updates = request.body as Partial<{
      showOnlineStatus: boolean;
      showCurrentlyWatching: boolean;
      showInFriendActivity: boolean;
      anonymizePublicComments: boolean;
      hidePublicReactions: boolean;
      hidePublicFinishes: boolean;
      allowFriendRequests: boolean;
      closeFriendsOnlyWatching: boolean;
    }>;

    // Validate that all provided values are booleans
    for (const [key, value] of Object.entries(updates)) {
      if (typeof value !== 'boolean') {
        return reply.status(400).send({ error: `${key} must be a boolean` });
      }
    }

    const settings = await updatePrivacySettings(userId, updates);
    return { success: true, data: settings };
  });

  // ==========================================
  // Close Friends Routes
  // ==========================================

  // List close friends
  fastify.get('/close', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const closeFriends = await getCloseFriendsWithDetails(userId);
    return { data: closeFriends };
  });

  // Add to close friends
  fastify.post('/close/:friendId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);

    if (!friendId || isNaN(friendId)) {
      return reply.status(400).send({ error: 'Invalid friend ID' });
    }

    // Check if they are actually friends first
    if (!(await areFriends(userId, friendId))) {
      return reply.status(403).send({ error: 'You must be friends to add as close friend' });
    }

    const added = await addCloseFriend(userId, friendId);
    if (!added) {
      return reply.status(400).send({ error: 'Already a close friend' });
    }

    return { success: true };
  });

  // Remove from close friends
  fastify.delete('/close/:friendId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const friendId = parseInt((request.params as { friendId: string }).friendId);

    if (!friendId || isNaN(friendId)) {
      return reply.status(400).send({ error: 'Invalid friend ID' });
    }

    await removeCloseFriend(userId, friendId);
    return { success: true };
  });

  // ==========================================
  // Video Recommendation Routes
  // ==========================================

  // Send a video recommendation to a friend
  fastify.post('/recommend', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { friendId, mediaId, message } = request.body as {
      friendId: number;
      mediaId: number;
      message?: string;
    };

    if (!friendId || !mediaId) {
      return reply.status(400).send({ error: 'friendId and mediaId are required' });
    }

    // Check if they are friends
    if (!(await areFriends(userId, friendId))) {
      return reply.status(403).send({ error: 'You must be friends to send recommendations' });
    }

    // Check if media exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Check for duplicate recent recommendation (same video to same friend within 24h)
    const recentRec = await db.query.videoRecommendations.findFirst({
      where: and(
        eq(schema.videoRecommendations.fromUserId, userId),
        eq(schema.videoRecommendations.toUserId, friendId),
        eq(schema.videoRecommendations.mediaId, mediaId),
        sql`${schema.videoRecommendations.createdAt} > NOW() - INTERVAL '24 hours'`
      ),
    });

    if (recentRec) {
      return reply.status(400).send({ error: 'You already recommended this video to this friend recently' });
    }

    // Create recommendation
    const [recommendation] = await db
      .insert(schema.videoRecommendations)
      .values({
        fromUserId: userId,
        toUserId: friendId,
        mediaId,
        message: message?.trim() || null,
        isRead: false,
        createdAt: new Date(),
      })
      .returning();

    // Get sender info for notification
    const sender = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    // Get recipient for email
    const recipient = await db.query.users.findFirst({
      where: eq(schema.users.id, friendId),
    });

    // Send email notification (legacy - kept for backward compatibility)
    if (isSmtpConfigured() && sender && recipient) {
      sendVideoRecommendationEmail(
        recipient.email,
        recipient.username,
        sender.username,
        media.filename,
        mediaId,
        message?.trim()
      );
    }

    // Broadcast real-time notification (legacy SSE)
    if (sender) {
      broadcastToUser(friendId, {
        type: 'video_recommendation',
        friendId: userId,
        friendUsername: sender.username,
        mediaId,
        mediaTitle: media.filename,
        mediaThumbnail: media.thumbnailPath,
        recommendationId: recommendation.id,
        recommendationMessage: message?.trim(),
        timestamp: new Date().toISOString(),
      });

      // Create unified notification
      notifyVideoRecommendation(friendId, userId, sender.username, mediaId, media.filename, message?.trim());
    }

    return { success: true, recommendation };
  });

  // Get received recommendations (inbox)
  fastify.get('/recommendations', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const limit = Math.min(parseInt((request.query as { limit?: string }).limit || '50'), 100);
    const unreadOnly = (request.query as { unreadOnly?: string }).unreadOnly === 'true';

    const whereClause = unreadOnly
      ? and(eq(schema.videoRecommendations.toUserId, userId), eq(schema.videoRecommendations.isRead, false))
      : eq(schema.videoRecommendations.toUserId, userId);

    const recommendations = await db
      .select({
        id: schema.videoRecommendations.id,
        fromUserId: schema.videoRecommendations.fromUserId,
        mediaId: schema.videoRecommendations.mediaId,
        message: schema.videoRecommendations.message,
        isRead: schema.videoRecommendations.isRead,
        createdAt: schema.videoRecommendations.createdAt,
      })
      .from(schema.videoRecommendations)
      .where(whereClause)
      .orderBy(desc(schema.videoRecommendations.createdAt))
      .limit(limit);

    if (recommendations.length === 0) {
      return { data: [], unreadCount: 0 };
    }

    // Get sender info
    const senderIds = [...new Set(recommendations.map(r => r.fromUserId))];
    const senders = await db
      .select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(inArray(schema.users.id, senderIds));
    const senderMap = new Map(senders.map(s => [s.id, s.username]));

    // Get media info
    const mediaIds = [...new Set(recommendations.map(r => r.mediaId))];
    const medias = await db
      .select({
        id: schema.publicMedia.id,
        filename: schema.publicMedia.filename,
        thumbnailPath: schema.publicMedia.thumbnailPath,
        category: schema.publicMedia.category,
        durationSeconds: schema.publicMedia.durationSeconds,
      })
      .from(schema.publicMedia)
      .where(inArray(schema.publicMedia.id, mediaIds));
    const mediaMap = new Map(medias.map(m => [m.id, m]));

    // Get unread count
    const [{ unreadCount }] = await db
      .select({ unreadCount: count() })
      .from(schema.videoRecommendations)
      .where(and(eq(schema.videoRecommendations.toUserId, userId), eq(schema.videoRecommendations.isRead, false)));

    const data = recommendations.map(r => ({
      ...r,
      fromUsername: senderMap.get(r.fromUserId),
      media: mediaMap.get(r.mediaId) || null,
    }));

    return { data, unreadCount };
  });

  // Get unread recommendations count
  fastify.get('/recommendations/count', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const [{ unreadCount }] = await db
      .select({ unreadCount: count() })
      .from(schema.videoRecommendations)
      .where(and(eq(schema.videoRecommendations.toUserId, userId), eq(schema.videoRecommendations.isRead, false)));

    return { unreadCount };
  });

  // Mark recommendation as read
  fastify.post('/recommendations/:id/read', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const recommendationId = parseInt((request.params as { id: string }).id);

    const recommendation = await db.query.videoRecommendations.findFirst({
      where: and(
        eq(schema.videoRecommendations.id, recommendationId),
        eq(schema.videoRecommendations.toUserId, userId)
      ),
    });

    if (!recommendation) {
      return reply.status(404).send({ error: 'Recommendation not found' });
    }

    await db
      .update(schema.videoRecommendations)
      .set({ isRead: true })
      .where(eq(schema.videoRecommendations.id, recommendationId));

    return { success: true };
  });

  // Mark all recommendations as read
  fastify.post('/recommendations/read-all', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    await db
      .update(schema.videoRecommendations)
      .set({ isRead: true })
      .where(and(eq(schema.videoRecommendations.toUserId, userId), eq(schema.videoRecommendations.isRead, false)));

    return { success: true };
  });

  // Delete a recommendation (from inbox)
  fastify.delete('/recommendations/:id', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const recommendationId = parseInt((request.params as { id: string }).id);

    const recommendation = await db.query.videoRecommendations.findFirst({
      where: and(
        eq(schema.videoRecommendations.id, recommendationId),
        eq(schema.videoRecommendations.toUserId, userId)
      ),
    });

    if (!recommendation) {
      return reply.status(404).send({ error: 'Recommendation not found' });
    }

    await db.delete(schema.videoRecommendations).where(eq(schema.videoRecommendations.id, recommendationId));

    return { success: true };
  });
}

// Export for use in public.ts to update presence
export async function updateUserPresence(
  userId: number,
  mediaId: number | null,
  isOnline: boolean = true
) {
  const now = new Date();

  const existing = await db.query.userPresence.findFirst({
    where: eq(schema.userPresence.userId, userId),
  });

  if (existing) {
    const updates: Partial<typeof schema.userPresence.$inferInsert> = {
      isOnline,
      lastActivityAt: now,
    };

    // Only update video and broadcast if it changed
    if (mediaId !== null && mediaId !== existing.currentMediaId) {
      updates.currentMediaId = mediaId;
      updates.lastVideoChangeAt = now;

      // Get user's privacy settings
      const privacySettings = await getPrivacySettings(userId);

      // Only broadcast if user allows showing currently watching
      if (privacySettings.showCurrentlyWatching) {
        // Get user info and broadcast
        const user = await db.query.users.findFirst({
          where: eq(schema.users.id, userId),
        });

        if (user) {
          // Get media info
          const media = await db.query.publicMedia.findFirst({
            where: eq(schema.publicMedia.id, mediaId),
          });

          // If closeFriendsOnlyWatching is enabled, broadcast only to close friends
          if (privacySettings.closeFriendsOnlyWatching) {
            const closeFriendIds = await getCloseFriendIds(userId);
            for (const closeFriendId of closeFriendIds) {
              broadcastToUser(closeFriendId, {
                type: 'friend_watching',
                friendId: userId,
                friendUsername: user.username,
                mediaId,
                mediaTitle: media?.filename,
                timestamp: now.toISOString(),
              });
            }
          } else {
            await broadcastToFriends(userId, {
              type: 'friend_watching',
              friendId: userId,
              friendUsername: user.username,
              mediaId,
              mediaTitle: media?.filename,
              timestamp: now.toISOString(),
            });
          }
        }
      }
    }

    await db
      .update(schema.userPresence)
      .set(updates)
      .where(eq(schema.userPresence.userId, userId));
  } else {
    await db.insert(schema.userPresence).values({
      userId,
      isOnline,
      currentMediaId: mediaId,
      lastActivityAt: now,
      lastVideoChangeAt: mediaId ? now : null,
    });
  }
}
