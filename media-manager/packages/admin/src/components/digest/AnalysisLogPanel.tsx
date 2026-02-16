import { useState } from 'react';
import PipelineStepCard from './PipelineStepCard';
import ContainerStatusBar from './ContainerStatusBar';
import type { DigestSSEState, PipelineStep } from '../../hooks/useDigestSSE';
import type { UseDigestSSEReturn } from '../../hooks/useDigestSSE';
import { getExpectedPipelineSteps, formatDuration } from '../../hooks/useDigestSSE';

interface SceneDetectionInfo {
  cuts: number[];
  sceneCount: number;
  duration: number;
  detector: string;
  threshold: number;
  cachedAt: Date | null;
  // Combined detection fields (when detector === 'combined')
  transnetCuts?: number[];
  pyscenedetectCuts?: number[];
  clipCuts?: number[];
  mergeStrategy?: 'weighted' | 'union' | 'intersection' | 'majority';
  toleranceSeconds?: number;
  detectorsUsed?: string[];
}

interface DigestFrame {
  filename: string;
  url: string;
  analysis: {
    timestamp: number;
  } | null;
}

interface AnalysisLogPanelProps {
  sseState: DigestSSEState | UseDigestSSEReturn;
  selectedFrameIndex: number | null;
  sceneDetection?: SceneDetectionInfo | null;
  frames?: DigestFrame[];
}

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Get step status icon
function getStepStatusIcon(status: PipelineStep['status'] | 'not_started'): { icon: string; className: string } {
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
    case 'not_started':
    default:
      return { icon: '○', className: 'text-gray-500' };
  }
}

export function AnalysisLogPanel({ sseState, selectedFrameIndex, sceneDetection, frames }: AnalysisLogPanelProps) {
  const [showRaw, setShowRaw] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [showScenes, setShowScenes] = useState(false);
  const [showPipelineSteps, setShowPipelineSteps] = useState(true);
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);

  // Get selected frame timestamp for timeline marker
  const selectedFrameTimestamp = selectedFrameIndex !== null && frames?.[selectedFrameIndex]?.analysis
    ? frames[selectedFrameIndex].analysis?.timestamp ?? null
    : null;

  const isV2Pipeline = sseState.pipelineVersion === 'v2';

  // Get expected steps and merge with actual steps
  const expectedSteps = getExpectedPipelineSteps();
  const mergedSteps = expectedSteps.map(expected => {
    const actual = sseState.pipelineSteps.find(s => s.stepType === expected.stepType);
    if (actual) {
      return actual;
    }
    // Return a placeholder for not-yet-started steps
    return {
      id: expected.stepType,
      name: expected.name,
      stepType: expected.stepType,
      status: 'pending' as const,
      progress: 0,
      durationMs: null,
      startedAt: null,
      completedAt: null,
      error: null,
      result: null,
      events: [],
    };
  });

  // Check if any steps have started
  const hasAnySteps = sseState.pipelineSteps.length > 0;

  return (
    <div className="bg-gray-800 rounded-lg p-4 space-y-4 overflow-y-auto max-h-[500px]">
      {/* Header with toggle */}
      <div className="flex items-center justify-between border-b border-gray-700 pb-2">
        <h3 className="font-medium text-white">
          {selectedFrameIndex !== null
            ? `Analysis Log - Frame ${selectedFrameIndex + 1}`
            : 'Analysis Log'
          }
        </h3>

        <div className="flex items-center gap-2">
          {/* Clean/Raw toggle */}
          <div className="flex bg-gray-700 rounded-lg p-0.5">
            <button
              onClick={() => setShowRaw(false)}
              className={`px-2 py-1 text-xs rounded ${!showRaw ? 'bg-gray-600 text-white' : 'text-gray-400'}`}
            >
              Clean
            </button>
            <button
              onClick={() => setShowRaw(true)}
              className={`px-2 py-1 text-xs rounded ${showRaw ? 'bg-gray-600 text-white' : 'text-gray-400'}`}
            >
              Raw
            </button>
          </div>
        </div>
      </div>

      {/* SSE Status */}
      <div className="flex items-center gap-2 text-sm">
        <div className={`w-2 h-2 rounded-full ${
          sseState.isConnected
            ? 'bg-green-500'
            : ('loadedFromPersistence' in sseState && sseState.loadedFromPersistence)
              ? 'bg-blue-500'
              : 'bg-gray-500'
        }`} />
        <span className="text-gray-400">
          {sseState.isConnected
            ? 'Connected'
            : ('loadedFromPersistence' in sseState && sseState.loadedFromPersistence)
              ? 'Loaded from history'
              : 'Disconnected'
          }
        </span>
        {sseState.status && sseState.status !== 'unknown' && (
          <span className="text-gray-500">- {sseState.status}</span>
        )}
        {sseState.progress > 0 && sseState.progress < 100 && (
          <span className="text-blue-400">{sseState.progress}%</span>
        )}
      </div>

      {/* Pipeline Steps Section (V2 only) */}
      {(isV2Pipeline || hasAnySteps) && (
        <div className="border border-gray-700 rounded-lg overflow-hidden">
          {/* Pipeline Steps Header */}
          <button
            onClick={() => setShowPipelineSteps(!showPipelineSteps)}
            className="flex items-center justify-between w-full px-3 py-2 bg-gray-700/50 hover:bg-gray-700/70 transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-white">Pipeline Steps</span>
              <span className="text-xs text-gray-400">
                ({sseState.pipelineSteps.filter(s => s.status === 'completed').length}/{expectedSteps.length} complete)
              </span>
            </div>
            <svg
              className={`w-4 h-4 text-gray-400 transition-transform ${showPipelineSteps ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {showPipelineSteps && (
            <div className="p-3 space-y-3">
              {/* Step Indicator Bar */}
              <div className="flex items-center gap-1">
                {mergedSteps.map((step, idx) => {
                  const statusInfo = getStepStatusIcon(step.status);
                  const isLast = idx === mergedSteps.length - 1;
                  return (
                    <div key={step.stepType} className="flex items-center flex-1">
                      <div
                        className={`flex flex-col items-center cursor-pointer hover:opacity-80`}
                        onClick={() => setExpandedStepId(expandedStepId === step.id ? null : step.id)}
                        title={`${step.name}: ${step.status}${step.durationMs ? ` (${formatDuration(step.durationMs)})` : ''}`}
                      >
                        <span className={`text-lg ${statusInfo.className}`}>{statusInfo.icon}</span>
                        <span className="text-xs text-gray-400 truncate max-w-16">{step.stepType.replace('_', '\n')}</span>
                      </div>
                      {!isLast && (
                        <div className={`flex-1 h-0.5 mx-1 ${
                          step.status === 'completed' ? 'bg-green-500' :
                          step.status === 'running' ? 'bg-yellow-500' :
                          'bg-gray-600'
                        }`} />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Container Status Bar */}
              {(sseState.activeContainers.length > 0 || sseState.currentVram || sseState.containerHistory.length > 0) && (
                <ContainerStatusBar
                  activeContainers={sseState.activeContainers}
                  containerStatuses={sseState.containerStatuses}
                  containerHistory={sseState.containerHistory}
                  currentVram={sseState.currentVram}
                  vramSnapshots={sseState.vramSnapshots}
                />
              )}

              {/* Expanded Step Details */}
              {expandedStepId && (
                <div className="mt-2">
                  {mergedSteps
                    .filter(step => step.id === expandedStepId)
                    .map(step => (
                      <PipelineStepCard
                        key={step.id}
                        step={step}
                        isExpanded={true}
                        onToggleExpand={() => setExpandedStepId(null)}
                        showEvents={true}
                        maxEvents={100}
                      />
                    ))
                  }
                </div>
              )}

              {/* Show all steps when no specific step is expanded */}
              {!expandedStepId && hasAnySteps && (
                <div className="space-y-2">
                  {sseState.pipelineSteps.map(step => (
                    <PipelineStepCard
                      key={step.id}
                      step={step}
                      isExpanded={false}
                      onToggleExpand={() => setExpandedStepId(step.id)}
                      showEvents={true}
                      maxEvents={10}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Scene Detection Section */}
      <div className="border-t border-gray-700 pt-3">
        <button
          onClick={() => setShowScenes(!showScenes)}
          className="flex items-center gap-2 text-sm text-gray-400 hover:text-gray-300 w-full"
        >
          <span>{showScenes ? '\u25BC' : '\u25B6'}</span>
          <span>Scene Detection {sceneDetection ? `(${sceneDetection.sceneCount} scenes)` : ''}</span>
          {sceneDetection ? (
            <span className="ml-auto text-xs bg-blue-600/30 text-blue-300 px-1.5 rounded">cached</span>
          ) : (
            <span className="ml-auto text-xs bg-gray-600/50 text-gray-400 px-1.5 rounded">no data</span>
          )}
        </button>

        {showScenes && sceneDetection && (
          <div className="mt-2 bg-gray-900 rounded p-3 space-y-3">
            {/* Summary stats */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-gray-500">Scenes:</span>
                <span className="text-gray-300 ml-1">{sceneDetection.sceneCount}</span>
              </div>
              <div>
                <span className="text-gray-500">Cuts:</span>
                <span className="text-gray-300 ml-1">{sceneDetection.cuts.length}</span>
              </div>
              <div>
                <span className="text-gray-500">Detector:</span>
                <span className="text-gray-300 ml-1">{sceneDetection.detector}</span>
              </div>
              {sceneDetection.detector !== 'combined' ? (
                <div>
                  <span className="text-gray-500">Threshold:</span>
                  <span className="text-gray-300 ml-1">{sceneDetection.threshold}</span>
                </div>
              ) : (
                <div>
                  <span className="text-gray-500">Strategy:</span>
                  <span className="text-gray-300 ml-1">{sceneDetection.mergeStrategy ?? 'weighted'}</span>
                </div>
              )}
            </div>

            {/* Combined Detection Breakdown */}
            {sceneDetection.detector === 'combined' && (
              <div className="bg-gray-800/50 rounded p-2 space-y-2">
                <div className="text-xs text-gray-400 font-medium">Detector Breakdown</div>
                <div className="grid grid-cols-4 gap-2 text-xs">
                  {sceneDetection.transnetCuts !== undefined && (
                    <div className="bg-purple-900/30 rounded p-1.5 text-center">
                      <div className="text-purple-400 font-medium">TransNet</div>
                      <div className="text-white text-sm">{sceneDetection.transnetCuts.length} cuts</div>
                    </div>
                  )}
                  {sceneDetection.pyscenedetectCuts !== undefined && (
                    <div className="bg-blue-900/30 rounded p-1.5 text-center">
                      <div className="text-blue-400 font-medium">PyScene</div>
                      <div className="text-white text-sm">{sceneDetection.pyscenedetectCuts.length} cuts</div>
                    </div>
                  )}
                  {sceneDetection.clipCuts !== undefined && (
                    <div className="bg-green-900/30 rounded p-1.5 text-center">
                      <div className="text-green-400 font-medium">CLIP</div>
                      <div className="text-white text-sm">{sceneDetection.clipCuts.length} cuts</div>
                    </div>
                  )}
                  <div className="bg-orange-900/30 rounded p-1.5 text-center">
                    <div className="text-orange-400 font-medium">Merged</div>
                    <div className="text-white text-sm">{sceneDetection.cuts.length} cuts</div>
                  </div>
                </div>
                {sceneDetection.toleranceSeconds !== undefined && (
                  <div className="text-xs text-gray-500">
                    Merge tolerance: {sceneDetection.toleranceSeconds}s
                  </div>
                )}
              </div>
            )}

            {/* Enhanced Timeline visualization */}
            <div>
              <div className="text-xs text-gray-500 mb-1">Timeline</div>
              <div className="relative h-6 bg-gray-800 rounded overflow-hidden">
                {/* Scene regions with alternating colors */}
                {sceneDetection.cuts.length > 0 && (
                  <>
                    {/* First scene */}
                    <div
                      className="absolute top-0 bottom-0 bg-gray-700/50"
                      style={{
                        left: '0%',
                        width: `${(sceneDetection.cuts[0] / sceneDetection.duration) * 100}%`
                      }}
                    />
                    {/* Subsequent scenes */}
                    {sceneDetection.cuts.map((cut, i) => {
                      const nextCut = sceneDetection.cuts[i + 1] ?? sceneDetection.duration;
                      const width = ((nextCut - cut) / sceneDetection.duration) * 100;
                      return (
                        <div
                          key={i}
                          className={`absolute top-0 bottom-0 ${i % 2 === 0 ? 'bg-gray-600/30' : 'bg-gray-700/50'}`}
                          style={{
                            left: `${(cut / sceneDetection.duration) * 100}%`,
                            width: `${width}%`
                          }}
                        />
                      );
                    })}
                  </>
                )}

                {/* Scene cut markers */}
                {sceneDetection.cuts.map((cut, i) => (
                  <div
                    key={i}
                    className="absolute top-0 bottom-0 w-0.5 bg-orange-500 z-10"
                    style={{ left: `${(cut / sceneDetection.duration) * 100}%` }}
                    title={`Cut at ${formatTimestamp(cut)}`}
                  />
                ))}

                {/* Frame markers */}
                {frames && frames.map((frame, idx) => {
                  const timestamp = frame.analysis?.timestamp ?? idx * 30;
                  const isSelected = idx === selectedFrameIndex;
                  return (
                    <div
                      key={idx}
                      className={`absolute top-1 w-1 h-1 rounded-full ${
                        isSelected ? 'bg-blue-400 w-1.5 h-4 top-1' : 'bg-gray-400/50'
                      }`}
                      style={{ left: `${(timestamp / sceneDetection.duration) * 100}%` }}
                      title={`Frame ${idx + 1}: ${formatTimestamp(timestamp)}`}
                    />
                  );
                })}

                {/* Current frame marker (larger) */}
                {selectedFrameTimestamp !== null && (
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-blue-500 z-20"
                    style={{ left: `${(selectedFrameTimestamp / sceneDetection.duration) * 100}%` }}
                    title={`Current: ${formatTimestamp(selectedFrameTimestamp)}`}
                  />
                )}
              </div>
              <div className="text-xs text-gray-500 flex justify-between mt-1">
                <span>0:00</span>
                <span>{formatTimestamp(sceneDetection.duration)}</span>
              </div>
            </div>

            {/* Legend */}
            <div className="flex gap-4 text-xs text-gray-500">
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 bg-orange-500 rounded-sm" />
                <span>Scene cuts</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 bg-blue-500 rounded-sm" />
                <span>Current frame</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="w-1 h-1 bg-gray-400 rounded-full" />
                <span>Frames</span>
              </div>
            </div>

            {/* Detection timestamp */}
            {sceneDetection.cachedAt && (
              <div className="text-xs text-gray-500 pt-2 border-t border-gray-700">
                Detected: {new Date(sceneDetection.cachedAt).toLocaleString()}
              </div>
            )}
          </div>
        )}

        {showScenes && !sceneDetection && (
          <div className="mt-2 bg-gray-900 rounded p-3 text-xs text-gray-400">
            <p className="mb-2">No scene detection data available for this video.</p>
            <p className="text-gray-500">
              Scene detection requires the <code className="bg-gray-800 px-1 rounded">scene-detection</code> service
              to be running when the digest is created. Start it with:
            </p>
            <code className="block mt-1 bg-gray-800 px-2 py-1 rounded text-gray-400">
              docker compose --profile ai up -d scene-detection
            </code>
          </div>
        )}
      </div>

      {/* Expandable raw logs section */}
      <div className="border-t border-gray-700 pt-3">
        <button
          onClick={() => setShowLogs(!showLogs)}
          className="flex items-center gap-2 text-sm text-gray-400 hover:text-gray-300"
        >
          <span>{showLogs ? '\u25BC' : '\u25B6'}</span>
          <span>Raw Logs ({sseState.logs.length} entries)</span>
        </button>

        {showLogs && sseState.logs.length > 0 && (
          <div className="mt-2 bg-gray-900 rounded p-2 max-h-40 overflow-y-auto">
            {sseState.logs.slice(-50).map((log, idx) => (
              <div key={idx} className="text-xs text-gray-400 font-mono py-0.5">
                {log}
              </div>
            ))}
          </div>
        )}

        {showLogs && sseState.logs.length === 0 && (
          <div className="mt-2 text-xs text-gray-500">
            No logs yet
          </div>
        )}
      </div>
    </div>
  );
}

export default AnalysisLogPanel;
