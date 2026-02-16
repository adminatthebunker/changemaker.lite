import { db, schema } from '../db/index.js';
import { eq, and, gte } from 'drizzle-orm';

// ============================================
// Moderation Settings Types
// ============================================

export type WordFilterLevel = 'off' | 'low' | 'medium' | 'high';
export type WordFilterAction = 'flag' | 'hide' | 'block';
export type LinkBlockingAction = 'flag' | 'hide' | 'block';

export interface ModerationSettings {
  // Word filter
  wordFilterEnabled: boolean;
  wordFilterLevel: WordFilterLevel;
  wordFilterAction: WordFilterAction;

  // AI auto-hide
  autoHideAiFlagged: boolean;
  autoHideCategories: string[]; // ['S3', 'S4', 'S10', 'S11']

  // Spam detection
  linkBlockingEnabled: boolean;
  linkBlockingAction: LinkBlockingAction;
  duplicateDetectionEnabled: boolean;
  duplicateDetectionMinutes: number;
  rateLimitEnabled: boolean;
  rateLimitPerHour: number;

  // Visibility
  showHiddenPlaceholder: boolean;
}

export interface WordFilterResult {
  matched: boolean;
  words: string[];
  level: WordFilterLevel;
}

export interface SpamCheckResult {
  isSpam: boolean;
  reason: 'duplicate' | 'rate_limit' | 'link' | null;
  details?: string;
}

// ============================================
// Default Settings
// ============================================

const DEFAULT_SETTINGS: ModerationSettings = {
  // Word filter - off by default
  wordFilterEnabled: false,
  wordFilterLevel: 'medium',
  wordFilterAction: 'flag',

  // AI auto-hide - enabled with default dangerous categories
  autoHideAiFlagged: true,
  autoHideCategories: ['S3', 'S4', 'S10', 'S11'],

  // Spam detection - disabled by default
  linkBlockingEnabled: false,
  linkBlockingAction: 'flag',
  duplicateDetectionEnabled: false,
  duplicateDetectionMinutes: 5,
  rateLimitEnabled: false,
  rateLimitPerHour: 10,

  // Visibility
  showHiddenPlaceholder: true,
};

// ============================================
// Default Word Lists
// ============================================

const DEFAULT_WORD_LISTS: Record<'low' | 'medium' | 'high', string[]> = {
  low: [
    'damn', 'hell', 'crap', 'ass', 'piss', 'bastard',
    'dammit', 'damnit', 'arse', 'bloody',
  ],
  medium: [
    // All low words included via inheritance in checkWordFilter
    'fuck', 'shit', 'bitch', 'dick', 'cock', 'pussy',
    'asshole', 'bullshit', 'motherfucker', 'fucker',
    'fucking', 'shitty', 'dickhead', 'cunt', 'twat',
    'wanker', 'prick', 'whore', 'slut',
  ],
  high: [
    // All medium words included via inheritance
    // Racial slurs (censored base forms, fuzzy matching catches variants)
    'nigger', 'nigga', 'chink', 'spic', 'wetback', 'kike',
    'gook', 'beaner', 'coon', 'darkie', 'jigaboo',
    // Homophobic slurs
    'faggot', 'fag', 'dyke', 'tranny', 'shemale',
    // Other offensive terms
    'retard', 'retarded', 'spaz', 'spastic',
  ],
};

// ============================================
// Fuzzy Matching Helpers
// ============================================

// Leetspeak substitution map
const LEETSPEAK_MAP: Record<string, string[]> = {
  'a': ['@', '4', '^'],
  'e': ['3', '€'],
  'i': ['1', '!', '|'],
  'o': ['0', '()'],
  's': ['$', '5'],
  't': ['7', '+'],
  'l': ['1', '|'],
  'b': ['8', '|3'],
  'g': ['9', '6'],
};

/**
 * Normalize text for fuzzy matching:
 * - Lowercase
 * - Remove repeated characters (fuuuck -> fuck)
 * - Remove common separators (f.u.c.k -> fuck)
 * - Convert leetspeak to letters
 */
function normalizeForMatching(text: string): string {
  let normalized = text.toLowerCase();

  // Remove common separators/punctuation between letters
  normalized = normalized.replace(/[\s\.\-_*#@!]+/g, '');

  // Convert leetspeak to letters
  for (const [letter, substitutes] of Object.entries(LEETSPEAK_MAP)) {
    for (const sub of substitutes) {
      // Escape special regex characters
      const escaped = sub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      normalized = normalized.replace(new RegExp(escaped, 'g'), letter);
    }
  }

  // Remove repeated characters (keep max 2)
  normalized = normalized.replace(/(.)\1{2,}/g, '$1$1');

  return normalized;
}

/**
 * Generate word variants for matching (handles common evasions)
 */
function generateWordPattern(word: string): RegExp {
  const normalized = word.toLowerCase();

  // Build regex pattern that matches:
  // 1. Exact word
  // 2. Word with optional separators between chars
  // 3. Word with repeated chars
  // 4. Leetspeak variants

  let pattern = '';
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized[i];
    const leetVariants = LEETSPEAK_MAP[char] || [];

    // Character class with original and leetspeak variants
    const variants = [char, ...leetVariants].map(v =>
      v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    );

    // Allow repeated characters and optional separators
    pattern += `[${variants.join('')}]+[\\s\\.\\-_*]*`;
  }

  // Word boundary-ish matching (start/end or non-letter)
  return new RegExp(`(?:^|[^a-z])${pattern}(?:[^a-z]|$)`, 'i');
}

// ============================================
// Settings CRUD Functions
// ============================================

const SETTINGS_KEY = 'moderation_settings';

/**
 * Get current moderation settings from database
 */
export async function getModerationSettings(): Promise<ModerationSettings> {
  const setting = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, SETTINGS_KEY),
  });

  if (!setting) {
    return { ...DEFAULT_SETTINGS };
  }

  try {
    const parsed = JSON.parse(setting.value);
    // Merge with defaults to handle missing fields from older versions
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Update moderation settings
 */
export async function updateModerationSettings(
  settings: Partial<ModerationSettings>
): Promise<ModerationSettings> {
  const current = await getModerationSettings();
  const updated = { ...current, ...settings };

  await db
    .insert(schema.appSettings)
    .values({
      key: SETTINGS_KEY,
      value: JSON.stringify(updated),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.appSettings.key,
      set: {
        value: JSON.stringify(updated),
        updatedAt: new Date(),
      },
    });

  return updated;
}

// ============================================
// Word Filter Functions
// ============================================

/**
 * Get all words for a given filter level (includes lower levels)
 */
export function getWordsForLevel(level: WordFilterLevel): string[] {
  if (level === 'off') return [];

  const words: string[] = [];

  if (level === 'low' || level === 'medium' || level === 'high') {
    words.push(...DEFAULT_WORD_LISTS.low);
  }
  if (level === 'medium' || level === 'high') {
    words.push(...DEFAULT_WORD_LISTS.medium);
  }
  if (level === 'high') {
    words.push(...DEFAULT_WORD_LISTS.high);
  }

  return [...new Set(words)]; // Remove duplicates
}

/**
 * Get custom words from database
 */
export async function getCustomWords(): Promise<string[]> {
  const customWords = await db.query.moderationWordLists.findMany({
    where: eq(schema.moderationWordLists.level, 'custom'),
  });
  return customWords.map(w => w.word);
}

/**
 * Add a custom word to the filter
 */
export async function addCustomWord(word: string, createdBy?: number): Promise<void> {
  await db.insert(schema.moderationWordLists).values({
    level: 'custom',
    word: word.toLowerCase().trim(),
    createdAt: new Date(),
    createdBy,
  });
}

/**
 * Remove a custom word from the filter
 */
export async function removeCustomWord(id: number): Promise<void> {
  await db.delete(schema.moderationWordLists)
    .where(eq(schema.moderationWordLists.id, id));
}

/**
 * Check content against word filter with fuzzy matching
 */
export async function checkWordFilter(
  content: string,
  level: WordFilterLevel
): Promise<WordFilterResult> {
  if (level === 'off') {
    return { matched: false, words: [], level };
  }

  const defaultWords = getWordsForLevel(level);
  const customWords = await getCustomWords();
  const allWords = [...defaultWords, ...customWords];

  const matchedWords: string[] = [];
  const normalizedContent = normalizeForMatching(content);

  for (const word of allWords) {
    // Check both normalized content and pattern matching
    const normalizedWord = normalizeForMatching(word);

    // Simple normalized check
    if (normalizedContent.includes(normalizedWord)) {
      matchedWords.push(word);
      continue;
    }

    // Regex pattern check for more complex evasions
    const pattern = generateWordPattern(word);
    if (pattern.test(content)) {
      matchedWords.push(word);
    }
  }

  return {
    matched: matchedWords.length > 0,
    words: [...new Set(matchedWords)], // Dedupe
    level,
  };
}

// ============================================
// Spam Detection Functions
// ============================================

/**
 * Check for external links in content
 */
export function checkForLinks(content: string): boolean {
  // Match URLs (http, https, www, or common TLDs)
  const urlPattern = /(?:https?:\/\/|www\.)[^\s]+|[^\s]+\.(com|org|net|io|co|me|info|biz|xyz)\b/i;
  return urlPattern.test(content);
}

/**
 * Check for duplicate comments from same user/session
 */
export async function checkForDuplicate(
  content: string,
  userId: number | null,
  sessionId: string,
  withinMinutes: number
): Promise<boolean> {
  const cutoffTime = new Date(Date.now() - withinMinutes * 60 * 1000);

  // Check for exact or very similar content
  const recentComments = await db.query.comments.findMany({
    where: and(
      userId
        ? eq(schema.comments.userId, userId)
        : eq(schema.comments.sessionId, sessionId),
      gte(schema.comments.createdAt, cutoffTime)
    ),
    columns: { content: true },
    limit: 20,
  });

  const normalizedNew = content.toLowerCase().trim();

  for (const comment of recentComments) {
    const normalizedExisting = comment.content.toLowerCase().trim();

    // Exact match
    if (normalizedNew === normalizedExisting) {
      return true;
    }

    // High similarity (simple check - same after removing spaces/punctuation)
    const cleanNew = normalizedNew.replace(/[\s\.,!?]+/g, '');
    const cleanExisting = normalizedExisting.replace(/[\s\.,!?]+/g, '');
    if (cleanNew === cleanExisting) {
      return true;
    }
  }

  return false;
}

/**
 * Check rate limit for user/session
 */
export async function checkRateLimit(
  userId: number | null,
  sessionId: string,
  maxPerHour: number
): Promise<{ limited: boolean; count: number }> {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

  const recentComments = await db.query.comments.findMany({
    where: and(
      userId
        ? eq(schema.comments.userId, userId)
        : eq(schema.comments.sessionId, sessionId),
      gte(schema.comments.createdAt, oneHourAgo)
    ),
    columns: { id: true },
  });

  return {
    limited: recentComments.length >= maxPerHour,
    count: recentComments.length,
  };
}

/**
 * Run all spam checks on content
 */
export async function checkForSpam(
  content: string,
  userId: number | null,
  sessionId: string,
  settings: ModerationSettings
): Promise<SpamCheckResult> {
  // Check links
  if (settings.linkBlockingEnabled && checkForLinks(content)) {
    return {
      isSpam: true,
      reason: 'link',
      details: 'Comment contains external links',
    };
  }

  // Check duplicates
  if (settings.duplicateDetectionEnabled) {
    const isDuplicate = await checkForDuplicate(
      content,
      userId,
      sessionId,
      settings.duplicateDetectionMinutes
    );
    if (isDuplicate) {
      return {
        isSpam: true,
        reason: 'duplicate',
        details: `Duplicate content detected within ${settings.duplicateDetectionMinutes} minutes`,
      };
    }
  }

  // Check rate limit
  if (settings.rateLimitEnabled) {
    const rateCheck = await checkRateLimit(userId, sessionId, settings.rateLimitPerHour);
    if (rateCheck.limited) {
      return {
        isSpam: true,
        reason: 'rate_limit',
        details: `Rate limit exceeded (${rateCheck.count}/${settings.rateLimitPerHour} comments this hour)`,
      };
    }
  }

  return { isSpam: false, reason: null };
}

// ============================================
// Combined Moderation Check
// ============================================

export interface ModerationCheckResult {
  shouldHide: boolean;
  shouldBlock: boolean;
  shouldFlag: boolean;
  hiddenReason: 'word_filter' | 'spam' | 'rate_limit' | 'duplicate' | 'link' | null;
  details: {
    wordFilter?: WordFilterResult;
    spam?: SpamCheckResult;
  };
}

/**
 * Run all pre-publish moderation checks (before saving comment)
 */
export async function runPrePublishChecks(
  content: string,
  userId: number | null,
  sessionId: string
): Promise<ModerationCheckResult> {
  const settings = await getModerationSettings();
  const result: ModerationCheckResult = {
    shouldHide: false,
    shouldBlock: false,
    shouldFlag: false,
    hiddenReason: null,
    details: {},
  };

  // Word filter check
  if (settings.wordFilterEnabled) {
    const wordResult = await checkWordFilter(content, settings.wordFilterLevel);
    result.details.wordFilter = wordResult;

    if (wordResult.matched) {
      switch (settings.wordFilterAction) {
        case 'block':
          result.shouldBlock = true;
          break;
        case 'hide':
          result.shouldHide = true;
          result.hiddenReason = 'word_filter';
          break;
        case 'flag':
          result.shouldFlag = true;
          break;
      }
    }
  }

  // Spam checks (only if not already blocked)
  if (!result.shouldBlock) {
    const spamResult = await checkForSpam(content, userId, sessionId, settings);
    result.details.spam = spamResult;

    if (spamResult.isSpam) {
      // Spam always uses the link blocking action setting for links
      // Rate limit and duplicate detection use hide behavior
      if (spamResult.reason === 'link') {
        switch (settings.linkBlockingAction) {
          case 'block':
            result.shouldBlock = true;
            break;
          case 'hide':
            result.shouldHide = true;
            result.hiddenReason = 'link';
            break;
          case 'flag':
            result.shouldFlag = true;
            break;
        }
      } else {
        // Rate limit and duplicate: auto-hide or block
        result.shouldBlock = true; // Block submission for rate limit/duplicate
        result.hiddenReason = spamResult.reason;
      }
    }
  }

  return result;
}

/**
 * Check if a comment should be auto-hidden based on AI safety result
 */
export async function shouldAutoHideForAI(
  safetyCategories: string[]
): Promise<boolean> {
  const settings = await getModerationSettings();

  if (!settings.autoHideAiFlagged) {
    return false;
  }

  // Check if any flagged category is in the auto-hide list
  return safetyCategories.some(cat => settings.autoHideCategories.includes(cat));
}
