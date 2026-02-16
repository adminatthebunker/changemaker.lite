/**
 * Segment Generator Service
 *
 * Generates video segments using four different strategies:
 * 1. Scene-based: Between each detected scene cut
 * 2. Tag variation: When position/activity/performer changes
 * 3. Vocal moments: From transcript (climax, dirty talk, dialogue)
 * 4. Fixed intervals: Every 30 seconds
 *
 * All segments are stored in the videoSegments table for Abstract UI display.
 */

import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import type {
  SegmentType,
  VocalCategory,
  NewVideoSegment,
} from '../db/schema.js';
import type {
  TagTimelineResult,
  TagChangePoint,
  VocalMoment,
  SegmentAnalysisResult,
} from './segmentAnalyzer.js';
import { STRICT_CLIMAX_TAGS } from './digest/joytagMappings.js';

// Configuration
export interface SegmentGeneratorConfig {
  /** Minimum segment duration in seconds (default: 5) */
  minSegmentDuration: number;
  /** Maximum segment duration in seconds (default: 120) */
  maxSegmentDuration: number;
  /** Fixed interval length in seconds (default: 30) */
  fixedIntervalLength: number;
  /** Merge adjacent segments shorter than this (default: 10) */
  mergeThreshold: number;
}

export const DEFAULT_SEGMENT_GENERATOR_CONFIG: SegmentGeneratorConfig = {
  minSegmentDuration: 5,
  maxSegmentDuration: 120,
  fixedIntervalLength: 30,
  mergeThreshold: 10,
};

export interface GeneratedSegment {
  id?: number;
  segmentType: SegmentType;
  startTime: number;
  endTime: number;
  duration: number;
  tags: string[];
  transcriptSnippet?: string;
  vocalCategory?: VocalCategory;
  positionChange?: string;
  dominantPosition?: string;
  interestScore: number;
  hasEyeContact: boolean;
  hasFullSentence: boolean;
  isClimaxMoment: boolean;
  keyframePath?: string;
  keyframeTimestamp?: number;
  // Sequence inclusion fields
  isIncluded?: boolean;
  sequenceOrder?: number | null;
  isHook?: boolean;
}

/**
 * Check for strict climax evidence in timeline entries.
 * Only returns true if actual ejaculation/cum tags are detected with sufficient confidence.
 * Uses STRICT_CLIMAX_TAGS which excludes expression-only tags like ahegao, rolling_eyes, etc.
 */
function hasStrictClimaxEvidence(
  timelineEntries: TagTimelineResult[],
  minConfidence: number = 0.5
): boolean {
  for (const entry of timelineEntries) {
    for (const tag of entry.tags) {
      if (STRICT_CLIMAX_TAGS.has(tag.tag) && tag.confidence >= minConfidence) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Check if transcript text contains explicit climax indicators.
 * Matches phrases like "i'm cumming", "i'm close", "gonna cum", etc.
 */
function isExplicitClimaxTranscript(text: string): boolean {
  const lowerText = text.toLowerCase();
  const explicitPhrases = [
    // Active climax
    'cumming', "i'm cumming", 'im cumming',
    "i'm coming", 'im coming', 'coming now',
    // Imminent climax
    "i'm close", 'im close', 'i am close',
    'gonna cum', 'going to cum', 'about to cum',
    // Climax direction
    'cum inside', 'fill me up', 'cum for me',
  ];
  return explicitPhrases.some(phrase => lowerText.includes(phrase));
}

/**
 * Generate scene-based segments from scene cuts
 */
export function generateSceneSegments(
  sceneCuts: number[],
  videoDuration: number,
  timeline: TagTimelineResult[],
  config: SegmentGeneratorConfig = DEFAULT_SEGMENT_GENERATOR_CONFIG
): GeneratedSegment[] {
  const segments: GeneratedSegment[] = [];

  // Ensure we have start and end boundaries
  const cuts = [...sceneCuts];
  if (cuts[0] !== 0) cuts.unshift(0);
  if (cuts[cuts.length - 1] < videoDuration - 1) cuts.push(videoDuration);

  for (let i = 0; i < cuts.length - 1; i++) {
    const startTime = cuts[i];
    const endTime = cuts[i + 1];
    const duration = endTime - startTime;

    // Skip segments that are too short or too long
    if (duration < config.minSegmentDuration || duration > config.maxSegmentDuration) {
      continue;
    }

    // Find timeline entries in this range
    const timelineInRange = timeline.filter(t =>
      t.timestamp >= startTime && t.timestamp < endTime
    );

    // Aggregate tags from timeline entries
    const tagCounts = new Map<string, number>();
    let hasEyeContact = false;
    let hasDialogue = false;
    let maxIntensity = 0;
    let keyframePath: string | undefined;
    let keyframeTimestamp: number | undefined;
    let dominantPosition: string | undefined;

    for (const entry of timelineInRange) {
      for (const tag of entry.tags) {
        tagCounts.set(tag.tag, (tagCounts.get(tag.tag) || 0) + tag.confidence);
      }
      if (entry.hasEyeContact) hasEyeContact = true;
      if (entry.hasDialogue) hasDialogue = true;
      if (entry.intensity > maxIntensity) {
        maxIntensity = entry.intensity;
        keyframePath = entry.framePath;
        keyframeTimestamp = entry.timestamp;
      }
      if (entry.dominantPosition) {
        dominantPosition = entry.dominantPosition;
      }
    }

    // Get top tags
    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag]) => tag.replace(/_/g, ' '));

    // Calculate interest score
    const interestScore = calculateInterestScore({
      intensity: maxIntensity,
      hasEyeContact,
      hasDialogue,
      tagCount: topTags.length,
    });

    segments.push({
      segmentType: 'scene',
      startTime,
      endTime,
      duration,
      tags: topTags,
      dominantPosition,
      interestScore,
      hasEyeContact,
      hasFullSentence: hasDialogue,
      // Use strict climax detection - require actual visual evidence
      isClimaxMoment: hasStrictClimaxEvidence(timelineInRange),
      keyframePath,
      keyframeTimestamp,
    });
  }

  return segments;
}

/**
 * Generate tag variation segments from tag changes
 */
export function generateTagChangeSegments(
  tagChanges: TagChangePoint[],
  timeline: TagTimelineResult[],
  videoDuration: number,
  config: SegmentGeneratorConfig = DEFAULT_SEGMENT_GENERATOR_CONFIG
): GeneratedSegment[] {
  const segments: GeneratedSegment[] = [];

  if (tagChanges.length === 0) return segments;

  // Filter to position and activity changes only
  const significantChanges = tagChanges.filter(c =>
    c.changeType === 'position' || c.changeType === 'activity'
  );

  if (significantChanges.length === 0) return segments;

  // Add boundaries
  const timestamps = [0, ...significantChanges.map(c => c.timestamp), videoDuration];

  for (let i = 0; i < timestamps.length - 1; i++) {
    const startTime = timestamps[i];
    const endTime = timestamps[i + 1];
    const duration = endTime - startTime;

    // Skip segments that are too short
    if (duration < config.minSegmentDuration) {
      continue;
    }

    // Find the change that starts this segment
    const change = significantChanges.find(c => Math.abs(c.timestamp - startTime) < 1);

    // Find timeline entries in this range
    const timelineInRange = timeline.filter(t =>
      t.timestamp >= startTime && t.timestamp < endTime
    );

    // Aggregate data from timeline
    const tagCounts = new Map<string, number>();
    let hasEyeContact = false;
    let hasDialogue = false;
    let maxIntensity = 0;
    let keyframePath: string | undefined;
    let keyframeTimestamp: number | undefined;
    let dominantPosition: string | undefined;

    for (const entry of timelineInRange) {
      for (const tag of entry.tags) {
        tagCounts.set(tag.tag, (tagCounts.get(tag.tag) || 0) + tag.confidence);
      }
      if (entry.hasEyeContact) hasEyeContact = true;
      if (entry.hasDialogue) hasDialogue = true;
      if (entry.intensity > maxIntensity) {
        maxIntensity = entry.intensity;
        keyframePath = entry.framePath;
        keyframeTimestamp = entry.timestamp;
      }
      if (entry.dominantPosition) {
        dominantPosition = entry.dominantPosition;
      }
    }

    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag]) => tag.replace(/_/g, ' '));

    // Create position change label
    let positionChange: string | undefined;
    if (change && i > 0) {
      positionChange = `${change.fromValue} → ${change.toValue}`;
    }

    const interestScore = calculateInterestScore({
      intensity: maxIntensity,
      hasEyeContact,
      hasDialogue,
      tagCount: topTags.length,
      isNewPosition: !!change,
    });

    segments.push({
      segmentType: 'tag_change',
      startTime,
      endTime,
      duration,
      tags: topTags,
      positionChange,
      dominantPosition: dominantPosition || (change?.toValue as string),
      interestScore,
      hasEyeContact,
      hasFullSentence: hasDialogue,
      // Use strict climax detection - require actual visual evidence
      isClimaxMoment: hasStrictClimaxEvidence(timelineInRange),
      keyframePath,
      keyframeTimestamp,
    });
  }

  return segments;
}

/**
 * Generate vocal moment segments from transcript analysis
 */
export function generateVocalSegments(
  vocalMoments: VocalMoment[],
  timeline: TagTimelineResult[],
  config: SegmentGeneratorConfig = DEFAULT_SEGMENT_GENERATOR_CONFIG
): GeneratedSegment[] {
  const segments: GeneratedSegment[] = [];

  for (const moment of vocalMoments) {
    const duration = moment.endTime - moment.startTime;

    // Skip segments that are too short
    if (duration < config.minSegmentDuration) {
      continue;
    }

    // Find timeline entries in this range
    const timelineInRange = timeline.filter(t =>
      t.timestamp >= moment.startTime && t.timestamp < moment.endTime
    );

    // Aggregate data
    const tagCounts = new Map<string, number>();
    let hasEyeContact = false;
    let maxIntensity = 0;
    let keyframePath: string | undefined;
    let keyframeTimestamp: number | undefined;
    let dominantPosition: string | undefined;

    for (const entry of timelineInRange) {
      for (const tag of entry.tags) {
        tagCounts.set(tag.tag, (tagCounts.get(tag.tag) || 0) + tag.confidence);
      }
      if (entry.hasEyeContact) hasEyeContact = true;
      if (entry.intensity > maxIntensity) {
        maxIntensity = entry.intensity;
        keyframePath = entry.framePath;
        keyframeTimestamp = entry.timestamp;
      }
      if (entry.dominantPosition) {
        dominantPosition = entry.dominantPosition;
      }
    }

    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag]) => tag.replace(/_/g, ' '));

    // Higher base score for climax moments
    let baseScore = 5;
    if (moment.category === 'climax') baseScore = 9;
    else if (moment.category === 'dirty_talk') baseScore = 7;
    else if (moment.category === 'interview') baseScore = 6;
    else if (moment.category === 'dialogue') baseScore = 5;

    const interestScore = calculateInterestScore({
      intensity: Math.max(baseScore, maxIntensity),
      hasEyeContact,
      hasDialogue: true,
      tagCount: topTags.length,
      isClimaxMoment: moment.category === 'climax',
    });

    // Check for full sentences
    const hasFullSentence = moment.text.length > 20 && /[.!?]$/.test(moment.text.trim());

    // Stricter climax detection: require both category AND explicit transcript phrases
    // OR visual evidence from JoyTag
    const hasExplicitTranscript = moment.category === 'climax' && isExplicitClimaxTranscript(moment.text);
    const hasVisualEvidence = hasStrictClimaxEvidence(timelineInRange);

    segments.push({
      segmentType: 'vocal',
      startTime: moment.startTime,
      endTime: moment.endTime,
      duration,
      tags: topTags,
      transcriptSnippet: moment.text.slice(0, 500),  // Limit length
      vocalCategory: moment.category,
      dominantPosition,
      interestScore,
      hasEyeContact,
      hasFullSentence,
      // Use strict detection: explicit transcript OR visual evidence
      isClimaxMoment: hasExplicitTranscript || hasVisualEvidence,
      keyframePath,
      keyframeTimestamp,
    });
  }

  return segments;
}

/**
 * Generate fixed interval segments (every 30 seconds)
 */
export function generateFixedIntervalSegments(
  videoDuration: number,
  timeline: TagTimelineResult[],
  config: SegmentGeneratorConfig = DEFAULT_SEGMENT_GENERATOR_CONFIG
): GeneratedSegment[] {
  const segments: GeneratedSegment[] = [];
  const intervalLength = config.fixedIntervalLength;

  for (let startTime = 0; startTime < videoDuration; startTime += intervalLength) {
    const endTime = Math.min(startTime + intervalLength, videoDuration);
    const duration = endTime - startTime;

    // Skip final segment if too short
    if (duration < config.minSegmentDuration) {
      continue;
    }

    // Find timeline entries in this range
    const timelineInRange = timeline.filter(t =>
      t.timestamp >= startTime && t.timestamp < endTime
    );

    // Aggregate data
    const tagCounts = new Map<string, number>();
    let hasEyeContact = false;
    let hasDialogue = false;
    let maxIntensity = 0;
    let keyframePath: string | undefined;
    let keyframeTimestamp: number | undefined;
    let dominantPosition: string | undefined;

    for (const entry of timelineInRange) {
      for (const tag of entry.tags) {
        tagCounts.set(tag.tag, (tagCounts.get(tag.tag) || 0) + tag.confidence);
      }
      if (entry.hasEyeContact) hasEyeContact = true;
      if (entry.hasDialogue) hasDialogue = true;
      if (entry.intensity > maxIntensity) {
        maxIntensity = entry.intensity;
        keyframePath = entry.framePath;
        keyframeTimestamp = entry.timestamp;
      }
      if (entry.dominantPosition) {
        dominantPosition = entry.dominantPosition;
      }
    }

    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag]) => tag.replace(/_/g, ' '));

    const interestScore = calculateInterestScore({
      intensity: maxIntensity,
      hasEyeContact,
      hasDialogue,
      tagCount: topTags.length,
    });

    segments.push({
      segmentType: 'fixed_interval',
      startTime,
      endTime,
      duration,
      tags: topTags,
      dominantPosition,
      interestScore,
      hasEyeContact,
      hasFullSentence: hasDialogue,
      // Use strict climax detection - require actual visual evidence
      isClimaxMoment: hasStrictClimaxEvidence(timelineInRange),
      keyframePath,
      keyframeTimestamp,
    });
  }

  return segments;
}

/**
 * Calculate interest score for a segment.
 * Scoring weights are boosted to prioritize eye contact and climax moments.
 */
function calculateInterestScore(params: {
  intensity: number;
  hasEyeContact: boolean;
  hasDialogue: boolean;
  tagCount: number;
  isNewPosition?: boolean;
  isClimaxMoment?: boolean;
}): number {
  let score = params.intensity * 10;  // Base: 0-100

  // Boosted weights for priority content
  if (params.hasEyeContact) score += 70;      // Increased from 35 (2x)
  if (params.hasDialogue) score += 15;
  if (params.isNewPosition) score += 50;      // Increased from 30 (~1.7x)
  if (params.isClimaxMoment) score += 120;    // Increased from 60 (2x)

  // Tag diversity bonus
  score += Math.min(params.tagCount * 2, 20);

  return Math.min(score, 300);  // Increased cap from 200
}

/**
 * Store segments in database
 */
export async function storeSegments(
  digestId: number,
  videoId: number,
  segments: GeneratedSegment[]
): Promise<number[]> {
  console.log(`[SegmentGenerator] Storing ${segments.length} segments for digest ${digestId}`);

  // Delete existing segments for this digest
  await db.delete(schema.videoSegments).where(eq(schema.videoSegments.digestId, digestId));

  const insertedIds: number[] = [];

  for (const segment of segments) {
    const result = await db.insert(schema.videoSegments).values({
      digestId,
      videoId,
      segmentType: segment.segmentType,
      startTime: segment.startTime,
      endTime: segment.endTime,
      duration: segment.duration,
      tags: segment.tags,
      transcriptSnippet: segment.transcriptSnippet,
      vocalCategory: segment.vocalCategory,
      positionChange: segment.positionChange,
      dominantPosition: segment.dominantPosition,
      interestScore: segment.interestScore,
      hasEyeContact: segment.hasEyeContact,
      hasFullSentence: segment.hasFullSentence,
      isClimaxMoment: segment.isClimaxMoment,
      keyframePath: segment.keyframePath,
      keyframeTimestamp: segment.keyframeTimestamp,
    }).returning({ id: schema.videoSegments.id });

    insertedIds.push(result[0].id);
  }

  console.log(`[SegmentGenerator] Stored ${insertedIds.length} segments`);
  return insertedIds;
}

/**
 * Load segments from database
 */
export async function loadSegments(
  digestId: number,
  segmentType?: SegmentType
): Promise<GeneratedSegment[]> {
  let query = db
    .select()
    .from(schema.videoSegments)
    .where(eq(schema.videoSegments.digestId, digestId));

  if (segmentType) {
    query = db
      .select()
      .from(schema.videoSegments)
      .where(
        and(
          eq(schema.videoSegments.digestId, digestId),
          eq(schema.videoSegments.segmentType, segmentType)
        )
      );
  }

  const rows = await query.orderBy(schema.videoSegments.startTime);

  return rows.map(r => ({
    id: r.id,
    segmentType: r.segmentType as SegmentType,
    startTime: r.startTime,
    endTime: r.endTime,
    duration: r.duration,
    tags: r.tags as string[] || [],
    transcriptSnippet: r.transcriptSnippet ?? undefined,
    vocalCategory: r.vocalCategory as VocalCategory | undefined,
    positionChange: r.positionChange ?? undefined,
    dominantPosition: r.dominantPosition ?? undefined,
    interestScore: r.interestScore ?? 0,
    hasEyeContact: r.hasEyeContact ?? false,
    hasFullSentence: r.hasFullSentence ?? false,
    isClimaxMoment: r.isClimaxMoment ?? false,
    keyframePath: r.keyframePath ?? undefined,
    keyframeTimestamp: r.keyframeTimestamp ?? undefined,
    isIncluded: r.isIncluded ?? false,
    sequenceOrder: r.sequenceOrder ?? null,
    isHook: r.isHook ?? false,
  }));
}

/**
 * Full segment generation pipeline
 */
export interface SegmentGenerationResult {
  sceneSegments: GeneratedSegment[];
  tagChangeSegments: GeneratedSegment[];
  vocalSegments: GeneratedSegment[];
  fixedIntervalSegments: GeneratedSegment[];
  totalSegments: number;
}

export async function generateAllSegments(
  digestId: number,
  videoId: number,
  analysisResult: SegmentAnalysisResult,
  sceneCuts: number[],
  config: SegmentGeneratorConfig = DEFAULT_SEGMENT_GENERATOR_CONFIG,
  onProgress?: (type: string, count: number) => void
): Promise<SegmentGenerationResult> {
  console.log(`[SegmentGenerator] Generating segments for digest ${digestId}`);

  const { timeline, tagChanges, vocalMoments, duration } = analysisResult;

  // Generate all segment types
  const sceneSegments = generateSceneSegments(sceneCuts, duration, timeline, config);
  onProgress?.('scene', sceneSegments.length);

  const tagChangeSegments = generateTagChangeSegments(tagChanges, timeline, duration, config);
  onProgress?.('tag_change', tagChangeSegments.length);

  const vocalSegments = generateVocalSegments(vocalMoments, timeline, config);
  onProgress?.('vocal', vocalSegments.length);

  const fixedIntervalSegments = generateFixedIntervalSegments(duration, timeline, config);
  onProgress?.('fixed_interval', fixedIntervalSegments.length);

  // Combine all segments
  const allSegments = [
    ...sceneSegments,
    ...tagChangeSegments,
    ...vocalSegments,
    ...fixedIntervalSegments,
  ];

  // Store in database
  await storeSegments(digestId, videoId, allSegments);

  console.log(`[SegmentGenerator] Generated ${allSegments.length} total segments`);

  return {
    sceneSegments,
    tagChangeSegments,
    vocalSegments,
    fixedIntervalSegments,
    totalSegments: allSegments.length,
  };
}

/**
 * Get segment counts by type for a digest
 */
export async function getSegmentCounts(digestId: number): Promise<Record<SegmentType, number>> {
  const segments = await db
    .select({
      segmentType: schema.videoSegments.segmentType,
    })
    .from(schema.videoSegments)
    .where(eq(schema.videoSegments.digestId, digestId));

  const counts: Record<SegmentType, number> = {
    scene: 0,
    tag_change: 0,
    vocal: 0,
    fixed_interval: 0,
  };

  for (const segment of segments) {
    const type = segment.segmentType as SegmentType;
    counts[type]++;
  }

  return counts;
}
