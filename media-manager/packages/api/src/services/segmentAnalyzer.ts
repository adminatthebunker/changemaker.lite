/**
 * Segment Analyzer Service
 *
 * Analyzes videos to create multi-method segmentation:
 * - JoyTag timeline (every 3 seconds) for tracking visual changes
 * - Tag change detection (position, activity, performer count)
 * - Transcript parsing for vocal moments (climax, dirty talk, dialogue)
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import { mkdir, readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { existsSync } from 'fs';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { eq } from 'drizzle-orm';
import {
  getJoyTagBackend,
  type JoyTagBatchImage,
  type JoyTagTag,
} from './digest/joytagBackend.js';
import { DANBOORU_TO_TAXONOMY, type MappedTag } from './digest/joytagMappings.js';
import type { TranscriptSegment, VocalCategory, TagTimelineEntry } from '../db/schema.js';

const execAsync = promisify(exec);

const TEMP_DIR = process.env.DIGEST_TEMP_DIR || '/app/data/digest_temp';
const DATA_DIR = process.env.DATA_DIR || '/app/data';
const FRAMES_DIR = join(DATA_DIR, 'digest_frames');

// Configuration
export interface SegmentAnalyzerConfig {
  /** Frame extraction interval in seconds (default: 3) */
  frameInterval: number;
  /** Minimum confidence for JoyTag tags (default: 0.35) */
  tagThreshold: number;
  /** Maximum tags to keep per frame (default: 50) */
  maxTagsPerFrame: number;
  /** Minimum segment duration in seconds (default: 5) */
  minSegmentDuration: number;
  /** Minimum confidence for position tags to be considered dominant (default: 0.5) */
  positionMinConfidence: number;
}

export const DEFAULT_SEGMENT_ANALYZER_CONFIG: SegmentAnalyzerConfig = {
  frameInterval: 3,
  tagThreshold: 0.35,
  maxTagsPerFrame: 50,
  minSegmentDuration: 5,
  positionMinConfidence: 0.5,
};

// Position and activity tags that indicate significant changes
const POSITION_TAGS = new Set([
  'doggy style', 'missionary', 'cowgirl', 'reverse cowgirl', 'prone bone',
  'standing', 'side by side', '69', 'amazon', 'lotus', 'mating press',
  'piledriver', 'straddling', 'lap sitting', 'kneeling', 'all fours',
  'on back', 'bent over',
]);

const ACTIVITY_TAGS = new Set([
  'blowjob', 'oral', 'deepthroat', 'facefuck', 'cunnilingus', 'rimming',
  'vaginal', 'anal', 'double penetration', 'triple penetration', 'airtight',
  'handjob', 'fingering', 'fisting', 'masturbation', 'mutual masturbation',
  'titfuck', 'footjob', 'assjob', 'thighjob', 'tribbing', 'scissoring',
  'kissing', 'french kiss', 'groping', 'spanking',
  'cumshot', 'facial', 'cum in mouth', 'cum on body', 'cum on tits',
  'cum on ass', 'creampie', 'anal creampie', 'cum drip', 'swallow',
]);

/**
 * STRICT: Only phrases indicating ACTIVE climax or imminent ejaculation.
 * Used for high-precision climax moment detection.
 */
const STRICT_CLIMAX_KEYWORDS = [
  // Active climax
  'cumming', "i'm cumming", 'im cumming',
  "i'm coming", 'im coming', 'coming now',
  'cumming now', 'cumming so hard',
  // Imminent climax (within seconds)
  "i'm close", 'im close', 'i am close',
  "i'm about to", 'im about to', 'about to cum',
  'gonna cum', 'going to cum',
  // Climax completion/direction
  'cum inside', 'fill me up',
  'cum for me', 'cum on my',
];

/**
 * BROAD: Climax keywords including pre-climax and general excitement (LEGACY).
 * Kept for backwards compatibility.
 */
const CLIMAX_KEYWORDS_BROAD = [
  'cumming', "i'm coming", 'im coming', "i'm cumming", 'im cumming',
  'yes yes', 'don\'t stop', 'dont stop', 'right there',
  'oh god', 'oh fuck', 'fuck yes', 'gonna cum', 'going to cum',
  'make me cum', 'cum for me', 'cum inside', 'fill me',
];

// Use strict by default for higher precision
const CLIMAX_KEYWORDS = STRICT_CLIMAX_KEYWORDS;

// Dirty talk patterns
const DIRTY_TALK_PATTERNS = [
  /fuck (me|my|this|that)/i,
  /harder/i,
  /deeper/i,
  /faster/i,
  /give (it to )?me/i,
  /take (it|my)/i,
  /you like (that|this|it)/i,
  /so (big|hard|deep|good|tight)/i,
  /oh (yeah|yes|god|fuck)/i,
  /dirty (girl|boy|slut)/i,
  /good (girl|boy)/i,
  /suck (it|my|this)/i,
  /lick (it|my|this)/i,
];

// Interview/dialogue patterns
const INTERVIEW_PATTERNS = [
  /^(so|now|tell me|what|how|where|when|why|do you|can you|would you)/i,
  /\?$/,
  /my name is/i,
  /nice to meet/i,
  /first time/i,
];

export interface PerformerBreakdown {
  women: number;
  men: number;
}

export interface TagTimelineResult {
  timestamp: number;
  tags: TagTimelineEntry[];
  dominantPosition: string | null;
  dominantActivity: string | null;
  /** Confidence score of the dominant position (0-1), null if no position */
  positionConfidence: number | null;
  performerCount: number;
  performerBreakdown: PerformerBreakdown;
  intensity: number;
  hasDialogue: boolean;
  hasEyeContact: boolean;
  framePath: string;
}

/**
 * Count performers from participant tags with gender breakdown.
 * Properly handles combinations like 1girl + 1boy = 2 performers.
 */
function countPerformersFromTags(tags: TagTimelineEntry[]): {
  count: number;
  breakdown: PerformerBreakdown;
} {
  let women = 0;
  let men = 0;

  // Check for specific participant count tags
  const has1girl = tags.some(t => t.tag === '1girl');
  const has1boy = tags.some(t => t.tag === '1boy');
  const has2girls = tags.some(t => t.tag === '2girls');
  const has2boys = tags.some(t => t.tag === '2boys');
  const has3girls = tags.some(t => t.tag === '3girls');
  const hasMultipleGirls = tags.some(t => t.tag === 'multiple_girls');
  const hasMultipleBoys = tags.some(t => t.tag === 'multiple_boys');
  const hasGroupSex = tags.some(t => t.tag === 'group_sex');
  const hasGangbang = tags.some(t => t.tag === 'gangbang');
  const hasOrgy = tags.some(t => t.tag === 'orgy');
  const hasThreesome = tags.some(t => t.tag === 'threesome');
  const hasFoursome = tags.some(t => t.tag === 'foursome');

  // Count females (specific counts take precedence over generic multiple_girls)
  if (has3girls) women = 3;
  else if (has2girls) women = 2;
  else if (has1girl) women = 1;
  else if (hasMultipleGirls) women = 2; // Fallback: multiple_girls means at least 2

  // Count males (specific counts take precedence over generic multiple_boys)
  if (has2boys) men = 2;
  else if (has1boy) men = 1;
  else if (hasMultipleBoys) men = 2; // Fallback: multiple_boys means at least 2

  // Also check for penis tag as male indicator (when no explicit boy tag)
  if (men === 0 && tags.some(t => t.tag === 'penis' || t.tag === 'erection')) {
    men = 1;
  }

  // Handle group scenarios (ensure minimum participant counts)
  if (hasGangbang || hasOrgy) {
    // Minimum 4 for gangbang/orgy
    if (women + men < 4) {
      women = Math.max(women, 2);
      men = Math.max(men, 2);
    }
  } else if (hasGroupSex || hasFoursome) {
    // Minimum 4 for group/foursome
    if (women + men < 4) {
      if (women === 0) women = 2;
      if (men === 0) men = 2;
    }
  } else if (hasThreesome) {
    // Minimum 3 for threesome
    if (women + men < 3) {
      // Assume 2 women + 1 man or 1 woman + 2 men based on existing counts
      if (women >= men) women = Math.max(women, 2);
      else men = Math.max(men, 2);
    }
  }

  // Ensure minimum of 1 if no tags detected
  const count = women + men || 1;

  return { count, breakdown: { women, men } };
}

export interface TagChangePoint {
  timestamp: number;
  changeType: 'position' | 'activity' | 'performer_count' | 'intensity';
  fromValue: string | number;
  toValue: string | number;
}

export interface VocalMoment {
  startTime: number;
  endTime: number;
  text: string;
  category: VocalCategory;
  keywords: string[];
}

/**
 * Extract frames at regular intervals for JoyTag analysis
 */
export async function extractFramesForTimeline(
  videoPath: string,
  digestId: number,
  intervalSeconds: number = 3
): Promise<{ framePaths: string[]; timestamps: number[]; frameDir: string }> {
  const frameDir = join(FRAMES_DIR, String(digestId));
  await mkdir(frameDir, { recursive: true });

  console.log(`[SegmentAnalyzer] Extracting frames from ${videoPath} every ${intervalSeconds}s`);

  try {
    // Get video duration first
    const { stdout: durationStr } = await execAsync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${videoPath}"`
    );
    const duration = parseFloat(durationStr.trim());
    console.log(`[SegmentAnalyzer] Video duration: ${duration.toFixed(1)}s`);

    // Extract frames at interval using ffmpeg
    await execAsync(
      `ffmpeg -i "${videoPath}" -vf "fps=1/${intervalSeconds}" -q:v 2 "${frameDir}/frame_%04d.jpg"`,
      { timeout: 600000 }
    );

    // Get list of extracted frames and calculate timestamps
    const files = await readdir(frameDir);
    const frameFiles = files.filter(f => f.endsWith('.jpg')).sort();

    const framePaths: string[] = [];
    const timestamps: number[] = [];

    for (let i = 0; i < frameFiles.length; i++) {
      framePaths.push(join(frameDir, frameFiles[i]));
      timestamps.push(i * intervalSeconds);
    }

    console.log(`[SegmentAnalyzer] Extracted ${framePaths.length} frames`);
    return { framePaths, timestamps, frameDir };
  } catch (err) {
    console.error('[SegmentAnalyzer] Frame extraction failed:', err);
    throw new Error(`Frame extraction failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Map JoyTag tags to internal taxonomy
 */
function mapJoyTagToTaxonomy(tag: string): MappedTag | null {
  // Normalize tag (Danbooru uses underscores)
  const normalized = tag.toLowerCase().replace(/ /g, '_');
  return DANBOORU_TO_TAXONOMY[normalized] || null;
}

/**
 * Analyze frames with JoyTag batch API
 */
export async function analyzeFramesWithJoyTag(
  framePaths: string[],
  timestamps: number[],
  config: SegmentAnalyzerConfig = DEFAULT_SEGMENT_ANALYZER_CONFIG
): Promise<TagTimelineResult[]> {
  const backend = await getJoyTagBackend();

  if (!backend.isEnabled()) {
    console.warn('[SegmentAnalyzer] JoyTag is disabled, skipping tag timeline');
    return [];
  }

  console.log(`[SegmentAnalyzer] Analyzing ${framePaths.length} frames with JoyTag`);

  // Read frames and prepare batch
  const batchImages: JoyTagBatchImage[] = [];
  for (let i = 0; i < framePaths.length; i++) {
    try {
      const imageBuffer = await readFile(framePaths[i]);
      const imageBase64 = imageBuffer.toString('base64');
      batchImages.push({
        index: i,
        imageBase64,
        timestamp: timestamps[i],
      });
    } catch (err) {
      console.warn(`[SegmentAnalyzer] Failed to read frame ${framePaths[i]}:`, err);
    }
  }

  // Process in batches of 10 for VRAM-constrained GPUs (6GB)
  const BATCH_SIZE = 10;
  const results: TagTimelineResult[] = [];

  for (let batchStart = 0; batchStart < batchImages.length; batchStart += BATCH_SIZE) {
    const batch = batchImages.slice(batchStart, batchStart + BATCH_SIZE);
    console.log(`[SegmentAnalyzer] Processing batch ${Math.floor(batchStart / BATCH_SIZE) + 1}/${Math.ceil(batchImages.length / BATCH_SIZE)}`);

    try {
      const batchResult = await backend.analyzeBatch(batch);

      for (const result of batchResult.results) {
        const tags: TagTimelineEntry[] = result.tags
          .filter(t => t.confidence >= config.tagThreshold)
          .slice(0, config.maxTagsPerFrame)
          .map(t => {
            const mapped = mapJoyTagToTaxonomy(t.tag);
            return {
              tag: t.tag,
              confidence: t.confidence,
              category: mapped?.category,
            };
          });

        // Extract dominant position and activity
        const positionTags = tags.filter(t =>
          t.category === 'position' || POSITION_TAGS.has(t.tag.replace(/_/g, ' '))
        );
        const activityTags = tags.filter(t =>
          t.category === 'activity' || ACTIVITY_TAGS.has(t.tag.replace(/_/g, ' '))
        );

        // Only consider position tags with high confidence for dominant position
        const highConfidencePositions = positionTags.filter(t => t.confidence >= config.positionMinConfidence);
        const bestPosition = highConfidencePositions.length > 0
          ? highConfidencePositions.reduce((a, b) => a.confidence > b.confidence ? a : b)
          : null;
        const dominantPosition = bestPosition ? bestPosition.tag.replace(/_/g, ' ') : null;
        const positionConfidence = bestPosition ? bestPosition.confidence : null;

        const dominantActivity = activityTags.length > 0
          ? activityTags.reduce((a, b) => a.confidence > b.confidence ? a : b).tag.replace(/_/g, ' ')
          : null;

        // Count performers from tags using the proper counting function
        const { count: performerCount, breakdown: performerBreakdown } = countPerformersFromTags(tags);

        // Calculate intensity based on activity tags
        let intensity = 5;
        if (activityTags.some(t => ['cumshot', 'facial', 'creampie', 'anal'].includes(t.tag.replace(/_/g, ' ')))) {
          intensity = 9;
        } else if (activityTags.some(t => ['deepthroat', 'facefuck', 'double penetration'].includes(t.tag.replace(/_/g, ' ')))) {
          intensity = 8;
        } else if (activityTags.some(t => ['vaginal', 'anal', 'blowjob'].includes(t.tag.replace(/_/g, ' ')))) {
          intensity = 7;
        } else if (activityTags.some(t => ['oral', 'handjob', 'fingering'].includes(t.tag.replace(/_/g, ' ')))) {
          intensity = 6;
        } else if (activityTags.some(t => ['kissing', 'groping'].includes(t.tag.replace(/_/g, ' ')))) {
          intensity = 4;
        }

        // Check for eye contact
        const hasEyeContact = tags.some(t =>
          t.tag.includes('looking_at_viewer') || t.tag.includes('eye_contact')
        );

        // Check for dialogue (open mouth, speaking)
        const hasDialogue = tags.some(t =>
          t.tag.includes('open_mouth') || t.tag.includes('speaking')
        );

        results.push({
          timestamp: result.timestamp ?? timestamps[result.index],
          tags,
          dominantPosition,
          dominantActivity,
          positionConfidence,
          performerCount,
          performerBreakdown,
          intensity,
          hasDialogue,
          hasEyeContact,
          framePath: framePaths[result.index],
        });
      }
    } catch (err) {
      console.error(`[SegmentAnalyzer] Batch analysis failed:`, err);
    }
  }

  // Sort by timestamp
  results.sort((a, b) => a.timestamp - b.timestamp);
  console.log(`[SegmentAnalyzer] Analyzed ${results.length} frames`);

  return results;
}

/**
 * Detect significant tag changes in the timeline
 */
export function detectTagChanges(
  timeline: TagTimelineResult[],
  config: SegmentAnalyzerConfig = DEFAULT_SEGMENT_ANALYZER_CONFIG
): TagChangePoint[] {
  const changes: TagChangePoint[] = [];

  if (timeline.length < 2) return changes;

  for (let i = 1; i < timeline.length; i++) {
    const prev = timeline[i - 1];
    const curr = timeline[i];

    // Position change
    if (prev.dominantPosition !== curr.dominantPosition && curr.dominantPosition) {
      changes.push({
        timestamp: curr.timestamp,
        changeType: 'position',
        fromValue: prev.dominantPosition || 'unknown',
        toValue: curr.dominantPosition,
      });
    }

    // Activity change (only track major changes)
    if (prev.dominantActivity !== curr.dominantActivity && curr.dominantActivity) {
      // Only record if it's a significant activity change
      const prevActivity = prev.dominantActivity || '';
      const currActivity = curr.dominantActivity;

      // Don't record minor transitions
      if (!isSimilarActivity(prevActivity, currActivity)) {
        changes.push({
          timestamp: curr.timestamp,
          changeType: 'activity',
          fromValue: prevActivity || 'unknown',
          toValue: currActivity,
        });
      }
    }

    // Performer count change
    if (prev.performerCount !== curr.performerCount) {
      changes.push({
        timestamp: curr.timestamp,
        changeType: 'performer_count',
        fromValue: prev.performerCount,
        toValue: curr.performerCount,
      });
    }

    // Intensity change (significant delta)
    if (Math.abs(prev.intensity - curr.intensity) >= 3) {
      changes.push({
        timestamp: curr.timestamp,
        changeType: 'intensity',
        fromValue: prev.intensity,
        toValue: curr.intensity,
      });
    }
  }

  return changes;
}

/**
 * Check if two activities are similar (to avoid recording minor transitions)
 */
function isSimilarActivity(a: string, b: string): boolean {
  // Group similar activities
  const oralGroup = ['blowjob', 'oral', 'deepthroat', 'facefuck'];
  const penetrationGroup = ['vaginal', 'sex', 'missionary', 'doggy style', 'cowgirl'];

  const aInOral = oralGroup.includes(a);
  const bInOral = oralGroup.includes(b);
  const aInPen = penetrationGroup.includes(a);
  const bInPen = penetrationGroup.includes(b);

  return (aInOral && bInOral) || (aInPen && bInPen);
}

/**
 * Parse transcript for vocal moments
 */
export function parseTranscriptForVocalMoments(
  transcript: TranscriptSegment[],
  config: SegmentAnalyzerConfig = DEFAULT_SEGMENT_ANALYZER_CONFIG
): VocalMoment[] {
  const moments: VocalMoment[] = [];

  for (const segment of transcript) {
    const text = segment.text.toLowerCase();
    const keywords: string[] = [];
    let category: VocalCategory | null = null;

    // Check for climax keywords
    for (const keyword of CLIMAX_KEYWORDS) {
      if (text.includes(keyword)) {
        keywords.push(keyword);
        category = 'climax';
      }
    }

    // Check for dirty talk patterns
    if (!category) {
      for (const pattern of DIRTY_TALK_PATTERNS) {
        if (pattern.test(text)) {
          keywords.push(pattern.source);
          category = 'dirty_talk';
          break;
        }
      }
    }

    // Check for interview/dialogue patterns
    if (!category) {
      for (const pattern of INTERVIEW_PATTERNS) {
        if (pattern.test(segment.text)) {  // Use original case for questions
          keywords.push('interview');
          category = 'interview';
          break;
        }
      }
    }

    // Default to dialogue if it's a full sentence
    if (!category && segment.text.length > 20 && /[.!?]$/.test(segment.text.trim())) {
      category = 'dialogue';
    }

    // Default to moan for short vocalizations
    if (!category && /^(oh|ah|mmm|yes|yeah|fuck|god)/i.test(text)) {
      category = 'moan';
    }

    if (category) {
      // Expand boundaries slightly (2s before, 2s after)
      const startTime = Math.max(0, segment.start - 2);
      const endTime = segment.end + 2;

      // Only include if meets minimum duration
      if (endTime - startTime >= config.minSegmentDuration) {
        moments.push({
          startTime,
          endTime,
          text: segment.text,
          category,
          keywords,
        });
      }
    }
  }

  // Merge overlapping moments of the same category
  return mergeOverlappingMoments(moments);
}

/**
 * Merge overlapping vocal moments
 */
function mergeOverlappingMoments(moments: VocalMoment[]): VocalMoment[] {
  if (moments.length < 2) return moments;

  // Sort by start time
  moments.sort((a, b) => a.startTime - b.startTime);

  const merged: VocalMoment[] = [];
  let current = moments[0];

  for (let i = 1; i < moments.length; i++) {
    const next = moments[i];

    // If same category and overlapping, merge
    if (next.category === current.category && next.startTime <= current.endTime + 2) {
      current = {
        startTime: current.startTime,
        endTime: Math.max(current.endTime, next.endTime),
        text: current.text + ' ' + next.text,
        category: current.category,
        keywords: [...new Set([...current.keywords, ...next.keywords])],
      };
    } else {
      merged.push(current);
      current = next;
    }
  }
  merged.push(current);

  return merged;
}

/**
 * Store tag timeline in database
 */
export async function storeTagTimeline(
  digestId: number,
  videoId: number,
  timeline: TagTimelineResult[]
): Promise<void> {
  console.log(`[SegmentAnalyzer] Storing ${timeline.length} timeline entries for digest ${digestId}`);

  // Delete existing entries for this digest
  await db.delete(schema.videoTagTimeline).where(eq(schema.videoTagTimeline.digestId, digestId));

  // Insert new entries
  for (const entry of timeline) {
    await db.insert(schema.videoTagTimeline).values({
      videoId,
      digestId,
      timestamp: entry.timestamp,
      tags: entry.tags,
      dominantPosition: entry.dominantPosition,
      performerCount: entry.performerCount,
      intensity: entry.intensity,
      hasDialogue: entry.hasDialogue,
      hasEyeContact: entry.hasEyeContact,
      framePath: entry.framePath,
    });
  }

  console.log(`[SegmentAnalyzer] Stored tag timeline`);
}

/**
 * Load tag timeline from database
 */
export async function loadTagTimeline(digestId: number): Promise<TagTimelineResult[]> {
  const entries = await db
    .select()
    .from(schema.videoTagTimeline)
    .where(eq(schema.videoTagTimeline.digestId, digestId))
    .orderBy(schema.videoTagTimeline.timestamp);

  return entries.map(e => {
    const tags = e.tags as TagTimelineEntry[];
    // Recompute performer breakdown from tags for backwards compatibility
    const { breakdown: performerBreakdown } = countPerformersFromTags(tags);

    return {
      timestamp: e.timestamp,
      tags,
      dominantPosition: e.dominantPosition,
      dominantActivity: null, // Computed on-the-fly from tags
      performerCount: e.performerCount ?? 1,
      performerBreakdown,
      intensity: e.intensity ?? 5,
      hasDialogue: e.hasDialogue ?? false,
      hasEyeContact: e.hasEyeContact ?? false,
      framePath: e.framePath ?? '',
    };
  });
}

/**
 * Full segment analysis pipeline
 */
export interface SegmentAnalysisResult {
  timeline: TagTimelineResult[];
  tagChanges: TagChangePoint[];
  vocalMoments: VocalMoment[];
  frameCount: number;
  duration: number;
}

export async function analyzeVideoForSegments(
  videoPath: string,
  digestId: number,
  videoId: number,
  transcript: TranscriptSegment[],
  config: SegmentAnalyzerConfig = DEFAULT_SEGMENT_ANALYZER_CONFIG,
  onProgress?: (stage: string, progress: number) => void
): Promise<SegmentAnalysisResult> {
  console.log(`[SegmentAnalyzer] Starting segment analysis for digest ${digestId}`);

  // Get video duration
  const { stdout: durationStr } = await execAsync(
    `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${videoPath}"`
  );
  const duration = parseFloat(durationStr.trim());

  onProgress?.('extracting', 0);

  // Extract frames for timeline
  const { framePaths, timestamps, frameDir } = await extractFramesForTimeline(
    videoPath,
    digestId,
    config.frameInterval
  );

  onProgress?.('extracting', 100);
  onProgress?.('analyzing', 0);

  // Analyze frames with JoyTag
  const timeline = await analyzeFramesWithJoyTag(framePaths, timestamps, config);

  onProgress?.('analyzing', 100);
  onProgress?.('detecting', 0);

  // Detect tag changes
  const tagChanges = detectTagChanges(timeline, config);

  // Parse transcript for vocal moments
  const vocalMoments = parseTranscriptForVocalMoments(transcript, config);

  onProgress?.('detecting', 100);
  onProgress?.('storing', 0);

  // Store timeline in database
  await storeTagTimeline(digestId, videoId, timeline);

  onProgress?.('storing', 100);

  console.log(`[SegmentAnalyzer] Analysis complete: ${timeline.length} frames, ${tagChanges.length} changes, ${vocalMoments.length} vocal moments`);

  return {
    timeline,
    tagChanges,
    vocalMoments,
    frameCount: framePaths.length,
    duration,
  };
}
