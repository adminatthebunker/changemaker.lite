/**
 * Name Standardizer Service
 *
 * Standardizes video filenames to the format:
 * Studio - Performer(s) - Title [DD-MM-YYYY] [H:MM] [Quality] [E] [H/V].mp4
 *
 * Ported from organize_by_studio.sh bash logic
 */

import { promises as fs } from 'fs';
import { basename, dirname, join } from 'path';
import { spawn } from 'child_process';
import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { getVideoMetadata } from './ffprobe.js';
import { isSceneReleaseFormat, parseSceneReleaseRegex } from './sceneReleaseParser.js';

export interface StandardizationResult {
  standardized: boolean;
  renamed: boolean;
  newPath: string | null;
  newFilename: string | null;
  originalPath: string;
  originalFilename: string;
  changes: {
    studioExtracted: string | null;
    performerExtracted: string | null;
    titleExtracted: string | null;
    durationDetected: number | null;
    qualityDetected: string | null;
    orientationDetected: 'H' | 'V' | null;
    isEncoded: boolean;
    dateExtracted: string | null;
  };
  error?: string;
}

export interface FilenameComponents {
  studio?: string;
  performer?: string;
  title: string;
  duration: number;      // seconds
  quality: string;       // 4K, 1440p, 1080p, 720p, 480p, SD
  orientation: 'H' | 'V';
  isEncoded: boolean;
  releaseDate?: string;  // DD-MM-YYYY format
}

/**
 * Check if a filename already has the standardized format with all required metadata
 * Format: ... [H:MM] [Quality] [E]? [H/V].mp4
 */
export function isAlreadyStandardized(filename: string): boolean {
  // Must have duration [H:MM] or [Xs] for short clips
  const hasDuration = /\[\d+:\d{2}\]/.test(filename) || /\[\d+s\]/.test(filename);

  // Must have quality tag
  const hasQuality = /\[(4K|1440p|1080p|720p|480p|SD)\]/i.test(filename);

  // Must have orientation tag
  const hasOrientation = /\[[HV]\]/.test(filename);

  // Must end with .mp4
  const isMp4 = /\.mp4$/i.test(filename);

  return hasDuration && hasQuality && hasOrientation && isMp4;
}

/**
 * Clean and standardize a filename
 * Ported from organize_by_studio.sh clean_filename() function
 */
export function cleanFilename(name: string, studio?: string): string {
  let cleaned = name;

  // Remove .mp4 extension for processing
  cleaned = cleaned.replace(/\.mp4$/i, '');

  // Remove common release group tags and patterns (case insensitive)
  cleaned = cleaned.replace(/\.(XXX|[XC]|MP4|WEB|HD)\..*/gi, '');
  cleaned = cleaned.replace(/ (XXX|WEB|HD).*/gi, '');

  // Remove existing metadata tags
  cleaned = cleaned.replace(/ \[\d+:\d+\]/g, '');           // [H:MM]
  cleaned = cleaned.replace(/ \[\d+s\]/g, '');              // [Xs]
  cleaned = cleaned.replace(/ \[[HV]\]/g, '');              // [H] or [V]
  cleaned = cleaned.replace(/ \[\d{2}-\d{2}-\d{4}\]/g, ''); // [DD-MM-YYYY]
  cleaned = cleaned.replace(/ \[(4K|1440p|1080p|720p|480p|SD)\]/gi, ''); // Quality
  cleaned = cleaned.replace(/ \[E\]/g, '');                 // Encoded flag

  // Remove " rq" suffix (release quality tag)
  cleaned = cleaned.replace(/ rq$/gi, '');

  // Remove quality tags from title
  cleaned = cleaned.replace(/\.(4K|2160p|1440p|1080p|720p|480p)/gi, '');
  cleaned = cleaned.replace(/ (4K|2160p|1440p|1080p|720p|480p)/gi, '');
  cleaned = cleaned.replace(/_720p$/gi, '');

  // Remove dates from the main title
  cleaned = cleaned.replace(/\.?\d{2}\.\d{2}\.\d{2}\.?/g, '');       // YY.MM.DD
  cleaned = cleaned.replace(/\.?(20\d{2})\.\d{2}\.\d{2}\.?/g, '');   // YYYY.MM.DD
  cleaned = cleaned.replace(/(20\d{2})\d{6}/g, '');                   // YYYYMMDDXX
  cleaned = cleaned.replace(/\d{2}-\d{2}-(20\d{2})/g, '');           // DD-MM-YYYY
  cleaned = cleaned.replace(/\(\d{2}\.\d{2}\.\d{4}\)/g, '');         // (DD.MM.YYYY)

  // Special handling for OnlyFans
  if (studio === 'OnlyFans') {
    // Remove "onlyfans" prefix (case insensitive)
    cleaned = cleaned.replace(/^[Oo]nly[Ff]ans\.?/g, '');
    cleaned = cleaned.replace(/^[Oo]nly[Ff]ans /g, '');

    // Remove year prefix/suffix like "2025" or " 2025 "
    cleaned = cleaned.replace(/^20\d{2}\.?/g, '');
    cleaned = cleaned.replace(/^20\d{2} /g, '');
    cleaned = cleaned.replace(/ 20\d{2} /g, ' ');

    // Remove "xxx" suffix
    cleaned = cleaned.replace(/ xxx$/gi, '');
  }

  // Remove studio name prefix (case insensitive) if provided
  if (studio) {
    const studioEscaped = studio.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(`^${studioEscaped}\\.`, 'gi'), '');
    cleaned = cleaned.replace(new RegExp(`^${studioEscaped} `, 'gi'), '');
  }

  // Replace dots and underscores with spaces
  cleaned = cleaned.replace(/[._]/g, ' ');

  // Remove multiple spaces
  cleaned = cleaned.replace(/ +/g, ' ');

  // Trim leading/trailing spaces and dashes
  cleaned = cleaned.replace(/^[\ -]+|[\ -]+$/g, '');

  // Capitalize first letter of each word for better readability
  cleaned = cleaned.split(' ').map(word => {
    if (word.length === 0) return word;
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join(' ');

  return cleaned;
}

/**
 * Extract date from filename in various formats
 * Returns DD-MM-YYYY format or null
 */
export function extractDateFromFilename(filename: string): string | null {
  // Try [DD-MM-YYYY] format first
  const bracketed = filename.match(/\[(\d{2}-\d{2}-\d{4})\]/);
  if (bracketed) return bracketed[1];

  // Try DD-MM-YYYY format
  const ddmmyyyy = filename.match(/(\d{2})-(\d{2})-(20\d{2})/);
  if (ddmmyyyy) return `${ddmmyyyy[1]}-${ddmmyyyy[2]}-${ddmmyyyy[3]}`;

  // Try YYYY.MM.DD format
  const yyyymmdd = filename.match(/(20\d{2})\.(\d{2})\.(\d{2})/);
  if (yyyymmdd) return `${yyyymmdd[3]}-${yyyymmdd[2]}-${yyyymmdd[1]}`;

  // Try YY.MM.DD format (assume 20XX century)
  const yymmdd = filename.match(/(\d{2})\.(\d{2})\.(\d{2})/);
  if (yymmdd) {
    const year = parseInt(yymmdd[1]) > 50 ? `19${yymmdd[1]}` : `20${yymmdd[1]}`;
    return `${yymmdd[3]}-${yymmdd[2]}-${year}`;
  }

  // Try (DD.MM.YYYY) format
  const parenthesized = filename.match(/\((\d{2})\.(\d{2})\.(\d{4})\)/);
  if (parenthesized) return `${parenthesized[1]}-${parenthesized[2]}-${parenthesized[3]}`;

  return null;
}

/**
 * Detect studio from file path (parent directory name)
 */
export function detectStudioFromPath(filePath: string): string | null {
  const parts = filePath.split('/');

  // Look for known directory structures
  const studiosIndex = parts.indexOf('studios');
  if (studiosIndex !== -1 && parts.length > studiosIndex + 1) {
    return parts[studiosIndex + 1];
  }

  // Fallback to parent directory
  const parent = dirname(filePath);
  const parentName = basename(parent);

  // Don't use generic directories as studio names
  const genericDirs = ['inbox', 'videos', 'gifs', 'compilations', 'curated', 'playback', 'quickies', 'private'];
  if (genericDirs.includes(parentName.toLowerCase())) {
    return null;
  }

  return parentName;
}

/**
 * Check if video is H.265/HEVC encoded
 */
async function isH265Encoded(filePath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ], { stdio: ['pipe', 'pipe', 'pipe'] });

    let stdout = '';
    proc.stdout?.on('data', (data) => { stdout += data.toString(); });

    proc.on('close', (code) => {
      if (code === 0) {
        const codec = stdout.trim().toLowerCase();
        resolve(codec === 'hevc' || codec === 'h265');
      } else {
        resolve(false);
      }
    });

    proc.on('error', () => resolve(false));
  });
}

/**
 * Format duration for filename tag
 * Uses [H:MM] format for videos, [Xs] for clips under 2 minutes
 */
export function formatDurationForFilename(seconds: number): string {
  if (seconds < 120) {
    // Use seconds format for short clips (under 2 minutes)
    return `${Math.round(seconds)}s`;
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return `${hours}:${minutes.toString().padStart(2, '0')}`;
}

/**
 * Build a standardized filename from components
 * Format: Studio - Performer - Title [DD-MM-YYYY] [H:MM] [Quality] [E] [H/V].mp4
 */
export function buildStandardizedFilename(components: FilenameComponents): string {
  const parts: string[] = [];

  // Build name prefix: Studio - Performer - Title
  if (components.studio) {
    parts.push(components.studio);
  }
  if (components.performer) {
    parts.push(components.performer);
  }
  parts.push(components.title);

  let filename = parts.join(' - ');

  // Add metadata tags
  const tags: string[] = [];

  // Optional date
  if (components.releaseDate) {
    tags.push(`[${components.releaseDate}]`);
  }

  // Duration (required)
  tags.push(`[${formatDurationForFilename(components.duration)}]`);

  // Quality (required)
  tags.push(`[${components.quality}]`);

  // Encoded flag (optional)
  if (components.isEncoded) {
    tags.push('[E]');
  }

  // Orientation (required)
  tags.push(`[${components.orientation}]`);

  filename += ' ' + tags.join(' ');
  filename += '.mp4';

  // Sanitize filename (remove invalid characters)
  filename = filename
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return filename;
}

/**
 * Parse existing filename to extract components
 * Returns what we can extract from the current filename
 *
 * Supports:
 * - Standard format: "Studio - Performer - Title [metadata].mp4"
 * - Scene release format: "studio.yy.mm.dd.performer.title.xxx.mp4"
 */
function parseExistingFilename(filename: string, parentDir: string): {
  studio: string | null;
  performer: string | null;
  title: string | null;
  parseMethod: 'standard' | 'scene_release' | 'fallback';
} {
  const result = {
    studio: null as string | null,
    performer: null as string | null,
    title: null as string | null,
    parseMethod: 'fallback' as 'standard' | 'scene_release' | 'fallback',
  };

  // Try scene release format first (e.g., vixen.26.02.01.molly.little.xxx.mp4)
  if (isSceneReleaseFormat(filename)) {
    const sceneResult = parseSceneReleaseRegex(filename);
    if (sceneResult && sceneResult.confidence >= 0.5) {
      result.studio = sceneResult.studio;
      result.performer = sceneResult.performers.length > 0
        ? sceneResult.performers.join(', ')
        : null;
      result.title = sceneResult.title;
      result.parseMethod = 'scene_release';
      return result;
    }
  }

  // Remove extension and metadata tags for parsing
  let name = filename.replace(/\.mp4$/i, '');
  name = name.replace(/\s*\[.*$/g, '').trim();

  // Try standard format: "Studio - Performer - Title"
  const parts = name.split(' - ');
  if (parts.length >= 3) {
    result.studio = parts[0].trim();
    result.performer = parts[1].trim();
    result.title = parts.slice(2).join(' - ').trim();
    result.parseMethod = 'standard';
  } else if (parts.length === 2) {
    result.studio = parts[0].trim();
    result.title = parts[1].trim();
    result.parseMethod = 'standard';
  } else {
    // Fallback: Use parent directory as studio, filename as title
    result.studio = detectStudioFromPath(parentDir) || basename(parentDir);
    result.title = name.trim();
    result.parseMethod = 'fallback';
  }

  return result;
}

/**
 * Main function: Standardize a video's filename
 *
 * @param videoId - The video ID from the database
 * @returns StandardizationResult with details of what was done
 */
export async function standardizeVideoName(videoId: number): Promise<StandardizationResult> {
  // Fetch video from database
  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, videoId),
  });

  if (!video) {
    return {
      standardized: false,
      renamed: false,
      newPath: null,
      newFilename: null,
      originalPath: '',
      originalFilename: '',
      changes: {
        studioExtracted: null,
        performerExtracted: null,
        titleExtracted: null,
        durationDetected: null,
        qualityDetected: null,
        orientationDetected: null,
        isEncoded: false,
        dateExtracted: null,
      },
      error: 'Video not found',
    };
  }

  const originalPath = video.path;
  const originalFilename = video.filename;
  const directory = dirname(originalPath);

  // Check if already standardized
  if (isAlreadyStandardized(originalFilename)) {
    return {
      standardized: true,
      renamed: false,
      newPath: originalPath,
      newFilename: originalFilename,
      originalPath,
      originalFilename,
      changes: {
        studioExtracted: video.studio,
        performerExtracted: video.performer,
        titleExtracted: video.title,
        durationDetected: video.durationSeconds,
        qualityDetected: video.quality,
        orientationDetected: video.orientation as 'H' | 'V' | null,
        isEncoded: originalFilename.includes('[E]'),
        dateExtracted: null,
      },
    };
  }

  try {
    // Get actual video metadata using ffprobe
    const metadata = await getVideoMetadata(originalPath);

    // Check if encoded
    const isEncoded = await isH265Encoded(originalPath);

    // Extract date from filename
    const dateExtracted = extractDateFromFilename(originalFilename);

    // Parse existing filename structure
    const parsed = parseExistingFilename(originalFilename, directory);

    // Clean the title
    const cleanedTitle = cleanFilename(
      parsed.title || originalFilename,
      parsed.studio || undefined
    );

    // Build standardized filename
    const components: FilenameComponents = {
      studio: parsed.studio || undefined,
      performer: parsed.performer || undefined,
      title: cleanedTitle || 'Untitled',
      duration: metadata.duration,
      quality: metadata.quality,
      orientation: metadata.orientation,
      isEncoded,
      releaseDate: dateExtracted || undefined,
    };

    const newFilename = buildStandardizedFilename(components);
    const newPath = join(directory, newFilename);

    // Check if new path already exists (and is different from current)
    if (newPath !== originalPath) {
      try {
        await fs.access(newPath);
        // File exists, add numeric suffix
        let suffix = 2;
        let uniquePath = newPath;
        while (true) {
          const baseName = newFilename.replace(/\.mp4$/i, '');
          uniquePath = join(directory, `${baseName} (${suffix}).mp4`);
          try {
            await fs.access(uniquePath);
            suffix++;
          } catch {
            // File doesn't exist, use this path
            break;
          }
        }
        // Update newPath to unique path
        const finalNewFilename = basename(uniquePath);

        // Rename file on disk
        await fs.rename(originalPath, uniquePath);

        // Update database
        await db.update(schema.videos)
          .set({
            path: uniquePath,
            filename: finalNewFilename,
            originalPath: video.originalPath || originalPath,
            originalFilename: video.originalFilename || originalFilename,
            standardizedAt: new Date(),
            // Also update metadata from ffprobe
            durationSeconds: metadata.duration,
            quality: metadata.quality,
            orientation: metadata.orientation,
            width: metadata.width,
            height: metadata.height,
            hasAudio: metadata.hasAudio,
            fileSize: metadata.fileSize,
            studio: components.studio || video.studio,
            performer: components.performer || video.performer,
            title: components.title,
          })
          .where(eq(schema.videos.id, videoId));

        return {
          standardized: true,
          renamed: true,
          newPath: uniquePath,
          newFilename: finalNewFilename,
          originalPath,
          originalFilename,
          changes: {
            studioExtracted: components.studio || null,
            performerExtracted: components.performer || null,
            titleExtracted: components.title,
            durationDetected: metadata.duration,
            qualityDetected: metadata.quality,
            orientationDetected: metadata.orientation,
            isEncoded,
            dateExtracted,
          },
        };
      } catch {
        // File doesn't exist at newPath, proceed with rename
      }

      // Rename file on disk
      await fs.rename(originalPath, newPath);

      // Update database
      await db.update(schema.videos)
        .set({
          path: newPath,
          filename: newFilename,
          originalPath: video.originalPath || originalPath,
          originalFilename: video.originalFilename || originalFilename,
          standardizedAt: new Date(),
          // Also update metadata from ffprobe
          durationSeconds: metadata.duration,
          quality: metadata.quality,
          orientation: metadata.orientation,
          width: metadata.width,
          height: metadata.height,
          hasAudio: metadata.hasAudio,
          fileSize: metadata.fileSize,
          studio: components.studio || video.studio,
          performer: components.performer || video.performer,
          title: components.title,
        })
        .where(eq(schema.videos.id, videoId));
    }

    return {
      standardized: true,
      renamed: newPath !== originalPath,
      newPath,
      newFilename,
      originalPath,
      originalFilename,
      changes: {
        studioExtracted: components.studio || null,
        performerExtracted: components.performer || null,
        titleExtracted: components.title,
        durationDetected: metadata.duration,
        qualityDetected: metadata.quality,
        orientationDetected: metadata.orientation,
        isEncoded,
        dateExtracted,
      },
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`Failed to standardize video ${videoId}:`, errorMessage);

    return {
      standardized: false,
      renamed: false,
      newPath: null,
      newFilename: null,
      originalPath,
      originalFilename,
      changes: {
        studioExtracted: null,
        performerExtracted: null,
        titleExtracted: null,
        durationDetected: null,
        qualityDetected: null,
        orientationDetected: null,
        isEncoded: false,
        dateExtracted: null,
      },
      error: errorMessage,
    };
  }
}

/**
 * Dry run: Preview what standardization would do without making changes
 */
export async function previewStandardization(videoId: number): Promise<StandardizationResult & { wouldChange: boolean }> {
  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, videoId),
  });

  if (!video) {
    return {
      standardized: false,
      renamed: false,
      newPath: null,
      newFilename: null,
      originalPath: '',
      originalFilename: '',
      changes: {
        studioExtracted: null,
        performerExtracted: null,
        titleExtracted: null,
        durationDetected: null,
        qualityDetected: null,
        orientationDetected: null,
        isEncoded: false,
        dateExtracted: null,
      },
      error: 'Video not found',
      wouldChange: false,
    };
  }

  const originalPath = video.path;
  const originalFilename = video.filename;
  const directory = dirname(originalPath);

  // Check if already standardized
  if (isAlreadyStandardized(originalFilename)) {
    return {
      standardized: true,
      renamed: false,
      newPath: originalPath,
      newFilename: originalFilename,
      originalPath,
      originalFilename,
      changes: {
        studioExtracted: video.studio,
        performerExtracted: video.performer,
        titleExtracted: video.title,
        durationDetected: video.durationSeconds,
        qualityDetected: video.quality,
        orientationDetected: video.orientation as 'H' | 'V' | null,
        isEncoded: originalFilename.includes('[E]'),
        dateExtracted: null,
      },
      wouldChange: false,
    };
  }

  try {
    const metadata = await getVideoMetadata(originalPath);
    const isEncoded = await isH265Encoded(originalPath);
    const dateExtracted = extractDateFromFilename(originalFilename);
    const parsed = parseExistingFilename(originalFilename, directory);
    const cleanedTitle = cleanFilename(
      parsed.title || originalFilename,
      parsed.studio || undefined
    );

    const components: FilenameComponents = {
      studio: parsed.studio || undefined,
      performer: parsed.performer || undefined,
      title: cleanedTitle || 'Untitled',
      duration: metadata.duration,
      quality: metadata.quality,
      orientation: metadata.orientation,
      isEncoded,
      releaseDate: dateExtracted || undefined,
    };

    const newFilename = buildStandardizedFilename(components);
    const newPath = join(directory, newFilename);

    return {
      standardized: true,
      renamed: false, // Not actually renamed in dry run
      newPath,
      newFilename,
      originalPath,
      originalFilename,
      changes: {
        studioExtracted: components.studio || null,
        performerExtracted: components.performer || null,
        titleExtracted: components.title,
        durationDetected: metadata.duration,
        qualityDetected: metadata.quality,
        orientationDetected: metadata.orientation,
        isEncoded,
        dateExtracted,
      },
      wouldChange: newPath !== originalPath,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return {
      standardized: false,
      renamed: false,
      newPath: null,
      newFilename: null,
      originalPath,
      originalFilename,
      changes: {
        studioExtracted: null,
        performerExtracted: null,
        titleExtracted: null,
        durationDetected: null,
        qualityDetected: null,
        orientationDetected: null,
        isEncoded: false,
        dateExtracted: null,
      },
      error: errorMessage,
      wouldChange: false,
    };
  }
}
