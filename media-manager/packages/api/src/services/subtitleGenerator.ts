/**
 * Subtitle Generator Service
 *
 * Generates ASS (Advanced SubStation Alpha) subtitle files from transcript segments
 * for burning captions into video clips.
 */

import { writeFile, unlink } from 'fs/promises';
import { join } from 'path';
import type { CaptionStyle, CaptionPosition, CaptionSize } from '../db/schema.js';

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptEdit {
  index: number;
  text: string;
}

// Font size mapping (for 1080p resolution)
const FONT_SIZES: Record<CaptionSize, number> = {
  small: 18,
  medium: 24,
  large: 32,
};

// ASS alignment values: 1-3 (bottom), 4-6 (middle), 7-9 (top)
// Position 2 = bottom center, Position 8 = top center
const POSITION_ALIGNMENT: Record<CaptionPosition, number> = {
  bottom: 2,
  top: 8,
};

// Margin from edge in pixels
const POSITION_MARGIN: Record<CaptionPosition, number> = {
  bottom: 40,
  top: 20,
};

/**
 * Format time to ASS format: H:MM:SS.CC (centiseconds)
 */
function formatASSTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.round((seconds % 1) * 100);

  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/**
 * Escape text for ASS format
 * - Backslash must be escaped
 * - Newlines converted to \N
 * - Curly braces need escaping to avoid override tags
 */
function escapeASSText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\N')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}');
}

/**
 * Generate ASS header with style definitions
 */
function generateASSHeader(style: CaptionStyle): string {
  const fontSize = FONT_SIZES[style.fontSize];
  const alignment = POSITION_ALIGNMENT[style.position];
  const marginV = POSITION_MARGIN[style.position];

  // Semi-transparent black background box (BackColour alpha)
  // Alpha in ASS is &HAABBGGRR format, where AA is alpha (00 = opaque, FF = transparent)
  // Using 80 for ~50% opacity
  const bgAlpha = '80';

  return `[Script Info]
Title: Auto-generated captions
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: 1920
PlayResY: 1080
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,${fontSize},&H00FFFFFF,&H000000FF,&H00000000,&H${bgAlpha}000000,-1,0,0,0,100,100,0,0,3,2,1,${alignment},10,10,${marginV},1`;
}

/**
 * Generate ASS file content from transcript segments
 *
 * @param transcript - Array of transcript segments with timing
 * @param clipStart - Start time of the clip in the original video (seconds)
 * @param clipDuration - Duration of the clip (seconds)
 * @param style - Caption styling options
 * @param edits - Optional array of edits to apply to transcript text
 */
export function generateASSContent(
  transcript: TranscriptSegment[],
  clipStart: number,
  clipDuration: number,
  style: CaptionStyle,
  edits?: TranscriptEdit[]
): string {
  const clipEnd = clipStart + clipDuration;

  // Apply edits to transcript
  const editMap = new Map(edits?.map((e) => [e.index, e.text]) ?? []);

  // Filter segments that overlap with clip range
  const relevantSegments = transcript
    .map((seg, index) => ({
      ...seg,
      text: editMap.get(index) ?? seg.text,
      originalIndex: index,
    }))
    .filter((seg) => seg.end > clipStart && seg.start < clipEnd);

  // Generate header
  const header = generateASSHeader(style);

  // Generate events
  const eventsHeader =
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text';

  const events = relevantSegments.map((seg) => {
    // Adjust timing relative to clip start
    const relativeStart = Math.max(0, seg.start - clipStart);
    const relativeEnd = Math.min(clipDuration, seg.end - clipStart);

    const startTime = formatASSTime(relativeStart);
    const endTime = formatASSTime(relativeEnd);
    const escapedText = escapeASSText(seg.text.trim());

    return `Dialogue: 0,${startTime},${endTime},Default,,0,0,0,,${escapedText}`;
  });

  return `${header}

[Events]
${eventsHeader}
${events.join('\n')}`;
}

/**
 * Generate ASS file and write to disk
 *
 * @param transcript - Array of transcript segments with timing
 * @param clipStart - Start time of the clip in the original video (seconds)
 * @param clipDuration - Duration of the clip (seconds)
 * @param style - Caption styling options
 * @param edits - Optional array of edits to apply to transcript text
 * @param outputDir - Directory to write the ASS file (defaults to /tmp)
 * @returns Path to the generated ASS file
 */
export async function generateASSFile(
  transcript: TranscriptSegment[],
  clipStart: number,
  clipDuration: number,
  style: CaptionStyle,
  edits?: TranscriptEdit[],
  outputDir: string = '/tmp'
): Promise<string> {
  const content = generateASSContent(transcript, clipStart, clipDuration, style, edits);

  const filename = `captions_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.ass`;
  const assPath = join(outputDir, filename);

  await writeFile(assPath, content, 'utf-8');

  return assPath;
}

/**
 * Clean up ASS file after use
 */
export async function cleanupASSFile(assPath: string): Promise<void> {
  try {
    await unlink(assPath);
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Get default caption style
 */
export function getDefaultCaptionStyle(): CaptionStyle {
  return {
    position: 'bottom',
    fontSize: 'medium',
  };
}
