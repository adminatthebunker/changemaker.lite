// Import schema types for local use
import type {
  DigestConfig as SchemaDigestConfig,
  FrameAnalysis as SchemaFrameAnalysis,
  TranscriptSegment as SchemaTranscriptSegment,
  DigestTag as SchemaDigestTag,
  ClipSuggestion as SchemaClipSuggestion,
  AdCutSpec as SchemaAdCutSpec,
  DigestStatus as SchemaDigestStatus,
  VideoDigest as SchemaVideoDigest,
  NewVideoDigest as SchemaNewVideoDigest,
  DigestVideoTag as SchemaDigestVideoTag,
  NewDigestVideoTag as SchemaNewDigestVideoTag,
  DigestParams as SchemaDigestParams,
  DigestGenerateParams as SchemaDigestGenerateParams,
} from '../../db/schema.js';

// Re-export schema types for convenience
export type DigestConfig = SchemaDigestConfig;
export type FrameAnalysis = SchemaFrameAnalysis;
export type TranscriptSegment = SchemaTranscriptSegment;
export type DigestTag = SchemaDigestTag;
export type ClipSuggestion = SchemaClipSuggestion;
export type AdCutSpec = SchemaAdCutSpec;
export type DigestStatus = SchemaDigestStatus;
export type VideoDigest = SchemaVideoDigest;
export type NewVideoDigest = SchemaNewVideoDigest;
export type DigestVideoTag = SchemaDigestVideoTag;
export type NewDigestVideoTag = SchemaNewDigestVideoTag;
export type DigestParams = SchemaDigestParams;
export type DigestGenerateParams = SchemaDigestGenerateParams;

// Re-export vision backend types
export type { VisionBackendType, VisionBackendConfig, VisionBackend } from './visionBackend.js';
export { createVisionBackend, getVisionBackendConfigFromEnv } from './visionBackend.js';

// Progress callback types
export interface DigestProgress {
  stage: 'pending' | 'scene_detection' | 'extracting' | 'analyzing' | 'face_detection' | 'transcribing' | 'segmenting' | 'synthesizing' | 'completed' | 'failed' | 'cancelled';
  percent: number;
  message: string;
  currentFrame?: number;
  totalFrames?: number;
  error?: string;
}

export type ProgressCallback = (progress: DigestProgress) => void;

// Default configuration
// NOTE: visionModel and textModel are intentionally omitted here.
// They are resolved dynamically via getDigestVisionModel/getDigestTextModel
// which check: 1) database settings, 2) environment variables, 3) internal defaults
export const DEFAULT_DIGEST_CONFIG = {
  frameInterval: 30,        // Extract frame every 30 seconds
  minClipDuration: 60,      // Minimum suggested clip length (seconds)
  maxAdDuration: 120,       // Target ad cut duration (seconds)
  transcribe: true,         // Enable audio transcription
};

// Ollama API types
export interface OllamaMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  images?: string[];
}

export interface OllamaChatRequest {
  model: string;
  messages: OllamaMessage[];
  stream?: boolean;
  format?: 'json';
  options?: {
    temperature?: number;
    num_predict?: number;
  };
}

export interface OllamaChatResponse {
  model: string;
  message: {
    role: string;
    content: string;
  };
  done: boolean;
}

// Whisper API types
export interface WhisperTranscribeResponse {
  segments: TranscriptSegment[];
  language: string;
}

// Internal processing types
export interface ExtractionResult {
  framePaths: string[];
  audioPath: string;
  tempDir: string;
}

export interface AnalysisResult {
  frameAnalyses: FrameAnalysis[];
  transcript: TranscriptSegment[];
}

// Clip selection types (matches clipSelector.ts)
export interface SelectedClip {
  startTime: number;
  endTime: number;
  duration: number;
  clipType: 'intro' | 'action' | 'climax' | 'highlight';
  reason: string;
  interestScore: number;
  tags: string[];
  position?: string;
  transcriptHint?: string;
}

export interface ClipSelectionResult {
  intro?: SelectedClip;
  actionClips: SelectedClip[];
  climax?: SelectedClip;
  highlights: SelectedClip[];
  totalDuration: number;
}

/**
 * Detected face data from InsightFace service
 */
export interface DetectedFace {
  bbox: [number, number, number, number]; // [x1, y1, x2, y2]
  embedding: number[];                     // 512-D vector for tracking
  gender: 0 | 1;                          // 0=female, 1=male
  age: number;                            // Estimated age
  detScore: number;                       // Detection confidence 0-1
}

/**
 * Face detection result from InsightFace service
 * Contains per-face data plus aggregate counts
 */
export interface FaceDetectionResult {
  faces: Array<{
    bbox: [number, number, number, number];  // [x1, y1, x2, y2]
    embedding: number[];                      // 512-D vector for tracking
    gender: 0 | 1;                           // 0=female, 1=male
    age: number;                             // Estimated age
    detScore: number;                        // Detection confidence 0-1
  }>;
  count: number;
  womenCount: number;
  menCount: number;
  avgAge: number;
  source: 'face_service' | 'vision_model';
  durationMs: number;
  serviceAvailable: boolean;
}

/**
 * Cross-frame person tracking result
 * Tracks unique individuals across all analyzed frames
 */
export interface PersonTrack {
  trackId: string;                           // UUID for this track
  representativeEmbedding: number[];         // Averaged embedding across appearances
  frameAppearances: Array<{
    frameIndex: number;
    timestamp: number;
    bbox: [number, number, number, number];
    confidence: number;
  }>;
  gender: 0 | 1;
  avgAge: number;
  appearanceCount: number;
  screenTimeSeconds: number;                 // Estimated based on frame interval
}

/**
 * Result of cross-frame tracking analysis
 */
export interface PersonTrackingResult {
  tracks: PersonTrack[];
  uniquePerformerCount: number;
  trackingConfidence: number;                // Overall confidence in tracking accuracy
}
