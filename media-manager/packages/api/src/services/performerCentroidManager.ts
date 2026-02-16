/**
 * Performer Centroid Manager
 *
 * Manages centroid embeddings for performers to enable efficient face matching.
 * Centroids are computed from quality-filtered faces and cached in the database.
 *
 * Key features:
 * - Quality filtering: Only includes faces with high detection scores and from non-crowded frames
 * - Cached centroids: Stored in performers table for O(M performers) instead of O(N faces) matching
 * - Quality metrics: Tracks variance and intra-cluster similarity for adaptive thresholds
 */

import { db } from '../db';
import * as schema from '../db/schema';
import { eq, and, isNull, or, lte, gte, isNotNull, ne } from 'drizzle-orm';
import { cosineSimilarity, calculateCentroid } from './faceSimilarity.js';

// ============================================================================
// Constants
// ============================================================================

/** Minimum detection score for faces to be included in centroid computation */
export const MIN_DETECTION_SCORE_FOR_CENTROID = 0.70;

/** Maximum faces in frame for centroid inclusion (avoid crowded/ambiguous frames) */
export const MAX_FACES_IN_FRAME_FOR_CENTROID = 2;

/** Minimum faces required for a reliable centroid */
export const MIN_FACES_FOR_RELIABLE_CENTROID = 3;

/** Minimum detection score for matching (lower than centroid, still quality-gated) */
export const MIN_DETECTION_SCORE_FOR_MATCHING = 0.65;

// ============================================================================
// Types
// ============================================================================

export interface CentroidComputeOptions {
  /** Minimum detection score (default: MIN_DETECTION_SCORE_FOR_CENTROID) */
  minDetectionScore?: number;
  /** Maximum faces in frame (default: MAX_FACES_IN_FRAME_FOR_CENTROID) */
  maxFacesInFrame?: number;
  /** Exclude ignored/skipped faces (default: true) */
  excludeIgnored?: boolean;
  /** Only include verified faces (default: false) */
  onlyVerified?: boolean;
}

export interface CentroidResult {
  centroid: number[];
  faceCount: number;
  avgAge: number | null;
  ageStdDev: number | null;
  avgIntraClusterSimilarity: number;
  embeddingVariance: number;
  faceIds: number[];
}

export interface CentroidUpdateResult {
  performerId: number;
  performerName: string;
  faceCount: number;
  centroidFaceCount: number;
  avgIntraClusterSimilarity: number | null;
  success: boolean;
  error?: string;
}

// ============================================================================
// Centroid Computation
// ============================================================================

/**
 * Compute the centroid embedding for a performer from quality-filtered faces.
 *
 * Algorithm:
 * 1. Query faces belonging to performer with quality filters
 * 2. Compute averaged, normalized centroid embedding
 * 3. Calculate quality metrics (variance, intra-cluster similarity)
 *
 * @param performerId - The performer ID to compute centroid for
 * @param options - Filtering options
 * @returns Centroid result or null if insufficient faces
 */
export async function computePerformerCentroid(
  performerId: number,
  options: CentroidComputeOptions = {}
): Promise<CentroidResult | null> {
  const {
    minDetectionScore = MIN_DETECTION_SCORE_FOR_CENTROID,
    maxFacesInFrame = MAX_FACES_IN_FRAME_FOR_CENTROID,
    excludeIgnored = true,
    onlyVerified = false,
  } = options;

  // Build query conditions
  const conditions = [eq(schema.performerFaces.performerId, performerId)];

  // Detection score filter
  conditions.push(
    or(
      isNull(schema.performerFaces.detectionScore),
      gte(schema.performerFaces.detectionScore, minDetectionScore)
    )!
  );

  // Faces in frame filter
  conditions.push(
    or(
      isNull(schema.performerFaces.facesInFrame),
      lte(schema.performerFaces.facesInFrame, maxFacesInFrame)
    )!
  );

  // Exclude ignored/skipped faces
  if (excludeIgnored) {
    conditions.push(
      or(
        isNull(schema.performerFaces.status),
        eq(schema.performerFaces.status, 'pending'),
        eq(schema.performerFaces.status, 'assigned')
      )!
    );
  }

  // Only verified faces
  if (onlyVerified) {
    conditions.push(eq(schema.performerFaces.isVerified, true));
  }

  // Query quality-filtered faces
  const faces = await db.query.performerFaces.findMany({
    where: and(...conditions),
    columns: {
      id: true,
      faceEmbedding: true,
      age: true,
      detectionScore: true,
    },
    orderBy: (f, { desc }) => [desc(f.detectionScore)],
  });

  // Filter out faces without embeddings
  const validFaces = faces.filter(f => f.faceEmbedding && f.faceEmbedding.length > 0);

  if (validFaces.length === 0) {
    return null;
  }

  const embeddings = validFaces.map(f => f.faceEmbedding!);
  const faceIds = validFaces.map(f => f.id);

  // Compute centroid (averaged, normalized)
  const centroid = calculateCentroid(embeddings);

  // Calculate age statistics
  const ages = validFaces.map(f => f.age).filter((a): a is number => a !== null);
  let avgAge: number | null = null;
  let ageStdDev: number | null = null;

  if (ages.length > 0) {
    avgAge = ages.reduce((sum, a) => sum + a, 0) / ages.length;

    if (ages.length > 1) {
      const variance = ages.reduce((sum, a) => sum + Math.pow(a - avgAge!, 2), 0) / (ages.length - 1);
      ageStdDev = Math.sqrt(variance);
    }
  }

  // Calculate intra-cluster similarity (average similarity of each face to centroid)
  const centroidSimilarities = embeddings.map(emb => cosineSimilarity(emb, centroid));
  const avgIntraClusterSimilarity = centroidSimilarities.reduce((sum, s) => sum + s, 0) / centroidSimilarities.length;

  // Calculate embedding variance (how spread out the embeddings are)
  // Using average pairwise distance as a measure of variance
  let totalPairwiseDist = 0;
  let pairCount = 0;

  if (embeddings.length > 1) {
    for (let i = 0; i < embeddings.length; i++) {
      for (let j = i + 1; j < embeddings.length; j++) {
        totalPairwiseDist += 1 - cosineSimilarity(embeddings[i], embeddings[j]);
        pairCount++;
      }
    }
  }

  const embeddingVariance = pairCount > 0 ? totalPairwiseDist / pairCount : 0;

  return {
    centroid,
    faceCount: validFaces.length,
    avgAge,
    ageStdDev,
    avgIntraClusterSimilarity,
    embeddingVariance,
    faceIds,
  };
}

/**
 * Update the centroid for a performer in the database.
 * Call this after faces are assigned/unassigned.
 *
 * @param performerId - The performer ID to update
 * @returns Update result
 */
export async function updatePerformerCentroid(performerId: number): Promise<CentroidUpdateResult> {
  const performer = await db.query.performers.findFirst({
    where: eq(schema.performers.id, performerId),
    columns: { id: true, name: true, faceCount: true },
  });

  if (!performer) {
    return {
      performerId,
      performerName: 'Unknown',
      faceCount: 0,
      centroidFaceCount: 0,
      avgIntraClusterSimilarity: null,
      success: false,
      error: 'Performer not found',
    };
  }

  try {
    const centroidResult = await computePerformerCentroid(performerId);

    if (!centroidResult) {
      // No quality faces available - clear centroid but don't fail
      await db.update(schema.performers)
        .set({
          centroidEmbedding: null,
          centroidUpdatedAt: new Date(),
          centroidFaceCount: 0,
          embeddingVariance: null,
          avgIntraClusterSimilarity: null,
          avgAge: null,
          ageStdDev: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.performers.id, performerId));

      return {
        performerId,
        performerName: performer.name,
        faceCount: performer.faceCount ?? 0,
        centroidFaceCount: 0,
        avgIntraClusterSimilarity: null,
        success: true,
      };
    }

    // Update performer with centroid data
    await db.update(schema.performers)
      .set({
        centroidEmbedding: centroidResult.centroid,
        centroidUpdatedAt: new Date(),
        centroidFaceCount: centroidResult.faceCount,
        embeddingVariance: centroidResult.embeddingVariance,
        avgIntraClusterSimilarity: centroidResult.avgIntraClusterSimilarity,
        avgAge: centroidResult.avgAge,
        ageStdDev: centroidResult.ageStdDev,
        updatedAt: new Date(),
      })
      .where(eq(schema.performers.id, performerId));

    return {
      performerId,
      performerName: performer.name,
      faceCount: performer.faceCount ?? 0,
      centroidFaceCount: centroidResult.faceCount,
      avgIntraClusterSimilarity: centroidResult.avgIntraClusterSimilarity,
      success: true,
    };
  } catch (error) {
    return {
      performerId,
      performerName: performer.name,
      faceCount: performer.faceCount ?? 0,
      centroidFaceCount: 0,
      avgIntraClusterSimilarity: null,
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Refresh centroids for all performers.
 * Call this for initial migration or periodic maintenance.
 *
 * @param options - Filtering options for centroid computation
 * @returns Array of update results
 */
export async function refreshAllCentroids(
  options?: CentroidComputeOptions
): Promise<{
  total: number;
  updated: number;
  failed: number;
  results: CentroidUpdateResult[];
}> {
  // Get all performers
  const performers = await db.query.performers.findMany({
    columns: { id: true },
  });

  const results: CentroidUpdateResult[] = [];
  let updated = 0;
  let failed = 0;

  for (const performer of performers) {
    const result = await updatePerformerCentroid(performer.id);
    results.push(result);

    if (result.success) {
      updated++;
    } else {
      failed++;
    }
  }

  return {
    total: performers.length,
    updated,
    failed,
    results,
  };
}

/**
 * Get performers with valid centroids for matching.
 * Optionally filter by gender.
 *
 * @param gender - Optional gender filter (0=female, 1=male)
 * @returns Performers with centroid data
 */
export async function getPerformersWithCentroids(gender?: number | null): Promise<Array<{
  id: number;
  name: string;
  gender: number | null;
  centroidEmbedding: number[];
  centroidFaceCount: number;
  avgIntraClusterSimilarity: number | null;
  avgAge: number | null;
}>> {
  const conditions = [isNotNull(schema.performers.centroidEmbedding)];

  // Gender filter: match exact gender or include performers with unknown gender
  if (gender !== undefined && gender !== null) {
    conditions.push(
      or(
        eq(schema.performers.gender, gender),
        isNull(schema.performers.gender)
      )!
    );
  }

  const performers = await db.query.performers.findMany({
    where: and(...conditions),
    columns: {
      id: true,
      name: true,
      gender: true,
      centroidEmbedding: true,
      centroidFaceCount: true,
      avgIntraClusterSimilarity: true,
      avgAge: true,
    },
  });

  // Filter to only those with valid centroid embeddings
  return performers.filter(p => p.centroidEmbedding && p.centroidEmbedding.length > 0) as Array<{
    id: number;
    name: string;
    gender: number | null;
    centroidEmbedding: number[];
    centroidFaceCount: number;
    avgIntraClusterSimilarity: number | null;
    avgAge: number | null;
  }>;
}

/**
 * Check if a performer's centroid needs updating.
 * Returns true if centroid is missing or stale.
 *
 * @param performerId - The performer ID to check
 * @param maxAgeMinutes - Maximum age of centroid in minutes (default: 60)
 * @returns Whether centroid needs updating
 */
export async function centroidNeedsUpdate(
  performerId: number,
  maxAgeMinutes: number = 60
): Promise<boolean> {
  const performer = await db.query.performers.findFirst({
    where: eq(schema.performers.id, performerId),
    columns: {
      centroidEmbedding: true,
      centroidUpdatedAt: true,
      faceCount: true,
      centroidFaceCount: true,
    },
  });

  if (!performer) return false;

  // No centroid yet
  if (!performer.centroidEmbedding) return true;

  // Face count changed significantly
  const faceCountDiff = Math.abs((performer.faceCount ?? 0) - (performer.centroidFaceCount ?? 0));
  if (faceCountDiff > 0) return true;

  // Centroid is stale
  if (performer.centroidUpdatedAt) {
    const ageMs = Date.now() - performer.centroidUpdatedAt.getTime();
    if (ageMs > maxAgeMinutes * 60 * 1000) return true;
  }

  return false;
}
