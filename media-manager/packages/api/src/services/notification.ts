import { db, schema } from '../db/index.js';
import { eq, desc, and, count, sql } from 'drizzle-orm';
import type {
  NotificationType,
  NotificationMetadata,
  Notification,
  NotificationPreferences,
  AchievementRarity,
} from '../db/schema.js';
import {
  sendFriendRequestEmail,
  sendFriendRequestAcceptedEmail,
  sendPokeEmail,
  sendVideoRecommendationEmail,
  sendDigestCompletionEmail,
  sendDigestFailureEmail,
  isSmtpConfigured,
} from './email.js';

// In-memory SSE subscribers for notifications
const notificationSubscribers = new Map<number, Set<(data: string) => void>>();

// Notification event interface for SSE
export interface NotificationEvent {
  type: 'notification';
  notification: Notification;
  unreadCount: number;
}

// Parameters for creating a notification
export interface CreateNotificationParams {
  userId: number;
  type: NotificationType;
  title: string;
  message?: string;
  referenceType?: string;
  referenceId?: number;
  actorId?: number;
  metadata?: NotificationMetadata;
  actionUrl?: string;
  groupKey?: string;
}

// Helper: Map notification type to email preference field
function getEmailPreferenceField(type: NotificationType): keyof NotificationPreferences | null {
  const map: Partial<Record<NotificationType, keyof NotificationPreferences>> = {
    friend_request: 'emailFriendRequest',
    friend_request_accepted: 'emailFriendRequestAccepted',
    poke: 'emailPoke',
    video_recommendation: 'emailVideoRecommendation',
    watch_party_invite: 'emailWatchPartyInvite',
    achievement_unlocked: 'emailAchievement',
    digest_completed: 'emailDigestComplete',
    digest_failed: 'emailDigestFailed',
    upload_approved: 'emailUploadApproved',
    upload_rejected: 'emailUploadRejected',
  };
  return map[type] || null;
}

// Helper: Map notification type to in-app preference field
function getInAppPreferenceField(type: NotificationType): keyof NotificationPreferences | null {
  const map: Partial<Record<NotificationType, keyof NotificationPreferences>> = {
    friend_request: 'inAppFriendRequest',
    friend_request_accepted: 'inAppFriendRequestAccepted',
    poke: 'inAppPoke',
    video_recommendation: 'inAppVideoRecommendation',
    watch_party_invite: 'inAppWatchPartyInvite',
    achievement_unlocked: 'inAppAchievement',
    digest_completed: 'inAppDigestComplete',
    digest_failed: 'inAppDigestFailed',
    upload_approved: 'inAppUploadApproved',
    upload_rejected: 'inAppUploadRejected',
    comment_reply: 'inAppCommentReply',
    system: 'inAppSystem',
  };
  return map[type] || null;
}

// Check if current time is within quiet hours
function isInQuietHours(prefs: NotificationPreferences): boolean {
  if (!prefs.quietHoursEnabled || !prefs.quietHoursStart || !prefs.quietHoursEnd) {
    return false;
  }

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const [startHour, startMin] = prefs.quietHoursStart.split(':').map(Number);
  const [endHour, endMin] = prefs.quietHoursEnd.split(':').map(Number);

  const startMinutes = startHour * 60 + startMin;
  const endMinutes = endHour * 60 + endMin;

  // Handle overnight quiet hours (e.g., 22:00 to 08:00)
  if (startMinutes > endMinutes) {
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }

  return currentMinutes >= startMinutes && currentMinutes < endMinutes;
}

// Check if user should receive notification for a given type and channel
export function shouldNotify(
  prefs: NotificationPreferences | null,
  type: NotificationType,
  channel: 'email' | 'inapp'
): boolean {
  // Default to allowing if no preferences exist
  if (!prefs) return true;

  const fieldName = channel === 'email'
    ? getEmailPreferenceField(type)
    : getInAppPreferenceField(type);

  if (!fieldName) return true;

  return prefs[fieldName] !== false;
}

// Get notification preferences for a user (creates default if not exists)
export async function getPreferences(userId: number): Promise<NotificationPreferences | null> {
  const prefs = await db.query.notificationPreferences.findFirst({
    where: eq(schema.notificationPreferences.userId, userId),
  });
  return prefs || null;
}

// Update notification preferences
export async function updatePreferences(
  userId: number,
  updates: Partial<Omit<NotificationPreferences, 'id' | 'userId'>>
): Promise<NotificationPreferences> {
  const existing = await getPreferences(userId);

  if (existing) {
    const [updated] = await db
      .update(schema.notificationPreferences)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(schema.notificationPreferences.userId, userId))
      .returning();
    return updated;
  } else {
    const [created] = await db
      .insert(schema.notificationPreferences)
      .values({ userId, ...updates })
      .returning();
    return created;
  }
}

// Get unread notification count for a user
export async function getUnreadCount(userId: number): Promise<number> {
  const result = await db
    .select({ count: count() })
    .from(schema.notifications)
    .where(
      and(
        eq(schema.notifications.userId, userId),
        eq(schema.notifications.isRead, false)
      )
    );
  return result[0]?.count || 0;
}

// Get notifications for a user with pagination
export async function getNotifications(
  userId: number,
  options: {
    limit?: number;
    offset?: number;
    unreadOnly?: boolean;
    type?: NotificationType;
  } = {}
): Promise<{ notifications: Notification[]; total: number; unreadCount: number }> {
  const { limit = 20, offset = 0, unreadOnly = false, type } = options;

  const conditions = [eq(schema.notifications.userId, userId)];

  if (unreadOnly) {
    conditions.push(eq(schema.notifications.isRead, false));
  }

  if (type) {
    conditions.push(eq(schema.notifications.type, type));
  }

  const whereClause = and(...conditions);

  const [notificationResults, [{ total }], unreadCount] = await Promise.all([
    db
      .select()
      .from(schema.notifications)
      .where(whereClause)
      .orderBy(desc(schema.notifications.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(schema.notifications)
      .where(whereClause),
    getUnreadCount(userId),
  ]);

  return {
    notifications: notificationResults,
    total: total || 0,
    unreadCount,
  };
}

// Mark a notification as read
export async function markAsRead(userId: number, notificationId: number): Promise<boolean> {
  const result = await db
    .update(schema.notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(schema.notifications.id, notificationId),
        eq(schema.notifications.userId, userId)
      )
    )
    .returning({ id: schema.notifications.id });

  return result.length > 0;
}

// Mark all notifications as read for a user
export async function markAllAsRead(userId: number): Promise<number> {
  const result = await db
    .update(schema.notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(schema.notifications.userId, userId),
        eq(schema.notifications.isRead, false)
      )
    )
    .returning({ id: schema.notifications.id });

  return result.length;
}

// Delete/archive a notification
export async function deleteNotification(userId: number, notificationId: number): Promise<boolean> {
  const result = await db
    .delete(schema.notifications)
    .where(
      and(
        eq(schema.notifications.id, notificationId),
        eq(schema.notifications.userId, userId)
      )
    )
    .returning({ id: schema.notifications.id });

  return result.length > 0;
}

// Broadcast notification to user via SSE
export function broadcastNotification(userId: number, notification: Notification, unreadCount: number) {
  const subscribers = notificationSubscribers.get(userId);
  if (subscribers) {
    const event: NotificationEvent = {
      type: 'notification',
      notification,
      unreadCount,
    };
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

// Subscribe to notifications for a user
export function subscribeToNotifications(userId: number, callback: (data: string) => void): () => void {
  if (!notificationSubscribers.has(userId)) {
    notificationSubscribers.set(userId, new Set());
  }
  notificationSubscribers.get(userId)!.add(callback);

  // Return unsubscribe function
  return () => {
    const subscribers = notificationSubscribers.get(userId);
    if (subscribers) {
      subscribers.delete(callback);
      if (subscribers.size === 0) {
        notificationSubscribers.delete(userId);
      }
    }
  };
}

// Send email based on notification type
async function sendNotificationEmail(
  notification: Notification,
  user: { email: string; username: string }
): Promise<boolean> {
  if (!isSmtpConfigured()) return false;

  const { type, metadata } = notification;
  const m = metadata || {};

  try {
    switch (type) {
      case 'friend_request':
        if (m.actorUsername) {
          return await sendFriendRequestEmail(user.email, user.username, m.actorUsername);
        }
        break;

      case 'friend_request_accepted':
        if (m.actorUsername) {
          return await sendFriendRequestAcceptedEmail(user.email, user.username, m.actorUsername);
        }
        break;

      case 'poke':
        if (m.actorUsername) {
          return await sendPokeEmail(user.email, user.username, m.actorUsername);
        }
        break;

      case 'video_recommendation':
        if (m.actorUsername && m.mediaId && m.mediaTitle) {
          return await sendVideoRecommendationEmail(
            user.email,
            user.username,
            m.actorUsername,
            m.mediaTitle,
            m.mediaId,
            m.message
          );
        }
        break;

      case 'digest_completed':
        if (m.mediaTitle && m.digestId) {
          const tagCount = (m as Record<string, unknown>).tagCount as number || 0;
          const clipCount = (m as Record<string, unknown>).clipCount as number || 0;
          const runtimeMs = (m as Record<string, unknown>).runtimeMs as number | undefined;
          return await sendDigestCompletionEmail(
            user.email,
            m.mediaTitle,
            m.digestId,
            tagCount,
            clipCount,
            runtimeMs
          );
        }
        break;

      case 'digest_failed':
        if (m.mediaTitle && m.digestId) {
          const errorMessage = (m as Record<string, unknown>).errorMessage as string || 'Unknown error';
          const runtimeMs = (m as Record<string, unknown>).runtimeMs as number | undefined;
          return await sendDigestFailureEmail(
            user.email,
            m.mediaTitle,
            m.digestId,
            errorMessage,
            runtimeMs
          );
        }
        break;

      // Other notification types don't have dedicated email templates yet
      default:
        return false;
    }
  } catch (error) {
    console.error(`Failed to send ${type} email notification:`, error);
    return false;
  }

  return false;
}

// Create a notification with full integration
export async function createNotification(params: CreateNotificationParams): Promise<Notification | null> {
  const {
    userId,
    type,
    title,
    message,
    referenceType,
    referenceId,
    actorId,
    metadata,
    actionUrl,
    groupKey,
  } = params;

  // Get user preferences
  const prefs = await getPreferences(userId);

  // Check in-app preference
  if (!shouldNotify(prefs, type, 'inapp')) {
    console.log(`Skipping in-app notification for user ${userId}, type ${type} (disabled)`);
    return null;
  }

  // Insert notification
  const [notification] = await db
    .insert(schema.notifications)
    .values({
      userId,
      type,
      title,
      message,
      referenceType,
      referenceId,
      actorId,
      metadata,
      actionUrl,
      groupKey,
    })
    .returning();

  // Get updated unread count
  const unreadCount = await getUnreadCount(userId);

  // Broadcast via SSE
  broadcastNotification(userId, notification, unreadCount);

  // Send email if enabled and not in quiet hours
  if (shouldNotify(prefs, type, 'email') && !(prefs && isInQuietHours(prefs))) {
    // Get user email
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { email: true, username: true },
    });

    if (user) {
      await sendNotificationEmail(notification, user);
    }
  }

  return notification;
}

// Helper functions for common notification types

export async function notifyFriendRequest(toUserId: number, fromUserId: number, fromUsername: string): Promise<Notification | null> {
  return createNotification({
    userId: toUserId,
    type: 'friend_request',
    title: `${fromUsername} sent you a friend request`,
    message: 'Accept to see when they\'re online and what they\'re watching.',
    referenceType: 'user',
    referenceId: fromUserId,
    actorId: fromUserId,
    metadata: { actorUsername: fromUsername },
    actionUrl: '/friends',
    groupKey: `friend_request_${fromUserId}`,
  });
}

export async function notifyFriendRequestAccepted(toUserId: number, friendId: number, friendUsername: string): Promise<Notification | null> {
  return createNotification({
    userId: toUserId,
    type: 'friend_request_accepted',
    title: `${friendUsername} accepted your friend request`,
    message: 'You can now see each other\'s activity.',
    referenceType: 'user',
    referenceId: friendId,
    actorId: friendId,
    metadata: { actorUsername: friendUsername },
    actionUrl: '/friends',
  });
}

export async function notifyPoke(toUserId: number, fromUserId: number, fromUsername: string): Promise<Notification | null> {
  return createNotification({
    userId: toUserId,
    type: 'poke',
    title: `${fromUsername} poked you`,
    message: 'Poke them back!',
    referenceType: 'user',
    referenceId: fromUserId,
    actorId: fromUserId,
    metadata: { actorUsername: fromUsername },
    actionUrl: '/friends',
    groupKey: `poke_${fromUserId}`,
  });
}

export async function notifyVideoRecommendation(
  toUserId: number,
  fromUserId: number,
  fromUsername: string,
  mediaId: number,
  mediaTitle: string,
  message?: string
): Promise<Notification | null> {
  return createNotification({
    userId: toUserId,
    type: 'video_recommendation',
    title: `${fromUsername} shared a video with you`,
    message: message || mediaTitle,
    referenceType: 'media',
    referenceId: mediaId,
    actorId: fromUserId,
    metadata: {
      actorUsername: fromUsername,
      mediaId,
      mediaTitle,
      message,
    },
    actionUrl: `/?mediaId=${mediaId}`,
  });
}

export async function notifyWatchPartyInvite(
  toUserId: number,
  fromUserId: number,
  fromUsername: string,
  partyId: number,
  mediaId?: number,
  mediaTitle?: string,
  mediaThumbnail?: string
): Promise<Notification | null> {
  return createNotification({
    userId: toUserId,
    type: 'watch_party_invite',
    title: `${fromUsername} invited you to a watch party`,
    message: mediaTitle || 'Join them to watch together!',
    referenceType: 'watch_party',
    referenceId: partyId,
    actorId: fromUserId,
    metadata: {
      actorUsername: fromUsername,
      partyId,
      mediaId,
      mediaTitle,
      mediaThumbnail,
    },
    actionUrl: `/watch-party/${partyId}`,
  });
}

export async function notifyAchievementUnlocked(
  userId: number,
  achievementName: string,
  achievementIcon: string,
  achievementRarity: AchievementRarity
): Promise<Notification | null> {
  return createNotification({
    userId,
    type: 'achievement_unlocked',
    title: `Achievement Unlocked: ${achievementName}`,
    message: `You earned a ${achievementRarity} achievement!`,
    referenceType: 'achievement',
    metadata: {
      achievementName,
      achievementIcon,
      achievementRarity,
    },
    actionUrl: '/dashboard',
  });
}

export async function notifyDigestCompleted(
  userId: number,
  digestId: number,
  videoFilename: string,
  tagCount: number,
  clipCount: number,
  runtimeMs?: number
): Promise<Notification | null> {
  return createNotification({
    userId,
    type: 'digest_completed',
    title: 'Digest Complete',
    message: `Analysis finished for "${videoFilename}" - ${tagCount} tags, ${clipCount} clips`,
    referenceType: 'digest',
    referenceId: digestId,
    metadata: {
      digestId,
      mediaTitle: videoFilename,
      tagCount,
      clipCount,
      runtimeMs,
    } as NotificationMetadata,
    actionUrl: `/admin/fractal?digestId=${digestId}`,
  });
}

export async function notifyDigestFailed(
  userId: number,
  digestId: number,
  videoFilename: string,
  errorMessage: string,
  runtimeMs?: number
): Promise<Notification | null> {
  return createNotification({
    userId,
    type: 'digest_failed',
    title: 'Digest Failed',
    message: `Analysis failed for "${videoFilename}"`,
    referenceType: 'digest',
    referenceId: digestId,
    metadata: {
      digestId,
      mediaTitle: videoFilename,
      errorMessage,
      runtimeMs,
    } as NotificationMetadata,
    actionUrl: `/admin/fractal?digestId=${digestId}`,
  });
}

export async function notifyUploadApproved(
  userId: number,
  uploadId: number,
  filename: string,
  mediaId?: number
): Promise<Notification | null> {
  return createNotification({
    userId,
    type: 'upload_approved',
    title: 'Upload Approved',
    message: `Your upload "${filename}" has been approved!`,
    referenceType: 'upload',
    referenceId: uploadId,
    metadata: {
      uploadId,
      mediaTitle: filename,
      mediaId,
    },
    actionUrl: mediaId ? `/?mediaId=${mediaId}` : '/my-uploads',
  });
}

export async function notifyUploadRejected(
  userId: number,
  uploadId: number,
  filename: string,
  reason?: string
): Promise<Notification | null> {
  return createNotification({
    userId,
    type: 'upload_rejected',
    title: 'Upload Rejected',
    message: reason || `Your upload "${filename}" was not approved.`,
    referenceType: 'upload',
    referenceId: uploadId,
    metadata: {
      uploadId,
      mediaTitle: filename,
      message: reason,
    },
    actionUrl: '/my-uploads',
  });
}

export async function notifySystem(
  userId: number,
  title: string,
  message: string,
  actionUrl?: string
): Promise<Notification | null> {
  return createNotification({
    userId,
    type: 'system',
    title,
    message,
    actionUrl,
  });
}
