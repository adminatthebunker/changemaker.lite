/**
 * Prompt Builder Service
 *
 * Builds content-aware prompts by extracting key info from digest frame analyses.
 * Optimized for CLIP's 77 token limit - prioritizes:
 * 1. Position (from selected clip)
 * 2. Performer count
 * 3. Top 10 JoyTags
 */

import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema.js';
import type { FrameAnalysis } from '../db/schema.js';

type Database = NodePgDatabase<typeof schema>;

interface ContentContext {
  position?: string;
  performerCount?: number;
  performerBreakdown?: { women: number; men: number };
  joyTags: string[];
}

interface EnhancedPrompts {
  positive: string;
  negative: string;
}

interface StylePrompts {
  positive: string;
  negative: string;
}

/**
 * Extract top JoyTags from frames by confidence.
 * Only uses JoyTag data, not vision-extracted tags (those are often verbose).
 */
function extractTopJoyTags(frames: FrameAnalysis[], maxTags: number = 10): string[] {
  const tagConfidence = new Map<string, number>();

  for (const frame of frames) {
    for (const tag of frame.joytagTags || []) {
      // Normalize: keep underscores for SD prompt compatibility
      const normalized = tag.tag.toLowerCase();
      const current = tagConfidence.get(normalized) || 0;
      tagConfidence.set(normalized, Math.max(current, tag.confidence));
    }
  }

  // Sort by confidence and take top N
  return Array.from(tagConfidence.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTags)
    .map(([tag]) => tag);
}

/**
 * Get most common performer count across frames.
 */
function getPerformerInfo(frames: FrameAnalysis[]): {
  count?: number;
  breakdown?: { women: number; men: number };
} {
  if (frames.length === 0) return {};

  // Count occurrences of each performer count
  const countFreq = new Map<number, number>();
  const breakdowns: Array<{ women: number; men: number }> = [];

  for (const frame of frames) {
    if (frame.performerCount !== undefined) {
      countFreq.set(frame.performerCount, (countFreq.get(frame.performerCount) || 0) + 1);
    }
    if (frame.performerBreakdown) {
      breakdowns.push(frame.performerBreakdown);
    }
  }

  // Get most common count
  let mostCommonCount: number | undefined;
  let maxFreq = 0;
  for (const [count, freq] of countFreq.entries()) {
    if (freq > maxFreq) {
      maxFreq = freq;
      mostCommonCount = count;
    }
  }

  // Average breakdown if available
  let avgBreakdown: { women: number; men: number } | undefined;
  if (breakdowns.length > 0) {
    const totalWomen = breakdowns.reduce((sum, b) => sum + b.women, 0);
    const totalMen = breakdowns.reduce((sum, b) => sum + b.men, 0);
    avgBreakdown = {
      women: Math.round(totalWomen / breakdowns.length),
      men: Math.round(totalMen / breakdowns.length),
    };
  }

  return {
    count: mostCommonCount,
    breakdown: avgBreakdown,
  };
}

/**
 * Get most common position across frames.
 */
function getMostCommonPosition(frames: FrameAnalysis[], clipPosition?: string): string | undefined {
  // Prefer clip-level position if available
  if (clipPosition) return clipPosition;

  const positionFreq = new Map<string, number>();

  for (const frame of frames) {
    if (frame.position && frame.position !== 'unknown' && frame.position !== 'n/a') {
      const normalized = frame.position.toLowerCase();
      positionFreq.set(normalized, (positionFreq.get(normalized) || 0) + 1);
    }
  }

  if (positionFreq.size === 0) return undefined;

  // Return most common
  return Array.from(positionFreq.entries())
    .sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * Build content context from digest data for a specific clip.
 */
async function buildContentContext(
  clipId: number,
  db: Database
): Promise<ContentContext | null> {
  // Fetch generated clip -> selected clip -> digest
  const generatedClip = await db.query.digestGeneratedClips.findFirst({
    where: eq(schema.digestGeneratedClips.id, clipId),
  });

  if (!generatedClip) return null;

  const selectedClip = await db.query.digestSelectedClips.findFirst({
    where: eq(schema.digestSelectedClips.id, generatedClip.selectedClipId),
  });

  if (!selectedClip) return null;

  const digest = await db.query.videoDigests.findFirst({
    where: eq(schema.videoDigests.id, generatedClip.digestId),
  });

  if (!digest || !digest.frameAnalyses) return null;

  // Filter frames within clip time range
  const clipFrames = digest.frameAnalyses.filter(
    f => f.timestamp >= selectedClip.startTime && f.timestamp <= selectedClip.endTime
  );

  const framesToUse = clipFrames.length > 0 ? clipFrames : digest.frameAnalyses;

  // Extract focused content
  const performerInfo = getPerformerInfo(framesToUse);
  const position = getMostCommonPosition(framesToUse, selectedClip.position || undefined);
  const joyTags = extractTopJoyTags(framesToUse, 10);

  return {
    position,
    performerCount: performerInfo.count,
    performerBreakdown: performerInfo.breakdown,
    joyTags,
  };
}

/**
 * Format content context into a concise prompt section.
 * Keeps it short to stay within CLIP's 77 token limit.
 */
function formatContentSection(context: ContentContext): string {
  const parts: string[] = [];

  // Add performer count (e.g., "2 women" or "1 woman 1 man")
  if (context.performerBreakdown) {
    const { women, men } = context.performerBreakdown;
    if (women > 0 && men === 0) {
      parts.push(`${women} ${women === 1 ? 'woman' : 'women'}`);
    } else if (men > 0 && women === 0) {
      parts.push(`${men} ${men === 1 ? 'man' : 'men'}`);
    } else if (women > 0 && men > 0) {
      parts.push(`${women} ${women === 1 ? 'woman' : 'women'} ${men} ${men === 1 ? 'man' : 'men'}`);
    }
  } else if (context.performerCount) {
    parts.push(`${context.performerCount} ${context.performerCount === 1 ? 'person' : 'people'}`);
  }

  // Add position (e.g., "doggy style")
  if (context.position) {
    parts.push(context.position);
  }

  // Add top JoyTags
  if (context.joyTags.length > 0) {
    parts.push(context.joyTags.join(', '));
  }

  return parts.join(', ');
}

/**
 * Build content-aware prompts by merging digest content with style prompts.
 *
 * Format: "[performers], [position], [tags], [style prompt]"
 * Optimized for CLIP's 77 token limit.
 *
 * @param clipId - The digest generated clip ID
 * @param stylePrompts - The style prompts from the preset
 * @param db - Database connection
 * @returns Enhanced prompts, or original prompts if no digest data available
 */
export async function buildContentAwarePrompts(
  clipId: number,
  stylePrompts: StylePrompts,
  db: Database
): Promise<EnhancedPrompts> {
  try {
    const context = await buildContentContext(clipId, db);

    if (!context || (context.joyTags.length === 0 && !context.position && !context.performerCount)) {
      console.log(`[PromptBuilder] No content context for clip ${clipId}, using style-only prompts`);
      return stylePrompts;
    }

    const contentSection = formatContentSection(context);

    if (!contentSection) {
      return stylePrompts;
    }

    // Merge content with style (content first, then style)
    const enhancedPositive = `${contentSection}, ${stylePrompts.positive}`;

    console.log(`[PromptBuilder] Enhanced prompt for clip ${clipId}:`);
    console.log(`  Content: ${contentSection}`);
    console.log(`  Position: ${context.position || 'none'}`);
    console.log(`  Performers: ${context.performerCount || 'unknown'}`);
    console.log(`  JoyTags: ${context.joyTags.length}`);

    return {
      positive: enhancedPositive,
      negative: stylePrompts.negative,
    };
  } catch (error) {
    console.error(`[PromptBuilder] Error building content-aware prompts for clip ${clipId}:`, error);
    return stylePrompts;
  }
}

/**
 * Check if a clip has digest data available for prompt enhancement.
 */
export async function hasDigestData(clipId: number, db: Database): Promise<boolean> {
  const generatedClip = await db.query.digestGeneratedClips.findFirst({
    where: eq(schema.digestGeneratedClips.id, clipId),
    columns: { digestId: true },
  });

  if (!generatedClip?.digestId) return false;

  const digest = await db.query.videoDigests.findFirst({
    where: eq(schema.videoDigests.id, generatedClip.digestId),
    columns: { frameAnalyses: true },
  });

  return !!(digest?.frameAnalyses && digest.frameAnalyses.length > 0);
}
