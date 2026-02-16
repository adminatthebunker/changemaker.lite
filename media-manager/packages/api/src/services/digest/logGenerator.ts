/**
 * Comprehensive Digest Log Generator
 *
 * Generates human-readable logs from stored digest stageResults,
 * including all VLM/LLM prompts and responses.
 *
 * Supports both v1 (old LLM pipeline) and v2 (segment pipeline) formats:
 * - v1: reads from stageResults, frameAnalyses, tags, suggestedClips columns
 * - v2: reads from video_tag_timeline and video_segments tables
 */

import { db } from '../../db/index.js';
import * as schema from '../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { readFile } from 'fs/promises';
import { getLogPath } from './frameExtractor.js';
import type {
  DigestStageResults,
  PromptCall,
  StageResult,
  FrameAnalysis,
  TranscriptSegment,
  DigestTag,
  ClipSuggestion,
  VideoTagTimeline,
  VideoSegment,
  TagTimelineEntry,
} from '../../db/schema.js';

// ============================================
// Operations Log Types
// ============================================

interface ContainerEvent {
  timestamp: string;
  container: string;
  event: 'starting' | 'ready' | 'stopped' | 'failed';
  startupMs?: number;
  error?: string;
}

interface VramSnapshot {
  timestamp: string;
  usedMb: number;
  totalMb: number;
  freeMb: number;
}

interface StageTiming {
  stage: string;
  startTime: string;
  endTime?: string;
  durationMs?: number;
}

interface LogEntry {
  timestamp: string;
  message: string;
  level: 'error' | 'warning';
}

interface OperationsLog {
  containerEvents: ContainerEvent[];
  vramSnapshots: VramSnapshot[];
  stageTimings: StageTiming[];
  errors: LogEntry[];
  warnings: LogEntry[];
  nameParserLines: { timestamp: string; message: string }[];
  pipelineStartTime?: string;
  pipelineEndTime?: string;
  totalDurationMs?: number;
}

const LINE_WIDTH = 80;
const SEPARATOR = '='.repeat(LINE_WIDTH);
const THIN_SEPARATOR = '-'.repeat(LINE_WIDTH);

/**
 * Format a timestamp in seconds to HH:MM:SS
 */
function formatTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Format duration in milliseconds
 */
function formatDuration(ms: number | undefined): string {
  if (!ms) return 'N/A';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

/**
 * Indent text by a given number of spaces
 */
function indent(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text.split('\n').map(line => pad + line).join('\n');
}

// ============================================
// Operations Log Parsing
// ============================================

/**
 * Parse operations log from disk log file
 */
async function parseOperationsLog(digestId: number): Promise<OperationsLog | null> {
  try {
    const logPath = getLogPath(digestId);
    const content = await readFile(logPath, 'utf-8');
    const lines = content.split('\n');

    const containerEvents: ContainerEvent[] = [];
    const vramSnapshots: VramSnapshot[] = [];
    const stageTimings: StageTiming[] = [];
    const errors: LogEntry[] = [];
    const warnings: LogEntry[] = [];
    const nameParserLines: { timestamp: string; message: string }[] = [];
    let pipelineStartTime: string | undefined;
    let pipelineEndTime: string | undefined;

    // Parsing patterns
    const timestampPattern = /^\[([^\]]+)\]\s*(.+)$/;
    const containerStartingPattern = /Starting (\S+) container\.\.\./;
    const containerReadyPattern = /(\S+) ready \((\d+)ms\)/;
    const containerStoppedPattern = /Stopping (\S+) to free VRAM/;
    const containerFailedPattern = /(\S+) failed: (.+)/;
    const vramPattern = /VRAM: (\d+)\/(\d+)MB \((\d+)MB free\)/;
    const stageCompletePattern = /(Scene detection|JoyTag analysis|Face detection|Transcription|Segment generation|Sequence built|Pipeline) complete/i;
    const pipelineStartPattern = /Starting segment pipeline/i;
    const pipelineCompletePattern = /Pipeline completed successfully/i;

    // Error/warning catch-all patterns
    const errorPatterns = /failed:|ERROR:|Pipeline failed:/i;
    const warningPatterns = /WARNING:|unavailable|skipping|non-fatal/i;

    for (const line of lines) {
      const match = line.match(timestampPattern);
      if (!match) continue;

      const [, timestamp, rawMessage] = match;

      // Strip [NameParser] prefix and collect separately
      let message = rawMessage;
      const nameParserMatch = rawMessage.match(/^\[NameParser\]\s*(.+)$/);
      if (nameParserMatch) {
        nameParserLines.push({ timestamp, message: nameParserMatch[1] });
        message = nameParserMatch[1]; // Strip prefix for further pattern matching
      }

      // Container starting
      const startingMatch = message.match(containerStartingPattern);
      if (startingMatch) {
        containerEvents.push({
          timestamp,
          container: startingMatch[1],
          event: 'starting',
        });
        continue;
      }

      // Container ready
      const readyMatch = message.match(containerReadyPattern);
      if (readyMatch) {
        containerEvents.push({
          timestamp,
          container: readyMatch[1],
          event: 'ready',
          startupMs: parseInt(readyMatch[2], 10),
        });
        continue;
      }

      // Container stopped
      const stoppedMatch = message.match(containerStoppedPattern);
      if (stoppedMatch) {
        containerEvents.push({
          timestamp,
          container: stoppedMatch[1],
          event: 'stopped',
        });
        continue;
      }

      // Container failed
      const failedMatch = message.match(containerFailedPattern);
      if (failedMatch) {
        containerEvents.push({
          timestamp,
          container: failedMatch[1],
          event: 'failed',
          error: failedMatch[2],
        });
        continue;
      }

      // VRAM snapshot
      const vramMatch = message.match(vramPattern);
      if (vramMatch) {
        vramSnapshots.push({
          timestamp,
          usedMb: parseInt(vramMatch[1], 10),
          totalMb: parseInt(vramMatch[2], 10),
          freeMb: parseInt(vramMatch[3], 10),
        });
        continue;
      }

      // Pipeline start
      if (pipelineStartPattern.test(message)) {
        pipelineStartTime = timestamp;
        continue;
      }

      // Pipeline complete
      if (pipelineCompletePattern.test(message)) {
        pipelineEndTime = timestamp;
        continue;
      }

      // Stage tracking (simplified - track key stage completions)
      const stageComplete = message.match(stageCompletePattern);
      if (stageComplete) {
        const stageMap: Record<string, string> = {
          'scene detection': 'scene_detection',
          'joytag analysis': 'analyzing',
          'face detection': 'face_detection',
          'transcription': 'transcribing',
          'segment generation': 'segmenting',
          'sequence built': 'synthesizing',
        };
        const stageName = stageMap[stageComplete[1].toLowerCase()] || stageComplete[1].toLowerCase();
        stageTimings.push({
          stage: stageName,
          startTime: timestamp,
        });
        continue;
      }

      // Catch-all: collect errors and warnings
      if (errorPatterns.test(message)) {
        errors.push({ timestamp, message, level: 'error' });
      } else if (warningPatterns.test(message)) {
        warnings.push({ timestamp, message, level: 'warning' });
      }
    }

    // Calculate total duration if we have start and end times
    let totalDurationMs: number | undefined;
    if (pipelineStartTime && pipelineEndTime) {
      const start = new Date(pipelineStartTime).getTime();
      const end = new Date(pipelineEndTime).getTime();
      if (!isNaN(start) && !isNaN(end)) {
        totalDurationMs = end - start;
      }
    }

    return {
      containerEvents,
      vramSnapshots,
      stageTimings,
      errors,
      warnings,
      nameParserLines,
      pipelineStartTime,
      pipelineEndTime,
      totalDurationMs,
    };
  } catch (err) {
    // Log file doesn't exist or couldn't be read
    return null;
  }
}

/**
 * Format duration in a human-readable way
 */
function formatDurationHuman(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
}

/**
 * Format pipeline execution section
 */
function formatPipelineExecution(ops: OperationsLog): string {
  const lines: string[] = [];

  if (ops.totalDurationMs) {
    lines.push(`Total Duration: ${formatDurationHuman(ops.totalDurationMs)}`);
    lines.push('');
  }

  if (ops.pipelineStartTime) {
    lines.push(`Started:   ${ops.pipelineStartTime}`);
  }
  if (ops.pipelineEndTime) {
    lines.push(`Completed: ${ops.pipelineEndTime}`);
  }

  if (ops.stageTimings.length > 0) {
    lines.push('');
    lines.push('Stage Completions:');
    for (const stage of ops.stageTimings) {
      const time = new Date(stage.startTime).toLocaleTimeString();
      lines.push(`  ${stage.stage.padEnd(18)} completed at ${time}`);
    }
  }

  return lines.length > 0 ? lines.join('\n') : 'No pipeline execution data available';
}

/**
 * Format container operations section
 */
function formatContainerOperations(ops: OperationsLog): string {
  const lines: string[] = [];

  if (ops.containerEvents.length === 0) {
    return 'No container operations recorded';
  }

  // Group events by container
  const containerGroups = new Map<string, ContainerEvent[]>();
  for (const event of ops.containerEvents) {
    const existing = containerGroups.get(event.container) || [];
    existing.push(event);
    containerGroups.set(event.container, existing);
  }

  // Calculate totals
  const readyEvents = ops.containerEvents.filter(e => e.event === 'ready');
  const failedEvents = ops.containerEvents.filter(e => e.event === 'failed');
  const totalStartupMs = readyEvents.reduce((sum, e) => sum + (e.startupMs || 0), 0);

  lines.push(`Containers Used: ${containerGroups.size}`);
  lines.push(`Total Startup Time: ${formatDurationHuman(totalStartupMs)}`);
  if (failedEvents.length > 0) {
    lines.push(`Failed Containers: ${failedEvents.length}`);
  }
  lines.push('');

  // Format each container's lifecycle
  for (const [container, events] of containerGroups) {
    const startEvent = events.find(e => e.event === 'starting');
    const readyEvent = events.find(e => e.event === 'ready');
    const stopEvent = events.find(e => e.event === 'stopped');
    const failEvent = events.find(e => e.event === 'failed');

    let lifecycle = `  ${container.padEnd(18)}`;

    if (failEvent) {
      lifecycle += `FAILED: ${failEvent.error || 'unknown error'}`;
    } else if (startEvent && readyEvent) {
      lifecycle += `started → ready (${readyEvent.startupMs || '?'}ms)`;
    } else if (startEvent) {
      lifecycle += 'started';
    }

    if (stopEvent && readyEvent) {
      // Calculate active time
      const readyTime = new Date(readyEvent.timestamp).getTime();
      const stopTime = new Date(stopEvent.timestamp).getTime();
      if (!isNaN(readyTime) && !isNaN(stopTime)) {
        const activeMs = stopTime - readyTime;
        lifecycle += ` → stopped after ${formatDurationHuman(activeMs)}`;
      } else {
        lifecycle += ' → stopped';
      }
    } else if (stopEvent) {
      lifecycle += ' → stopped';
    }

    lines.push(lifecycle);
  }

  return lines.join('\n');
}

/**
 * Format GPU memory usage section
 */
function formatGpuMemoryUsage(ops: OperationsLog): string {
  const lines: string[] = [];

  if (ops.vramSnapshots.length === 0) {
    return 'No GPU memory snapshots recorded';
  }

  // Find peak usage
  const peakSnapshot = ops.vramSnapshots.reduce((max, s) =>
    s.usedMb > max.usedMb ? s : max, ops.vramSnapshots[0]);

  lines.push(`Peak Usage: ${peakSnapshot.usedMb} MB (${((peakSnapshot.usedMb / peakSnapshot.totalMb) * 100).toFixed(1)}%)`);
  lines.push(`Total VRAM: ${peakSnapshot.totalMb} MB`);
  lines.push('');

  lines.push('Snapshots:');
  for (const snapshot of ops.vramSnapshots) {
    const time = new Date(snapshot.timestamp).toLocaleTimeString();
    const pct = ((snapshot.usedMb / snapshot.totalMb) * 100).toFixed(1);
    lines.push(`  [${time}] ${snapshot.usedMb.toString().padStart(5)}/${snapshot.totalMb} MB (${pct.padStart(5)}%)`);
  }

  return lines.join('\n');
}

/**
 * Format errors and warnings section
 */
function formatErrorsAndWarnings(ops: OperationsLog): string | null {
  if (ops.errors.length === 0 && ops.warnings.length === 0) {
    return null;
  }

  const lines: string[] = [];

  if (ops.errors.length > 0) {
    lines.push(`Errors (${ops.errors.length}):`);
    for (const entry of ops.errors) {
      const time = new Date(entry.timestamp).toLocaleTimeString();
      lines.push(`  [${time}] ${entry.message}`);
    }
  }

  if (ops.warnings.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push(`Warnings (${ops.warnings.length}):`);
    for (const entry of ops.warnings) {
      const time = new Date(entry.timestamp).toLocaleTimeString();
      lines.push(`  [${time}] ${entry.message}`);
    }
  }

  return lines.join('\n');
}

/**
 * Format face detection section from database
 */
async function formatFaceDetection(digestId: number): Promise<string | null> {
  try {
    const faces = await db.query.performerFaces.findMany({
      where: eq(schema.performerFaces.sourceDigestId, digestId),
    });

    if (faces.length === 0) return null;

    const lines: string[] = [];
    const assigned = faces.filter(f => f.performerId !== null);
    const pending = faces.filter(f => f.performerId === null);

    lines.push(`Total Faces Detected: ${faces.length}`);
    lines.push(`Assigned: ${assigned.length}`);
    lines.push(`Pending: ${pending.length}`);

    // Performer breakdown
    if (assigned.length > 0) {
      const performerCounts = new Map<string, number>();
      for (const face of assigned) {
        const name = face.performerName || `performer_${face.performerId}`;
        performerCounts.set(name, (performerCounts.get(name) || 0) + 1);
      }

      lines.push('');
      lines.push('Performer Breakdown:');
      const sorted = [...performerCounts.entries()].sort((a, b) => b[1] - a[1]);
      for (const [name, faceCount] of sorted) {
        lines.push(`  ${name}: ${faceCount} face${faceCount !== 1 ? 's' : ''}`);
      }
    }

    return lines.join('\n');
  } catch {
    return null;
  }
}

/**
 * Format filename parsing section from collected [NameParser] lines
 */
function formatFilenameParsing(nameParserLines: { timestamp: string; message: string }[]): string | null {
  if (nameParserLines.length === 0) return null;

  const lines: string[] = [];
  for (const entry of nameParserLines) {
    const time = new Date(entry.timestamp).toLocaleTimeString();
    lines.push(`[${time}] ${entry.message}`);
  }

  return lines.join('\n');
}

/**
 * Format post-pipeline activities from the job's log column
 */
async function formatPostPipelineActivities(jobId: number | null | undefined): Promise<string | null> {
  if (!jobId) return null;

  try {
    const job = await db.query.jobs.findFirst({
      where: eq(schema.jobs.id, jobId),
      columns: { log: true },
    });

    if (!job?.log) return null;

    const lines = job.log.split('\n');
    const markerIndex = lines.findIndex(l => l.includes('Digest analysis complete!'));
    if (markerIndex === -1) return null;

    const postLines = lines.slice(markerIndex + 1).filter(l => l.trim().length > 0);
    if (postLines.length === 0) return null;

    return postLines.join('\n');
  } catch {
    return null;
  }
}

/**
 * Format a single prompt call for the log
 */
function formatPromptCall(call: PromptCall, index: number): string {
  const lines: string[] = [];

  const statusIcon = call.status === 'complete' ? '[OK]' :
                     call.status === 'failed' ? '[FAIL]' :
                     call.status === 'running' ? '[...]' : '[ ]';

  lines.push(`  >> #${index + 1}: ${call.name} (${call.type}${call.model ? ', ' + call.model : ''}) ${statusIcon} - ${formatDuration(call.durationMs)}`);

  if (call.error) {
    lines.push(`     ERROR: ${call.error}`);
  }

  if (call.prompt) {
    lines.push('');
    lines.push('     PROMPT:');
    lines.push('     ' + THIN_SEPARATOR.substring(0, 40));
    lines.push(indent(call.prompt, 5));
  }

  if (call.rawResponse) {
    lines.push('');
    lines.push('     RESPONSE:');
    lines.push('     ' + THIN_SEPARATOR.substring(0, 40));
    lines.push(indent(call.rawResponse, 5));
  }

  if (call.parsedResult && !call.rawResponse) {
    // Only show parsed result if no raw response (e.g., API calls)
    lines.push('');
    lines.push('     RESULT:');
    lines.push(indent(JSON.stringify(call.parsedResult, null, 2), 5));
  }

  return lines.join('\n');
}

/**
 * Format a stage result for the log
 */
function formatStageResult(stageName: string, result: StageResult | undefined): string {
  if (!result) {
    return `[${stageName}] Not executed`;
  }

  const lines: string[] = [];
  lines.push(`[${stageName} Stage] Model: ${result.model || 'unknown'} | Duration: ${formatDuration(result.durationMs)}`);

  // Format individual prompt calls if available
  if (result.promptCalls && result.promptCalls.length > 0) {
    lines.push('');
    for (let i = 0; i < result.promptCalls.length; i++) {
      lines.push(formatPromptCall(result.promptCalls[i], i));
      if (i < result.promptCalls.length - 1) {
        lines.push('');
      }
    }
  } else {
    // Fallback: show raw response and parsed result
    if (result.rawResponse) {
      lines.push('');
      lines.push('  RAW RESPONSE:');
      lines.push(indent(result.rawResponse, 2));
    }
    if (result.parsedResult) {
      lines.push('');
      lines.push('  PARSED RESULT:');
      lines.push(indent(JSON.stringify(result.parsedResult, null, 2), 2));
    }
  }

  return lines.join('\n');
}

/**
 * Format transcript segments
 */
function formatTranscript(transcript: TranscriptSegment[] | null | undefined): string {
  if (!transcript || transcript.length === 0) {
    return 'No transcript available';
  }

  return transcript
    .map(seg => `[${formatTimestamp(seg.start)} - ${formatTimestamp(seg.end)}] "${seg.text}"`)
    .join('\n');
}

/**
 * Format tags summary
 */
function formatTags(tags: DigestTag[] | null | undefined): string {
  if (!tags || tags.length === 0) {
    return 'No tags generated';
  }

  // Group by category
  const byCategory = tags.reduce((acc, tag) => {
    if (!acc[tag.category]) acc[tag.category] = [];
    acc[tag.category].push(tag);
    return acc;
  }, {} as Record<string, DigestTag[]>);

  const lines: string[] = [];
  for (const [category, categoryTags] of Object.entries(byCategory)) {
    const tagList = categoryTags
      .map(t => `${t.value} (${t.confidence}%${t.source ? ', ' + t.source : ''})`)
      .join(', ');
    lines.push(`${category}: ${tagList}`);
  }

  return lines.join('\n');
}

/**
 * Format clip suggestions
 */
function formatClips(clips: ClipSuggestion[] | null | undefined): string {
  if (!clips || clips.length === 0) {
    return 'No clips suggested';
  }

  return clips
    .map((clip, i) => {
      const duration = clip.endTime - clip.startTime;
      return `${i + 1}. ${formatTimestamp(clip.startTime)} - ${formatTimestamp(clip.endTime)} (${duration}s) - Type: ${clip.clipType || 'unknown'} - Score: ${clip.interestScore || 'N/A'}\n   Reason: ${clip.reason || 'N/A'}`;
    })
    .join('\n');
}

// ============================================
// V2 Pipeline (Segment Pipeline) Formatters
// ============================================

/**
 * Format tag timeline entries for v2 pipeline
 */
function formatTagTimelineEntry(entry: VideoTagTimeline, index: number): string {
  const lines: string[] = [];

  lines.push(`--- FRAME ${index + 1} (${formatTimestamp(entry.timestamp)}) ---`);

  // Main attributes
  const attrs: string[] = [];
  if (entry.dominantPosition) attrs.push(`Position: ${entry.dominantPosition}`);
  if (entry.performerCount) attrs.push(`Performers: ${entry.performerCount}`);
  if (entry.intensity) attrs.push(`Intensity: ${entry.intensity}/10`);
  if (entry.hasDialogue) attrs.push('Dialogue: Yes');
  if (entry.hasEyeContact) attrs.push('Eye Contact: Yes');

  if (attrs.length > 0) {
    lines.push(`  ${attrs.join(' | ')}`);
  }

  // Tags with confidence
  const tags = entry.tags as TagTimelineEntry[] | null;
  if (tags && tags.length > 0) {
    // Group by category
    const byCategory: Record<string, TagTimelineEntry[]> = {};
    for (const tag of tags) {
      const cat = tag.category || 'general';
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push(tag);
    }

    lines.push('  Tags:');
    for (const [category, categoryTags] of Object.entries(byCategory)) {
      const tagList = categoryTags
        .slice(0, 8) // Limit tags per category
        .map(t => `${t.tag}(${Math.round(t.confidence * 100)}%)`)
        .join(', ');
      lines.push(`    ${category}: ${tagList}`);
    }
  }

  // Frame path
  if (entry.framePath) {
    lines.push(`  Frame: ${entry.framePath}`);
  }

  return lines.join('\n');
}

/**
 * Format segments for v2 pipeline
 */
function formatSegments(segments: VideoSegment[]): string {
  if (!segments || segments.length === 0) {
    return 'No segments generated';
  }

  // Group by type
  const byType: Record<string, VideoSegment[]> = {};
  for (const seg of segments) {
    const type = seg.segmentType || 'unknown';
    if (!byType[type]) byType[type] = [];
    byType[type].push(seg);
  }

  const lines: string[] = [];

  for (const [type, typeSegments] of Object.entries(byType)) {
    lines.push(`\n${type.toUpperCase()} SEGMENTS (${typeSegments.length}):`);
    lines.push(THIN_SEPARATOR);

    for (const seg of typeSegments.slice(0, 20)) { // Limit output
      const duration = seg.duration.toFixed(1);
      const scorePart = seg.interestScore ? ` | Score: ${seg.interestScore.toFixed(1)}` : '';
      const posPart = seg.dominantPosition ? ` | ${seg.dominantPosition}` : '';
      const includedPart = seg.isIncluded ? ' [INCLUDED]' : '';
      const hookPart = seg.isHook ? ' [HOOK]' : '';

      lines.push(`  ${formatTimestamp(seg.startTime)} - ${formatTimestamp(seg.endTime)} (${duration}s)${posPart}${scorePart}${includedPart}${hookPart}`);

      if (seg.positionChange) {
        lines.push(`    Change: ${seg.positionChange}`);
      }
      if (seg.transcriptSnippet) {
        lines.push(`    Transcript: "${seg.transcriptSnippet.substring(0, 80)}${seg.transcriptSnippet.length > 80 ? '...' : ''}"`);
      }
      if (seg.tags && (seg.tags as string[]).length > 0) {
        lines.push(`    Tags: ${(seg.tags as string[]).slice(0, 5).join(', ')}`);
      }
    }

    if (typeSegments.length > 20) {
      lines.push(`  ... and ${typeSegments.length - 20} more`);
    }
  }

  return lines.join('\n');
}

/**
 * Format sequence (selected clips) for v2 pipeline
 */
function formatSequence(segments: VideoSegment[]): string {
  const sequenceSegments = segments
    .filter(s => s.isIncluded && s.sequenceOrder !== null)
    .sort((a, b) => (a.sequenceOrder || 0) - (b.sequenceOrder || 0));

  if (sequenceSegments.length === 0) {
    return 'No sequence built';
  }

  const lines: string[] = [];
  let totalDuration = 0;

  for (const seg of sequenceSegments) {
    totalDuration += seg.duration;
    const hookMark = seg.isHook ? ' [HOOK]' : '';
    const posPart = seg.dominantPosition ? ` | ${seg.dominantPosition}` : '';

    lines.push(`${seg.sequenceOrder}. ${formatTimestamp(seg.startTime)} - ${formatTimestamp(seg.endTime)} (${seg.duration.toFixed(1)}s)${posPart} | Score: ${seg.interestScore?.toFixed(1) || 'N/A'}${hookMark}`);
  }

  lines.push('');
  lines.push(`Total clips: ${sequenceSegments.length}`);
  lines.push(`Total duration: ${formatTimestamp(totalDuration)}`);

  const hook = sequenceSegments.find(s => s.isHook);
  if (hook) {
    lines.push(`Hook segment: ${formatTimestamp(hook.startTime)} - ${formatTimestamp(hook.endTime)}`);
  }

  return lines.join('\n');
}

/**
 * Generate a comprehensive log for a digest
 */
export async function generateComprehensiveLog(digestId: number): Promise<string> {
  // Fetch the digest with all its data
  const digest = await db.query.videoDigests.findFirst({
    where: eq(schema.videoDigests.id, digestId),
  });

  if (!digest) {
    throw new Error(`Digest ${digestId} not found`);
  }

  // Fetch the associated video
  const video = await db.query.videos.findFirst({
    where: eq(schema.videos.id, digest.videoId),
  });

  // Check if this is a v2 pipeline by looking for tag timeline entries
  const tagTimelineEntries = await db.query.videoTagTimeline.findMany({
    where: eq(schema.videoTagTimeline.digestId, digestId),
    orderBy: asc(schema.videoTagTimeline.timestamp),
  });

  const segments = await db.query.videoSegments.findMany({
    where: eq(schema.videoSegments.digestId, digestId),
    orderBy: asc(schema.videoSegments.startTime),
  });

  const isV2Pipeline = tagTimelineEntries.length > 0 || segments.length > 0;

  const lines: string[] = [];

  // Header
  lines.push(SEPARATOR);
  lines.push('COMPREHENSIVE DIGEST LOG');
  lines.push(SEPARATOR);
  lines.push('');

  // Metadata section
  lines.push('METADATA');
  lines.push(THIN_SEPARATOR);
  lines.push(`Digest ID:      ${digest.id}`);
  lines.push(`Video ID:       ${digest.videoId}`);
  lines.push(`Video Filename: ${video?.filename || 'Unknown'}`);
  lines.push(`Video Path:     ${video?.path || 'Unknown'}`);
  lines.push(`Video Duration: ${video?.durationSeconds ? formatTimestamp(video.durationSeconds) : 'Unknown'}`);
  lines.push(`Status:         ${digest.status}`);
  lines.push(`Progress:       ${digest.progress || 0}%`);
  lines.push(`Pipeline:       ${isV2Pipeline ? 'v2 (Segment Pipeline)' : 'v1 (LLM Pipeline)'}`);
  lines.push(`Frame Count:    ${isV2Pipeline ? tagTimelineEntries.length : (digest.frameCount || 0)}`);
  lines.push(`Created:        ${digest.createdAt?.toISOString() || 'Unknown'}`);
  lines.push(`Started:        ${digest.startedAt?.toISOString() || 'Not started'}`);
  lines.push(`Completed:      ${digest.completedAt?.toISOString() || 'Not completed'}`);

  if (digest.error) {
    lines.push(`Error:          ${digest.error}`);
  }
  lines.push('');

  // Configuration section
  if (digest.config) {
    lines.push('CONFIGURATION');
    lines.push(THIN_SEPARATOR);
    lines.push(JSON.stringify(digest.config, null, 2));
    lines.push('');
  }

  // Operations sections (from disk log file) - for v2 pipelines
  const operations = isV2Pipeline ? await parseOperationsLog(digestId) : null;
  if (isV2Pipeline && operations) {
    // Pipeline Execution section
    lines.push(SEPARATOR);
    lines.push('PIPELINE EXECUTION');
    lines.push(SEPARATOR);
    lines.push('');
    lines.push(formatPipelineExecution(operations));
    lines.push('');

    // Container Operations section
    lines.push(SEPARATOR);
    lines.push('CONTAINER OPERATIONS');
    lines.push(SEPARATOR);
    lines.push('');
    lines.push(formatContainerOperations(operations));
    lines.push('');

    // GPU Memory Usage section
    if (operations.vramSnapshots.length > 0) {
      lines.push(SEPARATOR);
      lines.push('GPU MEMORY USAGE');
      lines.push(SEPARATOR);
      lines.push('');
      lines.push(formatGpuMemoryUsage(operations));
      lines.push('');
    }

    // Errors & Warnings section
    const errorsAndWarnings = formatErrorsAndWarnings(operations);
    if (errorsAndWarnings) {
      lines.push(SEPARATOR);
      lines.push('ERRORS & WARNINGS');
      lines.push(SEPARATOR);
      lines.push('');
      lines.push(errorsAndWarnings);
      lines.push('');
    }
  }

  if (isV2Pipeline) {
    // ============================================
    // V2 Pipeline Format
    // ============================================

    // Tag Timeline section (replaces Frame Analysis)
    lines.push(SEPARATOR);
    lines.push('TAG TIMELINE (JoyTag Analysis)');
    lines.push(SEPARATOR);
    lines.push('');

    if (tagTimelineEntries.length > 0) {
      lines.push(`Total frames analyzed: ${tagTimelineEntries.length}`);
      lines.push('');

      // Show a summary of the timeline
      const positions = new Map<string, number>();
      let totalIntensity = 0;
      let dialogueFrames = 0;
      let eyeContactFrames = 0;

      for (const entry of tagTimelineEntries) {
        if (entry.dominantPosition) {
          positions.set(entry.dominantPosition, (positions.get(entry.dominantPosition) || 0) + 1);
        }
        if (entry.intensity) totalIntensity += entry.intensity;
        if (entry.hasDialogue) dialogueFrames++;
        if (entry.hasEyeContact) eyeContactFrames++;
      }

      lines.push('TIMELINE SUMMARY:');
      lines.push(`  Average Intensity: ${(totalIntensity / tagTimelineEntries.length).toFixed(1)}/10`);
      lines.push(`  Frames with Dialogue: ${dialogueFrames}/${tagTimelineEntries.length}`);
      lines.push(`  Frames with Eye Contact: ${eyeContactFrames}/${tagTimelineEntries.length}`);
      lines.push('');

      // Position distribution
      if (positions.size > 0) {
        lines.push('POSITION DISTRIBUTION:');
        const sortedPositions = [...positions.entries()].sort((a, b) => b[1] - a[1]);
        for (const [pos, count] of sortedPositions.slice(0, 10)) {
          const pct = ((count / tagTimelineEntries.length) * 100).toFixed(1);
          lines.push(`  ${pos}: ${count} frames (${pct}%)`);
        }
        lines.push('');
      }

      // Show first 10 and last 5 frames as samples
      lines.push('FRAME SAMPLES:');
      lines.push('');
      const sampleFrames = [
        ...tagTimelineEntries.slice(0, 10),
        ...tagTimelineEntries.slice(-5),
      ];
      const shown = new Set<number>();
      for (let i = 0; i < sampleFrames.length; i++) {
        const entry = sampleFrames[i];
        const actualIndex = i < 10 ? i : tagTimelineEntries.length - 5 + (i - 10);
        if (shown.has(actualIndex)) continue;
        shown.add(actualIndex);
        lines.push(formatTagTimelineEntry(entry, actualIndex));
        lines.push('');
      }
      if (tagTimelineEntries.length > 15) {
        lines.push(`... ${tagTimelineEntries.length - 15} more frames ...`);
        lines.push('');
      }
    } else {
      lines.push('No tag timeline data available.');
      lines.push('');
    }

    // Transcript section
    lines.push(SEPARATOR);
    lines.push('TRANSCRIPT');
    lines.push(SEPARATOR);
    lines.push('');
    lines.push(formatTranscript(digest.transcript as TranscriptSegment[] | null));
    lines.push('');

    // Face Detection section
    const faceDetectionContent = await formatFaceDetection(digestId);
    if (faceDetectionContent) {
      lines.push(SEPARATOR);
      lines.push('FACE DETECTION');
      lines.push(SEPARATOR);
      lines.push('');
      lines.push(faceDetectionContent);
      lines.push('');
    }

    // Segments section
    lines.push(SEPARATOR);
    lines.push('SEGMENTS');
    lines.push(SEPARATOR);
    lines.push('');

    if (segments.length > 0) {
      lines.push(`Total segments: ${segments.length}`);

      // Count by type
      const typeCounts: Record<string, number> = {};
      for (const seg of segments) {
        typeCounts[seg.segmentType] = (typeCounts[seg.segmentType] || 0) + 1;
      }
      lines.push(`By type: ${Object.entries(typeCounts).map(([t, c]) => `${t}(${c})`).join(', ')}`);
      lines.push('');

      lines.push(formatSegments(segments));
    } else {
      lines.push('No segments generated.');
    }
    lines.push('');

    // Sequence section
    lines.push(SEPARATOR);
    lines.push('AUTO-GENERATED SEQUENCE');
    lines.push(SEPARATOR);
    lines.push('');
    lines.push(formatSequence(segments));
    lines.push('');

    // Filename Parsing section (from operations log [NameParser] lines)
    if (operations?.nameParserLines.length) {
      const filenameParsing = formatFilenameParsing(operations.nameParserLines);
      if (filenameParsing) {
        lines.push(SEPARATOR);
        lines.push('FILENAME PARSING');
        lines.push(SEPARATOR);
        lines.push('');
        lines.push(filenameParsing);
        lines.push('');
      }
    }

    // Post-Pipeline Activities section (from job log)
    const postPipeline = await formatPostPipelineActivities(digest.jobId);
    if (postPipeline) {
      lines.push(SEPARATOR);
      lines.push('POST-PIPELINE ACTIVITIES');
      lines.push(SEPARATOR);
      lines.push('');
      lines.push(postPipeline);
      lines.push('');
    }

  } else {
    // ============================================
    // V1 Pipeline Format (original)
    // ============================================

    // Frame Analysis section
    lines.push(SEPARATOR);
    lines.push('FRAME ANALYSIS');
    lines.push(SEPARATOR);
    lines.push('');

    const stageResults = digest.stageResults as DigestStageResults | null;
    const frameAnalyses = digest.frameAnalyses as FrameAnalysis[] | null;

    if (stageResults && Object.keys(stageResults).length > 0) {
      // Sort frame indices numerically
      const frameIndices = Object.keys(stageResults)
        .map(k => parseInt(k))
        .sort((a, b) => a - b);

      for (const frameIndex of frameIndices) {
        const frameStages = stageResults[frameIndex];
        const frameAnalysis = frameAnalyses?.[frameIndex];
        const timestamp = frameAnalysis?.timestamp || frameIndex * 30; // Fallback to 30s intervals

        lines.push(`--- FRAME ${frameIndex} (${formatTimestamp(timestamp)}) ---`);
        lines.push('');

        // Description stage
        lines.push(formatStageResult('Description', frameStages.description));
        lines.push('');

        // Tagging stage
        lines.push(formatStageResult('Tagging', frameStages.tagging));
        lines.push('');

        // Classification stage
        lines.push(formatStageResult('Classification', frameStages.classification));
        lines.push('');

        // Frame analysis summary (if available)
        if (frameAnalysis) {
          lines.push('  FRAME SUMMARY:');
          lines.push(`    Performers: ${frameAnalysis.performerCount} (${frameAnalysis.genders?.join(', ') || 'unknown'})`);
          lines.push(`    Position: ${frameAnalysis.position || 'unknown'}`);
          lines.push(`    Setting: ${frameAnalysis.setting || 'unknown'}`);
          lines.push(`    Intensity: ${frameAnalysis.intensity || 'unknown'}`);
          lines.push(`    Visual Score: ${frameAnalysis.visualInterestScore || 'N/A'}/10`);
          lines.push(`    Key Moment: ${frameAnalysis.isKeyMoment ? `Yes (${frameAnalysis.keyMomentType})` : 'No'}`);
          if (frameAnalysis.description) {
            lines.push(`    Description: ${frameAnalysis.description.substring(0, 200)}${frameAnalysis.description.length > 200 ? '...' : ''}`);
          }
        }

        lines.push('');
        lines.push('');
      }
    } else {
      lines.push('No stage results available.');
      lines.push('');

      // Still show frame analyses if available
      if (frameAnalyses && frameAnalyses.length > 0) {
        lines.push('Frame analyses (summary only):');
        for (let i = 0; i < frameAnalyses.length; i++) {
          const fa = frameAnalyses[i];
          lines.push(`  Frame ${i} (${formatTimestamp(fa.timestamp)}): ${fa.position}, ${fa.intensity}, score=${fa.visualInterestScore}`);
        }
        lines.push('');
      }
    }

    // Transcript section
    lines.push(SEPARATOR);
    lines.push('TRANSCRIPT');
    lines.push(SEPARATOR);
    lines.push('');
    lines.push(formatTranscript(digest.transcript as TranscriptSegment[] | null));
    lines.push('');

    // Results section
    lines.push(SEPARATOR);
    lines.push('RESULTS');
    lines.push(SEPARATOR);
    lines.push('');

    lines.push('GENERATED TAGS');
    lines.push(THIN_SEPARATOR);
    lines.push(formatTags(digest.tags as DigestTag[] | null));
    lines.push('');

    lines.push('SUGGESTED CLIPS');
    lines.push(THIN_SEPARATOR);
    lines.push(formatClips(digest.suggestedClips as ClipSuggestion[] | null));
    lines.push('');

    // Ad cut spec if available
    if (digest.adCutSpec) {
      lines.push('AD CUT SPECIFICATION');
      lines.push(THIN_SEPARATOR);
      lines.push(JSON.stringify(digest.adCutSpec, null, 2));
      lines.push('');
    }
  }

  // Footer
  lines.push(SEPARATOR);
  lines.push(`Generated: ${new Date().toISOString()}`);
  if (isV2Pipeline) {
    lines.push(`Total Timeline Entries: ${tagTimelineEntries.length}`);
    lines.push(`Total Segments: ${segments.length}`);
    const sequenceClips = segments.filter(s => s.isIncluded).length;
    lines.push(`Sequence Clips: ${sequenceClips}`);
  } else {
    const frameAnalyses = digest.frameAnalyses as FrameAnalysis[] | null;
    lines.push(`Total Frames Analyzed: ${frameAnalyses?.length || 0}`);
    lines.push(`Total Tags: ${(digest.tags as DigestTag[] | null)?.length || 0}`);
    lines.push(`Total Clips Suggested: ${(digest.suggestedClips as ClipSuggestion[] | null)?.length || 0}`);
  }
  lines.push(SEPARATOR);

  return lines.join('\n');
}
