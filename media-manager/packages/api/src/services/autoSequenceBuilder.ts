/**
 * Auto Sequence Builder Service
 *
 * Automatically builds a video sequence from segments using scoring and diversity rules.
 *
 * Scoring weights:
 * - New position: +30
 * - Scene alignment: +20
 * - Climax moment: +50
 * - Dirty talk: +25
 * - Full sentence: +15
 * - Eye contact: +35
 * - Orgasm detection: +60
 *
 * Sequence building rules:
 * - Multiple clips (2-3) per sexual act
 * - Max 3 clips of same position in a row
 * - Hook from climax moment (3-5s teaser)
 * - Chronological order (except hook first)
 * - Target duration: 2-5 minutes
 */

import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { eq, and, asc, desc } from 'drizzle-orm';
import type { SegmentType, VideoSegment } from '../db/schema.js';
import type { GeneratedSegment } from './segmentGenerator.js';
import { loadSegments } from './segmentGenerator.js';

// Configuration
export interface AutoSequenceConfig {
  /** Target compilation duration in seconds (default: 180 = 3 minutes) */
  targetDuration: number;
  /** Minimum compilation duration in seconds (default: 120 = 2 minutes) */
  minDuration: number;
  /** Maximum compilation duration in seconds (default: 300 = 5 minutes) */
  maxDuration: number;
  /** Clips per position change (default: 2) */
  clipsPerPosition: number;
  /** Maximum consecutive clips of same position (default: 3) */
  maxConsecutiveSamePosition: number;
  /** Hook duration in seconds (default: 4) */
  hookDuration: number;
  /** Minimum individual clip duration (default: 10) */
  minClipDuration: number;
  /** Maximum individual clip duration (default: 45) */
  maxClipDuration: number;
  /** Minimum coverage: at least one clip per N seconds of source (default: 180) */
  coverageInterval: number;
  /** Scoring weights */
  weights: ScoringWeights;
  /** Minimum clips for sequence (default: 3) */
  minClips: number;
  /** Maximum clips for sequence (default: 25) */
  maxClips: number;
  /** Clips per detected position change (default: 1) */
  clipsPerPositionChange: number;
  /** Extra clips for climax moments (default: 2) */
  clipsPerClimaxMoment: number;
  /** Minimum clip duration for position-change clips (default: 8) */
  minPositionClipDuration: number;
  /** Selection mode:
   * - 'phase-merge' (recommended): Merges adjacent same-position segments into phases, selects one clip per phase
   * - 'one-per-unique-position': Legacy mode that now routes to phase-merge
   * - 'one-per-phase': Chronological phase detection with climax handling
   * - 'multi-pass': Legacy 5-pass algorithm with multiple clips per position
   */
  selectionMode: 'phase-merge' | 'multi-pass' | 'one-per-phase' | 'one-per-unique-position';
  /** Use strict climax detection (visual evidence + explicit transcript only) */
  strictClimaxDetection: boolean;
}

export interface ScoringWeights {
  newPosition: number;
  sceneAlignment: number;
  climaxMoment: number;
  dirtyTalk: number;
  fullSentence: number;
  eyeContact: number;
  orgasmMoment: number;
  baseInterest: number;
}

export const DEFAULT_AUTO_SEQUENCE_CONFIG: AutoSequenceConfig = {
  targetDuration: 180,  // 3 minutes
  minDuration: 120,     // 2 minutes
  maxDuration: 300,     // 5 minutes
  clipsPerPosition: 2,
  maxConsecutiveSamePosition: 3,
  hookDuration: 4,
  minClipDuration: 15,   // Minimum 15 seconds per clip
  maxClipDuration: 60,   // Maximum 60 seconds per clip
  coverageInterval: 180,  // At least one clip per 3 minutes of source
  // New dynamic clip count settings
  minClips: 3,
  maxClips: 25,
  clipsPerPositionChange: 1,
  clipsPerClimaxMoment: 2,
  minPositionClipDuration: 15,  // Minimum 15s for position transition clips too
  weights: {
    newPosition: 50,      // Increased from 30 for position diversity
    sceneAlignment: 20,
    climaxMoment: 90,     // Increased from 50 for climax priority
    dirtyTalk: 25,
    fullSentence: 15,
    eyeContact: 70,       // Increased from 35 (2x) for eye contact priority
    orgasmMoment: 120,    // Increased from 60 (2x) for orgasm priority
    baseInterest: 10,
  },
  // Selection mode: phase-merge (recommended - merges adjacent same-position segments)
  selectionMode: 'phase-merge',
  // Use strict climax detection (actual visual evidence only)
  strictClimaxDetection: true,
};

export interface SequenceClip {
  segmentId: number;
  segment: GeneratedSegment;
  score: number;
  startTime: number;
  endTime: number;
  duration: number;
  isHook: boolean;
  sequenceOrder: number;
}

export interface AutoSequenceResult {
  hook: SequenceClip | null;
  clips: SequenceClip[];
  totalDuration: number;
  clipCount: number;
  positionCoverage: Map<string, number>;
  sourceCoverage: number;  // Percentage of source video covered
}

/**
 * Represents a distinct position phase in the video timeline.
 * The same position appearing at different times creates separate phases.
 * Example: oral -> missionary -> doggy -> missionary = 4 phases
 */
export interface PositionPhase {
  /** Unique phase index (chronological order) */
  phaseIndex: number;
  /** Position name (e.g., "missionary", "doggy style", "climax") */
  position: string;
  /** Start time of this phase in seconds */
  startTime: number;
  /** End time of this phase in seconds */
  endTime: number;
  /** Duration of this phase in seconds */
  duration: number;
  /** Segments that fall within this phase */
  segments: GeneratedSegment[];
  /** Segment IDs corresponding to segments array */
  segmentIds: number[];
  /** Is this the climax phase? */
  isClimaxPhase: boolean;
}

/**
 * Calculate score for a segment based on configuration weights
 */
export function calculateSegmentScore(
  segment: GeneratedSegment,
  previousPosition: string | null,
  sceneCuts: number[],
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): number {
  const weights = config.weights;
  let score = 0;

  // Base interest score (0-10 scaled to 0-100)
  score += (segment.interestScore / 200) * 100 * weights.baseInterest / 10;

  // Position diversity bonus
  if (segment.dominantPosition && segment.dominantPosition !== previousPosition) {
    score += weights.newPosition;
  }

  // Scene alignment bonus
  if (sceneCuts.some(cut => Math.abs(cut - segment.startTime) < 2)) {
    score += weights.sceneAlignment;
  }

  // Vocal moment bonuses
  if (segment.vocalCategory === 'climax') {
    score += weights.climaxMoment;
  } else if (segment.vocalCategory === 'dirty_talk') {
    score += weights.dirtyTalk;
  }

  // Full sentence bonus
  if (segment.hasFullSentence) {
    score += weights.fullSentence;
  }

  // Eye contact bonus
  if (segment.hasEyeContact) {
    score += weights.eyeContact;
  }

  // Orgasm/climax detection bonus
  if (segment.isClimaxMoment) {
    score += weights.orgasmMoment;
  }

  return score;
}

/**
 * Calculate dynamic clip count based on content analysis.
 * Instead of a fixed number, this calculates the target based on:
 * - Number of position changes (1 clip per change)
 * - Number of climax moments (2 clips per moment)
 * - Minimum coverage (1 clip per 2 minutes of source)
 */
export function calculateDynamicClipCount(
  segments: GeneratedSegment[],
  videoDuration: number,
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): number {
  // Count position change segments
  const positionChanges = segments.filter(s =>
    s.segmentType === 'tag_change' && s.positionChange
  ).length;

  // Count climax moments
  const climaxMoments = segments.filter(s => s.isClimaxMoment).length;

  // Count eye contact moments (bonus clips)
  const eyeContactMoments = segments.filter(s => s.hasEyeContact).length;

  // Base calculation: 1 clip per position change + extra for climax
  let targetClips = positionChanges * config.clipsPerPositionChange;
  targetClips += climaxMoments * config.clipsPerClimaxMoment;

  // Add bonus clips for eye contact (cap at 3 extra)
  targetClips += Math.min(Math.floor(eyeContactMoments / 3), 3);

  // Ensure minimum coverage (at least 1 clip per 2 minutes of source)
  const coverageMinimum = Math.ceil(videoDuration / 120);
  targetClips = Math.max(targetClips, coverageMinimum);

  // Clamp to configured range
  const finalCount = Math.max(config.minClips, Math.min(targetClips, config.maxClips));

  console.log(`[AutoSequenceBuilder] Dynamic clip count: ${finalCount} (positions: ${positionChanges}, climax: ${climaxMoments}, eye contact: ${eyeContactMoments}, coverage min: ${coverageMinimum})`);

  return finalCount;
}

/**
 * Get effective minimum duration for a segment based on its type.
 * Position change clips can be shorter to allow more granular highlights.
 */
export function getEffectiveMinDuration(
  segment: GeneratedSegment,
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): number {
  // Position change clips can be shorter (8s default)
  if (segment.segmentType === 'tag_change' && segment.positionChange) {
    return config.minPositionClipDuration;
  }
  // Eye contact clips can also be shorter
  if (segment.hasEyeContact && !segment.isClimaxMoment) {
    return Math.max(config.minPositionClipDuration, config.minClipDuration - 2);
  }
  // Default minimum
  return config.minClipDuration;
}

/**
 * Find the best hook clip from available segments
 * Hook should be from a climax moment, preferably with eye contact
 */
export function selectHookClip(
  segments: GeneratedSegment[],
  segmentIds: number[],
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): { segment: GeneratedSegment; id: number } | null {
  // Prioritize: climax moments with eye contact > climax moments > high intensity with eye contact
  const candidates = segments
    .map((seg, idx) => ({ segment: seg, id: segmentIds[idx], score: 0 }))
    .map(item => {
      let score = item.segment.interestScore;

      // Strong preference for climax moments
      if (item.segment.isClimaxMoment || item.segment.vocalCategory === 'climax') {
        score += 100;
      }

      // Eye contact bonus
      if (item.segment.hasEyeContact) {
        score += 50;
      }

      // Prefer segments from later in the video (actual climax)
      score += item.segment.startTime / 10;

      return { ...item, score };
    })
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) return null;

  return { segment: candidates[0].segment, id: candidates[0].id };
}

/**
 * Adjust segment timing for hook (3-5 second excerpt)
 */
export function createHookTiming(
  segment: GeneratedSegment,
  hookDuration: number = 4
): { startTime: number; endTime: number; duration: number } {
  const segmentMidpoint = segment.startTime + (segment.duration / 2);

  // Center the hook around the midpoint or keyframe
  const hookStart = segment.keyframeTimestamp
    ? Math.max(segment.startTime, segment.keyframeTimestamp - hookDuration / 2)
    : Math.max(segment.startTime, segmentMidpoint - hookDuration / 2);

  const hookEnd = Math.min(segment.endTime, hookStart + hookDuration);

  return {
    startTime: hookStart,
    endTime: hookEnd,
    duration: hookEnd - hookStart,
  };
}

/**
 * Detect position phases from segments.
 * Phases are chronological - same position appearing twice = two distinct phases.
 * This preserves the narrative flow of the video.
 *
 * @param segments - All generated segments sorted by start time
 * @param segmentIds - Database IDs corresponding to segments
 * @param videoDuration - Total video duration
 * @returns Array of position phases in chronological order
 */
export function detectPositionPhases(
  segments: GeneratedSegment[],
  segmentIds: number[],
  videoDuration: number
): PositionPhase[] {
  const phases: PositionPhase[] = [];

  if (segments.length === 0) return phases;

  // Create paired array and sort by start time
  const paired = segments.map((seg, idx) => ({ segment: seg, id: segmentIds[idx] }));
  paired.sort((a, b) => a.segment.startTime - b.segment.startTime);

  let currentPhase: PositionPhase | null = null;
  let phaseIndex = 0;

  for (const { segment, id } of paired) {
    const position = segment.dominantPosition || 'unknown';
    const isClimax = segment.isClimaxMoment || segment.vocalCategory === 'climax';

    // Climax always starts a new phase if not already in climax phase
    if (isClimax && currentPhase && !currentPhase.isClimaxPhase) {
      // Close current phase
      currentPhase.endTime = segment.startTime;
      currentPhase.duration = currentPhase.endTime - currentPhase.startTime;
      if (currentPhase.duration > 0) {
        phases.push(currentPhase);
      }

      // Start climax phase
      currentPhase = {
        phaseIndex: phaseIndex++,
        position: 'climax',
        startTime: segment.startTime,
        endTime: segment.endTime,
        duration: segment.endTime - segment.startTime,
        segments: [segment],
        segmentIds: [id],
        isClimaxPhase: true,
      };
      continue;
    }

    // Check if position changed (starts new phase)
    const positionChanged = currentPhase &&
      currentPhase.position !== position &&
      !currentPhase.isClimaxPhase;

    if (!currentPhase || positionChanged) {
      // Close previous phase
      if (currentPhase) {
        currentPhase.endTime = segment.startTime;
        currentPhase.duration = currentPhase.endTime - currentPhase.startTime;
        if (currentPhase.duration > 0) {
          phases.push(currentPhase);
        }
      }

      // Start new phase
      currentPhase = {
        phaseIndex: phaseIndex++,
        position,
        startTime: segment.startTime,
        endTime: segment.endTime,
        duration: 0,
        segments: [segment],
        segmentIds: [id],
        isClimaxPhase: isClimax,
      };
    } else {
      // Same phase, add segment
      currentPhase.segments.push(segment);
      currentPhase.segmentIds.push(id);
      currentPhase.endTime = Math.max(currentPhase.endTime, segment.endTime);
    }
  }

  // Close final phase
  if (currentPhase) {
    currentPhase.endTime = Math.max(currentPhase.endTime, videoDuration);
    currentPhase.duration = currentPhase.endTime - currentPhase.startTime;
    if (currentPhase.duration > 0) {
      phases.push(currentPhase);
    }
  }

  console.log(`[AutoSequenceBuilder] Detected ${phases.length} position phases:`,
    phases.map(p => `${p.position} (${p.startTime.toFixed(0)}-${p.endTime.toFixed(0)}s)`).join(' -> ')
  );

  return phases;
}

/**
 * Select the best clip from a position phase.
 * Prioritizes:
 * 1. Climax moments (for climax phase) with strict visual evidence
 * 2. Eye contact segments
 * 3. Position transition moments
 * 4. Highest interest score
 */
export function selectBestClipFromPhase(
  phase: PositionPhase,
  config: AutoSequenceConfig
): { segment: GeneratedSegment; id: number; score: number } | null {
  // Filter to segments meeting minimum duration
  const validPairs: { segment: GeneratedSegment; id: number }[] = [];
  for (let i = 0; i < phase.segments.length; i++) {
    const seg = phase.segments[i];
    const minDuration = getEffectiveMinDuration(seg, config);
    if (seg.duration >= minDuration) {
      validPairs.push({ segment: seg, id: phase.segmentIds[i] });
    }
  }

  if (validPairs.length === 0) {
    // If no segments meet min duration, take the longest one if it exists
    if (phase.segments.length > 0) {
      let bestIdx = 0;
      let maxDur = phase.segments[0].duration;
      for (let i = 1; i < phase.segments.length; i++) {
        if (phase.segments[i].duration > maxDur) {
          maxDur = phase.segments[i].duration;
          bestIdx = i;
        }
      }
      return {
        segment: phase.segments[bestIdx],
        id: phase.segmentIds[bestIdx],
        score: phase.segments[bestIdx].interestScore,
      };
    }
    return null;
  }

  // Score each valid segment
  const scored = validPairs.map(({ segment, id }) => {
    let score = segment.interestScore;

    // Climax phase: heavily prioritize actual climax evidence
    if (phase.isClimaxPhase) {
      if (segment.isClimaxMoment) score += 200;
      if (segment.vocalCategory === 'climax') score += 100;
    }

    // Eye contact bonus (engaging footage)
    if (segment.hasEyeContact) score += 70;

    // Full sentence bonus (for narrative coherence)
    if (segment.hasFullSentence) score += 20;

    // Position change bonus (captures transition moment)
    if (segment.positionChange) score += 30;

    return { segment, id, score };
  });

  // Sort by score descending, return best
  scored.sort((a, b) => b.score - a.score);
  return scored[0];
}

/**
 * Select ONE clip per position phase in chronological order.
 * Creates a condensed video preserving narrative flow.
 * Example: oral -> missionary -> doggy -> missionary -> oral -> climax
 *          = 6 clips, one from each phase
 */
export function selectOneClipPerPhase(
  segments: GeneratedSegment[],
  segmentIds: number[],
  sceneCuts: number[],
  videoDuration: number,
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): { segment: GeneratedSegment; id: number; score: number }[] {
  // Detect position phases
  const phases = detectPositionPhases(segments, segmentIds, videoDuration);

  // Select best clip from each phase
  const selectedClips: { segment: GeneratedSegment; id: number; score: number }[] = [];

  for (const phase of phases) {
    const bestClip = selectBestClipFromPhase(phase, config);

    if (bestClip) {
      selectedClips.push(bestClip);
      console.log(`[AutoSequenceBuilder] Phase ${phase.phaseIndex} (${phase.position}): ` +
        `selected clip at ${bestClip.segment.startTime.toFixed(1)}s (score: ${bestClip.score})`);
    } else {
      console.warn(`[AutoSequenceBuilder] Phase ${phase.phaseIndex} (${phase.position}): ` +
        `no valid clip found`);
    }
  }

  // Already in chronological order (phases are chronological)
  console.log(`[AutoSequenceBuilder] Selected ${selectedClips.length} clips ` +
    `(one per ${phases.length} phases)`);

  return selectedClips;
}

/**
 * Normalize position names to group similar positions together.
 * This reduces the number of unique positions for trailer generation.
 * @deprecated Use normalizePositionStrict() instead - this function creates too many unique positions
 */
function normalizePosition(position: string | undefined): string {
  if (!position) return 'unknown';

  const lower = position.toLowerCase().trim();

  // Group similar positions
  if (lower.includes('missionary') || lower.includes('face to face')) return 'missionary';
  if (lower.includes('doggy') || lower.includes('from behind') || lower.includes('rear')) return 'doggy';
  if (lower.includes('cowgirl') || lower.includes('riding') || lower.includes('on top')) return 'cowgirl';
  if (lower.includes('reverse cowgirl')) return 'reverse cowgirl';
  if (lower.includes('oral') || lower.includes('blowjob') || lower.includes('bj') || lower.includes('sucking')) return 'oral';
  if (lower.includes('69')) return '69';
  if (lower.includes('anal')) return 'anal';
  if (lower.includes('standing')) return 'standing';
  if (lower.includes('side') || lower.includes('spooning')) return 'side';
  if (lower.includes('kneel')) return 'kneeling';
  if (lower.includes('sit')) return 'sitting';
  if (lower.includes('lay') || lower.includes('lying')) return 'lying';
  if (lower.includes('climax') || lower.includes('cum') || lower.includes('orgasm')) return 'climax';

  // Return normalized (first word, lowercase)
  return lower.split(/[\s,_-]/)[0] || 'unknown';
}

/**
 * Strict position normalization that returns 'unknown' for unrecognized positions.
 * This prevents creating spurious unique positions from random tag words.
 * Used by the phase-merge selection mode for reliable position grouping.
 */
function normalizePositionStrict(position: string | undefined): string {
  if (!position) return 'unknown';

  const lower = position.toLowerCase().trim();

  // Fuzzy matches to known positions (order matters - more specific first)
  if (lower.includes('reverse cowgirl')) return 'reverse cowgirl';
  if (lower.includes('missionary') || lower.includes('face to face')) return 'missionary';
  if (lower.includes('doggy') || lower.includes('from behind') || lower.includes('rear')) return 'doggy';
  if (lower.includes('cowgirl') || lower.includes('riding') || lower.includes('on top')) return 'cowgirl';
  if (lower.includes('oral') || lower.includes('blowjob') || lower.includes('bj') || lower.includes('sucking') || lower.includes('fellatio')) return 'oral';
  if (lower.includes('69')) return '69';
  if (lower.includes('anal')) return 'anal';
  if (lower.includes('standing')) return 'standing';
  if (lower.includes('side') || lower.includes('spooning')) return 'side';
  if (lower.includes('kneel')) return 'kneeling';
  if (lower.includes('sit')) return 'sitting';
  if (lower.includes('lay') || lower.includes('lying') || lower.includes('prone')) return 'lying';
  if (lower.includes('climax') || lower.includes('cum') || lower.includes('orgasm') || lower.includes('facial')) return 'climax';

  // CRITICAL: Don't extract random first words - return 'unknown' for unrecognized positions
  // This prevents 268 unique positions from being created
  return 'unknown';
}

/**
 * Select ONE clip per UNIQUE position for a condensed trailer.
 * This creates a much shorter sequence showing position diversity.
 * Example: If video has positions [oral, missionary, doggy, cowgirl, climax]
 *          = 5 clips total, one from each position
 */
export function selectOneClipPerUniquePosition(
  segments: GeneratedSegment[],
  segmentIds: number[],
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): { segment: GeneratedSegment; id: number; score: number }[] {
  if (segments.length === 0) return [];

  // Group segments by normalized position
  const positionGroups = new Map<string, { segment: GeneratedSegment; id: number }[]>();

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const normalizedPos = normalizePosition(segment.dominantPosition);

    if (!positionGroups.has(normalizedPos)) {
      positionGroups.set(normalizedPos, []);
    }
    positionGroups.get(normalizedPos)!.push({ segment, id: segmentIds[i] });
  }

  console.log(`[AutoSequenceBuilder] Found ${positionGroups.size} unique positions:`,
    Array.from(positionGroups.keys()).join(', '));

  // Select the best clip from each position group
  const selectedClips: { segment: GeneratedSegment; id: number; score: number }[] = [];

  for (const [position, group] of positionGroups) {
    // Filter to segments meeting minimum duration
    const validSegments = group.filter(({ segment }) => {
      const minDuration = getEffectiveMinDuration(segment, config);
      return segment.duration >= minDuration;
    });

    // If no valid segments, take the longest one
    const candidates = validSegments.length > 0 ? validSegments : group;
    if (candidates.length === 0) continue;

    // Score each segment
    const scored = candidates.map(({ segment, id }) => {
      let score = segment.interestScore;

      // Climax bonus
      if (segment.isClimaxMoment || segment.vocalCategory === 'climax') {
        score += 150;
      }

      // Eye contact bonus (engaging footage)
      if (segment.hasEyeContact) score += 70;

      // Full sentence bonus (narrative coherence)
      if (segment.hasFullSentence) score += 20;

      // Position change bonus (captures transition moment)
      if (segment.positionChange) score += 30;

      // Prefer longer clips (more flexibility in editing)
      score += Math.min(segment.duration / 2, 15);

      return { segment, id, score };
    });

    // Sort by score and select best
    scored.sort((a, b) => b.score - a.score);
    const best = scored[0];

    selectedClips.push(best);
    console.log(`[AutoSequenceBuilder] Position "${position}": selected clip at ${best.segment.startTime.toFixed(1)}s (score: ${best.score.toFixed(0)}, duration: ${best.segment.duration.toFixed(0)}s)`);
  }

  // Sort by start time for chronological order
  selectedClips.sort((a, b) => a.segment.startTime - b.segment.startTime);

  console.log(`[AutoSequenceBuilder] Selected ${selectedClips.length} clips (one per unique position)`);

  return selectedClips;
}

// ============================================================================
// PHASE-MERGE SELECTION MODE (Recommended)
// ============================================================================

/** Gap threshold for merging adjacent segments into same phase (seconds) */
const PHASE_GAP_THRESHOLD = 5;

/** Minimum phase duration to be included in selection (seconds) */
const MIN_PHASE_DURATION = 15;

/** Base minimum clips to output */
const MIN_CLIPS_OUTPUT = 3;

/**
 * Calculate dynamic max clips based on video duration using tiered scaling.
 * Short videos behave the same as before; long videos (3hr+) get proportionally
 * more clips so the back half of the timeline is represented.
 *
 * | Duration | Max Clips | How                          |
 * |----------|-----------|------------------------------|
 * | <=30min  | 30        | 1 clip/min                   |
 * | <=1hr    | 40        | same as old ABSOLUTE_MAX     |
 * | <=2hr    | 60        | 40 + extra mins / 2          |
 * | <=3hr    | 80        | 60 + extra mins / 3          |
 * | >3hr     | up to 120 | 80 + extra mins / 5, cap 120 |
 *
 * @param videoDuration - Total video duration in seconds
 * @returns Maximum clips to select
 */
function calculateDynamicMaxClips(videoDuration: number): number {
  const minutes = videoDuration / 60;
  let maxClips: number;

  if (minutes <= 30) {
    // Short videos: 1 clip per minute
    maxClips = Math.ceil(minutes);
  } else if (minutes <= 60) {
    // Up to 1hr: ramp from 30 to 40
    maxClips = 30 + Math.ceil((minutes - 30) / 3);
  } else if (minutes <= 120) {
    // 1-2hr: ramp from 40 to 60
    maxClips = 40 + Math.ceil((minutes - 60) / 3);
  } else if (minutes <= 180) {
    // 2-3hr: ramp from 60 to 80
    maxClips = 60 + Math.ceil((minutes - 120) / 3);
  } else {
    // 3hr+: ramp from 80, 1 clip per 5 extra minutes, capped at 120
    maxClips = 80 + Math.ceil((minutes - 180) / 5);
  }

  // Floor of 5, ceiling of 120
  const dynamicMax = Math.max(5, Math.min(maxClips, 120));

  console.log(`[AutoSequenceBuilder] Dynamic max clips: ${dynamicMax} (video: ${minutes.toFixed(1)} minutes)`);

  return dynamicMax;
}

/**
 * Simple position phase for phase-merge selection.
 * Represents a continuous period of the same normalized position.
 */
interface MergedPositionPhase {
  position: string;
  startTime: number;
  endTime: number;
  duration: number;
  segments: GeneratedSegment[];
  segmentIds: number[];
}

/**
 * Select the best segment from a merged position phase.
 * Prioritizes: climax > eye contact > full sentence > position change > interest score
 */
function selectBestSegmentFromPhase(
  phase: MergedPositionPhase,
  config: AutoSequenceConfig
): { segment: GeneratedSegment; id: number; score: number } | null {
  if (phase.segments.length === 0) return null;

  const scored = phase.segments.map((segment, idx) => {
    let score = segment.interestScore || 0;

    // Climax bonus (highest priority)
    if (segment.isClimaxMoment || segment.vocalCategory === 'climax') {
      score += 150;
    }

    // Eye contact bonus (engaging footage)
    if (segment.hasEyeContact) score += 70;

    // Full sentence bonus (narrative coherence)
    if (segment.hasFullSentence) score += 20;

    // Position change marker bonus
    if (segment.positionChange) score += 30;

    // Prefer clips meeting minimum duration
    const minDuration = config.minClipDuration || 15;
    if (segment.duration >= minDuration) score += 25;

    // Small bonus for longer clips (more editing flexibility)
    score += Math.min(segment.duration / 4, 10);

    return { segment, id: phase.segmentIds[idx], score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0];
}

/**
 * Select clips by merging adjacent segments into position phases.
 *
 * This is the recommended selection mode that:
 * 1. Sorts segments chronologically
 * 2. Merges adjacent segments with same normalized position (gap <= 5s)
 * 3. Selects ONE best clip per phase
 * 4. Applies dynamic limits based on video duration (longer videos get more clips)
 * 5. Ensures clips are distributed across the timeline, not front-loaded
 *
 * This approach mirrors the working mergeContiguousClips() pattern from clipGenerator.ts
 */
export function selectClipsByPositionPhases(
  segments: GeneratedSegment[],
  segmentIds: number[],
  videoDuration: number,
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): { segment: GeneratedSegment; id: number; score: number }[] {
  // Step 1: Sort all segments chronologically
  const paired = segments
    .map((seg, idx) => ({ segment: seg, id: segmentIds[idx] }))
    .sort((a, b) => a.segment.startTime - b.segment.startTime);

  if (paired.length === 0) return [];

  // Step 2: Build position phases by merging adjacent same-position segments
  const phases: MergedPositionPhase[] = [];
  let currentPhase: MergedPositionPhase | null = null;

  for (const { segment, id } of paired) {
    const normalizedPos = normalizePositionStrict(segment.dominantPosition);

    // Check if we should merge with current phase
    const shouldMerge = currentPhase &&
      currentPhase.position === normalizedPos &&
      normalizedPos !== 'unknown' &&        // Each unknown segment stays its own phase for diversity
      !segment.positionChange &&            // Position transitions always start a new phase
      (segment.startTime - currentPhase.endTime) <= PHASE_GAP_THRESHOLD;

    if (shouldMerge && currentPhase) {
      // Extend current phase
      currentPhase.segments.push(segment);
      currentPhase.segmentIds.push(id);
      currentPhase.endTime = Math.max(currentPhase.endTime, segment.endTime);
      currentPhase.duration = currentPhase.endTime - currentPhase.startTime;
    } else {
      // Finalize current phase and start new one
      if (currentPhase) {
        phases.push(currentPhase);
      }

      currentPhase = {
        position: normalizedPos,
        startTime: segment.startTime,
        endTime: segment.endTime,
        duration: segment.endTime - segment.startTime,
        segments: [segment],
        segmentIds: [id],
      };
    }
  }

  // Don't forget the last phase
  if (currentPhase) {
    phases.push(currentPhase);
  }

  const unknownPhases = phases.filter(p => p.position === 'unknown').length;
  const posChangeForced = paired.filter(p => p.segment.positionChange).length;
  console.log(`[AutoSequenceBuilder] Phase-merge: Built ${phases.length} position phases from ${paired.length} segments (${unknownPhases} unknown, ${posChangeForced} forced by position-change)`);
  console.log(`[AutoSequenceBuilder] Phases: ${phases.map(p => `${p.position}(${p.segments.length})`).join(' -> ')}`);

  // Calculate dynamic max clips based on video duration
  const maxClipsOutput = calculateDynamicMaxClips(videoDuration);

  // Step 3: Select best segment from EVERY phase (collect all, then trim)
  // This avoids the old bug where a chronological loop would break at max clips,
  // leaving the back half of long videos with zero representation.
  const allCandidates: { segment: GeneratedSegment; id: number; score: number }[] = [];
  let shortPhasesSkipped = 0;
  let shortPhasesKept = 0;

  for (const phase of phases) {
    // Short-phase smart filter: skip uninteresting short phases, keep ones with transitions/highlights
    if (phase.duration < MIN_PHASE_DURATION && allCandidates.length >= MIN_CLIPS_OUTPUT) {
      const hasInterestingContent = phase.segments.some(s =>
        s.positionChange || s.isClimaxMoment || s.hasEyeContact || s.vocalCategory === 'climax'
      );
      if (!hasInterestingContent) { shortPhasesSkipped++; continue; }
      shortPhasesKept++;
    }

    const best = selectBestSegmentFromPhase(phase, config);
    if (best) {
      allCandidates.push(best);
    }
  }

  console.log(`[AutoSequenceBuilder] Collected ${allCandidates.length} candidates from ${phases.length} phases (short phases: ${shortPhasesKept} kept, ${shortPhasesSkipped} skipped)`);

  // Step 4: If over budget, trim by distributing across timeline regions proportionally
  let selectedClips: { segment: GeneratedSegment; id: number; score: number }[];

  // Calculate region layout
  const numRegions = Math.max(3, Math.ceil(videoDuration / 120)); // One region per 2 minutes
  const regionDuration = videoDuration / numRegions;

  // Helper to get region index for a timestamp
  const getRegion = (timestamp: number) => Math.min(Math.floor(timestamp / regionDuration), numRegions - 1);

  if (allCandidates.length <= maxClipsOutput) {
    // Under budget - keep everything
    selectedClips = allCandidates;
    console.log(`[AutoSequenceBuilder] Under budget (${allCandidates.length} <= ${maxClipsOutput}), keeping all candidates`);
  } else {
    // Over budget - trim by proportional region allocation
    // Bucket candidates by region
    const regionBuckets: { segment: GeneratedSegment; id: number; score: number }[][] =
      Array.from({ length: numRegions }, () => []);

    for (const candidate of allCandidates) {
      const region = getRegion(candidate.segment.startTime);
      regionBuckets[region].push(candidate);
    }

    // Count populated regions (regions that actually have candidates)
    const populatedRegions = regionBuckets.filter(b => b.length > 0).length;

    // Allocate budget proportionally: each populated region gets at least 1
    // Then remaining budget is distributed by candidate count
    let remainingBudget = maxClipsOutput;
    const regionAllocation = new Array(numRegions).fill(0);

    // First: give each populated region at least 1 clip
    for (let i = 0; i < numRegions; i++) {
      if (regionBuckets[i].length > 0) {
        regionAllocation[i] = 1;
        remainingBudget--;
      }
    }

    // Second: distribute remaining budget proportionally by candidate count
    if (remainingBudget > 0) {
      const totalCandidates = allCandidates.length;
      for (let i = 0; i < numRegions; i++) {
        if (regionBuckets[i].length <= 1) continue; // Already allocated or empty
        const extraShare = Math.round((regionBuckets[i].length / totalCandidates) * remainingBudget);
        const extra = Math.min(extraShare, regionBuckets[i].length - 1); // Don't exceed available
        regionAllocation[i] += extra;
      }
    }

    // Select top-scoring candidates within each region's allocation
    selectedClips = [];
    for (let i = 0; i < numRegions; i++) {
      if (regionAllocation[i] === 0 || regionBuckets[i].length === 0) continue;

      // Sort by score descending, take allocation
      const sorted = [...regionBuckets[i]].sort((a, b) => b.score - a.score);
      const take = Math.min(regionAllocation[i], sorted.length);
      for (let j = 0; j < take; j++) {
        selectedClips.push(sorted[j]);
      }
    }

    console.log(`[AutoSequenceBuilder] Trimmed ${allCandidates.length} -> ${selectedClips.length} clips across ${populatedRegions} populated regions`);
  }

  // Step 5: Second pass - fill underrepresented regions (below fair share)
  const regionClipCounts = new Array(numRegions).fill(0);
  const selectedIds = new Set(selectedClips.map(c => c.id));
  for (const clip of selectedClips) {
    regionClipCounts[getRegion(clip.segment.startTime)]++;
  }

  const fairShare = Math.max(1, Math.floor(maxClipsOutput / numRegions));
  const underrepresentedRegions = regionClipCounts
    .map((count, idx) => ({ region: idx, count, deficit: fairShare - count }))
    .filter(r => r.deficit > 0 && selectedClips.length < maxClipsOutput);

  if (underrepresentedRegions.length > 0) {
    console.log(`[AutoSequenceBuilder] Filling ${underrepresentedRegions.length} underrepresented regions (fair share: ${fairShare})`);

    for (const { region, deficit } of underrepresentedRegions) {
      if (selectedClips.length >= maxClipsOutput) break;

      const regionStart = region * regionDuration;
      const regionEnd = (region + 1) * regionDuration;

      // Find phases that overlap with this region
      const phasesInRegion = phases.filter(p =>
        p.startTime < regionEnd && p.endTime > regionStart
      );

      let added = 0;
      for (const phase of phasesInRegion) {
        if (selectedClips.length >= maxClipsOutput || added >= deficit) break;

        // Find segments in this phase that fall within the region
        const segmentsInRegion = phase.segments.filter(s =>
          s.startTime >= regionStart && s.startTime < regionEnd
        );

        if (segmentsInRegion.length > 0) {
          const best = selectBestSegmentFromPhase({
            ...phase,
            segments: segmentsInRegion,
            segmentIds: segmentsInRegion.map(s => {
              const idx = phase.segments.indexOf(s);
              return phase.segmentIds[idx];
            }),
          }, config);

          if (best && !selectedIds.has(best.id)) {
            selectedClips.push(best);
            selectedIds.add(best.id);
            regionClipCounts[region]++;
            added++;
            console.log(`[AutoSequenceBuilder] Added clip for region ${region + 1}: ` +
              `${best.segment.startTime.toFixed(1)}s (score: ${best.score.toFixed(0)})`);
          }
        }
      }
    }
  }

  // Step 6: If we have too few clips, try adding from short phases
  if (selectedClips.length < MIN_CLIPS_OUTPUT) {
    const shortPhases = phases.filter(p =>
      p.duration < MIN_PHASE_DURATION &&
      !p.segments.some(s => selectedIds.has(p.segmentIds[p.segments.indexOf(s)]))
    );

    for (const phase of shortPhases) {
      if (selectedClips.length >= MIN_CLIPS_OUTPUT) break;

      const best = selectBestSegmentFromPhase(phase, config);
      if (best && !selectedIds.has(best.id)) {
        selectedClips.push(best);
        selectedIds.add(best.id);
      }
    }
  }

  // Re-sort chronologically
  selectedClips.sort((a, b) => a.segment.startTime - b.segment.startTime);

  // Distribution summary log for verification
  const finalRegionCounts = new Array(numRegions).fill(0);
  for (const clip of selectedClips) {
    finalRegionCounts[getRegion(clip.segment.startTime)]++;
  }
  const emptyRegions = finalRegionCounts.filter(c => c === 0).length;
  const minPerRegion = Math.min(...finalRegionCounts);
  const maxPerRegion = Math.max(...finalRegionCounts);
  console.log(`[AutoSequenceBuilder] Distribution: ${selectedClips.length} clips across ${numRegions} regions ` +
    `(empty: ${emptyRegions}, min: ${minPerRegion}, max: ${maxPerRegion})`);

  console.log(`[AutoSequenceBuilder] Phase-merge: Selected ${selectedClips.length} clips ` +
    `from ${phases.length} phases (${paired.length} total segments)`);

  return selectedClips;
}

/**
 * Select clips for sequence based on scoring and diversity rules.
 *
 * Supports two modes:
 * - 'one-per-phase': Select ONE clip per position phase (chronological, preserves narrative)
 * - 'multi-pass': Legacy 5-pass algorithm with multiple clips per position
 *
 * Uses priority passes to ensure:
 * 1. Every position change gets a clip
 * 2. All climax moments are included
 * 3. Eye contact segments are prioritized
 * 4. Remaining slots filled with high-scoring diverse segments
 */
export function selectSequenceClips(
  segments: GeneratedSegment[],
  segmentIds: number[],
  sceneCuts: number[],
  videoDuration: number,
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): { segment: GeneratedSegment; id: number; score: number }[] {
  // NEW: Use phase-merge selection (recommended default)
  // This mode merges adjacent same-position segments into phases, then selects one clip per phase
  // Also handles legacy 'one-per-unique-position' which was broken (selected all 268 clips)
  if (config.selectionMode === 'phase-merge' || config.selectionMode === 'one-per-unique-position') {
    console.log('[AutoSequenceBuilder] Using phase-merge selection mode (merges adjacent same-position segments)');
    return selectClipsByPositionPhases(segments, segmentIds, videoDuration, config);
  }

  // Use phase-based selection if configured (legacy - detects position phases differently)
  if (config.selectionMode === 'one-per-phase') {
    console.log('[AutoSequenceBuilder] Using one-per-phase selection mode');
    return selectOneClipPerPhase(segments, segmentIds, sceneCuts, videoDuration, config);
  }

  // Legacy multi-pass selection below
  console.log('[AutoSequenceBuilder] Using legacy multi-pass selection mode');

  // Calculate dynamic target clip count
  const dynamicClipCount = calculateDynamicClipCount(segments, videoDuration, config);

  // Calculate scores for all segments
  let previousPosition: string | null = null;
  const scoredSegments = segments.map((seg, idx) => {
    const score = calculateSegmentScore(seg, previousPosition, sceneCuts, config);
    previousPosition = seg.dominantPosition || previousPosition;
    return {
      segment: seg,
      id: segmentIds[idx],
      score,
      originalIndex: idx,
    };
  });

  // Build sequence with priority passes
  const selected: typeof scoredSegments = [];
  const selectedIds = new Set<number>();
  const positionCounts = new Map<string, number>();
  let totalDuration = 0;

  // Helper to add a segment
  const addSegment = (candidate: typeof scoredSegments[0]) => {
    if (selectedIds.has(candidate.id)) return false;

    const minDuration = getEffectiveMinDuration(candidate.segment, config);
    if (candidate.segment.duration < minDuration) return false;

    selected.push(candidate);
    selectedIds.add(candidate.id);

    const pos = candidate.segment.dominantPosition || 'unknown';
    positionCounts.set(pos, (positionCounts.get(pos) || 0) + 1);
    totalDuration += Math.min(candidate.segment.duration, config.maxClipDuration);
    return true;
  };

  // FIRST PASS: Include ALL position change segments (sorted chronologically)
  const positionChangeSegments = scoredSegments
    .filter(s => s.segment.segmentType === 'tag_change' && s.segment.positionChange)
    .sort((a, b) => a.segment.startTime - b.segment.startTime);

  console.log(`[AutoSequenceBuilder] First pass: ${positionChangeSegments.length} position change segments`);

  for (const candidate of positionChangeSegments) {
    if (addSegment(candidate)) {
      console.log(`[AutoSequenceBuilder] Added position change: ${candidate.segment.positionChange} at ${candidate.segment.startTime.toFixed(1)}s`);
    }
  }

  // SECOND PASS: Include ALL climax moments (not already selected)
  const climaxSegments = scoredSegments
    .filter(s =>
      (s.segment.isClimaxMoment || s.segment.vocalCategory === 'climax') &&
      !selectedIds.has(s.id)
    )
    .sort((a, b) => b.score - a.score);

  console.log(`[AutoSequenceBuilder] Second pass: ${climaxSegments.length} climax segments`);

  for (const candidate of climaxSegments) {
    if (addSegment(candidate)) {
      console.log(`[AutoSequenceBuilder] Added climax moment at ${candidate.segment.startTime.toFixed(1)}s (score: ${candidate.score})`);
    }
  }

  // THIRD PASS: Include eye contact segments (up to dynamic count, sorted by score)
  const eyeContactSegments = scoredSegments
    .filter(s => s.segment.hasEyeContact && !selectedIds.has(s.id))
    .sort((a, b) => b.score - a.score);

  console.log(`[AutoSequenceBuilder] Third pass: ${eyeContactSegments.length} eye contact segments`);

  for (const candidate of eyeContactSegments) {
    if (selected.length >= dynamicClipCount) break;
    if (addSegment(candidate)) {
      console.log(`[AutoSequenceBuilder] Added eye contact segment at ${candidate.segment.startTime.toFixed(1)}s (score: ${candidate.score})`);
    }
  }

  // FOURTH PASS: Ensure minimum coverage (at least one clip per coverage interval)
  const coverageIntervals = Math.ceil(videoDuration / config.coverageInterval);
  const sortedByScore = [...scoredSegments].sort((a, b) => b.score - a.score);

  for (let i = 0; i < coverageIntervals; i++) {
    const intervalStart = i * config.coverageInterval;
    const intervalEnd = (i + 1) * config.coverageInterval;

    // Check if we already have a clip in this interval
    const hasClipInInterval = selected.some(s =>
      s.segment.startTime >= intervalStart && s.segment.startTime < intervalEnd
    );

    if (!hasClipInInterval) {
      // Find best segment in this interval that we haven't selected
      const inInterval = sortedByScore.filter(s =>
        s.segment.startTime >= intervalStart &&
        s.segment.startTime < intervalEnd &&
        !selectedIds.has(s.id)
      );

      if (inInterval.length > 0) {
        addSegment(inInterval[0]);
        console.log(`[AutoSequenceBuilder] Added coverage segment at ${inInterval[0].segment.startTime.toFixed(1)}s (interval ${i})`);
      }
    }
  }

  // FIFTH PASS: Fill remaining slots with high-scoring diverse segments
  for (const candidate of sortedByScore) {
    if (selected.length >= dynamicClipCount) break;
    if (selectedIds.has(candidate.id)) continue;

    const pos = candidate.segment.dominantPosition || 'unknown';
    const posCount = positionCounts.get(pos) || 0;

    // Check position diversity rules (max 4 clips per position)
    if (posCount >= config.clipsPerPosition * 2) continue;

    // Check consecutive same position rule
    if (selected.length >= config.maxConsecutiveSamePosition) {
      const sortedSelected = [...selected].sort((a, b) => a.segment.startTime - b.segment.startTime);
      const recentPositions = sortedSelected
        .slice(-config.maxConsecutiveSamePosition)
        .map(s => s.segment.dominantPosition);

      if (recentPositions.every(p => p === pos)) continue;
    }

    addSegment(candidate);
  }

  // Sort selected clips by start time (chronological order)
  selected.sort((a, b) => a.segment.startTime - b.segment.startTime);

  console.log(`[AutoSequenceBuilder] Selected ${selected.length} clips (target: ${dynamicClipCount}), total duration: ${totalDuration.toFixed(1)}s`);

  return selected.map(s => ({
    segment: s.segment,
    id: s.id,
    score: s.score,
  }));
}

/**
 * Build auto sequence from segments
 */
export async function buildAutoSequence(
  digestId: number,
  sceneCuts: number[],
  videoDuration: number,
  config: AutoSequenceConfig = DEFAULT_AUTO_SEQUENCE_CONFIG
): Promise<AutoSequenceResult> {
  console.log(`[AutoSequenceBuilder] Building sequence for digest ${digestId}`);

  // Load all segments
  const allSegments = await loadSegments(digestId);

  // Get segment IDs from database
  const segmentRows = await db
    .select({ id: schema.videoSegments.id, startTime: schema.videoSegments.startTime })
    .from(schema.videoSegments)
    .where(eq(schema.videoSegments.digestId, digestId))
    .orderBy(asc(schema.videoSegments.startTime));

  const segmentIds = segmentRows.map(r => r.id);

  if (allSegments.length === 0) {
    return {
      hook: null,
      clips: [],
      totalDuration: 0,
      clipCount: 0,
      positionCoverage: new Map(),
      sourceCoverage: 0,
    };
  }

  // Select hook clip
  const hookSelection = selectHookClip(allSegments, segmentIds, config);
  let hook: SequenceClip | null = null;

  if (hookSelection) {
    const hookTiming = createHookTiming(hookSelection.segment, config.hookDuration);
    hook = {
      segmentId: hookSelection.id,
      segment: hookSelection.segment,
      score: 200,  // Hook gets max score
      startTime: hookTiming.startTime,
      endTime: hookTiming.endTime,
      duration: hookTiming.duration,
      isHook: true,
      sequenceOrder: 0,
    };
  }

  // Select sequence clips
  const selectedClips = selectSequenceClips(
    allSegments,
    segmentIds,
    sceneCuts,
    videoDuration,
    config
  );

  // Build final clips array
  const clips: SequenceClip[] = selectedClips.map((item, idx) => {
    const clipDuration = Math.min(item.segment.duration, config.maxClipDuration);
    return {
      segmentId: item.id,
      segment: item.segment,
      score: item.score,
      startTime: item.segment.startTime,
      endTime: item.segment.startTime + clipDuration,
      duration: clipDuration,
      isHook: false,
      sequenceOrder: idx + 1,  // Hook is 0
    };
  });

  // Calculate statistics
  const totalDuration = (hook?.duration || 0) + clips.reduce((sum, c) => sum + c.duration, 0);
  const positionCoverage = new Map<string, number>();
  for (const clip of clips) {
    const pos = clip.segment.dominantPosition || 'unknown';
    positionCoverage.set(pos, (positionCoverage.get(pos) || 0) + 1);
  }

  // Calculate source coverage
  const coveredSeconds = new Set<number>();
  for (const clip of clips) {
    for (let t = Math.floor(clip.startTime); t < Math.ceil(clip.endTime); t++) {
      coveredSeconds.add(t);
    }
  }
  const sourceCoverage = (coveredSeconds.size / videoDuration) * 100;

  console.log(`[AutoSequenceBuilder] Built sequence: ${clips.length} clips, ${totalDuration.toFixed(1)}s total, ${sourceCoverage.toFixed(1)}% coverage`);

  return {
    hook,
    clips,
    totalDuration,
    clipCount: clips.length + (hook ? 1 : 0),
    positionCoverage,
    sourceCoverage,
  };
}

/**
 * Apply auto sequence to database (mark segments as included with sequence order)
 */
export async function applyAutoSequence(
  digestId: number,
  result: AutoSequenceResult
): Promise<void> {
  console.log(`[AutoSequenceBuilder] Applying sequence to database for digest ${digestId}`);

  // Reset all segments
  await db
    .update(schema.videoSegments)
    .set({
      isIncluded: false,
      sequenceOrder: null,
      isHook: false,
    })
    .where(eq(schema.videoSegments.digestId, digestId));

  // Apply hook
  if (result.hook) {
    await db
      .update(schema.videoSegments)
      .set({
        isIncluded: true,
        sequenceOrder: 0,
        isHook: true,
      })
      .where(eq(schema.videoSegments.id, result.hook.segmentId));
  }

  // Apply sequence clips
  for (const clip of result.clips) {
    await db
      .update(schema.videoSegments)
      .set({
        isIncluded: true,
        sequenceOrder: clip.sequenceOrder,
        isHook: false,
      })
      .where(eq(schema.videoSegments.id, clip.segmentId));
  }

  console.log(`[AutoSequenceBuilder] Applied sequence: ${result.clipCount} clips marked as included`);
}

/**
 * Get current sequence from database
 */
export async function getCurrentSequence(digestId: number): Promise<AutoSequenceResult> {
  const segments = await db
    .select()
    .from(schema.videoSegments)
    .where(
      and(
        eq(schema.videoSegments.digestId, digestId),
        eq(schema.videoSegments.isIncluded, true)
      )
    )
    .orderBy(asc(schema.videoSegments.sequenceOrder));

  let hook: SequenceClip | null = null;
  const clips: SequenceClip[] = [];
  const positionCoverage = new Map<string, number>();
  let totalDuration = 0;

  for (const row of segments) {
    const segment: GeneratedSegment = {
      segmentType: row.segmentType as SegmentType,
      startTime: row.startTime,
      endTime: row.endTime,
      duration: row.duration,
      tags: row.tags as string[] || [],
      transcriptSnippet: row.transcriptSnippet ?? undefined,
      vocalCategory: row.vocalCategory as any,
      positionChange: row.positionChange ?? undefined,
      dominantPosition: row.dominantPosition ?? undefined,
      interestScore: row.interestScore ?? 0,
      hasEyeContact: row.hasEyeContact ?? false,
      hasFullSentence: row.hasFullSentence ?? false,
      isClimaxMoment: row.isClimaxMoment ?? false,
      keyframePath: row.keyframePath ?? undefined,
      keyframeTimestamp: row.keyframeTimestamp ?? undefined,
    };

    const clip: SequenceClip = {
      segmentId: row.id,
      segment,
      score: row.interestScore ?? 0,
      startTime: row.startTime,
      endTime: row.endTime,
      duration: row.duration,
      isHook: row.isHook ?? false,
      sequenceOrder: row.sequenceOrder ?? 0,
    };

    if (row.isHook) {
      hook = clip;
    } else {
      clips.push(clip);
      const pos = segment.dominantPosition || 'unknown';
      positionCoverage.set(pos, (positionCoverage.get(pos) || 0) + 1);
    }

    totalDuration += row.duration;
  }

  return {
    hook,
    clips,
    totalDuration,
    clipCount: segments.length,
    positionCoverage,
    sourceCoverage: 0,  // Would need video duration to calculate
  };
}

/**
 * Clear current sequence (reset all segments)
 */
export async function clearSequence(digestId: number): Promise<void> {
  await db
    .update(schema.videoSegments)
    .set({
      isIncluded: false,
      sequenceOrder: null,
      isHook: false,
    })
    .where(eq(schema.videoSegments.digestId, digestId));

  console.log(`[AutoSequenceBuilder] Cleared sequence for digest ${digestId}`);
}

/**
 * Toggle segment inclusion in sequence
 */
export async function toggleSegmentInclusion(
  segmentId: number,
  digestId: number
): Promise<boolean> {
  const segment = await db
    .select()
    .from(schema.videoSegments)
    .where(eq(schema.videoSegments.id, segmentId))
    .limit(1);

  if (segment.length === 0) return false;

  const newIncluded = !segment[0].isIncluded;

  // If adding, find the next sequence order
  let newOrder: number | null = null;
  if (newIncluded) {
    const maxOrder = await db
      .select({ maxOrder: schema.videoSegments.sequenceOrder })
      .from(schema.videoSegments)
      .where(
        and(
          eq(schema.videoSegments.digestId, digestId),
          eq(schema.videoSegments.isIncluded, true)
        )
      )
      .orderBy(desc(schema.videoSegments.sequenceOrder))
      .limit(1);

    newOrder = (maxOrder[0]?.maxOrder ?? -1) + 1;
  }

  await db
    .update(schema.videoSegments)
    .set({
      isIncluded: newIncluded,
      sequenceOrder: newOrder,
    })
    .where(eq(schema.videoSegments.id, segmentId));

  return newIncluded;
}

/**
 * Set segment as hook
 * The hook segment will appear in two places:
 * 1. At front as a "hook copy" (virtual, created by API when returning sequence)
 * 2. At its original timeline position (with isHook=true)
 */
export async function setSegmentAsHook(
  segmentId: number,
  digestId: number
): Promise<void> {
  // Clear existing hook
  await db
    .update(schema.videoSegments)
    .set({ isHook: false })
    .where(eq(schema.videoSegments.digestId, digestId));

  // Set new hook - don't change sequenceOrder, keep it at its chronological position
  await db
    .update(schema.videoSegments)
    .set({
      isHook: true,
      isIncluded: true,
    })
    .where(eq(schema.videoSegments.id, segmentId));

  // Reorder ALL included clips by startTime (including the hook at its timeline position)
  const allIncludedClips = await db
    .select()
    .from(schema.videoSegments)
    .where(
      and(
        eq(schema.videoSegments.digestId, digestId),
        eq(schema.videoSegments.isIncluded, true)
      )
    )
    .orderBy(asc(schema.videoSegments.startTime));

  for (let i = 0; i < allIncludedClips.length; i++) {
    await db
      .update(schema.videoSegments)
      .set({ sequenceOrder: i })
      .where(eq(schema.videoSegments.id, allIncludedClips[i].id));
  }
}
