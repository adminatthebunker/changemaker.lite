/**
 * Clip Selector Service
 *
 * Provides utilities for identifying potential clips from frame analyses
 * and converting clip data to database format.
 *
 * V2 Note: The main selectClips() and selectCinematicClips() functions have been
 * removed as they were part of the V1 pipeline. This module now focuses on:
 * - identifyPotentialClips() - for showing available clips in the UI
 * - identifyPotentialClipsFromTimeline() - for V2 timeline-based clip identification
 * - selectedClipsToDbFormat() - for converting selected clips to database format
 */

import type { FrameAnalysis, VideoTagTimeline, TagTimelineEntry } from '../db/schema.js';

// Shot type categorization for cinematic pattern matching
export type ShotType = 'wide' | 'close-up' | 'medium' | 'pov' | 'overhead' | 'side';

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

/**
 * PotentialClip represents a candidate clip derived from frameAnalyses.
 * Used by the UI to show all available clips that could be added to the sequence.
 */
export interface PotentialClip {
  frameIndex: number;
  timestamp: number;
  suggestedStartTime: number;
  suggestedEndTime: number;
  suggestedDuration: number;
  keyMomentType: 'intro' | 'narrative' | 'action_peak' | 'transition' | 'climax' | 'outro' | null;
  keyMomentReason: string | null;
  visualInterestScore: number;
  position: string;
  setting: string;
  intensity: 'soft' | 'moderate' | 'intense';
  tags: string[];
  frameUrl: string;
  isSelected: boolean;
  selectedClipId: number | null;
  // Additional metadata for filtering
  description: string;
  notableElements: string[];
}

export interface ClipSelectionResult {
  intro?: SelectedClip;
  actionClips: SelectedClip[];
  climax?: SelectedClip;
  highlights: SelectedClip[];
  totalDuration: number;
}

// Positions that indicate non-sexual activity
const NON_SEXUAL_POSITIONS = [
  'non-sexual', 'none', 'standing', 'sitting', 'laying',
  'talking', 'kissing', 'undressing', 'teasing',
];

/**
 * Extract visual tags from a frame's notable elements and description
 */
function extractVisualTags(frame: FrameAnalysis): string[] {
  const tags: string[] = [];

  // Get notable elements if available
  const notableElements = (frame as { notableElements?: string[] }).notableElements || [];
  tags.push(...notableElements.map(t => t.toLowerCase()));

  // Extract key visual descriptors from description
  const desc = ((frame as { fullDescription?: string }).fullDescription || frame.description || '').toLowerCase();

  // Body type descriptors
  const bodyTypes = ['petite', 'curvy', 'athletic', 'slim', 'thick', 'busty', 'bbw', 'milf', 'teen', 'mature'];
  for (const type of bodyTypes) {
    if (desc.includes(type)) tags.push(type);
  }

  // Hair descriptors
  const hairTypes = ['blonde', 'brunette', 'redhead', 'black hair', 'asian', 'latina', 'ebony'];
  for (const type of hairTypes) {
    if (desc.includes(type)) tags.push(type);
  }

  // Visual elements
  const visualElements = ['lingerie', 'stockings', 'heels', 'tattoo', 'piercing', 'oil', 'wet', 'outdoor', 'pov'];
  for (const elem of visualElements) {
    if (desc.includes(elem)) tags.push(elem);
  }

  // Deduplicate
  return [...new Set(tags)];
}

/**
 * Existing selected clip structure (from database)
 */
export interface ExistingClip {
  id: number;
  startTime: number;
  endTime: number;
  clipType: string;
}

/**
 * Identify all potential clips from frameAnalyses.
 * Used by the Abstract UI to show all available clips that could be added.
 *
 * Includes frames that:
 * - Have keyMomentType set (any key moment)
 * - Have visualInterestScore >= minScore (default 5)
 *
 * @param frameAnalyses - All frame analyses from the digest
 * @param existingClips - Clips already in digestSelectedClips
 * @param videoDuration - Total video duration in seconds
 * @param buildFrameUrl - Function to build frame thumbnail URL
 * @param minScore - Minimum visual interest score to include (default 4 to show more clips in Abstract UI)
 * @returns Array of PotentialClip sorted by interest score descending
 */
export function identifyPotentialClips(
  frameAnalyses: FrameAnalysis[],
  existingClips: ExistingClip[],
  videoDuration: number,
  buildFrameUrl: (framePath: string) => string,
  minScore: number = 4
): PotentialClip[] {
  const potentialClips: PotentialClip[] = [];

  for (let i = 0; i < frameAnalyses.length; i++) {
    const frame = frameAnalyses[i];

    // Include if: has keyMomentType OR has high enough interest score
    const hasKeyMoment = frame.keyMomentType != null;
    const hasHighScore = frame.visualInterestScore >= minScore;

    if (!hasKeyMoment && !hasHighScore) {
      continue;
    }

    // Calculate suggested time boundaries (±15s around frame, clamped to video duration)
    const halfDuration = 15;
    const suggestedStartTime = Math.max(0, frame.timestamp - halfDuration);
    const suggestedEndTime = Math.min(videoDuration, frame.timestamp + halfDuration);
    const suggestedDuration = suggestedEndTime - suggestedStartTime;

    // Check if this frame overlaps with any existing selected clip
    let isSelected = false;
    let selectedClipId: number | null = null;

    for (const existingClip of existingClips) {
      // Frame is considered "selected" if it falls within an existing clip's time range
      if (frame.timestamp >= existingClip.startTime && frame.timestamp <= existingClip.endTime) {
        isSelected = true;
        selectedClipId = existingClip.id;
        break;
      }
    }

    // Extract visual tags from frame
    const tags = extractVisualTags(frame);

    // Add position, setting, intensity as tags if not already included
    if (frame.position && !NON_SEXUAL_POSITIONS.includes(frame.position.toLowerCase())) {
      tags.push(frame.position.toLowerCase());
    }
    if (frame.setting) {
      tags.push(frame.setting.toLowerCase());
    }
    if (frame.intensity) {
      tags.push(frame.intensity);
    }

    // Deduplicate tags
    const uniqueTags = [...new Set(tags)];

    potentialClips.push({
      frameIndex: i,
      timestamp: frame.timestamp,
      suggestedStartTime,
      suggestedEndTime,
      suggestedDuration,
      keyMomentType: frame.keyMomentType || null,
      keyMomentReason: frame.keyMomentReason || null,
      visualInterestScore: frame.visualInterestScore,
      position: frame.position,
      setting: frame.setting,
      intensity: frame.intensity,
      tags: uniqueTags,
      frameUrl: buildFrameUrl(frame.framePath),
      isSelected,
      selectedClipId,
      description: frame.fullDescription || frame.description || '',
      notableElements: frame.notableElements || [],
    });
  }

  // Sort by visual interest score descending, then by timestamp
  potentialClips.sort((a, b) => {
    if (b.visualInterestScore !== a.visualInterestScore) {
      return b.visualInterestScore - a.visualInterestScore;
    }
    return a.timestamp - b.timestamp;
  });

  return potentialClips;
}

/**
 * Identify potential clips from VideoTagTimeline entries (v2 pipeline).
 * Transforms timeline data into PotentialClip format for the UI.
 */
export function identifyPotentialClipsFromTimeline(
  timelineEntries: VideoTagTimeline[],
  existingClips: ExistingClip[],
  videoDuration: number,
  buildFrameUrl: (framePath: string) => string,
  minScore: number = 4
): PotentialClip[] {
  const potentialClips: PotentialClip[] = [];

  for (let i = 0; i < timelineEntries.length; i++) {
    const entry = timelineEntries[i];

    // Convert intensity (0-10) to visualInterestScore equivalent
    const intensity = entry.intensity ?? 5;
    const visualInterestScore = intensity;

    // Skip low-interest entries unless they have notable tags
    if (visualInterestScore < minScore) {
      continue;
    }

    // Calculate suggested time boundaries (±15s around frame, clamped to video duration)
    const halfDuration = 15;
    const suggestedStartTime = Math.max(0, entry.timestamp - halfDuration);
    const suggestedEndTime = Math.min(videoDuration, entry.timestamp + halfDuration);
    const suggestedDuration = suggestedEndTime - suggestedStartTime;

    // Check if this frame overlaps with any existing selected clip
    let isSelected = false;
    let selectedClipId: number | null = null;

    for (const existingClip of existingClips) {
      if (entry.timestamp >= existingClip.startTime && entry.timestamp <= existingClip.endTime) {
        isSelected = true;
        selectedClipId = existingClip.id;
        break;
      }
    }

    // Extract tags from TagTimelineEntry array
    const tags: string[] = (entry.tags as TagTimelineEntry[])
      .filter(t => t.confidence > 0.3)
      .map(t => t.tag);

    // Add position as a tag if present
    if (entry.dominantPosition) {
      tags.push(entry.dominantPosition);
    }

    // Deduplicate tags
    const uniqueTags = [...new Set(tags)];

    // Infer keyMomentType from intensity and position
    let keyMomentType: PotentialClip['keyMomentType'] = null;
    let keyMomentReason: string | null = null;

    if (intensity >= 8) {
      keyMomentType = 'action_peak';
      keyMomentReason = 'High intensity segment';
    } else if (intensity >= 6) {
      keyMomentType = 'narrative';
      keyMomentReason = 'Moderate intensity segment';
    }

    // Map intensity score to intensity category
    const intensityCategory: 'soft' | 'moderate' | 'intense' =
      intensity >= 7 ? 'intense' :
      intensity >= 4 ? 'moderate' : 'soft';

    // Build frame URL if framePath exists
    const frameUrl = entry.framePath ? buildFrameUrl(entry.framePath) : '';

    potentialClips.push({
      frameIndex: i,
      timestamp: entry.timestamp,
      suggestedStartTime,
      suggestedEndTime,
      suggestedDuration,
      keyMomentType,
      keyMomentReason,
      visualInterestScore,
      position: entry.dominantPosition || 'unknown',
      setting: 'unknown',
      intensity: intensityCategory,
      tags: uniqueTags,
      frameUrl,
      isSelected,
      selectedClipId,
      description: `Segment at ${Math.floor(entry.timestamp / 60)}:${String(Math.floor(entry.timestamp % 60)).padStart(2, '0')} - ${uniqueTags.slice(0, 5).join(', ')}`,
      notableElements: uniqueTags.slice(0, 10),
    });
  }

  // Sort by visual interest score descending, then by timestamp
  potentialClips.sort((a, b) => {
    if (b.visualInterestScore !== a.visualInterestScore) {
      return b.visualInterestScore - a.visualInterestScore;
    }
    return a.timestamp - b.timestamp;
  });

  return potentialClips;
}

/**
 * Map keyMomentType to clipType for quick-create.
 * Used when creating a clip from a potential clip.
 */
export function keyMomentTypeToClipType(keyMomentType: string | null): 'intro' | 'action' | 'climax' | 'highlight' {
  switch (keyMomentType) {
    case 'intro':
      return 'intro';
    case 'climax':
      return 'climax';
    case 'action_peak':
      return 'action';
    case 'narrative':
    case 'transition':
    case 'outro':
    default:
      return 'highlight';
  }
}

/**
 * Convert selected clips to database format.
 * Filters out any clips with invalid/missing time values.
 */
export function selectedClipsToDbFormat(
  clips: ClipSelectionResult,
  digestId: number,
  videoId: number
): Array<{
  digestId: number;
  videoId: number;
  clipType: 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  duration: number;
  reason: string | null;
  interestScore: number | null;
  position: string | null;
  transcriptHint: string | null;
  tags: string[] | null;
  createdAt: Date;
}> {
  const allClips = [
    clips.intro,
    ...clips.actionClips,
    clips.climax,
    ...clips.highlights,
  ].filter(Boolean) as SelectedClip[];

  // Filter out clips with invalid times (undefined, NaN, or negative)
  const validClips = allClips.filter(clip => {
    const hasValidStart = typeof clip.startTime === 'number' && !isNaN(clip.startTime) && clip.startTime >= 0;
    const hasValidEnd = typeof clip.endTime === 'number' && !isNaN(clip.endTime) && clip.endTime >= 0;
    const hasValidDuration = typeof clip.duration === 'number' && !isNaN(clip.duration) && clip.duration > 0;

    if (!hasValidStart || !hasValidEnd || !hasValidDuration) {
      console.warn(`[ClipSelector] Skipping invalid clip: startTime=${clip.startTime}, endTime=${clip.endTime}, duration=${clip.duration}`);
      return false;
    }
    return true;
  });

  return validClips.map(clip => ({
    digestId,
    videoId,
    clipType: clip.clipType,
    startTime: Math.round(clip.startTime),
    endTime: Math.round(clip.endTime),
    duration: Math.round(clip.duration),
    reason: clip.reason || null,
    interestScore: clip.interestScore || null,
    position: clip.position || null,
    transcriptHint: clip.transcriptHint || null,
    tags: clip.tags.length > 0 ? clip.tags : null,
    createdAt: new Date(),
  }));
}
