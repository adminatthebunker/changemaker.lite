import { useState, useEffect, useRef, useCallback } from 'react';
import { saveDigestData, loadDigestData, cleanupOldEntries } from '../utils/digestStorage';

/**
 * Individual prompt call within a stage.
 * Tracks each AI model call with its prompt, response, and timing.
 */
export interface PromptCall {
  id: string;                    // Unique ID (e.g., "performer_count", "description", "face_detection")
  name: string;                  // Display name
  type: 'vision' | 'text' | 'api'; // Model/service type
  model?: string;                // Model name (JoyCaption, InsightFace, etc.)
  status: 'pending' | 'running' | 'complete' | 'failed';
  prompt?: string;               // The prompt sent (for AI calls)
  rawResponse?: string;          // Raw model response
  parsedResult?: unknown;        // Parsed/structured result
  durationMs?: number;
  error?: string;
  timestamp?: number;            // When this call started
}

export interface StageResult {
  stage: 'description' | 'tagging' | 'classification';
  rawResponse: string;
  parsedResult: unknown;
  durationMs: number;
  model: string;
  // Ordered list of prompt calls within this stage
  promptCalls?: PromptCall[];
}

export interface FrameAnalysis {
  timestamp: number;
  position: string;
  setting: string;
  intensity: string;
  performerCount: number;
  performerBreakdown?: { women: number; men: number };
  genders: string[];
  cameraAngle: string;
  notableElements: string[];
  visualInterestScore: number;
  description: string;
  fullDescription?: string;
  visualElements?: string[];
  atmosphere?: string;
  extractedTags?: Array<{
    category: string;
    value: string;
    confidence: number;
    source?: 'vlm' | 'joytag' | 'merged';
  }>;
  // JoyTag visual tags (direct from JoyTag service)
  joytagTags?: Array<{
    tag: string;
    confidence: number;
    category?: string;
    mappedValue?: string;
  }>;
  joytagInferenceMs?: number;
  isKeyMoment?: boolean;
  keyMomentType?: string;
  keyMomentReason?: string;
}

export interface FrameStageResults {
  description?: StageResult;
  tagging?: StageResult;
  classification?: StageResult;
}

// Type for stage results from API (uses object keys instead of Map)
export type ApiStageResults = Record<number, FrameStageResults>;

// Segment counts from v2 pipeline
export interface SegmentCounts {
  scene: number;
  tag_change: number;
  vocal: number;
  fixed_interval: number;
}

// VRAM snapshot from GPU monitor
export interface VramSnapshot {
  vramUsed: number;
  vramTotal: number;
  vramFree: number;
  timestamp: number;
}

// Combined scene detection result from multiple detectors
export interface DetectorResult {
  detector: 'transnetv2' | 'pyscenedetect' | 'clip';
  cutCount: number;
  available: boolean;
}

export interface CombinedSceneDetectionInfo {
  detectorResults: DetectorResult[];
  mergeStrategy: 'weighted' | 'union' | 'intersection' | 'majority';
  toleranceSeconds?: number;
}

// Pipeline step status
export type PipelineStepStatus = 'pending' | 'queued' | 'waiting_resource' | 'running' | 'completed' | 'failed' | 'skipped';

// Pipeline step event
export interface PipelineStepEvent {
  type: 'stage_start' | 'stage_complete' | 'progress' | 'prompt_call' | 'log' | 'warning' | 'error';
  name?: string;
  message?: string;
  timestamp: number;
  relativeTime: number; // Time since step started (ms)
  data?: unknown;
  durationMs?: number;
}

// Pipeline step for UI display
export interface PipelineStep {
  id: string;
  name: string;
  stepType: string;
  status: PipelineStepStatus;
  progress: number;
  durationMs: number | null;
  startedAt: number | null;
  completedAt: number | null;
  error: string | null;
  result: unknown | null;
  events: PipelineStepEvent[];
}

// Container state
export interface ContainerStatus {
  name: string;
  status: 'starting' | 'ready' | 'stopped' | 'error';
  startupTimeMs?: number;
  startedAt?: number;
  stoppedAt?: number;
}

export interface DigestSSEState {
  status: string;
  progress: number;
  currentFrame: number | null;
  currentStage: 'description' | 'tagging' | 'classification' | null;
  totalFrames: number;
  frameStageResults: Map<number, FrameStageResults>;
  frameAnalyses: Map<number, FrameAnalysis>;
  logs: string[];
  isConnected: boolean;
  error: string | null;
  // Flag indicating data was loaded from persistence (not live SSE)
  loadedFromPersistence: boolean;
  // Flag indicating frames have been extracted and are ready for viewing
  framesReady: boolean;

  // V2 Pipeline state
  pipelineVersion: 'v1' | 'v2';
  // Scene detection
  sceneCount: number;
  sceneCuts: number[];
  // Combined scene detection info (when using multi-detector approach)
  combinedSceneDetection: CombinedSceneDetectionInfo | null;
  // Tag timeline (JoyTag analysis)
  analyzedFrames: number;
  tagTimelineComplete: boolean;
  // Face detection
  facesDetected: number;
  // Segments
  segmentCounts: SegmentCounts | null;
  // Auto-sequence
  sequenceClipCount: number;
  hookSegmentId: number | null;
  // Container lifecycle
  activeContainers: string[];
  containerHistory: Array<{ container: string; event: 'starting' | 'ready' | 'stopped'; timestamp: number }>;
  // VRAM tracking
  vramSnapshots: VramSnapshot[];
  currentVram: VramSnapshot | null;
  // Pipeline step tracking
  pipelineSteps: PipelineStep[];
  containerStatuses: Map<string, ContainerStatus>;
}

// Helper to convert API stage results (object) to Map
const apiStageResultsToMap = (apiResults: ApiStageResults | null): Map<number, FrameStageResults> => {
  const map = new Map<number, FrameStageResults>();
  if (apiResults) {
    Object.entries(apiResults).forEach(([key, value]) => {
      map.set(parseInt(key), value);
    });
  }
  return map;
};

// Helper to convert Map to object for localStorage
const mapToObject = (map: Map<number, FrameStageResults>): ApiStageResults => {
  const obj: ApiStageResults = {};
  map.forEach((value, key) => {
    obj[key] = value;
  });
  return obj;
};

interface SSEEvent {
  type:
    // Core events (used by both pipelines)
    | 'status' | 'progress' | 'log' | 'completed' | 'error' | 'frames_ready'
    // Legacy frame-by-frame events (kept for displaying stored stageResults from older digests)
    | 'frame_start' | 'stage_complete' | 'frame_complete' | 'prompt_call'
    // Segment pipeline events
    | 'scene_detection_complete' | 'tag_timeline_frame' | 'tag_timeline_complete'
    | 'faces_detected' | 'segments_complete' | 'sequence_built'
    | 'container_starting' | 'container_ready' | 'container_stopped'
    | 'vram_snapshot';
  status?: string;
  progress?: number;
  frameIndex?: number;
  totalFrames?: number;
  timestamp?: number;
  stage?: 'description' | 'tagging' | 'classification';
  model?: string;
  durationMs?: number;
  rawResponse?: string;
  parsedResult?: unknown;
  analysis?: FrameAnalysis;
  message?: string;
  data?: string;
  // For prompt_call events
  call?: PromptCall;
  // For stage_complete events - includes all prompt calls made during this stage
  promptCalls?: PromptCall[];
  // V2 pipeline event data
  sceneCount?: number;
  cuts?: number[];
  container?: string;
  startupTime?: number;
  vramFreed?: number;
  vramUsed?: number;
  vramTotal?: number;
  vramFree?: number;
  counts?: SegmentCounts;
  clipCount?: number;
  hookSegmentId?: number | null;
  count?: number;
  // Combined scene detection data
  detectorResults?: DetectorResult[];
  mergeStrategy?: 'weighted' | 'union' | 'intersection' | 'majority';
}

export interface UseDigestSSEOptions {
  enabled?: boolean;
  authToken?: string;
  // Initial stage results from API (for restoring state after navigation)
  initialStageResults?: ApiStageResults | null;
  // Initial logs from API log file
  initialLogs?: string[];
}

export interface UseDigestSSEReturn extends DigestSSEState {
  // Function to initialize state from API data (call after fetching frames)
  initializeFromApi: (stageResults: ApiStageResults | null, logs?: string[]) => void;
}

export function useDigestSSE(
  digestId: number | null,
  optionsOrEnabled: boolean | UseDigestSSEOptions = true
): UseDigestSSEReturn {
  // Support both old (boolean) and new (options) signature
  const options: UseDigestSSEOptions = typeof optionsOrEnabled === 'boolean'
    ? { enabled: optionsOrEnabled }
    : optionsOrEnabled;
  const { enabled = true, authToken, initialStageResults, initialLogs } = options;

  // Start with empty state - IndexedDB load happens async in useEffect
  const [state, setState] = useState<DigestSSEState>({
    status: 'unknown',
    progress: 0,
    currentFrame: null,
    currentStage: null,
    totalFrames: 0,
    frameStageResults: new Map(),
    frameAnalyses: new Map(),
    logs: initialLogs || [],
    isConnected: false,
    error: null,
    loadedFromPersistence: false,
    framesReady: false,
    // V2 pipeline state
    pipelineVersion: 'v1',
    sceneCount: 0,
    sceneCuts: [],
    combinedSceneDetection: null,
    analyzedFrames: 0,
    tagTimelineComplete: false,
    facesDetected: 0,
    segmentCounts: null,
    sequenceClipCount: 0,
    hookSegmentId: null,
    activeContainers: [],
    containerHistory: [],
    vramSnapshots: [],
    currentVram: null,
    pipelineSteps: [],
    containerStatuses: new Map(),
  });

  // Load persisted data from IndexedDB on mount
  useEffect(() => {
    if (!digestId) return;

    let cancelled = false;

    Promise.all([
      loadDigestData<ApiStageResults>(digestId, 'stageResults'),
      loadDigestData<string[]>(digestId, 'logs'),
    ]).then(([savedStageResults, savedLogs]) => {
      if (cancelled) return;

      const stageResults = initialStageResults || savedStageResults;
      const logs = initialLogs || savedLogs;

      if (stageResults || logs?.length) {
        setState(prev => {
          // Don't overwrite if SSE is already connected with data
          if (prev.isConnected && prev.frameStageResults.size > 0) {
            return prev;
          }
          return {
            ...prev,
            frameStageResults: stageResults ? apiStageResultsToMap(stageResults) : prev.frameStageResults,
            logs: logs?.length ? logs : prev.logs,
            loadedFromPersistence: true,
          };
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [digestId, initialStageResults, initialLogs]);

  // Run cleanup of old entries once per day
  useEffect(() => {
    const key = 'digest-cleanup-last';
    const last = localStorage.getItem(key);
    const now = Date.now();
    if (!last || now - parseInt(last) > 86400000) {
      cleanupOldEntries().then(() => localStorage.setItem(key, String(now)));
    }
  }, []);

  const eventSourceRef = useRef<EventSource | null>(null);

  // Function to initialize from API data (called after frames are fetched)
  const initializeFromApi = useCallback((
    stageResults: ApiStageResults | null,
    logs?: string[]
  ) => {
    setState(prev => {
      // Don't overwrite live SSE data with API data
      if (prev.isConnected && prev.frameStageResults.size > 0) {
        return prev;
      }

      const newStageResults = apiStageResultsToMap(stageResults);
      const newLogs = logs || prev.logs;

      // Save to IndexedDB for future visits (fire-and-forget)
      if (digestId && stageResults) {
        saveDigestData(digestId, 'stageResults', stageResults).catch(() => {});
      }
      if (digestId && newLogs.length > 0) {
        saveDigestData(digestId, 'logs', newLogs).catch(() => {});
      }

      return {
        ...prev,
        frameStageResults: newStageResults.size > 0 ? newStageResults : prev.frameStageResults,
        logs: newLogs.length > 0 ? newLogs : prev.logs,
        loadedFromPersistence: true,
      };
    });
  }, [digestId]);

  useEffect(() => {
    if (!digestId || !enabled) {
      return;
    }

    const token = authToken || localStorage.getItem('accessToken');
    const url = token
      ? `/api/digests/${digestId}/stream?token=${encodeURIComponent(token)}`
      : `/api/digests/${digestId}/stream`;
    const eventSource = new EventSource(url);
    eventSourceRef.current = eventSource;

    eventSource.onopen = () => {
      setState(prev => ({ ...prev, isConnected: true, error: null, loadedFromPersistence: false }));
    };

    eventSource.onmessage = (event) => {
      try {
        const data: SSEEvent = JSON.parse(event.data);

        setState(prev => {
          const newState = { ...prev, loadedFromPersistence: false };

          switch (data.type) {
            case 'status': {
              newState.status = data.status || prev.status;
              newState.progress = data.progress ?? prev.progress;
              // Track pipeline steps based on status changes
              const v2StageNames: Record<string, string> = {
                'extracting': 'Frame Extraction',
                'scene_detection': 'Scene Detection',
                'analyzing': 'Tag Analysis',
                'face_detection': 'Face Detection',
                'transcribing': 'Transcription',
                'segmenting': 'Segmentation',
                'synthesizing': 'Synthesis',
              };
              const currentStage = data.status || '';
              if (v2StageNames[currentStage]) {
                newState.pipelineVersion = 'v2';
                const steps = [...prev.pipelineSteps];
                // Find or create step
                let stepIndex = steps.findIndex(s => s.stepType === currentStage);
                if (stepIndex === -1) {
                  // Mark previous steps as completed
                  steps.forEach(s => {
                    if (s.status === 'running') {
                      s.status = 'completed';
                      s.completedAt = Date.now();
                      if (s.startedAt) {
                        s.durationMs = Date.now() - s.startedAt;
                      }
                    }
                  });
                  // Add new step
                  steps.push({
                    id: currentStage,
                    name: v2StageNames[currentStage],
                    stepType: currentStage,
                    status: 'running',
                    progress: 0,
                    durationMs: null,
                    startedAt: Date.now(),
                    completedAt: null,
                    error: null,
                    result: null,
                    events: [{
                      type: 'stage_start',
                      name: v2StageNames[currentStage],
                      timestamp: Date.now(),
                      relativeTime: 0,
                    }],
                  });
                }
                newState.pipelineSteps = steps;
              }
              break;
            }

            case 'frame_start':
              newState.currentFrame = data.frameIndex ?? null;
              newState.totalFrames = data.totalFrames ?? prev.totalFrames;
              newState.currentStage = 'description';
              newState.logs = [...prev.logs, `Starting frame ${(data.frameIndex ?? 0) + 1}/${data.totalFrames} at ${data.timestamp}s`];
              break;

            case 'stage_complete':
              if (data.frameIndex !== undefined && data.stage) {
                const frameResults = new Map(prev.frameStageResults);
                const existing = frameResults.get(data.frameIndex) || {};
                // Preserve existing promptCalls that were accumulated via prompt_call events
                const existingPromptCalls = existing[data.stage]?.promptCalls || [];
                existing[data.stage] = {
                  stage: data.stage,
                  rawResponse: data.rawResponse || '',
                  parsedResult: data.parsedResult,
                  durationMs: data.durationMs || 0,
                  model: data.model || '',
                  // Merge: use promptCalls from event if provided, else keep accumulated ones
                  promptCalls: data.promptCalls || existingPromptCalls,
                };
                frameResults.set(data.frameIndex, existing);
                newState.frameStageResults = frameResults;

                // Save to IndexedDB for persistence (fire-and-forget)
                if (digestId) {
                  saveDigestData(digestId, 'stageResults', mapToObject(frameResults)).catch(() => {});
                }

                // Update current stage to next one
                if (data.stage === 'description') {
                  newState.currentStage = 'tagging';
                } else if (data.stage === 'tagging') {
                  newState.currentStage = 'classification';
                } else {
                  newState.currentStage = null;
                }

                newState.logs = [...prev.logs, `Frame ${data.frameIndex + 1} - ${data.stage} complete (${data.durationMs}ms)`];
              }
              break;

            case 'frame_complete':
              if (data.frameIndex !== undefined && data.analysis) {
                const analyses = new Map(prev.frameAnalyses);
                analyses.set(data.frameIndex, data.analysis);
                newState.frameAnalyses = analyses;
                newState.currentFrame = null;
                newState.currentStage = null;
              }
              break;

            case 'prompt_call':
              // Handle individual prompt call updates within a stage
              if (data.frameIndex !== undefined && data.stage && data.call) {
                const frameResults = new Map(prev.frameStageResults);
                const existing = frameResults.get(data.frameIndex) || {};

                // Initialize stage result if not present
                if (!existing[data.stage]) {
                  existing[data.stage] = {
                    stage: data.stage,
                    rawResponse: '',
                    parsedResult: null,
                    durationMs: 0,
                    model: '',
                    promptCalls: [],
                  };
                }

                // Add or update prompt call in the list
                const calls = existing[data.stage]!.promptCalls || [];
                const existingIdx = calls.findIndex(c => c.id === data.call!.id);
                if (existingIdx >= 0) {
                  calls[existingIdx] = data.call;
                } else {
                  calls.push(data.call);
                }
                existing[data.stage]!.promptCalls = calls;

                frameResults.set(data.frameIndex, existing);
                newState.frameStageResults = frameResults;

                // Save to IndexedDB for persistence (fire-and-forget)
                if (digestId) {
                  saveDigestData(digestId, 'stageResults', mapToObject(frameResults)).catch(() => {});
                }

                newState.logs = [...prev.logs, `Frame ${data.frameIndex + 1} - ${data.call.name}: ${data.call.status} (${data.call.durationMs || 0}ms)`];
              }
              break;

            case 'log':
              if (data.data || data.message) {
                newState.logs = [...prev.logs, data.data || data.message || ''];
                // Save logs to IndexedDB (fire-and-forget)
                if (digestId) {
                  saveDigestData(digestId, 'logs', newState.logs.slice(-100)).catch(() => {});
                }
              }
              break;

            case 'completed':
              newState.status = 'completed';
              newState.progress = 100;
              break;

            case 'error':
              newState.status = 'failed';
              newState.error = data.message || 'Unknown error';
              break;

            case 'frames_ready':
              newState.framesReady = true;
              newState.logs = [...prev.logs, `Frames ready: ${(data as { frameCount?: number }).frameCount ?? 'unknown'} frames extracted`];
              break;

            // V2 Pipeline events
            case 'scene_detection_complete': {
              newState.pipelineVersion = 'v2';
              newState.sceneCount = data.sceneCount ?? 0;
              newState.sceneCuts = data.cuts ?? [];

              // Handle combined scene detection data
              if (data.detectorResults) {
                newState.combinedSceneDetection = {
                  detectorResults: data.detectorResults,
                  mergeStrategy: data.mergeStrategy ?? 'weighted',
                };

                // Build detailed log message for combined detection
                const availableDetectors = data.detectorResults.filter((d: DetectorResult) => d.available);
                const detectorSummary = availableDetectors
                  .map((d: DetectorResult) => `${d.detector}: ${d.cutCount}`)
                  .join(', ');
                newState.logs = [
                  ...prev.logs,
                  `Combined scene detection complete: ${data.sceneCount} scenes from ${availableDetectors.length} detectors`,
                  `  Detectors: ${detectorSummary}`,
                  `  Merge strategy: ${data.mergeStrategy ?? 'weighted'}`,
                ];
              } else {
                newState.logs = [...prev.logs, `Scene detection complete: ${data.sceneCount} scenes, ${data.cuts?.length ?? 0} cuts`];
              }

              // Update pipeline step
              const sceneSteps = [...prev.pipelineSteps];
              const sceneStepIdx = sceneSteps.findIndex(s => s.stepType === 'scene_detection');
              if (sceneStepIdx >= 0) {
                const stepMessage = data.detectorResults
                  ? `${data.sceneCount} scenes (combined: ${data.detectorResults.filter((d: DetectorResult) => d.available).length} detectors)`
                  : `${data.sceneCount} scenes, ${data.cuts?.length ?? 0} cuts`;

                sceneSteps[sceneStepIdx] = {
                  ...sceneSteps[sceneStepIdx],
                  status: 'completed',
                  progress: 100,
                  completedAt: Date.now(),
                  durationMs: sceneSteps[sceneStepIdx].startedAt ? Date.now() - sceneSteps[sceneStepIdx].startedAt : null,
                  result: {
                    sceneCount: data.sceneCount,
                    cuts: data.cuts,
                    detectorResults: data.detectorResults,
                    mergeStrategy: data.mergeStrategy,
                  },
                  events: [...sceneSteps[sceneStepIdx].events, {
                    type: 'stage_complete',
                    name: 'Scene Detection',
                    message: stepMessage,
                    timestamp: Date.now(),
                    relativeTime: sceneSteps[sceneStepIdx].startedAt ? Date.now() - sceneSteps[sceneStepIdx].startedAt : 0,
                  }],
                };
                newState.pipelineSteps = sceneSteps;
              }
              break;
            }

            case 'tag_timeline_frame': {
              newState.pipelineVersion = 'v2';
              newState.analyzedFrames = (data.frameIndex ?? 0) + 1;
              newState.totalFrames = data.totalFrames ?? prev.totalFrames;
              // Update analyzing step progress
              const tagFrameSteps = [...prev.pipelineSteps];
              const tagFrameStepIdx = tagFrameSteps.findIndex(s => s.stepType === 'analyzing');
              if (tagFrameStepIdx >= 0 && data.totalFrames) {
                const progress = Math.round(((data.frameIndex ?? 0) + 1) / data.totalFrames * 100);
                tagFrameSteps[tagFrameStepIdx] = {
                  ...tagFrameSteps[tagFrameStepIdx],
                  progress,
                  events: [...tagFrameSteps[tagFrameStepIdx].events, {
                    type: 'progress',
                    message: `Frame ${(data.frameIndex ?? 0) + 1}/${data.totalFrames}`,
                    timestamp: Date.now(),
                    relativeTime: tagFrameSteps[tagFrameStepIdx].startedAt ? Date.now() - tagFrameSteps[tagFrameStepIdx].startedAt : 0,
                  }],
                };
                newState.pipelineSteps = tagFrameSteps;
              }
              break;
            }

            case 'tag_timeline_complete': {
              newState.pipelineVersion = 'v2';
              newState.tagTimelineComplete = true;
              newState.totalFrames = data.totalFrames ?? prev.totalFrames;
              newState.logs = [...prev.logs, `Tag timeline complete: ${data.totalFrames} frames analyzed`];
              // Update pipeline step
              const tagSteps = [...prev.pipelineSteps];
              const tagStepIdx = tagSteps.findIndex(s => s.stepType === 'analyzing');
              if (tagStepIdx >= 0) {
                tagSteps[tagStepIdx] = {
                  ...tagSteps[tagStepIdx],
                  status: 'completed',
                  progress: 100,
                  completedAt: Date.now(),
                  durationMs: tagSteps[tagStepIdx].startedAt ? Date.now() - tagSteps[tagStepIdx].startedAt : null,
                  result: { totalFrames: data.totalFrames },
                  events: [...tagSteps[tagStepIdx].events, {
                    type: 'stage_complete',
                    name: 'Tag Analysis',
                    message: `${data.totalFrames} frames analyzed`,
                    timestamp: Date.now(),
                    relativeTime: tagSteps[tagStepIdx].startedAt ? Date.now() - tagSteps[tagStepIdx].startedAt : 0,
                  }],
                };
                newState.pipelineSteps = tagSteps;
              }
              break;
            }

            case 'faces_detected': {
              newState.pipelineVersion = 'v2';
              newState.facesDetected = data.count ?? 0;
              newState.logs = [...prev.logs, `Faces detected: ${data.count}`];
              // Update pipeline step
              const faceSteps = [...prev.pipelineSteps];
              const faceStepIdx = faceSteps.findIndex(s => s.stepType === 'face_detection');
              if (faceStepIdx >= 0) {
                faceSteps[faceStepIdx] = {
                  ...faceSteps[faceStepIdx],
                  status: 'completed',
                  progress: 100,
                  completedAt: Date.now(),
                  durationMs: faceSteps[faceStepIdx].startedAt ? Date.now() - faceSteps[faceStepIdx].startedAt : null,
                  result: { facesDetected: data.count },
                  events: [...faceSteps[faceStepIdx].events, {
                    type: 'stage_complete',
                    name: 'Face Detection',
                    message: `${data.count} faces detected`,
                    timestamp: Date.now(),
                    relativeTime: faceSteps[faceStepIdx].startedAt ? Date.now() - faceSteps[faceStepIdx].startedAt : 0,
                  }],
                };
                newState.pipelineSteps = faceSteps;
              }
              break;
            }

            case 'segments_complete': {
              newState.pipelineVersion = 'v2';
              newState.segmentCounts = data.counts ?? null;
              if (data.counts) {
                const total = Object.values(data.counts).reduce((a: number, b: number) => a + b, 0);
                newState.logs = [...prev.logs, `Segments generated: ${total} total (scene: ${data.counts.scene}, tag_change: ${data.counts.tag_change}, vocal: ${data.counts.vocal}, fixed: ${data.counts.fixed_interval})`];
              }
              // Update pipeline step
              const segSteps = [...prev.pipelineSteps];
              const segStepIdx = segSteps.findIndex(s => s.stepType === 'segmenting');
              if (segStepIdx >= 0 && data.counts) {
                const total = Object.values(data.counts).reduce((a: number, b: number) => a + b, 0);
                segSteps[segStepIdx] = {
                  ...segSteps[segStepIdx],
                  status: 'completed',
                  progress: 100,
                  completedAt: Date.now(),
                  durationMs: segSteps[segStepIdx].startedAt ? Date.now() - segSteps[segStepIdx].startedAt : null,
                  result: data.counts,
                  events: [...segSteps[segStepIdx].events, {
                    type: 'stage_complete',
                    name: 'Segmentation',
                    message: `${total} segments generated`,
                    timestamp: Date.now(),
                    relativeTime: segSteps[segStepIdx].startedAt ? Date.now() - segSteps[segStepIdx].startedAt : 0,
                  }],
                };
                newState.pipelineSteps = segSteps;
              }
              break;
            }

            case 'sequence_built': {
              newState.pipelineVersion = 'v2';
              newState.sequenceClipCount = data.clipCount ?? 0;
              newState.hookSegmentId = data.hookSegmentId ?? null;
              newState.logs = [...prev.logs, `Sequence built: ${data.clipCount} clips${data.hookSegmentId ? `, hook: segment ${data.hookSegmentId}` : ''}`];
              // Update pipeline step
              const seqSteps = [...prev.pipelineSteps];
              const seqStepIdx = seqSteps.findIndex(s => s.stepType === 'synthesizing');
              if (seqStepIdx >= 0) {
                seqSteps[seqStepIdx] = {
                  ...seqSteps[seqStepIdx],
                  status: 'completed',
                  progress: 100,
                  completedAt: Date.now(),
                  durationMs: seqSteps[seqStepIdx].startedAt ? Date.now() - seqSteps[seqStepIdx].startedAt : null,
                  result: { clipCount: data.clipCount, hookSegmentId: data.hookSegmentId },
                  events: [...seqSteps[seqStepIdx].events, {
                    type: 'stage_complete',
                    name: 'Synthesis',
                    message: `${data.clipCount} clips${data.hookSegmentId ? `, hook: segment ${data.hookSegmentId}` : ''}`,
                    timestamp: Date.now(),
                    relativeTime: seqSteps[seqStepIdx].startedAt ? Date.now() - seqSteps[seqStepIdx].startedAt : 0,
                  }],
                };
                newState.pipelineSteps = seqSteps;
              }
              break;
            }

            case 'container_starting': {
              newState.pipelineVersion = 'v2';
              const containerName = data.container ?? '';
              newState.activeContainers = [...prev.activeContainers.filter(c => c !== containerName), containerName].filter(Boolean);
              newState.containerHistory = [...prev.containerHistory, { container: containerName, event: 'starting', timestamp: Date.now() }];
              // Update container status map
              const startingStatuses = new Map(prev.containerStatuses);
              startingStatuses.set(containerName, {
                name: containerName,
                status: 'starting',
                startedAt: Date.now(),
              });
              newState.containerStatuses = startingStatuses;
              newState.logs = [...prev.logs, `Starting container: ${containerName}`];
              break;
            }

            case 'container_ready': {
              newState.pipelineVersion = 'v2';
              const readyContainerName = data.container ?? '';
              newState.containerHistory = [...prev.containerHistory, { container: readyContainerName, event: 'ready', timestamp: Date.now() }];
              // Update container status map
              const readyStatuses = new Map(prev.containerStatuses);
              const existingStatus = readyStatuses.get(readyContainerName);
              readyStatuses.set(readyContainerName, {
                name: readyContainerName,
                status: 'ready',
                startupTimeMs: data.startupTime,
                startedAt: existingStatus?.startedAt,
              });
              newState.containerStatuses = readyStatuses;
              newState.logs = [...prev.logs, `Container ready: ${readyContainerName} (${data.startupTime}ms)`];
              break;
            }

            case 'container_stopped': {
              newState.pipelineVersion = 'v2';
              const stoppedContainerName = data.container ?? '';
              newState.activeContainers = prev.activeContainers.filter(c => c !== stoppedContainerName);
              newState.containerHistory = [...prev.containerHistory, { container: stoppedContainerName, event: 'stopped', timestamp: Date.now() }];
              // Update container status map
              const stoppedStatuses = new Map(prev.containerStatuses);
              const existingStoppedStatus = stoppedStatuses.get(stoppedContainerName);
              stoppedStatuses.set(stoppedContainerName, {
                ...existingStoppedStatus,
                name: stoppedContainerName,
                status: 'stopped',
                stoppedAt: Date.now(),
              });
              newState.containerStatuses = stoppedStatuses;
              newState.logs = [...prev.logs, `Container stopped: ${stoppedContainerName}`];
              break;
            }

            case 'vram_snapshot':
              newState.pipelineVersion = 'v2';
              const snapshot: VramSnapshot = {
                vramUsed: data.vramUsed ?? 0,
                vramTotal: data.vramTotal ?? 0,
                vramFree: data.vramFree ?? 0,
                timestamp: Date.now(),
              };
              newState.currentVram = snapshot;
              newState.vramSnapshots = [...prev.vramSnapshots.slice(-20), snapshot]; // Keep last 20 snapshots
              break;
          }

          return newState;
        });
      } catch (err) {
        console.error('Error parsing digest SSE event:', err);
      }
    };

    eventSource.onerror = () => {
      setState(prev => ({ ...prev, isConnected: false }));
    };

    return () => {
      eventSource.close();
      setState(prev => ({ ...prev, isConnected: false }));
    };
  }, [digestId, enabled, authToken]);

  return { ...state, initializeFromApi };
}

// Helper to get stage results for a specific frame
export function getFrameStageResults(
  state: DigestSSEState,
  frameIndex: number
): FrameStageResults | undefined {
  return state.frameStageResults.get(frameIndex);
}

// Helper to check if a frame is currently being analyzed
export function isFrameAnalyzing(
  state: DigestSSEState,
  frameIndex: number
): boolean {
  return state.currentFrame === frameIndex;
}

// Helper to get current stage for a frame
export function getFrameCurrentStage(
  state: DigestSSEState,
  frameIndex: number
): 'description' | 'tagging' | 'classification' | 'complete' | null {
  if (state.currentFrame !== frameIndex) {
    const results = state.frameStageResults.get(frameIndex);
    if (results?.classification) return 'complete';
    return null;
  }
  return state.currentStage;
}

// Helper to get pipeline step by type
export function getPipelineStep(
  state: DigestSSEState,
  stepType: string
): PipelineStep | undefined {
  return state.pipelineSteps.find(s => s.stepType === stepType);
}

// Helper to get all completed pipeline steps
export function getCompletedSteps(state: DigestSSEState): PipelineStep[] {
  return state.pipelineSteps.filter(s => s.status === 'completed');
}

// Helper to get the current running pipeline step
export function getCurrentStep(state: DigestSSEState): PipelineStep | undefined {
  return state.pipelineSteps.find(s => s.status === 'running');
}

// Helper to format duration in human-readable format
export function formatDuration(ms: number | null): string {
  if (ms === null) return '-';
  if (ms < 1000) return `${ms}ms`;
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes < 60) return `${minutes}m ${remainingSeconds}s`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

// Helper to get container status
export function getContainerStatus(
  state: DigestSSEState,
  containerName: string
): ContainerStatus | undefined {
  return state.containerStatuses.get(containerName);
}

// Helper to get all active containers with their statuses
export function getActiveContainerStatuses(state: DigestSSEState): ContainerStatus[] {
  return state.activeContainers
    .map(name => state.containerStatuses.get(name))
    .filter((s): s is ContainerStatus => s !== undefined);
}

// Get the expected pipeline steps in order (for showing pending steps)
export function getExpectedPipelineSteps(): Array<{ stepType: string; name: string }> {
  return [
    { stepType: 'extracting', name: 'Frame Extraction' },
    { stepType: 'scene_detection', name: 'Scene Detection' },
    { stepType: 'analyzing', name: 'Tag Analysis' },
    { stepType: 'face_detection', name: 'Face Detection' },
    { stepType: 'transcribing', name: 'Transcription' },
    { stepType: 'segmenting', name: 'Segmentation' },
    { stepType: 'synthesizing', name: 'Synthesis' },
  ];
}
