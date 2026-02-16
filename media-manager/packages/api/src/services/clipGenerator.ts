/**
 * Clip Generator Service (Stage 2)
 *
 * Extracts selected clips using FFmpeg, creates a compilation video,
 * and generates GIFs for clips under 60 seconds.
 * Supports caption burning and closing ad frames.
 */

import { db, schema } from '../db/index.js';
import { eq, and } from 'drizzle-orm';
import { spawn } from 'child_process';
import { mkdir, writeFile, unlink, readdir, rm, stat } from 'fs/promises';
import { existsSync } from 'fs';
import { join, basename, dirname } from 'path';
import type { ProgressCallback, DigestProgress } from './digest/types.js';
import type { CaptionStyle } from '../db/schema.js';
import {
  generateASSFile,
  cleanupASSFile,
  type TranscriptSegment,
  type TranscriptEdit,
} from './subtitleGenerator.js';
import { autoLinkDigestSegmentTags } from './clipTagMapper.js';
import { processWithConcurrency } from './concurrencyPool.js';

// Output directories
const PLAYBACK_DIR = process.env.PLAYBACK_PATH || '/media/playback';
const INBOX_DIR = process.env.INBOX_PATH || '/media/inbox';
const GIFS_BASE_DIR = process.env.GIFS_DIR || '/media/gifs';
const AD_FRAMES_DIR = process.env.AD_FRAMES_DIR || '/media-manager/data/ad_frames';

// FFmpeg settings
const MAX_GIF_DURATION = 60; // Only create GIFs for clips <= 60s
const ENCODE_CONCURRENCY = Math.max(1, parseInt(process.env.FFMPEG_ENCODE_CONCURRENCY || '1', 10));

export interface GenerationOptions {
  clipIds?: number[];           // Optional: specific clips to include (default: all included)
  burnCaptions?: boolean;
  captionStyle?: CaptionStyle;
  editedTranscript?: TranscriptEdit[];
  closingAdImagePath?: string;
  closingAdDuration?: number;   // seconds (3-10)
  name?: string;                // Optional: user-provided name for the compilation
  sequenceOnly?: boolean;       // If true, only generate compilation, skip individual clips
}

export interface GenerationResult {
  compilation?: {
    id: number;
    path: string;
    filename: string;
    duration: number;
    hasCaptions: boolean;
    hasClosingAd: boolean;
  };
  clips: Array<{
    id: number;
    clipPath: string;
    gifPath?: string;
    duration: number;
  }>;
}

/**
 * Detect available video encoder (NVENC vs CPU)
 */
async function detectEncoder(): Promise<{
  video: string;
  videoOpts: string[];
}> {
  return new Promise((resolve) => {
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
            '-bf', '3',                 // B-frames for better compression efficiency
            '-gpu', '0',
            '-tag:v', 'hvc1',
          ],
        });
      } else {
        // Fallback to CPU
        resolve({
          video: 'libx265',
          videoOpts: ['-preset', 'medium', '-crf', '21', '-tag:v', 'hvc1'],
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
}

/**
 * Run FFmpeg command and return promise
 */
function runFFmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    console.log(`[ClipGen] ffmpeg ${args.join(' ')}`);
    const ffmpeg = spawn('ffmpeg', args, { stdio: ['pipe', 'pipe', 'pipe'] });

    let stderr = '';
    ffmpeg.stderr?.on('data', (data) => {
      stderr += data.toString();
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
 * Extract a single clip from source video
 */
async function extractClip(
  sourcePath: string,
  startTime: number,
  duration: number,
  outputPath: string,
  encoder: { video: string; videoOpts: string[] }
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

  await runFFmpeg(args);
}

/**
 * Extract a single clip with burned-in captions
 */
async function extractClipWithCaptions(
  sourcePath: string,
  startTime: number,
  duration: number,
  outputPath: string,
  encoder: { video: string; videoOpts: string[] },
  assPath: string
): Promise<void> {
  const args = [
    '-y',
    '-ss', startTime.toString(),
    '-t', duration.toString(),
    '-i', sourcePath,
    '-vf', `ass=${assPath}`,
    '-c:v', encoder.video,
    ...encoder.videoOpts,
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    outputPath,
  ];

  await runFFmpeg(args);
}

/**
 * Get video resolution using ffprobe
 */
async function getVideoResolution(videoPath: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const ffprobe = spawn('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height',
      '-of', 'json',
      videoPath,
    ]);

    let output = '';
    ffprobe.stdout.on('data', (data) => {
      output += data.toString();
    });

    ffprobe.on('close', (code) => {
      if (code === 0) {
        try {
          const data = JSON.parse(output);
          const stream = data.streams?.[0];
          if (stream?.width && stream?.height) {
            resolve({ width: stream.width, height: stream.height });
          } else {
            resolve({ width: 1920, height: 1080 }); // Default to 1080p
          }
        } catch {
          resolve({ width: 1920, height: 1080 });
        }
      } else {
        resolve({ width: 1920, height: 1080 });
      }
    });

    ffprobe.on('error', () => {
      resolve({ width: 1920, height: 1080 });
    });
  });
}

/**
 * Create a video from a static image (for closing ad frame)
 */
async function createAdFrameVideo(
  imagePath: string,
  duration: number,
  outputPath: string,
  targetResolution: { width: number; height: number },
  encoder: { video: string; videoOpts: string[] }
): Promise<void> {
  const { width, height } = targetResolution;

  // Create video from static image, scaling to match target resolution
  const args = [
    '-y',
    '-loop', '1',
    '-i', imagePath,
    '-t', duration.toString(),
    '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`,
    '-c:v', encoder.video,
    ...encoder.videoOpts,
    '-pix_fmt', 'yuv420p',
    // Add silent audio track to match compilation
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-shortest',
    '-c:a', 'aac',
    '-b:a', '128k',
    outputPath,
  ];

  await runFFmpeg(args);
}

/**
 * Extract clip as MPEG-TS for concatenation
 */
async function extractClipAsTs(
  sourcePath: string,
  startTime: number,
  duration: number,
  outputPath: string,
  encoder: { video: string; videoOpts: string[] }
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
    '-f', 'mpegts',
    outputPath,
  ];

  await runFFmpeg(args);
}

/**
 * Extract clip as MPEG-TS with burned-in captions for concatenation
 */
async function extractClipAsTsWithCaptions(
  sourcePath: string,
  startTime: number,
  duration: number,
  outputPath: string,
  encoder: { video: string; videoOpts: string[] },
  assPath: string
): Promise<void> {
  const args = [
    '-y',
    '-ss', startTime.toString(),
    '-t', duration.toString(),
    '-i', sourcePath,
    '-vf', `ass=${assPath}`,
    '-c:v', encoder.video,
    ...encoder.videoOpts,
    '-c:a', 'aac',
    '-b:a', '128k',
    '-f', 'mpegts',
    outputPath,
  ];

  await runFFmpeg(args);
}

/**
 * Remux an MPEG-TS file to MP4 (no re-encoding, near-instant)
 */
async function remuxTsToMp4(tsPath: string, mp4Path: string): Promise<void> {
  const args = [
    '-y',
    '-i', tsPath,
    '-c', 'copy',
    '-movflags', '+faststart',
    mp4Path,
  ];
  await runFFmpeg(args);
}

/**
 * Concatenate clips into a single video
 */
async function concatenateClips(
  clipPaths: string[],
  outputPath: string,
  tempDir: string
): Promise<void> {
  // Create concat file
  const concatFile = join(tempDir, 'concat.txt');
  const concatContent = clipPaths.map(p => `file '${p}'`).join('\n');
  await writeFile(concatFile, concatContent);

  const args = [
    '-y',
    '-f', 'concat',
    '-safe', '0',
    '-i', concatFile,
    '-c', 'copy',
    '-movflags', '+faststart',
    outputPath,
  ];

  await runFFmpeg(args);
}

/**
 * Create a GIF-friendly video file (short clip for sharing)
 * These are actually short MP4s, not actual GIFs - better quality and smaller size
 */
async function createGifVideo(
  sourcePath: string,
  outputPath: string,
  encoder: { video: string; videoOpts: string[] }
): Promise<void> {
  // Just copy the clip - it's already encoded
  const args = [
    '-y',
    '-i', sourcePath,
    '-c', 'copy',
    '-movflags', '+faststart',
    outputPath,
  ];

  await runFFmpeg(args);
}

/**
 * Format timestamp for filename
 */
function formatTimestamp(): string {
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
 * Merge contiguous clips that are within the gap threshold of each other.
 * Uses fuzzy position matching - clips in the same position family can merge.
 * This ensures output matches what users see in the UI.
 */
const MERGE_GAP_THRESHOLD = 10; // seconds - max gap between clips to consider contiguous
const MIN_MERGE_DURATION = 15; // seconds - minimum duration for a merged clip

/**
 * Position families for fuzzy matching.
 * Clips with positions in the same family can be merged together.
 */
const POSITION_FAMILIES: Record<string, string[]> = {
  oral: ['oral', 'blowjob', 'deepthroat', 'facefuck', 'fellatio', 'cunnilingus', 'rimming', 'bj', 'sucking'],
  cowgirl: ['cowgirl', 'reverse cowgirl', 'riding', 'girl on top', 'woman on top'],
  doggy: ['doggy style', 'doggy', 'prone bone', 'prone', 'from behind', 'rear entry', 'doggystyle'],
  missionary: ['missionary', 'mish', 'face to face'],
  standing: ['standing', 'against wall', 'lifted'],
  anal: ['anal', 'ass fuck', 'sodomy'],
  handjob: ['handjob', 'stroking', 'jerking'],
  titjob: ['titjob', 'titfuck', 'boobjob', 'paizuri'],
};

/**
 * Get the position family for a given position string.
 */
function getPositionFamily(position: string | null | undefined): string | null {
  if (!position) return null;
  const lower = position.toLowerCase();
  for (const [family, members] of Object.entries(POSITION_FAMILIES)) {
    if (members.some(m => lower.includes(m) || m.includes(lower))) {
      return family;
    }
  }
  return position.toLowerCase();
}

/**
 * Check if two positions are similar enough to be merged.
 * Returns true if:
 * - BOTH positions are null/undefined (both untagged)
 * - BOTH positions are in the same family
 *
 * NOTE: If only ONE position is null, returns FALSE to prevent
 * random merges between tagged and untagged clips.
 */
function arePositionsSimilar(pos1: string | null | undefined, pos2: string | null | undefined): boolean {
  const family1 = getPositionFamily(pos1);
  const family2 = getPositionFamily(pos2);

  // Both null = both untagged, allow merge
  if (family1 === null && family2 === null) return true;

  // One null, one not = different categories, don't merge
  if (family1 === null || family2 === null) return false;

  return family1 === family2;
}

interface MergedClip {
  id: number;           // Use first clip's ID as representative
  originalIds: number[];
  clipType: string;
  position: string | null;
  startTime: number;
  endTime: number;
  duration: number;
  isHook: number;
  mergedCount: number;
  tags: string[];       // Combined tags from all merged clips
}

function mergeContiguousClips<T extends {
  id: number;
  startTime: number;
  endTime?: number;
  duration: number;
  clipType: string;
  position?: string | null;
  isHook?: number;
  sequenceOrder?: number;
  tags?: string[] | null;
}>(clips: T[], minDuration: number = MIN_MERGE_DURATION): MergedClip[] {
  if (clips.length === 0) return [];

  // Separate hook clips from regular clips (hooks are intentionally short, don't filter them)
  const hookClips = clips.filter(c => c.isHook === 1);
  const regularClips = clips.filter(c => c.isHook !== 1);

  // Sort regular clips by sequenceOrder to preserve intended order, falling back to startTime
  const sorted = [...regularClips].sort((a, b) =>
    (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0) || a.startTime - b.startTime
  );

  const result: MergedClip[] = [];

  // Process regular clips with merge logic
  if (sorted.length > 0) {
    let currentGroup: T[] = [sorted[0]];

    for (let i = 1; i < sorted.length; i++) {
      const prev = currentGroup[currentGroup.length - 1];
      const curr = sorted[i];

      // Calculate end times
      const prevEndTime = prev.endTime ?? (prev.startTime + prev.duration);
      const currStartTime = curr.startTime;

      // Check if should merge: within gap threshold AND similar position
      // Negative gaps (overlaps) are allowed - they should merge
      const gap = currStartTime - prevEndTime;
      const withinGap = gap <= MERGE_GAP_THRESHOLD;
      const samePosition = arePositionsSimilar(prev.position, curr.position);

      if (withinGap && samePosition) {
        currentGroup.push(curr);
      } else {
        // Finalize current group and start new one
        result.push(createMergedClip(currentGroup));
        currentGroup = [curr];
      }
    }

    // Don't forget the last group
    result.push(createMergedClip(currentGroup));
  }

  // Filter short clips (but NOT hooks - they're intentionally short teasers)
  const filteredResult = result.filter(clip => clip.duration >= minDuration);

  // Prepend hook clips (they go first in the compilation)
  const hookMerged = hookClips.map(h => createMergedClip([h]));

  return [...hookMerged, ...filteredResult];
}

function createMergedClip<T extends {
  id: number;
  startTime: number;
  endTime?: number;
  duration: number;
  clipType: string;
  position?: string | null;
  isHook?: number;
  tags?: string[] | null;
}>(clips: T[]): MergedClip {
  const first = clips[0];
  const last = clips[clips.length - 1];
  const lastEndTime = last.endTime ?? (last.startTime + last.duration);

  // Combine tags from all clips, deduplicated
  const allTags = [...new Set(clips.flatMap(c => c.tags || []))];

  return {
    id: first.id,
    originalIds: clips.map(c => c.id),
    clipType: first.clipType,
    position: first.position || null,
    startTime: first.startTime,
    endTime: lastEndTime,
    duration: lastEndTime - first.startTime,
    isHook: clips.some(c => c.isHook === 1) ? 1 : 0,
    mergedCount: clips.length,
    tags: allTags,
  };
}

/**
 * Generate a descriptive folder name for digest output
 */
function generateDigestFolderName(
  video: { studio: string | null; performer: string | null; title: string | null; filename: string }
): string {
  const timestamp = formatTimestamp();

  // Build name from video metadata
  const parts: string[] = ['Digest'];

  if (video.studio) {
    parts.push(video.studio);
  }

  if (video.performer) {
    parts.push(video.performer);
  }

  if (video.title) {
    parts.push(video.title);
  } else {
    // Fallback: clean filename
    const cleanName = basename(video.filename, '.mp4')
      .replace(/\s*\[.*?\]\s*/g, '')  // Remove bracketed metadata
      .trim();
    if (cleanName && !parts.includes(cleanName)) {
      parts.push(cleanName);
    }
  }

  // Add timestamp
  parts.push(`[${timestamp}]`);

  // Sanitize for filesystem
  return parts.join(' - ')
    .replace(/[<>:"/\\|?*]/g, '')  // Remove invalid chars
    .replace(/\s+/g, ' ')          // Normalize whitespace
    .trim()
    .substring(0, 200);            // Limit length
}

/**
 * Calculate total size of a folder
 */
async function calculateFolderSize(folderPath: string): Promise<number> {
  let totalSize = 0;

  try {
    const entries = await readdir(folderPath, { withFileTypes: true });

    for (const entry of entries) {
      const entryPath = join(folderPath, entry.name);

      if (entry.isDirectory()) {
        totalSize += await calculateFolderSize(entryPath);
      } else if (entry.isFile()) {
        const stats = await stat(entryPath);
        totalSize += stats.size;
      }
    }
  } catch {
    // Ignore errors (e.g., permission denied)
  }

  return totalSize;
}

/**
 * Main generation pipeline
 */
export async function executeGeneration(
  digestId: number,
  onProgress: ProgressCallback,
  options: GenerationOptions = {}
): Promise<GenerationResult> {
  const {
    clipIds,
    burnCaptions = false,
    captionStyle = { position: 'bottom', fontSize: 'medium' },
    editedTranscript,
    closingAdImagePath,
    closingAdDuration = 5,
    name,
    sequenceOnly = false,  // If true, only create compilation (no individual clips)
  } = options;

  // Get digest and video info
  const digest = await db.query.videoDigests.findFirst({
    where: eq(schema.videoDigests.id, digestId),
  });

  if (!digest) {
    throw new Error(`Digest ${digestId} not found`);
  }

  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, digest.videoId),
  });

  if (!video) {
    throw new Error(`Video ${digest.videoId} not found`);
  }

  // Get selected segments from videoSegments table (V2 pipeline)
  // Order by hooks first (isHook desc), then chronologically (startTime asc)
  let allSegments = await db.query.videoSegments.findMany({
    where: eq(schema.videoSegments.digestId, digestId),
    orderBy: (segments, { asc, desc }) => [desc(segments.isHook), asc(segments.startTime)],
  });

  // Filter segments based on mode:
  // - sequenceOnly=true (Abstract panel): use isIncluded (sequence selection)
  // - sequenceOnly=false (Clips panel): use includeInClips (individual clips selection)
  let selectedClips = allSegments
    .filter((seg) => sequenceOnly ? seg.isIncluded === true : seg.includeInClips === true)
    .map((seg) => ({
      id: seg.id,
      digestId: seg.digestId,
      videoId: seg.videoId,
      clipType: seg.segmentType,  // Map segmentType to clipType
      startTime: seg.startTime,
      endTime: seg.endTime,
      duration: seg.duration,
      position: seg.dominantPosition,  // Map dominantPosition to position
      includeInClips: seg.includeInClips ? 1 : 0,  // Convert boolean to integer
      isHook: seg.isHook ? 1 : 0,  // Convert boolean to integer
      interestScore: seg.interestScore,
      tags: seg.tags,
      reason: seg.positionChange || seg.transcriptSnippet,
      transcriptHint: seg.transcriptSnippet,
      sequenceOrder: seg.sequenceOrder ?? 0,
    }));

  // If specific clipIds provided, further filter
  if (clipIds && clipIds.length > 0) {
    selectedClips = selectedClips.filter((clip) => clipIds.includes(clip.id));
  }

  if (selectedClips.length === 0) {
    throw new Error(`No included clips found for digest ${digestId}`);
  }

  // Merge contiguous clips (within 5 seconds, same position) to match UI display
  const mergedClips = mergeContiguousClips(selectedClips);
  const mergedCount = selectedClips.length - mergedClips.length;

  // Get transcript for captions if needed
  let transcript: TranscriptSegment[] = [];
  if (burnCaptions && digest.transcript) {
    transcript = digest.transcript as TranscriptSegment[];
  }

  console.log(`[ClipGen] Starting generation for digest ${digestId} with ${selectedClips.length} clips (${mergedClips.length} after merging${mergedCount > 0 ? `, ${mergedCount} merged` : ''}) [mode: ${sequenceOnly ? 'sequence' : 'clips'}]`);
  console.log(`[ClipGen] Options: burnCaptions=${burnCaptions}, closingAd=${!!closingAdImagePath}`);
  onProgress({ stage: 'extracting', percent: 5, message: `Found ${mergedClips.length} clips to extract${mergedCount > 0 ? ` (${selectedClips.length} merged into ${mergedClips.length})` : ''}` });

  // Detect encoder
  const encoder = await detectEncoder();
  console.log(`[ClipGen] Using encoder: ${encoder.video}`);

  // Create output directories - now using folder-based organization in inbox
  const videoName = basename(video.filename, '.mp4').replace(/\s*\[.*?\]\s*/g, '').trim();
  const orientation = video.orientation || 'H';

  // Generate folder name and create output folder in inbox
  // In sequenceOnly mode, skip folder creation entirely - compilation goes directly to inbox root
  const folderName = generateDigestFolderName(video);
  const outputFolderPath = join(INBOX_DIR, folderName);
  const clipsSubdir = join(outputFolderPath, 'clips');

  let outputFolder: { id: number } | null = null;

  if (!sequenceOnly) {
    // Only create folder structure when generating individual clips
    await mkdir(clipsSubdir, { recursive: true });
    console.log(`[ClipGen] Created output folder: ${outputFolderPath}`);

    // Create folder tracking record in database
    const [folder] = await db.insert(schema.digestOutputFolders).values({
      digestId,
      videoId: video.id,
      folderPath: outputFolderPath,
      folderName,
      createdAt: new Date(),
    }).returning();
    outputFolder = folder;
    console.log(`[ClipGen] Created folder record: ${outputFolder.id}`);
  } else {
    console.log(`[ClipGen] Sequence-only mode: skipping folder creation, compilation will go to inbox root`);
  }

  // Create temp directory for TS files
  const tempDir = `/tmp/clipgen_${digestId}_${Date.now()}`;
  await mkdir(tempDir, { recursive: true });

  const result: GenerationResult = {
    clips: [],
  };

  try {
    // Pre-allocate TS file slots by index for correct concatenation order
    const tsFiles: (string | null)[] = new Array(mergedClips.length).fill(null);
    let totalDuration = 0;
    let completedCount = 0;

    // Shared NVENC failure flag — once NVENC fails, all subsequent clips use CPU
    let nvencFailed = false;
    const cpuEncoder = { video: 'libx265', videoOpts: ['-preset', 'medium', '-crf', '21', '-tag:v', 'hvc1'] };

    console.log(`[ClipGen] Encoding clips with concurrency=${ENCODE_CONCURRENCY}, encoder=${encoder.video} (${encoder.video.includes('nvenc') ? 'GPU NVENC' : 'CPU'})`);

    // Extract each merged clip in parallel (contiguous clips are combined into single outputs)
    const poolResults = await processWithConcurrency(mergedClips, ENCODE_CONCURRENCY, async (clip, i) => {
      const clipNum = String(i + 1).padStart(2, '0');
      const mergeInfo = clip.mergedCount > 1 ? ` (${clip.mergedCount} merged)` : '';

      // Only create generated clip record if not in sequenceOnly mode
      let generatedClipId: number | null = null;
      if (!sequenceOnly && outputFolder) {
        const [generatedClip] = await db.insert(schema.digestGeneratedClips).values({
          selectedClipId: clip.id,
          digestId,
          folderId: outputFolder.id,
          status: 'processing',
          createdAt: new Date(),
        }).returning();
        generatedClipId = generatedClip.id;
      }

      let assPath: string | null = null;
      let usedEncoder = nvencFailed ? cpuEncoder : encoder;

      try {
        // Generate ASS file for this clip if captions enabled
        if (burnCaptions && transcript.length > 0) {
          assPath = await generateASSFile(
            transcript,
            clip.startTime,
            clip.duration,
            captionStyle,
            editedTranscript,
            tempDir
          );
        }

        // Determine clip filename - clips now go into folder/clips/
        const durationStr = formatDuration(clip.duration);
        const clipTypeName = clip.clipType === 'action' && clip.position
          ? `action-${clip.position.replace(/\s+/g, '-')}`
          : clip.clipType;
        const captionTag = burnCaptions ? ' [CC]' : '';
        const mergedTag = clip.mergedCount > 1 ? ` [${clip.mergedCount}m]` : '';

        // Build name prefix from studio, performer, and title
        const nameParts: string[] = [];
        if (video.studio) nameParts.push(video.studio);
        if (video.performer) nameParts.push(video.performer);
        if (video.title) nameParts.push(video.title);
        const namePrefix = nameParts.length > 0 ? `${nameParts.join(' - ')} - ` : '';

        // Build tags suffix (limit to 3 tags, exclude position since it's in clipTypeName)
        const displayTags = clip.tags
          .filter(t => t.toLowerCase() !== clip.position?.toLowerCase())
          .slice(0, 3);
        const tagsStr = displayTags.length > 0 ? ` (${displayTags.join(', ')})` : '';

        const clipFilename = `${namePrefix}${clipNum} ${clipTypeName}${tagsStr} [${durationStr}] [E]${captionTag}${mergedTag} [${orientation}].mp4`;
        const clipPath = join(clipsSubdir, clipFilename);

        // Extract as TS for concatenation (with or without captions)
        const tsPath = join(tempDir, `clip_${clipNum}.ts`);

        try {
          if (assPath) {
            await extractClipAsTsWithCaptions(video.path, clip.startTime, clip.duration, tsPath, usedEncoder, assPath);
          } else {
            await extractClipAsTs(video.path, clip.startTime, clip.duration, tsPath, usedEncoder);
          }
        } catch (nvencErr) {
          const errorMsg = nvencErr instanceof Error ? nvencErr.message : String(nvencErr);
          // If using NVENC and it fails for ANY reason, retry with CPU encoder
          if (usedEncoder.video.includes('nvenc')) {
            console.warn(`[ClipGen] NVENC failed for clip ${i + 1}, retrying with CPU encoder: ${errorMsg.slice(-200)}`);
            nvencFailed = true;
            usedEncoder = cpuEncoder;

            if (assPath) {
              await extractClipAsTsWithCaptions(video.path, clip.startTime, clip.duration, tsPath, usedEncoder, assPath);
            } else {
              await extractClipAsTs(video.path, clip.startTime, clip.duration, tsPath, usedEncoder);
            }
          } else {
            throw nvencErr;
          }
        }

        tsFiles[i] = tsPath;
        totalDuration += clip.duration;

        // Create standalone MP4 via remux from TS (no re-encoding) - SKIP in sequenceOnly mode
        if (!sequenceOnly) {
          await remuxTsToMp4(tsPath, clipPath);

          // Create GIF path if duration <= 60s
          let gifPath: string | undefined;
          if (clip.duration <= MAX_GIF_DURATION) {
            gifPath = clipPath;
          }

          // Update generated clip record
          if (generatedClipId) {
            await db.update(schema.digestGeneratedClips)
              .set({
                clipPath,
                gifPath: gifPath || null,
                status: 'completed',
                completedAt: new Date(),
              })
              .where(eq(schema.digestGeneratedClips.id, generatedClipId));
          }

          result.clips.push({
            id: generatedClipId!,
            clipPath,
            gifPath,
            duration: clip.duration,
          });

          console.log(`[ClipGen] Extracted clip ${i + 1}: ${clipPath} (${usedEncoder.video})`);
        } else {
          console.log(`[ClipGen] Processed segment ${i + 1} for sequence (${usedEncoder.video})`);
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        console.error(`[ClipGen] Failed to extract clip ${i + 1}:`, err);
        onProgress({
          stage: 'extracting',
          percent: 10 + Math.floor((completedCount / mergedClips.length) * 60),
          message: `Failed clip ${i + 1}: ${errorMsg.slice(-200)}`,
        });
        if (generatedClipId) {
          await db.update(schema.digestGeneratedClips)
            .set({
              status: 'failed',
              error: err instanceof Error ? err.message : String(err),
            })
            .where(eq(schema.digestGeneratedClips.id, generatedClipId));
        }
      } finally {
        if (assPath) {
          await cleanupASSFile(assPath);
        }
      }

      // Report progress (safe — Node.js is single-threaded between awaits)
      completedCount++;
      onProgress({
        stage: 'extracting',
        percent: 10 + Math.floor((completedCount / mergedClips.length) * 60),
        message: sequenceOnly
          ? `Processed ${completedCount}/${mergedClips.length} segments for sequence`
          : `Extracted ${completedCount}/${mergedClips.length} clips`,
      });
    });

    // Log any failed clips from the pool
    const failedCount = poolResults.filter(r => r.status === 'rejected').length;
    if (failedCount > 0) {
      console.warn(`[ClipGen] ${failedCount}/${mergedClips.length} clips failed during parallel extraction`);
    }

    // Auto-link ephemeral tags to formal taxonomy for all included segments
    // This populates digestClipTags table for tag inheritance during publishing
    try {
      const segmentIds = selectedClips.map(c => c.id);
      console.log(`[ClipGen] Auto-linking tags for ${segmentIds.length} segments...`);
      const linkResult = await autoLinkDigestSegmentTags(digestId, { segmentIds });
      console.log(`[ClipGen] Tag auto-linking complete: ${linkResult.totalLinked} linked, ${linkResult.totalSkipped} skipped`);
      if (linkResult.allUnmatched.length > 0) {
        console.log(`[ClipGen] Unmatched tags: ${linkResult.allUnmatched.slice(0, 10).join(', ')}${linkResult.allUnmatched.length > 10 ? '...' : ''}`);
      }
    } catch (tagLinkErr) {
      console.warn('[ClipGen] Tag auto-linking failed:', tagLinkErr);
      // Continue without tags - don't fail the whole operation
    }

    // Filter out null slots (failed clips) and preserve order for concatenation
    const validTsFiles = tsFiles.filter((f): f is string => f !== null);

    if (validTsFiles.length === 0 && mergedClips.length > 0) {
      onProgress({ stage: 'error', percent: 75, message: `All ${mergedClips.length} clip extractions failed - no compilation possible` });
    }

    // Create compilation if we have clips
    if (validTsFiles.length > 0) {
      onProgress({ stage: 'synthesizing', percent: 75, message: 'Creating compilation...' });

      // Add closing ad frame if provided
      let adFrameTsPath: string | null = null;
      let finalAdDuration = 0;

      if (closingAdImagePath && existsSync(closingAdImagePath)) {
        try {
          onProgress({ stage: 'synthesizing', percent: 78, message: 'Adding closing frame...' });

          // Get video resolution to match
          const resolution = await getVideoResolution(video.path);
          console.log(`[ClipGen] Creating ad frame video at ${resolution.width}x${resolution.height}`);

          // Clamp duration to 3-10 seconds
          finalAdDuration = Math.max(3, Math.min(10, closingAdDuration || 5));

          // Create ad frame video as TS
          adFrameTsPath = join(tempDir, 'ad_frame.ts');
          const adFrameMp4 = join(tempDir, 'ad_frame.mp4');

          await createAdFrameVideo(closingAdImagePath, finalAdDuration, adFrameMp4, resolution, encoder);

          // Convert to TS for concatenation
          await runFFmpeg([
            '-y',
            '-i', adFrameMp4,
            '-c', 'copy',
            '-f', 'mpegts',
            adFrameTsPath,
          ]);

          validTsFiles.push(adFrameTsPath);
          totalDuration += finalAdDuration;

          console.log(`[ClipGen] Added closing ad frame: ${finalAdDuration}s`);
        } catch (adErr) {
          console.error(`[ClipGen] Failed to create ad frame:`, adErr);
          // Continue without ad frame
          adFrameTsPath = null;
        }
      }

      const captionTag = burnCaptions ? ' [CC]' : '';
      const adTag = adFrameTsPath ? ' [AD]' : '';
      const compilationDuration = formatDuration(totalDuration);
      const nameLabel = name || 'Highlights';
      const timestamp = formatTimestamp();
      const compilationFilename = `${videoName} - ${nameLabel} [${timestamp}] [${compilationDuration}] [E]${captionTag}${adTag} [${orientation}].mp4`;
      // Compilation (longer video) goes directly to inbox root, not into the folder
      const compilationPath = join(INBOX_DIR, compilationFilename);

      try {
        await concatenateClips(validTsFiles, compilationPath, tempDir);

        // Aggregate tags from all constituent segments
        const aggregatedTags = [...new Set(selectedClips.flatMap(c => c.tags || []))];

        // Create compilation record with new fields
        const [compilation] = await db.insert(schema.digestCompilations).values({
          digestId,
          videoId: video.id,
          folderId: outputFolder?.id ?? null,
          filename: compilationFilename,
          name: name || null,
          path: compilationPath,
          durationSeconds: Math.round(totalDuration),
          orientation,
          status: 'completed',
          hasCaptions: burnCaptions ? 1 : 0,
          captionStyle: burnCaptions ? captionStyle : null,
          closingAdPath: adFrameTsPath ? closingAdImagePath : null,
          closingAdDuration: adFrameTsPath ? finalAdDuration : null,
          tags: aggregatedTags.length > 0 ? aggregatedTags : null,
          createdAt: new Date(),
          completedAt: new Date(),
        }).returning();

        result.compilation = {
          id: compilation.id,
          path: compilationPath,
          filename: compilationFilename,
          duration: totalDuration,
          hasCaptions: burnCaptions,
          hasClosingAd: !!adFrameTsPath,
        };

        console.log(`[ClipGen] Created compilation: ${compilationPath}`);
      } catch (err) {
        console.error(`[ClipGen] Failed to create compilation:`, err);

        await db.insert(schema.digestCompilations).values({
          digestId,
          videoId: video.id,
          folderId: outputFolder?.id ?? null,
          filename: compilationFilename,
          name: name || null,
          path: compilationPath,
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
          createdAt: new Date(),
        });
      }
    }

    // Update folder statistics (only if folder was created)
    if (outputFolder) {
      try {
        const folderSize = await calculateFolderSize(outputFolderPath);
        await db.update(schema.digestOutputFolders)
          .set({
            clipCount: result.clips.length,
            compilationCount: result.compilation ? 1 : 0,
            totalSize: folderSize,
          })
          .where(eq(schema.digestOutputFolders.id, outputFolder.id));
        console.log(`[ClipGen] Updated folder stats: ${result.clips.length} clips, ${result.compilation ? 1 : 0} compilation, ${folderSize} bytes`);
      } catch (statsErr) {
        console.warn(`[ClipGen] Failed to update folder stats:`, statsErr);
      }
    }

    onProgress({ stage: 'completed', percent: 100, message: 'Generation complete!' });

    return result;
  } finally {
    // Cleanup temp directory
    try {
      await rm(tempDir, { recursive: true, force: true });
    } catch {
      console.warn(`[ClipGen] Failed to cleanup temp dir: ${tempDir}`);
    }
  }
}

/**
 * Get generation status for a digest
 */
export async function getGenerationStatus(digestId: number): Promise<{
  hasSelectedClips: boolean;
  selectedClipCount: number;
  generatedClipCount: number;
  compilation?: {
    id: number;
    filename: string;
    path: string;
    status: string;
  };
}> {
  // Use videoSegments table (V2 pipeline) for selected clips count
  const selectedSegments = await db.query.videoSegments.findMany({
    where: eq(schema.videoSegments.digestId, digestId),
  });

  const generatedClips = await db.query.digestGeneratedClips.findMany({
    where: eq(schema.digestGeneratedClips.digestId, digestId),
  });

  const compilation = await db.query.digestCompilations.findFirst({
    where: eq(schema.digestCompilations.digestId, digestId),
  });

  return {
    hasSelectedClips: selectedSegments.length > 0,
    selectedClipCount: selectedSegments.length,
    generatedClipCount: generatedClips.filter(c => c.status === 'completed').length,
    compilation: compilation ? {
      id: compilation.id,
      filename: compilation.filename,
      path: compilation.path,
      status: compilation.status,
    } : undefined,
  };
}

/**
 * Extract clips only (no compilation)
 *
 * Creates a "Clips - ..." folder with individual clip files.
 * Does not create a compilation video.
 */
export interface ClipOnlyExtractionOptions {
  clipIds?: number[];  // Optional: specific clip IDs to extract
}

export interface ClipOnlyExtractionResult {
  folderPath: string;
  folderName: string;
  folderId: number;
  clips: Array<{
    id: number;
    clipPath: string;
    duration: number;
    clipType: string;
  }>;
}

/**
 * Generate folder name for clips-only extraction
 * Always includes the original input filename for traceability
 */
function generateClipsFolderName(
  video: { studio: string | null; performer: string | null; title: string | null; filename: string }
): string {
  const timestamp = formatTimestamp();
  const parts: string[] = ['Clips'];

  // Always include cleaned original filename
  const cleanName = basename(video.filename, '.mp4')
    .replace(/\s*\[.*?\]\s*/g, '')  // Remove bracketed metadata
    .trim();

  if (cleanName) {
    parts.push(cleanName);
  }

  parts.push(`[${timestamp}]`);

  return parts.join(' - ')
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, 200);
}

export async function extractClipsOnly(
  digestId: number,
  onProgress: ProgressCallback,
  options: ClipOnlyExtractionOptions = {}
): Promise<ClipOnlyExtractionResult> {
  const { clipIds } = options;

  // Get digest info
  const digest = await db.query.videoDigests.findFirst({
    where: eq(schema.videoDigests.id, digestId),
  });

  if (!digest) {
    throw new Error(`Digest ${digestId} not found`);
  }

  // Get video info
  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, digest.videoId),
  });

  if (!video) {
    throw new Error(`Video ${digest.videoId} not found`);
  }

  // Get selected segments from videoSegments table (V2 pipeline)
  // Uses includeInClips (for Clips panel) not isIncluded (for Abstract)
  let allSegments = await db.query.videoSegments.findMany({
    where: and(
      eq(schema.videoSegments.digestId, digestId),
      eq(schema.videoSegments.includeInClips, true)
    ),
    orderBy: (segments, { asc }) => [asc(segments.startTime)],
  });

  // Map to clip-compatible format
  let selectedClips = allSegments.map((seg) => ({
    id: seg.id,
    digestId: seg.digestId,
    videoId: seg.videoId,
    clipType: seg.segmentType,  // Map segmentType to clipType
    startTime: seg.startTime,
    endTime: seg.endTime,
    duration: seg.duration,
    position: seg.dominantPosition,  // Map dominantPosition to position
    includeInClips: seg.includeInClips ? 1 : 0,  // Convert boolean to integer
    isHook: seg.isHook ? 1 : 0,  // Convert boolean to integer
    interestScore: seg.interestScore,
    tags: seg.tags,
    reason: seg.positionChange || seg.transcriptSnippet,
    transcriptHint: seg.transcriptSnippet,
    sequenceOrder: seg.sequenceOrder ?? 0,
  }));

  // Filter by specific clipIds if provided
  if (clipIds && clipIds.length > 0) {
    selectedClips = selectedClips.filter(clip => clipIds.includes(clip.id));
  }

  if (selectedClips.length === 0) {
    throw new Error(`No included clips found for digest ${digestId}`);
  }

  // Merge contiguous clips (within 5 seconds, same position) to match UI display
  const mergedClips = mergeContiguousClips(selectedClips);
  const mergedCount = selectedClips.length - mergedClips.length;

  console.log(`[ClipGen] Starting clip-only extraction for digest ${digestId} with ${selectedClips.length} clips (${mergedClips.length} after merging${mergedCount > 0 ? `, ${mergedCount} merged` : ''})`);
  onProgress({ stage: 'extracting', percent: 5, message: `Found ${mergedClips.length} clips to extract${mergedCount > 0 ? ` (${selectedClips.length} merged into ${mergedClips.length})` : ''}` });

  // Detect encoder
  const encoder = await detectEncoder();
  console.log(`[ClipGen] Using encoder: ${encoder.video}`);

  // Create output folder - "Clips - ..." naming
  const orientation = video.orientation || 'H';
  const folderName = generateClipsFolderName(video);
  const outputFolderPath = join(INBOX_DIR, folderName);

  await mkdir(outputFolderPath, { recursive: true });
  console.log(`[ClipGen] Created output folder: ${outputFolderPath}`);

  // Create folder tracking record in database
  const [outputFolder] = await db.insert(schema.digestOutputFolders).values({
    digestId,
    videoId: video.id,
    folderPath: outputFolderPath,
    folderName,
    folderType: 'clips',
    createdAt: new Date(),
  }).returning();

  console.log(`[ClipGen] Created folder record: ${outputFolder.id}`);

  const result: ClipOnlyExtractionResult = {
    folderPath: outputFolderPath,
    folderName,
    folderId: outputFolder.id,
    clips: [],
  };

  // Shared NVENC failure flag — once NVENC fails, all subsequent clips use CPU
  let nvencFailed = false;
  const cpuEncoder = { video: 'libx265', videoOpts: ['-preset', 'medium', '-crf', '21', '-tag:v', 'hvc1'] };
  let completedCount = 0;

  console.log(`[ClipGen] Extracting clips with concurrency=${ENCODE_CONCURRENCY}, encoder=${encoder.video} (${encoder.video.includes('nvenc') ? 'GPU NVENC' : 'CPU'})`);

  // Extract each merged clip in parallel
  await processWithConcurrency(mergedClips, ENCODE_CONCURRENCY, async (clip, i) => {
    const clipNum = String(i + 1).padStart(2, '0');

    try {
      // Determine clip filename
      const durationStr = formatDuration(clip.duration);
      const clipTypeName = clip.clipType === 'action' && clip.position
        ? `action-${clip.position.replace(/\s+/g, '-')}`
        : clip.clipType;
      const mergedTag = clip.mergedCount > 1 ? ` [${clip.mergedCount}m]` : '';

      // Build performer prefix if available
      const performerPrefix = video.performer ? `${video.performer} - ` : '';

      // Build tags suffix (limit to 3 tags, exclude position since it's in clipTypeName)
      const displayTags = clip.tags
        .filter(t => t.toLowerCase() !== clip.position?.toLowerCase())
        .slice(0, 3);
      const tagsStr = displayTags.length > 0 ? ` (${displayTags.join(', ')})` : '';

      const clipFilename = `${clipNum} ${performerPrefix}${clipTypeName}${tagsStr} [${durationStr}] [E]${mergedTag} [${orientation}].mp4`;
      const clipPath = join(outputFolderPath, clipFilename);

      let usedEncoder = nvencFailed ? cpuEncoder : encoder;

      try {
        await extractClip(video.path, clip.startTime, clip.duration, clipPath, usedEncoder);
      } catch (nvencErr) {
        const errorMsg = nvencErr instanceof Error ? nvencErr.message : String(nvencErr);
        // If using NVENC and it fails for ANY reason, retry with CPU encoder
        if (usedEncoder.video.includes('nvenc')) {
          console.warn(`[ClipGen] NVENC failed for clip ${i + 1}, retrying with CPU encoder: ${errorMsg.slice(-200)}`);
          nvencFailed = true;
          usedEncoder = cpuEncoder;
          await extractClip(video.path, clip.startTime, clip.duration, clipPath, usedEncoder);
        } else {
          throw nvencErr;
        }
      }

      // Create digestGeneratedClips record for tag inheritance during publish
      const [generatedClip] = await db.insert(schema.digestGeneratedClips).values({
        selectedClipId: clip.id,
        digestId,
        folderId: outputFolder.id,
        clipPath,
        status: 'completed',
        createdAt: new Date(),
        completedAt: new Date(),
      }).returning();

      result.clips.push({
        id: clip.id,
        clipPath,
        duration: clip.duration,
        clipType: clip.clipType,
      });

      console.log(`[ClipGen] Extracted clip ${i + 1}: ${clipPath} (generatedClipId: ${generatedClip.id}, ${usedEncoder.video})`);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error(`[ClipGen] Failed to extract clip ${i + 1}:`, err);
      onProgress({
        stage: 'extracting',
        percent: 10 + Math.floor((completedCount / mergedClips.length) * 85),
        message: `Failed clip ${i + 1}: ${errorMsg.slice(-200)}`,
      });
      // Continue with other clips
    }

    completedCount++;
    onProgress({
      stage: 'extracting',
      percent: 10 + Math.floor((completedCount / mergedClips.length) * 85),
      message: `Extracted ${completedCount}/${mergedClips.length} clips`,
    });
  });

  // Update folder stats
  await db.update(schema.digestOutputFolders)
    .set({
      clipCount: result.clips.length,
    })
    .where(eq(schema.digestOutputFolders.id, outputFolder.id));

  onProgress({ stage: 'completed', percent: 100, message: `Extracted ${result.clips.length} clips` });

  return result;
}
