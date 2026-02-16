/**
 * Synthesis Step Executor
 *
 * DEPRECATED: The LLM-based synthesis pipeline has been replaced
 * by the new segment-based pipeline (segmentPipeline.ts).
 *
 * Use the segment pipeline for video analysis which provides:
 * - Auto-sequence building with scoring weights
 * - Segment-based clip selection (scenes, tag changes, vocal moments)
 * - No LLM calls for synthesis - uses algorithmic scoring
 */

import type { StepExecutor } from '../pipelineManager.js';
import type { PipelineStep } from '../../db/schema.js';
import type { StepCallbacks } from '../progressInterface.js';

export const synthesisExecutor: StepExecutor = {
  async execute(
    _step: PipelineStep,
    _context: Record<string, unknown>,
    callbacks: StepCallbacks
  ): Promise<never> {
    callbacks.onError(new Error(
      'DEPRECATED: The synthesis step executor has been removed. ' +
      'Use the segment pipeline (segmentPipeline.ts) with autoSequenceBuilder for synthesis instead.'
    ));
    throw new Error('Synthesis step executor is deprecated');
  },

  estimateDuration(_config: Record<string, unknown>): number {
    return 0;
  },

  validate(_config: Record<string, unknown>): { valid: boolean; errors: string[] } {
    return {
      valid: false,
      errors: ['Synthesis step executor is deprecated. Use segment pipeline with autoSequenceBuilder instead.'],
    };
  },
};
