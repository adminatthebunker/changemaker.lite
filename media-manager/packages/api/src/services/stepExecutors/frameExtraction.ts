/**
 * Frame Extraction Step Executor
 *
 * Extracts frames from a video at regular intervals.
 * Used as the first step in digest and tag generation pipelines.
 */

import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import type { StepExecutor } from '../pipelineManager.js';
import type { PipelineStep } from '../../db/schema.js';
import type { StepCallbacks } from '../progressInterface.js';

interface FrameExtractionConfig {
  videoPath?: string;
  outputDir?: string;
  frameInterval?: number; // seconds between frames
  frameCount?: number; // max number of frames to extract
  format?: 'jpg' | 'png';
  quality?: number; // 1-31 for jpg, lower is better
}

interface FrameExtractionResult {
  frames: string[];
  outputDir: string;
  totalFrames: number;
  videoDuration: number;
}

export const frameExtractionExecutor: StepExecutor = {
  async execute(
    step: PipelineStep,
    context: Record<string, unknown>,
    callbacks: StepCallbacks
  ): Promise<FrameExtractionResult> {
    const config = (step.config || {}) as FrameExtractionConfig;
    const videoPath = config.videoPath || context.videoPath as string;
    const frameInterval = config.frameInterval || 30;
    const maxFrames = config.frameCount || 20;
    const format = config.format || 'jpg';
    const quality = config.quality || 2;

    if (!videoPath) {
      throw new Error('videoPath is required in config or context');
    }

    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file not found: ${videoPath}`);
    }

    // Create output directory
    const dataDir = process.env.DATA_DIR || '/app/data';
    const outputDir = config.outputDir || path.join(dataDir, 'pipeline_frames', `step_${step.id}`);
    fs.mkdirSync(outputDir, { recursive: true });

    callbacks.onStageStart('extracting', { videoPath, frameInterval, maxFrames });
    callbacks.onProgress(5, 'Getting video duration...');

    // Get video duration using ffprobe
    const duration = await getVideoDuration(videoPath);
    callbacks.onLog(`Video duration: ${duration}s`);

    // Calculate frame timestamps
    const frameTimestamps: number[] = [];
    for (let t = 0; t < duration && frameTimestamps.length < maxFrames; t += frameInterval) {
      frameTimestamps.push(t);
    }

    callbacks.onProgress(10, `Extracting ${frameTimestamps.length} frames...`);

    const frames: string[] = [];

    // Extract frames
    for (let i = 0; i < frameTimestamps.length; i++) {
      const timestamp = frameTimestamps[i];
      const outputFile = path.join(outputDir, `frame_${String(i).padStart(4, '0')}.${format}`);

      try {
        await extractFrame(videoPath, timestamp, outputFile, quality);
        frames.push(outputFile);

        const progress = 10 + Math.round((i + 1) / frameTimestamps.length * 85);
        callbacks.onProgress(progress, `Extracted frame ${i + 1}/${frameTimestamps.length}`);
      } catch (err) {
        callbacks.onWarning(`Failed to extract frame at ${timestamp}s: ${err}`);
      }
    }

    callbacks.onProgress(100, `Extracted ${frames.length} frames`);
    callbacks.onStageComplete('extracting', {
      stage: 'extracting',
      durationMs: 0, // Will be filled by timed wrapper
      parsedResult: { frameCount: frames.length },
    });

    return {
      frames,
      outputDir,
      totalFrames: frames.length,
      videoDuration: duration,
    };
  },

  estimateDuration(config: Record<string, unknown>): number {
    const frameCount = (config.frameCount as number) || 20;
    // Rough estimate: 500ms per frame
    return frameCount * 500;
  },

  validate(config: Record<string, unknown>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (config.frameInterval !== undefined) {
      const interval = config.frameInterval as number;
      if (typeof interval !== 'number' || interval < 1) {
        errors.push('frameInterval must be a positive number');
      }
    }

    if (config.frameCount !== undefined) {
      const count = config.frameCount as number;
      if (typeof count !== 'number' || count < 1 || count > 1000) {
        errors.push('frameCount must be between 1 and 1000');
      }
    }

    return { valid: errors.length === 0, errors };
  },
};

/**
 * Get video duration using ffprobe
 */
async function getVideoDuration(videoPath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const ffprobe = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      videoPath,
    ]);

    let output = '';
    ffprobe.stdout.on('data', (data) => {
      output += data.toString();
    });

    ffprobe.on('close', (code) => {
      if (code === 0) {
        const duration = parseFloat(output.trim());
        if (!isNaN(duration)) {
          resolve(duration);
        } else {
          reject(new Error('Failed to parse video duration'));
        }
      } else {
        reject(new Error(`ffprobe exited with code ${code}`));
      }
    });

    ffprobe.on('error', reject);
  });
}

/**
 * Extract a single frame at the given timestamp
 */
async function extractFrame(
  videoPath: string,
  timestamp: number,
  outputPath: string,
  quality: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-y',
      '-ss', String(timestamp),
      '-i', videoPath,
      '-vframes', '1',
      '-q:v', String(quality),
      outputPath,
    ]);

    ffmpeg.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}`));
      }
    });

    ffmpeg.on('error', reject);
  });
}
