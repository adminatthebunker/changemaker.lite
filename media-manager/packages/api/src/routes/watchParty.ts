import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, and, or, count, inArray, ne, lt, sql } from 'drizzle-orm';
import { approvedUserMiddleware, adminMiddleware } from '../middleware/auth.js';
import { verifyToken } from '../services/auth.js';
import { randomBytes } from 'crypto';
import { WebSocket } from 'ws';
import type { SignalMessage, PartySignalingState } from '../types/signaling.js';
import { areFriends, isBlocked, broadcastToUser, type FriendActivityEvent } from './friends.js';
import { notifyWatchPartyInvite } from '../services/notification.js';
import type { WatchPartySummaryStats } from '../db/schema.js';

// ============================================
// Types
// ============================================

interface WatchPartyEvent {
  type: 'playback_sync' | 'participant_joined' | 'participant_left' | 'participant_kicked' | 'chat_message' | 'party_ended' | 'party_started' | 'heartbeat' | 'reaction';
  data: unknown;
}

interface PlaybackSyncData {
  currentTime: number;
  isPlaying: boolean;
  timestamp: string;
}

interface ParticipantEventData {
  userId: number;
  username: string;
  count: number;
}

interface ChatMessageData {
  id: number;
  userId: number;
  username: string;
  content: string;
  createdAt: string;
}

interface ReactionEventData {
  id: string; // unique ID for animation key
  userId: number;
  username: string;
  emoji: string;
  reactionType: string;
  timestamp: string;
}

// Reaction types for watch party (same as video reactions)
const PARTY_REACTION_EMOJIS: Record<string, string> = {
  finish: '💦',
  ass: '🍑',
  cock: '🍆',
  tits: '🍒',
  head: '👅',
  sexy: '🫦',
  kinky: '😈',
};

// ============================================
// In-memory state
// ============================================

// SSE subscribers per party
const watchPartySubscribers = new Map<number, Set<(data: string) => void>>();

// WebSocket signaling connections per party (for WebRTC)
const partySignalingStates = new Map<number, PartySignalingState>();

// Rate limiting for chat messages (max 10 per minute per user)
const chatRateLimit = new Map<string, number[]>();

// Rate limiting for join attempts (max 10 per minute per IP)
const joinRateLimit = new Map<string, { count: number; resetAt: number }>();
const JOIN_RATE_LIMIT = 10;
const JOIN_RATE_WINDOW = 60 * 1000; // 1 minute

// Short-lived connection tickets for SSE/WebSocket auth (avoids tokens in URLs)
const connectionTickets = new Map<string, { userId: number; username: string; partyId: number; expiresAt: number }>();
const TICKET_EXPIRY = 30 * 1000; // 30 seconds

// Cleanup intervals for memory leak prevention
setInterval(() => {
  const now = Date.now();
  // Clean expired tickets
  for (const [ticket, data] of connectionTickets.entries()) {
    if (now > data.expiresAt) {
      connectionTickets.delete(ticket);
    }
  }
  // Clean expired rate limit entries
  for (const [key, record] of joinRateLimit.entries()) {
    if (now > record.resetAt) {
      joinRateLimit.delete(key);
    }
  }
  // Clean stale chat rate limit entries
  for (const [key, timestamps] of chatRateLimit.entries()) {
    const recentMessages = timestamps.filter(t => now - t < 60000);
    if (recentMessages.length === 0) {
      chatRateLimit.delete(key);
    } else {
      chatRateLimit.set(key, recentMessages);
    }
  }
}, 30000); // Every 30 seconds

// ============================================
// Helper functions
// ============================================

function generateInviteCode(): string {
  // Use 8 bytes (64-bit) for better entropy - resistant to brute force
  return randomBytes(8).toString('hex').toUpperCase();
}

// Sanitize chat message content to prevent XSS attacks
function sanitizeChatMessage(content: string): string {
  // Remove HTML tags
  let sanitized = content.replace(/<[^>]*>/g, '');
  // Encode HTML entities
  sanitized = sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
  // Remove control characters (except newlines and tabs)
  sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return sanitized.trim();
}

// Check join rate limit by IP
function checkJoinRateLimit(ip: string): boolean {
  const now = Date.now();
  const record = joinRateLimit.get(ip);

  if (!record || now > record.resetAt) {
    joinRateLimit.set(ip, { count: 1, resetAt: now + JOIN_RATE_WINDOW });
    return true;
  }

  if (record.count >= JOIN_RATE_LIMIT) {
    return false;
  }

  record.count++;
  return true;
}

function broadcastToParty(partyId: number, event: WatchPartyEvent) {
  const subscribers = watchPartySubscribers.get(partyId);
  console.log(`[broadcastToParty] Party ${partyId}, Event: ${event.type}, Subscribers: ${subscribers?.size || 0}`);

  if (subscribers) {
    const message = JSON.stringify(event);
    let successCount = 0;
    let failCount = 0;

    for (const subscriber of subscribers) {
      try {
        subscriber(message);
        successCount++;
      } catch (err) {
        failCount++;
        console.log('[broadcastToParty] Failed to send to subscriber:', err);
      }
    }

    console.log(`[broadcastToParty] Sent to ${successCount} subscribers, ${failCount} failed`);
  } else {
    console.log('[broadcastToParty] No subscribers found for party', partyId);
  }
}

function checkChatRateLimit(partyId: number, userId: number): boolean {
  const key = `${partyId}-${userId}`;
  const now = Date.now();
  const timestamps = chatRateLimit.get(key) || [];
  const recentMessages = timestamps.filter(t => now - t < 60000); // 1 minute

  if (recentMessages.length >= 10) {
    return false;
  }

  recentMessages.push(now);
  chatRateLimit.set(key, recentMessages);
  return true;
}

async function getParticipantCount(partyId: number): Promise<number> {
  const [result] = await db
    .select({ count: count() })
    .from(schema.watchPartyParticipants)
    .where(
      and(
        eq(schema.watchPartyParticipants.partyId, partyId),
        eq(schema.watchPartyParticipants.isConnected, true),
        eq(schema.watchPartyParticipants.isKicked, false)
      )
    );
  return result?.count || 0;
}

async function isUserInParty(partyId: number, userId: number): Promise<boolean> {
  const participant = await db.query.watchPartyParticipants.findFirst({
    where: and(
      eq(schema.watchPartyParticipants.partyId, partyId),
      eq(schema.watchPartyParticipants.userId, userId),
      eq(schema.watchPartyParticipants.isKicked, false)
    ),
  });
  return !!participant;
}

async function isUserKicked(partyId: number, userId: number): Promise<boolean> {
  const participant = await db.query.watchPartyParticipants.findFirst({
    where: and(
      eq(schema.watchPartyParticipants.partyId, partyId),
      eq(schema.watchPartyParticipants.userId, userId),
      eq(schema.watchPartyParticipants.isKicked, true)
    ),
  });
  return !!participant;
}

// Generate summary stats when a party ends
async function generatePartySummaryStats(
  partyId: number,
  startedAt: Date | null,
  endedAt: Date
): Promise<WatchPartySummaryStats> {
  // Get all participants
  const participants = await db
    .select()
    .from(schema.watchPartyParticipants)
    .where(eq(schema.watchPartyParticipants.partyId, partyId));

  // Get chat messages
  const chatMessages = await db
    .select()
    .from(schema.watchPartyChatMessages)
    .where(eq(schema.watchPartyChatMessages.partyId, partyId));

  // Get reactions
  const reactions = await db
    .select()
    .from(schema.watchPartyReactions)
    .where(eq(schema.watchPartyReactions.partyId, partyId));

  // Get usernames for all participants
  const userIds = [...new Set(participants.map(p => p.userId))];
  let userMap = new Map<number, string>();
  if (userIds.length > 0) {
    const users = await db
      .select({ id: schema.users.id, username: schema.users.username })
      .from(schema.users)
      .where(inArray(schema.users.id, userIds));
    userMap = new Map(users.map(u => [u.id, u.username]));
  }

  // Calculate total watch time
  const totalWatchTimeSeconds = startedAt
    ? Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000)
    : 0;

  // Calculate per-participant stats
  const participantMessageCounts = new Map<number, number>();
  const participantReactionCounts = new Map<number, number>();
  const participantWatchTimes = new Map<number, number>();

  for (const msg of chatMessages) {
    participantMessageCounts.set(msg.userId, (participantMessageCounts.get(msg.userId) || 0) + 1);
  }

  for (const reaction of reactions) {
    participantReactionCounts.set(reaction.userId, (participantReactionCounts.get(reaction.userId) || 0) + 1);
  }

  // Calculate watch time per participant
  for (const p of participants) {
    const joinedAt = p.joinedAt ? new Date(p.joinedAt) : null;
    const leftAt = p.leftAt ? new Date(p.leftAt) : endedAt;

    if (joinedAt) {
      const watchTime = Math.floor((leftAt.getTime() - joinedAt.getTime()) / 1000);
      participantWatchTimes.set(p.userId, Math.max(watchTime, 0));
    }
  }

  // Find most active chatter
  let mostActiveChatter: WatchPartySummaryStats['mostActiveChatter'];
  if (participantMessageCounts.size > 0) {
    const [topChatterId, topMessageCount] = [...participantMessageCounts.entries()].reduce(
      (max, current) => (current[1] > max[1] ? current : max),
      [0, 0]
    );
    if (topMessageCount > 0) {
      mostActiveChatter = {
        userId: topChatterId,
        username: userMap.get(topChatterId) || 'Unknown',
        messageCount: topMessageCount,
      };
    }
  }

  // Find most used reaction
  let mostUsedReaction: WatchPartySummaryStats['mostUsedReaction'];
  if (reactions.length > 0) {
    const reactionCounts = new Map<string, number>();
    for (const r of reactions) {
      reactionCounts.set(r.reactionType, (reactionCounts.get(r.reactionType) || 0) + 1);
    }

    const [topReactionType, topCount] = [...reactionCounts.entries()].reduce(
      (max, current) => (current[1] > max[1] ? current : max),
      ['', 0]
    );

    if (topCount > 0) {
      mostUsedReaction = {
        emoji: PARTY_REACTION_EMOJIS[topReactionType] || '❓',
        reactionType: topReactionType,
        count: topCount,
      };
    }
  }

  // Build participant details
  const participantDetails = userIds.map(userId => ({
    userId,
    username: userMap.get(userId) || 'Unknown',
    watchTimeSeconds: participantWatchTimes.get(userId) || 0,
    chatMessageCount: participantMessageCounts.get(userId) || 0,
    reactionCount: participantReactionCounts.get(userId) || 0,
  }));

  // Calculate peak participant count (all non-kicked participants)
  const peakParticipantCount = participants.filter(p => !p.isKicked).length;

  return {
    totalWatchTimeSeconds,
    peakParticipantCount,
    totalParticipants: userIds.length,
    chatMessageCount: chatMessages.length,
    reactionCount: reactions.length,
    mostActiveChatter,
    mostUsedReaction,
    participantDetails,
  };
}

// ============================================
// Routes
// ============================================

export async function watchPartyRoutes(fastify: FastifyInstance) {

  // ==========================================
  // List user's parties (active + recent)
  // ==========================================
  fastify.get('/', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    // Get parties where user is host or participant
    const hostedParties = await db
      .select()
      .from(schema.watchPartySessions)
      .where(eq(schema.watchPartySessions.hostId, userId))
      .orderBy(desc(schema.watchPartySessions.createdAt))
      .limit(20);

    const participantRecords = await db
      .select({ partyId: schema.watchPartyParticipants.partyId })
      .from(schema.watchPartyParticipants)
      .where(
        and(
          eq(schema.watchPartyParticipants.userId, userId),
          eq(schema.watchPartyParticipants.isKicked, false)
        )
      );

    const participantPartyIds = participantRecords.map(p => p.partyId);

    let joinedParties: typeof hostedParties = [];
    if (participantPartyIds.length > 0) {
      joinedParties = await db
        .select()
        .from(schema.watchPartySessions)
        .where(
          and(
            inArray(schema.watchPartySessions.id, participantPartyIds),
            ne(schema.watchPartySessions.hostId, userId)
          )
        )
        .orderBy(desc(schema.watchPartySessions.createdAt))
        .limit(20);
    }

    // Combine and get additional details
    const allParties = [...hostedParties, ...joinedParties];
    const mediaIds = [...new Set(allParties.map(p => p.mediaId))];
    const hostIds = [...new Set(allParties.map(p => p.hostId))];

    // Get media details
    let mediaMap = new Map<number, { id: number; filename: string; thumbnailPath: string | null }>();
    if (mediaIds.length > 0) {
      const medias = await db
        .select({
          id: schema.publicMedia.id,
          filename: schema.publicMedia.filename,
          thumbnailPath: schema.publicMedia.thumbnailPath
        })
        .from(schema.publicMedia)
        .where(inArray(schema.publicMedia.id, mediaIds));
      mediaMap = new Map(medias.map(m => [m.id, m]));
    }

    // Get host details
    let hostMap = new Map<number, { id: number; username: string }>();
    if (hostIds.length > 0) {
      const hosts = await db
        .select({ id: schema.users.id, username: schema.users.username })
        .from(schema.users)
        .where(inArray(schema.users.id, hostIds));
      hostMap = new Map(hosts.map(h => [h.id, h]));
    }

    // Get participant counts
    const partyCounts = await Promise.all(
      allParties.map(async (party) => ({
        partyId: party.id,
        count: await getParticipantCount(party.id),
      }))
    );
    const countMap = new Map(partyCounts.map(pc => [pc.partyId, pc.count]));

    const result = allParties.map(party => ({
      ...party,
      media: mediaMap.get(party.mediaId),
      host: hostMap.get(party.hostId),
      participantCount: countMap.get(party.id) || 0,
      isHost: party.hostId === userId,
    }));

    return {
      data: result,
      hosted: result.filter(p => p.isHost),
      joined: result.filter(p => !p.isHost),
    };
  });

  // ==========================================
  // Get watch party history (ended parties)
  // ==========================================
  fastify.get('/history', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const { limit = '20', offset = '0', hostedOnly = 'false' } = request.query as {
      limit?: string;
      offset?: string;
      hostedOnly?: string;
    };

    const limitNum = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const offsetNum = Math.max(parseInt(offset) || 0, 0);
    const hostedOnlyBool = hostedOnly === 'true';

    // Build the query for ended parties
    let partyIds: number[] = [];

    if (hostedOnlyBool) {
      // Only get parties where user was host
      const hostedParties = await db
        .select({ id: schema.watchPartySessions.id })
        .from(schema.watchPartySessions)
        .where(
          and(
            eq(schema.watchPartySessions.hostId, userId),
            eq(schema.watchPartySessions.status, 'ended')
          )
        )
        .orderBy(desc(schema.watchPartySessions.endedAt))
        .limit(limitNum)
        .offset(offsetNum);

      partyIds = hostedParties.map(p => p.id);
    } else {
      // Get all parties where user participated (as host or participant)
      const participatedParties = await db
        .select({ partyId: schema.watchPartyParticipants.partyId })
        .from(schema.watchPartyParticipants)
        .where(eq(schema.watchPartyParticipants.userId, userId));

      const participatedIds = participatedParties.map(p => p.partyId);

      if (participatedIds.length === 0) {
        return { data: [], total: 0 };
      }

      // Get ended parties from those IDs
      const endedParties = await db
        .select({ id: schema.watchPartySessions.id })
        .from(schema.watchPartySessions)
        .where(
          and(
            inArray(schema.watchPartySessions.id, participatedIds),
            eq(schema.watchPartySessions.status, 'ended')
          )
        )
        .orderBy(desc(schema.watchPartySessions.endedAt))
        .limit(limitNum)
        .offset(offsetNum);

      partyIds = endedParties.map(p => p.id);
    }

    if (partyIds.length === 0) {
      return { data: [], total: 0 };
    }

    // Get full party details
    const parties = await db
      .select()
      .from(schema.watchPartySessions)
      .where(inArray(schema.watchPartySessions.id, partyIds))
      .orderBy(desc(schema.watchPartySessions.endedAt));

    // Get media details
    const mediaIds = [...new Set(parties.map(p => p.mediaId))];
    let mediaMap = new Map<number, { id: number; filename: string; thumbnailPath: string | null }>();
    if (mediaIds.length > 0) {
      const medias = await db
        .select({
          id: schema.publicMedia.id,
          filename: schema.publicMedia.filename,
          thumbnailPath: schema.publicMedia.thumbnailPath,
        })
        .from(schema.publicMedia)
        .where(inArray(schema.publicMedia.id, mediaIds));
      mediaMap = new Map(medias.map(m => [m.id, m]));
    }

    // Get host usernames
    const hostIds = [...new Set(parties.map(p => p.hostId))];
    let hostMap = new Map<number, string>();
    if (hostIds.length > 0) {
      const hosts = await db
        .select({ id: schema.users.id, username: schema.users.username })
        .from(schema.users)
        .where(inArray(schema.users.id, hostIds));
      hostMap = new Map(hosts.map(h => [h.id, h.username]));
    }

    // Get participant counts for each party
    const participantCounts = await Promise.all(
      partyIds.map(async (partyId) => {
        const [{ total }] = await db
          .select({ total: count() })
          .from(schema.watchPartyParticipants)
          .where(eq(schema.watchPartyParticipants.partyId, partyId));
        return { partyId, count: total };
      })
    );
    const countMap = new Map(participantCounts.map(pc => [pc.partyId, pc.count]));

    // Build response
    const data = parties.map(party => {
      const media = mediaMap.get(party.mediaId);
      const duration = party.endedAt && party.startedAt
        ? Math.floor((new Date(party.endedAt).getTime() - new Date(party.startedAt).getTime()) / 1000)
        : 0;

      return {
        id: party.id,
        mediaId: party.mediaId,
        mediaTitle: media?.filename || 'Unknown',
        mediaThumbnail: media?.thumbnailPath || null,
        hostId: party.hostId,
        hostUsername: hostMap.get(party.hostId) || 'Unknown',
        participantCount: countMap.get(party.id) || 0,
        duration,
        startedAt: party.startedAt?.toISOString() || null,
        endedAt: party.endedAt?.toISOString() || null,
        wasHost: party.hostId === userId,
      };
    });

    // Get total count for pagination
    let totalQuery;
    if (hostedOnlyBool) {
      [{ total: totalQuery }] = await db
        .select({ total: count() })
        .from(schema.watchPartySessions)
        .where(
          and(
            eq(schema.watchPartySessions.hostId, userId),
            eq(schema.watchPartySessions.status, 'ended')
          )
        );
    } else {
      const participatedParties = await db
        .select({ partyId: schema.watchPartyParticipants.partyId })
        .from(schema.watchPartyParticipants)
        .where(eq(schema.watchPartyParticipants.userId, userId));

      const participatedIds = participatedParties.map(p => p.partyId);

      if (participatedIds.length === 0) {
        totalQuery = 0;
      } else {
        [{ total: totalQuery }] = await db
          .select({ total: count() })
          .from(schema.watchPartySessions)
          .where(
            and(
              inArray(schema.watchPartySessions.id, participatedIds),
              eq(schema.watchPartySessions.status, 'ended')
            )
          );
      }
    }

    return { data, total: totalQuery };
  });

  // ==========================================
  // Get participants for a specific party
  // ==========================================
  fastify.get('/:id/participants', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);

    // Get the party
    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    // Verify user was a participant or is host
    const wasParticipant = await db.query.watchPartyParticipants.findFirst({
      where: and(
        eq(schema.watchPartyParticipants.partyId, partyId),
        eq(schema.watchPartyParticipants.userId, userId)
      ),
    });

    if (!wasParticipant && party.hostId !== userId) {
      return reply.status(403).send({ error: 'You were not part of this party' });
    }

    // Get all participants
    const participants = await db
      .select({
        id: schema.watchPartyParticipants.id,
        userId: schema.watchPartyParticipants.userId,
        isConnected: schema.watchPartyParticipants.isConnected,
        isKicked: schema.watchPartyParticipants.isKicked,
        joinedAt: schema.watchPartyParticipants.joinedAt,
        leftAt: schema.watchPartyParticipants.leftAt,
      })
      .from(schema.watchPartyParticipants)
      .where(eq(schema.watchPartyParticipants.partyId, partyId))
      .orderBy(schema.watchPartyParticipants.joinedAt);

    // Get user details
    const participantUserIds = participants.map(p => p.userId);
    let userMap = new Map<number, string>();
    if (participantUserIds.length > 0) {
      const users = await db
        .select({ id: schema.users.id, username: schema.users.username })
        .from(schema.users)
        .where(inArray(schema.users.id, participantUserIds));
      userMap = new Map(users.map(u => [u.id, u.username]));
    }

    const data = participants.map(p => ({
      ...p,
      username: userMap.get(p.userId) || 'Unknown',
      isHost: p.userId === party.hostId,
      watchTimeSeconds: p.leftAt && p.joinedAt
        ? Math.floor((new Date(p.leftAt).getTime() - new Date(p.joinedAt).getTime()) / 1000)
        : null,
    }));

    return {
      data,
      hostId: party.hostId,
      total: participants.length,
    };
  });

  // ==========================================
  // Get summary for an ended party
  // ==========================================
  fastify.get('/:id/summary', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);

    // Get the party
    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    // Verify user was a participant or is host
    const wasParticipant = await db.query.watchPartyParticipants.findFirst({
      where: and(
        eq(schema.watchPartyParticipants.partyId, partyId),
        eq(schema.watchPartyParticipants.userId, userId)
      ),
    });

    if (!wasParticipant && party.hostId !== userId) {
      return reply.status(403).send({ error: 'You were not part of this party' });
    }

    // Only show summary for ended parties
    if (party.status !== 'ended') {
      return reply.status(400).send({ error: 'Party has not ended yet' });
    }

    // If summaryStats exists, return it. Otherwise generate it now (for older parties)
    let summary = party.summaryStats;
    if (!summary && party.endedAt) {
      summary = await generatePartySummaryStats(partyId, party.startedAt, party.endedAt);

      // Save the generated summary for future requests
      await db
        .update(schema.watchPartySessions)
        .set({ summaryStats: summary })
        .where(eq(schema.watchPartySessions.id, partyId));
    }

    // Get media info for context
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, party.mediaId),
      columns: { id: true, filename: true, thumbnailPath: true, durationSeconds: true },
    });

    // Get host info
    const host = await db.query.users.findFirst({
      where: eq(schema.users.id, party.hostId),
      columns: { id: true, username: true },
    });

    return {
      partyId: party.id,
      media,
      host,
      startedAt: party.startedAt?.toISOString() || null,
      endedAt: party.endedAt?.toISOString() || null,
      summary,
    };
  });

  // ==========================================
  // Create new party
  // ==========================================
  fastify.post('/', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { mediaId, maxParticipants = 20, allowChat = true } = request.body as {
      mediaId: number;
      maxParticipants?: number;
      allowChat?: boolean;
    };

    if (!mediaId) {
      return reply.status(400).send({ error: 'mediaId is required' });
    }

    // Verify media exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Generate unique invite code
    let inviteCode = generateInviteCode();
    let attempts = 0;
    while (attempts < 5) {
      const existing = await db.query.watchPartySessions.findFirst({
        where: eq(schema.watchPartySessions.inviteCode, inviteCode),
      });
      if (!existing) break;
      inviteCode = generateInviteCode();
      attempts++;
    }

    // Create party
    const [party] = await db
      .insert(schema.watchPartySessions)
      .values({
        hostId: userId,
        mediaId,
        inviteCode,
        status: 'waiting',
        maxParticipants: Math.min(Math.max(maxParticipants, 2), 50),
        allowChat,
        createdAt: new Date(),
      })
      .returning();

    // Add host as first participant
    await db.insert(schema.watchPartyParticipants).values({
      partyId: party.id,
      userId,
      isConnected: true,
      joinedAt: new Date(),
    });

    // Get host info
    const host = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { id: true, username: true },
    });

    return {
      party: {
        ...party,
        media,
        host,
        participantCount: 1,
      },
      inviteUrl: `/watch-party/join/${inviteCode}`,
    };
  });

  // ==========================================
  // Quick Start: Create party AND invite friends in one call
  // ==========================================
  fastify.post('/quick-start', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { mediaId, friendIds = [], maxParticipants = 20, allowChat = true } = request.body as {
      mediaId: number;
      friendIds?: number[];
      maxParticipants?: number;
      allowChat?: boolean;
    };

    if (!mediaId) {
      return reply.status(400).send({ error: 'mediaId is required' });
    }

    // Verify media exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    // Generate unique invite code
    let inviteCode = generateInviteCode();
    let attempts = 0;
    while (attempts < 5) {
      const existing = await db.query.watchPartySessions.findFirst({
        where: eq(schema.watchPartySessions.inviteCode, inviteCode),
      });
      if (!existing) break;
      inviteCode = generateInviteCode();
      attempts++;
    }

    // Create party
    const [party] = await db
      .insert(schema.watchPartySessions)
      .values({
        hostId: userId,
        mediaId,
        inviteCode,
        status: 'waiting',
        maxParticipants: Math.min(Math.max(maxParticipants, 2), 50),
        allowChat,
        createdAt: new Date(),
      })
      .returning();

    // Add host as first participant
    await db.insert(schema.watchPartyParticipants).values({
      partyId: party.id,
      userId,
      isConnected: true,
      joinedAt: new Date(),
    });

    // Get host info
    const host = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { id: true, username: true },
    });

    // If friendIds provided, send invites
    const invited: { userId: number; username: string }[] = [];
    const inviteErrors: { userId: number; reason: string }[] = [];

    if (friendIds.length > 0) {
      for (const friendId of friendIds) {
        // Check if user is a friend
        if (!(await areFriends(userId, friendId))) {
          inviteErrors.push({ userId: friendId, reason: 'Not a friend' });
          continue;
        }

        // Check if blocked
        if (await isBlocked(userId, friendId)) {
          inviteErrors.push({ userId: friendId, reason: 'User is blocked' });
          continue;
        }

        // Get friend's username
        const friend = await db.query.users.findFirst({
          where: eq(schema.users.id, friendId),
          columns: { username: true },
        });

        // Create invite
        const [invite] = await db.insert(schema.watchPartyInvites).values({
          partyId: party.id,
          fromUserId: userId,
          toUserId: friendId,
          status: 'pending',
        }).returning();

        invited.push({ userId: friendId, username: friend?.username || 'Unknown' });

        // Send real-time notification via SSE (legacy)
        broadcastToUser(friendId, {
          type: 'watch_party_invite',
          friendId: userId,
          friendUsername: host?.username || 'Unknown',
          mediaId: media.id,
          mediaTitle: media.filename,
          mediaThumbnail: media.thumbnailPath,
          inviteId: invite.id,
          partyId: party.id,
          timestamp: new Date().toISOString(),
        });

        // Create unified notification
        notifyWatchPartyInvite(
          friendId,
          userId,
          host?.username || 'Unknown',
          party.id,
          media.id,
          media.filename,
          media.thumbnailPath
        );
      }
    }

    return {
      party: {
        ...party,
        media,
        host,
        participantCount: 1,
      },
      inviteUrl: `/watch-party/join/${inviteCode}`,
      invited,
      inviteErrors,
    };
  });

  // ==========================================
  // Get party details
  // ==========================================
  fastify.get('/:id', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    // Get media
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, party.mediaId),
    });

    // Get host
    const host = await db.query.users.findFirst({
      where: eq(schema.users.id, party.hostId),
      columns: { id: true, username: true },
    });

    // Get participants
    const participantRecords = await db
      .select({
        id: schema.watchPartyParticipants.id,
        userId: schema.watchPartyParticipants.userId,
        isConnected: schema.watchPartyParticipants.isConnected,
        joinedAt: schema.watchPartyParticipants.joinedAt,
      })
      .from(schema.watchPartyParticipants)
      .where(
        and(
          eq(schema.watchPartyParticipants.partyId, partyId),
          eq(schema.watchPartyParticipants.isKicked, false)
        )
      );

    const participantUserIds = participantRecords.map(p => p.userId);
    let userMap = new Map<number, { id: number; username: string }>();
    if (participantUserIds.length > 0) {
      const users = await db
        .select({ id: schema.users.id, username: schema.users.username })
        .from(schema.users)
        .where(inArray(schema.users.id, participantUserIds));
      userMap = new Map(users.map(u => [u.id, u]));
    }

    const participants = participantRecords.map(p => ({
      ...p,
      username: userMap.get(p.userId)?.username || 'Unknown',
    }));

    // Get recent chat messages
    const chatMessages = await db
      .select()
      .from(schema.watchPartyChatMessages)
      .where(eq(schema.watchPartyChatMessages.partyId, partyId))
      .orderBy(desc(schema.watchPartyChatMessages.createdAt))
      .limit(50);

    // Enrich chat messages with usernames
    const chatUserIds = [...new Set(chatMessages.map(m => m.userId))];
    let chatUserMap = new Map<number, string>();
    if (chatUserIds.length > 0) {
      const chatUsers = await db
        .select({ id: schema.users.id, username: schema.users.username })
        .from(schema.users)
        .where(inArray(schema.users.id, chatUserIds));
      chatUserMap = new Map(chatUsers.map(u => [u.id, u.username]));
    }

    const enrichedMessages = chatMessages
      .map(m => ({
        ...m,
        username: chatUserMap.get(m.userId) || 'Unknown',
      }))
      .reverse(); // Oldest first for chat display

    return {
      ...party,
      media,
      host,
      participants,
      participantCount: participants.filter(p => p.isConnected).length,
      chatMessages: enrichedMessages,
      isHost: party.hostId === userId,
      isParticipant: await isUserInParty(partyId, userId),
    };
  });

  // ==========================================
  // Join party via invite code
  // ==========================================
  fastify.get('/join/:inviteCode', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { inviteCode } = request.params as { inviteCode: string };

    // Rate limit join attempts by IP to prevent invite code brute forcing
    const ip = request.ip || (request.headers['x-forwarded-for'] as string) || 'unknown';
    if (!checkJoinRateLimit(ip)) {
      return reply.status(429).send({ error: 'Too many join attempts. Please wait a minute.' });
    }

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.inviteCode, inviteCode.toUpperCase()),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    if (party.status === 'ended') {
      return reply.status(400).send({ error: 'Party has ended' });
    }

    // Check if user was kicked
    if (await isUserKicked(party.id, userId)) {
      return reply.status(403).send({ error: 'You have been removed from this party' });
    }

    // Check participant limit
    const currentCount = await getParticipantCount(party.id);
    if (currentCount >= party.maxParticipants!) {
      return reply.status(400).send({ error: 'Party is full' });
    }

    // Check if already a participant
    const existingParticipant = await db.query.watchPartyParticipants.findFirst({
      where: and(
        eq(schema.watchPartyParticipants.partyId, party.id),
        eq(schema.watchPartyParticipants.userId, userId)
      ),
    });

    if (existingParticipant) {
      // Update connection status
      await db
        .update(schema.watchPartyParticipants)
        .set({ isConnected: true, leftAt: null })
        .where(eq(schema.watchPartyParticipants.id, existingParticipant.id));
    } else {
      // Add as new participant
      await db.insert(schema.watchPartyParticipants).values({
        partyId: party.id,
        userId,
        isConnected: true,
        joinedAt: new Date(),
      });
    }

    // Get username for broadcast
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { username: true },
    });

    // Mark any pending invites for this user to this party as accepted
    await db
      .update(schema.watchPartyInvites)
      .set({ status: 'accepted', respondedAt: new Date() })
      .where(
        and(
          eq(schema.watchPartyInvites.partyId, party.id),
          eq(schema.watchPartyInvites.toUserId, userId),
          eq(schema.watchPartyInvites.status, 'pending')
        )
      );

    // Broadcast to party
    const newCount = await getParticipantCount(party.id);
    broadcastToParty(party.id, {
      type: 'participant_joined',
      data: {
        userId,
        username: user?.username || 'Unknown',
        count: newCount,
      } as ParticipantEventData,
    });

    return { partyId: party.id, success: true };
  });

  // ==========================================
  // Leave party
  // ==========================================
  fastify.post('/:id/leave', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    // If host leaves, end the party
    if (party.hostId === userId) {
      await db
        .update(schema.watchPartySessions)
        .set({ status: 'ended', endedAt: new Date() })
        .where(eq(schema.watchPartySessions.id, partyId));

      broadcastToParty(partyId, {
        type: 'party_ended',
        data: {},
      });

      return { success: true, partyEnded: true };
    }

    // Mark participant as disconnected
    await db
      .update(schema.watchPartyParticipants)
      .set({ isConnected: false, leftAt: new Date() })
      .where(
        and(
          eq(schema.watchPartyParticipants.partyId, partyId),
          eq(schema.watchPartyParticipants.userId, userId)
        )
      );

    // Get username for broadcast
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { username: true },
    });

    const newCount = await getParticipantCount(partyId);
    broadcastToParty(partyId, {
      type: 'participant_left',
      data: {
        userId,
        username: user?.username || 'Unknown',
        count: newCount,
      } as ParticipantEventData,
    });

    return { success: true };
  });

  // ==========================================
  // End party (host only)
  // ==========================================
  fastify.post('/:id/end', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    if (party.hostId !== userId) {
      return reply.status(403).send({ error: 'Only the host can end the party' });
    }

    const endedAt = new Date();

    // Generate summary stats
    const summaryStats = await generatePartySummaryStats(partyId, party.startedAt, endedAt);

    await db
      .update(schema.watchPartySessions)
      .set({
        status: 'ended',
        endedAt,
        summaryStats,
      })
      .where(eq(schema.watchPartySessions.id, partyId));

    // Expire all pending invites for this party
    await db
      .update(schema.watchPartyInvites)
      .set({ status: 'expired', respondedAt: new Date() })
      .where(
        and(
          eq(schema.watchPartyInvites.partyId, partyId),
          eq(schema.watchPartyInvites.status, 'pending')
        )
      );

    broadcastToParty(partyId, {
      type: 'party_ended',
      data: { summary: summaryStats },
    });

    return { success: true, summary: summaryStats };
  });

  // ==========================================
  // Kick participant (host only)
  // ==========================================
  fastify.post('/:id/kick/:targetUserId', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id, targetUserId } = request.params as { id: string; targetUserId: string };
    const partyId = parseInt(id);
    const targetId = parseInt(targetUserId);

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    if (party.hostId !== userId) {
      return reply.status(403).send({ error: 'Only the host can kick participants' });
    }

    if (targetId === userId) {
      return reply.status(400).send({ error: 'Cannot kick yourself' });
    }

    // Mark as kicked
    await db
      .update(schema.watchPartyParticipants)
      .set({ isKicked: true, isConnected: false, leftAt: new Date() })
      .where(
        and(
          eq(schema.watchPartyParticipants.partyId, partyId),
          eq(schema.watchPartyParticipants.userId, targetId)
        )
      );

    // Get username for broadcast
    const targetUser = await db.query.users.findFirst({
      where: eq(schema.users.id, targetId),
      columns: { username: true },
    });

    // Expire any pending invites for the kicked user
    await db
      .update(schema.watchPartyInvites)
      .set({ status: 'expired', respondedAt: new Date() })
      .where(
        and(
          eq(schema.watchPartyInvites.partyId, partyId),
          eq(schema.watchPartyInvites.toUserId, targetId),
          eq(schema.watchPartyInvites.status, 'pending')
        )
      );

    const newCount = await getParticipantCount(partyId);
    broadcastToParty(partyId, {
      type: 'participant_kicked',
      data: {
        userId: targetId,
        username: targetUser?.username || 'Unknown',
        count: newCount,
      } as ParticipantEventData,
    });

    return { success: true };
  });

  // ==========================================
  // Sync playback state (host only)
  // ==========================================
  fastify.post('/:id/sync', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);
    const { currentTime, isPlaying } = request.body as {
      currentTime: number;
      isPlaying: boolean;
    };

    console.log('[WatchParty API] Sync request received:', {
      partyId,
      userId,
      currentTime,
      isPlaying
    });

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      console.log('[WatchParty API] Party not found:', partyId);
      return reply.status(404).send({ error: 'Party not found' });
    }

    console.log('[WatchParty API] Party found:', {
      partyId,
      hostId: party.hostId,
      requestingUserId: userId,
      isHost: party.hostId === userId,
      status: party.status
    });

    if (party.hostId !== userId) {
      console.log('[WatchParty API] User is not host');
      return reply.status(403).send({ error: 'Only the host can control playback' });
    }

    if (party.status === 'ended') {
      console.log('[WatchParty API] Party has ended');
      return reply.status(400).send({ error: 'Party has ended' });
    }

    // Update party state
    const newStatus = isPlaying ? 'active' : 'paused';
    const updates: Partial<typeof party> = {
      currentTime: Math.floor(currentTime),
      isPlaying,
      status: newStatus as 'waiting' | 'active' | 'paused' | 'ended',
    };

    // Set startedAt on first play
    if (isPlaying && party.status === 'waiting') {
      updates.startedAt = new Date();
      console.log('[WatchParty API] First play - setting startedAt');
    }

    console.log('[WatchParty API] Updating party state:', updates);
    await db
      .update(schema.watchPartySessions)
      .set(updates)
      .where(eq(schema.watchPartySessions.id, partyId));

    // Broadcast to all participants
    const subscriberCount = watchPartySubscribers.get(partyId)?.size || 0;
    console.log(`[WatchParty API] Broadcasting to ${subscriberCount} subscribers`);

    broadcastToParty(partyId, {
      type: 'playback_sync',
      data: {
        currentTime,
        isPlaying,
        timestamp: new Date().toISOString(),
      } as PlaybackSyncData,
    });

    console.log('[WatchParty API] Sync complete');
    return { success: true };
  });

  // ==========================================
  // Send chat message
  // ==========================================
  fastify.post('/:id/chat', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);
    const { content } = request.body as { content: string };

    if (!content || content.trim().length === 0) {
      return reply.status(400).send({ error: 'Message content is required' });
    }

    if (content.length > 500) {
      return reply.status(400).send({ error: 'Message too long (max 500 characters)' });
    }

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    if (party.status === 'ended') {
      return reply.status(400).send({ error: 'Party has ended' });
    }

    if (!party.allowChat) {
      return reply.status(403).send({ error: 'Chat is disabled for this party' });
    }

    // Verify user is participant
    if (!(await isUserInParty(partyId, userId))) {
      return reply.status(403).send({ error: 'You are not in this party' });
    }

    // Rate limit
    if (!checkChatRateLimit(partyId, userId)) {
      return reply.status(429).send({ error: 'Too many messages. Please slow down.' });
    }

    // Sanitize content to prevent XSS attacks
    const sanitizedContent = sanitizeChatMessage(content);
    if (sanitizedContent.length === 0) {
      return reply.status(400).send({ error: 'Message content is required' });
    }

    // Insert message with sanitized content
    const [message] = await db
      .insert(schema.watchPartyChatMessages)
      .values({
        partyId,
        userId,
        content: sanitizedContent,
        createdAt: new Date(),
      })
      .returning();

    // Get username for broadcast
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { username: true },
    });

    broadcastToParty(partyId, {
      type: 'chat_message',
      data: {
        id: message.id,
        userId,
        username: user?.username || 'Unknown',
        content: message.content,
        createdAt: message.createdAt?.toISOString() || new Date().toISOString(),
      } as ChatMessageData,
    });

    return { success: true, messageId: message.id };
  });

  // ==========================================
  // Send reaction (floating emoji)
  // ==========================================
  fastify.post('/:id/reaction', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);
    const { reactionType, videoTimestamp } = request.body as { reactionType: string; videoTimestamp?: number };

    // Validate reaction type
    if (!reactionType || !PARTY_REACTION_EMOJIS[reactionType]) {
      return reply.status(400).send({ error: 'Invalid reaction type' });
    }

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    if (party.status === 'ended') {
      return reply.status(400).send({ error: 'Party has ended' });
    }

    // Verify user is participant
    if (!(await isUserInParty(partyId, userId))) {
      return reply.status(403).send({ error: 'You are not in this party' });
    }

    // Get username for broadcast
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { username: true },
    });

    // Persist reaction to database for summary stats
    await db.insert(schema.watchPartyReactions).values({
      partyId,
      userId,
      reactionType,
      videoTimestamp: videoTimestamp ? Math.floor(videoTimestamp) : party.currentTime || 0,
      createdAt: new Date(),
    });

    // Generate unique ID for this reaction (for animation keying)
    const reactionId = `${userId}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    // Broadcast reaction to all party members
    broadcastToParty(partyId, {
      type: 'reaction',
      data: {
        id: reactionId,
        userId,
        username: user?.username || 'Unknown',
        emoji: PARTY_REACTION_EMOJIS[reactionType],
        reactionType,
        timestamp: new Date().toISOString(),
      } as ReactionEventData,
    });

    return { success: true, reactionId };
  });

  // ==========================================
  // Generate connection ticket (for SSE/WebSocket auth)
  // This avoids exposing JWT tokens in URL query parameters
  // ==========================================
  fastify.post('/:id/ticket', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const username = request.user!.username;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);

    // Verify party exists
    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    // Verify user is in party or is host
    if (!(await isUserInParty(partyId, userId)) && party.hostId !== userId) {
      return reply.status(403).send({ error: 'Not in party' });
    }

    // Generate short-lived, one-time-use ticket
    const ticket = randomBytes(32).toString('hex');
    connectionTickets.set(ticket, {
      userId,
      username,
      partyId,
      expiresAt: Date.now() + TICKET_EXPIRY,
    });

    return { ticket };
  });

  // ==========================================
  // SSE stream for real-time updates
  // Uses ticket-based auth to avoid exposing tokens in URLs
  // ==========================================
  fastify.get('/:id/stream', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { ticket } = request.query as { ticket?: string };
    const partyId = parseInt(id);

    // Validate ticket (secure alternative to token in URL)
    if (!ticket) {
      console.log('[WatchParty SSE] No ticket provided');
      return reply.status(401).send({ error: 'Connection ticket required' });
    }

    const ticketData = connectionTickets.get(ticket);
    if (!ticketData) {
      console.log('[WatchParty SSE] Invalid ticket');
      return reply.status(401).send({ error: 'Invalid connection ticket' });
    }

    if (ticketData.partyId !== partyId) {
      console.log('[WatchParty SSE] Ticket party mismatch');
      return reply.status(401).send({ error: 'Ticket not valid for this party' });
    }

    if (Date.now() > ticketData.expiresAt) {
      connectionTickets.delete(ticket);
      console.log('[WatchParty SSE] Ticket expired');
      return reply.status(401).send({ error: 'Connection ticket expired' });
    }

    // Consume ticket (one-time use for security)
    connectionTickets.delete(ticket);
    const userId = ticketData.userId;

    console.log('[WatchParty SSE] Connection request:', { partyId, userId });

    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      console.log('[WatchParty SSE] Party not found:', partyId);
      return reply.status(404).send({ error: 'Party not found' });
    }

    // Verify user is participant or host (double-check, ticket already verified membership)
    const isInParty = await isUserInParty(partyId, userId);
    console.log('[WatchParty SSE] Access check:', {
      userId,
      isInParty,
      isHost: party.hostId === userId
    });

    if (!isInParty && party.hostId !== userId) {
      console.log('[WatchParty SSE] Access denied');
      return reply.status(403).send({ error: 'You are not in this party' });
    }

    // Set SSE headers
    console.log('[WatchParty SSE] Setting up SSE connection');
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    // Send initial state
    const initialState: WatchPartyEvent = {
      type: 'playback_sync',
      data: {
        currentTime: party.currentTime || 0,
        isPlaying: party.isPlaying || false,
        timestamp: new Date().toISOString(),
      } as PlaybackSyncData,
    };
    console.log('[WatchParty SSE] Sending initial state:', initialState.data);
    reply.raw.write(`data: ${JSON.stringify(initialState)}\n\n`);

    // Create subscriber
    const subscriber = (data: string) => {
      try {
        reply.raw.write(`data: ${data}\n\n`);
      } catch (err) {
        console.log('[WatchParty SSE] Failed to write to client:', err);
      }
    };

    // Add to subscribers
    if (!watchPartySubscribers.has(partyId)) {
      watchPartySubscribers.set(partyId, new Set());
    }
    watchPartySubscribers.get(partyId)!.add(subscriber);
    console.log(`[WatchParty SSE] Subscriber added. Total: ${watchPartySubscribers.get(partyId)!.size}`);

    // Mark user as connected
    await db
      .update(schema.watchPartyParticipants)
      .set({ isConnected: true })
      .where(
        and(
          eq(schema.watchPartyParticipants.partyId, partyId),
          eq(schema.watchPartyParticipants.userId, userId)
        )
      );

    // Heartbeat to keep connection alive
    const heartbeatInterval = setInterval(() => {
      try {
        reply.raw.write(`data: ${JSON.stringify({ type: 'heartbeat', data: {} })}\n\n`);
      } catch {
        clearInterval(heartbeatInterval);
      }
    }, 30000);

    // Cleanup on disconnect
    request.raw.on('close', async () => {
      console.log(`[WatchParty SSE] Client disconnected: user ${userId} from party ${partyId}`);
      clearInterval(heartbeatInterval);
      watchPartySubscribers.get(partyId)?.delete(subscriber);

      const remaining = watchPartySubscribers.get(partyId)?.size || 0;
      console.log(`[WatchParty SSE] Remaining subscribers: ${remaining}`);

      if (watchPartySubscribers.get(partyId)?.size === 0) {
        watchPartySubscribers.delete(partyId);
        console.log(`[WatchParty SSE] No subscribers left, removed party ${partyId} from map`);
      }

      // Mark user as disconnected
      await db
        .update(schema.watchPartyParticipants)
        .set({ isConnected: false })
        .where(
          and(
            eq(schema.watchPartyParticipants.partyId, partyId),
            eq(schema.watchPartyParticipants.userId, userId)
          )
        );

      // Notify others
      const user = await db.query.users.findFirst({
        where: eq(schema.users.id, userId),
        columns: { username: true },
      });

      const newCount = await getParticipantCount(partyId);
      broadcastToParty(partyId, {
        type: 'participant_left',
        data: {
          userId,
          username: user?.username || 'Unknown',
          count: newCount,
        } as ParticipantEventData,
      });
    });
  });

  // ==========================================
  // WebSocket signaling for WebRTC
  // ==========================================
  // ==========================================
  // Watch Party Invites
  // ==========================================

  // Send invites to friends (host only)
  fastify.post('/:id/invite', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);
    const { friendIds } = request.body as { friendIds: number[] };

    if (!friendIds || !Array.isArray(friendIds) || friendIds.length === 0) {
      return reply.status(400).send({ error: 'friendIds array is required' });
    }

    // Validate party and host
    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      return reply.status(404).send({ error: 'Party not found' });
    }

    if (party.hostId !== userId) {
      return reply.status(403).send({ error: 'Only the host can invite friends' });
    }

    if (party.status === 'ended') {
      return reply.status(400).send({ error: 'Party has ended' });
    }

    // Get host username
    const host = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { username: true },
    });

    // Get media info for notification
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, party.mediaId),
      columns: { id: true, filename: true, thumbnailPath: true },
    });

    const invited: { userId: number; username: string }[] = [];
    const errors: { userId: number; reason: string }[] = [];

    for (const friendId of friendIds) {
      // Check if user is a friend
      if (!(await areFriends(userId, friendId))) {
        errors.push({ userId: friendId, reason: 'Not a friend' });
        continue;
      }

      // Check if blocked
      if (await isBlocked(userId, friendId)) {
        errors.push({ userId: friendId, reason: 'User is blocked' });
        continue;
      }

      // Check if already in party
      if (await isUserInParty(partyId, friendId)) {
        errors.push({ userId: friendId, reason: 'Already in party' });
        continue;
      }

      // Check if was kicked
      if (await isUserKicked(partyId, friendId)) {
        errors.push({ userId: friendId, reason: 'User was kicked from party' });
        continue;
      }

      // Check for existing pending invite
      const existingInvite = await db.query.watchPartyInvites.findFirst({
        where: and(
          eq(schema.watchPartyInvites.partyId, partyId),
          eq(schema.watchPartyInvites.toUserId, friendId),
          eq(schema.watchPartyInvites.status, 'pending')
        ),
      });

      if (existingInvite) {
        errors.push({ userId: friendId, reason: 'Invite already pending' });
        continue;
      }

      // Get friend's username
      const friend = await db.query.users.findFirst({
        where: eq(schema.users.id, friendId),
        columns: { username: true },
      });

      // Create invite
      const [invite] = await db.insert(schema.watchPartyInvites).values({
        partyId,
        fromUserId: userId,
        toUserId: friendId,
        status: 'pending',
      }).returning();

      invited.push({ userId: friendId, username: friend?.username || 'Unknown' });

      // Send real-time notification via SSE (legacy)
      broadcastToUser(friendId, {
        type: 'watch_party_invite',
        friendId: userId,
        friendUsername: host?.username || 'Unknown',
        mediaId: media?.id,
        mediaTitle: media?.filename,
        mediaThumbnail: media?.thumbnailPath,
        inviteId: invite.id,
        partyId: party.id,
        timestamp: new Date().toISOString(),
      });

      // Create unified notification
      notifyWatchPartyInvite(
        friendId,
        userId,
        host?.username || 'Unknown',
        party.id,
        media?.id,
        media?.filename,
        media?.thumbnailPath ?? undefined
      );
    }

    return { invited, errors };
  });

  // Get pending invites for current user
  fastify.get('/invites', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const invites = await db
      .select({
        id: schema.watchPartyInvites.id,
        partyId: schema.watchPartyInvites.partyId,
        fromUserId: schema.watchPartyInvites.fromUserId,
        createdAt: schema.watchPartyInvites.createdAt,
      })
      .from(schema.watchPartyInvites)
      .where(
        and(
          eq(schema.watchPartyInvites.toUserId, userId),
          eq(schema.watchPartyInvites.status, 'pending')
        )
      )
      .orderBy(desc(schema.watchPartyInvites.createdAt));

    // Get additional details for each invite
    const enrichedInvites = await Promise.all(
      invites.map(async (invite) => {
        const [party, fromUser] = await Promise.all([
          db.query.watchPartySessions.findFirst({
            where: eq(schema.watchPartySessions.id, invite.partyId),
          }),
          db.query.users.findFirst({
            where: eq(schema.users.id, invite.fromUserId),
            columns: { username: true },
          }),
        ]);

        // Skip if party ended or doesn't exist
        if (!party || party.status === 'ended') {
          // Expire the invite
          await db
            .update(schema.watchPartyInvites)
            .set({ status: 'expired', respondedAt: new Date() })
            .where(eq(schema.watchPartyInvites.id, invite.id));
          return null;
        }

        const media = await db.query.publicMedia.findFirst({
          where: eq(schema.publicMedia.id, party.mediaId),
          columns: { id: true, filename: true, thumbnailPath: true },
        });

        const participantCount = await getParticipantCount(party.id);

        return {
          id: invite.id,
          partyId: invite.partyId,
          fromUserId: invite.fromUserId,
          fromUsername: fromUser?.username || 'Unknown',
          mediaId: media?.id,
          mediaFilename: media?.filename,
          mediaThumbnailPath: media?.thumbnailPath,
          participantCount,
          createdAt: invite.createdAt,
        };
      })
    );

    // Filter out null (expired) invites
    return { data: enrichedInvites.filter(Boolean) };
  });

  // Accept invite
  fastify.post('/invites/:inviteId/accept', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { inviteId } = request.params as { inviteId: string };
    const id = parseInt(inviteId);

    const invite = await db.query.watchPartyInvites.findFirst({
      where: eq(schema.watchPartyInvites.id, id),
    });

    if (!invite) {
      return reply.status(404).send({ error: 'Invite not found' });
    }

    if (invite.toUserId !== userId) {
      return reply.status(403).send({ error: 'This invite is not for you' });
    }

    if (invite.status !== 'pending') {
      return reply.status(400).send({ error: `Invite already ${invite.status}` });
    }

    // Get party
    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, invite.partyId),
    });

    if (!party || party.status === 'ended') {
      await db
        .update(schema.watchPartyInvites)
        .set({ status: 'expired', respondedAt: new Date() })
        .where(eq(schema.watchPartyInvites.id, id));
      return reply.status(400).send({ error: 'Party has ended' });
    }

    // Verify still friends and not blocked
    if (!(await areFriends(userId, invite.fromUserId))) {
      await db
        .update(schema.watchPartyInvites)
        .set({ status: 'expired', respondedAt: new Date() })
        .where(eq(schema.watchPartyInvites.id, id));
      return reply.status(403).send({ error: 'No longer friends with host' });
    }

    if (await isBlocked(userId, invite.fromUserId)) {
      await db
        .update(schema.watchPartyInvites)
        .set({ status: 'expired', respondedAt: new Date() })
        .where(eq(schema.watchPartyInvites.id, id));
      return reply.status(403).send({ error: 'Blocked by host' });
    }

    // Check if was kicked
    if (await isUserKicked(party.id, userId)) {
      await db
        .update(schema.watchPartyInvites)
        .set({ status: 'expired', respondedAt: new Date() })
        .where(eq(schema.watchPartyInvites.id, id));
      return reply.status(403).send({ error: 'You have been removed from this party' });
    }

    // Check party capacity
    const currentCount = await getParticipantCount(party.id);
    if (currentCount >= party.maxParticipants!) {
      await db
        .update(schema.watchPartyInvites)
        .set({ status: 'expired', respondedAt: new Date() })
        .where(eq(schema.watchPartyInvites.id, id));
      return reply.status(400).send({ error: 'Party is now full' });
    }

    // Update invite status
    await db
      .update(schema.watchPartyInvites)
      .set({ status: 'accepted', respondedAt: new Date() })
      .where(eq(schema.watchPartyInvites.id, id));

    // Add user to party (reuse join logic)
    const existingParticipant = await db.query.watchPartyParticipants.findFirst({
      where: and(
        eq(schema.watchPartyParticipants.partyId, party.id),
        eq(schema.watchPartyParticipants.userId, userId)
      ),
    });

    if (existingParticipant) {
      await db
        .update(schema.watchPartyParticipants)
        .set({ isConnected: true, leftAt: null })
        .where(eq(schema.watchPartyParticipants.id, existingParticipant.id));
    } else {
      await db.insert(schema.watchPartyParticipants).values({
        partyId: party.id,
        userId,
        isConnected: true,
        joinedAt: new Date(),
      });
    }

    // Get username for broadcast
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { username: true },
    });

    // Broadcast to party
    const newCount = await getParticipantCount(party.id);
    broadcastToParty(party.id, {
      type: 'participant_joined',
      data: {
        userId,
        username: user?.username || 'Unknown',
        count: newCount,
      } as ParticipantEventData,
    });

    return { success: true, partyId: party.id };
  });

  // Decline invite
  fastify.post('/invites/:inviteId/decline', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { inviteId } = request.params as { inviteId: string };
    const id = parseInt(inviteId);

    const invite = await db.query.watchPartyInvites.findFirst({
      where: eq(schema.watchPartyInvites.id, id),
    });

    if (!invite) {
      return reply.status(404).send({ error: 'Invite not found' });
    }

    if (invite.toUserId !== userId) {
      return reply.status(403).send({ error: 'This invite is not for you' });
    }

    if (invite.status !== 'pending') {
      return reply.status(400).send({ error: `Invite already ${invite.status}` });
    }

    await db
      .update(schema.watchPartyInvites)
      .set({ status: 'declined', respondedAt: new Date() })
      .where(eq(schema.watchPartyInvites.id, id));

    return { success: true };
  });

  // ==========================================
  // WebRTC Signaling
  // ==========================================

  fastify.get('/:id/signal', { websocket: true }, async (connection, request) => {
    const { id } = request.params as { id: string };
    const partyId = parseInt(id);

    console.log('[WebRTC Signaling] ===== NEW CONNECTION ATTEMPT =====');
    console.log('[WebRTC Signaling] Party ID:', partyId);
    console.log('[WebRTC Signaling] Connection type:', typeof connection);
    console.log('[WebRTC Signaling] Connection keys:', Object.keys(connection));

    // Access socket - in @fastify/websocket v10, connection has a socket property
    const socket = connection.socket || connection;
    console.log('[WebRTC Signaling] Socket readyState on entry:', socket.readyState);

    // Get ticket from query parameter (secure alternative to token in URL)
    const ticket = (request.query as { ticket?: string }).ticket;

    if (!ticket) {
      console.log('[WebRTC Signaling] No ticket provided, closing with code 4001');
      socket.close(4001, 'Connection ticket required');
      return;
    }

    // Validate ticket (one-time use, short-lived)
    const ticketData = connectionTickets.get(ticket);
    if (!ticketData) {
      console.log('[WebRTC Signaling] Invalid ticket');
      socket.close(4001, 'Invalid connection ticket');
      return;
    }

    if (ticketData.partyId !== partyId) {
      console.log('[WebRTC Signaling] Ticket party mismatch');
      socket.close(4001, 'Ticket not valid for this party');
      return;
    }

    if (Date.now() > ticketData.expiresAt) {
      connectionTickets.delete(ticket);
      console.log('[WebRTC Signaling] Ticket expired');
      socket.close(4001, 'Connection ticket expired');
      return;
    }

    // Consume ticket (one-time use for security)
    connectionTickets.delete(ticket);
    const userId = ticketData.userId;
    const username = ticketData.username;

    console.log('[WebRTC Signaling] Connection request:', { partyId, userId, username });

    // Verify party exists
    const party = await db.query.watchPartySessions.findFirst({
      where: eq(schema.watchPartySessions.id, partyId),
    });

    if (!party) {
      console.log('[WebRTC Signaling] Party not found:', partyId);
      socket.close(4004, 'Party not found');
      return;
    }

    // Verify user is participant or host (double-check, ticket already verified membership)
    const isInParty = await isUserInParty(partyId, userId);
    const isHost = party.hostId === userId;

    if (!isInParty && !isHost) {
      console.log('[WebRTC Signaling] Access denied for user', userId);
      socket.close(4003, 'Not in party');
      return;
    }

    // Initialize party signaling state if needed
    if (!partySignalingStates.has(partyId)) {
      partySignalingStates.set(partyId, {
        partyId,
        connections: new Map(),
        hostId: party.hostId,
        participantUsernames: new Map(),
      });
    }

    const partyState = partySignalingStates.get(partyId)!;

    // Add connection to party state
    partyState.connections.set(userId, socket as WebSocket);
    partyState.participantUsernames.set(userId, username);
    console.log(`[WebRTC Signaling] User ${userId} (${username}) added to party state. Total connections: ${partyState.connections.size}`);
    console.log(`[WebRTC Signaling] Socket readyState after adding: ${socket.readyState}`);

    // Broadcast participant_joined to all others in party
    const joinMessage: SignalMessage = {
      type: 'participant_joined',
      from: 0, // server
      data: {
        userId,
        username,
        isHost,
      },
      timestamp: new Date().toISOString(),
    };

    for (const [otherUserId, otherSocket] of partyState.connections) {
      if (otherUserId !== userId && otherSocket && otherSocket.readyState === WebSocket.OPEN) {
        try {
          otherSocket.send(JSON.stringify(joinMessage));
        } catch (err) {
          console.error(`[WebRTC Signaling] Failed to send join message to user ${otherUserId}:`, err);
        }
      }
    }

    // Handle incoming signaling messages
    socket.on('message', async (data) => {
      try {
        const message: SignalMessage = JSON.parse(data.toString());
        console.log('[WebRTC Signaling] Received message:', { type: message.type, from: message.from, to: message.to });

        // Validate message has required fields
        if (!message.type || message.from === undefined) {
          console.error('[WebRTC Signaling] Invalid message format');
          return;
        }

        // Verify sender matches authenticated user
        if (message.from !== userId) {
          console.error('[WebRTC Signaling] User ID mismatch');
          return;
        }

        // Handle different message types
        switch (message.type) {
          case 'offer':
            // Both host and participants can send offers (for initial connection and renegotiation)
            if (isHost) {
              // Host sends offers to specific participants
              if (message.to !== undefined) {
                const targetSocket = partyState.connections.get(message.to);
                if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
                  targetSocket.send(JSON.stringify(message));
                  console.log(`[WebRTC Signaling] Routed offer from host to participant ${message.to}`);
                }
              }
            } else {
              // Participant sends offer to host (for renegotiation when adding webcam)
              const hostSocket = partyState.connections.get(partyState.hostId);
              if (hostSocket && hostSocket.readyState === WebSocket.OPEN) {
                hostSocket.send(JSON.stringify(message));
                console.log(`[WebRTC Signaling] Routed renegotiation offer from participant ${userId} to host`);
              }
            }
            break;

          case 'answer':
            // Both host and participants can send answers (for initial connection and renegotiation)
            if (isHost) {
              // Host sends answer to specific participant (for participant webcam renegotiation)
              if (message.to !== undefined) {
                const targetSocket = partyState.connections.get(message.to);
                if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
                  targetSocket.send(JSON.stringify(message));
                  console.log(`[WebRTC Signaling] Routed answer from host to participant ${message.to}`);
                }
              }
            } else {
              // Participant sends answer to host (for initial connection)
              const hostSocket = partyState.connections.get(partyState.hostId);
              if (hostSocket && hostSocket.readyState === WebSocket.OPEN) {
                hostSocket.send(JSON.stringify(message));
                console.log(`[WebRTC Signaling] Routed answer from participant ${userId} to host`);
              }
            }
            break;

          case 'ice-candidate':
            // Route ICE candidate to target
            if (message.to !== undefined) {
              // Explicit target specified
              const targetSocket = partyState.connections.get(message.to);
              if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
                targetSocket.send(JSON.stringify(message));
                console.log(`[WebRTC Signaling] Routed ICE candidate from ${userId} to ${message.to}`);
              }
            } else if (!isHost) {
              // Participant sending ICE candidate without target - route to host
              const hostSocket = partyState.connections.get(partyState.hostId);
              if (hostSocket && hostSocket.readyState === WebSocket.OPEN) {
                hostSocket.send(JSON.stringify(message));
                console.log(`[WebRTC Signaling] Routed ICE candidate from participant ${userId} to host`);
              }
            }
            break;

          case 'webcam_request':
            // Participant requesting to share webcam - route to host
            if (!isHost) {
              const hostSocket = partyState.connections.get(partyState.hostId);
              if (hostSocket && hostSocket.readyState === WebSocket.OPEN) {
                hostSocket.send(JSON.stringify(message));
                console.log(`[WebRTC Signaling] Routed webcam request from participant ${userId} to host`);
              }
            }
            break;

          case 'webcam_approved':
          case 'webcam_denied':
            // Host responding to webcam request - route to specific participant
            if (isHost && message.to !== undefined) {
              const targetSocket = partyState.connections.get(message.to);
              if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
                targetSocket.send(JSON.stringify(message));
                console.log(`[WebRTC Signaling] Routed ${message.type} from host to participant ${message.to}`);
              }
            }
            break;

          case 'host_webcam_stopped':
            // Host stopped their webcam - broadcast to all participants
            if (isHost) {
              for (const [participantId, participantSocket] of partyState.connections) {
                // Don't send back to host
                if (participantId !== userId && participantSocket.readyState === WebSocket.OPEN) {
                  participantSocket.send(JSON.stringify(message));
                }
              }
              console.log(`[WebRTC Signaling] Broadcast host_webcam_stopped to all participants`);
            }
            break;

          case 'leave':
            // Handle explicit leave
            console.log(`[WebRTC Signaling] User ${userId} leaving party ${partyId}`);
            socket.close(1000, 'User left');
            break;

          default:
            console.warn('[WebRTC Signaling] Unknown message type:', message.type);
        }
      } catch (err) {
        console.error('[WebRTC Signaling] Error processing message:', err);
      }
    });

    // Handle socket errors
    socket.on('error', (err) => {
      console.error(`[WebRTC Signaling] Socket error for user ${userId}:`, err);
    });

    // Handle disconnect
    socket.on('close', (code: number, reason: Buffer) => {
      const reasonStr = reason.toString() || 'No reason provided';
      console.log(`[WebRTC Signaling] ===== SOCKET CLOSED =====`);
      console.log(`[WebRTC Signaling] User ${userId} (${username}) disconnected from party ${partyId}`);
      console.log(`[WebRTC Signaling] Close code: ${code}, reason: ${reasonStr}`);

      // Remove from party state
      partyState.connections.delete(userId);
      partyState.participantUsernames.delete(userId);

      // Notify others
      const leaveMessage: SignalMessage = {
        type: 'participant_left',
        from: 0, // server
        data: {
          userId,
          username,
        },
        timestamp: new Date().toISOString(),
      };

      for (const [otherUserId, otherSocket] of partyState.connections) {
        if (otherSocket && otherSocket.readyState === WebSocket.OPEN) {
          try {
            otherSocket.send(JSON.stringify(leaveMessage));
          } catch (err) {
            console.error(`[WebRTC Signaling] Failed to send leave message to user ${otherUserId}:`, err);
          }
        }
      }

      // Clean up party state if no connections left
      if (partyState.connections.size === 0) {
        partySignalingStates.delete(partyId);
        console.log(`[WebRTC Signaling] No connections left, removed party ${partyId} state`);
      }
    });

    console.log(`[WebRTC Signaling] Setup complete for user ${userId} (${username}). Connection is active.`);
    console.log(`[WebRTC Signaling] Final socket readyState: ${socket.readyState}`);
  });

  // ==========================================
  // Cleanup old ended watch parties
  // ==========================================

  // User endpoint: Clear own old ended watch parties
  fastify.delete('/cleanup', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { daysOld = 0 } = request.query as { daysOld?: number };

    // Validate daysOld (minimum 0 = delete all ended)
    const days = Math.max(0, Number(daysOld) || 0);

    // Build where conditions
    const conditions = [
      eq(schema.watchPartySessions.hostId, userId),
      eq(schema.watchPartySessions.status, 'ended'),
    ];

    // If daysOld > 0, add date filter
    if (days > 0) {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - days);
      conditions.push(lt(schema.watchPartySessions.endedAt, cutoffDate));
    }

    // Delete ended parties where user is the host
    const deleted = await db
      .delete(schema.watchPartySessions)
      .where(and(...conditions))
      .returning({ id: schema.watchPartySessions.id });

    const message = days === 0
      ? `Deleted ${deleted.length} ended watch ${deleted.length === 1 ? 'party' : 'parties'}`
      : `Deleted ${deleted.length} watch ${deleted.length === 1 ? 'party' : 'parties'} older than ${days} days`;

    console.log(`[WatchParty Cleanup] User ${userId} deleted ${deleted.length} ended parties`);

    return {
      success: true,
      deleted: deleted.length,
      message,
    };
  });

  // Admin endpoint: Clear ALL old ended watch parties system-wide
  fastify.delete('/admin/cleanup', { preHandler: adminMiddleware }, async (request) => {
    const { daysOld = 7 } = request.query as { daysOld?: number };

    // Validate daysOld (minimum 1 day)
    const days = Math.max(1, Number(daysOld) || 7);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    // Count before deletion for reporting
    const beforeCount = await db
      .select({ count: count() })
      .from(schema.watchPartySessions)
      .where(
        and(
          eq(schema.watchPartySessions.status, 'ended'),
          lt(schema.watchPartySessions.endedAt, cutoffDate)
        )
      );

    // Delete all old ended parties
    const deleted = await db
      .delete(schema.watchPartySessions)
      .where(
        and(
          eq(schema.watchPartySessions.status, 'ended'),
          lt(schema.watchPartySessions.endedAt, cutoffDate)
        )
      )
      .returning({ id: schema.watchPartySessions.id });

    console.log(`[WatchParty Cleanup] Admin deleted ${deleted.length} old parties system-wide (older than ${days} days)`);

    return {
      success: true,
      deleted: deleted.length,
      cutoffDate: cutoffDate.toISOString(),
      message: `Deleted ${deleted.length} watch ${deleted.length === 1 ? 'party' : 'parties'} older than ${days} days`,
    };
  });

  // Admin endpoint: Get stats about old ended parties (preview before cleanup)
  fastify.get('/admin/cleanup/stats', { preHandler: adminMiddleware }, async (request) => {
    const { daysOld = 7 } = request.query as { daysOld?: number };

    const days = Math.max(1, Number(daysOld) || 7);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    // Count parties that would be deleted
    const [{ total }] = await db
      .select({ total: count() })
      .from(schema.watchPartySessions)
      .where(
        and(
          eq(schema.watchPartySessions.status, 'ended'),
          lt(schema.watchPartySessions.endedAt, cutoffDate)
        )
      );

    // Count related records that would be cascade deleted
    const partiesToDelete = await db
      .select({ id: schema.watchPartySessions.id })
      .from(schema.watchPartySessions)
      .where(
        and(
          eq(schema.watchPartySessions.status, 'ended'),
          lt(schema.watchPartySessions.endedAt, cutoffDate)
        )
      );

    const partyIds = partiesToDelete.map(p => p.id);

    let participantCount = 0;
    let chatMessageCount = 0;
    let inviteCount = 0;

    if (partyIds.length > 0) {
      const [participants, messages, invites] = await Promise.all([
        db
          .select({ total: count() })
          .from(schema.watchPartyParticipants)
          .where(inArray(schema.watchPartyParticipants.partyId, partyIds)),
        db
          .select({ total: count() })
          .from(schema.watchPartyChatMessages)
          .where(inArray(schema.watchPartyChatMessages.partyId, partyIds)),
        db
          .select({ total: count() })
          .from(schema.watchPartyInvites)
          .where(inArray(schema.watchPartyInvites.partyId, partyIds)),
      ]);

      participantCount = participants[0]?.total || 0;
      chatMessageCount = messages[0]?.total || 0;
      inviteCount = invites[0]?.total || 0;
    }

    // Get total count of all ended parties (for context)
    const [{ allEnded }] = await db
      .select({ allEnded: count() })
      .from(schema.watchPartySessions)
      .where(eq(schema.watchPartySessions.status, 'ended'));

    return {
      cutoffDate: cutoffDate.toISOString(),
      daysOld: days,
      partiesToDelete: total,
      totalEndedParties: allEnded,
      relatedRecords: {
        participants: participantCount,
        chatMessages: chatMessageCount,
        invites: inviteCount,
      },
      message: `${total} parties older than ${days} days would be deleted, along with ${participantCount} participant records, ${chatMessageCount} chat messages, and ${inviteCount} invites`,
    };
  });
}
