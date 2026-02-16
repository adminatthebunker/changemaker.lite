/**
 * Step Executor Registry
 *
 * Each step type in a pipeline has an executor that handles its execution.
 * Executors must implement the StepExecutor interface.
 */

import { pipelineManager } from '../pipelineManager.js';

// Import individual executors
import { frameExtractionExecutor } from './frameExtraction.js';
import { sceneDetectionExecutor } from './sceneDetection.js';
import { tagGenerationExecutor } from './tagGeneration.js';
import { transcriptionExecutor } from './transcription.js';
import { synthesisExecutor } from './synthesis.js';

/**
 * Register all built-in step executors with the pipeline manager
 */
export function registerAllExecutors(): void {
  pipelineManager.registerExecutor('frame_extraction', frameExtractionExecutor);
  pipelineManager.registerExecutor('scene_detection', sceneDetectionExecutor);
  pipelineManager.registerExecutor('tag_generation', tagGenerationExecutor);
  pipelineManager.registerExecutor('transcription', transcriptionExecutor);
  pipelineManager.registerExecutor('synthesis', synthesisExecutor);

  // Future executors (to be implemented):
  // pipelineManager.registerExecutor('clip_generation', clipGenerationExecutor);
  // pipelineManager.registerExecutor('caption_generation', captionGenerationExecutor);

  console.log(`[StepExecutors] Registered ${pipelineManager.getRegisteredTypes().length} executors`);
}

// Re-export executor types
export { frameExtractionExecutor } from './frameExtraction.js';
export { sceneDetectionExecutor } from './sceneDetection.js';
export { tagGenerationExecutor } from './tagGeneration.js';
export { transcriptionExecutor } from './transcription.js';
export { synthesisExecutor } from './synthesis.js';
