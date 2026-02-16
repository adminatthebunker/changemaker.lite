/**
 * Scene Extractor Service
 *
 * Extracts all detected scenes from a video as individual clips.
 * Each scene is a segment between two scene cuts.
 */

import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { spawn } from 'child_process';
import { mkdir, writeFile } from 'fs/promises';
import { join, basename } from 'path';
import type { ProgressCallback } from './digest/types.js';
import { deriveTagsFromTimeline } from './clipTagMapper.js';
import { processWithConcurrency } from './concurrencyPool.js';

// Output directories
const INBOX_DIR = process.env.INBOX_PATH || '/media/inbox';
const ENCODE_CONCURRENCY = Math.max(1, parseInt(process.env.FFMPEG_ENCODE_CONCURRENCY || '1', 10));

export interface SceneExtractionOptions {
  sceneIds?: number[];  // Optional: specific scene indices to extract (1-based)
}

export interface SceneExtractionResult {
  folderPath: string;
  folderName: string;
  folderId: number;
  scenes: Array<{
    sceneNumber: number;
    outputPath: string;
    duration: number;
    startTime: number;
    endTime: number;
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
    console.log(`[SceneExtract] ffmpeg ${args.join(' ')}`);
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
 * Extract a single scene from source video
 */
async function extractScene(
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
 * Generate a descriptive folder name for scene output
 * Always includes the original input filename for traceability
 */
function generateScenesFolderName(
  video: { studio: string | null; performer: string | null; title: string | null; filename: string }
): string {
  const timestamp = formatTimestamp();
  const parts: string[] = ['Scenes'];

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

/**
 * Main scene extraction pipeline
 */
export async function extractScenes(
  digestId: number,
  onProgress: ProgressCallback,
  options: SceneExtractionOptions = {}
): Promise<SceneExtractionResult> {
  const { sceneIds } = options;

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

  // Get scene cuts
  const sceneCuts = await db.query.videoSceneCuts.findFirst({
    where: eq(schema.videoSceneCuts.videoId, digest.videoId),
  });

  if (!sceneCuts || !sceneCuts.cuts || sceneCuts.cuts.length < 2) {
    throw new Error(`No scene detection data available for video ${digest.videoId}`);
  }

  const cuts = sceneCuts.cuts;

  // Build scenes from cuts
  const allScenes: Array<{ sceneNumber: number; startTime: number; endTime: number; duration: number }> = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const startTime = cuts[i];
    const endTime = cuts[i + 1];
    const duration = endTime - startTime;

    // Skip very short scenes (less than 1 second)
    if (duration < 1) continue;

    allScenes.push({
      sceneNumber: i + 1,
      startTime,
      endTime,
      duration,
    });
  }

  // Filter by specific sceneIds if provided
  let scenesToExtract = allScenes;
  if (sceneIds && sceneIds.length > 0) {
    scenesToExtract = allScenes.filter(s => sceneIds.includes(s.sceneNumber));
  }

  if (scenesToExtract.length === 0) {
    throw new Error(`No scenes to extract for digest ${digestId}`);
  }

  console.log(`[SceneExtract] Starting extraction for digest ${digestId} with ${scenesToExtract.length} scenes`);
  onProgress({ stage: 'extracting', percent: 5, message: `Found ${scenesToExtract.length} scenes to extract` });

  // Detect encoder
  const encoder = await detectEncoder();
  console.log(`[SceneExtract] Using encoder: ${encoder.video}`);

  // Create output folder
  const orientation = video.orientation || 'H';
  const folderName = generateScenesFolderName(video);
  const outputFolderPath = join(INBOX_DIR, folderName);

  await mkdir(outputFolderPath, { recursive: true });
  console.log(`[SceneExtract] Created output folder: ${outputFolderPath}`);

  // Create folder tracking record in database
  const [outputFolder] = await db.insert(schema.digestOutputFolders).values({
    digestId,
    videoId: video.id,
    folderPath: outputFolderPath,
    folderName,
    folderType: 'scenes',
    createdAt: new Date(),
  }).returning();

  console.log(`[SceneExtract] Created folder record: ${outputFolder.id}`);

  const result: SceneExtractionResult = {
    folderPath: outputFolderPath,
    folderName,
    folderId: outputFolder.id,
    scenes: [],
  };

  // Shared NVENC failure flag — once NVENC fails, all subsequent scenes use CPU
  let nvencFailed = false;
  const cpuEncoder = { video: 'libx265', videoOpts: ['-preset', 'medium', '-crf', '21', '-tag:v', 'hvc1'] };
  let completedCount = 0;

  console.log(`[SceneExtract] Extracting scenes with concurrency=${ENCODE_CONCURRENCY}, encoder=${encoder.video} (${encoder.video.includes('nvenc') ? 'GPU NVENC' : 'CPU'})`);

  // Extract each scene in parallel
  await processWithConcurrency(scenesToExtract, ENCODE_CONCURRENCY, async (scene, i) => {
    const sceneNum = String(scene.sceneNumber).padStart(2, '0');

    try {
      // Determine scene filename
      const durationStr = formatDuration(scene.duration);

      // Build name prefix from studio, performer, and title
      const nameParts: string[] = [];
      if (video.studio) nameParts.push(video.studio);
      if (video.performer) nameParts.push(video.performer);
      if (video.title) nameParts.push(video.title);
      const namePrefix = nameParts.length > 0 ? `${nameParts.join(' - ')} - ` : '';

      const sceneFilename = `${namePrefix}${sceneNum} scene [${durationStr}] [E] [${orientation}].mp4`;
      const scenePath = join(outputFolderPath, sceneFilename);

      let usedEncoder = nvencFailed ? cpuEncoder : encoder;

      try {
        await extractScene(video.path, scene.startTime, scene.duration, scenePath, usedEncoder);
      } catch (nvencErr) {
        const errorMsg = nvencErr instanceof Error ? nvencErr.message : String(nvencErr);
        // If using NVENC and it fails for ANY reason, retry with CPU encoder
        if (usedEncoder.video.includes('nvenc')) {
          console.warn(`[SceneExtract] NVENC failed for scene ${scene.sceneNumber}, retrying with CPU encoder: ${errorMsg.slice(-200)}`);
          nvencFailed = true;
          usedEncoder = cpuEncoder;
          await extractScene(video.path, scene.startTime, scene.duration, scenePath, usedEncoder);
        } else {
          throw nvencErr;
        }
      }

      result.scenes.push({
        sceneNumber: scene.sceneNumber,
        outputPath: scenePath,
        duration: scene.duration,
        startTime: scene.startTime,
        endTime: scene.endTime,
      });

      // Derive tags from tag timeline for this scene's time range
      try {
        const { tags, dominantPosition } = await deriveTagsFromTimeline(
          digestId,
          video.id,
          scene.startTime,
          scene.endTime
        );

        // Store scene record for tag inheritance during publishing
        await db.insert(schema.digestGeneratedScenes).values({
          digestId,
          videoId: video.id,
          folderId: outputFolder.id,
          sceneNumber: scene.sceneNumber,
          scenePath,
          startTime: scene.startTime,
          endTime: scene.endTime,
          duration: scene.duration,
          tags: tags.length > 0 ? tags : null,
          dominantPosition,
        });

        if (tags.length > 0) {
          console.log(`[SceneExtract] Scene ${scene.sceneNumber} tags: ${tags.slice(0, 5).join(', ')}${tags.length > 5 ? '...' : ''}`);
        }
      } catch (tagErr) {
        console.warn(`[SceneExtract] Failed to derive tags for scene ${scene.sceneNumber}:`, tagErr);
        // Continue without tags - don't fail the whole operation
      }

      console.log(`[SceneExtract] Extracted scene ${scene.sceneNumber}: ${scenePath} (${usedEncoder.video})`);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error(`[SceneExtract] Failed to extract scene ${scene.sceneNumber}:`, err);
      onProgress({
        stage: 'extracting',
        percent: 10 + Math.floor((completedCount / scenesToExtract.length) * 85),
        message: `Failed scene ${scene.sceneNumber}: ${errorMsg.slice(-200)}`,
      });
      // Continue with other scenes
    }

    completedCount++;
    onProgress({
      stage: 'extracting',
      percent: 10 + Math.floor((completedCount / scenesToExtract.length) * 85),
      message: `Extracted ${completedCount}/${scenesToExtract.length} scenes`,
    });
  });

  // Update folder stats
  await db.update(schema.digestOutputFolders)
    .set({
      clipCount: result.scenes.length,
    })
    .where(eq(schema.digestOutputFolders.id, outputFolder.id));

  onProgress({ stage: 'completed', percent: 100, message: `Extracted ${result.scenes.length} scenes` });

  return result;
}
