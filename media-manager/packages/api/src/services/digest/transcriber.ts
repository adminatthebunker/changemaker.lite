import { createReadStream, statSync } from 'fs';
import { Agent } from 'undici';
import type { TranscriptSegment, WhisperTranscribeResponse } from './types.js';

const WHISPER_URL = process.env.DIGEST_WHISPER_URL || 'http://whisper:5000';

// Override undici's default headersTimeout (5 min) which fires before AbortSignal
// for long-running Whisper transcriptions on large audio files
const longTimeoutDispatcher = new Agent({
  headersTimeout: 1800000,  // 30 min - match the AbortSignal
  bodyTimeout: 1800000,     // 30 min
});

/**
 * Transcribe audio using the Whisper service
 */
export async function transcribeAudio(audioPath: string): Promise<TranscriptSegment[]> {
  console.log(`[Digest] Transcribing audio: ${audioPath}`);

  try {
    // Check file size
    const stats = statSync(audioPath);
    console.log(`[Digest] Audio file size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
    if (stats.size < 1024) {
      console.warn(`[Digest] Audio file suspiciously small (${stats.size} bytes), transcription may fail`);
    }

    // Create a FormData with the audio file
    const formData = new FormData();
    const audioStream = createReadStream(audioPath);
    const chunks: Buffer[] = [];

    for await (const chunk of audioStream) {
      chunks.push(Buffer.from(chunk));
    }

    const audioBuffer = Buffer.concat(chunks);
    const audioBlob = new Blob([audioBuffer], { type: 'audio/wav' });
    formData.append('audio', audioBlob, 'audio.wav');
    formData.append('language', 'en');

    const response = await fetch(`${WHISPER_URL}/transcribe`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(1800000), // 30 min timeout for long videos
      // @ts-ignore - undici dispatcher option for Node.js fetch to override headersTimeout
      dispatcher: longTimeoutDispatcher,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Whisper transcription failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as WhisperTranscribeResponse;
    console.log(`[Digest] Transcription complete: ${data.segments?.length ?? 0} segments, language: ${data.language}`);

    return data.segments ?? [];
  } catch (err) {
    console.error('[Digest] Transcription failed:', err);
    throw new Error(`Transcription failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Check if Whisper service is healthy
 */
export async function checkWhisperHealth(): Promise<boolean> {
  try {
    console.log(`[Digest] Checking Whisper health at ${WHISPER_URL}/health`);
    const response = await fetch(`${WHISPER_URL}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.warn(`[Digest] Whisper health check failed: ${response.status} ${response.statusText}`);
    } else {
      console.log('[Digest] Whisper health check passed');
    }
    return response.ok;
  } catch (err) {
    console.warn(`[Digest] Whisper health check error: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

/**
 * Result from safe transcription - includes error info so callers can log it
 */
export interface TranscriptionResult {
  segments: TranscriptSegment[];
  error?: string;
}

/**
 * Transcribe audio with a fallback (returns empty segments if service unavailable).
 * Returns structured result so callers can surface errors via their own logging.
 */
export async function transcribeAudioSafe(audioPath: string): Promise<TranscriptionResult> {
  console.log(`[Digest] Starting safe transcription for: ${audioPath}`);
  const isHealthy = await checkWhisperHealth();

  if (!isHealthy) {
    const error = 'Whisper service unavailable (health check failed)';
    console.warn(`[Digest] ${error}`);
    return { segments: [], error };
  }

  try {
    const result = await transcribeAudio(audioPath);
    console.log(`[Digest] Transcription result: ${result.length} segments`);
    if (result.length === 0) {
      return { segments: [], error: 'Whisper returned 0 segments - no speech detected or audio issue' };
    }
    return { segments: result };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error(`[Digest] Transcription failed: ${errorMessage}`);
    return { segments: [], error: errorMessage };
  }
}
