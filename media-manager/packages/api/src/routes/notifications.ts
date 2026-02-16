import { FastifyInstance } from 'fastify';
import { approvedUserMiddleware } from '../middleware/auth.js';
import {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  getPreferences,
  updatePreferences,
  subscribeToNotifications,
} from '../services/notification.js';
import type { NotificationType } from '../db/schema.js';

export async function notificationsRoutes(fastify: FastifyInstance) {
  // ==========================================
  // GET /api/notifications
  // List notifications with pagination and filtering
  // ==========================================
  fastify.get('/', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const query = request.query as {
      limit?: string;
      offset?: string;
      unreadOnly?: string;
      type?: NotificationType;
    };

    const limit = Math.min(parseInt(query.limit || '20'), 100);
    const offset = parseInt(query.offset || '0');
    const unreadOnly = query.unreadOnly === 'true';
    const type = query.type;

    const result = await getNotifications(userId, {
      limit,
      offset,
      unreadOnly,
      type,
    });

    return {
      data: result.notifications,
      total: result.total,
      unreadCount: result.unreadCount,
      limit,
      offset,
    };
  });

  // ==========================================
  // GET /api/notifications/count
  // Get unread notification count (for badge)
  // ==========================================
  fastify.get('/count', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const unreadCount = await getUnreadCount(userId);
    return { unreadCount };
  });

  // ==========================================
  // POST /api/notifications/:id/read
  // Mark a single notification as read
  // ==========================================
  fastify.post('/:id/read', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const notificationId = parseInt(id);

    if (isNaN(notificationId)) {
      return reply.status(400).send({ error: 'Invalid notification ID' });
    }

    const success = await markAsRead(userId, notificationId);

    if (!success) {
      return reply.status(404).send({ error: 'Notification not found' });
    }

    const unreadCount = await getUnreadCount(userId);
    return { success: true, unreadCount };
  });

  // ==========================================
  // POST /api/notifications/read-all
  // Mark all notifications as read
  // ==========================================
  fastify.post('/read-all', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const markedCount = await markAllAsRead(userId);
    return { success: true, markedCount, unreadCount: 0 };
  });

  // ==========================================
  // DELETE /api/notifications/:id
  // Delete/archive a notification
  // ==========================================
  fastify.delete('/:id', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const notificationId = parseInt(id);

    if (isNaN(notificationId)) {
      return reply.status(400).send({ error: 'Invalid notification ID' });
    }

    const success = await deleteNotification(userId, notificationId);

    if (!success) {
      return reply.status(404).send({ error: 'Notification not found' });
    }

    const unreadCount = await getUnreadCount(userId);
    return { success: true, unreadCount };
  });

  // ==========================================
  // GET /api/notifications/preferences
  // Get user's notification preferences
  // ==========================================
  fastify.get('/preferences', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const prefs = await getPreferences(userId);

    // Return defaults if no preferences exist yet
    if (!prefs) {
      return {
        // Email preferences
        emailFriendRequest: true,
        emailFriendRequestAccepted: true,
        emailPoke: true,
        emailVideoRecommendation: true,
        emailWatchPartyInvite: true,
        emailAchievement: false,
        emailDigestComplete: true,
        emailDigestFailed: true,
        emailUploadApproved: true,
        emailUploadRejected: true,
        // In-app preferences
        inAppFriendRequest: true,
        inAppFriendRequestAccepted: true,
        inAppPoke: true,
        inAppVideoRecommendation: true,
        inAppWatchPartyInvite: true,
        inAppAchievement: true,
        inAppDigestComplete: true,
        inAppDigestFailed: true,
        inAppUploadApproved: true,
        inAppUploadRejected: true,
        inAppCommentReply: true,
        inAppSystem: true,
        // Quiet hours
        quietHoursEnabled: false,
        quietHoursStart: null,
        quietHoursEnd: null,
      };
    }

    return prefs;
  });

  // ==========================================
  // PUT /api/notifications/preferences
  // Update user's notification preferences
  // ==========================================
  fastify.put('/preferences', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const body = request.body as Record<string, unknown>;

    // Validate quiet hours format if provided
    if (body.quietHoursStart && typeof body.quietHoursStart === 'string') {
      if (!/^\d{2}:\d{2}$/.test(body.quietHoursStart)) {
        return reply.status(400).send({ error: 'quietHoursStart must be in HH:MM format' });
      }
    }
    if (body.quietHoursEnd && typeof body.quietHoursEnd === 'string') {
      if (!/^\d{2}:\d{2}$/.test(body.quietHoursEnd)) {
        return reply.status(400).send({ error: 'quietHoursEnd must be in HH:MM format' });
      }
    }

    // Filter to only allowed fields
    const allowedFields = [
      'emailFriendRequest',
      'emailFriendRequestAccepted',
      'emailPoke',
      'emailVideoRecommendation',
      'emailWatchPartyInvite',
      'emailAchievement',
      'emailDigestComplete',
      'emailDigestFailed',
      'emailUploadApproved',
      'emailUploadRejected',
      'inAppFriendRequest',
      'inAppFriendRequestAccepted',
      'inAppPoke',
      'inAppVideoRecommendation',
      'inAppWatchPartyInvite',
      'inAppAchievement',
      'inAppDigestComplete',
      'inAppDigestFailed',
      'inAppUploadApproved',
      'inAppUploadRejected',
      'inAppCommentReply',
      'inAppSystem',
      'quietHoursEnabled',
      'quietHoursStart',
      'quietHoursEnd',
    ];

    const updates: Record<string, unknown> = {};
    for (const field of allowedFields) {
      if (field in body) {
        updates[field] = body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return reply.status(400).send({ error: 'No valid fields to update' });
    }

    const prefs = await updatePreferences(userId, updates);
    return { success: true, preferences: prefs };
  });

  // ==========================================
  // GET /api/notifications/stream
  // SSE stream for real-time notification updates
  // ==========================================
  fastify.get('/stream', { preHandler: approvedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;

    // Get origin for CORS
    const origin = request.headers.origin;

    // Set SSE headers with explicit CORS headers (needed for SSE since we bypass Fastify's response handling)
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no', // Disable nginx buffering
      // CORS headers for SSE - must be set manually since we use raw response
      ...(origin && {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
      }),
    });

    // Send initial connection event with current unread count
    const unreadCount = await getUnreadCount(userId);
    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ unreadCount })}\n\n`);

    // Subscribe to notifications
    const unsubscribe = subscribeToNotifications(userId, (data) => {
      reply.raw.write(`event: notification\ndata: ${data}\n\n`);
    });

    // Keep connection alive with heartbeat
    const heartbeatInterval = setInterval(() => {
      try {
        reply.raw.write(`:heartbeat\n\n`);
      } catch {
        // Connection closed
        clearInterval(heartbeatInterval);
      }
    }, 30000);

    // Cleanup on close
    request.raw.on('close', () => {
      clearInterval(heartbeatInterval);
      unsubscribe();
    });

    // Don't end the response - keep it open for SSE
    return reply;
  });
}
