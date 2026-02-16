/**
 * Tag Generation Step Executor
 *
 * Generates tags for video frames using JoyTag.
 * Wraps the tag generation with standard progress reporting.
 */

import * as fs from 'fs';
import type { StepExecutor } from '../pipelineManager.js';
import type { PipelineStep } from '../../db/schema.js';
import type { StepCallbacks } from '../progressInterface.js';
import { ensureContainerRunning } from '../containerManager.js';

interface TagGenerationConfig {
  frames?: string[];
  threshold?: number;
  topK?: number;
  batchSize?: number;
}

interface TagResult {
  tag: string;
  confidence: number;
}

interface FrameTagResult {
  framePath: string;
  tags: TagResult[];
}

interface TagGenerationResult {
  frameTags: FrameTagResult[];
  aggregatedTags: TagResult[];
  totalFrames: number;
}

export const tagGenerationExecutor: StepExecutor = {
  async execute(
    step: PipelineStep,
    context: Record<string, unknown>,
    callbacks: StepCallbacks
  ): Promise<TagGenerationResult> {
    const config = (step.config || {}) as TagGenerationConfig;

    // Get frames from config or from previous step result
    let frames = config.frames || [];
    if (frames.length === 0 && context.frames) {
      frames = context.frames as string[];
    }

    if (frames.length === 0) {
      throw new Error('No frames provided for tag generation');
    }

    const threshold = config.threshold || parseFloat(process.env.JOYTAG_THRESHOLD || '0.35');
    const topK = config.topK || parseInt(process.env.JOYTAG_TOP_K || '50');
    const batchSize = config.batchSize || 5;

    callbacks.onStageStart('analyzing', { frameCount: frames.length, threshold, topK });
    callbacks.onProgress(5, 'Checking JoyTag service...');

    // Ensure container is running
    const containerResult = await ensureContainerRunning('joytag');
    if (!containerResult.success) {
      throw new Error(`JoyTag container not available: ${containerResult.error}`);
    }

    callbacks.onProgress(10, `Analyzing ${frames.length} frames...`);

    const joytagUrl = process.env.JOYTAG_URL || 'http://joytag:5003';
    const frameTags: FrameTagResult[] = [];
    const tagCounts = new Map<string, { count: number; totalConfidence: number }>();

    // Process frames in batches
    for (let i = 0; i < frames.length; i += batchSize) {
      const batch = frames.slice(i, i + batchSize);
      const batchNum = Math.floor(i / batchSize) + 1;
      const totalBatches = Math.ceil(frames.length / batchSize);

      callbacks.onLog(`Processing batch ${batchNum}/${totalBatches}`);

      callbacks.onPromptCall({
        id: `joytag_batch_${batchNum}`,
        name: 'JoyTag',
        type: 'vision',
        model: 'joytag-vit',
        status: 'running',
      });

      const batchStartTime = Date.now();

      try {
        // Read images and convert to base64
        const images = batch.map(framePath => {
          if (!fs.existsSync(framePath)) {
            throw new Error(`Frame not found: ${framePath}`);
          }
          const imageData = fs.readFileSync(framePath);
          return imageData.toString('base64');
        });

        const response = await fetch(`${joytagUrl}/analyze_batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images,
            threshold,
            top_k: topK,
          }),
          signal: AbortSignal.timeout(60000), // 1 minute timeout per batch
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`JoyTag failed: ${response.status} - ${errorText}`);
        }

        const results = await response.json() as Array<{
          tags: Array<{ tag: string; confidence: number }>;
        }>;

        const batchDuration = Date.now() - batchStartTime;

        callbacks.onPromptCall({
          id: `joytag_batch_${batchNum}`,
          name: 'JoyTag',
          type: 'vision',
          model: 'joytag-vit',
          status: 'complete',
          durationMs: batchDuration,
          parsedResult: { processedFrames: batch.length },
        });

        // Process results
        for (let j = 0; j < results.length; j++) {
          const framePath = batch[j];
          const tags = results[j].tags.map(t => ({
            tag: t.tag,
            confidence: t.confidence,
          }));

          frameTags.push({ framePath, tags });

          // Aggregate tag counts
          for (const tag of tags) {
            const existing = tagCounts.get(tag.tag);
            if (existing) {
              existing.count++;
              existing.totalConfidence += tag.confidence;
            } else {
              tagCounts.set(tag.tag, { count: 1, totalConfidence: tag.confidence });
            }
          }
        }

      } catch (err) {
        callbacks.onPromptCall({
          id: `joytag_batch_${batchNum}`,
          name: 'JoyTag',
          type: 'vision',
          model: 'joytag-vit',
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
          durationMs: Date.now() - batchStartTime,
        });

        callbacks.onWarning(`Batch ${batchNum} failed: ${err}`);
        // Continue with other batches
      }

      const progress = 10 + Math.round((i + batch.length) / frames.length * 80);
      callbacks.onProgress(progress, `Analyzed ${Math.min(i + batch.length, frames.length)}/${frames.length} frames`);
    }

    callbacks.onStageStart('matching', { uniqueTags: tagCounts.size });
    callbacks.onProgress(92, 'Aggregating tags...');

    // Calculate aggregated tags (sorted by frequency * avg confidence)
    const aggregatedTags: TagResult[] = Array.from(tagCounts.entries())
      .map(([tag, data]) => ({
        tag,
        confidence: data.totalConfidence / data.count,
        frequency: data.count / frames.length,
      }))
      .sort((a, b) => (b.frequency * b.confidence) - (a.frequency * a.confidence))
      .slice(0, 100) // Top 100 tags
      .map(t => ({ tag: t.tag, confidence: t.confidence }));

    callbacks.onProgress(100, `Generated ${aggregatedTags.length} tags from ${frames.length} frames`);

    const result: TagGenerationResult = {
      frameTags,
      aggregatedTags,
      totalFrames: frames.length,
    };

    callbacks.onStageComplete('matching', {
      stage: 'matching',
      durationMs: 0,
      parsedResult: { tagCount: aggregatedTags.length },
    });

    return result;
  },

  estimateDuration(config: Record<string, unknown>): number {
    const frameCount = (config.frames as string[])?.length || 20;
    // Rough estimate: 2 seconds per frame
    return frameCount * 2000;
  },

  validate(config: Record<string, unknown>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (config.threshold !== undefined) {
      const threshold = config.threshold as number;
      if (typeof threshold !== 'number' || threshold < 0 || threshold > 1) {
        errors.push('threshold must be between 0 and 1');
      }
    }

    if (config.topK !== undefined) {
      const topK = config.topK as number;
      if (typeof topK !== 'number' || topK < 1 || topK > 1000) {
        errors.push('topK must be between 1 and 1000');
      }
    }

    return { valid: errors.length === 0, errors };
  },
};
