/**
 * Segment Pipeline Service
 *
 * New digest pipeline that replaces the old multi-stage LLM approach.
 * Uses segment-based analysis with sequential container management for VRAM efficiency.
 *
 * Pipeline stages:
 * 1. scene_detection - TransNetV2/PySceneDetect for scene boundaries
 * 2. extracting - FFmpeg frame extraction at 3s intervals
 * 3. analyzing - JoyTag batch analysis for tag timeline
 * 4. face_detection - InsightFace for performer tracking (optional)
 * 5. transcribing - Whisper for audio transcription
 * 6. segmenting - Generate all segment types from analysis data
 * 7. synthesizing - Auto-build sequence with scoring
 *
 * Key features:
 * - Sequential container lifecycle to minimize VRAM usage
 * - Job cancellation support at stage boundaries
 * - SSE events for real-time progress tracking
 * - Graceful degradation for optional services
 */

import { db, schema } from '../../db/index.js';
import { eq, and, isNull } from 'drizzle-orm';
import { notifyDigestSubscribers, appendDigestLog } from '../../routes/digests.js';
import { ensureContainerRunning, stopContainer, type AIServiceName } from '../containerManager.js';
import { gpuMonitor } from '../gpuMonitor.js';
import { detectScenes, type SceneDetectionResult } from '../sceneDetection.js';
import {
  detectScenesCombined,
  DEFAULT_COMBINED_DETECTION_CONFIG,
  type CombinedSceneResult,
  type CombinedDetectionConfig,
} from '../combinedSceneDetection.js';
import {
  extractFramesForTimeline,
  analyzeFramesWithJoyTag,
  detectTagChanges,
  parseTranscriptForVocalMoments,
  storeTagTimeline,
  type TagTimelineResult,
  type TagChangePoint,
  type VocalMoment,
  DEFAULT_SEGMENT_ANALYZER_CONFIG,
  type SegmentAnalyzerConfig,
} from '../segmentAnalyzer.js';
import {
  generateAllSegments,
  getSegmentCounts,
  type SegmentGeneratorConfig,
  DEFAULT_SEGMENT_GENERATOR_CONFIG,
} from '../segmentGenerator.js';
import {
  buildAutoSequence,
  applyAutoSequence,
  DEFAULT_AUTO_SEQUENCE_CONFIG,
  type AutoSequenceConfig,
} from '../autoSequenceBuilder.js';
import { transcribeAudioSafe, type TranscriptionResult } from './transcriber.js';
import { extractAudio, getVideoDuration, cleanupTempDir, ensureTempDir, initLogFile, appendToLog } from './frameExtractor.js';
import { cropFace, ensureFaceCropsDir } from '../faceCropper.js';
import {
  findMatchingPerformer,
  findMatchingPerformerEnhanced,
  MIN_DETECTION_SCORE_FOR_MATCHING,
} from '../faceSimilarity.js';
import {
  linkPerformerNamesToFaces,
  parsePerformerNames,
  getOrCreatePerformerFromFilename,
  inferGenderFromName,
  type DetectedFaceInfo,
  type PerformerLinkResult,
} from '../performerNameLinker.js';
import { updatePerformerCentroid } from '../performerCentroidManager.js';
import type { TranscriptSegment, DigestTag } from '../../db/schema.js';
import { join, dirname } from 'path';
import { mapDigestTags } from '../tagMapper.js';
import {
  isSceneReleaseFormat,
  isUnparseableFilename,
  parseWithContext,
  type ParseContext,
  type ExtractedTranscriptName,
} from '../sceneReleaseParser.js';
import {
  isTesseractAvailable,
  filterTextHeavyFrames,
  extractTextFromFrame,
  extractPerformerNamesFromOcr,
  classifyTextType,
  storeOcrResults,
  DEFAULT_OCR_CONFIG,
  type OcrConfig,
  type OcrFrameResult,
} from '../ocrExtractor.js';
import { isPornDBConfigured, enrichVideoFromPornDB } from '../porndbService.js';

// Pipeline status types
export type PipelineStage =
  | 'pending'
  | 'scene_detection'
  | 'extracting'
  | 'analyzing'
  | 'ocr_extraction'
  | 'face_detection'
  | 'transcribing'
  | 'segmenting'
  | 'synthesizing'
  | 'intelligent_parsing'
  | 'metadata_enrichment'
  | 'completed'
  | 'failed'
  | 'cancelled';

// Pipeline configuration
export interface SegmentPipelineConfig {
  /** Frame extraction interval in seconds (default: 3) */
  frameInterval: number;
  /** Enable face detection (default: true) */
  enableFaceDetection: boolean;
  /** Enable transcription (default: true) */
  enableTranscription: boolean;
  /** Stop containers after use to free VRAM (default: true) */
  stopContainersAfterUse: boolean;
  /** Enable combined scene detection (TransNetV2 + PySceneDetect + CLIP) */
  enableCombinedSceneDetection: boolean;
  /** Combined scene detection config */
  combinedDetectionConfig: Partial<CombinedDetectionConfig>;
  /** Segment analyzer config */
  analyzerConfig: SegmentAnalyzerConfig;
  /** Segment generator config */
  generatorConfig: SegmentGeneratorConfig;
  /** Auto sequence config */
  sequenceConfig: AutoSequenceConfig;
  /** Enable OCR text extraction from text-heavy frames (default: true) */
  enableOcr: boolean;
  /** OCR configuration */
  ocrConfig: OcrConfig;
  /** Enable PornDB metadata enrichment (default: auto-detect from API key) */
  enablePorndbEnrichment: boolean;
}

export const DEFAULT_PIPELINE_CONFIG: SegmentPipelineConfig = {
  frameInterval: 3,
  enableFaceDetection: true,
  enableTranscription: true,
  stopContainersAfterUse: true,
  enableCombinedSceneDetection: process.env.ENABLE_COMBINED_SCENE_DETECTION !== 'false',
  combinedDetectionConfig: {},
  analyzerConfig: DEFAULT_SEGMENT_ANALYZER_CONFIG,
  generatorConfig: DEFAULT_SEGMENT_GENERATOR_CONFIG,
  sequenceConfig: DEFAULT_AUTO_SEQUENCE_CONFIG,
  enableOcr: true,
  ocrConfig: DEFAULT_OCR_CONFIG,
  enablePorndbEnrichment: isPornDBConfigured(),
};

// Pipeline callbacks for progress/SSE events
export interface PipelineCallbacks {
  onProgress: (progress: number, message?: string) => void;
  onLog: (message: string) => void;
  onStageChange: (stage: PipelineStage, progress: number) => void;
  onContainerStarting?: (container: string) => void;
  onContainerReady?: (container: string, startupTimeMs: number) => void;
  onContainerStopped?: (container: string) => void;
  onVramSnapshot?: (vramUsed: number, vramTotal: number, vramFree: number) => void;
  onSceneDetectionComplete?: (sceneCount: number, cuts: number[]) => void;
  onCombinedSceneDetectionComplete?: (result: CombinedSceneResult) => void;
  onFramesReady?: (frameCount: number) => void;
  onTagTimelineProgress?: (processed: number, total: number) => void;
  onTagTimelineComplete?: (totalFrames: number) => void;
  onFacesDetected?: (count: number) => void;
  onSegmentsComplete?: (counts: Record<string, number>) => void;
  onSequenceBuilt?: (clipCount: number, hookSegmentId: number | null) => void;
}

// Job check function type
type JobCancelledChecker = () => Promise<boolean>;

/**
 * Pipeline result
 */
export interface SegmentPipelineResult {
  success: boolean;
  sceneCount: number;
  frameCount: number;
  tagTimelineCount: number;
  uniqueTagCount: number;
  segmentCount: number;
  sequenceClipCount: number;
  faceCount: number;
  transcriptSegmentCount: number;
  error?: string;
}

/**
 * Main segment pipeline executor
 */
export async function executeSegmentPipeline(
  digestId: number,
  videoId: number,
  videoPath: string,
  jobId: number,
  config: Partial<SegmentPipelineConfig> = {},
  callbacks: PipelineCallbacks
): Promise<SegmentPipelineResult> {
  const cfg: SegmentPipelineConfig = { ...DEFAULT_PIPELINE_CONFIG, ...config };

  // Result tracking
  const result: SegmentPipelineResult = {
    success: false,
    sceneCount: 0,
    frameCount: 0,
    tagTimelineCount: 0,
    uniqueTagCount: 0,
    segmentCount: 0,
    sequenceClipCount: 0,
    faceCount: 0,
    transcriptSegmentCount: 0,
  };

  let audioDir: string | null = null;
  let frameDir: string | null = null;
  let linkResults: PerformerLinkResult[] | null = null;

  // Track started containers for cleanup on error
  const startedContainers = new Set<AIServiceName>();

  // Initialize log file for this digest
  await initLogFile(digestId);

  // Job cancellation checker
  const checkCancelled: JobCancelledChecker = async () => {
    const job = await db.query.jobs.findFirst({
      where: eq(schema.jobs.id, jobId),
      columns: { status: true },
    });
    return job?.status === 'cancelled';
  };

  // Helper to log and notify (also persists to disk log file)
  const log = (message: string) => {
    console.log(`[SegmentPipeline] ${message}`);
    callbacks.onLog(message);
    appendDigestLog(digestId, message);
    // Persist to disk file for post-run debugging (fire-and-forget)
    appendToLog(digestId, message).catch(err => console.error('[Log] File write failed:', err));
  };

  // Helper to update stage
  const setStage = async (stage: PipelineStage, progress: number) => {
    await updateDigestStatus(digestId, stage, progress);
    callbacks.onStageChange(stage, progress);
    notifyDigestSubscribers(digestId, { type: 'status', status: stage, progress });
  };

  // Helper to ensure container and log
  const ensureContainer = async (serviceName: AIServiceName): Promise<boolean> => {
    log(`Starting ${serviceName} container...`);
    callbacks.onContainerStarting?.(serviceName);
    notifyDigestSubscribers(digestId, { type: 'container_starting', container: serviceName });

    const startTime = Date.now();
    const result = await ensureContainerRunning(serviceName);

    if (result.success) {
      startedContainers.add(serviceName);
      const elapsed = Date.now() - startTime;
      log(`${serviceName} ready (${elapsed}ms)`);
      callbacks.onContainerReady?.(serviceName, elapsed);
      notifyDigestSubscribers(digestId, {
        type: 'container_ready',
        container: serviceName,
        startupTime: elapsed,
      });
      return true;
    } else {
      log(`${serviceName} failed: ${result.error}`);
      return false;
    }
  };

  // Helper to stop container and log
  const stopContainerAndLog = async (serviceName: AIServiceName): Promise<void> => {
    if (!cfg.stopContainersAfterUse) return;

    log(`Stopping ${serviceName} to free VRAM...`);
    await stopContainer(serviceName);
    startedContainers.delete(serviceName);
    callbacks.onContainerStopped?.(serviceName);
    notifyDigestSubscribers(digestId, { type: 'container_stopped', container: serviceName });
  };

  // Helper to record VRAM snapshot
  const recordVram = async (stage: string): Promise<void> => {
    try {
      const status = await gpuMonitor.getStatus(true);
      log(`VRAM: ${status.vramUsedMb}/${status.vramTotalMb}MB (${status.vramFreeMb}MB free)`);
      callbacks.onVramSnapshot?.(status.vramUsedMb, status.vramTotalMb, status.vramFreeMb);
      notifyDigestSubscribers(digestId, {
        type: 'vram_snapshot',
        vramUsed: status.vramUsedMb,
        vramTotal: status.vramTotalMb,
        vramFree: status.vramFreeMb,
      });
      await gpuMonitor.recordSnapshot(undefined, undefined);
    } catch (err) {
      // Non-fatal - continue without VRAM tracking
    }
  };

  try {
    log(`Starting segment pipeline for digest ${digestId}, video ${videoId}`);
    log(`Video: ${videoPath}`);
    log(`Config: frameInterval=${cfg.frameInterval}, faceDetection=${cfg.enableFaceDetection}, transcription=${cfg.enableTranscription}`);

    await ensureTempDir();

    // Get video duration
    const duration = await getVideoDuration(videoPath);
    log(`Video duration: ${duration.toFixed(1)}s`);

    // ============================================
    // STAGE 1: Frame Extraction (first for GUI visibility)
    // ============================================
    if (await checkCancelled()) throw new Error('Job cancelled');
    await setStage('extracting', 5);

    log(`Extracting frames every ${cfg.frameInterval}s...`);
    callbacks.onProgress(5, 'Extracting frames...');

    const { framePaths, timestamps, frameDir: extractedFrameDir } = await extractFramesForTimeline(
      videoPath,
      digestId,
      cfg.frameInterval
    );
    frameDir = extractedFrameDir;
    result.frameCount = framePaths.length;

    log(`Extracted ${framePaths.length} frames`);
    callbacks.onFramesReady?.(framePaths.length);
    notifyDigestSubscribers(digestId, { type: 'frames_ready', frameCount: framePaths.length });

    // Extract audio in parallel (for transcription later)
    let audioPath: string | null = null;
    if (cfg.enableTranscription) {
      log('Extracting audio...');
      try {
        const audioResult = await extractAudio(videoPath);
        audioPath = audioResult.audioPath;
        audioDir = audioResult.audioDir;
        const fs = await import('fs/promises');
        const audioStats = await fs.stat(audioResult.audioPath);
        log(`Audio extraction complete: ${(audioStats.size / 1024 / 1024).toFixed(1)} MB`);
      } catch (err) {
        log(`Audio extraction failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // ============================================
    // STAGE 2: Scene Detection (Combined: TransNetV2 + PySceneDetect + CLIP)
    // ============================================
    if (await checkCancelled()) throw new Error('Job cancelled');
    await setStage('scene_detection', 15);

    let sceneCuts: number[] = [];
    let combinedResult: CombinedSceneResult | null = null;

    try {
      if (cfg.enableCombinedSceneDetection) {
        // Use combined multi-detector scene detection
        log('Running combined scene detection (TransNetV2 + PySceneDetect + CLIP)...');

        const combinedConfig = {
          ...cfg.combinedDetectionConfig,
          stopContainersAfterUse: cfg.stopContainersAfterUse,
        };

        combinedResult = await detectScenesCombined(
          videoId,
          videoPath,
          combinedConfig,
          {
            onDetectorStart: (detector) => {
              log(`Starting ${detector} detector...`);
              callbacks.onContainerStarting?.(detector);
            },
            onDetectorComplete: (detector, cuts, timeMs) => {
              log(`${detector}: ${cuts.length} cuts in ${timeMs}ms`);
            },
            onDetectorError: (detector, error) => {
              log(`${detector} failed: ${error}`);
            },
            onMergeStart: (totalCuts) => {
              log(`Merging ${totalCuts} cuts from all detectors...`);
            },
            onMergeComplete: (mergedCuts) => {
              log(`Merged to ${mergedCuts.length} unique cuts`);
            },
          },
          duration
        );

        if (combinedResult) {
          sceneCuts = combinedResult.mergedCuts;
          result.sceneCount = combinedResult.sceneCount;

          // Log detector breakdown
          const availableDetectors = combinedResult.detectorResults.filter(r => r.available);
          const detectorSummary = availableDetectors
            .map(r => `${r.detector}: ${r.cuts.length}`)
            .join(', ');
          log(`Combined detection complete: ${combinedResult.sceneCount} scenes from ${availableDetectors.length} detectors (${detectorSummary})`);
          log(`Merge strategy: ${combinedResult.mergeStrategy}, tolerance: ${combinedResult.toleranceSeconds}s`);

          callbacks.onSceneDetectionComplete?.(combinedResult.sceneCount, sceneCuts);
          callbacks.onCombinedSceneDetectionComplete?.(combinedResult);
          notifyDigestSubscribers(digestId, {
            type: 'scene_detection_complete',
            sceneCount: combinedResult.sceneCount,
            cuts: sceneCuts,
            detectorResults: combinedResult.detectorResults.map(r => ({
              detector: r.detector,
              cutCount: r.cuts.length,
              available: r.available,
            })),
            mergeStrategy: combinedResult.mergeStrategy,
          });
        }
      } else {
        // Fallback to single-detector mode (PySceneDetect only)
        log('Using PySceneDetect for scene detection (combined detection disabled)...');
        const sceneResult = await detectScenes(videoId, videoPath, false, duration);

        if (sceneResult) {
          sceneCuts = sceneResult.cuts;
          result.sceneCount = sceneResult.sceneCount;
          log(`Scene detection complete: ${sceneResult.sceneCount} scenes, ${sceneCuts.length} cuts${sceneResult.cached ? ' (cached)' : ''}`);
          callbacks.onSceneDetectionComplete?.(sceneResult.sceneCount, sceneCuts);
          notifyDigestSubscribers(digestId, {
            type: 'scene_detection_complete',
            sceneCount: sceneResult.sceneCount,
            cuts: sceneCuts,
          });
        }
      }

      if (sceneCuts.length === 0) {
        log('Scene detection unavailable, using fixed intervals only');
      }
    } catch (err) {
      log(`Scene detection failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
    }

    await recordVram('scene_detection');

    // ============================================
    // STAGE 3: JoyTag Timeline Analysis
    // ============================================
    if (await checkCancelled()) throw new Error('Job cancelled');
    await setStage('analyzing', 25);

    log('Starting JoyTag timeline analysis...');
    callbacks.onProgress(25, 'Analyzing frames with JoyTag...');

    let timeline: TagTimelineResult[] = [];

    if (await ensureContainer('joytag')) {
      try {
        timeline = await analyzeFramesWithJoyTag(framePaths, timestamps, cfg.analyzerConfig);
        result.tagTimelineCount = timeline.length;
        log(`JoyTag analysis complete: ${timeline.length} frames analyzed`);

        // Store timeline in database
        await storeTagTimeline(digestId, videoId, timeline);

        // Aggregate unique tags from timeline for tag review system
        const tagAggregation = new Map<string, { category: string; value: string; totalConfidence: number; count: number; frames: number[] }>();

        for (let frameIdx = 0; frameIdx < timeline.length; frameIdx++) {
          const entry = timeline[frameIdx];
          for (const tag of entry.tags) {
            const key = `${tag.category || 'uncategorized'}:${tag.tag}`;
            const existing = tagAggregation.get(key);
            if (existing) {
              existing.totalConfidence += tag.confidence;
              existing.count++;
              if (existing.frames.length < 5) existing.frames.push(frameIdx);
            } else {
              tagAggregation.set(key, {
                category: tag.category || 'uncategorized',
                value: tag.tag,
                totalConfidence: tag.confidence,
                count: 1,
                frames: [frameIdx],
              });
            }
          }
        }

        // Convert aggregated tags to DigestTag format and call mapDigestTags
        const digestTags: DigestTag[] = Array.from(tagAggregation.values()).map(agg => ({
          category: agg.category,
          value: agg.value,
          confidence: agg.totalConfidence / agg.count, // Average confidence (0-1 scale)
          evidence: agg.frames.map(f => `frame_${f}`),
          source: 'joytag' as const,
        }));

        result.uniqueTagCount = digestTags.length;

        if (digestTags.length > 0) {
          log(`Mapping ${digestTags.length} unique tags for review...`);
          try {
            const mappingResults = await mapDigestTags(digestId, videoId, digestTags);
            const linked = mappingResults.filter(r => r.action === 'linked').length;
            const suggested = mappingResults.filter(r => r.action === 'suggested').length;
            log(`Tag mapping complete: ${linked} auto-linked, ${suggested} pending review`);
          } catch (mapErr) {
            log(`Tag mapping failed (non-fatal): ${mapErr instanceof Error ? mapErr.message : String(mapErr)}`);
          }
        }

        callbacks.onTagTimelineComplete?.(timeline.length);
        notifyDigestSubscribers(digestId, {
          type: 'tag_timeline_complete',
          totalFrames: timeline.length,
        });
      } catch (err) {
        log(`JoyTag analysis failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      await stopContainerAndLog('joytag');
    } else {
      log('JoyTag unavailable, skipping tag timeline');
    }

    await recordVram('analyzing');

    // ============================================
    // STAGE 3.5: OCR Text Extraction (CPU only, optional)
    // ============================================
    let ocrResults: OcrFrameResult[] = [];

    if (cfg.enableOcr && timeline.length > 0) {
      if (await checkCancelled()) throw new Error('Job cancelled');
      await setStage('ocr_extraction', 38);

      const tesseractReady = await isTesseractAvailable();
      if (tesseractReady) {
        const textFrames = filterTextHeavyFrames(timeline, cfg.ocrConfig);
        if (textFrames.length > 0) {
          log(`Found ${textFrames.length} text-heavy frames for OCR`);
          callbacks.onProgress(38, `Running OCR on ${textFrames.length} frames...`);

          for (const frame of textFrames) {
            try {
              const result = await extractTextFromFrame(frame.framePath, cfg.ocrConfig.minOcrConfidence);
              if (result && result.text.trim().length > 0) {
                const textType = classifyTextType(result.text);
                ocrResults.push({
                  frameIndex: frame.frameIndex,
                  timestamp: frame.timestamp,
                  framePath: frame.framePath,
                  text: result.text,
                  confidence: result.confidence,
                  textType,
                });
                log(`OCR [${frame.frameIndex}]: "${result.text.substring(0, 80)}${result.text.length > 80 ? '...' : ''}" (${textType}, conf=${result.confidence.toFixed(0)})`);
              }
            } catch (err) {
              // Non-fatal - continue with other frames
            }
          }

          if (ocrResults.length > 0) {
            await storeOcrResults(digestId, videoId, ocrResults);
            log(`OCR complete: ${ocrResults.length}/${textFrames.length} frames yielded text`);
          } else {
            log('OCR complete: no readable text found');
          }
        } else {
          log('No text-heavy frames detected in JoyTag timeline, skipping OCR');
        }
      } else {
        log('Tesseract not available, skipping OCR stage');
      }
    }

    // ============================================
    // STAGE 4: Face Detection (Optional)
    // ============================================
    if (cfg.enableFaceDetection && framePaths.length > 0) {
      if (await checkCancelled()) throw new Error('Job cancelled');
      await setStage('face_detection', 45);

      log('Starting face detection...');
      callbacks.onProgress(45, 'Detecting faces...');

      // Fetch video's performer field for name-based face linking
      const video = await db.query.videos.findFirst({
        where: eq(schema.videos.id, videoId),
        columns: { performer: true },
      });
      const performerHint = video?.performer || null;
      if (performerHint) {
        log(`Performer hint from filename: ${performerHint}`);
      }

      if (await ensureContainer('face-recognition')) {
        try {
          const faceDetectionResult = await detectFacesInFrames(
            digestId,
            videoId,
            framePaths,
            timestamps,
            videoPath,
            cfg.frameInterval,
            performerHint,
            log
          );
          result.faceCount = faceDetectionResult.faceCount;
          linkResults = faceDetectionResult.linkResults;
          log(`Face detection complete: ${faceDetectionResult.faceCount} faces detected`);
          callbacks.onFacesDetected?.(faceDetectionResult.faceCount);
          notifyDigestSubscribers(digestId, { type: 'faces_detected', count: faceDetectionResult.faceCount });
        } catch (err) {
          log(`Face detection failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
        }
        await stopContainerAndLog('face-recognition');
      } else {
        log('Face recognition unavailable, skipping face detection');
      }

      await recordVram('face_detection');
    }

    // ============================================
    // STAGE 5: Transcription
    // ============================================
    let transcript: TranscriptSegment[] = [];

    if (cfg.enableTranscription && audioPath) {
      if (await checkCancelled()) throw new Error('Job cancelled');
      await setStage('transcribing', 55);

      log('Starting audio transcription...');
      callbacks.onProgress(55, 'Transcribing audio...');

      if (await ensureContainer('whisper')) {
        try {
          const transcriptionResult = await transcribeAudioSafe(audioPath);
          transcript = transcriptionResult.segments;
          result.transcriptSegmentCount = transcript.length;

          if (transcript.length === 0) {
            log(`WARNING: Transcription returned 0 segments${transcriptionResult.error ? ': ' + transcriptionResult.error : ' - check whisper container logs'}`);
          } else {
            log(`Transcription complete: ${transcript.length} segments`);
          }

          // Save transcript to digest
          await db.update(schema.videoDigests)
            .set({ transcript })
            .where(eq(schema.videoDigests.id, digestId));
        } catch (err) {
          log(`Transcription failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
        }
        await stopContainerAndLog('whisper');
      } else {
        log('Whisper unavailable, skipping transcription');
      }

      await recordVram('transcribing');
    }

    // ============================================
    // STAGE 6: Segment Generation (CPU only)
    // ============================================
    if (await checkCancelled()) throw new Error('Job cancelled');
    await setStage('segmenting', 70);

    log('Generating segments from analysis data...');
    callbacks.onProgress(70, 'Generating segments...');

    // Detect tag changes from timeline
    const tagChanges = detectTagChanges(timeline, cfg.analyzerConfig);
    log(`Detected ${tagChanges.length} tag changes`);

    // Parse transcript for vocal moments
    const vocalMoments = parseTranscriptForVocalMoments(transcript, cfg.analyzerConfig);
    log(`Detected ${vocalMoments.length} vocal moments`);

    // Generate all segment types
    const segmentResult = await generateAllSegments(
      digestId,
      videoId,
      {
        timeline,
        tagChanges,
        vocalMoments,
        frameCount: framePaths.length,
        duration,
      },
      sceneCuts,
      cfg.generatorConfig,
      (type, count) => log(`Generated ${count} ${type} segments`)
    );

    result.segmentCount = segmentResult.totalSegments;
    log(`Segment generation complete: ${segmentResult.totalSegments} total segments`);

    const segmentCounts = await getSegmentCounts(digestId);
    callbacks.onSegmentsComplete?.(segmentCounts);
    notifyDigestSubscribers(digestId, {
      type: 'segments_complete',
      counts: segmentCounts,
    });

    // ============================================
    // STAGE 7: Auto-Sequence Building (CPU only)
    // ============================================
    if (await checkCancelled()) throw new Error('Job cancelled');
    await setStage('synthesizing', 85);

    log('Building auto-sequence...');
    callbacks.onProgress(85, 'Building sequence...');

    const sequenceResult = await buildAutoSequence(digestId, sceneCuts, duration, cfg.sequenceConfig);
    await applyAutoSequence(digestId, sequenceResult);

    result.sequenceClipCount = sequenceResult.clipCount;
    log(`Sequence built: ${sequenceResult.clipCount} clips, ${sequenceResult.totalDuration.toFixed(1)}s total`);

    const hookSegmentId = sequenceResult.hook?.segmentId ?? null;
    callbacks.onSequenceBuilt?.(sequenceResult.clipCount, hookSegmentId);
    notifyDigestSubscribers(digestId, {
      type: 'sequence_built',
      clipCount: sequenceResult.clipCount,
      hookSegmentId,
    });

    // ============================================
    // STAGE 8: Intelligent Filename Parsing (LLM Fallback)
    // ============================================
    // Only use LLM if standard parsing couldn't extract meaningful info
    if (await checkCancelled()) throw new Error('Job cancelled');
    await setStage('intelligent_parsing', 92);

    log('Checking filename parsing...');
    callbacks.onProgress(92, 'Analyzing filename...');

    // Fetch full video data
    const videoData = await db.query.videos.findFirst({
      where: eq(schema.videos.id, videoId),
      columns: { filename: true, studio: true, performer: true, title: true, path: true },
    });

    if (videoData) {
      const currentStudio = videoData.studio;
      const currentPerformer = videoData.performer;
      const currentTitle = videoData.title;

      // Check if standard parsing worked
      const needsLLMParsing = !currentStudio || !currentPerformer ||
        isUnparseableFilename(videoData.filename);

      // Get performer names from current data
      const parsedNames = currentPerformer ? parsePerformerNames(currentPerformer) : [];

      if (needsLLMParsing) {
        log('Standard parsing insufficient - attempting LLM-assisted parsing...');

        // Gather context from digest processing
        const context: ParseContext = {
          filename: videoData.filename,
          // From JoyTag timeline - extract unique tags
          joytagTags: timeline?.flatMap(e => e.tags.map(t => t.tag)).slice(0, 100) || [],
          // From transcript - convert to text
          transcript: transcript.length > 0
            ? transcript.map(s => s.text).join(' ').substring(0, 1000)
            : null,
          // Timestamped transcript for name extraction
          timestampedTranscript: transcript.length > 0 ? transcript : undefined,
          // From face detection - matched performers
          detectedPerformers: linkResults
            ?.filter(r => r.performerId !== null)
            .map(r => r.performerName) || [],
          // From centroid matches (captured during face detection)
          centroidMatches: [],  // Would need to track this separately
          // From OCR text extraction
          ocrText: ocrResults.length > 0 ? ocrResults.map(r => r.text) : undefined,
          ocrPerformerNames: ocrResults.length > 0 ? extractPerformerNamesFromOcr(ocrResults.map(r => r.text)) : undefined,
        };

        log(`Context: ${context.detectedPerformers.length} detected performers, ` +
            `${context.joytagTags.length} JoyTag tags, ` +
            `transcript: ${context.transcript ? 'yes' : 'no'}, ` +
            `OCR texts: ${context.ocrText?.length ?? 0}, OCR names: ${context.ocrPerformerNames?.length ?? 0}`);

        const parseResult = await parseWithContext(videoData.filename, context, {
          digestId,
          unloadModelAfter: true,
        });

        if (parseResult.success && parseResult.parsed) {
          log(`LLM parsed: studio=${parseResult.parsed.studio || 'unknown'}, ` +
              `performers=${parseResult.parsed.performers.join(', ') || 'none'}`);

          // Update video record with parsed data
          const updates: Partial<typeof schema.videos.$inferSelect> = {};
          if (parseResult.parsed.studio && !currentStudio) {
            updates.studio = parseResult.parsed.studio;
          }
          if (parseResult.parsed.performers.length > 0 && !currentPerformer) {
            updates.performer = parseResult.parsed.performers.join(', ');
          }
          if (parseResult.parsed.title && !currentTitle) {
            updates.title = parseResult.parsed.title;
          }

          if (Object.keys(updates).length > 0) {
            await db.update(schema.videos)
              .set(updates)
              .where(eq(schema.videos.id, videoId));
            log(`Updated video record with parsed data`);
          }

          // Create discrepancies for LLM-parsed performers
          await createDiscrepanciesFromParsing(
            parseResult.parsed.performers,
            linkResults,
            { videoId, digestId, method: 'llm' },
            log
          );

          // Link transcript names to unassigned faces
          const extractedNames = parseResult.parsed.extractedNames;
          let transcriptLinkResult: { linkedCount: number; updatedPerformerIds: number[]; skippedNames: string[] } | null = null;
          if (extractedNames && extractedNames.length > 0) {
            log(`Transcript name extraction: ${extractedNames.length} names found`);
            transcriptLinkResult = await linkTranscriptNamesToFaces(digestId, extractedNames, log);
            if (transcriptLinkResult.linkedCount > 0) {
              log(`Linked ${transcriptLinkResult.linkedCount} transcript names to faces`);
              // Update centroids for newly linked performers
              for (const perfId of transcriptLinkResult.updatedPerformerIds) {
                try {
                  await updatePerformerCentroid(perfId);
                  log(`Updated centroid for performer ${perfId}`);
                } catch (err) {
                  log(`Failed to update centroid for performer ${perfId}: ${err instanceof Error ? err.message : String(err)}`);
                }
              }
            }
            if (transcriptLinkResult.skippedNames.length > 0) {
              log(`Skipped transcript names (no matching faces): ${transcriptLinkResult.skippedNames.join(', ')}`);
            }
          }

          notifyDigestSubscribers(digestId, {
            type: 'filename_parsed',
            method: 'llm',
            studio: parseResult.parsed.studio,
            performers: parseResult.parsed.performers,
            transcriptNames: extractedNames?.map(n => n.name) || [],
          });
        } else {
          log('LLM parsing failed or returned no results');
        }
      } else {
        log('Standard parsing successful - skipping LLM');

        // Still create discrepancies if parsed performers don't match faces
        if (parsedNames.length > 0) {
          await createDiscrepanciesFromParsing(
            parsedNames,
            linkResults,
            { videoId, digestId, method: isSceneReleaseFormat(videoData.filename) ? 'scene_release' : 'standard' },
            log
          );
        }

        notifyDigestSubscribers(digestId, {
          type: 'filename_parsed',
          method: 'regex',
          studio: currentStudio,
          performers: parsedNames,
        });
      }
    }

    // ============================================
    // STAGE: METADATA ENRICHMENT (PornDB lookup)
    // ============================================
    if (cfg.enablePorndbEnrichment && isPornDBConfigured()) {
      if (await checkCancelled()) throw new Error('Job cancelled');
      await setStage('metadata_enrichment', 95);
      log('Attempting PornDB metadata enrichment...');
      callbacks.onProgress(95, 'Looking up on PornDB...');

      try {
        const enrichResult = await enrichVideoFromPornDB(videoId, digestId, log);
        if (enrichResult.matched) {
          log(`PornDB match: ${enrichResult.siteName} - ${enrichResult.performers.join(', ')} (confidence: ${enrichResult.confidence})`);
          notifyDigestSubscribers(digestId, {
            type: 'porndb_enrichment',
            matched: true,
            siteName: enrichResult.siteName,
            performers: enrichResult.performers,
            confidence: enrichResult.confidence,
          });
        } else {
          log('No PornDB match found');
        }
      } catch (err) {
        log(`PornDB enrichment failed (non-blocking): ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // ============================================
    // COMPLETION
    // ============================================
    if (await checkCancelled()) throw new Error('Job cancelled');
    await setStage('completed', 100);

    // Update digest with final counts
    await db.update(schema.videoDigests)
      .set({
        status: 'completed',
        progress: 100,
        pipelineVersion: 'v2',
        segmentCount: result.segmentCount,
        tagTimelineCount: result.tagTimelineCount,
        sceneCount: result.sceneCount,
        completedAt: new Date(),
      })
      .where(eq(schema.videoDigests.id, digestId));

    result.success = true;
    log(`Pipeline completed successfully!`);
    log(`Summary: ${result.sceneCount} scenes, ${result.frameCount} frames, ${result.tagTimelineCount} timeline entries, ${result.segmentCount} segments, ${result.sequenceClipCount} sequence clips`);

    callbacks.onProgress(100, 'Pipeline complete!');

    return result;

  } catch (err) {
    // CLEANUP: Stop any containers that were started but not stopped
    if (startedContainers.size > 0) {
      log(`Cleaning up ${startedContainers.size} container(s) after error...`);
      for (const container of startedContainers) {
        try {
          log(`Stopping ${container}...`);
          await stopContainer(container);
        } catch (stopErr) {
          log(`Failed to stop ${container}: ${stopErr instanceof Error ? stopErr.message : String(stopErr)}`);
        }
      }
      startedContainers.clear();
    }

    const errorMessage = err instanceof Error ? err.message : String(err);
    result.error = errorMessage;

    if (errorMessage === 'Job cancelled') {
      log('Pipeline cancelled by user');
      await updateDigestStatus(digestId, 'cancelled', 0);
      notifyDigestSubscribers(digestId, { type: 'status', status: 'cancelled', progress: 0 });
    } else {
      log(`Pipeline failed: ${errorMessage}`);
      console.error('[SegmentPipeline] Error:', err);
      await db.update(schema.videoDigests)
        .set({
          status: 'failed',
          error: errorMessage,
          completedAt: new Date(),
        })
        .where(eq(schema.videoDigests.id, digestId));
      notifyDigestSubscribers(digestId, { type: 'status', status: 'failed', progress: 0 });
    }

    callbacks.onStageChange('failed', 0);

    return result;

  } finally {
    // Cleanup temp files
    // NOTE: Frames are stored permanently in digest_frames/ for viewing in the GUI
    // Only clean up audio temp files (which are in a separate temp directory)
    if (audioDir) {
      try {
        await cleanupTempDir(audioDir);
      } catch (err) {
        console.warn('[SegmentPipeline] Failed to cleanup audio dir:', err);
      }
    }
  }
}

/**
 * Update digest status in database
 */
async function updateDigestStatus(
  digestId: number,
  status: PipelineStage,
  progress: number
): Promise<void> {
  const updates: Record<string, unknown> = { status, progress };

  if (status !== 'pending' && status !== 'completed' && status !== 'failed' && status !== 'cancelled') {
    updates.startedAt = new Date();
  }

  await db.update(schema.videoDigests)
    .set(updates)
    .where(eq(schema.videoDigests.id, digestId));
}

/**
 * Intermediate structure to hold detected face data before saving
 */
interface CollectedFace {
  embedding: number[];
  gender: 0 | 1;
  age: number;
  detectionScore: number;
  bbox: [number, number, number, number];
  cropPath: string;
  framePath: string;
  timestamp: number;
  frameIndex: number;
  faceIndex: number;
  facesInFrame: number;
}

/**
 * Detect faces in frames and save to database.
 * If performerHint is provided, attempts to link faces to performers based on filename parsing.
 */
async function detectFacesInFrames(
  digestId: number,
  videoId: number,
  framePaths: string[],
  timestamps: number[],
  videoPath: string,
  frameInterval: number,
  performerHint?: string | null,
  log: (message: string) => void = console.log
): Promise<{ faceCount: number; linkResults: PerformerLinkResult[] | null }> {
  const FACE_RECOGNITION_URL = process.env.FACE_RECOGNITION_URL || 'http://face-recognition:5001';

  await ensureFaceCropsDir();

  // Collect all faces first (needed for performer name linking)
  const collectedFaces: CollectedFace[] = [];

  // Process frames in batches
  const BATCH_SIZE = 10;
  for (let i = 0; i < framePaths.length; i += BATCH_SIZE) {
    const batch = framePaths.slice(i, i + BATCH_SIZE);
    const batchTimestamps = timestamps.slice(i, i + BATCH_SIZE);

    for (let j = 0; j < batch.length; j++) {
      const framePath = batch[j];
      const timestamp = batchTimestamps[j];
      const frameIndex = i + j;

      try {
        // Call face recognition API with base64 encoded image
        const fs = await import('fs/promises');
        const imageBuffer = await fs.readFile(framePath);
        const imageBase64 = imageBuffer.toString('base64');

        const response = await fetch(`${FACE_RECOGNITION_URL}/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_base64: imageBase64 }),
          signal: AbortSignal.timeout(30000), // 30 second timeout per frame
        });

        if (!response.ok) {
          log(`Face detection failed for frame ${frameIndex}: ${response.status} ${response.statusText}`);
          continue;
        }

        const data = await response.json() as {
          faces: Array<{
            bbox: number[];
            embedding: number[];
            gender: number;  // 0=female, 1=male
            age: number;
            det_score: number;
          }>;
        };

        if (!data.faces || data.faces.length === 0) continue;

        // Process each face - collect for later processing
        for (let faceIndex = 0; faceIndex < data.faces.length; faceIndex++) {
          const face = data.faces[faceIndex];

          try {
            // Generate face crop
            const bbox = face.bbox as [number, number, number, number];
            const cropResult = await cropFace({
              sourcePath: framePath,
              bbox,
              digestId,
              frameIndex,
              faceIndex,
            });

            if (!cropResult.success) continue;

            // Collect face data
            collectedFaces.push({
              embedding: face.embedding || [0],
              gender: face.gender as 0 | 1,
              age: face.age,
              detectionScore: face.det_score,
              bbox,
              cropPath: cropResult.cropPath,
              framePath,
              timestamp,
              frameIndex,
              faceIndex,
              facesInFrame: data.faces.length,
            });
          } catch (err) {
            // Non-fatal - continue with other faces
          }
        }
      } catch (err) {
        // Non-fatal - continue with other frames
      }
    }
  }

  log(`Face collection complete: ${collectedFaces.length} faces from ${framePaths.length} frames`);

  if (collectedFaces.length === 0) {
    return { faceCount: 0, linkResults: null };
  }

  // Try performer name linking if we have a hint
  let linkResults: PerformerLinkResult[] | null = null;
  if (performerHint) {
    log(`Starting performer name linking for hint: ${performerHint}`);
    try {
      // Convert to DetectedFaceInfo format
      const faceInfos: DetectedFaceInfo[] = collectedFaces.map(f => ({
        embedding: f.embedding,
        gender: f.gender,
        age: f.age,
        detectionScore: f.detectionScore,
        frameIndex: f.frameIndex,
        faceIndex: f.faceIndex,
        bbox: f.bbox,
        cropPath: f.cropPath,
        framePath: f.framePath,
        timestamp: f.timestamp,
      }));

      linkResults = await linkPerformerNamesToFaces(performerHint, faceInfos);

      if (linkResults) {
        const linkedCount = linkResults.filter(r => r.performerId !== null).length;
        log(`Performer linking: ${linkedCount}/${collectedFaces.length} faces linked from filename`);
      }
    } catch (err) {
      log(`Performer name linking failed: ${err instanceof Error ? err.message : String(err)}`);
      // Continue with centroid matching as fallback
    }
  }

  // Save all collected faces
  log(`Starting face save loop for ${collectedFaces.length} faces`);
  let savedCount = 0;
  for (const face of collectedFaces) {
    try {
      let performerId: number | null = null;
      let performerName: string | null = null;
      let matchConfidence: number | null = null;
      let status: 'assigned' | 'pending' = 'pending';

      // Check if we have a link result for this face
      const linkResult = linkResults?.find(
        r => r.frameIndex === face.frameIndex && r.faceIndex === face.faceIndex
      );

      if (linkResult && linkResult.performerId !== null) {
        // Use the linked performer
        performerId = linkResult.performerId;
        performerName = linkResult.performerName;
        matchConfidence = linkResult.matchConfidence;
        status = linkResult.needsReview ? 'pending' : 'assigned';
      } else if (!linkResults) {
        // No performer hint - fall back to centroid matching
        if (
          face.embedding &&
          face.embedding.length > 0 &&
          (face.detectionScore === undefined || face.detectionScore >= MIN_DETECTION_SCORE_FOR_MATCHING)
        ) {
          const match = await findMatchingPerformerEnhanced({
            embedding: face.embedding,
            gender: face.gender,
            age: face.age,
            detectionScore: face.detectionScore,
          });
          if (match) {
            performerId = match.performerId;
            matchConfidence = match.similarity;
            status = 'assigned';
          }
        }
      }
      // If linkResults exists but no match for this face, leave as pending (no centroid fallback)
      // This is intentional - if we tried filename linking, respect that decision

      // Save to database
      await db.insert(schema.performerFaces).values({
        performerId,
        performerName,  // Store for audit trail
        faceEmbedding: face.embedding,
        gender: face.gender,
        age: face.age,
        detectionScore: face.detectionScore,
        bbox: face.bbox,
        faceCropPath: face.cropPath,
        sourceFrame: face.framePath,
        sourceVideo: videoPath,
        sourceDigestId: digestId,
        frameTimestamp: face.timestamp,
        frameIndex: face.frameIndex,
        facesInFrame: face.facesInFrame,
        status,
        matchConfidence,
        isVerified: false,
      });

      savedCount++;
      // Log progress periodically
      if (savedCount % 10 === 0 || savedCount === collectedFaces.length) {
        log(`Face save progress: ${savedCount}/${collectedFaces.length}`);
      }
    } catch (err) {
      // Non-fatal - log error and continue with other faces
      log(`Failed to save face ${face.frameIndex}_${face.faceIndex}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  log(`Face saving complete: ${savedCount}/${collectedFaces.length} faces saved`);
  return { faceCount: savedCount, linkResults };
}

/**
 * Create discrepancy records when parsed performers don't match face detection
 */
async function createDiscrepanciesFromParsing(
  parsedPerformers: string[],
  linkResults: PerformerLinkResult[] | null,
  meta: { videoId: number; digestId: number; method: string },
  log: (msg: string) => void
): Promise<void> {
  if (!parsedPerformers.length) return;

  let discrepancyCount = 0;

  for (const name of parsedPerformers) {
    // Find if this performer name was linked to a face
    const linkedResult = linkResults?.find(r =>
      r.performerName?.toLowerCase() === name.toLowerCase()
    );

    if (!linkedResult) {
      // Parsed name has no matching face
      try {
        await db.insert(schema.performerDiscrepancies).values({
          videoId: meta.videoId,
          digestId: meta.digestId,
          parsedPerformerName: name,
          parsedMethod: meta.method,
          discrepancyType: 'no_face_match',
          status: 'pending',
        });
        discrepancyCount++;
        log(`DISCREPANCY: No face match for parsed performer "${name}"`);
      } catch (err) {
        // Ignore duplicate discrepancies
      }
    } else if (linkedResult.needsReview || (linkedResult.matchConfidence !== null && linkedResult.matchConfidence < 0.7)) {
      // Low confidence match
      try {
        await db.insert(schema.performerDiscrepancies).values({
          videoId: meta.videoId,
          digestId: meta.digestId,
          parsedPerformerName: name,
          parsedMethod: meta.method,
          detectedPerformerId: linkedResult.performerId,
          detectedPerformerName: linkedResult.performerName,
          faceMatchConfidence: linkedResult.matchConfidence,
          discrepancyType: linkedResult.performerId ? 'low_confidence' : 'unknown_performer',
          status: 'pending',
        });
        discrepancyCount++;
        log(`DISCREPANCY: Low confidence match for "${name}" (${(linkedResult.matchConfidence || 0).toFixed(2)})`);
      } catch (err) {
        // Ignore duplicate discrepancies
      }
    }
  }

  if (discrepancyCount > 0) {
    log(`Created ${discrepancyCount} performer discrepancies for review`);
  }
}

/**
 * Link transcript-extracted names to unassigned faces within a time window.
 * Uses the name's timestamp to find nearby faces, then creates/finds the performer
 * and assigns it to the best matching face.
 */
async function linkTranscriptNamesToFaces(
  digestId: number,
  extractedNames: ExtractedTranscriptName[],
  log: (msg: string) => void
): Promise<{ linkedCount: number; updatedPerformerIds: number[]; skippedNames: string[] }> {
  const TIME_WINDOW_SECONDS = 10;
  const MATCH_CONFIDENCE = 0.6;

  // Deduplicate: keep first occurrence per unique name (case-insensitive)
  const seenNames = new Set<string>();
  const uniqueNames: ExtractedTranscriptName[] = [];
  for (const entry of extractedNames) {
    const key = entry.name.toLowerCase();
    if (!seenNames.has(key)) {
      seenNames.add(key);
      uniqueNames.push(entry);
    }
  }

  // Query unassigned faces for this digest
  const unassignedFaces = await db.query.performerFaces.findMany({
    where: and(
      eq(schema.performerFaces.sourceDigestId, digestId),
      isNull(schema.performerFaces.performerId),
      eq(schema.performerFaces.status, 'pending'),
    ),
  });

  if (unassignedFaces.length === 0) {
    log(`No unassigned faces available for transcript name linking`);
    return {
      linkedCount: 0,
      updatedPerformerIds: [],
      skippedNames: uniqueNames.map(n => n.name),
    };
  }

  log(`Found ${unassignedFaces.length} unassigned faces for transcript name linking`);

  let linkedCount = 0;
  const updatedPerformerIds: number[] = [];
  const skippedNames: string[] = [];
  const usedFaceIds = new Set<number>();

  for (const entry of uniqueNames) {
    // Find faces within the time window of this name's timestamp
    const candidateFaces = unassignedFaces.filter(f =>
      !usedFaceIds.has(f.id) &&
      f.frameTimestamp !== null &&
      Math.abs(f.frameTimestamp - entry.timestampSeconds) <= TIME_WINDOW_SECONDS
    );

    if (candidateFaces.length === 0) {
      skippedNames.push(entry.name);
      continue;
    }

    // Use gender inference to filter candidates when possible
    const genderInference = await inferGenderFromName(entry.name);
    let filteredFaces = candidateFaces;
    if (genderInference.gender !== null && genderInference.confidence !== 'low') {
      const genderFiltered = candidateFaces.filter(f => f.gender === genderInference.gender);
      // Only use gender filter if it doesn't eliminate all candidates
      if (genderFiltered.length > 0) {
        filteredFaces = genderFiltered;
      }
    }

    // Pick best face by highest detection score
    const bestFace = filteredFaces.reduce((best, face) =>
      (face.detectionScore ?? 0) > (best.detectionScore ?? 0) ? face : best
    , filteredFaces[0]);

    // Get or create the performer
    try {
      const { performerId, isNew } = await getOrCreatePerformerFromFilename(
        entry.name,
        genderInference.gender,
      );

      // Update the face record
      await db.update(schema.performerFaces)
        .set({
          performerId,
          performerName: entry.name,
          matchConfidence: MATCH_CONFIDENCE,
          status: 'pending',
          updatedAt: new Date(),
        })
        .where(eq(schema.performerFaces.id, bestFace.id));

      usedFaceIds.add(bestFace.id);
      linkedCount++;

      if (!updatedPerformerIds.includes(performerId)) {
        updatedPerformerIds.push(performerId);
      }

      log(`Linked "${entry.name}" to face ${bestFace.id} (t=${entry.timestampSeconds.toFixed(1)}s, performer=${performerId}${isNew ? ', NEW' : ''})`);
    } catch (err) {
      log(`Failed to link "${entry.name}": ${err instanceof Error ? err.message : String(err)}`);
      skippedNames.push(entry.name);
    }
  }

  return { linkedCount, updatedPerformerIds, skippedNames };
}

export default executeSegmentPipeline;
