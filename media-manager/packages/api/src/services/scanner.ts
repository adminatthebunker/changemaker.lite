import { glob } from 'glob';
import { basename, dirname, join } from 'path';
import { existsSync, mkdirSync, unlinkSync } from 'fs';
import { db, schema, type DirectoryType } from '../db/index.js';
import { eq, like, or, and, lt, inArray } from 'drizzle-orm';
import { getVideoMetadata, generateThumbnail, validateVideo, calculateFileHash } from './ffprobe.js';

const MEDIA_PATH = process.env.MEDIA_PATH || '/media';
const PUBLIC_DIR = process.env.PUBLIC_DIR || '/media/public/curated';
const SOURCE_LIBRARY = process.env.SOURCE_LIBRARY || '/media/studios';
const GIFS_PATH = process.env.GIFS_PATH || '/media/gifs';
const PLAYBACK_PATH = process.env.PLAYBACK_PATH || '/media/playback';
const COMPILATIONS_PATH = process.env.COMPILATIONS_PATH || '/media/compilations';
const VIDEOS_PATH = process.env.VIDEOS_PATH || '/media/videos';
const INBOX_PATH = process.env.INBOX_PATH || '/media/inbox';
const QUICKIES_PATH = process.env.QUICKIES_PATH || '/media/quickies';
const DATA_DIR = process.env.DATA_DIR || join(dirname(import.meta.url), '../../../../data').replace('file:', '');
const THUMBNAILS_DIR = join(DATA_DIR, 'thumbnails');

// Batch size for database inserts
const BATCH_SIZE = 50;

// Type for video data ready to insert
interface VideoInsertData {
  path: string;
  filename: string;
  studio: string | null;
  performer: string | null;
  title: string | null;
  durationSeconds: number;
  quality: string;
  orientation: 'H' | 'V';
  hasAudio: boolean;
  fileSize: number;
  width: number;
  height: number;
  lastValidated: Date;
  isValid: boolean;
  createdAt: Date;
  directoryType: DirectoryType | null;
}

// Fingerprint for identifying videos across path changes
interface VideoFingerprint {
  durationSeconds: number;
  fileSize: number;
  width: number;
  height: number;
}

/**
 * Find videos matching a fingerprint (for detecting moved files)
 */
async function findByFingerprint(fp: VideoFingerprint): Promise<(typeof schema.videos.$inferSelect)[]> {
  return db.query.videos.findMany({
    where: (videos, { and, eq }) => and(
      eq(videos.durationSeconds, fp.durationSeconds),
      eq(videos.fileSize, fp.fileSize),
      eq(videos.width, fp.width),
      eq(videos.height, fp.height),
    ),
  });
}

/**
 * Determine the directory type from a file path for efficient filtering
 */
function getDirectoryType(filePath: string): DirectoryType | null {
  // Check path patterns to determine type
  if (filePath.includes('/studios/') || filePath.startsWith(SOURCE_LIBRARY)) return 'studios';
  if (filePath.includes('/gifs/') || filePath.startsWith(GIFS_PATH)) return 'gifs';
  if (filePath.includes('/private/')) return 'private';
  if (filePath.includes('/inbox/') || filePath.startsWith(INBOX_PATH)) return 'inbox';
  if (filePath.includes('/public/curated/') || filePath.startsWith(PUBLIC_DIR)) return 'curated';
  if (filePath.includes('/playback/') || filePath.startsWith(PLAYBACK_PATH)) return 'playback';
  if (filePath.includes('/compilations/') || filePath.startsWith(COMPILATIONS_PATH)) return 'compilations';
  if (filePath.includes('/quickies/') || filePath.startsWith(QUICKIES_PATH)) return 'quickies';
  // Check for /videos/ last since it's a common substring
  if (filePath.startsWith(VIDEOS_PATH) || filePath.match(/\/videos\/[^/]/)) return 'videos';
  return null;
}

// Directories to scan for library mode (all content - local and public)
// Note: OnlyFans is now a subdirectory of SOURCE_LIBRARY (studios)
const LIBRARY_DIRS = [
  SOURCE_LIBRARY,
  GIFS_PATH,
  PUBLIC_DIR,
  PLAYBACK_PATH,
  COMPILATIONS_PATH,
  VIDEOS_PATH,
  INBOX_PATH,
  QUICKIES_PATH,
];

// Excluded directories when scanning full library
const EXCLUDED_PATTERNS = [
  '**/scripts/**',
];

export interface ScanProgress {
  total: number;
  processed: number;
  current: string;
  errors: string[];
}

export type ScanProgressCallback = (progress: ScanProgress) => void;

/**
 * Parse video metadata from filename
 * Format: Studio - Performer - Title [DD-MM-YYYY] [H:MM] [Quality] [H/V].mp4
 */
function parseFilename(filename: string, parentDir: string): {
  studio: string | null;
  performer: string | null;
  title: string | null;
  durationFromFilename: number | null;
  qualityFromFilename: string | null;
  orientationFromFilename: 'H' | 'V' | null;
} {
  const result = {
    studio: null as string | null,
    performer: null as string | null,
    title: null as string | null,
    durationFromFilename: null as number | null,
    qualityFromFilename: null as string | null,
    orientationFromFilename: null as 'H' | 'V' | null,
  };

  // Try to extract studio from parent directory or filename
  const parts = filename.replace(/\.mp4$/i, '').split(' - ');
  if (parts.length >= 2) {
    result.studio = parts[0].trim();
    if (parts.length >= 3) {
      result.performer = parts[1].trim();
      result.title = parts.slice(2).join(' - ').replace(/\s*\[.*$/, '').trim();
    } else {
      result.title = parts[1].replace(/\s*\[.*$/, '').trim();
    }
  } else {
    // Use parent directory as studio
    result.studio = basename(parentDir);
    result.title = filename.replace(/\.mp4$/i, '').replace(/\s*\[.*$/, '').trim();
  }

  // Extract duration [H:MM] or [Xs]
  const durationMatch = filename.match(/\[(\d+):(\d{2})\]/);
  if (durationMatch) {
    result.durationFromFilename = parseInt(durationMatch[1]) * 3600 + parseInt(durationMatch[2]) * 60;
  } else {
    const secondsMatch = filename.match(/\[(\d+)s\]/);
    if (secondsMatch) {
      result.durationFromFilename = parseInt(secondsMatch[1]);
    }
  }

  // Extract quality
  const qualityMatch = filename.match(/\[(4K|1440p|1080p|720p|480p|SD)\]/i);
  if (qualityMatch) {
    result.qualityFromFilename = qualityMatch[1].toUpperCase() === '4K' ? '4K' : qualityMatch[1].toLowerCase();
  }

  // Extract orientation
  const orientationMatch = filename.match(/\[([HV])\]/);
  if (orientationMatch) {
    result.orientationFromFilename = orientationMatch[1] as 'H' | 'V';
  }

  return result;
}

/**
 * Insert a batch of videos and generate their thumbnails
 */
async function insertVideoBatch(
  batch: VideoInsertData[],
  onProgress?: ScanProgressCallback
): Promise<{ inserted: number; skipped: number }> {
  if (batch.length === 0) return { inserted: 0, skipped: 0 };

  // Deduplicate within batch (keep first occurrence of each path)
  const seenPaths = new Set<string>();
  const uniqueBatch = batch.filter(video => {
    if (seenPaths.has(video.path)) {
      console.log(`Duplicate path in batch: ${video.path}`);
      return false;
    }
    seenPaths.add(video.path);
    return true;
  });

  const internalDupes = batch.length - uniqueBatch.length;

  try {
    // Insert all videos with conflict resolution (no transaction needed for single operation)
    const inserted = await db
      .insert(schema.videos)
      .values(uniqueBatch)
      .onConflictDoNothing({ target: schema.videos.path })
      .returning();

    const skippedCount = uniqueBatch.length - inserted.length + internalDupes;

    if (skippedCount > 0) {
      console.log(`Skipped ${skippedCount} duplicate videos in batch (${internalDupes} within batch, ${uniqueBatch.length - inserted.length} already in DB)`);
    }

    // Generate thumbnails for inserted videos (outside transaction)
    for (const video of inserted) {
      const thumbnailPath = join(THUMBNAILS_DIR, `${video.id}.jpg`);
      try {
        const metadata = await getVideoMetadata(video.path);
        await generateThumbnail(video.path, thumbnailPath, metadata.duration);
        await db.update(schema.videos)
          .set({ thumbnailPath })
          .where(eq(schema.videos.id, video.id));
      } catch {
        // Thumbnail generation is non-critical
        console.warn(`Failed to generate thumbnail for ${video.filename}`);
      }
    }

    return { inserted: inserted.length, skipped: skippedCount };
  } catch (err) {
    // Log error with details for debugging
    console.error('Error inserting video batch:', err);
    console.error('Batch size:', uniqueBatch.length);
    if (uniqueBatch.length > 0) {
      console.error('First item in failed batch:', JSON.stringify(uniqueBatch[0], null, 2));
    }
    return { inserted: 0, skipped: batch.length };
  }
}

/**
 * Scan the media library and populate the database
 * @param onProgress - Progress callback
 * @param options.skipExisting - Skip files already in database (default: true)
 * @param options.validateFiles - Validate video files (default: true)
 * @param options.scanSource - 'public' for public gallery, 'library' for full library (default: 'public')
 */
export async function scanLibrary(
  onProgress?: ScanProgressCallback,
  options: { skipExisting?: boolean; validateFiles?: boolean; scanSource?: 'public' | 'library' } = {}
): Promise<{ imported: number; skipped: number; errors: number; removed: number }> {
  const { skipExisting = true, validateFiles = true, scanSource = 'public' } = options;

  // Ensure thumbnails directory exists
  if (!existsSync(THUMBNAILS_DIR)) {
    mkdirSync(THUMBNAILS_DIR, { recursive: true });
  }

  // Determine which directories to scan
  const scanDirs = scanSource === 'library' ? LIBRARY_DIRS : [PUBLIC_DIR];
  const ignore = scanSource === 'library' ? EXCLUDED_PATTERNS : undefined;

  // Find all MP4 files from all scan directories
  const allFiles: string[] = [];
  for (const scanDir of scanDirs) {
    if (!existsSync(scanDir)) {
      console.log(`Skipping non-existent directory: ${scanDir}`);
      continue;
    }
    const dirFiles = await glob('**/*.mp4', {
      cwd: scanDir,
      absolute: true,
      nocase: true,
      ignore,
    });
    allFiles.push(...dirFiles);
  }
  const files = allFiles;

  const progress: ScanProgress = {
    total: files.length,
    processed: 0,
    current: '',
    errors: [],
  };

  let imported = 0;
  let skipped = 0;
  let errors = 0;

  // Bulk pre-load known paths to avoid N+1 DB queries
  const knownVideos = new Map<string, { id: number; thumbnailPath: string | null }>();
  if (skipExisting) {
    const pathConditions = scanDirs.map(dir => like(schema.videos.path, `${dir}%`));
    if (pathConditions.length > 0) {
      const existing = await db.select({
        id: schema.videos.id,
        path: schema.videos.path,
        thumbnailPath: schema.videos.thumbnailPath,
      })
        .from(schema.videos)
        .where(or(...pathConditions));
      for (const row of existing) {
        knownVideos.set(row.path, { id: row.id, thumbnailPath: row.thumbnailPath });
      }
    }
    console.log(`[Scanner] Pre-loaded ${knownVideos.size} known video paths`);
  }

  // Collect videos in batches for efficient database insertion
  let batch: VideoInsertData[] = [];

  for (const filePath of files) {
    progress.current = basename(filePath);
    progress.processed++;
    onProgress?.(progress);

    try {
      // Check if already in database at this path (O(1) Map lookup)
      if (skipExisting) {
        const existing = knownVideos.get(filePath);
        if (existing) {
          // If video exists but has no thumbnail, generate one
          if (!existing.thumbnailPath) {
            const thumbnailPath = join(THUMBNAILS_DIR, `${existing.id}.jpg`);
            try {
              const metadata = await getVideoMetadata(filePath);
              await generateThumbnail(filePath, thumbnailPath, metadata.duration);
              await db.update(schema.videos)
                .set({ thumbnailPath })
                .where(eq(schema.videos.id, existing.id));
            } catch {
              console.warn(`Failed to generate thumbnail for ${basename(filePath)}`);
            }
          }
          skipped++;
          continue;
        }
      }

      // Parse filename
      const parsed = parseFilename(basename(filePath), dirname(filePath));

      // Get actual metadata from ffprobe
      let metadata;
      try {
        metadata = await getVideoMetadata(filePath);
      } catch (err) {
        progress.errors.push(`Failed to read metadata: ${basename(filePath)}`);
        errors++;
        continue;
      }

      // Check for fingerprint match (detect moved files)
      const fingerprint: VideoFingerprint = {
        durationSeconds: metadata.duration,
        fileSize: metadata.fileSize,
        width: metadata.width,
        height: metadata.height,
      };

      const candidates = await findByFingerprint(fingerprint);
      // Filter to candidates whose source file no longer exists
      const movedCandidates = candidates.filter(c => !existsSync(c.path));

      if (movedCandidates.length === 1) {
        // Single match - this is likely a moved file, update the path
        const movedFrom = movedCandidates[0];
        await db.update(schema.videos)
          .set({
            path: filePath,
            filename: basename(filePath),
            lastValidated: new Date(),
            isValid: true,
            directoryType: getDirectoryType(filePath),
            // Update parsed metadata from new filename
            studio: parsed.studio,
            performer: parsed.performer,
            title: parsed.title,
            // Ensure width/height are populated
            width: metadata.width,
            height: metadata.height,
          })
          .where(eq(schema.videos.id, movedFrom.id));

        console.log(`[Scanner] Detected file move: ${movedFrom.path} -> ${filePath} (videoId: ${movedFrom.id})`);
        skipped++; // Count as skipped since we didn't create new record
        continue;
      } else if (movedCandidates.length > 1) {
        // Multiple matches - log warning, will create new record
        console.warn(`[Scanner] Multiple fingerprint matches for ${filePath}, creating new record`);
      }

      // Validate video if requested
      if (validateFiles) {
        const isValid = await validateVideo(filePath);
        if (!isValid) {
          progress.errors.push(`Invalid/corrupted video: ${basename(filePath)}`);
          errors++;
          continue;
        }
      }

      // Add to batch instead of immediate insert (include width/height)
      batch.push({
        path: filePath,
        filename: basename(filePath),
        studio: parsed.studio,
        performer: parsed.performer,
        title: parsed.title,
        durationSeconds: metadata.duration,
        quality: metadata.quality,
        orientation: metadata.orientation,
        hasAudio: metadata.hasAudio,
        fileSize: metadata.fileSize,
        width: metadata.width,
        height: metadata.height,
        lastValidated: new Date(),
        isValid: true,
        createdAt: new Date(),
        directoryType: getDirectoryType(filePath),
      });

      // Insert batch when it reaches the threshold
      if (batch.length >= BATCH_SIZE) {
        const result = await insertVideoBatch(batch, onProgress);
        imported += result.inserted;
        skipped += result.skipped;
        batch = [];
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      progress.errors.push(`Error processing ${basename(filePath)}: ${message}`);
      errors++;
    }
  }

  // Insert any remaining videos in the final batch
  if (batch.length > 0) {
    const result = await insertVideoBatch(batch, onProgress);
    imported += result.inserted;
    skipped += result.skipped;
  }

  // Clean up stale entries - pass scanned file set to avoid per-file existsSync
  const allFileSet = new Set(allFiles);
  const removed = await cleanupStaleVideos(scanDirs, onProgress, allFileSet);

  return { imported, skipped, errors, removed };
}

/**
 * Mark database entries as invalid for videos that no longer exist on disk.
 * This preserves records for fingerprint matching when files are moved.
 * Use cleanupOrphanedRecords() to delete records that remain invalid for extended periods.
 */
async function cleanupStaleVideos(
  scanDirs: string[],
  onProgress?: ScanProgressCallback,
  scannedFiles?: Set<string>
): Promise<number> {
  // Build conditions to find videos in the scanned directories
  const pathConditions = scanDirs.map(dir => like(schema.videos.path, `${dir}%`));

  if (pathConditions.length === 0) {
    return 0;
  }

  // Get all valid videos in the scanned directories
  const videosInDb = await db.select({
    id: schema.videos.id,
    path: schema.videos.path,
    thumbnailPath: schema.videos.thumbnailPath,
    isValid: schema.videos.isValid,
  })
    .from(schema.videos)
    .where(or(...pathConditions));

  // Identify stale videos — use scanned file set if available (avoids per-file existsSync)
  const staleVideos = videosInDb.filter(video =>
    video.isValid && (scannedFiles ? !scannedFiles.has(video.path) : !existsSync(video.path))
  );

  if (staleVideos.length === 0) {
    return 0;
  }

  // Batch update all stale videos at once instead of one-by-one
  const staleIds = staleVideos.map(v => v.id);
  await db.update(schema.videos)
    .set({
      isValid: false,
      lastValidated: new Date(),
    })
    .where(inArray(schema.videos.id, staleIds));

  for (const video of staleVideos) {
    onProgress?.({
      total: 0,
      processed: 0,
      current: `Marked stale: ${basename(video.path)}`,
      errors: [],
    });
  }

  console.log(`[Scanner] Marked ${staleVideos.length} videos as invalid (files not found)`);
  return staleVideos.length;
}

/**
 * Clean up truly orphaned video records.
 * Only removes records that have been invalid for > 7 days.
 * This gives time for fingerprint matching to detect moved files.
 */
/**
 * Clean up all related data for a video before deletion.
 * This cascades through digest, clip, tag, and segment tables.
 */
async function cleanupVideoRelatedData(videoId: number): Promise<void> {
  // Get all digests for this video
  const digests = await db.query.videoDigests.findMany({
    where: eq(schema.videoDigests.videoId, videoId),
  });

  for (const digest of digests) {
    // Delete clip-related data
    await db.delete(schema.digestGeneratedClips)
      .where(eq(schema.digestGeneratedClips.digestId, digest.id));
    await db.delete(schema.digestSelectedClips)
      .where(eq(schema.digestSelectedClips.digestId, digest.id));
    await db.delete(schema.digestCompilations)
      .where(eq(schema.digestCompilations.digestId, digest.id));
    await db.delete(schema.digestOutputFolders)
      .where(eq(schema.digestOutputFolders.digestId, digest.id));

    // Delete segment and timeline data
    await db.delete(schema.videoSegments)
      .where(eq(schema.videoSegments.digestId, digest.id));
    await db.delete(schema.videoTagTimeline)
      .where(eq(schema.videoTagTimeline.digestId, digest.id));

    // Delete tag data
    await db.delete(schema.digestVideoTags)
      .where(eq(schema.digestVideoTags.digestId, digest.id));
    await db.delete(schema.digestSuggestedTags)
      .where(eq(schema.digestSuggestedTags.digestId, digest.id));
  }

  // Delete direct video references (not digest-scoped)
  await db.delete(schema.videoTags)
    .where(eq(schema.videoTags.videoId, videoId));
  await db.delete(schema.videoSceneCuts)
    .where(eq(schema.videoSceneCuts.videoId, videoId));

  // Finally delete all digests for this video
  await db.delete(schema.videoDigests)
    .where(eq(schema.videoDigests.videoId, videoId));
}

export async function cleanupOrphanedRecords(): Promise<number> {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 7);

  // Find records that have been invalid for > 7 days
  const orphans = await db.query.videos.findMany({
    where: (videos, { and: andOp, eq: eqOp, lt: ltOp }) => andOp(
      eqOp(videos.isValid, false),
      ltOp(videos.lastValidated, cutoffDate),
    ),
  });

  if (orphans.length === 0) {
    return 0;
  }

  console.log(`[Scanner] Cleaning up ${orphans.length} orphaned records (invalid > 7 days)`);

  // Clean up related data FIRST (digests, clips, tags, stories, etc.)
  for (const video of orphans) {
    await cleanupVideoRelatedData(video.id);
  }

  // Then delete the video records
  await db.transaction(async (tx) => {
    for (const video of orphans) {
      await tx.delete(schema.videos).where(eq(schema.videos.id, video.id));
    }
  });

  // Clean up thumbnails
  for (const video of orphans) {
    if (video.thumbnailPath && existsSync(video.thumbnailPath)) {
      try {
        unlinkSync(video.thumbnailPath);
      } catch {
        // Ignore thumbnail deletion errors
      }
    }
  }

  return orphans.length;
}

/**
 * Get videos matching criteria for compilation
 */
export async function getCompilationCandidates(options: {
  orientation?: 'H' | 'V';
  hasAudio?: boolean;
  excludeGifs?: boolean;
  limit?: number;
}) {
  const { orientation = 'V', hasAudio = true, excludeGifs = true, limit = 1000 } = options;

  // Build query
  let query = db.select()
    .from(schema.videos)
    .where(eq(schema.videos.isValid, true))
    .$dynamic();

  // This is a simplified version - in production you'd use proper Drizzle filters
  const results = await db.query.videos.findMany({
    where: (videos, { and, eq, not, like }) => and(
      eq(videos.isValid, true),
      eq(videos.hasAudio, hasAudio),
      orientation ? eq(videos.orientation, orientation) : undefined,
      excludeGifs ? not(like(videos.path, '%/gifs/%')) : undefined,
    ),
    limit,
  });

  return results;
}

/**
 * Parse compilation filename
 * Format: Name [H:MM] [Quality] [H/V].mp4
 */
function parseCompilationFilename(filename: string): {
  name: string;
  durationFromFilename: number | null;
  quality: string | null;
  orientation: 'H' | 'V' | null;
} {
  const result = {
    name: filename.replace(/\.mp4$/i, '').replace(/\s*\[.*$/, '').trim(),
    durationFromFilename: null as number | null,
    quality: null as string | null,
    orientation: null as 'H' | 'V' | null,
  };

  // Extract duration [H:MM]
  const durationMatch = filename.match(/\[(\d+):(\d{2})\]/);
  if (durationMatch) {
    result.durationFromFilename = parseInt(durationMatch[1]) * 3600 + parseInt(durationMatch[2]) * 60;
  }

  // Extract quality
  const qualityMatch = filename.match(/\[(4K|1440p|1080p|720p|480p|SD)\]/i);
  if (qualityMatch) {
    result.quality = qualityMatch[1];
  }

  // Extract orientation
  const orientationMatch = filename.match(/\[([HV])\]/);
  if (orientationMatch) {
    result.orientation = orientationMatch[1] as 'H' | 'V';
  }

  return result;
}

/**
 * Scan playback and compilations directories for existing compilations
 */
export async function scanCompilations(
  onProgress?: (progress: { total: number; processed: number; current: string }) => void
): Promise<{ imported: number; skipped: number; errors: number; removed: number }> {
  const PLAYBACK_DIR = process.env.PLAYBACK_PATH || '/media/playback';
  const COMPILATIONS_DIR = process.env.COMPILATIONS_PATH || '/media/compilations';

  // Scan both playback and compilations directories
  const scanDirs = [PLAYBACK_DIR, COMPILATIONS_DIR];
  const allFiles: string[] = [];

  for (const scanDir of scanDirs) {
    if (!existsSync(scanDir)) {
      console.log(`Skipping non-existent directory: ${scanDir}`);
      continue;
    }
    const dirFiles = await glob('**/*.mp4', {
      cwd: scanDir,
      absolute: true,
      nocase: true,
    });
    allFiles.push(...dirFiles);
  }

  const files = allFiles;

  let imported = 0;
  let skipped = 0;
  let errors = 0;

  for (let i = 0; i < files.length; i++) {
    const filePath = files[i];
    const filename = basename(filePath);

    onProgress?.({
      total: files.length,
      processed: i + 1,
      current: filename,
    });

    try {
      // Check if already imported
      const existing = await db.query.compilations.findFirst({
        where: eq(schema.compilations.path, filePath),
      });

      if (existing) {
        skipped++;
        continue;
      }

      // Get metadata
      const metadata = await getVideoMetadata(filePath);

      // Insert into database
      await db.insert(schema.compilations).values({
        filename: filename,
        path: filePath,
        durationSeconds: metadata.duration,
        videoIds: [], // Unknown for imported compilations
        settings: {
          imported: true,
          quality: metadata.quality,
          orientation: metadata.orientation,
          width: metadata.width,
          height: metadata.height,
        },
        createdAt: new Date(),
      });

      imported++;
    } catch (err) {
      errors++;
    }
  }

  // Clean up stale compilations - remove entries for files that no longer exist
  const removed = await cleanupStaleCompilations(scanDirs, onProgress);

  return { imported, skipped, errors, removed };
}

/**
 * Remove database entries for compilations that no longer exist on disk
 */
/**
 * Scan a single file and add to database
 * Used by file watcher for real-time inbox monitoring
 * Returns the video ID if successful, or an error message
 */
export async function scanSingleFile(filePath: string): Promise<{
  videoId: number | null;
  error?: string;
}> {
  // Ensure thumbnails directory exists
  if (!existsSync(THUMBNAILS_DIR)) {
    mkdirSync(THUMBNAILS_DIR, { recursive: true });
  }

  // Check if file exists
  if (!existsSync(filePath)) {
    return { videoId: null, error: 'File does not exist' };
  }

  // Check if already in database at this path
  const existing = await db.query.videos.findFirst({
    where: eq(schema.videos.path, filePath),
  });

  if (existing) {
    return { videoId: existing.id, error: 'File already in database' };
  }

  try {
    // Parse filename
    const parsed = parseFilename(basename(filePath), dirname(filePath));

    // Get actual metadata from ffprobe
    let metadata;
    try {
      metadata = await getVideoMetadata(filePath);
    } catch (err) {
      return { videoId: null, error: `Failed to read metadata: ${err instanceof Error ? err.message : String(err)}` };
    }

    // Check for fingerprint match (detect moved files)
    const fingerprint: VideoFingerprint = {
      durationSeconds: metadata.duration,
      fileSize: metadata.fileSize,
      width: metadata.width,
      height: metadata.height,
    };

    const candidates = await findByFingerprint(fingerprint);
    const movedCandidates = candidates.filter(c => !existsSync(c.path));

    if (movedCandidates.length === 1) {
      // Single match - this is a moved file, update the path
      const movedFrom = movedCandidates[0];
      await db.update(schema.videos)
        .set({
          path: filePath,
          filename: basename(filePath),
          lastValidated: new Date(),
          isValid: true,
          directoryType: getDirectoryType(filePath),
          studio: parsed.studio,
          performer: parsed.performer,
          title: parsed.title,
          width: metadata.width,
          height: metadata.height,
        })
        .where(eq(schema.videos.id, movedFrom.id));

      console.log(`[scanSingleFile] Detected file move: ${movedFrom.path} -> ${filePath} (videoId: ${movedFrom.id})`);
      return { videoId: movedFrom.id };
    }

    // Validate video
    const isValid = await validateVideo(filePath);
    if (!isValid) {
      return { videoId: null, error: 'Invalid or corrupted video file' };
    }

    // Insert into database (include width/height for fingerprinting)
    const [video] = await db.insert(schema.videos).values({
      path: filePath,
      filename: basename(filePath),
      studio: parsed.studio,
      performer: parsed.performer,
      title: parsed.title,
      durationSeconds: metadata.duration,
      quality: metadata.quality,
      orientation: metadata.orientation,
      hasAudio: metadata.hasAudio,
      fileSize: metadata.fileSize,
      width: metadata.width,
      height: metadata.height,
      lastValidated: new Date(),
      isValid: true,
      createdAt: new Date(),
      directoryType: getDirectoryType(filePath),
    }).onConflictDoNothing({ target: schema.videos.path }).returning();

    if (!video) {
      return { videoId: null, error: 'Insert failed (conflict)' };
    }

    // Generate thumbnail
    const thumbnailPath = join(THUMBNAILS_DIR, `${video.id}.jpg`);
    try {
      await generateThumbnail(filePath, thumbnailPath, metadata.duration);
      await db.update(schema.videos)
        .set({ thumbnailPath })
        .where(eq(schema.videos.id, video.id));
    } catch {
      console.warn(`[scanSingleFile] Failed to generate thumbnail for ${basename(filePath)}`);
    }

    return { videoId: video.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { videoId: null, error: message };
  }
}

async function cleanupStaleCompilations(
  _scanDirs: string[],
  onProgress?: (progress: { total: number; processed: number; current: string }) => void
): Promise<number> {
  // Get all compilations with paths
  const compilationsInDb = await db.select({ id: schema.compilations.id, path: schema.compilations.path })
    .from(schema.compilations);

  // Identify stale compilations (files that no longer exist on disk)
  const staleCompilations = compilationsInDb.filter(
    compilation => compilation.path && !existsSync(compilation.path)
  );

  if (staleCompilations.length === 0) {
    return 0;
  }

  // Delete all stale compilations in a single transaction
  await db.transaction(async (tx) => {
    for (const compilation of staleCompilations) {
      await tx.delete(schema.compilations).where(eq(schema.compilations.id, compilation.id));
    }
  });

  // Report progress after transaction
  for (const compilation of staleCompilations) {
    onProgress?.({
      total: 0,
      processed: 0,
      current: `Removed stale compilation: ${basename(compilation.path!)}`,
    });
  }

  return staleCompilations.length;
}
