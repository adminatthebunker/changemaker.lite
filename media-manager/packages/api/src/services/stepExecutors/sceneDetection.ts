/**
 * Scene Detection Step Executor
 *
 * Wraps the existing sceneDetection service with standard progress reporting.
 * Detects hard cuts in videos for clean clip boundaries.
 */

import type { StepExecutor } from '../pipelineManager.js';
import type { PipelineStep } from '../../db/schema.js';
import type { StepCallbacks } from '../progressInterface.js';
import { ensureContainerRunning } from '../containerManager.js';

interface SceneDetectionConfig {
  videoPath?: string;
  threshold?: number;
  minSceneLength?: number;
}

interface SceneDetectionResult {
  scenes: Array<{
    start: number;
    end: number;
    duration: number;
  }>;
  cuts: number[];
  totalScenes: number;
}

export const sceneDetectionExecutor: StepExecutor = {
  async execute(
    step: PipelineStep,
    context: Record<string, unknown>,
    callbacks: StepCallbacks
  ): Promise<SceneDetectionResult> {
    const config = (step.config || {}) as SceneDetectionConfig;
    const videoPath = config.videoPath || context.videoPath as string;

    if (!videoPath) {
      throw new Error('videoPath is required in config or context');
    }

    callbacks.onStageStart('detecting', { videoPath });
    callbacks.onProgress(10, 'Checking scene detection service...');

    // Ensure container is running
    const containerResult = await ensureContainerRunning('scene-detection');
    if (!containerResult.success) {
      throw new Error(`Scene detection container not available: ${containerResult.error}`);
    }

    callbacks.onProgress(20, 'Container ready, detecting scenes...');

    // Call scene detection API
    callbacks.onPromptCall({
      id: 'scene_detect',
      name: 'PySceneDetect',
      type: 'api',
      status: 'running',
    });

    const startTime = Date.now();

    try {
      const sceneDetectionUrl = process.env.SCENE_DETECTION_URL || 'http://scene-detection:5004';
      const threshold = config.threshold || parseFloat(process.env.SCENE_CONTENT_THRESHOLD || '27.0');
      const minLength = config.minSceneLength || parseInt(process.env.SCENE_MIN_LENGTH || '15');

      const response = await fetch(`${sceneDetectionUrl}/detect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          video_path: videoPath,
          threshold,
          min_scene_len: minLength,
        }),
        signal: AbortSignal.timeout(300000), // 5 minute timeout
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Scene detection failed: ${response.status} - ${errorText}`);
      }

      const data = await response.json() as {
        scenes: Array<{ start_time: number; end_time: number }>;
        scene_count: number;
      };

      const durationMs = Date.now() - startTime;

      callbacks.onPromptCall({
        id: 'scene_detect',
        name: 'PySceneDetect',
        type: 'api',
        status: 'complete',
        parsedResult: { sceneCount: data.scene_count },
        durationMs,
      });

      // Transform response
      const scenes = data.scenes.map(s => ({
        start: s.start_time,
        end: s.end_time,
        duration: s.end_time - s.start_time,
      }));

      const cuts = scenes.slice(1).map(s => s.start);

      const result: SceneDetectionResult = {
        scenes,
        cuts,
        totalScenes: data.scene_count,
      };

      callbacks.onProgress(100, `Detected ${result.totalScenes} scenes`);
      callbacks.onStageComplete('detecting', {
        stage: 'detecting',
        durationMs,
        parsedResult: result,
      });

      return result;

    } catch (err) {
      callbacks.onPromptCall({
        id: 'scene_detect',
        name: 'PySceneDetect',
        type: 'api',
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - startTime,
      });
      throw err;
    }
  },

  estimateDuration(config: Record<string, unknown>): number {
    // Rough estimate: 1 second per minute of video
    const videoDuration = (config.videoDuration as number) || 300;
    return videoDuration * 1000;
  },

  validate(config: Record<string, unknown>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (config.threshold !== undefined) {
      const threshold = config.threshold as number;
      if (typeof threshold !== 'number' || threshold < 0 || threshold > 100) {
        errors.push('threshold must be between 0 and 100');
      }
    }

    if (config.minSceneLength !== undefined) {
      const minLength = config.minSceneLength as number;
      if (typeof minLength !== 'number' || minLength < 1) {
        errors.push('minSceneLength must be a positive number');
      }
    }

    return { valid: errors.length === 0, errors };
  },
};
