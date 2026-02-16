import { AchievementRarity } from '../db/schema';

export interface AchievementTier {
  id: string;
  name: string;
  description: string;
  threshold: number;
  icon: string;
  rarity: AchievementRarity;
}

export interface AchievementDefinition {
  category: string;
  tiers: AchievementTier[];
}

export const ACHIEVEMENTS: Record<string, AchievementDefinition> = {
  // Watch Time Achievements
  WATCH_TIME: {
    category: 'Watch Time',
    tiers: [
      { id: 'WATCH_10M', name: 'Quick Peek', description: 'Spent 10 minutes in the gallery', threshold: 600, icon: '👀', rarity: 'common' },
      { id: 'WATCH_1H', name: 'Getting Comfortable', description: 'One hour of pure research', threshold: 3600, icon: '🛋️', rarity: 'uncommon' },
      { id: 'WATCH_10H', name: 'Dedicated Researcher', description: '10 hours of extensive study', threshold: 36000, icon: '📚', rarity: 'rare' },
      { id: 'WATCH_100H', name: 'Master of the Archives', description: '100 hours in the vault', threshold: 360000, icon: '🏛️', rarity: 'epic' },
      { id: 'WATCH_1000H', name: 'The Archivist', description: '1000 hours - You ARE the gallery', threshold: 3600000, icon: '👑', rarity: 'legendary' },
    ],
  },

  // Finish ("Cumming") Achievements
  FINISH: {
    category: 'Satisfaction',
    tiers: [
      { id: 'FINISH_1', name: 'First Nut', description: 'Marked your first finish', threshold: 1, icon: '🌰', rarity: 'common' },
      { id: 'FINISH_3', name: 'Hat Trick', description: '3 finishes - warming up', threshold: 3, icon: '🎩', rarity: 'common' },
      { id: 'FINISH_10', name: 'Repeat Customer', description: '10 happy endings', threshold: 10, icon: '🔄', rarity: 'uncommon' },
      { id: 'FINISH_50', name: 'Frequent Finisher', description: '50 times satisfied', threshold: 50, icon: '💦', rarity: 'rare' },
      { id: 'FINISH_100', name: 'Century Club', description: '100 glorious finishes', threshold: 100, icon: '💯', rarity: 'epic' },
      { id: 'FINISH_500', name: 'Absolute Legend', description: '500 finishes - are you okay?', threshold: 500, icon: '🏆', rarity: 'legendary' },
    ],
  },

  // Upvote Achievements
  UPVOTE: {
    category: 'Appreciation',
    tiers: [
      { id: 'UPVOTE_1', name: 'First Like', description: 'Showed your first bit of love', threshold: 1, icon: '❤️', rarity: 'common' },
      { id: 'UPVOTE_10', name: 'Supporter', description: '10 upvotes given', threshold: 10, icon: '👍', rarity: 'common' },
      { id: 'UPVOTE_50', name: 'Enthusiast', description: '50 pieces of content appreciated', threshold: 50, icon: '🙌', rarity: 'uncommon' },
      { id: 'UPVOTE_100', name: 'Connoisseur', description: '100 curated favorites', threshold: 100, icon: '🎨', rarity: 'rare' },
      { id: 'UPVOTE_500', name: 'Ultimate Fan', description: '500 upvotes - true devotion', threshold: 500, icon: '⭐', rarity: 'epic' },
    ],
  },

  // Comment Achievements
  COMMENT: {
    category: 'Community',
    tiers: [
      { id: 'COMMENT_1', name: 'Ice Breaker', description: 'Left your first comment', threshold: 1, icon: '💬', rarity: 'common' },
      { id: 'COMMENT_10', name: 'Conversationalist', description: '10 comments shared', threshold: 10, icon: '🗣️', rarity: 'uncommon' },
      { id: 'COMMENT_50', name: 'Community Pillar', description: '50 thoughtful contributions', threshold: 50, icon: '🏛️', rarity: 'rare' },
      { id: 'COMMENT_100', name: 'Voice of the People', description: '100 comments - your words matter', threshold: 100, icon: '📢', rarity: 'epic' },
    ],
  },

  // Videos Watched Achievements
  VIDEOS_WATCHED: {
    category: 'Exploration',
    tiers: [
      { id: 'VIDEOS_10', name: 'Curious Cat', description: 'Watched 10 different videos', threshold: 10, icon: '🐱', rarity: 'common' },
      { id: 'VIDEOS_50', name: 'Explorer', description: '50 videos discovered', threshold: 50, icon: '🧭', rarity: 'uncommon' },
      { id: 'VIDEOS_100', name: 'Deep Diver', description: '100 videos explored', threshold: 100, icon: '🤿', rarity: 'rare' },
      { id: 'VIDEOS_500', name: 'Completionist', description: '500 videos - nothing escapes you', threshold: 500, icon: '🎯', rarity: 'epic' },
      { id: 'VIDEOS_1000', name: 'The Collector', description: '1000 videos watched', threshold: 1000, icon: '💎', rarity: 'legendary' },
    ],
  },

  // Day Streak Achievements
  STREAK: {
    category: 'Dedication',
    tiers: [
      { id: 'STREAK_3', name: 'Three Day Warrior', description: '3 days in a row - building habits', threshold: 3, icon: '🔥', rarity: 'common' },
      { id: 'STREAK_7', name: 'Week Warrior', description: 'A full week of dedication', threshold: 7, icon: '📅', rarity: 'uncommon' },
      { id: 'STREAK_30', name: 'Monthly Devotee', description: '30 days straight - impressive stamina', threshold: 30, icon: '🗓️', rarity: 'rare' },
      { id: 'STREAK_100', name: 'Century Streak', description: '100 days - absolute commitment', threshold: 100, icon: '💯', rarity: 'epic' },
      { id: 'STREAK_365', name: 'Year-Round Player', description: '365 days - you never miss', threshold: 365, icon: '🏅', rarity: 'legendary' },
    ],
  },

  // Night Owl Achievements
  NIGHT_OWL: {
    category: 'Timing',
    tiers: [
      { id: 'NIGHT_OWL_1', name: 'Night Owl', description: 'Active between 2-5am', threshold: 1, icon: '🦉', rarity: 'uncommon' },
      { id: 'NIGHT_OWL_10', name: 'Insomniac', description: '10 late night sessions', threshold: 10, icon: '🌙', rarity: 'rare' },
      { id: 'NIGHT_OWL_50', name: 'Creature of the Night', description: '50 midnight visits', threshold: 50, icon: '🧛', rarity: 'epic' },
    ],
  },

  // Early Bird Achievements
  EARLY_BIRD: {
    category: 'Timing',
    tiers: [
      { id: 'EARLY_BIRD_1', name: 'Early Bird', description: 'Active before 7am', threshold: 1, icon: '🐦', rarity: 'uncommon' },
      { id: 'EARLY_BIRD_10', name: 'Morning Person', description: '10 sunrise sessions', threshold: 10, icon: '🌅', rarity: 'rare' },
      { id: 'EARLY_BIRD_50', name: 'Dawn Patrol', description: '50 early morning visits', threshold: 50, icon: '☀️', rarity: 'epic' },
    ],
  },

  // Session Length Achievements
  MARATHON: {
    category: 'Endurance',
    tiers: [
      { id: 'MARATHON_1H', name: 'Marathon Man', description: '1+ hour in a single session', threshold: 3600, icon: '🏃', rarity: 'uncommon' },
      { id: 'MARATHON_2H', name: 'Iron Will', description: '2+ hours without stopping', threshold: 7200, icon: '💪', rarity: 'rare' },
      { id: 'MARATHON_4H', name: 'Unstoppable', description: '4+ hours - take a break maybe?', threshold: 14400, icon: '🦾', rarity: 'epic' },
      { id: 'MARATHON_8H', name: 'Transcendent', description: '8+ hours - you okay buddy?', threshold: 28800, icon: '🧘', rarity: 'legendary' },
    ],
  },

  // Special/Secret Achievements
  SPECIAL: {
    category: 'Special',
    tiers: [
      { id: 'SPEED_NUT', name: 'Speed Runner', description: 'Finished in under 2 minutes', threshold: 1, icon: '⚡', rarity: 'rare' },
      { id: 'DOUBLE_FEATURE', name: 'Double Feature', description: 'Two finishes in one session', threshold: 1, icon: '✌️', rarity: 'uncommon' },
      { id: 'WEEKEND_WARRIOR', name: 'Weekend Warrior', description: '5+ hours on a weekend', threshold: 1, icon: '🎉', rarity: 'rare' },
    ],
  },
};

// Helper functions
export function getAchievementById(id: string): AchievementTier | undefined {
  for (const def of Object.values(ACHIEVEMENTS)) {
    const tier = def.tiers.find(t => t.id === id);
    if (tier) return tier;
  }
  return undefined;
}

export function getAllAchievements(): AchievementTier[] {
  return Object.values(ACHIEVEMENTS).flatMap(def => def.tiers);
}

export function getAchievementsByCategory(): Record<string, AchievementTier[]> {
  const byCategory: Record<string, AchievementTier[]> = {};
  for (const def of Object.values(ACHIEVEMENTS)) {
    if (!byCategory[def.category]) {
      byCategory[def.category] = [];
    }
    byCategory[def.category].push(...def.tiers);
  }
  return byCategory;
}

export function getTotalAchievementCount(): number {
  return getAllAchievements().length;
}

// Get the next tier in a category based on current progress
export function getNextTier(category: keyof typeof ACHIEVEMENTS, currentValue: number): AchievementTier | undefined {
  const def = ACHIEVEMENTS[category];
  if (!def) return undefined;

  return def.tiers.find(tier => tier.threshold > currentValue);
}

// Check which achievements should be unlocked given current stats
export function getUnlockableAchievements(
  category: keyof typeof ACHIEVEMENTS,
  currentValue: number,
  alreadyUnlocked: Set<string>
): AchievementTier[] {
  const def = ACHIEVEMENTS[category];
  if (!def) return [];

  return def.tiers.filter(tier =>
    tier.threshold <= currentValue && !alreadyUnlocked.has(tier.id)
  );
}
