import { db } from '../db';
import * as schema from '../db/schema';
import { eq, isNotNull, isNull, and, desc, ne, lte, gte, or } from 'drizzle-orm';

// Cosine similarity thresholds for 512-D ArcFace embeddings
export const SAME_PERSON_THRESHOLD = 0.5;    // Likely same person (legacy, kept for compatibility)
export const HIGH_CONFIDENCE_THRESHOLD = 0.7; // High confidence same person
export const VERY_HIGH_CONFIDENCE_THRESHOLD = 0.85; // Very high confidence

// Grouping thresholds for centroid-based clustering
// Lower values = more aggressive grouping (fewer, larger groups)
export const GROUPING_THRESHOLD = 0.50;      // Threshold for grouping unknown faces (was 0.62)
export const OUTLIER_THRESHOLD = 0.40;       // Below this, face is flagged as potential outlier (was 0.50)

// Enhanced matching thresholds
export const MIN_DETECTION_SCORE_FOR_MATCHING = 0.65;  // Minimum quality for matching
export const MIN_DETECTION_SCORE_FOR_CENTROID = 0.70;  // Minimum quality for centroid computation
export const MAX_FACES_IN_FRAME_FOR_CENTROID = 2;      // Avoid crowded frames for centroids
export const MIN_FACES_FOR_RELIABLE_CENTROID = 3;      // Minimum faces for reliable centroid

/**
 * Calculate cosine similarity between two embedding vectors.
 * Returns value between -1 and 1, where 1 means identical.
 *
 * @param a - First embedding vector (512-D)
 * @param b - Second embedding vector (512-D)
 * @returns Cosine similarity score
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Embedding length mismatch: ${a.length} vs ${b.length}`);
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
  if (magnitude === 0) return 0;

  return dotProduct / magnitude;
}

/**
 * Calculate Euclidean distance between two embedding vectors.
 * Lower values mean more similar.
 *
 * @param a - First embedding vector
 * @param b - Second embedding vector
 * @returns Euclidean distance
 */
export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Embedding length mismatch: ${a.length} vs ${b.length}`);
  }

  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }

  return Math.sqrt(sum);
}

interface SimilarFace {
  faceId: number;
  performerId: number | null;
  performerName: string | null;
  similarity: number;
  gender: number | null;
  age: number | null;
  faceCropPath: string | null;
}

/**
 * Find faces similar to the given embedding.
 *
 * @param embedding - The 512-D face embedding to compare against
 * @param threshold - Minimum similarity score (default: SAME_PERSON_THRESHOLD)
 * @param limit - Maximum number of results to return
 * @param excludeFaceIds - Face IDs to exclude from results
 * @returns Array of similar faces sorted by similarity (highest first)
 */
export async function findSimilarFaces(
  embedding: number[],
  threshold: number = SAME_PERSON_THRESHOLD,
  limit: number = 20,
  excludeFaceIds: number[] = []
): Promise<SimilarFace[]> {
  // Get all faces with embeddings
  const allFaces = await db.query.performerFaces.findMany({
    columns: {
      id: true,
      performerId: true,
      performerName: true,
      faceEmbedding: true,
      gender: true,
      age: true,
      faceCropPath: true,
    },
  });

  // Calculate similarity for each face
  const similarities: SimilarFace[] = [];

  for (const face of allFaces) {
    // Skip excluded faces
    if (excludeFaceIds.includes(face.id)) continue;

    // Skip faces without embeddings
    if (!face.faceEmbedding) continue;

    const similarity = cosineSimilarity(embedding, face.faceEmbedding);

    if (similarity >= threshold) {
      similarities.push({
        faceId: face.id,
        performerId: face.performerId,
        performerName: face.performerName,
        similarity,
        gender: face.gender,
        age: face.age,
        faceCropPath: face.faceCropPath,
      });
    }
  }

  // Sort by similarity (highest first) and limit results
  similarities.sort((a, b) => b.similarity - a.similarity);
  return similarities.slice(0, limit);
}

interface PerformerSuggestion {
  performerId: number;
  performerName: string;
  matchingFaces: number;
  avgSimilarity: number;
  highestSimilarity: number;
  representativeFaceCropPath: string | null;
}

/**
 * Suggest performer matches for a face based on embedding similarity.
 * Groups similar faces by performer and returns suggestions.
 *
 * @param faceId - The face ID to find suggestions for
 * @param threshold - Minimum similarity threshold
 * @returns Array of performer suggestions with match statistics
 */
export async function suggestPerformerMatches(
  faceId: number,
  threshold: number = SAME_PERSON_THRESHOLD
): Promise<PerformerSuggestion[]> {
  // Get the target face
  const face = await db.query.performerFaces.findFirst({
    where: eq(schema.performerFaces.id, faceId),
    columns: { faceEmbedding: true },
  });

  if (!face?.faceEmbedding) {
    return [];
  }

  // Find similar faces (exclude the target face)
  const similarFaces = await findSimilarFaces(
    face.faceEmbedding,
    threshold,
    100, // Get more results for grouping
    [faceId]
  );

  // Group by performer
  const performerMap = new Map<number, {
    performerName: string;
    faces: SimilarFace[];
  }>();

  for (const similar of similarFaces) {
    // Only include faces that are already assigned to performers
    if (!similar.performerId) continue;

    const existing = performerMap.get(similar.performerId);
    if (existing) {
      existing.faces.push(similar);
    } else {
      performerMap.set(similar.performerId, {
        performerName: similar.performerName || 'Unknown',
        faces: [similar],
      });
    }
  }

  // Convert to suggestions array
  const suggestions: PerformerSuggestion[] = [];

  for (const [performerId, data] of performerMap) {
    const similarities = data.faces.map(f => f.similarity);
    const avgSimilarity = similarities.reduce((a, b) => a + b, 0) / similarities.length;
    const highestSimilarity = Math.max(...similarities);

    // Find the face with highest similarity for representative image
    const bestFace = data.faces.reduce((a, b) =>
      a.similarity > b.similarity ? a : b
    );

    suggestions.push({
      performerId,
      performerName: data.performerName,
      matchingFaces: data.faces.length,
      avgSimilarity,
      highestSimilarity,
      representativeFaceCropPath: bestFace.faceCropPath,
    });
  }

  // Sort by highest similarity
  suggestions.sort((a, b) => b.highestSimilarity - a.highestSimilarity);

  return suggestions;
}

interface UnknownFaceGroup {
  representativeFaceId: number;
  representativeEmbedding: number[];
  faceCropPath: string | null;
  gender: number | null;
  avgAge: number;
  faceIds: number[];
  count: number;
}

/**
 * Group unknown (unassigned) faces by similarity.
 * Helps identify faces that likely belong to the same person.
 *
 * @param threshold - Similarity threshold for grouping
 * @returns Array of face groups
 */
export async function groupUnknownFaces(
  threshold: number = SAME_PERSON_THRESHOLD
): Promise<UnknownFaceGroup[]> {
  // Get all unassigned faces
  const unassignedFaces = await db.query.performerFaces.findMany({
    where: isNull(schema.performerFaces.performerId),
    columns: {
      id: true,
      faceEmbedding: true,
      gender: true,
      age: true,
      faceCropPath: true,
      detectionScore: true,
    },
    orderBy: desc(schema.performerFaces.detectionScore), // Prioritize high-confidence faces
  });

  const groups: UnknownFaceGroup[] = [];
  const assignedFaceIds = new Set<number>();

  for (const face of unassignedFaces) {
    // Skip if already assigned to a group
    if (assignedFaceIds.has(face.id)) continue;
    if (!face.faceEmbedding) continue;

    // Start new group with this face
    const groupFaces: typeof unassignedFaces = [face];
    assignedFaceIds.add(face.id);

    // Find all similar unassigned faces
    for (const other of unassignedFaces) {
      if (assignedFaceIds.has(other.id)) continue;
      if (!other.faceEmbedding) continue;

      const similarity = cosineSimilarity(face.faceEmbedding, other.faceEmbedding);
      if (similarity >= threshold) {
        groupFaces.push(other);
        assignedFaceIds.add(other.id);
      }
    }

    // Calculate group statistics
    const ages = groupFaces
      .map(f => f.age)
      .filter((a): a is number => a !== null);
    const avgAge = ages.length > 0
      ? ages.reduce((a, b) => a + b, 0) / ages.length
      : 0;

    groups.push({
      representativeFaceId: face.id,
      representativeEmbedding: face.faceEmbedding,
      faceCropPath: face.faceCropPath,
      gender: face.gender,
      avgAge,
      faceIds: groupFaces.map(f => f.id),
      count: groupFaces.length,
    });
  }

  // Sort by group size (largest first)
  groups.sort((a, b) => b.count - a.count);

  return groups;
}

/**
 * Check if a face embedding matches an existing performer.
 * Returns the best match if found.
 *
 * @param embedding - The face embedding to check
 * @param threshold - Minimum similarity for a match
 * @returns The matching performer or null
 */
export async function findMatchingPerformer(
  embedding: number[],
  threshold: number = HIGH_CONFIDENCE_THRESHOLD
): Promise<{ performerId: number; performerName: string; similarity: number } | null> {
  const suggestions = await findSimilarFaces(embedding, threshold, 10);

  // Find the assigned face with highest similarity (only check performerId, not legacy performerName field)
  const assigned = suggestions.find(s => s.performerId !== null);

  if (assigned && assigned.performerId) {
    // Look up the actual performer name from the performers table
    const performer = await db.query.performers.findFirst({
      where: eq(schema.performers.id, assigned.performerId),
      columns: { name: true },
    });

    if (performer) {
      return {
        performerId: assigned.performerId,
        performerName: performer.name,
        similarity: assigned.similarity,
      };
    }
  }

  return null;
}

/**
 * Calculate the representative embedding for a performer.
 * Averages all face embeddings assigned to the performer.
 *
 * @param performerId - The performer ID
 * @returns The averaged embedding vector or null if no faces
 */
export async function calculatePerformerEmbedding(performerId: number): Promise<number[] | null> {
  const faces = await db.query.performerFaces.findMany({
    where: eq(schema.performerFaces.performerId, performerId),
    columns: { faceEmbedding: true },
  });

  if (faces.length === 0) return null;

  const validEmbeddings = faces
    .map(f => f.faceEmbedding)
    .filter((e): e is number[] => e !== null);

  if (validEmbeddings.length === 0) return null;

  // Average all embeddings
  const avgEmbedding: number[] = new Array(validEmbeddings[0].length).fill(0);

  for (const embedding of validEmbeddings) {
    for (let i = 0; i < embedding.length; i++) {
      avgEmbedding[i] += embedding[i];
    }
  }

  for (let i = 0; i < avgEmbedding.length; i++) {
    avgEmbedding[i] /= validEmbeddings.length;
  }

  // Normalize the averaged embedding
  let norm = 0;
  for (const val of avgEmbedding) {
    norm += val * val;
  }
  norm = Math.sqrt(norm);

  if (norm > 0) {
    for (let i = 0; i < avgEmbedding.length; i++) {
      avgEmbedding[i] /= norm;
    }
  }

  return avgEmbedding;
}

// ============================================================================
// Enhanced Centroid-Based Face Grouping
// ============================================================================

export interface GroupQualityMetrics {
  cohesion: number;           // Average pairwise similarity within group
  minSimilarity: number;      // Minimum pairwise similarity (weakest link)
  maxSimilarity: number;      // Maximum pairwise similarity (strongest link)
  outlierCandidates: number[]; // Face IDs that are far from centroid
}

export interface EnhancedFaceGroup {
  id: string;                  // Unique group identifier
  centroid: number[];          // Averaged embedding vector (normalized)
  representativeFaceId: number;
  faceCropPath: string | null;
  gender: number | null;
  avgAge: number;
  faceIds: number[];
  count: number;
  quality: GroupQualityMetrics;
  faces: Array<{
    id: number;
    faceCropPath: string | null;
    gender: number | null;
    age: number | null;
    detectionScore: number | null;
    similarityToCentroid: number;  // How close this face is to group centroid
    isOutlier: boolean;            // Flag if similarity is below OUTLIER_THRESHOLD
  }>;
}

/**
 * Calculate the centroid (mean) embedding for a group of faces.
 * Returns a normalized embedding vector.
 */
export function calculateCentroid(embeddings: number[][]): number[] {
  if (embeddings.length === 0) {
    throw new Error('Cannot calculate centroid of empty embeddings array');
  }

  const dim = embeddings[0].length;
  const centroid = new Array(dim).fill(0);

  for (const embedding of embeddings) {
    for (let i = 0; i < dim; i++) {
      centroid[i] += embedding[i];
    }
  }

  // Average
  for (let i = 0; i < dim; i++) {
    centroid[i] /= embeddings.length;
  }

  // Normalize to unit vector
  let norm = 0;
  for (const val of centroid) {
    norm += val * val;
  }
  norm = Math.sqrt(norm);

  if (norm > 0) {
    for (let i = 0; i < dim; i++) {
      centroid[i] /= norm;
    }
  }

  return centroid;
}

/**
 * Calculate quality metrics for a group of faces.
 */
export function calculateGroupQuality(
  embeddings: number[][],
  centroid: number[],
  faceIds: number[]
): GroupQualityMetrics {
  const outlierCandidates: number[] = [];

  // Calculate each face's similarity to centroid and identify outliers
  for (let i = 0; i < embeddings.length; i++) {
    const similarity = cosineSimilarity(embeddings[i], centroid);
    if (similarity < OUTLIER_THRESHOLD) {
      outlierCandidates.push(faceIds[i]);
    }
  }

  // Calculate pairwise similarities for cohesion metrics
  const pairwiseSimilarities: number[] = [];
  for (let i = 0; i < embeddings.length; i++) {
    for (let j = i + 1; j < embeddings.length; j++) {
      pairwiseSimilarities.push(cosineSimilarity(embeddings[i], embeddings[j]));
    }
  }

  // Calculate metrics
  const cohesion = pairwiseSimilarities.length > 0
    ? pairwiseSimilarities.reduce((a, b) => a + b, 0) / pairwiseSimilarities.length
    : 1.0;

  return {
    cohesion,
    minSimilarity: pairwiseSimilarities.length > 0 ? Math.min(...pairwiseSimilarities) : 1.0,
    maxSimilarity: pairwiseSimilarities.length > 0 ? Math.max(...pairwiseSimilarities) : 1.0,
    outlierCandidates,
  };
}

export interface GroupingOptions {
  threshold?: number;
  excludeIgnored?: boolean;      // Exclude faces with status='ignored' or 'skipped'
  maxFacesInFrame?: number;      // Only include faces from frames with <= this many faces (null = no filter)
  minDetectionScore?: number;    // Minimum detection score to include
}

/**
 * Enhanced face grouping using centroid-based average-linkage clustering.
 *
 * Algorithm:
 * 1. Sort faces by detection confidence (best quality faces first)
 * 2. For each unassigned face, compare to existing group centroids
 * 3. If similarity to any centroid >= threshold, add to that group and recalculate centroid
 * 4. Otherwise, start a new group
 * 5. Calculate quality metrics for each group
 *
 * This approach prevents chain effects where dissimilar faces get grouped together
 * through intermediate faces.
 *
 * @param options - Grouping options including threshold and filters
 * @returns Array of enhanced face groups with quality metrics
 */
export async function groupUnknownFacesEnhanced(
  options: GroupingOptions | number = GROUPING_THRESHOLD
): Promise<EnhancedFaceGroup[]> {
  // Support legacy call with just threshold number
  const opts: GroupingOptions = typeof options === 'number'
    ? { threshold: options }
    : options;

  const threshold = opts.threshold ?? GROUPING_THRESHOLD;
  const excludeIgnored = opts.excludeIgnored ?? true;
  const maxFacesInFrame = opts.maxFacesInFrame ?? null;
  const minDetectionScore = opts.minDetectionScore ?? null;

  // Build where conditions
  const conditions = [isNull(schema.performerFaces.performerId)];

  // Exclude ignored/skipped faces
  if (excludeIgnored) {
    conditions.push(
      or(
        isNull(schema.performerFaces.status),
        eq(schema.performerFaces.status, 'pending')
      )!
    );
  }

  // Filter by faces in frame (for multi-face handling)
  if (maxFacesInFrame !== null) {
    conditions.push(
      or(
        isNull(schema.performerFaces.facesInFrame),
        lte(schema.performerFaces.facesInFrame, maxFacesInFrame)
      )!
    );
  }

  // Filter by detection score
  if (minDetectionScore !== null) {
    conditions.push(
      or(
        isNull(schema.performerFaces.detectionScore),
        gte(schema.performerFaces.detectionScore, minDetectionScore)
      )!
    );
  }

  // Get filtered unassigned faces
  const unassignedFaces = await db.query.performerFaces.findMany({
    where: and(...conditions),
    columns: {
      id: true,
      faceEmbedding: true,
      gender: true,
      age: true,
      faceCropPath: true,
      detectionScore: true,
      facesInFrame: true,
      status: true,
    },
    orderBy: desc(schema.performerFaces.detectionScore), // High-confidence faces first
  });

  // Working group structure
  interface WorkingGroup {
    faceIds: number[];
    embeddings: number[][];
    centroid: number[];
    gender: number | null;
    faces: typeof unassignedFaces;
  }

  const groups: WorkingGroup[] = [];
  const assignedFaceIds = new Set<number>();

  for (const face of unassignedFaces) {
    if (assignedFaceIds.has(face.id)) continue;
    if (!face.faceEmbedding) continue;

    // Find the best matching group by centroid similarity
    let bestGroupIndex = -1;
    let bestSimilarity = 0;

    for (let i = 0; i < groups.length; i++) {
      const similarity = cosineSimilarity(face.faceEmbedding, groups[i].centroid);
      if (similarity >= threshold && similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestGroupIndex = i;
      }
    }

    if (bestGroupIndex >= 0) {
      // Add to existing group
      const group = groups[bestGroupIndex];
      group.faceIds.push(face.id);
      group.embeddings.push(face.faceEmbedding);
      group.faces.push(face);

      // Recalculate centroid with new member
      group.centroid = calculateCentroid(group.embeddings);

      assignedFaceIds.add(face.id);
    } else {
      // Start new group
      groups.push({
        faceIds: [face.id],
        embeddings: [face.faceEmbedding],
        centroid: face.faceEmbedding, // Single face is its own centroid
        gender: face.gender,
        faces: [face],
      });
      assignedFaceIds.add(face.id);
    }
  }

  // Convert to enhanced format with quality metrics
  const enhancedGroups: EnhancedFaceGroup[] = groups.map((group, index) => {
    const quality = calculateGroupQuality(group.embeddings, group.centroid, group.faceIds);

    // Calculate average age
    const ages = group.faces
      .map(f => f.age)
      .filter((a): a is number => a !== null);
    const avgAge = ages.length > 0
      ? ages.reduce((a, b) => a + b, 0) / ages.length
      : 0;

    // Representative face is the first one (highest detection score due to sorting)
    const representativeFace = group.faces[0];

    // Enrich faces with similarity to centroid
    const enrichedFaces = group.faces.map((f) => {
      const similarityToCentroid = f.faceEmbedding
        ? cosineSimilarity(f.faceEmbedding, group.centroid)
        : 0;
      return {
        id: f.id,
        faceCropPath: f.faceCropPath,
        gender: f.gender,
        age: f.age,
        detectionScore: f.detectionScore,
        similarityToCentroid,
        isOutlier: similarityToCentroid < OUTLIER_THRESHOLD,
      };
    });

    // Sort faces by similarity to centroid (highest first)
    enrichedFaces.sort((a, b) => b.similarityToCentroid - a.similarityToCentroid);

    return {
      id: `group-${index}`,
      centroid: group.centroid,
      representativeFaceId: representativeFace.id,
      faceCropPath: representativeFace.faceCropPath,
      gender: group.gender,
      avgAge,
      faceIds: group.faceIds,
      count: group.faceIds.length,
      quality,
      faces: enrichedFaces,
    };
  });

  // Sort by group size (largest first), then by cohesion (best first)
  enhancedGroups.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return b.quality.cohesion - a.quality.cohesion;
  });

  return enhancedGroups;
}

/**
 * Detected face with optional performer match information.
 */
export interface DetectedFaceForDigest {
  faceId: number;
  performerId: number | null;
  performerName: string | null;
  faceCropPath: string | null;
  confidence: number | null;  // Match confidence (null if unmatched)
  gender: number | null;      // 0=female, 1=male
  detectionScore: number | null;
  frameIndex: number;
  frameTimestamp: number | null;
}

/**
 * Get all detected faces for a digest, grouped by frame index.
 * Returns both matched (with performer names) and unmatched faces.
 *
 * @param digestId - The digest ID to get faces for
 * @returns Map of frame index to array of detected faces
 */
export async function getFacesForDigest(
  digestId: number
): Promise<Map<number, DetectedFaceForDigest[]>> {
  // Query all faces for this digest, joining with performers for matched names
  const faces = await db
    .select({
      faceId: schema.performerFaces.id,
      performerId: schema.performerFaces.performerId,
      performerName: schema.performers.name,
      faceCropPath: schema.performerFaces.faceCropPath,
      matchConfidence: schema.performerFaces.matchConfidence,
      gender: schema.performerFaces.gender,
      detectionScore: schema.performerFaces.detectionScore,
      frameIndex: schema.performerFaces.frameIndex,
      frameTimestamp: schema.performerFaces.frameTimestamp,
    })
    .from(schema.performerFaces)
    .leftJoin(schema.performers, eq(schema.performerFaces.performerId, schema.performers.id))
    .where(eq(schema.performerFaces.sourceDigestId, digestId))
    .orderBy(schema.performerFaces.frameIndex);

  // Group faces by frame index
  const facesByFrame = new Map<number, DetectedFaceForDigest[]>();

  for (const face of faces) {
    const frameIndex = face.frameIndex ?? 0;

    if (!facesByFrame.has(frameIndex)) {
      facesByFrame.set(frameIndex, []);
    }

    facesByFrame.get(frameIndex)!.push({
      faceId: face.faceId,
      performerId: face.performerId,
      performerName: face.performerName,
      faceCropPath: face.faceCropPath,
      confidence: face.matchConfidence,
      gender: face.gender,
      detectionScore: face.detectionScore,
      frameIndex,
      frameTimestamp: face.frameTimestamp,
    });
  }

  return facesByFrame;
}

/**
 * Get all detected faces for a digest as a flat array.
 * Convenience function for API routes.
 *
 * @param digestId - The digest ID to get faces for
 * @returns Array of detected faces with frame information
 */
export async function getFacesForDigestFlat(
  digestId: number
): Promise<DetectedFaceForDigest[]> {
  const facesByFrame = await getFacesForDigest(digestId);
  const allFaces: DetectedFaceForDigest[] = [];

  for (const faces of facesByFrame.values()) {
    allFaces.push(...faces);
  }

  // Sort by frame index, then by detection score (best first)
  allFaces.sort((a, b) => {
    if (a.frameIndex !== b.frameIndex) return a.frameIndex - b.frameIndex;
    return (b.detectionScore ?? 0) - (a.detectionScore ?? 0);
  });

  return allFaces;
}

// ============================================================================
// Enhanced Centroid-Based Performer Matching
// ============================================================================

export interface EnhancedMatchOptions {
  /** 512-D face embedding to match */
  embedding: number[];
  /** Detected gender (0=female, 1=male) for filtering */
  gender?: number | null;
  /** Detected age for validation */
  age?: number | null;
  /** Detection score of the face (for quality gating) */
  detectionScore?: number | null;
  /** Similarity threshold (default: HIGH_CONFIDENCE_THRESHOLD) */
  threshold?: number;
  /** Use gender filtering (default: true) */
  useGenderFilter?: boolean;
}

export interface EnhancedMatchResult {
  performerId: number;
  performerName: string;
  similarity: number;
  /** How the match was made: 'centroid' or 'legacy' */
  matchMethod: 'centroid' | 'legacy';
  /** Number of faces in performer's centroid */
  centroidFaceCount?: number;
}

/**
 * Enhanced performer matching using centroid embeddings with quality gating and gender filtering.
 *
 * Algorithm:
 * 1. Quality gate: reject low detection scores early
 * 2. Get performers with centroids, filtered by gender
 * 3. Compare embedding to performer centroids (O(M performers) instead of O(N faces))
 * 4. Return best match above threshold
 * 5. Fall back to legacy matching if no centroids available
 *
 * @param options - Match options including embedding, gender, age, detection score
 * @returns Best matching performer or null
 */
export async function findMatchingPerformerEnhanced(
  options: EnhancedMatchOptions
): Promise<EnhancedMatchResult | null> {
  const {
    embedding,
    gender = null,
    age = null,
    detectionScore = null,
    threshold = HIGH_CONFIDENCE_THRESHOLD,
    useGenderFilter = true,
  } = options;

  // Quality gate: skip low-quality detections
  if (detectionScore !== null && detectionScore < MIN_DETECTION_SCORE_FOR_MATCHING) {
    return null;
  }

  // Import dynamically to avoid circular dependencies
  const { getPerformersWithCentroids } = await import('./performerCentroidManager.js');

  // Get performers with centroids, optionally filtered by gender
  const performers = await getPerformersWithCentroids(useGenderFilter ? gender : null);

  if (performers.length === 0) {
    // No centroids available - fall back to legacy matching
    const legacyMatch = await findMatchingPerformer(embedding, threshold);
    if (legacyMatch) {
      return {
        ...legacyMatch,
        matchMethod: 'legacy',
      };
    }
    return null;
  }

  // Find best matching centroid
  let bestMatch: EnhancedMatchResult | null = null;
  let bestSimilarity = 0;

  for (const performer of performers) {
    // Skip performers with unreliable centroids (< MIN_FACES_FOR_RELIABLE_CENTROID)
    // unless we have very few performers with centroids
    if (performer.centroidFaceCount < MIN_FACES_FOR_RELIABLE_CENTROID && performers.length > 5) {
      continue;
    }

    const similarity = cosineSimilarity(embedding, performer.centroidEmbedding);

    if (similarity >= threshold && similarity > bestSimilarity) {
      bestSimilarity = similarity;
      bestMatch = {
        performerId: performer.id,
        performerName: performer.name,
        similarity,
        matchMethod: 'centroid',
        centroidFaceCount: performer.centroidFaceCount,
      };
    }
  }

  // If centroid matching found a result, return it
  if (bestMatch) {
    return bestMatch;
  }

  // Fall back to legacy matching for performers without centroids
  // This catches cases where performer has faces but no quality-filtered centroid
  const legacyMatch = await findMatchingPerformer(embedding, threshold);
  if (legacyMatch) {
    return {
      ...legacyMatch,
      matchMethod: 'legacy',
    };
  }

  return null;
}

/**
 * Batch match multiple faces against performer centroids.
 * More efficient than calling findMatchingPerformerEnhanced repeatedly.
 *
 * @param faces - Array of faces to match
 * @param options - Common match options
 * @returns Map of face index to match result
 */
export async function batchMatchPerformers(
  faces: Array<{
    embedding: number[];
    gender?: number | null;
    age?: number | null;
    detectionScore?: number | null;
  }>,
  options: {
    threshold?: number;
    useGenderFilter?: boolean;
  } = {}
): Promise<Map<number, EnhancedMatchResult | null>> {
  const {
    threshold = HIGH_CONFIDENCE_THRESHOLD,
    useGenderFilter = true,
  } = options;

  const results = new Map<number, EnhancedMatchResult | null>();

  // Import dynamically to avoid circular dependencies
  const { getPerformersWithCentroids } = await import('./performerCentroidManager.js');

  // Get all performers with centroids once
  const allPerformers = await getPerformersWithCentroids();

  // Group performers by gender for efficient filtering
  const performersByGender = new Map<number | null, typeof allPerformers>();
  performersByGender.set(null, allPerformers); // All performers

  for (const performer of allPerformers) {
    const genderKey = performer.gender;
    if (!performersByGender.has(genderKey)) {
      performersByGender.set(genderKey, []);
    }
    performersByGender.get(genderKey)!.push(performer);
  }

  // Match each face
  for (let i = 0; i < faces.length; i++) {
    const face = faces[i];

    // Quality gate
    if (face.detectionScore !== null && face.detectionScore !== undefined && face.detectionScore < MIN_DETECTION_SCORE_FOR_MATCHING) {
      results.set(i, null);
      continue;
    }

    // Get performers to compare against (filtered by gender if enabled)
    let performers = allPerformers;
    if (useGenderFilter && face.gender !== null && face.gender !== undefined) {
      // Get performers matching this gender OR unknown gender
      performers = allPerformers.filter(p => p.gender === face.gender || p.gender === null);
    }

    // Find best match
    let bestMatch: EnhancedMatchResult | null = null;
    let bestSimilarity = 0;

    for (const performer of performers) {
      if (performer.centroidFaceCount < MIN_FACES_FOR_RELIABLE_CENTROID && performers.length > 5) {
        continue;
      }

      const similarity = cosineSimilarity(face.embedding, performer.centroidEmbedding);

      if (similarity >= threshold && similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestMatch = {
          performerId: performer.id,
          performerName: performer.name,
          similarity,
          matchMethod: 'centroid',
          centroidFaceCount: performer.centroidFaceCount,
        };
      }
    }

    results.set(i, bestMatch);
  }

  return results;
}
