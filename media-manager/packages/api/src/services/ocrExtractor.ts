/**
 * OCR Text Extraction Service
 *
 * Uses Tesseract OCR (installed in API container) to extract text from
 * credit screens, title cards, and overlays detected by JoyTag analysis.
 *
 * Only processes frames identified as text-heavy via JoyTag tags like
 * text_focus, text-only_page, english_text + no_humans.
 * Runs on CPU only - zero GPU contention.
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import { access } from 'fs/promises';
import { db, schema } from '../db/index.js';
import type { TagTimelineResult } from './segmentAnalyzer.js';

const execFileAsync = promisify(execFile);

// Thresholds for identifying text-heavy frames from JoyTag tags
const TEXT_FOCUS_THRESHOLD = 0.60;
const TEXT_ONLY_PAGE_THRESHOLD = 0.60;
const ENGLISH_TEXT_THRESHOLD = 0.50;
const NO_HUMANS_THRESHOLD = 0.60;
const MIN_OCR_CONFIDENCE = 50;

// Common non-name words to filter out during name extraction
const NON_NAME_WORDS = new Set([
  'director', 'directed', 'producer', 'produced', 'written',
  'starring', 'featuring', 'with', 'presents', 'production',
  'productions', 'entertainment', 'studios', 'studio', 'films',
  'film', 'video', 'videos', 'scene', 'episode', 'chapter',
  'copyright', 'all', 'rights', 'reserved', 'www', 'com',
  'the', 'and', 'for', 'from', 'this', 'that',
]);

export interface OcrConfig {
  /** Minimum JoyTag confidence for text_focus tag (default: 0.60) */
  textFocusThreshold: number;
  /** Minimum Tesseract confidence to accept a word (default: 50) */
  minOcrConfidence: number;
  /** Maximum frames to OCR per video (default: 30) */
  maxFrames: number;
}

export const DEFAULT_OCR_CONFIG: OcrConfig = {
  textFocusThreshold: TEXT_FOCUS_THRESHOLD,
  minOcrConfidence: MIN_OCR_CONFIDENCE,
  maxFrames: 30,
};

export interface OcrFrameResult {
  frameIndex: number;
  timestamp: number;
  framePath: string;
  text: string;
  confidence: number;
  textType: 'credits' | 'title_card' | 'overlay' | 'unknown';
}

export interface TextHeavyFrame {
  frameIndex: number;
  timestamp: number;
  framePath: string;
  reason: string;
}

/**
 * Check if the tesseract binary is available in the container
 */
export async function isTesseractAvailable(): Promise<boolean> {
  try {
    await execFileAsync('tesseract', ['--version']);
    return true;
  } catch {
    return false;
  }
}

/**
 * Filter JoyTag timeline for text-heavy frames suitable for OCR.
 *
 * Identifies frames where:
 * - text_focus >= 0.60
 * - text-only_page >= 0.60
 * - english_text >= 0.50 AND no_humans >= 0.60
 */
export function filterTextHeavyFrames(
  timeline: TagTimelineResult[],
  config: OcrConfig = DEFAULT_OCR_CONFIG
): TextHeavyFrame[] {
  const frames: TextHeavyFrame[] = [];

  for (let i = 0; i < timeline.length; i++) {
    const entry = timeline[i];
    const tagMap = new Map<string, number>();

    for (const tag of entry.tags) {
      tagMap.set(tag.tag, tag.confidence);
    }

    const textFocus = tagMap.get('text_focus') ?? 0;
    const textOnlyPage = tagMap.get('text-only_page') ?? 0;
    const englishText = tagMap.get('english_text') ?? 0;
    const noHumans = tagMap.get('no_humans') ?? 0;

    let reason: string | null = null;

    if (textFocus >= config.textFocusThreshold) {
      reason = `text_focus(${(textFocus * 100).toFixed(0)}%)`;
    } else if (textOnlyPage >= TEXT_ONLY_PAGE_THRESHOLD) {
      reason = `text-only_page(${(textOnlyPage * 100).toFixed(0)}%)`;
    } else if (englishText >= ENGLISH_TEXT_THRESHOLD && noHumans >= NO_HUMANS_THRESHOLD) {
      reason = `english_text(${(englishText * 100).toFixed(0)}%)+no_humans(${(noHumans * 100).toFixed(0)}%)`;
    }

    if (reason) {
      frames.push({
        frameIndex: i,
        timestamp: entry.timestamp,
        framePath: entry.framePath,
        reason,
      });
    }
  }

  // Limit to maxFrames
  if (frames.length > config.maxFrames) {
    return frames.slice(0, config.maxFrames);
  }

  return frames;
}

/**
 * Extract text from a single frame using Tesseract OCR.
 * Uses PSM 6 (assume a single uniform block of text) and TSV output for confidence data.
 */
export async function extractTextFromFrame(
  framePath: string,
  minConfidence: number = MIN_OCR_CONFIDENCE
): Promise<{ text: string; confidence: number } | null> {
  try {
    // Verify file exists
    await access(framePath);

    // Run tesseract with TSV output for per-word confidence
    const { stdout } = await execFileAsync('tesseract', [
      framePath, 'stdout', '--psm', '6', 'tsv',
    ], { timeout: 15000 });

    // Parse TSV output: level, page_num, block_num, par_num, line_num, word_num, left, top, width, height, conf, text
    const lines = stdout.trim().split('\n');
    if (lines.length <= 1) return null; // Header only

    const words: { text: string; confidence: number }[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split('\t');
      if (cols.length < 12) continue;

      const conf = parseFloat(cols[10]);
      const text = cols[11]?.trim();

      if (!text || text.length === 0) continue;
      if (conf < minConfidence) continue;

      words.push({ text, confidence: conf });
    }

    if (words.length === 0) return null;

    const fullText = words.map(w => w.text).join(' ');
    const avgConfidence = words.reduce((sum, w) => sum + w.confidence, 0) / words.length;

    return { text: fullText, confidence: avgConfidence };
  } catch (err) {
    // Non-fatal - frame might not exist or tesseract might fail on it
    return null;
  }
}

/**
 * Classify text type based on content patterns
 */
export function classifyTextType(text: string): 'credits' | 'title_card' | 'overlay' | 'unknown' {
  const lower = text.toLowerCase();

  // Credits patterns
  if (/starring|featuring|directed|produced|written|cast|crew/i.test(lower)) {
    return 'credits';
  }

  // Title card patterns
  if (/presents|production|episode|scene|chapter/i.test(lower)) {
    return 'title_card';
  }

  // If it has mostly names (capitalized words), likely credits
  const capitalizedWords = text.match(/\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}/g);
  if (capitalizedWords && capitalizedWords.length >= 2) {
    return 'credits';
  }

  // Short text on video is probably overlay
  if (text.length < 50) {
    return 'overlay';
  }

  return 'unknown';
}

/**
 * Extract performer names from OCR text using heuristics.
 *
 * Looks for:
 * - "Starring:", "Featuring:", "With:" patterns
 * - Capitalized "Firstname Lastname" patterns
 */
export function extractPerformerNamesFromOcr(allText: string[]): string[] {
  const names = new Set<string>();

  for (const text of allText) {
    // Pattern 1: "Starring: Name1, Name2" or "Featuring Name1 & Name2"
    const labelPatterns = [
      /(?:starring|featuring|with|cast)[:\s]+(.+)/gi,
    ];

    for (const pattern of labelPatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const nameList = match[1];
        // Split by common delimiters
        const parts = nameList.split(/[,&\/]|\band\b/i);
        for (const part of parts) {
          const cleaned = part.trim();
          // Must look like a name: 2+ words, starts with uppercase
          if (/^[A-Z][a-z]+\s+[A-Z][a-z]+/.test(cleaned)) {
            const name = cleaned.replace(/[^a-zA-Z\s'-]/g, '').trim();
            if (name.length >= 4 && !isNonNameWord(name)) {
              names.add(name);
            }
          }
        }
      }
    }

    // Pattern 2: Standalone "Firstname Lastname" (2-3 words, all capitalized)
    const namePattern = /\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){1,2})\b/g;
    let match;
    while ((match = namePattern.exec(text)) !== null) {
      const candidate = match[1];
      if (!isNonNameWord(candidate)) {
        names.add(candidate);
      }
    }
  }

  return Array.from(names);
}

/**
 * Check if a candidate name is actually a common non-name phrase
 */
function isNonNameWord(candidate: string): boolean {
  const words = candidate.toLowerCase().split(/\s+/);
  return words.every(w => NON_NAME_WORDS.has(w));
}

/**
 * Store OCR results in the database
 */
export async function storeOcrResults(
  digestId: number,
  videoId: number,
  results: OcrFrameResult[]
): Promise<void> {
  if (results.length === 0) return;

  const values = results.map(r => ({
    digestId,
    videoId,
    frameIndex: r.frameIndex,
    timestamp: r.timestamp,
    extractedText: r.text,
    confidence: r.confidence,
    textType: r.textType,
    sourceFrame: r.framePath,
  }));

  await db.insert(schema.videoOcrResults).values(values);
}
