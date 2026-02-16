/**
 * Clip Tag Mapper Service
 *
 * Maps ephemeral string tags (from JoyTag analysis) to formal taxonomy tags.
 * Supports exact, normalized, synonym, and fuzzy matching strategies.
 */

import { db, schema } from '../db/index.js';
import { eq, inArray, and, gte, lte } from 'drizzle-orm';

// Common synonyms for tag matching
const TAG_SYNONYMS: Record<string, string> = {
  'bj': 'blowjob',
  'blow job': 'blowjob',
  'dp': 'double penetration',
  'pov': 'point of view',
  'anal sex': 'anal',
  'vaginal sex': 'vaginal',
  'cowgirl position': 'cowgirl',
  'reverse cowgirl position': 'reverse cowgirl',
  'doggystyle': 'doggy style',
  'doggy': 'doggy style',
  'missionary position': 'missionary',
  'eye-contact': 'eye contact',
  'eyecontact': 'eye contact',
  'cum shot': 'cumshot',
  'cum-shot': 'cumshot',
  'facial cumshot': 'facial',
  'creampie': 'creampie',
  'cream pie': 'creampie',
  'hand job': 'handjob',
  'tit job': 'titjob',
  'foot job': 'footjob',
  'threesome': 'threesome',
  '3some': 'threesome',
  'foursome': 'foursome',
  '4some': 'foursome',
  'gangbang': 'gang bang',
  'gang-bang': 'gang bang',
  'ass': 'butt',
  'boobs': 'breasts',
  'tits': 'breasts',
  'titties': 'breasts',
  'cock': 'penis',
  'dick': 'penis',
  'pussy': 'vagina',
};

export type MatchType = 'exact' | 'normalized' | 'synonym' | 'fuzzy' | 'none';

export interface TagMatchResult {
  ephemeralTag: string;
  matchedTagId: number | null;
  matchedTagName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  matchType: MatchType;
  confidence: number;
}

export interface AutoLinkResult {
  linked: number;
  skipped: number;
  unmatched: string[];
  matches: TagMatchResult[];
}

interface TagWithCategory {
  id: number;
  name: string;
  categoryId: number;
  categoryName: string;
}

// Cache for tags (refreshed on demand)
let tagsCache: TagWithCategory[] | null = null;
let tagsCacheTime: number = 0;
const CACHE_TTL_MS = 60000; // 1 minute

/**
 * Normalize a tag string for comparison
 */
function normalizeTag(tag: string): string {
  return tag
    .toLowerCase()
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Calculate Levenshtein distance between two strings
 */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Calculate similarity score (0-1) between two strings
 */
function similarityScore(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  const distance = levenshteinDistance(a, b);
  return 1 - distance / maxLen;
}

/**
 * Get all tags with their categories from database (cached)
 */
async function getAllTagsWithCategories(forceRefresh = false): Promise<TagWithCategory[]> {
  const now = Date.now();

  if (!forceRefresh && tagsCache && (now - tagsCacheTime) < CACHE_TTL_MS) {
    return tagsCache;
  }

  const results = await db
    .select({
      id: schema.tags.id,
      name: schema.tags.name,
      categoryId: schema.tags.categoryId,
      categoryName: schema.tagCategories.name,
    })
    .from(schema.tags)
    .innerJoin(schema.tagCategories, eq(schema.tags.categoryId, schema.tagCategories.id));

  tagsCache = results;
  tagsCacheTime = now;

  return results;
}

/**
 * Clear the tags cache (call after adding new tags)
 */
export function clearTagsCache(): void {
  tagsCache = null;
  tagsCacheTime = 0;
}

/**
 * Find the best matching tag for an ephemeral tag string
 */
async function findBestMatch(
  ephemeralTag: string,
  allTags: TagWithCategory[],
  minFuzzyConfidence = 0.85
): Promise<TagMatchResult> {
  const normalized = normalizeTag(ephemeralTag);

  // 1. Exact match (case-insensitive)
  for (const tag of allTags) {
    if (tag.name.toLowerCase() === normalized) {
      return {
        ephemeralTag,
        matchedTagId: tag.id,
        matchedTagName: tag.name,
        categoryId: tag.categoryId,
        categoryName: tag.categoryName,
        matchType: 'exact',
        confidence: 1.0,
      };
    }
  }

  // 2. Normalized match (spaces/underscores removed)
  const normalizedNoSpaces = normalized.replace(/\s/g, '');
  for (const tag of allTags) {
    const tagNormalized = normalizeTag(tag.name).replace(/\s/g, '');
    if (tagNormalized === normalizedNoSpaces) {
      return {
        ephemeralTag,
        matchedTagId: tag.id,
        matchedTagName: tag.name,
        categoryId: tag.categoryId,
        categoryName: tag.categoryName,
        matchType: 'normalized',
        confidence: 0.95,
      };
    }
  }

  // 3. Synonym lookup
  const synonym = TAG_SYNONYMS[normalized];
  if (synonym) {
    for (const tag of allTags) {
      if (normalizeTag(tag.name) === synonym) {
        return {
          ephemeralTag,
          matchedTagId: tag.id,
          matchedTagName: tag.name,
          categoryId: tag.categoryId,
          categoryName: tag.categoryName,
          matchType: 'synonym',
          confidence: 0.9,
        };
      }
    }
  }

  // 4. Fuzzy match (Levenshtein)
  let bestMatch: TagWithCategory | null = null;
  let bestScore = 0;

  for (const tag of allTags) {
    const tagNormalized = normalizeTag(tag.name);
    const score = similarityScore(normalized, tagNormalized);

    if (score >= minFuzzyConfidence && score > bestScore) {
      bestScore = score;
      bestMatch = tag;
    }
  }

  if (bestMatch) {
    return {
      ephemeralTag,
      matchedTagId: bestMatch.id,
      matchedTagName: bestMatch.name,
      categoryId: bestMatch.categoryId,
      categoryName: bestMatch.categoryName,
      matchType: 'fuzzy',
      confidence: bestScore,
    };
  }

  // No match found
  return {
    ephemeralTag,
    matchedTagId: null,
    matchedTagName: null,
    categoryId: null,
    categoryName: null,
    matchType: 'none',
    confidence: 0,
  };
}

/**
 * Match an array of ephemeral tags to the formal taxonomy
 */
export async function matchEphemeralTagsToTaxonomy(
  ephemeralTags: string[],
  minFuzzyConfidence = 0.85
): Promise<TagMatchResult[]> {
  if (!ephemeralTags || ephemeralTags.length === 0) {
    return [];
  }

  const allTags = await getAllTagsWithCategories();
  const results: TagMatchResult[] = [];

  for (const tag of ephemeralTags) {
    const match = await findBestMatch(tag, allTags, minFuzzyConfidence);
    results.push(match);
  }

  return results;
}

/**
 * Auto-link ephemeral tags to formal tags for a specific clip
 */
export async function autoLinkClipTags(
  clipId: number,
  ephemeralTags: string[],
  options: {
    minConfidence?: number;
    overwrite?: boolean;
    source?: 'auto' | 'manual';
  } = {}
): Promise<AutoLinkResult> {
  const {
    minConfidence = 0.85,
    overwrite = false,
    source = 'auto'
  } = options;

  const result: AutoLinkResult = {
    linked: 0,
    skipped: 0,
    unmatched: [],
    matches: [],
  };

  if (!ephemeralTags || ephemeralTags.length === 0) {
    return result;
  }

  // Get existing clip tags if not overwriting
  let existingTagIds: Set<number> = new Set();
  if (!overwrite) {
    const existing = await db
      .select({ tagId: schema.digestClipTags.tagId })
      .from(schema.digestClipTags)
      .where(eq(schema.digestClipTags.clipId, clipId));

    existingTagIds = new Set(existing.map((e: { tagId: number }) => e.tagId));
  }

  // Match tags
  const matches = await matchEphemeralTagsToTaxonomy(ephemeralTags, minConfidence);
  result.matches = matches;

  // Insert matches
  for (const match of matches) {
    if (match.matchedTagId === null) {
      result.unmatched.push(match.ephemeralTag);
      continue;
    }

    // Skip if already linked
    if (existingTagIds.has(match.matchedTagId)) {
      result.skipped++;
      continue;
    }

    try {
      await db.insert(schema.digestClipTags).values({
        clipId,
        tagId: match.matchedTagId,
        source,
      }).onConflictDoNothing();

      result.linked++;
      existingTagIds.add(match.matchedTagId);
    } catch (err) {
      console.error(`Failed to link tag ${match.matchedTagId} to clip ${clipId}:`, err);
    }
  }

  return result;
}

/**
 * Auto-link tags for all clips in a digest (uses digestSelectedClips table)
 */
export async function autoLinkDigestClipTags(
  digestId: number,
  options: {
    minConfidence?: number;
    overwrite?: boolean;
  } = {}
): Promise<{
  totalClips: number;
  totalLinked: number;
  totalSkipped: number;
  allUnmatched: string[];
  perClip: Array<{ clipId: number; result: AutoLinkResult }>;
}> {
  // Get all clips for this digest
  const clips = await db.query.digestSelectedClips.findMany({
    where: eq(schema.digestSelectedClips.digestId, digestId),
  });

  const allUnmatched: Set<string> = new Set();
  const perClip: Array<{ clipId: number; result: AutoLinkResult }> = [];
  let totalLinked = 0;
  let totalSkipped = 0;

  for (const clip of clips) {
    const clipTags = clip.tags || [];
    const result = await autoLinkClipTags(clip.id, clipTags, options);

    perClip.push({ clipId: clip.id, result });
    totalLinked += result.linked;
    totalSkipped += result.skipped;

    for (const unmatched of result.unmatched) {
      allUnmatched.add(unmatched);
    }
  }

  return {
    totalClips: clips.length,
    totalLinked,
    totalSkipped,
    allUnmatched: Array.from(allUnmatched).sort(),
    perClip,
  };
}

/**
 * Auto-link tags for all video segments in a digest (uses videoSegments table - V2 pipeline)
 * This is what the Clips tab in the admin UI uses.
 */
export async function autoLinkDigestSegmentTags(
  digestId: number,
  options: {
    minConfidence?: number;
    overwrite?: boolean;
  } = {}
): Promise<{
  totalSegments: number;
  totalLinked: number;
  totalSkipped: number;
  allUnmatched: string[];
  perSegment: Array<{ segmentId: number; result: AutoLinkResult }>;
}> {
  // Get all segments for this digest from videoSegments table (V2 pipeline)
  const segments = await db.query.videoSegments.findMany({
    where: eq(schema.videoSegments.digestId, digestId),
  });

  const allUnmatched: Set<string> = new Set();
  const perSegment: Array<{ segmentId: number; result: AutoLinkResult }> = [];
  let totalLinked = 0;
  let totalSkipped = 0;

  for (const segment of segments) {
    const segmentTags = segment.tags || [];
    // Use segment.id as clipId in digestClipTags (reusing the same junction table)
    const result = await autoLinkClipTags(segment.id, segmentTags, options);

    perSegment.push({ segmentId: segment.id, result });
    totalLinked += result.linked;
    totalSkipped += result.skipped;

    for (const unmatched of result.unmatched) {
      allUnmatched.add(unmatched);
    }
  }

  return {
    totalSegments: segments.length,
    totalLinked,
    totalSkipped,
    allUnmatched: Array.from(allUnmatched).sort(),
    perSegment,
  };
}

/**
 * Get formal tags for a clip (with category info)
 */
export async function getClipFormalTags(clipId: number): Promise<Array<{
  id: number;
  tagId: number;
  tagName: string;
  categoryId: number;
  categoryName: string;
  source: string;
  createdAt: Date | null;
}>> {
  const results = await db
    .select({
      id: schema.digestClipTags.id,
      tagId: schema.digestClipTags.tagId,
      tagName: schema.tags.name,
      categoryId: schema.tags.categoryId,
      categoryName: schema.tagCategories.name,
      source: schema.digestClipTags.source,
      createdAt: schema.digestClipTags.createdAt,
    })
    .from(schema.digestClipTags)
    .innerJoin(schema.tags, eq(schema.digestClipTags.tagId, schema.tags.id))
    .innerJoin(schema.tagCategories, eq(schema.tags.categoryId, schema.tagCategories.id))
    .where(eq(schema.digestClipTags.clipId, clipId));

  return results;
}

/**
 * Get formal tags for multiple clips (batched for efficiency)
 */
export async function getClipsFormalTags(clipIds: number[]): Promise<Map<number, Array<{
  id: number;
  tagId: number;
  tagName: string;
  categoryId: number;
  categoryName: string;
  source: string;
}>>> {
  if (clipIds.length === 0) {
    return new Map();
  }

  const results = await db
    .select({
      clipId: schema.digestClipTags.clipId,
      id: schema.digestClipTags.id,
      tagId: schema.digestClipTags.tagId,
      tagName: schema.tags.name,
      categoryId: schema.tags.categoryId,
      categoryName: schema.tagCategories.name,
      source: schema.digestClipTags.source,
    })
    .from(schema.digestClipTags)
    .innerJoin(schema.tags, eq(schema.digestClipTags.tagId, schema.tags.id))
    .innerJoin(schema.tagCategories, eq(schema.tags.categoryId, schema.tagCategories.id))
    .where(inArray(schema.digestClipTags.clipId, clipIds));

  // Group by clipId
  const map = new Map<number, Array<{
    id: number;
    tagId: number;
    tagName: string;
    categoryId: number;
    categoryName: string;
    source: string;
  }>>();

  for (const row of results) {
    if (!map.has(row.clipId)) {
      map.set(row.clipId, []);
    }
    map.get(row.clipId)!.push({
      id: row.id,
      tagId: row.tagId,
      tagName: row.tagName,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      source: row.source,
    });
  }

  return map;
}

/**
 * Derive tags from videoTagTimeline for a specific time range.
 * Used for scene tag derivation when scenes are extracted.
 */
export async function deriveTagsFromTimeline(
  digestId: number,
  videoId: number,
  startTime: number,
  endTime: number
): Promise<{ tags: string[]; dominantPosition: string | null }> {
  // Query timeline entries within the time range
  const timelineEntries = await db
    .select()
    .from(schema.videoTagTimeline)
    .where(
      and(
        eq(schema.videoTagTimeline.digestId, digestId),
        eq(schema.videoTagTimeline.videoId, videoId),
        gte(schema.videoTagTimeline.timestamp, startTime),
        lte(schema.videoTagTimeline.timestamp, endTime)
      )
    );

  if (timelineEntries.length === 0) {
    return { tags: [], dominantPosition: null };
  }

  // Aggregate tags with frequency counting
  const tagFrequency = new Map<string, number>();
  const positionFrequency = new Map<string, number>();

  for (const entry of timelineEntries) {
    // Count tag frequencies
    if (entry.tags && Array.isArray(entry.tags)) {
      for (const tagEntry of entry.tags) {
        // tagEntry can be string or { tag: string, confidence: number }
        const tagName = typeof tagEntry === 'string' ? tagEntry : tagEntry.tag;
        if (tagName) {
          tagFrequency.set(tagName, (tagFrequency.get(tagName) || 0) + 1);
        }
      }
    }

    // Track dominant position frequency
    if (entry.dominantPosition) {
      positionFrequency.set(
        entry.dominantPosition,
        (positionFrequency.get(entry.dominantPosition) || 0) + 1
      );
    }
  }

  // Sort tags by frequency and take top 15
  const sortedTags = Array.from(tagFrequency.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([tag]) => tag);

  // Find most common position
  let dominantPosition: string | null = null;
  let maxPositionCount = 0;
  for (const [position, count] of positionFrequency.entries()) {
    if (count > maxPositionCount) {
      maxPositionCount = count;
      dominantPosition = position;
    }
  }

  return { tags: sortedTags, dominantPosition };
}

/**
 * Match ephemeral tag strings to formal taxonomy tag IDs.
 * Returns array of matched tag IDs for insertion into publicMediaTags.
 */
export async function matchTagsToFormalTaxonomy(
  ephemeralTags: string[],
  minConfidence = 0.8
): Promise<Array<{ tagId: number; tagName: string; categoryName: string }>> {
  if (!ephemeralTags || ephemeralTags.length === 0) {
    return [];
  }

  // Use existing matching function
  const matches = await matchEphemeralTagsToTaxonomy(ephemeralTags, minConfidence);

  // Filter to only matched tags and deduplicate by tagId
  const seen = new Set<number>();
  const results: Array<{ tagId: number; tagName: string; categoryName: string }> = [];

  for (const match of matches) {
    if (match.matchedTagId && !seen.has(match.matchedTagId)) {
      seen.add(match.matchedTagId);
      results.push({
        tagId: match.matchedTagId,
        tagName: match.matchedTagName!,
        categoryName: match.categoryName!,
      });
    }
  }

  return results;
}
