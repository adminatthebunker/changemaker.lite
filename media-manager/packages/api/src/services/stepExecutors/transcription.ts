/**
 * Transcription Step Executor
 *
 * Extracts and transcribes audio from a video using Whisper.
 */

import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import type { StepExecutor } from '../pipelineManager.js';
import type { PipelineStep } from '../../db/schema.js';
import type { StepCallbacks } from '../progressInterface.js';
import type { TranscriptSegment } from '../digest/types.js';
import { transcribeAudioSafe, checkWhisperHealth } from '../digest/transcriber.js';
import { ensureContainerRunning } from '../containerManager.js';

interface TranscriptionConfig {
  videoPath?: string;
  audioPath?: string; // Optional: use pre-extracted audio
  skipHealthCheck?: boolean;
}

interface TranscriptionResult {
  transcript: TranscriptSegment[];
  segmentCount: number;
  audioPath: string;
  durationMs: number;
}

export const transcriptionExecutor: StepExecutor = {
  async execute(
    step: PipelineStep,
    context: Record<string, unknown>,
    callbacks: StepCallbacks
  ): Promise<TranscriptionResult> {
    const config = (step.config || {}) as TranscriptionConfig;

    const videoPath = config.videoPath || context.videoPath as string;
    let audioPath = config.audioPath || context.audioPath as string | undefined;

    if (!videoPath && !audioPath) {
      throw new Error('videoPath or audioPath is required');
    }

    callbacks.onStageStart('transcribing', { videoPath, audioPath });
    callbacks.onProgress(5, 'Checking Whisper service...');

    // Ensure Whisper container is running
    const containerResult = await ensureContainerRunning('whisper');
    if (!containerResult.success) {
      throw new Error(`Whisper container not available: ${containerResult.error}`);
    }

    if (containerResult.wasStarted) {
      callbacks.onLog(`Whisper container started (${containerResult.timeToHealthyMs}ms to healthy)`);
    } else {
      callbacks.onLog('Whisper container already running');
    }

    // Health check
    if (!config.skipHealthCheck) {
      const isHealthy = await checkWhisperHealth();
      if (!isHealthy) {
        throw new Error('Whisper service health check failed');
      }
      callbacks.onLog('Whisper service health check passed');
    }

    callbacks.onProgress(10, 'Preparing audio...');

    // Extract audio if not provided
    const needsExtraction = !audioPath;
    if (needsExtraction) {
      callbacks.onLog('Extracting audio from video...');
      audioPath = await extractAudio(videoPath!, step.id, callbacks);
      callbacks.onProgress(30, 'Audio extracted');
    }

    callbacks.onProgress(40, 'Transcribing audio...');

    callbacks.onPromptCall({
      id: 'whisper_transcribe',
      name: 'Whisper Transcription',
      type: 'text',
      model: process.env.WHISPER_MODEL || 'base',
      status: 'running',
    });

    const transcribeStartTime = Date.now();

    try {
      const transcript = await transcribeAudioSafe(audioPath!);
      const transcribeDuration = Date.now() - transcribeStartTime;

      callbacks.onPromptCall({
        id: 'whisper_transcribe',
        name: 'Whisper Transcription',
        type: 'text',
        model: process.env.WHISPER_MODEL || 'base',
        status: 'complete',
        durationMs: transcribeDuration,
        parsedResult: { segmentCount: transcript.length },
      });

      callbacks.onProgress(90, `Transcribed ${transcript.length} segments`);

      // Clean up extracted audio if we created it
      if (needsExtraction && audioPath) {
        try {
          const audioDir = path.dirname(audioPath);
          fs.rmSync(audioDir, { recursive: true, force: true });
          callbacks.onLog('Cleaned up temporary audio file');
        } catch {
          callbacks.onWarning('Failed to clean up temporary audio file');
        }
      }

      const result: TranscriptionResult = {
        transcript,
        segmentCount: transcript.length,
        audioPath: audioPath!,
        durationMs: transcribeDuration,
      };

      callbacks.onStageComplete('transcribing', {
        stage: 'transcribing',
        durationMs: transcribeDuration,
        parsedResult: { segmentCount: transcript.length },
      });

      callbacks.onProgress(100, 'Transcription complete');

      return result;
    } catch (err) {
      callbacks.onPromptCall({
        id: 'whisper_transcribe',
        name: 'Whisper Transcription',
        type: 'text',
        model: process.env.WHISPER_MODEL || 'base',
        status: 'failed',
        durationMs: Date.now() - transcribeStartTime,
        error: err instanceof Error ? err.message : String(err),
      });

      throw err;
    }
  },

  estimateDuration(config: Record<string, unknown>): number {
    // Estimate based on video duration if available
    // Otherwise assume ~2 minutes for extraction + transcription
    return 120000;
  },

  validate(config: Record<string, unknown>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    // videoPath or audioPath required but can come from context
    return { valid: errors.length === 0, errors };
  },
};

/**
 * Extract audio from video using ffmpeg
 */
async function extractAudio(
  videoPath: string,
  stepId: number,
  callbacks: StepCallbacks
): Promise<string> {
  const dataDir = process.env.DATA_DIR || '/app/data';
  const outputDir = path.join(dataDir, 'pipeline_audio', `step_${stepId}`);
  fs.mkdirSync(outputDir, { recursive: true });

  const outputPath = path.join(outputDir, 'audio.wav');

  return new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-y',
      '-i', videoPath,
      '-vn', // No video
      '-acodec', 'pcm_s16le',
      '-ar', '16000', // 16kHz sample rate for Whisper
      '-ac', '1', // Mono
      outputPath,
    ]);

    let stderr = '';
    ffmpeg.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    ffmpeg.on('close', (code) => {
      if (code === 0) {
        resolve(outputPath);
      } else {
        reject(new Error(`ffmpeg audio extraction failed with code ${code}: ${stderr.slice(-500)}`));
      }
    });

    ffmpeg.on('error', reject);
  });
}
