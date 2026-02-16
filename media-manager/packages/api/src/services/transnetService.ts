/**
 * TransNetV2 Scene Detection Service
 *
 * HTTP client for the TransNetV2 neural shot boundary detection service.
 * Provides faster and more accurate scene detection than PySceneDetect,
 * especially for soft transitions (dissolves, fades).
 *
 * Integrates with container manager for on-demand startup and VRAM orchestration.
 */

import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { ensureContainerRunning, stopContainer, type AIServiceName } from './containerManager.js';
import { needsChunking, createVideoChunks, mergeChunkCuts, cleanupChunks, type VideoChunk } from './videoChunker.js';

const TRANSNET_URL = process.env.TRANSNET_URL || 'http://transnetv2:5005';
const TRANSNET_ENABLED = process.env.TRANSNET_ENABLED !== 'false';
const DEFAULT_TIMEOUT = 600000; // 10 minutes base timeout
const SERVICE_NAME: AIServiceName = 'transnetv2';

export interface TransNetConfig {
  baseUrl: string;
  enabled: boolean;
  timeout: number;
  threshold?: number;
}

export interface TransNetScene {
  start: number;      // Scene start timestamp in seconds
  end: number;        // Scene end timestamp in seconds
  duration: number;   // Scene duration in seconds
  keyframe: number;   // Suggested keyframe timestamp (midpoint or 1/3 for long scenes)
}

export interface TransNetResult {
  cuts: number[];           // Array of cut timestamps in seconds
  scenes: TransNetScene[];  // Full scene information with keyframes
  keyframes: number[];      // Just the keyframe timestamps
  sceneCount: number;       // Number of scenes detected
  duration: number;         // Video duration in seconds
  fps: number;              // Detected/estimated FPS
  frameCount: number;       // Total frames in video
  threshold: number;        // Prediction threshold used
  cached: boolean;          // Whether result was from cache
}

export interface TransNetHealth {
  status: string;
  model: string;
  threshold: number;
  minSceneLength: number;
}

/**
 * Get default TransNetV2 configuration
 */
export function getTransNetConfig(): TransNetConfig {
  return {
    baseUrl: TRANSNET_URL,
    enabled: TRANSNET_ENABLED,
    timeout: DEFAULT_TIMEOUT,
    threshold: parseFloat(process.env.TRANSNET_THRESHOLD || '0.5'),
  };
}

/**
 * Ensure TransNetV2 container is running and healthy.
 * Call this before making requests to the service.
 *
 * @returns true if service is ready, false otherwise
 */
export async function ensureTransNetRunning(): Promise<boolean> {
  const config = getTransNetConfig();

  if (!config.enabled) {
    console.log('[TransNetV2] Service disabled in config');
    return false;
  }

  console.log('[TransNetV2] Ensuring container is running...');
  const result = await ensureContainerRunning(SERVICE_NAME);

  if (!result.success) {
    console.error('[TransNetV2] Failed to start container:', result.error);
    return false;
  }

  if (result.wasStarted) {
    console.log(`[TransNetV2] Container started (${result.timeToHealthyMs}ms to healthy)`);
  }

  return true;
}

/**
 * Stop TransNetV2 container to free GPU VRAM.
 * Call this after processing is complete if VRAM is needed elsewhere.
 */
export async function stopTransNet(): Promise<void> {
  console.log('[TransNetV2] Stopping container to free VRAM...');
  await stopContainer(SERVICE_NAME);
}

/**
 * Check if TransNetV2 service is healthy
 */
export async function checkTransNetHealth(): Promise<TransNetHealth | null> {
  const config = getTransNetConfig();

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
      model: string;
      threshold: number;
      min_scene_length: number;
    };

    return {
      status: data.status,
      model: data.model,
      threshold: data.threshold,
      minSceneLength: data.min_scene_length,
    };
  } catch (err) {
    console.error('[TransNetV2] Health check failed:', err);
    return null;
  }
}

/**
 * Detect scenes using TransNetV2 neural network, with caching.
 *
 * @param videoId - Video ID for caching
 * @param videoPath - Path to video file
 * @param forceRefresh - Skip cache and re-detect
 * @returns Scene detection result with cut timestamps and keyframes
 */
export async function detectScenesTransNet(
  videoId: number,
  videoPath: string,
  forceRefresh = false,
  videoDuration?: number
): Promise<TransNetResult | null> {
  const config = getTransNetConfig();

  if (!config.enabled) {
    console.log('[TransNetV2] Service disabled, skipping detection');
    return null;
  }

  // Check cache first (unless force refresh)
  if (!forceRefresh) {
    const cached = await db.query.videoSceneCuts.findFirst({
      where: eq(schema.videoSceneCuts.videoId, videoId),
    });

    // Check if cached result was from TransNetV2 (detector field)
    if (cached && cached.detector === 'transnetv2') {
      console.log(`[TransNetV2] Using cached scene cuts for video ${videoId}: ${cached.sceneCount} scenes`);

      // Reconstruct scenes from cuts if needed
      const scenes: TransNetScene[] = [];
      const keyframes: number[] = [];
      for (let i = 0; i < cached.cuts.length - 1; i++) {
        const start = cached.cuts[i];
        const end = cached.cuts[i + 1];
        const duration = end - start;
        const keyframe = duration > 120
          ? start + duration / 3
          : start + duration / 2;
        scenes.push({ start, end, duration, keyframe });
        keyframes.push(keyframe);
      }

      return {
        cuts: cached.cuts,
        scenes,
        keyframes,
        sceneCount: cached.sceneCount,
        duration: cached.duration,
        fps: 30, // Not stored in cache, use default
        frameCount: Math.round(cached.duration * 30),
        threshold: cached.threshold,
        cached: true,
      };
    }
  }

  // Ensure container is running before calling service
  const serviceReady = await ensureTransNetRunning();
  if (!serviceReady) {
    console.warn('[TransNetV2] Service not available, returning null');
    return null;
  }

  // For long videos, use chunked processing to avoid OOM in the Python service
  if (videoDuration && needsChunking(videoDuration)) {
    console.log(`[TransNetV2] Video ${videoId} is ${videoDuration}s - using chunked processing`);
    return detectScenesTransNetChunked(videoId, videoPath, videoDuration, config);
  }

  // Call TransNetV2 service
  // Dynamic timeout: 2 minutes per minute of video, minimum DEFAULT_TIMEOUT
  const effectiveTimeout = videoDuration
    ? Math.max(config.timeout, videoDuration * 120 * 1000)
    : config.timeout;
  console.log(`[TransNetV2] Detecting scenes for video ${videoId}: ${videoPath} (timeout: ${Math.round(effectiveTimeout / 1000)}s)`);

  try {
    const response = await fetch(`${config.baseUrl}/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(effectiveTimeout),
      body: JSON.stringify({
        video_path: videoPath,
        threshold: config.threshold,
        extract_keyframes: true,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`TransNetV2 detection failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as {
      cuts: number[];
      scenes: TransNetScene[];
      keyframes: number[];
      scene_count: number;
      duration: number;
      fps: number;
      frame_count: number;
      threshold: number;
    };

    console.log(`[TransNetV2] Detected ${data.scene_count} scenes (${data.keyframes.length} keyframes) in ${data.duration}s video`);

    // Cache the result
    try {
      // Delete any existing cache for this video
      await db.delete(schema.videoSceneCuts)
        .where(eq(schema.videoSceneCuts.videoId, videoId));

      // Insert new cache entry (marked as transnetv2)
      await db.insert(schema.videoSceneCuts).values({
        videoId,
        cuts: data.cuts,
        sceneCount: data.scene_count,
        duration: data.duration,
        detector: 'transnetv2',
        threshold: data.threshold,
      });

      console.log(`[TransNetV2] Cached scene cuts for video ${videoId}`);
    } catch (cacheErr) {
      console.error('[TransNetV2] Failed to cache result:', cacheErr);
      // Continue without caching
    }

    return {
      cuts: data.cuts,
      scenes: data.scenes,
      keyframes: data.keyframes,
      sceneCount: data.scene_count,
      duration: data.duration,
      fps: data.fps,
      frameCount: data.frame_count,
      threshold: data.threshold,
      cached: false,
    };
  } catch (err) {
    console.error('[TransNetV2] Detection failed:', err);
    return null;
  }
}

/**
 * Process a long video in chunks, sending each chunk to the TransNetV2 container.
 * Merges results back into the original timeline.
 */
async function detectScenesTransNetChunked(
  videoId: number,
  videoPath: string,
  videoDuration: number,
  config: TransNetConfig
): Promise<TransNetResult | null> {
  const { chunks, chunkDir } = createVideoChunks(videoPath, videoDuration);

  if (chunks.length === 0) {
    console.error('[TransNetV2] No chunks created, falling back to null');
    cleanupChunks(chunkDir);
    return null;
  }

  console.log(`[TransNetV2] Processing ${chunks.length} chunks for video ${videoId}`);

  const chunkResults: Array<{ chunk: VideoChunk; cuts: number[] }> = [];
  let successCount = 0;

  try {
    for (const chunk of chunks) {
      // Per-chunk timeout: 2 min per minute of chunk, minimum 5 minutes
      const chunkTimeout = Math.round(Math.max(300000, chunk.duration * 120 * 1000));

      console.log(`[TransNetV2] Chunk ${chunk.index}: ${chunk.startTime}s - ${chunk.startTime + chunk.duration}s (timeout: ${Math.round(chunkTimeout / 1000)}s)`);

      try {
        const response = await fetch(`${config.baseUrl}/detect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(chunkTimeout),
          body: JSON.stringify({
            video_path: chunk.path,
            threshold: config.threshold,
            extract_keyframes: true,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error(`[TransNetV2] Chunk ${chunk.index} failed: ${response.status} - ${errorText}`);
          continue;
        }

        const data = await response.json() as {
          cuts: number[];
          scenes: TransNetScene[];
          keyframes: number[];
          scene_count: number;
          duration: number;
          fps: number;
          frame_count: number;
          threshold: number;
        };

        console.log(`[TransNetV2] Chunk ${chunk.index}: ${data.scene_count} scenes (${data.cuts.length} cuts)`);
        chunkResults.push({ chunk, cuts: data.cuts });
        successCount++;
      } catch (err) {
        console.error(`[TransNetV2] Chunk ${chunk.index} error:`, err);
        // Continue with remaining chunks - partial results are better than none
      }
    }

    if (successCount === 0) {
      console.error('[TransNetV2] All chunks failed');
      return null;
    }

    // Merge all chunk cuts into original timeline
    const mergedCuts = mergeChunkCuts(chunkResults);
    console.log(`[TransNetV2] Merged ${mergedCuts.length} cuts from ${successCount}/${chunks.length} chunks`);

    // Reconstruct scenes and keyframes from merged cuts
    const scenes: TransNetScene[] = [];
    const keyframes: number[] = [];
    for (let i = 0; i < mergedCuts.length - 1; i++) {
      const start = mergedCuts[i];
      const end = mergedCuts[i + 1];
      const duration = end - start;
      const keyframe = duration > 120
        ? start + duration / 3
        : start + duration / 2;
      scenes.push({ start, end, duration, keyframe });
      keyframes.push(keyframe);
    }

    const result: TransNetResult = {
      cuts: mergedCuts,
      scenes,
      keyframes,
      sceneCount: mergedCuts.length + 1,
      duration: videoDuration,
      fps: 30, // Not available from chunked processing
      frameCount: Math.round(videoDuration * 30),
      threshold: config.threshold || 0.5,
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
        detector: 'transnetv2',
        threshold: result.threshold,
      });

      console.log(`[TransNetV2] Cached merged scene cuts for video ${videoId}`);
    } catch (cacheErr) {
      console.error('[TransNetV2] Failed to cache merged result:', cacheErr);
    }

    return result;
  } finally {
    cleanupChunks(chunkDir);
  }
}

/**
 * Get keyframe timestamps for a video.
 * Returns one representative frame per scene.
 *
 * @param videoId - Video ID
 * @param videoPath - Path to video file
 * @returns Array of keyframe timestamps in seconds
 */
export async function getKeyframes(
  videoId: number,
  videoPath: string
): Promise<number[]> {
  const result = await detectScenesTransNet(videoId, videoPath);

  if (!result) {
    // Fallback: return evenly-spaced frames
    console.log('[TransNetV2] Fallback to fixed-interval keyframes');
    return [];
  }

  return result.keyframes;
}

/**
 * Extract keyframe images at the detected keyframe timestamps.
 * Uses FFmpeg to extract frames at the specified timestamps.
 *
 * @param videoPath - Path to video file
 * @param keyframes - Array of keyframe timestamps
 * @param outputDir - Directory to save extracted frames
 * @returns Array of paths to extracted frame images
 */
export async function extractKeyframeImages(
  videoPath: string,
  keyframes: number[],
  outputDir: string
): Promise<string[]> {
  const { execSync } = await import('child_process');
  const { mkdirSync } = await import('fs');
  const { join } = await import('path');

  // Ensure output directory exists
  mkdirSync(outputDir, { recursive: true });

  const framePaths: string[] = [];

  for (let i = 0; i < keyframes.length; i++) {
    const timestamp = keyframes[i];
    const outputPath = join(outputDir, `keyframe_${i.toString().padStart(4, '0')}_${timestamp.toFixed(2)}s.jpg`);

    try {
      // Use FFmpeg to extract single frame at timestamp
      execSync(
        `ffmpeg -ss ${timestamp} -i "${videoPath}" -vframes 1 -q:v 2 "${outputPath}" -y`,
        { stdio: 'pipe' }
      );
      framePaths.push(outputPath);
    } catch (err) {
      console.error(`[TransNetV2] Failed to extract frame at ${timestamp}s:`, err);
    }
  }

  console.log(`[TransNetV2] Extracted ${framePaths.length}/${keyframes.length} keyframes`);
  return framePaths;
}
