/**
 * Performer Name Linker Service
 *
 * Links performer names parsed from video filenames to detected faces
 * during digest processing. Uses gender-based inference for dual-performer scenes.
 */

import { db, schema } from '../db/index.js';
import { eq, and } from 'drizzle-orm';

// Will be exported from faces.ts
import { generateSlug, createPerformerTag } from '../routes/faces.js';

// ===========================================
// Types
// ===========================================

export interface DetectedFaceInfo {
  embedding: number[];
  gender: 0 | 1;  // 0=female, 1=male
  age: number;
  detectionScore: number;
  frameIndex: number;
  faceIndex: number;
  bbox: [number, number, number, number];
  cropPath: string;
  framePath: string;
  timestamp: number;
}

export interface PerformerLinkResult {
  faceIndex: number;
  frameIndex: number;
  performerId: number | null;
  performerName: string | null;
  matchConfidence: number | null;
  matchSource: 'filename_gender' | 'filename_single' | 'centroid' | 'unmatched';
  needsReview: boolean;
}

interface ParsedPerformerInfo {
  name: string;
  existingPerformerId: number | null;
  inferredGender: 0 | 1 | null;
  genderSource: 'database' | 'pattern' | 'unknown';
}

interface GenderInference {
  gender: 0 | 1 | null;
  confidence: 'high' | 'medium' | 'low';
  source: 'database' | 'pattern' | 'unknown';
}

// ===========================================
// Constants
// ===========================================

const MIN_DETECTION_SCORE = 0.7;
const HIGH_CONFIDENCE = 0.90;
const MODERATE_CONFIDENCE = 0.85;

// Common male performer names in the industry
// These patterns help with gender inference when no database record exists
const MALE_NAME_PATTERNS = [
  /^johnny\b/i,
  /^manuel\b/i,
  /^jordi\b/i,
  /^xander\b/i,
  /^ramon\b/i,
  /^mick\b/i,
  /^keiran\b/i,
  /^danny\b/i,
  /^ryan\b/i,
  /^markus\b/i,
  /^bruce\b/i,
  /^seth\b/i,
  /^chris\b/i,
  /^mike\b/i,
  /^small\s*hands/i,
  /^isiah\b/i,
  /^jmac\b/i,
  /^jason\b/i,
  /^tyler\b/i,
  /^alex\s+jones\b/i,  // Common male performer name
  /^charles\b/i,
  /^will\b/i,
  /^scott\b/i,
  /^oliver\b/i,
  /^jake\b/i,
  /^chad\b/i,
  /^ricky\b/i,
  /^bambino\b/i,
  /^van\s+wylde\b/i,
  /^zac\b/i,
  /^lucas\b/i,
];

// Words that indicate invalid performer names
const INVALID_NAME_WORDS = [
  'various', 'unknown', 'multiple', 'compilation', 'pov', 'amateur',
  'homemade', 'leaked', 'preview', 'trailer', 'teaser', 'sample',
];

// ===========================================
// Name Parsing
// ===========================================

/**
 * Parse performer field into individual names.
 * Handles formats like:
 * - "Reislin, Johnny Sins"
 * - "Performer1 & Performer2"
 * - "Single Name"
 */
export function parsePerformerNames(performerField: string | null): string[] {
  if (!performerField || performerField.trim().length === 0) {
    return [];
  }

  // Split by common separators: comma, ampersand, "and", "with", "x" (as separator)
  const names = performerField
    .split(/[,&]|\s+and\s+|\s+with\s+|\s+x\s+/i)
    .map(n => n.trim())
    .filter(n => n.length > 0);

  // Validate each name
  return names.filter(name => isValidPerformerName(name));
}

/**
 * Validate that a string looks like a performer name.
 */
function isValidPerformerName(name: string): boolean {
  // Must be at least 2 characters
  if (name.length < 2) return false;

  // Must contain at least one letter
  if (!/[a-zA-Z]/.test(name)) return false;

  // Must not be all numbers
  if (/^\d+$/.test(name)) return false;

  // Must not be a known invalid word
  const lowerName = name.toLowerCase();
  if (INVALID_NAME_WORDS.some(word => lowerName === word)) return false;

  // Must not start with common metadata patterns
  if (/^\d{2,4}p$/i.test(name)) return false;  // Resolution like "1080p"
  if (/^\[.*\]$/.test(name)) return false;  // Bracketed metadata
  if (/^(hd|sd|4k|uhd)$/i.test(name)) return false;  // Quality indicators

  return true;
}

// ===========================================
// Gender Inference
// ===========================================

/**
 * Infer gender from a performer name.
 * Priority: database lookup > name pattern matching > unknown
 */
export async function inferGenderFromName(name: string): Promise<GenderInference> {
  // 1. Check if performer already exists in database with known gender
  const existing = await db.query.performers.findFirst({
    where: eq(schema.performers.name, name),
    columns: { gender: true },
  });

  if (existing && existing.gender !== null) {
    return { gender: existing.gender as 0 | 1, confidence: 'high', source: 'database' };
  }

  // 2. Check for common male name patterns
  for (const pattern of MALE_NAME_PATTERNS) {
    if (pattern.test(name)) {
      return { gender: 1, confidence: 'medium', source: 'pattern' };
    }
  }

  // 3. Unknown - don't assume
  return { gender: null, confidence: 'low', source: 'unknown' };
}

/**
 * Look up a performer by name and get their info including inferred gender.
 */
async function getPerformerInfo(name: string): Promise<ParsedPerformerInfo> {
  const existing = await db.query.performers.findFirst({
    where: eq(schema.performers.name, name),
    columns: { id: true, gender: true },
  });

  const genderInference = await inferGenderFromName(name);

  return {
    name,
    existingPerformerId: existing?.id ?? null,
    inferredGender: existing?.gender as 0 | 1 | null ?? genderInference.gender,
    genderSource: existing ? 'database' : genderInference.source,
  };
}

// ===========================================
// Performer Creation
// ===========================================

/**
 * Get existing performer or create a new one from filename.
 * Only creates when we have confidence in the name and gender.
 */
export async function getOrCreatePerformerFromFilename(
  name: string,
  detectedGender: 0 | 1 | null
): Promise<{ performerId: number; isNew: boolean }> {
  // Check for existing performer
  const existing = await db.query.performers.findFirst({
    where: eq(schema.performers.name, name),
    columns: { id: true, gender: true },
  });

  if (existing) {
    // Update gender if we have detection data and performer has no gender
    if (existing.gender === null && detectedGender !== null) {
      await db.update(schema.performers)
        .set({ gender: detectedGender, updatedAt: new Date() })
        .where(eq(schema.performers.id, existing.id));
    }
    return { performerId: existing.id, isNew: false };
  }

  // Create new performer
  const slug = generateSlug(name);
  const tagId = await createPerformerTag(name);

  const [newPerformer] = await db.insert(schema.performers).values({
    name,
    slug,
    gender: detectedGender,
    faceCount: 0,
    videoCount: 0,
    tagId,
    isPublic: true,
  }).returning();

  console.log(`[PerformerNameLinker] Created new performer: ${name} (id=${newPerformer.id}, gender=${detectedGender})`);

  return { performerId: newPerformer.id, isNew: true };
}

// ===========================================
// Single Performer Linking
// ===========================================

/**
 * Link faces to a single performer from filename.
 */
export async function linkSinglePerformer(
  performerName: string,
  detectedFaces: DetectedFaceInfo[]
): Promise<PerformerLinkResult[]> {
  const results: PerformerLinkResult[] = [];

  // Filter to high-quality faces only
  const qualityFaces = detectedFaces.filter(f => f.detectionScore >= MIN_DETECTION_SCORE);

  if (qualityFaces.length === 0) {
    console.log(`[PerformerNameLinker] No quality faces for single performer ${performerName}`);
    return detectedFaces.map(f => ({
      faceIndex: f.faceIndex,
      frameIndex: f.frameIndex,
      performerId: null,
      performerName: null,
      matchConfidence: null,
      matchSource: 'unmatched' as const,
      needsReview: true,
    }));
  }

  // Find dominant gender across quality faces
  const genderCounts = { 0: 0, 1: 0 };
  qualityFaces.forEach(f => genderCounts[f.gender]++);
  const dominantGender = genderCounts[0] >= genderCounts[1] ? 0 : 1;

  // Get performer info
  const performerInfo = await getPerformerInfo(performerName);

  // Determine which faces to assign
  let facesToAssign: DetectedFaceInfo[];
  let confidence: number;

  if (performerInfo.existingPerformerId !== null && performerInfo.inferredGender !== null) {
    // Existing performer with known gender - only assign matching faces
    facesToAssign = qualityFaces.filter(f => f.gender === performerInfo.inferredGender);
    confidence = HIGH_CONFIDENCE;
  } else {
    // New performer or unknown gender - assign dominant gender faces
    facesToAssign = qualityFaces.filter(f => f.gender === dominantGender);
    confidence = MODERATE_CONFIDENCE;
  }

  if (facesToAssign.length === 0) {
    console.log(`[PerformerNameLinker] No matching gender faces for ${performerName}`);
    return detectedFaces.map(f => ({
      faceIndex: f.faceIndex,
      frameIndex: f.frameIndex,
      performerId: null,
      performerName: null,
      matchConfidence: null,
      matchSource: 'unmatched' as const,
      needsReview: true,
    }));
  }

  // Get or create performer
  const { performerId, isNew } = await getOrCreatePerformerFromFilename(
    performerName,
    dominantGender
  );

  // Create results
  for (const face of detectedFaces) {
    const shouldAssign = facesToAssign.some(
      f => f.faceIndex === face.faceIndex && f.frameIndex === face.frameIndex
    );

    if (shouldAssign) {
      results.push({
        faceIndex: face.faceIndex,
        frameIndex: face.frameIndex,
        performerId,
        performerName,
        matchConfidence: confidence,
        matchSource: 'filename_single',
        needsReview: isNew,  // Review new performers
      });
    } else {
      results.push({
        faceIndex: face.faceIndex,
        frameIndex: face.frameIndex,
        performerId: null,
        performerName: null,
        matchConfidence: null,
        matchSource: 'unmatched',
        needsReview: face.detectionScore >= MIN_DETECTION_SCORE,  // Review quality faces that weren't assigned
      });
    }
  }

  console.log(`[PerformerNameLinker] Single performer ${performerName}: assigned ${facesToAssign.length}/${detectedFaces.length} faces`);

  return results;
}

// ===========================================
// Dual Performer Linking
// ===========================================

/**
 * Link faces to two performers using gender-based inference.
 */
export async function linkDualPerformers(
  performerNames: [string, string],
  detectedFaces: DetectedFaceInfo[]
): Promise<PerformerLinkResult[]> {
  const results: PerformerLinkResult[] = [];

  // Get performer info for both
  const [performer1, performer2] = await Promise.all([
    getPerformerInfo(performerNames[0]),
    getPerformerInfo(performerNames[1]),
  ]);

  // Find female and male performers
  let femalePerformer: ParsedPerformerInfo | null = null;
  let malePerformer: ParsedPerformerInfo | null = null;

  if (performer1.inferredGender === 0 && performer2.inferredGender === 1) {
    femalePerformer = performer1;
    malePerformer = performer2;
  } else if (performer1.inferredGender === 1 && performer2.inferredGender === 0) {
    femalePerformer = performer2;
    malePerformer = performer1;
  } else if (performer1.inferredGender === 0 && performer2.inferredGender === null) {
    // One is female, other unknown - assume unknown is male
    femalePerformer = performer1;
    malePerformer = performer2;
  } else if (performer1.inferredGender === null && performer2.inferredGender === 0) {
    femalePerformer = performer2;
    malePerformer = performer1;
  } else if (performer1.inferredGender === 1 && performer2.inferredGender === null) {
    // One is male, other unknown - assume unknown is female
    malePerformer = performer1;
    femalePerformer = performer2;
  } else if (performer1.inferredGender === null && performer2.inferredGender === 1) {
    malePerformer = performer2;
    femalePerformer = performer1;
  }

  // If we couldn't determine clear gender assignment, flag for review
  if (!femalePerformer || !malePerformer) {
    console.log(`[PerformerNameLinker] Could not determine genders for dual performers: ${performerNames.join(', ')}`);
    return detectedFaces.map(f => ({
      faceIndex: f.faceIndex,
      frameIndex: f.frameIndex,
      performerId: null,
      performerName: null,
      matchConfidence: null,
      matchSource: 'unmatched' as const,
      needsReview: f.detectionScore >= MIN_DETECTION_SCORE,
    }));
  }

  // Filter to quality faces
  const qualityFaces = detectedFaces.filter(f => f.detectionScore >= MIN_DETECTION_SCORE);

  // Get or create both performers
  const [femaleResult, maleResult] = await Promise.all([
    getOrCreatePerformerFromFilename(femalePerformer.name, 0),
    getOrCreatePerformerFromFilename(malePerformer.name, 1),
  ]);

  // Assign faces based on gender
  for (const face of detectedFaces) {
    const isQuality = face.detectionScore >= MIN_DETECTION_SCORE;

    if (!isQuality) {
      results.push({
        faceIndex: face.faceIndex,
        frameIndex: face.frameIndex,
        performerId: null,
        performerName: null,
        matchConfidence: null,
        matchSource: 'unmatched',
        needsReview: false,
      });
      continue;
    }

    if (face.gender === 0) {
      // Female face -> female performer
      results.push({
        faceIndex: face.faceIndex,
        frameIndex: face.frameIndex,
        performerId: femaleResult.performerId,
        performerName: femalePerformer.name,
        matchConfidence: HIGH_CONFIDENCE,
        matchSource: 'filename_gender',
        needsReview: femaleResult.isNew,
      });
    } else {
      // Male face -> male performer
      results.push({
        faceIndex: face.faceIndex,
        frameIndex: face.frameIndex,
        performerId: maleResult.performerId,
        performerName: malePerformer.name,
        matchConfidence: HIGH_CONFIDENCE,
        matchSource: 'filename_gender',
        needsReview: maleResult.isNew,
      });
    }
  }

  const femaleCount = results.filter(r => r.performerName === femalePerformer!.name).length;
  const maleCount = results.filter(r => r.performerName === malePerformer!.name).length;
  console.log(`[PerformerNameLinker] Dual performers: ${femalePerformer.name}=${femaleCount}, ${malePerformer.name}=${maleCount}`);

  return results;
}

// ===========================================
// Main Linking Function
// ===========================================

/**
 * Main entry point for linking performer names to detected faces.
 * Returns null if no linking should be attempted (use centroid matching instead).
 */
export async function linkPerformerNamesToFaces(
  performerField: string | null,
  detectedFaces: DetectedFaceInfo[]
): Promise<PerformerLinkResult[] | null> {
  // Parse performer names
  const names = parsePerformerNames(performerField);

  if (names.length === 0) {
    console.log('[PerformerNameLinker] No performer names parsed, using centroid matching');
    return null;
  }

  if (names.length === 1) {
    console.log(`[PerformerNameLinker] Single performer detected: ${names[0]}`);
    return linkSinglePerformer(names[0], detectedFaces);
  }

  if (names.length === 2) {
    console.log(`[PerformerNameLinker] Dual performers detected: ${names.join(', ')}`);
    return linkDualPerformers(names as [string, string], detectedFaces);
  }

  // 3+ performers - too complex for automatic assignment
  console.log(`[PerformerNameLinker] ${names.length} performers detected, skipping auto-assignment`);
  return null;
}

// ===========================================
// Performer Verification
// ===========================================

interface VerifiedPerformer {
  name: string;
  performerId: number;
  exactMatch: boolean;
}

interface UnverifiedPerformer {
  name: string;
  suggestions: Array<{ id: number; name: string; similarity: number }>;
}

/**
 * Verify parsed performer names against database
 * Returns matching performers and suggestions for unknown names
 */
export async function verifyParsedPerformers(names: string[]): Promise<{
  verified: VerifiedPerformer[];
  unverified: UnverifiedPerformer[];
}> {
  const verified: VerifiedPerformer[] = [];
  const unverified: UnverifiedPerformer[] = [];

  for (const name of names) {
    // Exact match
    const exact = await db.query.performers.findFirst({
      where: eq(schema.performers.name, name),
    });

    if (exact) {
      verified.push({ name, performerId: exact.id, exactMatch: true });
      continue;
    }

    // Case-insensitive match
    const allPerformers = await db.select({
      id: schema.performers.id,
      name: schema.performers.name,
    }).from(schema.performers);

    const caseInsensitiveMatch = allPerformers.find(
      p => p.name.toLowerCase() === name.toLowerCase()
    );

    if (caseInsensitiveMatch) {
      verified.push({ name, performerId: caseInsensitiveMatch.id, exactMatch: false });
      continue;
    }

    // Fuzzy suggestions (partial match on first/last name)
    const nameParts = name.toLowerCase().split(' ').filter(p => p.length > 2);
    const suggestions: Array<{ id: number; name: string; similarity: number }> = [];

    for (const performer of allPerformers) {
      const perfNameLower = performer.name.toLowerCase();
      let matchScore = 0;

      // Check if any part of the parsed name matches
      for (const part of nameParts) {
        if (perfNameLower.includes(part)) {
          matchScore += 0.5;
        }
      }

      // Check if performer name starts with the first part
      if (nameParts.length > 0 && perfNameLower.startsWith(nameParts[0])) {
        matchScore += 0.3;
      }

      if (matchScore > 0) {
        suggestions.push({
          id: performer.id,
          name: performer.name,
          similarity: Math.min(matchScore, 1.0),
        });
      }
    }

    // Sort by similarity and take top 5
    suggestions.sort((a, b) => b.similarity - a.similarity);

    unverified.push({
      name,
      suggestions: suggestions.slice(0, 5),
    });
  }

  return { verified, unverified };
}
