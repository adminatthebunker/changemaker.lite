/**
 * Standard Progress Interface
 *
 * All AI services should implement this interface for consistent progress reporting.
 * Matches the patterns established in digest and anime services.
 */

// ============================================
// Core Types
// ============================================

export interface ProgressStage {
  name: string;
  startPercent: number;
  endPercent: number;
}

export interface PromptCallInfo {
  id: string;
  name: string;
  type: 'vision' | 'text' | 'api' | 'embedding';
  model?: string;
  status: 'pending' | 'running' | 'complete' | 'failed';
  prompt?: string;
  rawResponse?: string;
  parsedResult?: unknown;
  durationMs?: number;
  error?: string;
  timestamp?: number;
}

export interface StageResult {
  stage: string;
  rawResponse?: string;
  parsedResult?: unknown;
  durationMs: number;
  model?: string;
  promptCalls?: PromptCallInfo[];
}

// ============================================
// Callback Interfaces
// ============================================

/**
 * Standard progress callbacks that all AI services should support
 */
export interface ProgressCallbacks {
  /**
   * Report overall progress (0-100)
   */
  onProgress(percent: number, message: string): void;

  /**
   * Report stage transition
   */
  onStageStart(stageName: string, metadata?: Record<string, unknown>): void;

  /**
   * Report stage completion with result
   */
  onStageComplete(stageName: string, result: StageResult): void;

  /**
   * Report individual prompt/API call progress
   */
  onPromptCall(call: PromptCallInfo): void;

  /**
   * Append to log
   */
  onLog(message: string): void;

  /**
   * Report warning (non-fatal)
   */
  onWarning?(message: string): void;
}

/**
 * Extended callbacks for step executors in pipelines
 */
export interface StepCallbacks extends ProgressCallbacks {
  /**
   * Report warning (non-fatal)
   */
  onWarning(message: string): void;
}

// ============================================
// Helper Classes
// ============================================

/**
 * Helper class for managing stage-based progress
 * Maps stage progress to overall 0-100 scale
 */
export class StageProgressTracker {
  private stages: ProgressStage[];
  private currentStageIndex = -1;
  private callbacks: ProgressCallbacks;

  constructor(stages: ProgressStage[], callbacks: ProgressCallbacks) {
    this.stages = stages;
    this.callbacks = callbacks;
  }

  /**
   * Start a new stage
   */
  startStage(stageName: string, metadata?: Record<string, unknown>): void {
    const index = this.stages.findIndex(s => s.name === stageName);
    if (index === -1) {
      console.warn(`[StageProgressTracker] Unknown stage: ${stageName}`);
      this.callbacks.onStageStart(stageName, metadata);
      return;
    }

    this.currentStageIndex = index;
    this.callbacks.onStageStart(stageName, metadata);
    this.callbacks.onProgress(this.stages[index].startPercent, `Starting ${stageName}...`);
  }

  /**
   * Update progress within current stage (0-100 within stage)
   */
  updateStageProgress(stagePercent: number, message: string): void {
    if (this.currentStageIndex < 0) {
      this.callbacks.onProgress(stagePercent, message);
      return;
    }

    const stage = this.stages[this.currentStageIndex];
    const range = stage.endPercent - stage.startPercent;
    const overallPercent = stage.startPercent + (range * stagePercent / 100);

    this.callbacks.onProgress(Math.round(overallPercent), message);
  }

  /**
   * Complete the current stage
   */
  completeStage(result: StageResult): void {
    if (this.currentStageIndex < 0) {
      this.callbacks.onStageComplete(result.stage, result);
      return;
    }

    const stage = this.stages[this.currentStageIndex];
    this.callbacks.onStageComplete(stage.name, result);
    this.callbacks.onProgress(stage.endPercent, `Completed ${stage.name}`);
  }

  /**
   * Get current stage name
   */
  getCurrentStageName(): string | null {
    if (this.currentStageIndex < 0) return null;
    return this.stages[this.currentStageIndex].name;
  }
}

// ============================================
// Common Stage Definitions
// ============================================

/**
 * Standard stage definitions for common AI workflows
 */
export const COMMON_STAGES = {
  digest: [
    { name: 'extracting', startPercent: 0, endPercent: 15 },
    { name: 'analyzing', startPercent: 15, endPercent: 70 },
    { name: 'transcribing', startPercent: 70, endPercent: 85 },
    { name: 'synthesizing', startPercent: 85, endPercent: 100 },
  ] as ProgressStage[],

  tagGeneration: [
    { name: 'extracting', startPercent: 0, endPercent: 20 },
    { name: 'analyzing', startPercent: 20, endPercent: 90 },
    { name: 'matching', startPercent: 90, endPercent: 100 },
  ] as ProgressStage[],

  sceneDetection: [
    { name: 'detecting', startPercent: 0, endPercent: 100 },
  ] as ProgressStage[],

  anime: [
    { name: 'extract', startPercent: 0, endPercent: 5 },
    { name: 'crop', startPercent: 5, endPercent: 10 },
    { name: 'preprocess', startPercent: 10, endPercent: 20 },
    { name: 'generate', startPercent: 20, endPercent: 85 },
    { name: 'deflicker', startPercent: 85, endPercent: 95 },
    { name: 'assemble', startPercent: 95, endPercent: 100 },
  ] as ProgressStage[],

  transcription: [
    { name: 'extracting_audio', startPercent: 0, endPercent: 20 },
    { name: 'transcribing', startPercent: 20, endPercent: 100 },
  ] as ProgressStage[],

  captionGeneration: [
    { name: 'extracting', startPercent: 0, endPercent: 10 },
    { name: 'analyzing', startPercent: 10, endPercent: 80 },
    { name: 'generating', startPercent: 80, endPercent: 100 },
  ] as ProgressStage[],
};

// ============================================
// SSE Event Types
// ============================================

/**
 * Standard SSE event types for pipeline monitoring
 */
export interface PipelineSSEEvent {
  type:
    | 'pipeline_status'
    | 'step_start'
    | 'step_progress'
    | 'step_complete'
    | 'stage_start'
    | 'stage_complete'
    | 'prompt_call'
    | 'resource_update'
    | 'error'
    | 'log'
    | 'warning';
  pipelineId: number;
  stepId?: number;
  data: Record<string, unknown>;
  timestamp: string;
}

// ============================================
// Utility Functions
// ============================================

/**
 * Create a no-op callbacks object (for services that don't need reporting)
 */
export function createNoOpCallbacks(): ProgressCallbacks {
  return {
    onProgress: () => {},
    onStageStart: () => {},
    onStageComplete: () => {},
    onPromptCall: () => {},
    onLog: () => {},
    onWarning: () => {},
  };
}

/**
 * Create callbacks that log to console
 */
export function createConsoleCallbacks(prefix = '[Progress]'): ProgressCallbacks {
  return {
    onProgress: (percent, message) => console.log(`${prefix} ${percent}% - ${message}`),
    onStageStart: (stage, meta) => console.log(`${prefix} Stage started: ${stage}`, meta || ''),
    onStageComplete: (stage, result) => console.log(`${prefix} Stage completed: ${stage} (${result.durationMs}ms)`),
    onPromptCall: (call) => console.log(`${prefix} Prompt ${call.id}: ${call.status}`),
    onLog: (msg) => console.log(`${prefix} ${msg}`),
    onWarning: (msg) => console.warn(`${prefix} Warning: ${msg}`),
  };
}

/**
 * Wrap callbacks to add timing to stage completions
 */
export function createTimedCallbacks(callbacks: ProgressCallbacks): ProgressCallbacks & { startTiming: (stage: string) => void } {
  const stageTimings = new Map<string, number>();

  return {
    ...callbacks,
    startTiming: (stage: string) => {
      stageTimings.set(stage, Date.now());
    },
    onStageStart: (stageName, metadata) => {
      stageTimings.set(stageName, Date.now());
      callbacks.onStageStart(stageName, metadata);
    },
    onStageComplete: (stageName, result) => {
      const startTime = stageTimings.get(stageName);
      const durationMs = startTime ? Date.now() - startTime : result.durationMs;
      callbacks.onStageComplete(stageName, { ...result, durationMs });
      stageTimings.delete(stageName);
    },
  };
}
