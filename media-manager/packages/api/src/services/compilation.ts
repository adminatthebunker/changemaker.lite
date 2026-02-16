import { spawn } from 'child_process';
import { join, dirname } from 'path';
import { writeFile, mkdir, unlink } from 'fs/promises';
import { fileURLToPath } from 'url';
import { db, schema } from '../db/index.js';
import { eq, and, not, like, sql } from 'drizzle-orm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MEDIA_PATH = process.env.MEDIA_PATH || '/media';
const DATA_DIR = process.env.DATA_DIR || join(__dirname, '../../../../data');
const COMPILATIONS_DIR = process.env.PLAYBACK_PATH || '/media/playback';

export interface CompilationParams {
  targetDuration: number;       // Target duration in seconds
  middleOverlaySource?: string; // Studio/creator name for middle overlay clips
  orientation?: 'V' | 'H';      // Main content orientation (default: V)
  minClipDuration?: number;     // Minimum clip length in seconds
  maxClipDuration?: number;     // Maximum clip length per source
  transitionDuration?: number;  // Crossfade duration in seconds
  resolution?: string;          // Output resolution (e.g., "1080:1920" for vertical)
  // Tag filtering
  includeTags?: number[];           // Tag IDs to include
  includeTagsMode?: 'any' | 'all';  // Match any or all included tags
  excludeTags?: number[];           // Tag IDs to exclude
}

export interface CompilationProgress {
  stage: 'selecting' | 'preparing' | 'encoding' | 'finalizing' | 'complete' | 'error';
  percent: number;
  message: string;
  currentClip?: number;
  totalClips?: number;
  eta?: string;
}

export type ProgressCallback = (progress: CompilationProgress) => void;

interface SelectedClip {
  video: typeof schema.videos.$inferSelect;
  startTime: number;  // Start position in source video
  duration: number;   // Duration to use
  index: number;      // Position in compilation
}

/**
 * Select videos from database for compilation
 */
export async function selectVideosForCompilation(params: CompilationParams): Promise<SelectedClip[]> {
  const {
    targetDuration,
    orientation = 'V',
    minClipDuration = 15,
    maxClipDuration = 120,
    includeTags,
    includeTagsMode = 'any',
    excludeTags,
  } = params;

  // Build set of video IDs to include/exclude based on tags
  let includeVideoIds: Set<number> | null = null;
  let excludeVideoIds: Set<number> = new Set();

  // Get excluded video IDs (videos with any excluded tag)
  if (excludeTags && excludeTags.length > 0) {
    const excludedVideos = await db
      .selectDistinct({ videoId: schema.videoTags.videoId })
      .from(schema.videoTags)
      .where(sql`${schema.videoTags.tagId} IN (${sql.join(excludeTags.map(id => sql`${id}`), sql`, `)})`);
    excludeVideoIds = new Set(excludedVideos.map(v => v.videoId));
  }

  // Get included video IDs based on mode
  if (includeTags && includeTags.length > 0) {
    if (includeTagsMode === 'all') {
      // Must have ALL included tags - use GROUP BY/HAVING COUNT
      const includedVideos = await db
        .select({ videoId: schema.videoTags.videoId })
        .from(schema.videoTags)
        .where(sql`${schema.videoTags.tagId} IN (${sql.join(includeTags.map(id => sql`${id}`), sql`, `)})`)
        .groupBy(schema.videoTags.videoId)
        .having(sql`COUNT(DISTINCT ${schema.videoTags.tagId}) = ${includeTags.length}`);
      includeVideoIds = new Set(includedVideos.map(v => v.videoId));
    } else {
      // Match ANY included tag
      const includedVideos = await db
        .selectDistinct({ videoId: schema.videoTags.videoId })
        .from(schema.videoTags)
        .where(sql`${schema.videoTags.tagId} IN (${sql.join(includeTags.map(id => sql`${id}`), sql`, `)})`);
      includeVideoIds = new Set(includedVideos.map(v => v.videoId));
    }
  }

  // Get all valid videos matching criteria
  const candidates = await db.query.videos.findMany({
    where: (videos, { and, eq, not, like, gte }) => and(
      eq(videos.isValid, true),
      eq(videos.hasAudio, true),
      eq(videos.orientation, orientation),
      not(like(videos.path, '%/gifs/%')),
      gte(videos.durationSeconds, minClipDuration + 10) // Need enough content
    ),
  });

  // Filter candidates by tag criteria
  let filteredCandidates = candidates.filter(video => {
    // Exclude videos with excluded tags
    if (excludeVideoIds.has(video.id)) {
      return false;
    }
    // If include tags specified, video must be in include set
    if (includeVideoIds !== null && !includeVideoIds.has(video.id)) {
      return false;
    }
    return true;
  });

  if (filteredCandidates.length === 0) {
    const tagInfo = [];
    if (includeTags && includeTags.length > 0) {
      tagInfo.push(`includeTags: ${includeTags.length} (mode: ${includeTagsMode})`);
    }
    if (excludeTags && excludeTags.length > 0) {
      tagInfo.push(`excludeTags: ${excludeTags.length}`);
    }
    throw new Error(`No videos found matching criteria (orientation: ${orientation}, hasAudio: true${tagInfo.length > 0 ? ', ' + tagInfo.join(', ') : ''})`);
  }

  // Shuffle for variety
  const shuffled = [...filteredCandidates].sort(() => Math.random() - 0.5);

  const clips: SelectedClip[] = [];
  let accumulatedDuration = 0;
  let clipIndex = 0;

  // Keep adding clips until we reach target duration
  for (const video of shuffled) {
    if (accumulatedDuration >= targetDuration) break;

    const videoLength = video.durationSeconds || 0;
    if (videoLength < minClipDuration + 10) continue;

    // Calculate clip duration - random within bounds
    const remaining = targetDuration - accumulatedDuration;
    const maxClip = Math.min(maxClipDuration, videoLength - 10, remaining + 30);
    const minClip = Math.min(minClipDuration, maxClip);
    const clipDuration = minClip + Math.random() * (maxClip - minClip);

    // Random start position (leave buffer at end)
    const maxStart = Math.max(0, videoLength - clipDuration - 5);
    const startTime = Math.floor(Math.random() * maxStart);

    clips.push({
      video,
      startTime,
      duration: Math.floor(clipDuration),
      index: clipIndex++,
    });

    accumulatedDuration += clipDuration;
  }

  // If we don't have enough content, allow reusing some videos
  if (accumulatedDuration < targetDuration * 0.8) {
    console.warn(`Only found ${Math.floor(accumulatedDuration / 60)}min of content, target was ${Math.floor(targetDuration / 60)}min`);
  }

  return clips;
}

/**
 * Get horizontal overlay clips for middle section
 */
export async function selectOverlayClips(source: string, count: number = 5): Promise<SelectedClip[]> {
  // Find horizontal videos from the specified source (GIFs or studio)
  const candidates = await db.query.videos.findMany({
    where: (videos, { and, eq, or, like }) => and(
      eq(videos.isValid, true),
      eq(videos.orientation, 'H'),
      or(
        eq(videos.studio, source),
        like(videos.path, `%/gifs/${source}/%`)
      )
    ),
    limit: count * 3, // Get more than needed for shuffling
  });

  if (candidates.length === 0) {
    return [];
  }

  const shuffled = [...candidates].sort(() => Math.random() - 0.5).slice(0, count);

  return shuffled.map((video, index) => ({
    video,
    startTime: 0,
    duration: Math.min(video.durationSeconds || 30, 60), // Max 60s per overlay
    index,
  }));
}

/**
 * Generate ffmpeg concat file
 */
async function generateConcatFile(clips: SelectedClip[], outputPath: string): Promise<string> {
  const concatPath = join(DATA_DIR, 'concat_list.txt');

  // Create concat file with trimmed inputs
  const lines = clips.map(clip => {
    const escaped = clip.video.path.replace(/'/g, "'\\''");
    return `file '${escaped}'
inpoint ${clip.startTime}
outpoint ${clip.startTime + clip.duration}`;
  });

  await writeFile(concatPath, lines.join('\n'));
  return concatPath;
}

/**
 * Parse ffmpeg progress from stderr
 */
function parseFFmpegProgress(line: string, totalDuration: number): Partial<CompilationProgress> | null {
  // Match time=00:00:00.00 format
  const timeMatch = line.match(/time=(\d{2}):(\d{2}):(\d{2})\.(\d{2})/);
  if (timeMatch) {
    const hours = parseInt(timeMatch[1]);
    const minutes = parseInt(timeMatch[2]);
    const seconds = parseInt(timeMatch[3]);
    const currentTime = hours * 3600 + minutes * 60 + seconds;
    const percent = Math.min(99, Math.floor((currentTime / totalDuration) * 100));

    return {
      percent,
      message: `Encoding: ${formatDuration(currentTime)} / ${formatDuration(totalDuration)}`,
    };
  }

  // Match speed for ETA calculation
  const speedMatch = line.match(/speed=\s*([\d.]+)x/);
  if (speedMatch) {
    const speed = parseFloat(speedMatch[1]);
    if (speed > 0) {
      return { eta: `~${Math.ceil((totalDuration / speed) / 60)}min remaining` };
    }
  }

  return null;
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h > 0 ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
               : `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Execute ffmpeg compilation
 */
async function executeFFmpeg(
  concatPath: string,
  outputPath: string,
  totalDuration: number,
  resolution: string,
  onProgress: ProgressCallback
): Promise<void> {
  return new Promise((resolve, reject) => {
    // Use concat demuxer for efficient multi-file concatenation
    const args = [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', concatPath,
      '-vf', `scale=${resolution}:force_original_aspect_ratio=decrease,pad=${resolution}:(ow-iw)/2:(oh-ih)/2`,
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '23',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      '-progress', 'pipe:2', // Progress to stderr
      outputPath,
    ];

    const ffmpeg = spawn('ffmpeg', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stderr = '';

    ffmpeg.stderr.on('data', (data) => {
      const output = data.toString();
      stderr += output;

      // Parse progress
      for (const line of output.split('\n')) {
        const progress = parseFFmpegProgress(line, totalDuration);
        if (progress) {
          onProgress({
            stage: 'encoding',
            percent: progress.percent ?? 0,
            message: progress.message ?? 'Encoding...',
            eta: progress.eta,
          });
        }
      }
    });

    ffmpeg.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}:\n${stderr.slice(-1000)}`));
      }
    });

    ffmpeg.on('error', (err) => {
      reject(new Error(`FFmpeg spawn error: ${err.message}`));
    });
  });
}

/**
 * Main compilation function
 */
export async function createCompilation(
  params: CompilationParams,
  onProgress: ProgressCallback
): Promise<{ compilationId: number; outputPath: string }> {
  const {
    targetDuration,
    resolution = '1080:1920', // Vertical by default
    middleOverlaySource,
  } = params;

  try {
    // Ensure output directory exists
    await mkdir(COMPILATIONS_DIR, { recursive: true });

    // Stage 1: Select videos
    onProgress({
      stage: 'selecting',
      percent: 5,
      message: 'Selecting videos from library...',
    });

    const clips = await selectVideosForCompilation(params);
    const actualDuration = clips.reduce((sum, c) => sum + c.duration, 0);

    onProgress({
      stage: 'selecting',
      percent: 15,
      message: `Selected ${clips.length} clips (${formatDuration(actualDuration)})`,
      totalClips: clips.length,
    });

    // Stage 2: Prepare concat file
    onProgress({
      stage: 'preparing',
      percent: 20,
      message: 'Preparing ffmpeg input...',
    });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const outputFilename = `compilation_${timestamp}.mp4`;
    const outputPath = join(COMPILATIONS_DIR, outputFilename);

    const concatPath = await generateConcatFile(clips, outputPath);

    // Stage 3: Execute ffmpeg
    onProgress({
      stage: 'encoding',
      percent: 25,
      message: 'Starting encoding...',
    });

    await executeFFmpeg(concatPath, outputPath, actualDuration, resolution, onProgress);

    // Cleanup concat file
    try {
      await unlink(concatPath);
    } catch {}

    // Stage 4: Save to database
    onProgress({
      stage: 'finalizing',
      percent: 98,
      message: 'Saving compilation record...',
    });

    const [compilation] = await db.insert(schema.compilations).values({
      filename: outputFilename,
      path: outputPath,
      durationSeconds: actualDuration,
      videoIds: clips.map(c => c.video.id),
      settings: params as Record<string, unknown>,
      createdAt: new Date(),
    }).returning();

    onProgress({
      stage: 'complete',
      percent: 100,
      message: `Compilation complete: ${outputFilename}`,
    });

    return {
      compilationId: compilation.id,
      outputPath,
    };

  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    onProgress({
      stage: 'error',
      percent: 0,
      message: `Error: ${message}`,
    });
    throw error;
  }
}

/**
 * Get compilation preview (without actually creating it)
 */
export async function previewCompilation(params: CompilationParams): Promise<{
  clips: Array<{
    id: number;
    filename: string;
    studio: string | null;
    performer: string | null;
    startTime: number;
    duration: number;
  }>;
  totalDuration: number;
  estimatedOutputSize: number;
  tagStats?: {
    totalVideosWithTags: number;
    uniqueTagsUsed: number;
    topTags: Array<{ id: number; name: string; count: number }>;
  };
}> {
  const clips = await selectVideosForCompilation(params);
  const totalDuration = clips.reduce((sum, c) => sum + c.duration, 0);

  // Rough estimate: ~2MB per minute at medium quality
  const estimatedOutputSize = Math.ceil(totalDuration / 60) * 2 * 1024 * 1024;

  // Calculate tag statistics for selected videos
  const videoIds = clips.map(c => c.video.id);
  let tagStats: {
    totalVideosWithTags: number;
    uniqueTagsUsed: number;
    topTags: Array<{ id: number; name: string; count: number }>;
  } | undefined;

  if (videoIds.length > 0) {
    // Get tag usage for selected videos
    const tagUsage = await db
      .select({
        tagId: schema.videoTags.tagId,
        tagName: schema.tags.name,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.videoTags)
      .innerJoin(schema.tags, eq(schema.videoTags.tagId, schema.tags.id))
      .where(sql`${schema.videoTags.videoId} IN (${sql.join(videoIds.map(id => sql`${id}`), sql`, `)})`)
      .groupBy(schema.videoTags.tagId, schema.tags.name)
      .orderBy(sql`count(*) DESC`)
      .limit(10);

    // Count videos with at least one tag
    const videosWithTags = await db
      .selectDistinct({ videoId: schema.videoTags.videoId })
      .from(schema.videoTags)
      .where(sql`${schema.videoTags.videoId} IN (${sql.join(videoIds.map(id => sql`${id}`), sql`, `)})`);

    tagStats = {
      totalVideosWithTags: videosWithTags.length,
      uniqueTagsUsed: tagUsage.length,
      topTags: tagUsage.map(t => ({
        id: t.tagId,
        name: t.tagName,
        count: t.count,
      })),
    };
  }

  return {
    clips: clips.map(c => ({
      id: c.video.id,
      filename: c.video.filename,
      studio: c.video.studio,
      performer: c.video.performer,
      startTime: c.startTime,
      duration: c.duration,
    })),
    totalDuration,
    estimatedOutputSize,
    tagStats,
  };
}

/**
 * Get available overlay sources (GIF creators and horizontal content studios)
 */
export async function getOverlaySources(): Promise<Array<{
  name: string;
  type: 'gif' | 'studio';
  count: number;
}>> {
  // Get GIF creators from path
  const gifVideos = await db.query.videos.findMany({
    where: (videos, { and, eq, like }) => and(
      eq(videos.isValid, true),
      eq(videos.orientation, 'H'),
      like(videos.path, '%/gifs/%')
    ),
    columns: { path: true },
  });

  // Extract creator names from paths like /gifs/CreatorName/horizontal/...
  const gifCreators = new Map<string, number>();
  for (const v of gifVideos) {
    const match = v.path.match(/\/gifs\/([^/]+)\//);
    if (match) {
      gifCreators.set(match[1], (gifCreators.get(match[1]) || 0) + 1);
    }
  }

  // Get studios with horizontal content
  const studioResult = await db
    .select({
      studio: schema.videos.studio,
      count: sql<number>`count(*)`,
    })
    .from(schema.videos)
    .where(and(
      eq(schema.videos.isValid, true),
      eq(schema.videos.orientation, 'H'),
      not(like(schema.videos.path, '%/gifs/%'))
    ))
    .groupBy(schema.videos.studio);

  const sources: Array<{ name: string; type: 'gif' | 'studio'; count: number }> = [];

  for (const [name, count] of gifCreators) {
    sources.push({ name, type: 'gif', count });
  }

  for (const row of studioResult) {
    if (row.studio) {
      sources.push({ name: row.studio, type: 'studio', count: row.count });
    }
  }

  return sources.sort((a, b) => b.count - a.count);
}
