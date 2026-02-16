import { spawn } from 'child_process';
import { stat } from 'fs/promises';
import { createHash } from 'crypto';
import { createReadStream } from 'fs';

export interface VideoMetadata {
  duration: number;          // seconds
  width: number;
  height: number;
  orientation: 'H' | 'V';
  quality: string;
  hasAudio: boolean;
  fileSize: number;
}

/**
 * Run a command with spawn (no shell interpretation, safe for special characters in filenames)
 */
function runCommand(cmd: string, args: string[], timeout = 30000): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Command timed out after ${timeout}ms`));
    }, timeout);

    proc.stdout?.on('data', (data) => { stdout += data.toString(); });
    proc.stderr?.on('data', (data) => { stderr += data.toString(); });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(new Error(`Command failed with code ${code}: ${stderr}`));
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export async function getVideoMetadata(filePath: string): Promise<VideoMetadata> {
  // Single ffprobe call to get all stream info + format duration
  const probeInfo = await runCommand('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=width,height,duration,codec_type',
    '-show_entries', 'format=duration',
    '-of', 'json',
    filePath
  ], 30000);

  const probeData = JSON.parse(probeInfo);
  const streams = probeData.streams || [];
  const videoStream = streams.find((s: any) => s.codec_type === 'video');
  const hasAudio = streams.some((s: any) => s.codec_type === 'audio');

  if (!videoStream) {
    throw new Error(`No video stream found in ${filePath}`);
  }

  // Prefer format duration (more reliable), fall back to stream duration
  const formatDuration = probeData.format?.duration;
  const duration = Math.floor(parseFloat(formatDuration) || parseFloat(videoStream.duration) || 0);
  const width = videoStream.width;
  const height = videoStream.height;

  // Determine orientation
  const orientation: 'H' | 'V' = width >= height ? 'H' : 'V';

  // Map height to quality
  const quality = mapQuality(height);

  // Get file size
  const stats = await stat(filePath);

  return {
    duration,
    width,
    height,
    orientation,
    quality,
    hasAudio,
    fileSize: stats.size,
  };
}

function mapQuality(height: number): string {
  if (height >= 2160) return '4K';
  if (height >= 1440) return '1440p';
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  if (height >= 480) return '480p';
  return 'SD';
}

/**
 * Lightweight function to get only the duration - uses single ffprobe call
 * Faster than getVideoMetadata() which makes 3 ffprobe calls
 */
export async function getVideoDurationOnly(filePath: string): Promise<number> {
  const output = await runCommand('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath
  ], 10000);  // 10s timeout
  return Math.floor(parseFloat(output.trim()) || 0);
}

export async function generateThumbnail(
  videoPath: string,
  outputPath: string,
  durationSeconds?: number
): Promise<void> {
  // Seek to 30 seconds or 10% into video (whichever is less)
  const seekTime = durationSeconds
    ? Math.min(30, Math.floor(durationSeconds * 0.1))
    : 30;

  await runCommand('ffmpeg', [
    '-y',
    '-ss', seekTime.toString(),
    '-i', videoPath,
    '-vframes', '1',
    '-vf', 'scale=320:-1',
    outputPath
  ], 30000);
}

export async function validateVideo(filePath: string): Promise<boolean> {
  try {
    // Try to decode first few frames
    await runCommand('ffmpeg', [
      '-nostdin',
      '-v', 'error',
      '-i', filePath,
      '-vframes', '5',
      '-f', 'null',
      '-'
    ], 15000);
    return true;
  } catch {
    return false;
  }
}

/**
 * Calculate SHA-256 hash of a file
 * Used for disambiguation when multiple videos have the same fingerprint
 */
export async function calculateFileHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}
