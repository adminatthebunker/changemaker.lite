import { db, schema } from '../db/index.js';
import { eq, and, inArray } from 'drizzle-orm';

// Default privacy settings for new users or users without settings
const DEFAULT_PRIVACY_SETTINGS = {
  showOnlineStatus: true,
  showCurrentlyWatching: true,
  showInFriendActivity: true,
  anonymizePublicComments: false,
  hidePublicReactions: false,
  hidePublicFinishes: false,
  allowFriendRequests: true,
  closeFriendsOnlyWatching: false,
};

export interface PrivacySettingsData {
  showOnlineStatus: boolean;
  showCurrentlyWatching: boolean;
  showInFriendActivity: boolean;
  anonymizePublicComments: boolean;
  hidePublicReactions: boolean;
  hidePublicFinishes: boolean;
  allowFriendRequests: boolean;
  closeFriendsOnlyWatching: boolean;
}

/**
 * Get a user's privacy settings. Returns defaults if no settings exist.
 */
export async function getPrivacySettings(userId: number): Promise<PrivacySettingsData> {
  const settings = await db.query.privacySettings.findFirst({
    where: eq(schema.privacySettings.userId, userId),
  });

  if (!settings) {
    return { ...DEFAULT_PRIVACY_SETTINGS };
  }

  return {
    showOnlineStatus: settings.showOnlineStatus ?? true,
    showCurrentlyWatching: settings.showCurrentlyWatching ?? true,
    showInFriendActivity: settings.showInFriendActivity ?? true,
    anonymizePublicComments: settings.anonymizePublicComments ?? false,
    hidePublicReactions: settings.hidePublicReactions ?? false,
    hidePublicFinishes: settings.hidePublicFinishes ?? false,
    allowFriendRequests: settings.allowFriendRequests ?? true,
    closeFriendsOnlyWatching: settings.closeFriendsOnlyWatching ?? false,
  };
}

/**
 * Update a user's privacy settings. Creates the record if it doesn't exist.
 */
export async function updatePrivacySettings(
  userId: number,
  updates: Partial<PrivacySettingsData>
): Promise<PrivacySettingsData> {
  const existing = await db.query.privacySettings.findFirst({
    where: eq(schema.privacySettings.userId, userId),
  });

  if (existing) {
    await db
      .update(schema.privacySettings)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(schema.privacySettings.userId, userId));
  } else {
    await db.insert(schema.privacySettings).values({
      userId,
      ...DEFAULT_PRIVACY_SETTINGS,
      ...updates,
      createdAt: new Date(),
    });
  }

  return getPrivacySettings(userId);
}

/**
 * Check if a target user is in the viewer's close friends list.
 */
export async function isCloseFriend(userId: number, targetId: number): Promise<boolean> {
  const closeFriend = await db.query.closeFriends.findFirst({
    where: and(
      eq(schema.closeFriends.userId, userId),
      eq(schema.closeFriends.closeFriendId, targetId)
    ),
  });
  return !!closeFriend;
}

/**
 * Get all close friend IDs for a user.
 */
export async function getCloseFriendIds(userId: number): Promise<number[]> {
  const closeFriends = await db
    .select({ closeFriendId: schema.closeFriends.closeFriendId })
    .from(schema.closeFriends)
    .where(eq(schema.closeFriends.userId, userId));

  return closeFriends.map(cf => cf.closeFriendId);
}

/**
 * Add a user to close friends list.
 */
export async function addCloseFriend(userId: number, closeFriendId: number): Promise<boolean> {
  // Check if already exists
  const existing = await db.query.closeFriends.findFirst({
    where: and(
      eq(schema.closeFriends.userId, userId),
      eq(schema.closeFriends.closeFriendId, closeFriendId)
    ),
  });

  if (existing) {
    return false; // Already a close friend
  }

  await db.insert(schema.closeFriends).values({
    userId,
    closeFriendId,
    addedAt: new Date(),
  });

  return true;
}

/**
 * Remove a user from close friends list.
 */
export async function removeCloseFriend(userId: number, closeFriendId: number): Promise<boolean> {
  const result = await db
    .delete(schema.closeFriends)
    .where(
      and(
        eq(schema.closeFriends.userId, userId),
        eq(schema.closeFriends.closeFriendId, closeFriendId)
      )
    );

  return true;
}

/**
 * Get all close friends with user details.
 */
export async function getCloseFriendsWithDetails(userId: number) {
  const closeFriends = await db
    .select({
      id: schema.closeFriends.id,
      closeFriendId: schema.closeFriends.closeFriendId,
      addedAt: schema.closeFriends.addedAt,
      username: schema.users.username,
    })
    .from(schema.closeFriends)
    .innerJoin(schema.users, eq(schema.closeFriends.closeFriendId, schema.users.id))
    .where(eq(schema.closeFriends.userId, userId));

  return closeFriends;
}

/**
 * Check if viewer can see target's online status.
 * Returns false if target has showOnlineStatus disabled.
 */
export async function canSeeOnlineStatus(viewerId: number, targetId: number): Promise<boolean> {
  const settings = await getPrivacySettings(targetId);
  return settings.showOnlineStatus;
}

/**
 * Check if viewer can see what target is currently watching.
 * Takes into account both showCurrentlyWatching and closeFriendsOnlyWatching settings.
 */
export async function canSeeCurrentlyWatching(viewerId: number, targetId: number): Promise<boolean> {
  const settings = await getPrivacySettings(targetId);

  // If showing currently watching is disabled entirely
  if (!settings.showCurrentlyWatching) {
    return false;
  }

  // If close friends only mode is enabled, check if viewer is a close friend
  if (settings.closeFriendsOnlyWatching) {
    return isCloseFriend(targetId, viewerId);
  }

  return true;
}

/**
 * Check if a user allows friend requests.
 */
export async function allowsFriendRequests(userId: number): Promise<boolean> {
  const settings = await getPrivacySettings(userId);
  return settings.allowFriendRequests;
}

/**
 * Check if viewer can see target in friend activity feed.
 */
export async function canSeeInFriendActivity(viewerId: number, targetId: number): Promise<boolean> {
  const settings = await getPrivacySettings(targetId);
  return settings.showInFriendActivity;
}

/**
 * Batch get privacy settings for multiple users (for efficient filtering).
 */
export async function batchGetPrivacySettings(userIds: number[]): Promise<Map<number, PrivacySettingsData>> {
  if (userIds.length === 0) {
    return new Map();
  }

  const settings = await db
    .select()
    .from(schema.privacySettings)
    .where(inArray(schema.privacySettings.userId, userIds));

  const settingsMap = new Map<number, PrivacySettingsData>();

  // Add found settings
  for (const setting of settings) {
    settingsMap.set(setting.userId, {
      showOnlineStatus: setting.showOnlineStatus ?? true,
      showCurrentlyWatching: setting.showCurrentlyWatching ?? true,
      showInFriendActivity: setting.showInFriendActivity ?? true,
      anonymizePublicComments: setting.anonymizePublicComments ?? false,
      hidePublicReactions: setting.hidePublicReactions ?? false,
      hidePublicFinishes: setting.hidePublicFinishes ?? false,
      allowFriendRequests: setting.allowFriendRequests ?? true,
      closeFriendsOnlyWatching: setting.closeFriendsOnlyWatching ?? false,
    });
  }

  // Add defaults for users without settings
  for (const userId of userIds) {
    if (!settingsMap.has(userId)) {
      settingsMap.set(userId, { ...DEFAULT_PRIVACY_SETTINGS });
    }
  }

  return settingsMap;
}
