import { db, schema } from '../db/index.js';
import { eq, and, count, sql, inArray } from 'drizzle-orm';
import { ACHIEVEMENTS, getAchievementById, getAllAchievements, getUnlockableAchievements, type AchievementTier } from '../config/achievements.js';
import { notifyAchievementUnlocked } from './notification.js';
import type { AchievementRarity } from '../db/schema.js';

export interface UnlockedAchievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  rarity: string;
  unlockedAt: Date;
}

// Get or create user stats record
export async function getOrCreateUserStats(userId: number) {
  let stats = await db.query.userStats.findFirst({
    where: eq(schema.userStats.userId, userId),
  });

  if (!stats) {
    [stats] = await db.insert(schema.userStats).values({
      userId,
      updatedAt: new Date(),
    }).returning();
  }

  return stats;
}

// Get user's unlocked achievement IDs
export async function getUserUnlockedAchievements(userId: number): Promise<Set<string>> {
  const achievements = await db.select({ achievementId: schema.userAchievements.achievementId })
    .from(schema.userAchievements)
    .where(eq(schema.userAchievements.userId, userId));

  return new Set(achievements.map(a => a.achievementId));
}

// Award an achievement to a user (uses upsert to avoid N+1 queries)
export async function awardAchievement(userId: number, achievementId: string): Promise<UnlockedAchievement | null> {
  const achievement = getAchievementById(achievementId);
  if (!achievement) return null;

  const now = new Date();

  // Use INSERT ... ON CONFLICT DO NOTHING to avoid separate check query
  // Returns empty array if achievement already exists (conflict)
  const result = await db.insert(schema.userAchievements)
    .values({
      userId,
      achievementId,
      unlockedAt: now,
      notified: false,
    })
    .onConflictDoNothing({
      target: [schema.userAchievements.userId, schema.userAchievements.achievementId],
    })
    .returning();

  // If nothing returned, the achievement already existed
  if (result.length === 0) return null;

  return {
    id: achievement.id,
    name: achievement.name,
    description: achievement.description,
    icon: achievement.icon,
    rarity: achievement.rarity,
    unlockedAt: now,
  };
}

// Batch award multiple achievements at once (optimized for checkAndAwardAchievements)
export async function batchAwardAchievements(
  userId: number,
  achievementIds: string[]
): Promise<UnlockedAchievement[]> {
  if (achievementIds.length === 0) return [];

  const now = new Date();
  const validAchievements = achievementIds
    .map(id => ({ id, def: getAchievementById(id) }))
    .filter((a): a is { id: string; def: NonNullable<ReturnType<typeof getAchievementById>> } => a.def !== null);

  if (validAchievements.length === 0) return [];

  // Batch insert with ON CONFLICT DO NOTHING - only newly inserted rows are returned
  const inserted = await db.insert(schema.userAchievements)
    .values(validAchievements.map(a => ({
      userId,
      achievementId: a.id,
      unlockedAt: now,
      notified: false,
    })))
    .onConflictDoNothing({
      target: [schema.userAchievements.userId, schema.userAchievements.achievementId],
    })
    .returning();

  // Map inserted records back to UnlockedAchievement objects
  const insertedIds = new Set(inserted.map(r => r.achievementId));
  const newlyUnlocked = validAchievements
    .filter(a => insertedIds.has(a.id))
    .map(a => ({
      id: a.def.id,
      name: a.def.name,
      description: a.def.description,
      icon: a.def.icon,
      rarity: a.def.rarity,
      unlockedAt: now,
    }));

  // Send notification for each newly unlocked achievement
  for (const achievement of newlyUnlocked) {
    notifyAchievementUnlocked(
      userId,
      achievement.name,
      achievement.icon,
      achievement.rarity as AchievementRarity
    );
  }

  return newlyUnlocked;
}

// Check and award achievements based on trigger type
// Optimized: collects all eligible achievements and batch-inserts them in a single query
export async function checkAndAwardAchievements(
  userId: number,
  triggerType: 'watch' | 'upvote' | 'comment' | 'finish' | 'login' | 'view'
): Promise<UnlockedAchievement[]> {
  const stats = await getOrCreateUserStats(userId);
  const unlocked = await getUserUnlockedAchievements(userId);

  // Collect all achievement IDs to award based on trigger type
  const achievementIdsToAward: string[] = [];

  switch (triggerType) {
    case 'watch':
    case 'view': {
      // Watch time achievements
      achievementIdsToAward.push(
        ...getUnlockableAchievements('WATCH_TIME', stats.totalWatchTimeSeconds || 0, unlocked).map(a => a.id)
      );
      // Videos watched achievements
      achievementIdsToAward.push(
        ...getUnlockableAchievements('VIDEOS_WATCHED', stats.totalVideosWatched || 0, unlocked).map(a => a.id)
      );
      // Marathon achievements
      achievementIdsToAward.push(
        ...getUnlockableAchievements('MARATHON', stats.longestSingleSession || 0, unlocked).map(a => a.id)
      );
      // Night owl achievements
      achievementIdsToAward.push(
        ...getUnlockableAchievements('NIGHT_OWL', stats.nightOwlCount || 0, unlocked).map(a => a.id)
      );
      // Early bird achievements
      achievementIdsToAward.push(
        ...getUnlockableAchievements('EARLY_BIRD', stats.earlyBirdCount || 0, unlocked).map(a => a.id)
      );
      break;
    }

    case 'upvote': {
      achievementIdsToAward.push(
        ...getUnlockableAchievements('UPVOTE', stats.totalUpvotesGiven || 0, unlocked).map(a => a.id)
      );
      break;
    }

    case 'comment': {
      achievementIdsToAward.push(
        ...getUnlockableAchievements('COMMENT', stats.totalCommentsMade || 0, unlocked).map(a => a.id)
      );
      break;
    }

    case 'finish': {
      achievementIdsToAward.push(
        ...getUnlockableAchievements('FINISH', stats.totalFinishes || 0, unlocked).map(a => a.id)
      );
      break;
    }

    case 'login': {
      achievementIdsToAward.push(
        ...getUnlockableAchievements('STREAK', stats.currentDayStreak || 0, unlocked).map(a => a.id)
      );
      break;
    }
  }

  // Batch award all collected achievements in a single query
  return batchAwardAchievements(userId, achievementIdsToAward);
}

// Update user stats from source tables
export async function recalculateUserStats(userId: number): Promise<void> {
  // Get linked session ID
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, userId),
  });

  if (!user) return;

  const sessionId = user.linkedSessionId;

  // Count upvotes
  let totalUpvotes = 0;
  if (sessionId) {
    const [upvoteResult] = await db.select({ count: count() })
      .from(schema.upvotes)
      .where(eq(schema.upvotes.sessionId, sessionId));
    totalUpvotes = upvoteResult?.count || 0;
  }

  // Count comments
  const [commentResult] = await db.select({ count: count() })
    .from(schema.comments)
    .where(eq(schema.comments.userId, userId));
  const totalComments = commentResult?.count || 0;

  // Count finishes
  const [finishResult] = await db.select({ count: count() })
    .from(schema.userFinishes)
    .where(eq(schema.userFinishes.userId, userId));
  const totalFinishes = finishResult?.count || 0;

  // Calculate watch time and videos watched
  let totalWatchTime = 0;
  let totalVideosWatched = 0;
  if (sessionId) {
    const viewStats = await db.select({
      totalTime: sql<number>`COALESCE(SUM(${schema.views.watchTimeSeconds}), 0)`,
      videoCount: count(),
    })
      .from(schema.views)
      .where(eq(schema.views.sessionId, sessionId));

    totalWatchTime = viewStats[0]?.totalTime || 0;
    totalVideosWatched = viewStats[0]?.videoCount || 0;
  }

  // Update or insert stats
  await db.insert(schema.userStats)
    .values({
      userId,
      totalWatchTimeSeconds: totalWatchTime,
      totalVideosWatched: totalVideosWatched,
      totalUpvotesGiven: totalUpvotes,
      totalCommentsMade: totalComments,
      totalFinishes,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.userStats.userId,
      set: {
        totalWatchTimeSeconds: totalWatchTime,
        totalVideosWatched: totalVideosWatched,
        totalUpvotesGiven: totalUpvotes,
        totalCommentsMade: totalComments,
        totalFinishes,
        updatedAt: new Date(),
      },
    });
}

// Increment a specific stat
export async function incrementUserStat(
  userId: number,
  stat: 'upvotes' | 'comments' | 'finishes' | 'watchTime' | 'videosWatched',
  amount: number = 1
): Promise<void> {
  const stats = await getOrCreateUserStats(userId);

  const updates: Partial<typeof schema.userStats.$inferInsert> = {
    updatedAt: new Date(),
  };

  switch (stat) {
    case 'upvotes':
      updates.totalUpvotesGiven = (stats.totalUpvotesGiven || 0) + amount;
      break;
    case 'comments':
      updates.totalCommentsMade = (stats.totalCommentsMade || 0) + amount;
      break;
    case 'finishes':
      updates.totalFinishes = (stats.totalFinishes || 0) + amount;
      break;
    case 'watchTime':
      updates.totalWatchTimeSeconds = (stats.totalWatchTimeSeconds || 0) + amount;
      break;
    case 'videosWatched':
      updates.totalVideosWatched = (stats.totalVideosWatched || 0) + amount;
      break;
  }

  await db.update(schema.userStats)
    .set(updates)
    .where(eq(schema.userStats.userId, userId));
}

// Update day streak
export async function updateDayStreak(userId: number): Promise<void> {
  const stats = await getOrCreateUserStats(userId);
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

  // Check if we already recorded activity today
  if (stats.lastActiveDate === today) {
    return; // Already updated today
  }

  // Get yesterday's date
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split('T')[0];

  let newStreak = 1;

  // If last active was yesterday, continue streak
  if (stats.lastActiveDate === yesterdayStr) {
    newStreak = (stats.currentDayStreak || 0) + 1;
  }

  // Update longest streak if needed
  const longestStreak = Math.max(stats.longestDayStreak || 0, newStreak);

  await db.update(schema.userStats)
    .set({
      currentDayStreak: newStreak,
      longestDayStreak: longestStreak,
      lastActiveDate: today,
      updatedAt: new Date(),
    })
    .where(eq(schema.userStats.userId, userId));
}

// Update session duration tracking
export async function updateSessionDuration(userId: number, sessionDuration: number): Promise<void> {
  const stats = await getOrCreateUserStats(userId);

  if (sessionDuration > (stats.longestSingleSession || 0)) {
    await db.update(schema.userStats)
      .set({
        longestSingleSession: sessionDuration,
        updatedAt: new Date(),
      })
      .where(eq(schema.userStats.userId, userId));
  }
}

// Check and update time-based achievements (night owl / early bird)
export async function updateTimeBasedStats(userId: number, hour: number): Promise<void> {
  const stats = await getOrCreateUserStats(userId);
  const today = new Date().toISOString().split('T')[0];

  // Check if we already tracked this today
  const existing = await db.query.userDailyActivity.findFirst({
    where: and(
      eq(schema.userDailyActivity.userId, userId),
      eq(schema.userDailyActivity.activityDate, today)
    ),
  });

  if (existing) {
    // Already tracked activity hour for today
    return;
  }

  // Record today's first activity hour
  await db.insert(schema.userDailyActivity).values({
    userId,
    activityDate: today,
    firstActivityHour: hour,
    createdAt: new Date(),
  });

  // Check for night owl (2-5am)
  if (hour >= 2 && hour < 5) {
    await db.update(schema.userStats)
      .set({
        nightOwlCount: (stats.nightOwlCount || 0) + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.userStats.userId, userId));
  }

  // Check for early bird (before 7am, excluding night owl hours)
  if (hour < 7 && (hour < 2 || hour >= 5)) {
    await db.update(schema.userStats)
      .set({
        earlyBirdCount: (stats.earlyBirdCount || 0) + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.userStats.userId, userId));
  }
}

// Record a finish event
export async function recordFinish(
  userId: number,
  mediaId: number | null,
  sessionId: string | null,
  watchTimeSeconds?: number
): Promise<UnlockedAchievement[]> {
  const now = new Date();

  // Insert finish record
  await db.insert(schema.userFinishes).values({
    userId,
    mediaId,
    sessionId,
    createdAt: now,
  });

  // Increment user's finish count
  await incrementUserStat(userId, 'finishes', 1);

  // Increment media's finish count if mediaId is provided
  if (mediaId) {
    await db.update(schema.publicMedia)
      .set({ finishCount: sql`COALESCE(${schema.publicMedia.finishCount}, 0) + 1` })
      .where(eq(schema.publicMedia.id, mediaId));
  }

  // Update day streak on activity
  await updateDayStreak(userId);

  // Check for speed runner achievement (finished in under 2 minutes)
  if (watchTimeSeconds && watchTimeSeconds < 120) {
    const unlocked = await getUserUnlockedAchievements(userId);
    if (!unlocked.has('SPEED_NUT')) {
      await awardAchievement(userId, 'SPEED_NUT');
    }
  }

  // Check for double feature (two finishes in same session)
  if (sessionId) {
    // Get today's start
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todaysFinishes = await db.select({ count: count() })
      .from(schema.userFinishes)
      .where(and(
        eq(schema.userFinishes.userId, userId),
        eq(schema.userFinishes.sessionId, sessionId),
      ));

    if ((todaysFinishes[0]?.count || 0) >= 2) {
      const unlocked = await getUserUnlockedAchievements(userId);
      if (!unlocked.has('DOUBLE_FEATURE')) {
        await awardAchievement(userId, 'DOUBLE_FEATURE');
      }
    }
  }

  // Check and award finish-related achievements
  const finishAchievements = await checkAndAwardAchievements(userId, 'finish');

  // Also check streak achievements since we updated the streak
  const streakAchievements = await checkAndAwardAchievements(userId, 'login');

  return [...finishAchievements, ...streakAchievements];
}

// Get all achievements with user progress
export async function getUserAchievementsWithProgress(userId: number) {
  const stats = await getOrCreateUserStats(userId);
  const unlocked = await db.select()
    .from(schema.userAchievements)
    .where(eq(schema.userAchievements.userId, userId));

  const unlockedSet = new Set(unlocked.map(a => a.achievementId));
  const unlockedMap = new Map(unlocked.map(a => [a.achievementId, a]));

  const allAchievements = getAllAchievements();

  return allAchievements.map(ach => {
    const isUnlocked = unlockedSet.has(ach.id);
    const unlockedData = unlockedMap.get(ach.id);

    // Calculate progress based on achievement category
    let progress = 0;
    let currentValue = 0;

    if (ach.id.startsWith('WATCH_')) {
      currentValue = stats.totalWatchTimeSeconds || 0;
    } else if (ach.id.startsWith('FINISH_')) {
      currentValue = stats.totalFinishes || 0;
    } else if (ach.id.startsWith('UPVOTE_')) {
      currentValue = stats.totalUpvotesGiven || 0;
    } else if (ach.id.startsWith('COMMENT_')) {
      currentValue = stats.totalCommentsMade || 0;
    } else if (ach.id.startsWith('VIDEOS_')) {
      currentValue = stats.totalVideosWatched || 0;
    } else if (ach.id.startsWith('STREAK_')) {
      currentValue = stats.currentDayStreak || 0;
    } else if (ach.id.startsWith('NIGHT_OWL_')) {
      currentValue = stats.nightOwlCount || 0;
    } else if (ach.id.startsWith('EARLY_BIRD_')) {
      currentValue = stats.earlyBirdCount || 0;
    } else if (ach.id.startsWith('MARATHON_')) {
      currentValue = stats.longestSingleSession || 0;
    }

    if (!isUnlocked && ach.threshold > 0) {
      progress = Math.min(100, Math.round((currentValue / ach.threshold) * 100));
    } else if (isUnlocked) {
      progress = 100;
    }

    return {
      ...ach,
      isUnlocked,
      unlockedAt: unlockedData?.unlockedAt,
      progress,
      currentValue,
    };
  });
}

// Get recent unnotified achievements
export async function getUnnotifiedAchievements(userId: number) {
  const achievements = await db.select()
    .from(schema.userAchievements)
    .where(and(
      eq(schema.userAchievements.userId, userId),
      eq(schema.userAchievements.notified, false)
    ));

  return achievements.map(ach => {
    const def = getAchievementById(ach.achievementId);
    return {
      id: ach.achievementId,
      name: def?.name || ach.achievementId,
      description: def?.description || '',
      icon: def?.icon || '🏆',
      rarity: def?.rarity || 'common',
      unlockedAt: ach.unlockedAt,
    };
  });
}

// Mark achievements as notified (batch update in single query)
export async function markAchievementsNotified(userId: number, achievementIds: string[]): Promise<void> {
  if (achievementIds.length === 0) return;

  await db.update(schema.userAchievements)
    .set({ notified: true })
    .where(and(
      eq(schema.userAchievements.userId, userId),
      inArray(schema.userAchievements.achievementId, achievementIds)
    ));
}

// Get user dashboard data
export async function getDashboardData(userId: number) {
  const stats = await getOrCreateUserStats(userId);
  const achievements = await getUserAchievementsWithProgress(userId);
  const recentAchievements = await getUnnotifiedAchievements(userId);

  const unlockedCount = achievements.filter(a => a.isUnlocked).length;
  const totalCount = achievements.length;

  // Group by category for progress display
  const byCategory: Record<string, { unlocked: number; total: number }> = {};
  for (const ach of achievements) {
    // Determine category from achievement definition
    let category = 'Special';
    for (const [key, def] of Object.entries(ACHIEVEMENTS)) {
      if (def.tiers.some(t => t.id === ach.id)) {
        category = def.category;
        break;
      }
    }

    if (!byCategory[category]) {
      byCategory[category] = { unlocked: 0, total: 0 };
    }
    byCategory[category].total++;
    if (ach.isUnlocked) {
      byCategory[category].unlocked++;
    }
  }

  return {
    stats: {
      totalWatchTimeSeconds: stats.totalWatchTimeSeconds || 0,
      totalVideosWatched: stats.totalVideosWatched || 0,
      totalUpvotesGiven: stats.totalUpvotesGiven || 0,
      totalCommentsMade: stats.totalCommentsMade || 0,
      totalFinishes: stats.totalFinishes || 0,
      currentDayStreak: stats.currentDayStreak || 0,
      longestDayStreak: stats.longestDayStreak || 0,
      longestSingleSession: stats.longestSingleSession || 0,
    },
    recentAchievements,
    achievementProgress: {
      unlocked: unlockedCount,
      total: totalCount,
      byCategory,
    },
    achievements,
  };
}
