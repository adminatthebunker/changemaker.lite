/**
 * Video Chunker Service
 *
 * Splits long videos into temporal chunks for scene detection services
 * that can't handle the full frame count in a single request.
 * Uses FFmpeg stream copy (no re-encoding) for near-instant splitting.
 */

import { execSync } from 'child_process';
import { mkdirSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';

const TEMP_DIR = process.env.DIGEST_TEMP_DIR || '/app/data/digest_temp';

// Chunk files must be on a path shared between the API and detection containers.
// /media/local is mounted rw in API and ro in scene-detection + transnetv2.
const CHUNK_SHARED_DIR = process.env.SCENE_CHUNK_DIR || '/media/local/.digest_chunks';

export interface ChunkConfig {
  /** Duration of each chunk in seconds (default: 1800 = 30 min) */
  chunkDuration: number;
  /** Overlap between chunks in seconds (default: 5) */
  chunkOverlap: number;
  /** Only chunk videos longer than this in seconds (default: 3600 = 60 min) */
  chunkThreshold: number;
}

export interface VideoChunk {
  /** Path to the temporary chunk file */
  path: string;
  /** Start time of this chunk in the original video (seconds) */
  startTime: number;
  /** Duration of this chunk (seconds) */
  duration: number;
  /** Index of this chunk (0-based) */
  index: number;
}

const DEFAULT_CONFIG: ChunkConfig = {
  chunkDuration: parseInt(process.env.SCENE_CHUNK_DURATION || '1800', 10),
  chunkOverlap: parseInt(process.env.SCENE_CHUNK_OVERLAP || '5', 10),
  chunkThreshold: parseInt(process.env.SCENE_CHUNK_THRESHOLD || '3600', 10),
};

/**
 * Check if a video needs chunking based on its duration.
 */
export function needsChunking(videoDuration: number, config?: Partial<ChunkConfig>): boolean {
  const threshold = config?.chunkThreshold ?? DEFAULT_CONFIG.chunkThreshold;
  return videoDuration > threshold;
}

/**
 * Create temporary video chunks using FFmpeg stream copy.
 * Each chunk overlaps the next by `chunkOverlap` seconds to catch boundary cuts.
 *
 * @returns Array of chunk info with file paths and time offsets
 */
export function createVideoChunks(
  videoPath: string,
  videoDuration: number,
  config?: Partial<ChunkConfig>
): { chunks: VideoChunk[]; chunkDir: string } {
  const chunkDuration = config?.chunkDuration ?? DEFAULT_CONFIG.chunkDuration;
  const chunkOverlap = config?.chunkOverlap ?? DEFAULT_CONFIG.chunkOverlap;

  const chunkDir = join(CHUNK_SHARED_DIR, `chunks_${randomUUID()}`);
  mkdirSync(chunkDir, { recursive: true });

  const chunks: VideoChunk[] = [];
  let startTime = 0;
  let index = 0;

  while (startTime < videoDuration) {
    const remaining = videoDuration - startTime;
    const duration = Math.min(chunkDuration + chunkOverlap, remaining);

    // Skip tiny trailing chunks (less than 5 seconds of unique content)
    if (index > 0 && remaining <= chunkOverlap) {
      break;
    }

    const chunkPath = join(chunkDir, `chunk_${index.toString().padStart(3, '0')}.mp4`);

    try {
      execSync(
        `ffmpeg -ss ${startTime} -t ${duration} -i "${videoPath}" -c copy -avoid_negative_ts make_zero "${chunkPath}" -y`,
        { stdio: 'pipe', timeout: 60000 }
      );

      chunks.push({
        path: chunkPath,
        startTime,
        duration,
        index,
      });

      console.log(`[VideoChunker] Created chunk ${index}: ${startTime}s - ${startTime + duration}s (${duration}s)`);
    } catch (err) {
      console.error(`[VideoChunker] Failed to create chunk ${index} at ${startTime}s:`, err);
      // Continue with remaining chunks
    }

    startTime += chunkDuration; // Advance by chunkDuration (not duration, so overlap works)
    index++;
  }

  console.log(`[VideoChunker] Created ${chunks.length} chunks from ${videoDuration}s video in ${chunkDir}`);
  return { chunks, chunkDir };
}

/**
 * Merge cut timestamps from multiple chunks back into original video timeline.
 * Offsets each chunk's cuts by its start time and deduplicates within tolerance.
 *
 * @param chunkResults - Array of { chunk, cuts } from each processed chunk
 * @param tolerance - Deduplication tolerance in seconds (default: 1.0)
 * @returns Sorted, deduplicated array of cut timestamps in the original timeline
 */
export function mergeChunkCuts(
  chunkResults: Array<{ chunk: VideoChunk; cuts: number[] }>,
  tolerance = 1.0
): number[] {
  // Offset all cuts by their chunk's start time
  const allCuts: number[] = [];
  for (const { chunk, cuts } of chunkResults) {
    for (const cut of cuts) {
      allCuts.push(cut + chunk.startTime);
    }
  }

  // Sort ascending
  allCuts.sort((a, b) => a - b);

  // Deduplicate within tolerance window
  if (allCuts.length === 0) return [];

  const merged: number[] = [allCuts[0]];
  for (let i = 1; i < allCuts.length; i++) {
    if (allCuts[i] - merged[merged.length - 1] > tolerance) {
      merged.push(allCuts[i]);
    }
  }

  return merged;
}

/**
 * Clean up temporary chunk files.
 */
export function cleanupChunks(chunkDir: string): void {
  try {
    if (existsSync(chunkDir)) {
      rmSync(chunkDir, { recursive: true, force: true });
      console.log(`[VideoChunker] Cleaned up chunk directory: ${chunkDir}`);
    }
  } catch (err) {
    console.error(`[VideoChunker] Failed to clean up ${chunkDir}:`, err);
  }
}
