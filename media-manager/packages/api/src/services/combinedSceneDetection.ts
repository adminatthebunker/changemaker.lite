/**
 * Combined Scene Detection Service
 *
 * Orchestrates multiple scene detection methods and merges their outputs:
 * - TransNetV2: Neural shot boundary detection (best for soft transitions)
 * - PySceneDetect: Content histogram analysis (fast, good for hard cuts)
 * - CLIP Embeddings: Visual similarity (semantic/content changes)
 *
 * The merge algorithm combines cuts from all detectors using configurable strategies:
 * - weighted: Uses detector confidence weights to prioritize cuts
 * - union: Includes all detected cuts (most comprehensive)
 * - intersection: Only cuts detected by all methods (highest confidence)
 * - majority: Cuts detected by 2+ methods
 */

import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { ensureContainerRunning, stopContainer, type AIServiceName } from './containerManager.js';
import { detectScenes, type SceneDetectionResult } from './sceneDetection.js';
import { detectScenesTransNet, ensureTransNetRunning, stopTransNet, type TransNetResult } from './transnetService.js';
import { detectBoundariesWithClip } from './clipEmbeddings.js';

// ============================================
// Types
// ============================================

export type DetectorName = 'transnetv2' | 'pyscenedetect' | 'clip';
export type MergeStrategy = 'union' | 'intersection' | 'weighted' | 'majority';

export interface DetectorResult {
  detector: DetectorName;
  cuts: number[];
  available: boolean;
  error?: string;
  processingTimeMs: number;
}

export interface MergedCut {
  timestamp: number;
  sources: DetectorName[];
  confidence: number;
  weight: number;
}

export interface CombinedSceneResult {
  mergedCuts: number[];
  mergedCutsDetailed: MergedCut[];
  detectorResults: DetectorResult[];
  sceneCount: number;
  duration: number;
  mergeStrategy: MergeStrategy;
  toleranceSeconds: number;
  processingTimeMs: number;
  cached: boolean;
}

export interface CombinedDetectionConfig {
  /** Merge strategy for combining cuts (default: 'weighted') */
  mergeStrategy: MergeStrategy;
  /** Tolerance window in seconds for grouping cuts (default: 0.75) */
  toleranceSeconds: number;
  /** Run GPU detectors in parallel (requires >12GB VRAM) */
  runInParallel: boolean;
  /** Stop GPU containers after use to free VRAM */
  stopContainersAfterUse: boolean;
  /** Detector weights for weighted strategy */
  weights: {
    transnetv2: number;
    pyscenedetect: number;
    clip: number;
  };
  /** CLIP boundary detection config */
  clipConfig: {
    frameInterval: number;
    similarityThreshold: number;
    minBoundaryGap: number;
  };
  /** Force re-detection even if cached */
  forceRefresh: boolean;
}

export interface DetectionCallbacks {
  onDetectorStart?: (detector: DetectorName) => void;
  onDetectorComplete?: (detector: DetectorName, cuts: number[], timeMs: number) => void;
  onDetectorError?: (detector: DetectorName, error: string) => void;
  onMergeStart?: (totalCuts: number) => void;
  onMergeComplete?: (mergedCuts: number[]) => void;
}

// ============================================
// Default Configuration
// ============================================

export const DEFAULT_COMBINED_DETECTION_CONFIG: CombinedDetectionConfig = {
  mergeStrategy: (process.env.SCENE_MERGE_STRATEGY as MergeStrategy) || 'weighted',
  toleranceSeconds: parseFloat(process.env.SCENE_MERGE_TOLERANCE || '0.75'),
  runInParallel: process.env.SCENE_DETECTION_PARALLEL === 'true',
  stopContainersAfterUse: true,
  weights: {
    transnetv2: parseFloat(process.env.SCENE_WEIGHT_TRANSNET || '1.0'),
    pyscenedetect: parseFloat(process.env.SCENE_WEIGHT_PYSCENEDETECT || '0.8'),
    clip: parseFloat(process.env.SCENE_WEIGHT_CLIP || '0.9'),
  },
  clipConfig: {
    frameInterval: parseFloat(process.env.CLIP_BOUNDARY_FRAME_INTERVAL || '0.5'),
    similarityThreshold: parseFloat(process.env.CLIP_BOUNDARY_SIMILARITY_THRESHOLD || '0.7'),
    minBoundaryGap: parseFloat(process.env.CLIP_BOUNDARY_MIN_GAP || '2.0'),
  },
  forceRefresh: false,
};

// ============================================
// Main Detection Function
// ============================================

/**
 * Detect scenes using all available detectors and merge results.
 *
 * @param videoId - Video ID for caching
 * @param videoPath - Path to video file
 * @param config - Combined detection configuration
 * @param callbacks - Progress callbacks
 * @returns Combined scene detection result
 */
export async function detectScenesCombined(
  videoId: number,
  videoPath: string,
  config: Partial<CombinedDetectionConfig> = {},
  callbacks: DetectionCallbacks = {},
  videoDuration?: number
): Promise<CombinedSceneResult> {
  const cfg: CombinedDetectionConfig = { ...DEFAULT_COMBINED_DETECTION_CONFIG, ...config };
  const startTime = Date.now();

  console.log(`[CombinedSceneDetection] Starting combined detection for video ${videoId}`);
  console.log(`[CombinedSceneDetection] Config: strategy=${cfg.mergeStrategy}, tolerance=${cfg.toleranceSeconds}s, parallel=${cfg.runInParallel}`);

  // Check for cached combined result
  if (!cfg.forceRefresh) {
    const cached = await getCachedCombinedResult(videoId);
    if (cached) {
      console.log(`[CombinedSceneDetection] Using cached result: ${cached.sceneCount} scenes`);
      return cached;
    }
  }

  // Collect results from all detectors
  const detectorResults: DetectorResult[] = [];
  let duration = 0;

  if (cfg.runInParallel) {
    // Parallel execution (requires >12GB VRAM)
    console.log('[CombinedSceneDetection] Running detectors in parallel...');
    const results = await runDetectorsParallel(videoId, videoPath, cfg, callbacks, videoDuration);
    detectorResults.push(...results.detectorResults);
    duration = results.duration;
  } else {
    // Sequential execution (default, lower VRAM usage)
    console.log('[CombinedSceneDetection] Running detectors sequentially...');
    const results = await runDetectorsSequential(videoId, videoPath, cfg, callbacks, videoDuration);
    detectorResults.push(...results.detectorResults);
    duration = results.duration;
  }

  // Collect all cuts for merging
  const allCuts: { timestamp: number; detector: DetectorName }[] = [];
  for (const result of detectorResults) {
    if (result.available) {
      for (const cut of result.cuts) {
        allCuts.push({ timestamp: cut, detector: result.detector });
      }
    }
  }

  console.log(`[CombinedSceneDetection] Collected ${allCuts.length} total cuts from ${detectorResults.filter(r => r.available).length} detectors`);
  callbacks.onMergeStart?.(allCuts.length);

  // Merge cuts using configured strategy
  const mergedCutsDetailed = mergeCuts(allCuts, cfg);
  const mergedCuts = mergedCutsDetailed.map(c => c.timestamp);

  console.log(`[CombinedSceneDetection] Merged to ${mergedCuts.length} unique cuts`);
  callbacks.onMergeComplete?.(mergedCuts);

  const processingTimeMs = Date.now() - startTime;

  // Build result
  const result: CombinedSceneResult = {
    mergedCuts,
    mergedCutsDetailed,
    detectorResults,
    sceneCount: mergedCuts.length > 0 ? mergedCuts.length + 1 : 1,
    duration,
    mergeStrategy: cfg.mergeStrategy,
    toleranceSeconds: cfg.toleranceSeconds,
    processingTimeMs,
    cached: false,
  };

  // Cache the result
  await cacheCombinedResult(videoId, result, cfg);

  console.log(`[CombinedSceneDetection] Complete: ${result.sceneCount} scenes in ${processingTimeMs}ms`);

  return result;
}

// ============================================
// Sequential Detection (Default)
// ============================================

async function runDetectorsSequential(
  videoId: number,
  videoPath: string,
  config: CombinedDetectionConfig,
  callbacks: DetectionCallbacks,
  videoDuration?: number
): Promise<{ detectorResults: DetectorResult[]; duration: number }> {
  const detectorResults: DetectorResult[] = [];
  let duration = videoDuration || 0;

  // 1. PySceneDetect (CPU, runs first as it's fast)
  const pysceneResult = await runPySceneDetect(videoId, videoPath, config.stopContainersAfterUse, callbacks, videoDuration);
  detectorResults.push(pysceneResult);
  if (pysceneResult.available && duration === 0) {
    // Get duration from PySceneDetect result via cache lookup
    const cached = await db.query.videoSceneCuts.findFirst({
      where: eq(schema.videoSceneCuts.videoId, videoId),
    });
    if (cached) duration = cached.duration;
  }

  // 2. TransNetV2 (GPU)
  const transnetResult = await runTransNetV2(videoId, videoPath, config.stopContainersAfterUse, callbacks, videoDuration);
  detectorResults.push(transnetResult);

  // 3. CLIP Embeddings (GPU)
  const clipResult = await runClipBoundaryDetection(videoId, videoPath, config.clipConfig, config.stopContainersAfterUse, callbacks);
  detectorResults.push(clipResult);

  return { detectorResults, duration };
}

// ============================================
// Parallel Detection (High VRAM)
// ============================================

async function runDetectorsParallel(
  videoId: number,
  videoPath: string,
  config: CombinedDetectionConfig,
  callbacks: DetectionCallbacks,
  videoDuration?: number
): Promise<{ detectorResults: DetectorResult[]; duration: number }> {
  // Start GPU containers first
  console.log('[CombinedSceneDetection] Starting GPU containers...');
  await Promise.all([
    ensureContainerRunning('transnetv2'),
    ensureContainerRunning('clip-embeddings'),
  ]);

  // Run all detectors in parallel
  const [pysceneResult, transnetResult, clipResult] = await Promise.all([
    runPySceneDetect(videoId, videoPath, false, callbacks, videoDuration), // Don't stop after - we're parallel
    runTransNetV2(videoId, videoPath, false, callbacks, videoDuration), // Don't stop after - we're parallel
    runClipBoundaryDetection(videoId, videoPath, config.clipConfig, false, callbacks),
  ]);

  // Stop containers after parallel execution
  if (config.stopContainersAfterUse) {
    console.log('[CombinedSceneDetection] Stopping containers...');
    await Promise.all([
      stopContainer('scene-detection'),
      stopContainer('transnetv2'),
      stopContainer('clip-embeddings'),
    ]);
  }

  let duration = 0;
  const cached = await db.query.videoSceneCuts.findFirst({
    where: eq(schema.videoSceneCuts.videoId, videoId),
  });
  if (cached) duration = cached.duration;

  return {
    detectorResults: [pysceneResult, transnetResult, clipResult],
    duration,
  };
}

// ============================================
// Individual Detector Runners
// ============================================

async function runPySceneDetect(
  videoId: number,
  videoPath: string,
  stopAfterUse: boolean,
  callbacks: DetectionCallbacks,
  videoDuration?: number
): Promise<DetectorResult> {
  const startTime = Date.now();
  callbacks.onDetectorStart?.('pyscenedetect');

  try {
    // Ensure scene-detection container is running
    const ensureResult = await ensureContainerRunning('scene-detection');
    if (!ensureResult.success) {
      callbacks.onDetectorError?.('pyscenedetect', ensureResult.error || 'Container not available');
      return {
        detector: 'pyscenedetect',
        cuts: [],
        available: false,
        error: ensureResult.error || 'Container not available',
        processingTimeMs: Date.now() - startTime,
      };
    }

    // PySceneDetect uses the existing detectScenes function
    // Force refresh to get fresh results (we'll cache combined result separately)
    const result = await detectScenes(videoId, videoPath, true, videoDuration);

    // Stop container if requested (sequential mode)
    if (stopAfterUse) {
      await stopContainer('scene-detection');
    }

    if (result) {
      const processingTimeMs = Date.now() - startTime;
      callbacks.onDetectorComplete?.('pyscenedetect', result.cuts, processingTimeMs);
      return {
        detector: 'pyscenedetect',
        cuts: result.cuts,
        available: true,
        processingTimeMs,
      };
    } else {
      callbacks.onDetectorError?.('pyscenedetect', 'Service not available');
      return {
        detector: 'pyscenedetect',
        cuts: [],
        available: false,
        error: 'Service not available',
        processingTimeMs: Date.now() - startTime,
      };
    }
  } catch (err) {
    // Stop container on error too if requested
    if (stopAfterUse) {
      await stopContainer('scene-detection').catch(() => {});
    }
    const error = err instanceof Error ? err.message : String(err);
    callbacks.onDetectorError?.('pyscenedetect', error);
    return {
      detector: 'pyscenedetect',
      cuts: [],
      available: false,
      error,
      processingTimeMs: Date.now() - startTime,
    };
  }
}

async function runTransNetV2(
  videoId: number,
  videoPath: string,
  stopAfterUse: boolean,
  callbacks: DetectionCallbacks,
  videoDuration?: number
): Promise<DetectorResult> {
  const startTime = Date.now();
  callbacks.onDetectorStart?.('transnetv2');

  try {
    // Ensure container is running
    const ready = await ensureTransNetRunning();
    if (!ready) {
      callbacks.onDetectorError?.('transnetv2', 'Container not available');
      return {
        detector: 'transnetv2',
        cuts: [],
        available: false,
        error: 'Container not available',
        processingTimeMs: Date.now() - startTime,
      };
    }

    // Force refresh for combined detection
    const result = await detectScenesTransNet(videoId, videoPath, true, videoDuration);

    if (stopAfterUse) {
      await stopTransNet();
    }

    if (result) {
      const processingTimeMs = Date.now() - startTime;
      callbacks.onDetectorComplete?.('transnetv2', result.cuts, processingTimeMs);
      return {
        detector: 'transnetv2',
        cuts: result.cuts,
        available: true,
        processingTimeMs,
      };
    } else {
      callbacks.onDetectorError?.('transnetv2', 'Detection returned null');
      return {
        detector: 'transnetv2',
        cuts: [],
        available: false,
        error: 'Detection returned null',
        processingTimeMs: Date.now() - startTime,
      };
    }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    callbacks.onDetectorError?.('transnetv2', error);
    if (stopAfterUse) {
      await stopTransNet().catch(() => {});
    }
    return {
      detector: 'transnetv2',
      cuts: [],
      available: false,
      error,
      processingTimeMs: Date.now() - startTime,
    };
  }
}

async function runClipBoundaryDetection(
  videoId: number,
  videoPath: string,
  clipConfig: CombinedDetectionConfig['clipConfig'],
  stopAfterUse: boolean,
  callbacks: DetectionCallbacks
): Promise<DetectorResult> {
  const startTime = Date.now();
  callbacks.onDetectorStart?.('clip');

  try {
    const result = await detectBoundariesWithClip(videoPath, clipConfig, stopAfterUse);

    if (result) {
      const processingTimeMs = Date.now() - startTime;
      callbacks.onDetectorComplete?.('clip', result.cuts, processingTimeMs);
      return {
        detector: 'clip',
        cuts: result.cuts,
        available: true,
        processingTimeMs,
      };
    } else {
      callbacks.onDetectorError?.('clip', 'Service not available or detection failed');
      return {
        detector: 'clip',
        cuts: [],
        available: false,
        error: 'Service not available or detection failed',
        processingTimeMs: Date.now() - startTime,
      };
    }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    callbacks.onDetectorError?.('clip', error);
    return {
      detector: 'clip',
      cuts: [],
      available: false,
      error,
      processingTimeMs: Date.now() - startTime,
    };
  }
}

// ============================================
// Merge Algorithm
// ============================================

/**
 * Merge cuts from multiple detectors using the configured strategy.
 *
 * Cuts within the tolerance window are considered "the same" cut.
 * The merge strategy determines how to handle overlapping detections.
 */
function mergeCuts(
  allCuts: { timestamp: number; detector: DetectorName }[],
  config: CombinedDetectionConfig
): MergedCut[] {
  if (allCuts.length === 0) {
    return [];
  }

  // Sort all cuts by timestamp
  const sorted = [...allCuts].sort((a, b) => a.timestamp - b.timestamp);

  // Group cuts within tolerance window
  const groups: { timestamp: number; detector: DetectorName }[][] = [];
  let currentGroup: { timestamp: number; detector: DetectorName }[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const cut = sorted[i];
    const groupStart = currentGroup[0].timestamp;

    if (cut.timestamp - groupStart <= config.toleranceSeconds) {
      // Same group
      currentGroup.push(cut);
    } else {
      // New group
      groups.push(currentGroup);
      currentGroup = [cut];
    }
  }
  groups.push(currentGroup);

  // Apply merge strategy to each group
  const merged: MergedCut[] = [];

  for (const group of groups) {
    const mergedCut = applyMergeStrategy(group, config);
    if (mergedCut) {
      merged.push(mergedCut);
    }
  }

  return merged;
}

function applyMergeStrategy(
  group: { timestamp: number; detector: DetectorName }[],
  config: CombinedDetectionConfig
): MergedCut | null {
  const detectors = new Set(group.map(c => c.detector));
  const sources = Array.from(detectors) as DetectorName[];

  switch (config.mergeStrategy) {
    case 'intersection':
      // Only include if ALL detectors found this cut
      if (sources.length < 3) {
        return null;
      }
      break;

    case 'majority':
      // Only include if 2+ detectors found this cut
      if (sources.length < 2) {
        return null;
      }
      break;

    case 'union':
      // Include all cuts (no filtering)
      break;

    case 'weighted':
    default:
      // Include all cuts but with confidence based on sources
      break;
  }

  // Calculate weighted average timestamp
  let totalWeight = 0;
  let weightedSum = 0;

  for (const cut of group) {
    const weight = config.weights[cut.detector];
    weightedSum += cut.timestamp * weight;
    totalWeight += weight;
  }

  const timestamp = totalWeight > 0 ? weightedSum / totalWeight : group[0].timestamp;

  // Calculate confidence based on number of sources and their weights
  const maxPossibleWeight = config.weights.transnetv2 + config.weights.pyscenedetect + config.weights.clip;
  const actualWeight = sources.reduce((sum, s) => sum + config.weights[s], 0);
  const confidence = actualWeight / maxPossibleWeight;

  return {
    timestamp: Math.round(timestamp * 1000) / 1000, // Round to 3 decimal places
    sources,
    confidence,
    weight: actualWeight,
  };
}

// ============================================
// Caching
// ============================================

async function getCachedCombinedResult(videoId: number): Promise<CombinedSceneResult | null> {
  try {
    const cached = await db.query.videoSceneCuts.findFirst({
      where: eq(schema.videoSceneCuts.videoId, videoId),
    });

    if (!cached) {
      return null;
    }

    // Check if this is a combined detection result (has detectorsUsed)
    const detectorsUsed = (cached as Record<string, unknown>).detectorsUsed as string[] | undefined;
    if (!detectorsUsed || detectorsUsed.length < 2) {
      // Not a combined result, need fresh detection
      return null;
    }

    const mergedCutsDetailed = (cached as Record<string, unknown>).mergedCutsDetailed as MergedCut[] | undefined;
    const mergeStrategy = ((cached as Record<string, unknown>).mergeStrategy as MergeStrategy) || 'weighted';
    const toleranceSeconds = ((cached as Record<string, unknown>).toleranceSeconds as number) || 0.75;
    const processingTimeMs = ((cached as Record<string, unknown>).processingTimeMs as number) || 0;

    // Reconstruct detector results from stored data
    const transnetCuts = (cached as Record<string, unknown>).transnetCuts as number[] | undefined;
    const pyscenedetectCuts = (cached as Record<string, unknown>).pyscenedetectCuts as number[] | undefined;
    const clipCuts = (cached as Record<string, unknown>).clipCuts as number[] | undefined;

    const detectorResults: DetectorResult[] = [];

    if (transnetCuts) {
      detectorResults.push({
        detector: 'transnetv2',
        cuts: transnetCuts,
        available: true,
        processingTimeMs: 0,
      });
    }

    if (pyscenedetectCuts) {
      detectorResults.push({
        detector: 'pyscenedetect',
        cuts: pyscenedetectCuts,
        available: true,
        processingTimeMs: 0,
      });
    }

    if (clipCuts) {
      detectorResults.push({
        detector: 'clip',
        cuts: clipCuts,
        available: true,
        processingTimeMs: 0,
      });
    }

    return {
      mergedCuts: cached.cuts,
      mergedCutsDetailed: mergedCutsDetailed || cached.cuts.map(t => ({
        timestamp: t,
        sources: detectorsUsed as DetectorName[],
        confidence: 1.0,
        weight: 1.0,
      })),
      detectorResults,
      sceneCount: cached.sceneCount,
      duration: cached.duration,
      mergeStrategy,
      toleranceSeconds,
      processingTimeMs,
      cached: true,
    };
  } catch (err) {
    console.error('[CombinedSceneDetection] Cache lookup error:', err);
    return null;
  }
}

async function cacheCombinedResult(
  videoId: number,
  result: CombinedSceneResult,
  config: CombinedDetectionConfig
): Promise<void> {
  try {
    // Delete any existing cache for this video
    await db.delete(schema.videoSceneCuts)
      .where(eq(schema.videoSceneCuts.videoId, videoId));

    // Extract individual detector cuts
    const transnetResult = result.detectorResults.find(r => r.detector === 'transnetv2');
    const pysceneResult = result.detectorResults.find(r => r.detector === 'pyscenedetect');
    const clipResult = result.detectorResults.find(r => r.detector === 'clip');

    const detectorsUsed = result.detectorResults
      .filter(r => r.available)
      .map(r => r.detector);

    // Insert combined result with extended fields
    await db.insert(schema.videoSceneCuts).values({
      videoId,
      cuts: result.mergedCuts,
      sceneCount: result.sceneCount,
      duration: result.duration,
      detector: 'combined',
      threshold: 0, // Not applicable for combined
      // Extended fields for combined detection
      transnetCuts: transnetResult?.cuts || null,
      pyscenedetectCuts: pysceneResult?.cuts || null,
      clipCuts: clipResult?.cuts || null,
      mergedCutsDetailed: result.mergedCutsDetailed,
      mergeStrategy: config.mergeStrategy,
      toleranceSeconds: config.toleranceSeconds,
      detectorsUsed,
      processingTimeMs: result.processingTimeMs,
    });

    console.log(`[CombinedSceneDetection] Cached combined result for video ${videoId}`);
  } catch (err) {
    console.error('[CombinedSceneDetection] Failed to cache result:', err);
    // Continue without caching - non-fatal
  }
}

// ============================================
// Utility Functions
// ============================================

/**
 * Clear cached combined scene detection results for a video.
 */
export async function clearCombinedSceneCache(videoId: number): Promise<void> {
  await db.delete(schema.videoSceneCuts)
    .where(eq(schema.videoSceneCuts.videoId, videoId));
  console.log(`[CombinedSceneDetection] Cleared cache for video ${videoId}`);
}

/**
 * Get merge strategy name for display.
 */
export function getMergeStrategyDescription(strategy: MergeStrategy): string {
  switch (strategy) {
    case 'weighted':
      return 'Weighted average (TransNet 1.0, CLIP 0.9, PyScene 0.8)';
    case 'union':
      return 'Union (all detected cuts)';
    case 'intersection':
      return 'Intersection (cuts from all 3 detectors)';
    case 'majority':
      return 'Majority (cuts from 2+ detectors)';
    default:
      return strategy;
  }
}

export default detectScenesCombined;
