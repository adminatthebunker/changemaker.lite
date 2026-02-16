import { exec } from 'child_process';
import { promisify } from 'util';
import { mkdir, readdir, unlink, rm, copyFile, rename, writeFile, appendFile } from 'fs/promises';
import { join, basename } from 'path';
import { randomUUID } from 'crypto';
import { existsSync, createWriteStream } from 'fs';

const execAsync = promisify(exec);

const TEMP_DIR = process.env.DIGEST_TEMP_DIR || '/app/data/digest_temp';
const DATA_DIR = process.env.DATA_DIR || '/app/data';
const FRAMES_DIR = join(DATA_DIR, 'digest_frames');
const LOGS_DIR = join(DATA_DIR, 'digest_logs');

/**
 * Extract frames from a video at regular intervals
 */
export async function extractFrames(
  videoPath: string,
  intervalSeconds: number = 30
): Promise<{ framePaths: string[]; frameDir: string }> {
  const sessionId = randomUUID();
  const frameDir = join(TEMP_DIR, sessionId, 'frames');
  await mkdir(frameDir, { recursive: true });

  console.log(`[Digest] Extracting frames from ${videoPath} every ${intervalSeconds}s to ${frameDir}`);

  try {
    // Extract frames at interval using ffmpeg
    // -vf fps=1/interval extracts 1 frame every N seconds
    await execAsync(
      `ffmpeg -i "${videoPath}" -vf "fps=1/${intervalSeconds}" -q:v 2 "${frameDir}/frame_%04d.jpg"`,
      { timeout: 600000 } // 10 min timeout for long videos
    );

    // Get list of extracted frames
    const files = await readdir(frameDir);
    const framePaths = files
      .filter(f => f.endsWith('.jpg'))
      .sort()
      .map(f => join(frameDir, f));

    console.log(`[Digest] Extracted ${framePaths.length} frames`);
    return { framePaths, frameDir };
  } catch (err) {
    console.error('[Digest] Frame extraction failed:', err);
    throw new Error(`Frame extraction failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Extract audio from a video file as WAV (16kHz mono, optimal for Whisper)
 */
export async function extractAudio(videoPath: string): Promise<{ audioPath: string; audioDir: string }> {
  const sessionId = randomUUID();
  const audioDir = join(TEMP_DIR, sessionId);
  await mkdir(audioDir, { recursive: true });
  const audioPath = join(audioDir, 'audio.wav');

  console.log(`[Digest] Extracting audio from ${videoPath} to ${audioPath}`);

  try {
    // Extract audio as 16kHz mono WAV (optimal for Whisper)
    await execAsync(
      `ffmpeg -i "${videoPath}" -vn -acodec pcm_s16le -ar 16000 -ac 1 "${audioPath}"`,
      { timeout: 600000 } // 10 min timeout
    );

    console.log(`[Digest] Audio extracted successfully`);
    return { audioPath, audioDir };
  } catch (err) {
    console.error('[Digest] Audio extraction failed:', err);
    throw new Error(`Audio extraction failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Get video duration in seconds using ffprobe
 */
export async function getVideoDuration(videoPath: string): Promise<number> {
  try {
    const { stdout } = await execAsync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${videoPath}"`
    );
    return parseFloat(stdout.trim());
  } catch (err) {
    console.error('[Digest] Failed to get video duration:', err);
    throw new Error(`Failed to get video duration: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Clean up temporary files
 */
export async function cleanupTempFiles(paths: string[]): Promise<void> {
  for (const path of paths) {
    try {
      if (existsSync(path)) {
        await unlink(path);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Clean up a temporary directory and all its contents
 */
export async function cleanupTempDir(dirPath: string): Promise<void> {
  try {
    if (existsSync(dirPath)) {
      await rm(dirPath, { recursive: true, force: true });
      console.log(`[Digest] Cleaned up temp directory: ${dirPath}`);
    }
  } catch (err) {
    console.warn(`[Digest] Failed to clean up temp directory ${dirPath}:`, err);
  }
}

/**
 * Ensure the temp directory exists
 */
export async function ensureTempDir(): Promise<void> {
  if (!existsSync(TEMP_DIR)) {
    await mkdir(TEMP_DIR, { recursive: true });
    console.log(`[Digest] Created temp directory: ${TEMP_DIR}`);
  }
}

/**
 * Save frames to permanent storage for a digest
 */
export async function persistFrames(
  tempFrameDir: string,
  digestId: number
): Promise<{ framesPath: string; frameCount: number }> {
  const permanentDir = join(FRAMES_DIR, String(digestId));
  await mkdir(permanentDir, { recursive: true });

  const files = await readdir(tempFrameDir);
  const frameFiles = files.filter(f => f.endsWith('.jpg')).sort();

  for (const file of frameFiles) {
    const src = join(tempFrameDir, file);
    const dst = join(permanentDir, file);
    await copyFile(src, dst);
  }

  console.log(`[Digest] Persisted ${frameFiles.length} frames to ${permanentDir}`);
  return { framesPath: permanentDir, frameCount: frameFiles.length };
}

/**
 * Get the path to stored frames for a digest
 */
export function getFramesPath(digestId: number): string {
  return join(FRAMES_DIR, String(digestId));
}

/**
 * List frame files for a digest
 */
export async function listFrames(digestId: number): Promise<string[]> {
  const dir = getFramesPath(digestId);
  if (!existsSync(dir)) {
    return [];
  }
  const files = await readdir(dir);
  return files.filter(f => f.endsWith('.jpg')).sort();
}

/**
 * Initialize log file for a digest
 */
export async function initLogFile(digestId: number): Promise<string> {
  await mkdir(LOGS_DIR, { recursive: true });
  const logPath = join(LOGS_DIR, `digest_${digestId}.log`);
  const timestamp = new Date().toISOString();
  await writeFile(logPath, `=== Digest ${digestId} started at ${timestamp} ===\n`);
  return logPath;
}

/**
 * Append to digest log file
 */
export async function appendToLog(digestId: number, message: string): Promise<void> {
  const logPath = join(LOGS_DIR, `digest_${digestId}.log`);
  const timestamp = new Date().toISOString();
  await appendFile(logPath, `[${timestamp}] ${message}\n`);
}

/**
 * Get log file path for a digest
 */
export function getLogPath(digestId: number): string {
  return join(LOGS_DIR, `digest_${digestId}.log`);
}
