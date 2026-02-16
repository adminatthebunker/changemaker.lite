import { db, schema } from '../../db/index.js';
import { eq } from 'drizzle-orm';
// Email functions are now handled by the notification service
import { notifyDigestCompleted, notifyDigestFailed } from '../notification.js';
import type {
  DigestConfig,
  FrameAnalysis,
  TranscriptSegment,
  DigestTag,
  ClipSuggestion,
  AdCutSpec,
  ProgressCallback,
  VideoDigest,
} from './types.js';
import type { DigestStageResults, FrameStageResults, StageResult } from '../../db/schema.js';
import { DEFAULT_DIGEST_CONFIG } from './types.js';
import {
  extractFrames,
  extractAudio,
  getVideoDuration,
  cleanupTempDir,
  ensureTempDir,
  persistFrames,
  initLogFile,
  appendToLog,
} from './frameExtractor.js';
import { notifyDigestSubscribers, appendDigestLog } from '../../routes/digests.js';
import { transcribeAudioSafe, checkWhisperHealth } from './transcriber.js';
import { dirname, basename, join } from 'path';
import { mapDigestTags } from '../tagMapper.js';
import { selectedClipsToDbFormat } from '../clipSelector.js';
import { detectScenes } from '../sceneDetection.js';
import { ensureContainersRunning, type AIServiceName } from '../containerManager.js';
import { cropFace, ensureFaceCropsDir } from '../faceCropper.js';
import { findMatchingPerformer } from '../faceSimilarity.js';

// New segment pipeline (v2)
import {
  executeSegmentPipeline,
  type SegmentPipelineConfig,
  type PipelineCallbacks,
  type PipelineStage,
  DEFAULT_PIPELINE_CONFIG,
} from './segmentPipeline.js';

export { checkWhisperHealth };
export {
  executeSegmentPipeline,
  type SegmentPipelineConfig,
  type PipelineCallbacks,
  type PipelineStage,
  DEFAULT_PIPELINE_CONFIG,
};

/**
 * Execute digest using the segment pipeline.
 *
 * Pipeline stages:
 * - Scene detection (TransNetV2/PySceneDetect)
 * - JoyTag timeline analysis (every 3s)
 * - Face detection
 * - Whisper transcription
 * - Segment generation (4 types: scene, tag_change, vocal, fixed_interval)
 * - Auto-sequence building with scoring
 *
 * @param digestId - The digest ID to process
 * @param onProgress - Progress callback for job tracking
 * @param jobId - The job ID for cancellation support
 */
export async function executeDigestWithMode(
  digestId: number,
  onProgress: ProgressCallback,
  jobId: number = 0
): Promise<void> {
  // Track start time for runtime calculation
  const startTime = Date.now();

  // Get the digest record
  const digest = await db.query.videoDigests.findFirst({
    where: eq(schema.videoDigests.id, digestId),
  });

  if (!digest) {
    throw new Error(`Digest ${digestId} not found`);
  }

  // Get the video
  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, digest.videoId),
  });

  if (!video) {
    throw new Error(`Video ${digest.videoId} not found`);
  }

  // Build pipeline callbacks from progress callback
  const callbacks: PipelineCallbacks = {
    onProgress: (progress, message) => {
      onProgress({ stage: 'analyzing', percent: progress, message: message || '' });
    },
    onLog: (message) => {
      console.log(`[Digest] ${message}`);
    },
    onStageChange: (stage, progress) => {
      // Map pipeline stages to ProgressCallback stages
      let progressStage: 'extracting' | 'analyzing' | 'transcribing' | 'synthesizing' | 'completed' | 'failed';
      switch (stage) {
        case 'scene_detection':
        case 'extracting':
          progressStage = 'extracting';
          break;
        case 'analyzing':
        case 'face_detection':
          progressStage = 'analyzing';
          break;
        case 'transcribing':
          progressStage = 'transcribing';
          break;
        case 'segmenting':
        case 'synthesizing':
          progressStage = 'synthesizing';
          break;
        case 'completed':
          progressStage = 'completed';
          break;
        case 'failed':
        case 'cancelled':
          progressStage = 'failed';
          break;
        default:
          progressStage = 'analyzing';
      }
      onProgress({ stage: progressStage, percent: progress, message: `Stage: ${stage}` });
    },
  };

  // Execute the segment pipeline
  const result = await executeSegmentPipeline(
    digestId,
    digest.videoId,
    video.path,
    jobId || digest.jobId || 0,
    {}, // Use default config
    callbacks
  );

  if (!result.success) {
    throw new Error(result.error || 'Pipeline failed');
  }

  // Send admin email notifications
  const runtimeMs = Date.now() - startTime;
  try {
    await sendDigestAdminNotifications(digestId, video, 'completed', {
      tagCount: result.uniqueTagCount,
      clipCount: result.sequenceClipCount,
      runtimeMs,
    });
  } catch (notifyErr) {
    console.warn('[Digest] Failed to send completion notifications:', notifyErr);
  }
}

// Note: Old executeDigest function removed - now using executeSegmentPipeline via executeDigestWithMode

/**
 * Send notifications to admin users when a digest completes or fails.
 * Uses the unified notification system which handles both in-app notifications
 * and email delivery (respecting user preferences and quiet hours).
 */
async function sendDigestAdminNotifications(
  digestId: number,
  video: { id: number; filename: string },
  status: 'completed' | 'failed',
  details: { tagCount?: number; clipCount?: number; error?: string; runtimeMs?: number }
): Promise<void> {
  // Get admin user IDs for unified notifications
  const adminUsers = await db.query.users.findMany({
    where: eq(schema.users.role, 'admin'),
    columns: { id: true },
  });

  if (adminUsers.length === 0) return;

  // Send unified notifications to all admins (handles email + in-app)
  for (const admin of adminUsers) {
    try {
      if (status === 'completed') {
        await notifyDigestCompleted(
          admin.id,
          digestId,
          video.filename,
          details.tagCount || 0,
          details.clipCount || 0,
          details.runtimeMs
        );
      } else {
        await notifyDigestFailed(
          admin.id,
          digestId,
          video.filename,
          details.error || 'Unknown error',
          details.runtimeMs
        );
      }
    } catch (notifyErr) {
      console.warn(`[Digest] Failed to create notification for admin ${admin.id}:`, notifyErr);
    }
  }
}

/**
 * Generate an ad video from an ad cut spec (placeholder for future implementation)
 */
export async function generateAdFromSpec(
  videoId: number,
  adCutSpec: AdCutSpec,
  onProgress: ProgressCallback
): Promise<string> {
  // Get the video
  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, videoId),
  });

  if (!video) {
    throw new Error(`Video ${videoId} not found`);
  }

  onProgress({ stage: 'extracting', percent: 10, message: 'Preparing ad generation...' });

  // Build ffmpeg filter complex for concatenating clips
  const clips = adCutSpec.clips.sort((a, b) => a.order - b.order);

  if (clips.length === 0) {
    throw new Error('No clips in ad cut spec');
  }

  // TODO: Implement actual video generation using ffmpeg
  // This would:
  // 1. Extract each clip segment from the source video
  // 2. Concatenate them with transitions
  // 3. Output to a new file

  const outputPath = `/media/playback/ads/${basename(video.filename, '.mp4')}_ad.mp4`;

  console.log(`[Digest] Ad generation not yet implemented. Would output to: ${outputPath}`);
  console.log(`[Digest] Ad spec: ${clips.length} clips, ${adCutSpec.totalDuration}s total`);

  onProgress({ stage: 'completed', percent: 100, message: 'Ad generation complete (placeholder)' });

  return outputPath;
}

/**
 * Extract and save faces from digest frame analyses to the performer_faces table.
 * Also generates face crop images for the UI.
 *
 * @param digestId - The digest ID
 * @param frameAnalyses - Array of frame analyses with face detection data
 * @param framesPath - Path to the persisted frames directory
 * @param sourceVideo - Path to the source video
 * @param frameInterval - Interval between frames in seconds
 */
export async function saveFacesFromDigest(
  digestId: number,
  frameAnalyses: FrameAnalysis[],
  framesPath: string,
  sourceVideo: string,
  frameInterval: number
): Promise<{ savedCount: number; errorCount: number }> {
  console.log(`[Digest] Extracting faces from ${frameAnalyses.length} frames for digest ${digestId}`);

  // Ensure face crops directory exists
  await ensureFaceCropsDir();

  let savedCount = 0;
  let errorCount = 0;

  // Process each frame
  for (let frameIndex = 0; frameIndex < frameAnalyses.length; frameIndex++) {
    const analysis = frameAnalyses[frameIndex];
    const faces = analysis.faceDetection?.faces;

    if (!faces || faces.length === 0) continue;

    // Construct frame path (format: frame_0001.jpg)
    const frameNumber = String(frameIndex + 1).padStart(4, '0');
    const framePath = join(framesPath, `frame_${frameNumber}.jpg`);
    const timestamp = frameIndex * frameInterval;

    // Process each face in the frame
    for (let faceIndex = 0; faceIndex < faces.length; faceIndex++) {
      const face = faces[faceIndex];

      try {
        // Generate face crop image
        const cropResult = await cropFace({
          sourcePath: framePath,
          bbox: face.bbox,
          digestId,
          frameIndex,
          faceIndex,
        });

        if (!cropResult.success) {
          console.warn(`[Digest] Failed to crop face ${faceIndex} from frame ${frameIndex}: ${cropResult.error}`);
          errorCount++;
          continue;
        }

        // Get the embedding from face data (now stored during analysis)
        const faceEmbedding: number[] = face.embedding || [];

        // Try to find a matching performer (when embeddings are available)
        let performerId: number | null = null;
        let matchConfidence: number | null = null;

        if (faceEmbedding.length > 0) {
          const match = await findMatchingPerformer(faceEmbedding);
          if (match) {
            performerId = match.performerId;
            matchConfidence = match.similarity;
            console.log(`[Digest] Face matched to performer ${match.performerName} with ${(match.similarity * 100).toFixed(1)}% confidence`);
          }
        }

        // Insert face record into database
        await db.insert(schema.performerFaces).values({
          performerId,
          faceEmbedding: faceEmbedding.length > 0 ? faceEmbedding : [0], // Placeholder if no embedding
          gender: face.gender,
          age: face.age,
          detectionScore: face.detScore,
          bbox: face.bbox,
          faceCropPath: cropResult.cropPath,
          sourceFrame: framePath,
          sourceVideo,
          sourceDigestId: digestId,
          frameTimestamp: timestamp,
          frameIndex,
          facesInFrame: faces.length, // Track how many faces were in this frame
          status: performerId ? 'assigned' : 'pending', // Auto-assign status if matched
          matchConfidence,
          isVerified: false,
        });

        savedCount++;
      } catch (err) {
        console.error(`[Digest] Error saving face ${faceIndex} from frame ${frameIndex}:`, err);
        errorCount++;
      }
    }
  }

  console.log(`[Digest] Face extraction complete: ${savedCount} saved, ${errorCount} errors`);
  return { savedCount, errorCount };
}
