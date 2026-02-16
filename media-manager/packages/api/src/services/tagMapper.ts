/**
 * Tag Mapper Service
 *
 * Maps digest-generated tags to the existing tag system using fuzzy matching
 * and synonym support. Creates video_tags entries for matches and
 * digest_suggested_tags entries for unmatched high-confidence tags.
 */

import { db, schema } from '../db/index.js';
import { eq, and, sql } from 'drizzle-orm';
import type { DigestTag } from '../db/schema.js';

// Minimum confidence (0-1) to auto-link a tag
const AUTO_LINK_THRESHOLD = 0.7;

// Minimum confidence (0-1) to suggest an unmatched tag for review
const SUGGEST_THRESHOLD = 0.6;

// Minimum fuzzy match score (0-1) to consider a match
const FUZZY_MATCH_THRESHOLD = 0.6;

/**
 * Synonym mappings for common terms.
 * Key is the canonical form, values are alternative spellings/terms.
 */
const TAG_SYNONYMS: Record<string, string[]> = {
  // Positions
  'doggy style': ['doggy', 'doggystyle', 'from behind', 'rear entry'],
  'missionary': ['mish', 'face to face', 'missionary position'],
  'cowgirl': ['girl on top', 'riding', 'woman on top'],
  'reverse cowgirl': ['reverse cow', 'reverse riding', 'reverse'],
  'prone bone': ['prone', 'flat doggy', 'face down'],
  'standing': ['stand and carry', 'standing sex'],
  'side by side': ['spooning', 'spoon', 'sideways'],
  '69': ['sixty nine', 'sixtynine'],

  // Oral
  'blowjob': ['bj', 'oral', 'head', 'fellatio', 'sucking'],
  'cunnilingus': ['eating out', 'pussy licking', 'going down'],
  'deepthroat': ['deep throat', 'throating', 'throat fuck'],
  'facefuck': ['face fuck', 'face fucking', 'throat fuck'],

  // Other acts
  'handjob': ['hand job', 'hj', 'jerking'],
  'titfuck': ['tit fuck', 'titty fuck', 'paizuri', 'boobjob'],
  'footjob': ['foot job', 'feet'],
  'anal': ['anal sex', 'butt sex', 'backdoor'],
  'double penetration': ['dp', 'double pen'],
  'gangbang': ['gang bang', 'gb'],
  'threesome': ['3some', 'three way', 'threeway', 'mff', 'mmf'],
  'foursome': ['4some', 'four way'],
  'creampie': ['cream pie', 'internal cum', 'cum inside'],
  'facial': ['cum on face', 'face cum'],
  'cumshot': ['cum shot', 'money shot'],

  // Settings
  'bedroom': ['bed', 'bed room'],
  'living room': ['livingroom', 'lounge', 'couch'],
  'bathroom': ['shower', 'bath', 'bathtub'],
  'kitchen': ['counter', 'kitchen counter'],
  'outdoors': ['outdoor', 'outside', 'public'],
  'pool': ['poolside', 'swimming pool'],
  'office': ['desk', 'workplace'],
  'hotel': ['hotel room', 'motel'],

  // Intensity
  'soft': ['gentle', 'sensual', 'slow', 'romantic'],
  'moderate': ['normal', 'standard', 'regular'],
  'intense': ['hard', 'rough', 'fast', 'aggressive', 'pounding'],

  // Body types / features
  'blonde': ['blond'],
  'brunette': ['brown hair'],
  'redhead': ['red hair', 'ginger'],
  'tattoo': ['tattooed', 'tattoos', 'inked'],
  'piercing': ['piercings', 'pierced'],
  'big tits': ['large breasts', 'big boobs', 'busty'],
  'small tits': ['small breasts', 'petite', 'flat'],
  'big ass': ['big butt', 'thick', 'pawg'],
  'milf': ['mature', 'mom'],
  'teen': ['young', '18+', 'barely legal'],
};

// Build reverse lookup: synonym → canonical form
const SYNONYM_TO_CANONICAL = new Map<string, string>();
for (const [canonical, synonyms] of Object.entries(TAG_SYNONYMS)) {
  SYNONYM_TO_CANONICAL.set(canonical.toLowerCase(), canonical);
  for (const syn of synonyms) {
    SYNONYM_TO_CANONICAL.set(syn.toLowerCase(), canonical);
  }
}

export interface TagMapping {
  digestTag: DigestTag;
  matchedTagId?: number;
  matchedTagName?: string;
  matchedCategoryName?: string;
  matchScore: number;
  action: 'linked' | 'suggested' | 'skipped';
}

/**
 * Normalize a tag value for comparison.
 * Converts to lowercase, removes punctuation, trims whitespace.
 */
function normalizeTagValue(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Get the canonical form of a tag value using synonyms.
 */
function getCanonicalForm(value: string): string {
  const normalized = normalizeTagValue(value);
  return SYNONYM_TO_CANONICAL.get(normalized) || value;
}

/**
 * Calculate Levenshtein distance between two strings.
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
 * Calculate fuzzy match score between two strings (0-1).
 */
function fuzzyMatchScore(a: string, b: string): number {
  const normA = normalizeTagValue(a);
  const normB = normalizeTagValue(b);

  if (normA === normB) return 1.0;

  // Check if one is a substring of the other
  if (normA.includes(normB) || normB.includes(normA)) {
    return 0.9;
  }

  // Check canonical forms
  const canonA = getCanonicalForm(a);
  const canonB = getCanonicalForm(b);
  if (normalizeTagValue(canonA) === normalizeTagValue(canonB)) {
    return 0.95;
  }

  // Levenshtein-based similarity
  const maxLen = Math.max(normA.length, normB.length);
  if (maxLen === 0) return 1.0;

  const distance = levenshteinDistance(normA, normB);
  return 1 - distance / maxLen;
}

/**
 * Find a matching tag in the database.
 */
async function findMatchingTag(
  category: string,
  value: string
): Promise<{ tagId: number; tagName: string; categoryName: string; score: number } | null> {
  // First, find the category
  const categoryRecord = await db.query.tagCategories.findFirst({
    where: sql`LOWER(${schema.tagCategories.name}) = LOWER(${category})`,
  });

  if (!categoryRecord) {
    // Try fuzzy matching on category
    const allCategories = await db.query.tagCategories.findMany();
    for (const cat of allCategories) {
      if (fuzzyMatchScore(cat.name, category) >= FUZZY_MATCH_THRESHOLD) {
        // Found a matching category, search for tags
        const tagsInCategory = await db.query.tags.findMany({
          where: eq(schema.tags.categoryId, cat.id),
        });

        for (const tag of tagsInCategory) {
          const score = fuzzyMatchScore(tag.name, value);
          if (score >= FUZZY_MATCH_THRESHOLD) {
            return { tagId: tag.id, tagName: tag.name, categoryName: cat.name, score };
          }
        }
      }
    }
    return null;
  }

  // Search for tags in this category
  const tagsInCategory = await db.query.tags.findMany({
    where: eq(schema.tags.categoryId, categoryRecord.id),
  });

  let bestMatch: { tagId: number; tagName: string; categoryName: string; score: number } | null = null;

  for (const tag of tagsInCategory) {
    const score = fuzzyMatchScore(tag.name, value);
    if (score >= FUZZY_MATCH_THRESHOLD) {
      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { tagId: tag.id, tagName: tag.name, categoryName: categoryRecord.name, score };
      }
    }
  }

  return bestMatch;
}

/**
 * Map digest tags to existing tags in the system.
 * Creates video_tags entries for matches and digest_suggested_tags for unmatched.
 */
export async function mapDigestTags(
  digestId: number,
  videoId: number,
  digestTags: DigestTag[]
): Promise<TagMapping[]> {
  const mappings: TagMapping[] = [];

  for (const tag of digestTags) {
    // Skip tags with very low confidence
    if (tag.confidence < SUGGEST_THRESHOLD) {
      mappings.push({
        digestTag: tag,
        matchScore: 0,
        action: 'skipped',
      });
      continue;
    }

    // Try to find a matching tag
    const match = await findMatchingTag(tag.category, tag.value);

    if (match && match.score >= FUZZY_MATCH_THRESHOLD && tag.confidence >= AUTO_LINK_THRESHOLD) {
      // High confidence match - auto-link
      try {
        await db.insert(schema.videoTags).values({
          videoId,
          tagId: match.tagId,
          confidence: Math.round(tag.confidence * 100),
          source: 'digest',
          digestId,
          createdAt: new Date(),
        }).onConflictDoNothing(); // Ignore if already linked

        mappings.push({
          digestTag: tag,
          matchedTagId: match.tagId,
          matchedTagName: match.tagName,
          matchedCategoryName: match.categoryName,
          matchScore: match.score,
          action: 'linked',
        });
      } catch (err) {
        console.error(`[TagMapper] Failed to link tag ${tag.category}:${tag.value}:`, err);
        mappings.push({
          digestTag: tag,
          matchScore: match.score,
          action: 'skipped',
        });
      }
    } else if (tag.confidence >= SUGGEST_THRESHOLD) {
      // No match or low match score - suggest for review
      try {
        await db.insert(schema.digestSuggestedTags).values({
          digestId,
          videoId,
          suggestedCategory: tag.category,
          suggestedValue: tag.value,
          confidence: Math.round(tag.confidence * 100),
          status: 'pending',
          createdAt: new Date(),
        });

        mappings.push({
          digestTag: tag,
          matchedTagId: match?.tagId,
          matchedTagName: match?.tagName,
          matchedCategoryName: match?.categoryName,
          matchScore: match?.score ?? 0,
          action: 'suggested',
        });
      } catch (err) {
        console.error(`[TagMapper] Failed to suggest tag ${tag.category}:${tag.value}:`, err);
        mappings.push({
          digestTag: tag,
          matchScore: 0,
          action: 'skipped',
        });
      }
    } else {
      mappings.push({
        digestTag: tag,
        matchScore: match?.score ?? 0,
        action: 'skipped',
      });
    }
  }

  return mappings;
}

/**
 * Approve a suggested tag by creating a new tag and linking it.
 */
export async function approveSuggestedTag(
  suggestedTagId: number,
  approvedBy: number
): Promise<{ tagId: number; videoTagId: number }> {
  const suggested = await db.query.digestSuggestedTags.findFirst({
    where: eq(schema.digestSuggestedTags.id, suggestedTagId),
  });

  if (!suggested || suggested.status !== 'pending') {
    throw new Error('Suggested tag not found or already processed');
  }

  // Find or create the category
  let category = await db.query.tagCategories.findFirst({
    where: sql`LOWER(${schema.tagCategories.name}) = LOWER(${suggested.suggestedCategory})`,
  });

  if (!category) {
    const [newCategory] = await db.insert(schema.tagCategories).values({
      name: suggested.suggestedCategory,
      displayOrder: 999,
      createdAt: new Date(),
    }).returning();
    category = newCategory;
  }

  // Create the new tag
  const [newTag] = await db.insert(schema.tags).values({
    categoryId: category.id,
    name: suggested.suggestedValue,
    displayOrder: 999,
    createdAt: new Date(),
  }).returning();

  // Link the video to the new tag
  const [videoTag] = await db.insert(schema.videoTags).values({
    videoId: suggested.videoId,
    tagId: newTag.id,
    confidence: suggested.confidence,
    source: 'digest',
    digestId: suggested.digestId,
    createdAt: new Date(),
  }).returning();

  // Update the suggested tag status
  await db.update(schema.digestSuggestedTags)
    .set({
      status: 'approved',
      mappedTagId: newTag.id,
      reviewedBy: approvedBy,
      reviewedAt: new Date(),
    })
    .where(eq(schema.digestSuggestedTags.id, suggestedTagId));

  return { tagId: newTag.id, videoTagId: videoTag.id };
}

/**
 * Map a suggested tag to an existing tag.
 */
export async function mapSuggestedTagToExisting(
  suggestedTagId: number,
  existingTagId: number,
  approvedBy: number
): Promise<{ videoTagId: number }> {
  const suggested = await db.query.digestSuggestedTags.findFirst({
    where: eq(schema.digestSuggestedTags.id, suggestedTagId),
  });

  if (!suggested || suggested.status !== 'pending') {
    throw new Error('Suggested tag not found or already processed');
  }

  // Verify the existing tag exists
  const existingTag = await db.query.tags.findFirst({
    where: eq(schema.tags.id, existingTagId),
  });

  if (!existingTag) {
    throw new Error('Existing tag not found');
  }

  // Link the video to the existing tag
  const [videoTag] = await db.insert(schema.videoTags).values({
    videoId: suggested.videoId,
    tagId: existingTagId,
    confidence: suggested.confidence,
    source: 'digest',
    digestId: suggested.digestId,
    createdAt: new Date(),
  }).onConflictDoNothing().returning();

  // Update the suggested tag status
  await db.update(schema.digestSuggestedTags)
    .set({
      status: 'mapped',
      mappedTagId: existingTagId,
      reviewedBy: approvedBy,
      reviewedAt: new Date(),
    })
    .where(eq(schema.digestSuggestedTags.id, suggestedTagId));

  return { videoTagId: videoTag?.id ?? 0 };
}

/**
 * Reject a suggested tag.
 */
export async function rejectSuggestedTag(
  suggestedTagId: number,
  rejectedBy: number
): Promise<void> {
  await db.update(schema.digestSuggestedTags)
    .set({
      status: 'rejected',
      reviewedBy: rejectedBy,
      reviewedAt: new Date(),
    })
    .where(eq(schema.digestSuggestedTags.id, suggestedTagId));
}
