/**
 * Quickie Generator Service
 *
 * Extracts a 60-second clip (30s before, 30s after reaction timestamp)
 * from a video and adds it to the user's "My Quickies" playlist.
 */

import { db, schema } from '../db/index.js';
import { eq, and, sql } from 'drizzle-orm';
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { basename, join } from 'path';
import type { QuickieGenerateParams } from '../db/schema.js';
import { generateThumbnail } from './ffprobe.js';
import { autoTagPublicMediaWithPerformers } from '../routes/faces.js';

// Output directory for quickies
const QUICKIES_PATH = process.env.QUICKIES_PATH || '/media/quickies';
const THUMBNAILS_PATH = process.env.THUMBNAILS_PATH || '/app/data/thumbnails';

// Clip duration settings
const TARGET_CLIP_DURATION = 60; // seconds
const HALF_DURATION = 30; // seconds before/after reaction

// Cached encoder detection (persists for service lifetime)
// NOTE: Clear cache by restarting the service if encoder settings change
let cachedEncoder: { video: string; videoOpts: string[] } | null = null;

export interface QuickieProgress {
  stage: 'pending' | 'extracting' | 'saving' | 'completed' | 'failed';
  percent: number;
  message: string;
}

export type ProgressCallback = (progress: QuickieProgress) => void;

export interface QuickieResult {
  mediaId: number;
  playlistId: number;
  filename: string;
  path: string;
  duration: number;
}

/**
 * Calculate clip bounds with edge case handling
 */
export function calculateClipBounds(
  timestamp: number,
  videoDuration: number
): { start: number; end: number; duration: number } {
  // Handle case where video is shorter than target duration
  if (videoDuration <= TARGET_CLIP_DURATION) {
    return {
      start: 0,
      end: videoDuration,
      duration: videoDuration,
    };
  }

  let start = timestamp - HALF_DURATION;
  let end = timestamp + HALF_DURATION;

  // Handle reaction near start of video
  if (start < 0) {
    start = 0;
    end = Math.min(TARGET_CLIP_DURATION, videoDuration);
  }

  // Handle reaction near end of video
  if (end > videoDuration) {
    end = videoDuration;
    start = Math.max(0, videoDuration - TARGET_CLIP_DURATION);
  }

  return {
    start,
    end,
    duration: end - start,
  };
}

/**
 * Detect available video encoder (NVENC vs CPU)
 * Results are cached for the service lifetime to avoid spawning FFmpeg every time
 */
async function detectEncoder(): Promise<{
  video: string;
  videoOpts: string[];
}> {
  // Return cached result if available
  if (cachedEncoder) {
    return cachedEncoder;
  }

  const result = await new Promise<{ video: string; videoOpts: string[] }>((resolve) => {
    const ffmpeg = spawn('ffmpeg', ['-encoders']);
    let output = '';

    ffmpeg.stdout.on('data', (data) => {
      output += data.toString();
    });

    ffmpeg.on('close', () => {
      // Check for NVENC support
      if (output.includes('hevc_nvenc')) {
        resolve({
          video: 'hevc_nvenc',
          videoOpts: [
            '-preset', 'p5',           // Better quality than p4 with minimal speed loss
            '-cq', '20',               // Lower CQ = better quality (NVENC CQ 20 ≈ libx265 CRF 23)
            '-rc', 'vbr',
            '-b:v', '0',               // Unconstrained VBR for true constant quality
            '-spatial-aq', '1',         // Adaptive quantization reduces blocking artifacts
            '-temporal-aq', '1',        // Temporal AQ improves quality in motion
            '-aq-strength', '12',       // AQ strength (1-15, 12 = strong artifact reduction)
            '-rc-lookahead', '32',      // Lookahead frames for better rate allocation
            '-bf', '3',                 // B-frames for 10-15% better compression efficiency
            '-gpu', '0',
            '-tag:v', 'hvc1',
            '-g', '60',                // Keyframe every 2s at 30fps for fast seeking
          ],
        });
      } else {
        // Fallback to CPU
        resolve({
          video: 'libx265',
          videoOpts: [
            '-preset', 'medium',
            '-crf', '21',
            '-tag:v', 'hvc1',
            '-x265-params', 'keyint=60:min-keyint=30:bframes=3',  // Fast seeking + B-frames for quality
          ],
        });
      }
    });

    ffmpeg.on('error', () => {
      resolve({
        video: 'libx265',
        videoOpts: ['-preset', 'medium', '-crf', '21', '-tag:v', 'hvc1'],
      });
    });
  });

  // Cache the result
  cachedEncoder = result;
  console.log(`[QuickieGen] Encoder detected and cached: ${result.video}`);
  return result;
}

/**
 * Run FFmpeg command and return promise
 */
function runFFmpeg(args: string[], onProgress?: (percent: number) => void, totalDuration?: number): Promise<void> {
  return new Promise((resolve, reject) => {
    console.log(`[QuickieGen] ffmpeg ${args.join(' ')}`);
    const ffmpeg = spawn('ffmpeg', args, { stdio: ['pipe', 'pipe', 'pipe'] });

    let stderr = '';
    ffmpeg.stderr?.on('data', (data) => {
      stderr += data.toString();

      // Parse progress from FFmpeg output
      if (onProgress && totalDuration) {
        const timeMatch = stderr.match(/time=(\d{2}):(\d{2}):(\d{2})\.(\d{2})/);
        if (timeMatch) {
          const hours = parseInt(timeMatch[1], 10);
          const minutes = parseInt(timeMatch[2], 10);
          const seconds = parseInt(timeMatch[3], 10);
          const currentTime = hours * 3600 + minutes * 60 + seconds;
          const percent = Math.min(95, Math.floor((currentTime / totalDuration) * 100));
          onProgress(percent);
        }
      }
    });

    ffmpeg.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-500)}`));
      }
    });

    ffmpeg.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * Extract a clip from source video
 */
async function extractClip(
  sourcePath: string,
  startTime: number,
  duration: number,
  outputPath: string,
  encoder: { video: string; videoOpts: string[] },
  onProgress?: (percent: number) => void
): Promise<void> {
  const args = [
    '-y',
    '-ss', startTime.toString(),
    '-t', duration.toString(),
    '-i', sourcePath,
    '-c:v', encoder.video,
    ...encoder.videoOpts,
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    outputPath,
  ];

  await runFFmpeg(args, onProgress, duration);
}

/**
 * Format timestamp for filename (DD-MM-YYYY)
 */
function formatDateForFilename(): string {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  return `${day}-${month}-${year}`;
}

/**
 * Format duration for filename
 */
function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${Math.round(seconds)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return secs > 0 ? `${mins}m${secs}s` : `${mins}m`;
}

/**
 * Find or create the user's "My Quickies" playlist
 * Uses UPSERT pattern with ON CONFLICT to prevent race conditions
 */
async function findOrCreateQuickiesPlaylist(userId: number, username: string): Promise<number> {
  const playlistName = 'My Quickies';

  // Use ON CONFLICT DO UPDATE to atomically find or create
  // The unique index on (userId, name) prevents duplicates
  const [playlist] = await db.insert(schema.playlists).values({
    userId,
    name: playlistName,
    description: `Auto-generated quickies for ${username}`,
    isPublic: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  .onConflictDoUpdate({
    target: [schema.playlists.userId, schema.playlists.name],
    set: {
      updatedAt: new Date(),
    },
  })
  .returning();

  if (playlist.videoCount === 0) {
    console.log(`[QuickieGen] Created "My Quickies" playlist for user ${username} (ID: ${playlist.id})`);
  }
  return playlist.id;
}

/**
 * Add media to playlist
 * Uses atomic INSERT with subquery to prevent position race conditions
 */
async function addToPlaylist(playlistId: number, mediaId: number): Promise<void> {
  // Atomic insert with position calculated in the same query
  // This prevents race conditions where multiple concurrent inserts get the same position
  await db.execute(sql`
    INSERT INTO playlist_videos (playlist_id, media_id, position, added_at)
    SELECT ${playlistId}, ${mediaId}, COALESCE(MAX(position), -1) + 1, NOW()
    FROM playlist_videos
    WHERE playlist_id = ${playlistId}
    ON CONFLICT (playlist_id, media_id) DO NOTHING
  `);

  // Update playlist counters
  await db.update(schema.playlists)
    .set({
      videoCount: sql`${schema.playlists.videoCount} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(schema.playlists.id, playlistId));
}

/**
 * Get video quality from media path or filename
 */
function detectQuality(filename: string): string {
  const qualityMatch = filename.match(/\[(4K|1440p|1080p|720p|480p|SD)\]/i);
  if (qualityMatch) {
    return qualityMatch[1];
  }
  return '1080p'; // Default
}

/**
 * Get video orientation from media
 */
function detectOrientation(filename: string): 'H' | 'V' {
  const orientationMatch = filename.match(/\[(H|V)\]/i);
  if (orientationMatch) {
    return orientationMatch[1].toUpperCase() as 'H' | 'V';
  }
  return 'H'; // Default to horizontal
}

/**
 * Sanitize a string for safe use in filenames
 * Removes characters that are problematic for shells or filesystems
 */
function sanitizeForFilename(str: string): string {
  return str
    .replace(/[`$\\'"!<>|;&*?]/g, '') // Remove shell-unsafe characters
    .replace(/[/:]/g, '-') // Replace path separators
    .trim();
}

/**
 * Main quickie generation pipeline
 */
export async function executeQuickieGeneration(
  params: QuickieGenerateParams,
  onProgress: ProgressCallback
): Promise<QuickieResult> {
  const { userId, username, mediaId, timestamp, actualStartTime, actualEndTime, sourceMediaPath } = params;

  onProgress({ stage: 'pending', percent: 0, message: 'Initializing quickie generation...' });

  // Verify source file exists
  if (!existsSync(sourceMediaPath)) {
    throw new Error(`Source video not found: ${sourceMediaPath}`);
  }

  // Detect encoder
  onProgress({ stage: 'extracting', percent: 5, message: 'Detecting encoder...' });
  const encoder = await detectEncoder();
  console.log(`[QuickieGen] Using encoder: ${encoder.video}`);

  // Calculate duration
  const duration = actualEndTime - actualStartTime;

  // Get source media info for quality/orientation
  const sourceMedia = await db.query.publicMedia.findFirst({
    where: eq(schema.publicMedia.id, mediaId),
  });

  const quality = sourceMedia?.quality || detectQuality(sourceMediaPath);
  const orientation = sourceMedia?.orientation || detectOrientation(sourceMediaPath);

  // Generate filename
  const dateStr = formatDateForFilename();
  const durationStr = formatDuration(duration);
  const safeUsername = sanitizeForFilename(username);
  const sourceBasename = sanitizeForFilename(
    basename(sourceMediaPath, '.mp4')
      .replace(/\s*\[.*?\]\s*/g, '') // Remove metadata tags
      .trim()
  ).substring(0, 50); // Limit length

  // Add timestamp to ensure uniqueness (HHMMSS)
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;

  const filename = `${safeUsername} - Quickie - ${sourceBasename} [${dateStr}] [${timeStr}] [${durationStr}] [${quality}] [E] [${orientation}].mp4`;
  const outputPath = `${QUICKIES_PATH}/${filename}`;

  // Extract clip
  onProgress({ stage: 'extracting', percent: 10, message: `Extracting ${durationStr} clip...` });

  await extractClip(
    sourceMediaPath,
    actualStartTime,
    duration,
    outputPath,
    encoder,
    (percent) => {
      onProgress({
        stage: 'extracting',
        percent: 10 + Math.floor(percent * 0.7), // 10-80%
        message: `Extracting clip... ${percent}%`,
      });
    }
  );

  onProgress({ stage: 'saving', percent: 82, message: 'Generating thumbnail...' });

  // Generate thumbnail
  const thumbnailFilename = `quickie_${userId}_${Date.now()}.jpg`;
  const thumbnailFullPath = join(THUMBNAILS_PATH, thumbnailFilename);
  const thumbnailPath = `/thumbnails/${thumbnailFilename}`;

  try {
    await generateThumbnail(outputPath, thumbnailFullPath, duration);
    console.log(`[QuickieGen] Generated thumbnail: ${thumbnailFullPath}`);
  } catch (err) {
    console.error(`[QuickieGen] Failed to generate thumbnail:`, err);
    // Continue without thumbnail - not critical
  }

  onProgress({ stage: 'saving', percent: 88, message: 'Saving to library...' });

  // Create publicMedia entry
  const [newMedia] = await db.insert(schema.publicMedia).values({
    path: outputPath,
    filename,
    category: 'quickies',
    durationSeconds: Math.round(duration),
    quality,
    orientation,
    uploaderId: userId,
    thumbnailPath: existsSync(thumbnailFullPath) ? thumbnailPath : null,
    createdAt: new Date(),
  }).returning();

  console.log(`[QuickieGen] Created publicMedia entry ID: ${newMedia.id}`);

  // Copy performers from source public media (quickies are made from existing publicMedia)
  try {
    const sourceMedia = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.path, sourceMediaPath),
    });
    if (sourceMedia) {
      const sourcePerformers = await db.query.publicMediaPerformers.findMany({
        where: eq(schema.publicMediaPerformers.mediaId, sourceMedia.id),
      });
      for (const sp of sourcePerformers) {
        await db.insert(schema.publicMediaPerformers).values({
          mediaId: newMedia.id,
          performerId: sp.performerId,
        }).onConflictDoNothing();
      }
      if (sourcePerformers.length > 0) {
        console.log(`[QuickieGen] Copied ${sourcePerformers.length} performer(s) from source media`);
      }
    }
  } catch (copyErr) {
    console.warn('[QuickieGen] Copying performers from source failed:', copyErr);
  }

  // Fallback: Auto-tag with performers from source video's digest (if any)
  try {
    await autoTagPublicMediaWithPerformers(newMedia.id, sourceMediaPath);
  } catch (perfTagErr) {
    console.warn('[QuickieGen] Auto-tagging performers failed:', perfTagErr);
  }

  // Find or create playlist
  onProgress({ stage: 'saving', percent: 90, message: 'Adding to playlist...' });
  const playlistId = await findOrCreateQuickiesPlaylist(userId, username);

  // Add to playlist
  await addToPlaylist(playlistId, newMedia.id);

  onProgress({ stage: 'completed', percent: 100, message: 'Quickie created successfully!' });

  return {
    mediaId: newMedia.id,
    playlistId,
    filename,
    path: outputPath,
    duration,
  };
}
