/**
 * Scene Release Parser Service
 *
 * Parses scene release format filenames (e.g., vixen.26.02.01.molly.little.xxx.mp4)
 * using regex patterns first, with LLM fallback for unparseable filenames.
 *
 * The LLM is only called when:
 * 1. Standard regex parsing fails
 * 2. Filename is random numbers/hash
 * 3. No recognizable patterns found
 *
 * When called, the LLM uses context from digest processing:
 * - JoyTag tags (visual cues)
 * - Whisper transcript (spoken names)
 * - Face detection matches (identified performers)
 */

import { getDigestTextModel } from './modelSettings.js';
import { ensureContainerRunning } from './containerManager.js';
import { appendDigestLog } from '../routes/digests.js';
import { appendToLog } from './digest/frameExtractor.js';

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://ollama:11434';
const LLM_TIMEOUT_MS = 90000;
const MODEL_WARMUP_TIMEOUT_MS = 120000;

// Common studio names for validation
const KNOWN_STUDIOS = [
  'vixen', 'blacked', 'tushy', 'deeper', 'slayed', 'milfy',
  'brazzers', 'realitykings', 'naughtyamerica', 'bangbros',
  'teamskeet', 'mofos', 'digitalplayground', 'wicked',
  'evilangel', 'julesjordan', 'manuelferrara', 'hardx',
  'puretaboo', 'adulttime', 'girlsway', 'sweetsinner',
  'nubiles', 'passion-hd', 'babes', 'x-art',
];

// Release tags to strip from filenames
const RELEASE_TAGS = [
  'xxx', 'mp4', 'x264', 'x265', 'hevc', 'avc',
  '1080p', '720p', '480p', '4k', '2160p',
  'web', 'webrip', 'web-dl', 'hdtv',
  'rarbg', 'sparks', 'sexors', 'kleenex',
];

export interface ExtractedTranscriptName {
  name: string;
  timestampSeconds: number;
  context?: string;
}

export interface ParsedSceneRelease {
  studio: string | null;
  performers: string[];
  title: string | null;
  date: string | null;  // YYYY-MM-DD format
  confidence: number;   // 0.0-1.0
  method: 'llm' | 'regex' | 'hybrid';
  rawResponse?: string;
  extractedNames?: ExtractedTranscriptName[];
}

export interface ParseContext {
  filename: string;
  joytagTags: string[];           // Tags from JoyTag timeline
  transcript: string | null;       // Whisper transcription
  timestampedTranscript?: { start: number; end: number; text: string }[];
  detectedPerformers: string[];    // Names from face detection
  centroidMatches: string[];       // Names from centroid matching
  ocrText?: string[];              // Raw OCR text from credit screens/title cards
  ocrPerformerNames?: string[];    // Performer names extracted from OCR text
}

export interface SceneReleaseParseOptions {
  digestId?: number;           // For logging to digest
  unloadModelAfter?: boolean;  // Free VRAM after parse (default: true for final step)
  verifyPerformers?: boolean;  // Check against performers table
}

export interface ParseResult {
  success: boolean;
  parsed: ParsedSceneRelease | null;
  error?: string;
}

/**
 * Check if a filename matches scene release format
 * e.g., vixen.26.02.01.molly.little.and.xxlayna.marie.tiny.bffs.xxx.mp4
 */
export function isSceneReleaseFormat(filename: string): boolean {
  // Must have multiple dot-separated segments (at least 5 dots)
  const dotCount = (filename.match(/\./g) || []).length;
  if (dotCount < 5) return false;

  // Must have a date pattern: YY.MM.DD or YYYY.MM.DD
  const hasDatePattern = /\.\d{2}\.\d{2}\.\d{2}\.|\.\d{4}\.\d{2}\.\d{2}\./.test(filename);
  if (!hasDatePattern) return false;

  // Must NOT already be in standardized format (contains " - ")
  if (filename.includes(' - ')) return false;

  // Should have release tags
  const lowerFilename = filename.toLowerCase();
  const hasReleaseTag = RELEASE_TAGS.some(tag =>
    lowerFilename.includes(`.${tag}.`) || lowerFilename.endsWith(`.${tag}`)
  );

  return hasDatePattern || hasReleaseTag;
}

/**
 * Check if a filename is unparseable (random hash, numbers only, etc.)
 */
export function isUnparseableFilename(filename: string): boolean {
  const nameWithoutExt = filename.replace(/\.mp4$/i, '');

  // Random hex hash (8+ characters)
  if (/^[0-9a-f]{8,}$/i.test(nameWithoutExt)) return true;

  // No letters at all (just numbers, dots, underscores)
  if (!/[a-zA-Z]{3,}/.test(nameWithoutExt)) return true;

  // Very short (likely truncated or meaningless)
  if (nameWithoutExt.length < 10) return true;

  // UUID-like pattern
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(nameWithoutExt)) {
    return true;
  }

  return false;
}

/**
 * Parse scene release filename using regex
 * Format: studio.YY.MM.DD.performer1.and.performer2.title.words.xxx.mp4
 */
export function parseSceneReleaseRegex(filename: string): ParsedSceneRelease | null {
  const lowerFilename = filename.toLowerCase();

  // Remove extension
  let name = filename.replace(/\.mp4$/i, '');

  // Find and extract date
  let date: string | null = null;
  const dateMatch = name.match(/\.(\d{2})\.(\d{2})\.(\d{2})\./) ||
                    name.match(/\.(\d{4})\.(\d{2})\.(\d{2})\./);

  if (dateMatch) {
    if (dateMatch[1].length === 2) {
      // YY.MM.DD format - assume 20XX
      const year = parseInt(dateMatch[1]) > 50 ? `19${dateMatch[1]}` : `20${dateMatch[1]}`;
      date = `${year}-${dateMatch[2]}-${dateMatch[3]}`;
    } else {
      // YYYY.MM.DD format
      date = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
    }
  }

  // Split by dots
  const parts = name.split('.');

  // Find studio (first part, or first part that matches known studios)
  let studio: string | null = null;
  let studioIndex = 0;

  for (let i = 0; i < Math.min(3, parts.length); i++) {
    if (KNOWN_STUDIOS.includes(parts[i].toLowerCase())) {
      studio = capitalizeWord(parts[i]);
      studioIndex = i;
      break;
    }
  }

  // If no known studio, use first part
  if (!studio && parts.length > 0) {
    studio = capitalizeWord(parts[0]);
    studioIndex = 0;
  }

  // Find date position to know where performers start
  let dateEndIndex = studioIndex + 1;
  if (dateMatch) {
    const dateStr = dateMatch[0].replace(/^\.|\.$/g, '');
    const dateParts = dateStr.split('.');
    for (let i = studioIndex + 1; i < parts.length; i++) {
      if (parts[i] === dateParts[0] && parts[i + 1] === dateParts[1] && parts[i + 2] === dateParts[2]) {
        dateEndIndex = i + 3;
        break;
      }
    }
  }

  // Find where release tags start (working backwards)
  let releaseTagStartIndex = parts.length;
  for (let i = parts.length - 1; i >= 0; i--) {
    if (RELEASE_TAGS.includes(parts[i].toLowerCase())) {
      releaseTagStartIndex = i;
    } else {
      break;
    }
  }

  // Content between date and release tags
  const contentParts = parts.slice(dateEndIndex, releaseTagStartIndex);

  // Find performers (look for "and" separator or common patterns)
  const performers: string[] = [];
  let titleStartIndex = 0;

  // Look for "and" to split performers
  const andIndex = contentParts.findIndex(p => p.toLowerCase() === 'and');

  if (andIndex > 0) {
    // Two performers separated by "and"
    // Try to find first performer (usually 2 words: firstname.lastname)
    const firstPerformer = contentParts.slice(0, andIndex);
    const secondPerformerAndTitle = contentParts.slice(andIndex + 1);

    // Heuristic: performer names are usually 2 parts
    if (firstPerformer.length >= 2) {
      performers.push(capitalizeWords(firstPerformer.slice(0, 2).join(' ')));
    } else if (firstPerformer.length === 1) {
      performers.push(capitalizeWord(firstPerformer[0]));
    }

    // Second performer - also likely 2 parts
    if (secondPerformerAndTitle.length >= 2) {
      performers.push(capitalizeWords(secondPerformerAndTitle.slice(0, 2).join(' ')));
      titleStartIndex = andIndex + 3; // after "and" + 2 name parts
    } else if (secondPerformerAndTitle.length === 1) {
      performers.push(capitalizeWord(secondPerformerAndTitle[0]));
      titleStartIndex = andIndex + 2;
    }
  } else {
    // Single performer or unclear - assume first 2 parts are performer
    if (contentParts.length >= 2) {
      performers.push(capitalizeWords(contentParts.slice(0, 2).join(' ')));
      titleStartIndex = 2;
    } else if (contentParts.length === 1) {
      performers.push(capitalizeWord(contentParts[0]));
      titleStartIndex = 1;
    }
  }

  // Remaining parts are the title
  const titleParts = contentParts.slice(titleStartIndex);
  const title = titleParts.length > 0
    ? capitalizeWords(titleParts.join(' '))
    : null;

  // Calculate confidence based on what we found
  let confidence = 0.5;
  if (studio && KNOWN_STUDIOS.includes(studio.toLowerCase())) confidence += 0.15;
  if (date) confidence += 0.15;
  if (performers.length > 0) confidence += 0.1;
  if (title) confidence += 0.1;

  return {
    studio,
    performers,
    title,
    date,
    confidence,
    method: 'regex',
  };
}

/**
 * Format seconds to M:SS for transcript display
 */
function formatTimestamp(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Build context-aware prompt for LLM parsing
 */
function buildContextAwarePrompt(filename: string, context: ParseContext): string {
  let prompt = `Identify the studio and performers for this video. Respond ONLY with valid JSON:

{
  "studio": "production studio name or null",
  "performers": ["performer full names"] or [],
  "title": "descriptive title or null",
  "confidence": 0.0-1.0,
  "transcript_names": [{"name": "Full Name", "time": 123.4}] or []
}

FILENAME: ${filename}
`;

  // Add context from face detection
  if (context.detectedPerformers.length > 0) {
    prompt += `\nFACE DETECTION matched these performers: ${context.detectedPerformers.join(', ')}`;
  }
  if (context.centroidMatches.length > 0) {
    prompt += `\nCENTROID MATCHES (possible performers): ${context.centroidMatches.join(', ')}`;
  }

  // Add context from JoyTag (filter to potentially relevant tags)
  if (context.joytagTags.length > 0) {
    // Get unique tags that might be names or studios
    const uniqueTags = [...new Set(context.joytagTags)];
    const relevantTags = uniqueTags.filter(t =>
      t.includes('_') || /^[A-Z]/.test(t) || t.length > 10
    ).slice(0, 20);
    if (relevantTags.length > 0) {
      prompt += `\nVISUAL TAGS: ${relevantTags.join(', ')}`;
    }
  }

  // Add transcript with timestamps if available, otherwise fall back to flat text
  if (context.timestampedTranscript && context.timestampedTranscript.length > 0) {
    // Select first 10 segments
    const firstSegments = context.timestampedTranscript.slice(0, 10);
    // Find up to 5 additional segments with capitalized words (potential names)
    const nameCandidate = /\b[A-Z][a-z]{2,}/;
    const extraSegments = context.timestampedTranscript.slice(10)
      .filter(s => nameCandidate.test(s.text))
      .slice(0, 5);
    const selectedSegments = [...firstSegments, ...extraSegments];

    let transcriptText = selectedSegments
      .map(s => `[${formatTimestamp(s.start)}] ${s.text.trim()}`)
      .join('\n');
    // Cap at 800 chars
    if (transcriptText.length > 800) {
      transcriptText = transcriptText.substring(0, 800) + '...';
    }
    prompt += `\nTIMESTAMPED TRANSCRIPT:\n${transcriptText}`;
  } else if (context.transcript) {
    const excerpt = context.transcript.substring(0, 500);
    prompt += `\nTRANSCRIPT EXCERPT: "${excerpt}"`;
  }

  // Add OCR text from credit screens/title cards
  if (context.ocrText && context.ocrText.length > 0) {
    const ocrExcerpt = context.ocrText.join('\n').substring(0, 500);
    prompt += `\nOCR TEXT FROM CREDIT SCREENS:\n${ocrExcerpt}`;
  }
  if (context.ocrPerformerNames && context.ocrPerformerNames.length > 0) {
    prompt += `\nPERFORMER NAMES FROM OCR: ${context.ocrPerformerNames.join(', ')}`;
  }

  prompt += `

RULES:
- ONLY include information you can directly identify from the provided context (filename, face detection, transcript, tags)
- NEVER guess or hallucinate studio names or performer names - if you are not confident, use null / empty array
- If face detection matched performers, those are likely correct - use them
- Filename may be a scene release format (studio.date.performers.title.xxx.mp4)
- Filename may be random numbers/hash - rely on other context to identify
- Capitalize performer names properly: "molly little" -> "Molly Little"
- Return confidence based on how certain you are (face matches = high, guessing = very low)
- If no studio can be identified from the filename or context, set studio to null
- If no performers can be identified, set performers to an empty array []
- If truly unknown, return null for fields and low confidence (< 0.3). It is BETTER to return null than to guess wrong
- Extract actual person names heard in the transcript with their approximate timestamps in transcript_names
- If no names are heard in the transcript, return an empty transcript_names array
`;

  return prompt;
}

/**
 * Parse JSON response from LLM
 */
function parseJsonResponse(response: string): ParsedSceneRelease | null {
  try {
    // Extract JSON from response (may have extra text)
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const data = JSON.parse(jsonMatch[0]);

    // Extract transcript names if present
    let extractedNames: ExtractedTranscriptName[] | undefined;
    if (Array.isArray(data.transcript_names)) {
      extractedNames = data.transcript_names
        .filter((entry: any) =>
          entry && typeof entry.name === 'string' && entry.name.trim().length >= 2
        )
        .map((entry: any) => ({
          name: entry.name.trim(),
          timestampSeconds: typeof entry.time === 'number' ? entry.time : 0,
          context: typeof entry.context === 'string' ? entry.context : undefined,
        }));
      if (extractedNames.length === 0) extractedNames = undefined;
    }

    return {
      studio: (data.studio && data.studio !== 'null') ? data.studio : null,
      performers: Array.isArray(data.performers) ? data.performers.filter((p: any) => p && p !== 'null') : [],
      title: (data.title && data.title !== 'null') ? data.title : null,
      date: (data.date && data.date !== 'null') ? data.date : null,
      confidence: typeof data.confidence === 'number' ? data.confidence : 0.5,
      method: 'llm',
      extractedNames,
    };
  } catch {
    return null;
  }
}

/**
 * Main entry point - Parse filename with context (LLM fallback)
 *
 * This function tries regex parsing first, then falls back to LLM
 * if the filename is unparseable and context is available.
 */
export async function parseWithContext(
  filename: string,
  context: ParseContext,
  options: SceneReleaseParseOptions = {}
): Promise<ParseResult> {
  const { digestId, unloadModelAfter = true } = options;
  const log = digestId
    ? (msg: string) => {
        appendDigestLog(digestId, `[NameParser] ${msg}`);
        appendToLog(digestId, `[NameParser] ${msg}`).catch(err => console.error('[Log] File write failed:', err));
      }
    : (msg: string) => console.log(`[NameParser] ${msg}`);

  // Step 1: Try regex parsing first if it looks like scene release format
  if (isSceneReleaseFormat(filename)) {
    const regexResult = parseSceneReleaseRegex(filename);
    if (regexResult && regexResult.confidence >= 0.6) {
      log(`Regex parsed successfully (confidence: ${regexResult.confidence.toFixed(2)})`);
      log(`  Studio: ${regexResult.studio}`);
      log(`  Performers: ${regexResult.performers.join(', ') || 'none'}`);
      log(`  Title: ${regexResult.title || 'none'}`);
      return { success: true, parsed: regexResult };
    }
  }

  // Step 2: Check if we should use LLM
  const hasContext = context.detectedPerformers.length > 0 ||
                     context.centroidMatches.length > 0 ||
                     context.transcript !== null ||
                     (context.ocrText && context.ocrText.length > 0);

  if (!hasContext && !isUnparseableFilename(filename)) {
    // No context and filename isn't random - regex result is our best bet
    if (isSceneReleaseFormat(filename)) {
      const regexResult = parseSceneReleaseRegex(filename);
      if (regexResult) {
        log(`Using low-confidence regex result (no context available)`);
        return { success: true, parsed: regexResult };
      }
    }
    log('No context available and filename not parseable');
    return { success: false, parsed: null, error: 'No context available for LLM parsing' };
  }

  // Step 3: LLM fallback with context
  log('Attempting LLM-assisted parsing with context...');
  log(`Context: ${context.detectedPerformers.length} detected performers, ` +
      `${context.centroidMatches.length} centroid matches, ` +
      `${context.joytagTags.length} JoyTag tags, ` +
      `transcript: ${context.transcript ? 'yes' : 'no'}, ` +
      `OCR texts: ${context.ocrText?.length ?? 0}, OCR names: ${context.ocrPerformerNames?.length ?? 0}`);

  try {
    // Ensure Ollama container is running
    log('Starting Ollama container...');
    const containerResult = await ensureContainerRunning('ollama');
    if (!containerResult.success) {
      log(`ERROR: Failed to start Ollama: ${containerResult.error}`);
      return { success: false, parsed: null, error: `Container failed: ${containerResult.error}` };
    }
    log(`Ollama ready (${containerResult.timeToHealthyMs}ms)`);

    // Get configured text model
    const model = await getDigestTextModel();
    log(`Using model: ${model}`);

    // Pre-warm the model into VRAM before starting the generation timer
    log(`Pre-warming model ${model}...`);
    try {
      const warmupController = new AbortController();
      const warmupTimeout = setTimeout(() => warmupController.abort(), MODEL_WARMUP_TIMEOUT_MS);
      const warmupStart = Date.now();
      const warmupResp = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt: '', keep_alive: '10m', stream: false }),
        signal: warmupController.signal,
      });
      clearTimeout(warmupTimeout);
      const warmupMs = Date.now() - warmupStart;
      if (warmupResp.ok) {
        log(`Model pre-warmed in ${warmupMs}ms`);
      } else {
        log(`WARNING: Model pre-warm returned ${warmupResp.status} (${warmupMs}ms), proceeding anyway`);
      }
    } catch (warmupErr: unknown) {
      if (warmupErr instanceof Error && warmupErr.name === 'AbortError') {
        log(`ERROR: Model pre-warm timed out after ${MODEL_WARMUP_TIMEOUT_MS / 1000}s — model may not be loaded`);
        return { success: false, parsed: null, error: `Model warmup timed out after ${MODEL_WARMUP_TIMEOUT_MS / 1000}s` };
      }
      const wMsg = warmupErr instanceof Error ? warmupErr.message : String(warmupErr);
      log(`WARNING: Model pre-warm failed: ${wMsg}, proceeding anyway`);
    }

    // Make LLM call with timeout (model should already be in VRAM)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

    const prompt = buildContextAwarePrompt(filename, context);

    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        options: { temperature: 0.1, num_predict: 4096 },
        keep_alive: unloadModelAfter ? 0 : '10m',
      }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      log(`ERROR: Ollama returned ${response.status}`);
      return { success: false, parsed: null, error: `Ollama error: ${response.status}` };
    }

    const data = await response.json();

    // Try parsing from response first, then fall back to thinking field
    // (Qwen3 models may put all output in thinking when token budget is tight)
    let parsed = parseJsonResponse(data.response);
    let sourceField = 'response';

    if (!parsed && data.thinking) {
      log('Response field empty/unparseable, trying thinking field...');
      parsed = parseJsonResponse(data.thinking);
      sourceField = 'thinking';
    }

    if (parsed) {
      log(`LLM parsed successfully from ${sourceField} (confidence: ${parsed.confidence.toFixed(2)})`);
      log(`  Studio: ${parsed.studio || 'unknown'}`);
      log(`  Performers: ${parsed.performers.join(', ') || 'none'}`);
      log(`  Title: ${parsed.title || 'none'}`);
      return {
        success: true,
        parsed: { ...parsed, method: 'llm', rawResponse: data.response || data.thinking },
      };
    }

    log('ERROR: Failed to parse LLM response');
    log(`Raw response: ${data.response?.substring(0, 200) || '(empty)'}`);
    if (data.thinking) log(`Thinking field: ${data.thinking.substring(0, 200)}...`);
    return { success: false, parsed: null, error: 'Failed to parse LLM response' };

  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') {
      log(`ERROR: LLM generation timed out after ${LLM_TIMEOUT_MS / 1000}s (model was pre-warmed, so this is a generation timeout — not a cold-load issue)`);
      return { success: false, parsed: null, error: `LLM generation timed out after ${LLM_TIMEOUT_MS / 1000}s` };
    }
    const errorMsg = error instanceof Error ? error.message : String(error);
    log(`ERROR: LLM request failed: ${errorMsg}`);
    return { success: false, parsed: null, error: errorMsg };
  }
}

/**
 * Simple parse without context (regex only)
 * Used for initial filename parsing before digest processing
 */
export function parseSceneReleaseFilename(filename: string): ParseResult {
  if (!isSceneReleaseFormat(filename)) {
    return { success: false, parsed: null, error: 'Not scene release format' };
  }

  const result = parseSceneReleaseRegex(filename);
  if (result) {
    return { success: true, parsed: result };
  }

  return { success: false, parsed: null, error: 'Regex parsing failed' };
}

// Helper functions
function capitalizeWord(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function capitalizeWords(str: string): string {
  return str.split(' ').map(capitalizeWord).join(' ');
}
