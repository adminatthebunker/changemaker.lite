import { useState, type ReactNode } from 'react';
import { type PipelineStep, type PipelineStepEvent, formatDuration } from '../../hooks/useDigestSSE';

interface PipelineStepCardProps {
  step: PipelineStep;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  showEvents?: boolean;
  maxEvents?: number;
}

function getStatusIcon(status: PipelineStep['status']): { icon: string; className: string } {
  switch (status) {
    case 'completed':
      return { icon: '✓', className: 'text-green-400' };
    case 'running':
      return { icon: '◐', className: 'text-yellow-400 animate-pulse' };
    case 'failed':
      return { icon: '✗', className: 'text-red-400' };
    case 'skipped':
      return { icon: '⊘', className: 'text-gray-500' };
    case 'waiting_resource':
      return { icon: '◔', className: 'text-orange-400' };
    case 'queued':
      return { icon: '◷', className: 'text-blue-400' };
    case 'pending':
    default:
      return { icon: '○', className: 'text-gray-500' };
  }
}

function getStatusBgColor(status: PipelineStep['status']): string {
  switch (status) {
    case 'completed':
      return 'bg-green-900/30 border-green-600/50';
    case 'running':
      return 'bg-yellow-900/30 border-yellow-600/50';
    case 'failed':
      return 'bg-red-900/30 border-red-600/50';
    case 'waiting_resource':
      return 'bg-orange-900/30 border-orange-600/50';
    case 'queued':
      return 'bg-blue-900/30 border-blue-600/50';
    default:
      return 'bg-gray-800/50 border-gray-700/50';
  }
}

function formatEventType(type: PipelineStepEvent['type']): { label: string; color: string } {
  switch (type) {
    case 'stage_start':
      return { label: 'START', color: 'text-blue-400' };
    case 'stage_complete':
      return { label: 'DONE', color: 'text-green-400' };
    case 'progress':
      return { label: 'PROG', color: 'text-gray-400' };
    case 'prompt_call':
      return { label: 'CALL', color: 'text-purple-400' };
    case 'log':
      return { label: 'LOG', color: 'text-gray-400' };
    case 'warning':
      return { label: 'WARN', color: 'text-yellow-400' };
    case 'error':
      return { label: 'ERR', color: 'text-red-400' };
    default:
      return { label: String(type), color: 'text-gray-400' };
  }
}

function formatRelativeTime(ms: number): string {
  if (ms < 1000) return `+${ms}ms`;
  const seconds = (ms / 1000).toFixed(1);
  return `+${seconds}s`;
}

function formatResultSummary(result: unknown): string {
  if (result === null || result === undefined) return '';
  if (typeof result === 'object') {
    return Object.entries(result as Record<string, unknown>)
      .slice(0, 3)
      .map(([key, value]) => `${key}: ${String(value)}`)
      .join(', ');
  }
  return String(result);
}

function renderDuration(status: string, elapsedMs: number | null, durationMs: number | null): ReactNode {
  if (status === 'running' && elapsedMs !== null) {
    return <span className="text-yellow-400">{formatDuration(elapsedMs)}</span>;
  }
  return formatDuration(durationMs);
}

export function PipelineStepCard({
  step,
  isExpanded = false,
  onToggleExpand,
  showEvents = true,
  maxEvents = 50,
}: PipelineStepCardProps) {
  const [localExpanded, setLocalExpanded] = useState(false);
  const expanded = onToggleExpand ? isExpanded : localExpanded;
  const toggleExpand = onToggleExpand ?? (() => setLocalExpanded(!localExpanded));

  const statusInfo = getStatusIcon(step.status);
  const bgColor = getStatusBgColor(step.status);

  // Get elapsed time for running steps
  const elapsedMs: number | null = step.status === 'running' && step.startedAt !== null
    ? Date.now() - step.startedAt
    : step.durationMs;

  // Filter events to show (skip frequent progress events when not expanded)
  const eventsToShow = expanded
    ? step.events.slice(-maxEvents)
    : step.events.filter(e => e.type !== 'progress').slice(-5);

  // Pre-compute values to avoid inline expressions
  const resultSummary: string = formatResultSummary(step.result);
  const errorMessage: string = step.error !== null ? String(step.error) : '';
  const resultJson: string = step.result !== null ? JSON.stringify(step.result, null, 2) : '';

  return (
    <div className={`rounded-lg border ${bgColor} overflow-hidden`}>
      {/* Header */}
      <button
        type="button"
        onClick={toggleExpand}
        className="w-full px-3 py-2 flex items-center gap-3 hover:bg-white/5 transition-colors"
      >
        {/* Status icon */}
        <span className={`text-lg ${statusInfo.className}`}>{statusInfo.icon}</span>

        {/* Step name and type */}
        <div className="flex-1 text-left">
          <div className="text-sm font-medium text-white">{step.name}</div>
          <div className="text-xs text-gray-400">{step.stepType}</div>
        </div>

        {/* Progress bar for running steps */}
        {step.status === 'running' && step.progress > 0 && (
          <div className="w-20">
            <div className="h-1.5 bg-gray-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-yellow-500 transition-all"
                style={{ width: `${step.progress}%` }}
              />
            </div>
            <div className="text-xs text-gray-400 text-right mt-0.5">{step.progress}%</div>
          </div>
        )}

        {/* Duration */}
        <div className="text-sm text-gray-400">
          {renderDuration(step.status, elapsedMs, step.durationMs)}
        </div>

        {/* Expand indicator */}
        {showEvents && step.events.length > 0 && (
          <svg
            className={`w-4 h-4 text-gray-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </button>

      {/* Result summary (when completed) */}
      {step.status === 'completed' && resultSummary && !expanded && (
        <div className="px-3 pb-2 text-xs text-gray-400">
          {resultSummary}
        </div>
      )}

      {/* Error message (when failed) */}
      {step.status === 'failed' && errorMessage && (
        <div className="px-3 pb-2 text-xs text-red-400">
          {errorMessage}
        </div>
      )}

      {/* Expanded events list */}
      {expanded && showEvents && step.events.length > 0 && (
        <div className="border-t border-gray-700/50 max-h-60 overflow-y-auto">
          <div className="px-3 py-2 space-y-1">
            {eventsToShow.map((event, idx) => {
              const eventType = formatEventType(event.type);
              const eventText: string = event.name ?? event.message ?? '';
              const eventDuration: number | undefined = event.durationMs;
              return (
                <div key={idx} className="flex items-start gap-2 text-xs">
                  <span className="text-gray-500 font-mono w-14 flex-shrink-0">
                    {formatRelativeTime(event.relativeTime)}
                  </span>
                  <span className={`font-medium w-10 flex-shrink-0 ${eventType.color}`}>
                    {eventType.label}
                  </span>
                  <span className="text-gray-300 flex-1 truncate">
                    {eventText}
                  </span>
                  {eventDuration !== undefined && eventDuration > 0 && (
                    <span className="text-gray-500 flex-shrink-0">
                      ({formatDuration(eventDuration)})
                    </span>
                  )}
                </div>
              );
            })}
            {step.events.length > maxEvents && (
              <div className="text-xs text-gray-500 text-center pt-1">
                ... {step.events.length - maxEvents} more events
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full result (when expanded and completed) */}
      {expanded && step.status === 'completed' && resultJson && (
        <div className="border-t border-gray-700/50 px-3 py-2">
          <div className="text-xs text-gray-400 mb-1">Result:</div>
          <pre className="text-xs text-gray-300 bg-gray-900/50 p-2 rounded overflow-x-auto">
            {resultJson}
          </pre>
        </div>
      )}
    </div>
  );
}

export default PipelineStepCard;
