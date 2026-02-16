/**
 * Scene Detection Service
 *
 * HTTP client for the PySceneDetect service.
 * Detects hard cuts in videos and caches results for clip boundary snapping.
 */

import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { needsChunking, createVideoChunks, mergeChunkCuts, cleanupChunks, type VideoChunk } from './videoChunker.js';

const SCENE_DETECTION_URL = process.env.SCENE_DETECTION_URL || 'http://scene-detection:5004';
const SCENE_DETECTION_ENABLED = process.env.SCENE_DETECTION_ENABLED !== 'false';
const DEFAULT_TIMEOUT = 600000; // 10 minutes base timeout

export interface SceneDetectionConfig {
  baseUrl: string;
  enabled: boolean;
  timeout: number;
  threshold?: number;
  detector?: 'content' | 'adaptive';
}

export interface SceneDetectionResult {
  cuts: number[];           // Array of cut timestamps in seconds
  sceneCount: number;       // Number of scenes detected
  duration: number;         // Video duration in seconds
  detector: string;         // Detector type used
  threshold: number;        // Threshold used
  cached: boolean;          // Whether result was from cache
}

export interface SceneDetectionHealth {
  status: string;
  contentThreshold: number;
  minSceneLen: number;
}

/**
 * Get default scene detection configuration
 */
export function getSceneDetectionConfig(): SceneDetectionConfig {
  return {
    baseUrl: SCENE_DETECTION_URL,
    enabled: SCENE_DETECTION_ENABLED,
    timeout: DEFAULT_TIMEOUT,
    threshold: parseFloat(process.env.SCENE_CONTENT_THRESHOLD || '27.0'),
    detector: 'content',
  };
}

/**
 * Check if scene detection service is healthy
 */
export async function checkSceneDetectionHealth(): Promise<SceneDetectionHealth | null> {
  const config = getSceneDetectionConfig();

  if (!config.enabled) {
    return null;
  }

  try {
    const response = await fetch(`${config.baseUrl}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json() as {
      status: string;
      content_threshold: number;
      min_scene_len: number;
    };

    return {
      status: data.status,
      contentThreshold: data.content_threshold,
      minSceneLen: data.min_scene_len,
    };
  } catch (err) {
    console.error('[SceneDetection] Health check failed:', err);
    return null;
  }
}

/**
 * Detect scenes in a video, using cached results if available.
 *
 * @param videoId - Video ID for caching
 * @param videoPath - Path to video file
 * @param forceRefresh - Skip cache and re-detect
 * @returns Scene detection result with cut timestamps
 */
export async function detectScenes(
  videoId: number,
  videoPath: string,
  forceRefresh = false,
  videoDuration?: number
): Promise<SceneDetectionResult | null> {
  const config = getSceneDetectionConfig();

  if (!config.enabled) {
    console.log('[SceneDetection] Service disabled, skipping detection');
    return null;
  }

  // Check cache first (unless force refresh)
  if (!forceRefresh) {
    const cached = await db.query.videoSceneCuts.findFirst({
      where: eq(schema.videoSceneCuts.videoId, videoId),
    });

    if (cached) {
      console.log(`[SceneDetection] Using cached scene cuts for video ${videoId}: ${cached.sceneCount} scenes`);
      return {
        cuts: cached.cuts,
        sceneCount: cached.sceneCount,
        duration: cached.duration,
        detector: cached.detector,
        threshold: cached.threshold,
        cached: true,
      };
    }
  }

  // For long videos, use chunked processing to avoid OOM in the Python service
  if (videoDuration && needsChunking(videoDuration)) {
    console.log(`[SceneDetection] Video ${videoId} is ${videoDuration}s - using chunked processing`);
    return detectScenesChunked(videoId, videoPath, videoDuration, config);
  }

  // Call scene detection service
  // Dynamic timeout: 2 minutes per minute of video, minimum DEFAULT_TIMEOUT
  const effectiveTimeout = videoDuration
    ? Math.max(config.timeout, videoDuration * 120 * 1000)
    : config.timeout;
  console.log(`[SceneDetection] Detecting scenes for video ${videoId}: ${videoPath} (timeout: ${Math.round(effectiveTimeout / 1000)}s)`);

  try {
    const response = await fetch(`${config.baseUrl}/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(effectiveTimeout),
      body: JSON.stringify({
        video_path: videoPath,
        threshold: config.threshold,
        detector: config.detector,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Scene detection failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as {
      cuts: number[];
      scene_count: number;
      duration: number;
      detector: string;
      threshold: number;
    };

    console.log(`[SceneDetection] Detected ${data.scene_count} scenes (${data.cuts.length} cuts) in ${data.duration}s video`);

    // Cache the result
    try {
      // Delete any existing cache for this video
      await db.delete(schema.videoSceneCuts)
        .where(eq(schema.videoSceneCuts.videoId, videoId));

      // Insert new cache entry
      await db.insert(schema.videoSceneCuts).values({
        videoId,
        cuts: data.cuts,
        sceneCount: data.scene_count,
        duration: data.duration,
        detector: data.detector,
        threshold: data.threshold,
      });

      console.log(`[SceneDetection] Cached scene cuts for video ${videoId}`);
    } catch (cacheErr) {
      console.error('[SceneDetection] Failed to cache result:', cacheErr);
      // Continue without caching
    }

    return {
      cuts: data.cuts,
      sceneCount: data.scene_count,
      duration: data.duration,
      detector: data.detector,
      threshold: data.threshold,
      cached: false,
    };
  } catch (err) {
    console.error('[SceneDetection] Detection failed:', err);
    return null;
  }
}

/**
 * Process a long video in chunks, sending each chunk to the scene detection container.
 * Merges results back into the original timeline.
 */
async function detectScenesChunked(
  videoId: number,
  videoPath: string,
  videoDuration: number,
  config: SceneDetectionConfig
): Promise<SceneDetectionResult | null> {
  const { chunks, chunkDir } = createVideoChunks(videoPath, videoDuration);

  if (chunks.length === 0) {
    console.error('[SceneDetection] No chunks created, falling back to null');
    cleanupChunks(chunkDir);
    return null;
  }

  console.log(`[SceneDetection] Processing ${chunks.length} chunks for video ${videoId}`);

  const chunkResults: Array<{ chunk: VideoChunk; cuts: number[] }> = [];
  let successCount = 0;

  try {
    for (const chunk of chunks) {
      // Per-chunk timeout: 2 min per minute of chunk, minimum 5 minutes
      const chunkTimeout = Math.round(Math.max(300000, chunk.duration * 120 * 1000));

      console.log(`[SceneDetection] Chunk ${chunk.index}: ${chunk.startTime}s - ${chunk.startTime + chunk.duration}s (timeout: ${Math.round(chunkTimeout / 1000)}s)`);

      try {
        const response = await fetch(`${config.baseUrl}/detect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(chunkTimeout),
          body: JSON.stringify({
            video_path: chunk.path,
            threshold: config.threshold,
            detector: config.detector,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error(`[SceneDetection] Chunk ${chunk.index} failed: ${response.status} - ${errorText}`);
          continue;
        }

        const data = await response.json() as {
          cuts: number[];
          scene_count: number;
          duration: number;
          detector: string;
          threshold: number;
        };

        console.log(`[SceneDetection] Chunk ${chunk.index}: ${data.scene_count} scenes (${data.cuts.length} cuts)`);
        chunkResults.push({ chunk, cuts: data.cuts });
        successCount++;
      } catch (err) {
        console.error(`[SceneDetection] Chunk ${chunk.index} error:`, err);
        // Continue with remaining chunks - partial results are better than none
      }
    }

    if (successCount === 0) {
      console.error('[SceneDetection] All chunks failed');
      return null;
    }

    // Merge all chunk cuts into original timeline
    const mergedCuts = mergeChunkCuts(chunkResults);
    console.log(`[SceneDetection] Merged ${mergedCuts.length} cuts from ${successCount}/${chunks.length} chunks`);

    const result: SceneDetectionResult = {
      cuts: mergedCuts,
      sceneCount: mergedCuts.length + 1,
      duration: videoDuration,
      detector: config.detector || 'content',
      threshold: config.threshold || 27.0,
      cached: false,
    };

    // Cache the merged result
    try {
      await db.delete(schema.videoSceneCuts)
        .where(eq(schema.videoSceneCuts.videoId, videoId));

      await db.insert(schema.videoSceneCuts).values({
        videoId,
        cuts: result.cuts,
        sceneCount: result.sceneCount,
        duration: result.duration,
        detector: result.detector,
        threshold: result.threshold,
      });

      console.log(`[SceneDetection] Cached merged scene cuts for video ${videoId}`);
    } catch (cacheErr) {
      console.error('[SceneDetection] Failed to cache merged result:', cacheErr);
    }

    return result;
  } finally {
    cleanupChunks(chunkDir);
  }
}

/**
 * Get cached scene cuts for a video (without re-detecting)
 */
export async function getCachedSceneCuts(videoId: number): Promise<number[] | null> {
  const cached = await db.query.videoSceneCuts.findFirst({
    where: eq(schema.videoSceneCuts.videoId, videoId),
  });

  return cached?.cuts ?? null;
}

/**
 * Clear cached scene cuts for a video
 */
export async function clearSceneCutsCache(videoId: number): Promise<void> {
  await db.delete(schema.videoSceneCuts)
    .where(eq(schema.videoSceneCuts.videoId, videoId));
}

/**
 * Snap clip boundaries to the nearest scene cuts.
 *
 * @param startTime - Original clip start time
 * @param endTime - Original clip end time
 * @param cuts - Array of scene cut timestamps (sorted ascending)
 * @param thresholdSeconds - Only snap if distance to cut is within this threshold (0 = always snap)
 * @returns Snapped start and end times, plus whether snapping occurred
 */
export function snapToSceneBoundaries(
  startTime: number,
  endTime: number,
  cuts: number[],
  thresholdSeconds: number = 0
): { startTime: number; endTime: number; didSnap: boolean } {
  if (!cuts || cuts.length === 0) {
    return { startTime, endTime, didSnap: false };
  }

  // Find nearest cut <= startTime (snap backward to scene start)
  const nearestStartCut = cuts.filter(c => c <= startTime).pop() ?? 0;
  const startDistance = startTime - nearestStartCut;

  // Find nearest cut >= endTime (snap forward to scene end)
  const nearestEndCut = cuts.find(c => c >= endTime) ?? endTime;
  const endDistance = nearestEndCut - endTime;

  // Only snap if within threshold (or threshold is 0 = always snap)
  const shouldSnapStart = thresholdSeconds === 0 || startDistance <= thresholdSeconds;
  const shouldSnapEnd = thresholdSeconds === 0 || endDistance <= thresholdSeconds;

  const snappedStart = shouldSnapStart ? nearestStartCut : startTime;
  const snappedEnd = shouldSnapEnd ? nearestEndCut : endTime;
  const didSnap = shouldSnapStart || shouldSnapEnd;

  // Log significant snaps
  if (didSnap && (startDistance > 0.5 || endDistance > 0.5)) {
    console.log(`[SceneDetection] Snapped clip from ${startTime.toFixed(1)}-${endTime.toFixed(1)}s to ${snappedStart.toFixed(1)}-${snappedEnd.toFixed(1)}s (threshold=${thresholdSeconds}s, Δstart=${startDistance.toFixed(1)}s${shouldSnapStart ? '' : ' (skipped)'}, Δend=${endDistance.toFixed(1)}s${shouldSnapEnd ? '' : ' (skipped)'})`);
  }

  return { startTime: snappedStart, endTime: snappedEnd, didSnap };
}
