import { useState, useEffect, useCallback } from 'react';
import FilmstripViewer, { type DigestFrame } from './FilmstripViewer';
import FrameDetailPanel from './FrameDetailPanel';
import AnalysisLogPanel from './AnalysisLogPanel';
import TagApprovalPanel from './TagApprovalPanel';
import { TranscriptPanel } from './TranscriptPanel';
import { ComprehensiveLogModal } from './ComprehensiveLogModal';
import { useDigestSSE, type ApiStageResults } from '../../hooks/useDigestSSE';

type RightPanelTab = 'log' | 'tags' | 'transcript';

export interface SceneDetectionInfo {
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

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  words?: { word: string; start: number; end: number }[];
}

interface DigestDetailViewProps {
  digestId: number;
  videoId: number;
  videoDuration: number;
  status: string;
  transcript?: TranscriptSegment[] | null;
  authHeaders?: Record<string, string>;
}

export function DigestDetailView({
  digestId,
  videoId: _videoId,
  videoDuration: _videoDuration,
  status,
  transcript,
  authHeaders = {},
}: DigestDetailViewProps) {
  // Reserved for future use
  void _videoId;
  void _videoDuration;
  const [frames, setFrames] = useState<DigestFrame[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('log');
  const [pendingTagCount, setPendingTagCount] = useState<number>(0);
  const [showFullLog, setShowFullLog] = useState(false);
  const [sceneDetection, setSceneDetection] = useState<SceneDetectionInfo | null>(null);

  // Connect to SSE for real-time updates during analysis
  // Pipeline stages: extracting → scene_detection → analyzing → face_detection → transcribing → segmenting → synthesizing
  const pipelineStages = ['pending', 'extracting', 'scene_detection', 'analyzing', 'face_detection', 'transcribing', 'segmenting', 'synthesizing'];
  const isAnalyzing = [...pipelineStages, 'pending'].includes(status);
  const isCompleted = status === 'completed';
  // Use SSE hook with options - always enabled to receive updates and load persisted data
  const sseState = useDigestSSE(digestId, { enabled: isAnalyzing });
  // pipelineVersion is set to 'v2' when segment pipeline events are received
  const isV2Pipeline = sseState.pipelineVersion === 'v2';
  // V2 pipeline stages for progress display
  const v2Stages: string[] = ['pending', 'scene_detection', 'extracting', 'analyzing', 'face_detection', 'transcribing', 'segmenting', 'completed'];

  // Load pending tag count for badge
  useEffect(() => {
    if (!isCompleted) return;

    async function fetchPendingTagCount() {
      try {
        const response = await fetch(`/api/digests/${digestId}/pending-tags`, {
          headers: authHeaders,
        });
        if (response.ok) {
          const data = await response.json();
          setPendingTagCount(data.pendingTags?.length || 0);
        }
      } catch (err) {
        console.error('Failed to fetch pending tags count:', err);
      }
    }

    fetchPendingTagCount();
  }, [digestId, isCompleted, authHeaders]);

  const handleTagsChange = () => {
    // Decrement count optimistically, or refetch
    setPendingTagCount(prev => Math.max(0, prev - 1));
  };

  // Fetch frames, stage results, and logs
  const fetchFramesAndData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      // Fetch frames (includes persisted stageResults)
      const framesResponse = await fetch(`/api/digests/${digestId}/frames`, {
        headers: authHeaders,
      });
      if (!framesResponse.ok) {
        throw new Error(`Failed to fetch frames: ${framesResponse.status}`);
      }

      const framesData = await framesResponse.json();

      // Add auth token to frame URLs for img src requests
      const token = localStorage.getItem('accessToken');
      const framesWithAuth = (framesData.frames || []).map((frame: DigestFrame) => ({
        ...frame,
        url: token ? `${frame.url}?token=${encodeURIComponent(token)}` : frame.url,
      }));
      setFrames(framesWithAuth);

      // Extract scene detection data
      if (framesData.sceneDetection) {
        setSceneDetection(framesData.sceneDetection);
      }

      // Auto-select first frame if available
      if (framesWithAuth.length > 0) {
        setSelectedIndex(0);
      }

      // Fetch logs from API (for persistence when SSE is not connected)
      let logs: string[] = [];
      try {
        const logResponse = await fetch(`/api/digests/${digestId}/log`, {
          headers: authHeaders,
        });
        if (logResponse.ok) {
          const logData = await logResponse.json();
          if (logData.log) {
            logs = logData.log.split('\n').filter((line: string) => line.trim());
          }
        }
      } catch (logErr) {
        console.warn('Failed to fetch digest log:', logErr);
      }

      // Initialize SSE hook with persisted data from API
      const stageResults = framesData.stageResults as ApiStageResults | null;
      if (stageResults || logs.length > 0) {
        sseState.initializeFromApi(stageResults, logs);
      }
    } catch (err) {
      console.error('Error fetching frames:', err);
      setError(err instanceof Error ? err.message : 'Failed to load frames');
    } finally {
      setIsLoading(false);
    }
  }, [digestId, authHeaders, sseState.initializeFromApi]);

  // Fetch frames on mount
  useEffect(() => {
    fetchFramesAndData();
  }, [fetchFramesAndData]);

  // Refetch frames when SSE signals frames are ready (after extraction completes)
  useEffect(() => {
    if (sseState.framesReady && frames.length === 0) {
      fetchFramesAndData();
    }
  }, [sseState.framesReady, frames.length, fetchFramesAndData]);

  // Update frames with SSE data for real-time analysis display
  // Uses both frameAnalyses (complete) and frameStageResults (partial/in-progress)
  useEffect(() => {
    const hasAnalyses = sseState.frameAnalyses.size > 0;
    const hasStageResults = sseState.frameStageResults.size > 0;

    if (!hasAnalyses && !hasStageResults) return;

    setFrames(prevFrames => {
      return prevFrames.map((frame, index) => {
        // First check for complete analysis
        const sseAnalysis = sseState.frameAnalyses.get(index);
        if (sseAnalysis) {
          return {
            ...frame,
            analysis: {
              timestamp: sseAnalysis.timestamp,
              position: sseAnalysis.position,
              setting: sseAnalysis.setting,
              intensity: sseAnalysis.intensity,
              performerCount: sseAnalysis.performerCount,
              performerBreakdown: sseAnalysis.performerBreakdown,
              visualInterestScore: sseAnalysis.visualInterestScore,
              description: sseAnalysis.description,
              fullDescription: sseAnalysis.fullDescription,
              isKeyMoment: sseAnalysis.isKeyMoment,
              keyMomentType: sseAnalysis.keyMomentType,
              extractedTags: sseAnalysis.extractedTags,
              joytagTags: sseAnalysis.joytagTags,
              joytagInferenceMs: sseAnalysis.joytagInferenceMs,
              // Preserve face detection data from API response
              detectedFaces: frame.analysis?.detectedFaces,
            },
          };
        }

        // If no complete analysis, build partial from stage results
        const stageResults = sseState.frameStageResults.get(index);
        if (stageResults) {
          const descResult = stageResults.description?.parsedResult as {
            fullDescription?: string;
            performerCount?: number;
            performerBreakdown?: { women: number; men: number };
          } | undefined;
          const tagResult = stageResults.tagging?.parsedResult as {
            extractedTags?: Array<{ category: string; value: string; confidence: number; source?: 'vlm' | 'joytag' | 'merged' }>;
          } | undefined;
          const classResult = stageResults.classification?.parsedResult as {
            position?: string;
            setting?: string;
            intensity?: string;
            visualInterestScore?: number;
            isKeyMoment?: boolean;
            keyMomentType?: string;
          } | undefined;

          // Only update if we have at least description data
          if (descResult?.fullDescription || stageResults.description?.rawResponse) {
            return {
              ...frame,
              analysis: {
                timestamp: frame.analysis?.timestamp ?? index * 30, // fallback
                position: classResult?.position ?? frame.analysis?.position ?? 'analyzing...',
                setting: classResult?.setting ?? frame.analysis?.setting ?? 'analyzing...',
                intensity: classResult?.intensity ?? frame.analysis?.intensity ?? 'moderate',
                performerCount: descResult?.performerCount ?? frame.analysis?.performerCount ?? 0,
                performerBreakdown: descResult?.performerBreakdown ?? frame.analysis?.performerBreakdown,
                visualInterestScore: classResult?.visualInterestScore ?? frame.analysis?.visualInterestScore ?? 0,
                description: frame.analysis?.description ?? '',
                fullDescription: descResult?.fullDescription ?? stageResults.description?.rawResponse ?? 'Analyzing...',
                isKeyMoment: classResult?.isKeyMoment ?? frame.analysis?.isKeyMoment,
                keyMomentType: classResult?.keyMomentType ?? frame.analysis?.keyMomentType,
                extractedTags: tagResult?.extractedTags ?? frame.analysis?.extractedTags ?? [],
                joytagTags: frame.analysis?.joytagTags,
                joytagInferenceMs: frame.analysis?.joytagInferenceMs,
                // Preserve face detection data from API response
                detectedFaces: frame.analysis?.detectedFaces,
              },
            };
          }
        }

        return frame;
      });
    });
  }, [sseState.frameAnalyses, sseState.frameStageResults]);

  const selectedFrame = selectedIndex !== null ? frames[selectedIndex] : null;

  if (isLoading) {
    return (
      <div className="p-4 text-center text-gray-400">
        <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full mx-auto mb-2" />
        Loading frames...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-center text-red-400">
        {error}
      </div>
    );
  }

  if (frames.length === 0) {
    return (
      <div className="p-4 text-center text-gray-400">
        {isAnalyzing ? (
          <div className="space-y-3">
            <div className="animate-pulse text-yellow-400 mb-2">
              {status === 'scene_detection' ? 'Detecting scene boundaries...' :
               status === 'extracting' ? 'Extracting frames...' :
               'Processing...'}
            </div>
            <div className="text-sm">
              Status: {status.replace(/_/g, ' ')} ({sseState.progress}%)
            </div>
            {isV2Pipeline && sseState.sceneCount > 0 && (
              <div className="text-sm text-green-400">
                ✓ {sseState.sceneCount} scenes detected
              </div>
            )}
            {isV2Pipeline && sseState.activeContainers.length > 0 && (
              <div className="text-xs text-blue-400">
                Active: {sseState.activeContainers.join(', ')}
              </div>
            )}
          </div>
        ) : (
          'No frames have been extracted for this digest.'
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Analysis status banner */}
      {isAnalyzing && (
        <div className="bg-yellow-900/30 border border-yellow-600/50 rounded-lg p-3">
          <div className="flex items-center gap-3">
            <div className="animate-spin w-5 h-5 border-2 border-yellow-500 border-t-transparent rounded-full flex-shrink-0" />
            <div className="flex-1">
              <div className="text-yellow-400 font-medium">
                {isV2Pipeline ? 'Segment Pipeline Analysis' : 'Analysis in progress'}
              </div>
              <div className="text-yellow-400/70 text-sm">
                {status.replace(/_/g, ' ')} - {sseState.progress}%
                {!isV2Pipeline && sseState.currentFrame !== null && (
                  <span className="ml-2">
                    (Frame {sseState.currentFrame + 1}/{sseState.totalFrames})
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* V2 Pipeline Progress Details */}
          {isV2Pipeline && (
            <div className="mt-3 space-y-2">
              {/* Stage Progress Bar */}
              <div className="flex items-center gap-2">
                {v2Stages.slice(1).map((stage, idx) => {
                  const stageIndex = v2Stages.indexOf(status);
                  const isComplete = idx < stageIndex - 1;
                  const isCurrent = v2Stages[idx + 1] === status;
                  return (
                    <div
                      key={stage}
                      className={`flex-1 h-1.5 rounded ${
                        isComplete ? 'bg-green-500' :
                        isCurrent ? 'bg-yellow-500 animate-pulse' :
                        'bg-gray-700'
                      }`}
                      title={stage.replace(/_/g, ' ')}
                    />
                  );
                })}
              </div>

              {/* Stage Details Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {/* Scene Detection */}
                {(status === 'scene_detection' || sseState.sceneCount > 0) && (
                  <div className="bg-gray-800/50 rounded px-2 py-1">
                    <span className="text-gray-400">Scenes:</span>{' '}
                    <span className="text-white font-medium">{sseState.sceneCount}</span>
                    {sseState.combinedSceneDetection && (
                      <span className="text-gray-500 ml-1">
                        ({sseState.combinedSceneDetection.mergeStrategy})
                      </span>
                    )}
                  </div>
                )}

                {/* Combined Detection Breakdown */}
                {sseState.combinedSceneDetection && (
                  <div className="bg-gray-800/50 rounded px-2 py-1 col-span-2 sm:col-span-3">
                    <span className="text-gray-400">Detectors:</span>{' '}
                    {sseState.combinedSceneDetection.detectorResults
                      .filter(d => d.available)
                      .map((d, i, arr) => (
                        <span key={d.detector}>
                          <span className={`font-medium ${
                            d.detector === 'transnetv2' ? 'text-purple-400' :
                            d.detector === 'pyscenedetect' ? 'text-blue-400' :
                            'text-green-400'
                          }`}>
                            {d.detector === 'transnetv2' ? 'TransNet' :
                             d.detector === 'pyscenedetect' ? 'PyScene' :
                             'CLIP'}: {d.cutCount}
                          </span>
                          {i < arr.length - 1 && <span className="text-gray-500"> · </span>}
                        </span>
                      ))}
                    <span className="text-gray-500"> → </span>
                    <span className="text-white font-medium">{sseState.sceneCuts.length} merged</span>
                  </div>
                )}

                {/* Tag Timeline */}
                {sseState.analyzedFrames > 0 && (
                  <div className="bg-gray-800/50 rounded px-2 py-1">
                    <span className="text-gray-400">Tagged:</span>{' '}
                    <span className="text-white font-medium">
                      {sseState.analyzedFrames}{sseState.totalFrames > 0 && `/${sseState.totalFrames}`}
                    </span>
                  </div>
                )}

                {/* Faces Detected */}
                {sseState.facesDetected > 0 && (
                  <div className="bg-gray-800/50 rounded px-2 py-1">
                    <span className="text-gray-400">Faces:</span>{' '}
                    <span className="text-white font-medium">{sseState.facesDetected}</span>
                  </div>
                )}

                {/* Segments */}
                {sseState.segmentCounts && (
                  <div className="bg-gray-800/50 rounded px-2 py-1">
                    <span className="text-gray-400">Segments:</span>{' '}
                    <span className="text-white font-medium">
                      {Object.values(sseState.segmentCounts).reduce((a, b) => a + b, 0)}
                    </span>
                  </div>
                )}

                {/* Sequence */}
                {sseState.sequenceClipCount > 0 && (
                  <div className="bg-gray-800/50 rounded px-2 py-1">
                    <span className="text-gray-400">Sequence:</span>{' '}
                    <span className="text-white font-medium">{sseState.sequenceClipCount} clips</span>
                  </div>
                )}
              </div>

              {/* Container & VRAM Status */}
              {(sseState.activeContainers.length > 0 || sseState.currentVram) && (
                <div className="flex items-center gap-4 text-xs mt-1">
                  {/* Active Containers */}
                  {sseState.activeContainers.length > 0 && (
                    <div className="flex items-center gap-1">
                      <span className="text-gray-400">Containers:</span>
                      {sseState.activeContainers.map(container => (
                        <span key={container} className="px-1.5 py-0.5 bg-blue-600/30 text-blue-400 rounded">
                          {container}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* VRAM Usage */}
                  {sseState.currentVram && (
                    <div className="flex items-center gap-2">
                      <span className="text-gray-400">VRAM:</span>
                      <div className="w-24 h-2 bg-gray-700 rounded overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            (sseState.currentVram.vramUsed / sseState.currentVram.vramTotal) > 0.9 ? 'bg-red-500' :
                            (sseState.currentVram.vramUsed / sseState.currentVram.vramTotal) > 0.7 ? 'bg-yellow-500' :
                            'bg-green-500'
                          }`}
                          style={{ width: `${(sseState.currentVram.vramUsed / sseState.currentVram.vramTotal) * 100}%` }}
                        />
                      </div>
                      <span className="text-white">
                        {sseState.currentVram.vramUsed}/{sseState.currentVram.vramTotal}MB
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Filmstrip */}
      <FilmstripViewer
        frames={frames}
        selectedIndex={selectedIndex}
        onSelectFrame={setSelectedIndex}
        analysisProgress={isAnalyzing ? {
          currentFrame: sseState.currentFrame,
          currentStage: sseState.currentStage,
        } : undefined}
        sceneDetection={sceneDetection}
      />

      {/* Two-column layout: Frame details + Analysis log / Tag review */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Frame details */}
        <FrameDetailPanel
          frame={selectedFrame}
          frameIndex={selectedIndex}
        />

        {/* Right: Analysis log or Tag review */}
        <div className="space-y-3">
          {/* Tab toggle for completed digests */}
          {isCompleted && (
            <div className="flex items-center justify-between border-b border-gray-700 pb-2">
              <div className="flex gap-2">
                <button
                  onClick={() => setRightPanelTab('log')}
                  className={`px-3 py-1.5 rounded-t-lg text-sm font-medium transition-colors ${
                    rightPanelTab === 'log'
                      ? 'bg-gray-700 text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Analysis Log
                </button>
                <button
                  onClick={() => setRightPanelTab('tags')}
                  className={`px-3 py-1.5 rounded-t-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                    rightPanelTab === 'tags'
                      ? 'bg-gray-700 text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Tag Review
                  {pendingTagCount > 0 && (
                    <span className="px-1.5 py-0.5 text-xs bg-purple-600 text-white rounded-full">
                      {pendingTagCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setRightPanelTab('transcript')}
                  className={`px-3 py-1.5 rounded-t-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                    rightPanelTab === 'transcript'
                      ? 'bg-gray-700 text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                  </svg>
                  Transcript
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowFullLog(true)}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
                  title="View comprehensive log with all prompts and responses"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Full Log
                </button>
                <a
                  href={`/api/digests/${digestId}/comprehensive-log?download=true`}
                  download={`digest_${digestId}_full.txt`}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs bg-green-600 hover:bg-green-700 text-white rounded transition-colors"
                  title="Download comprehensive log"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Download
                </a>
              </div>
            </div>
          )}

          {/* Panel content */}
          {(!isCompleted || rightPanelTab === 'log') ? (
            <AnalysisLogPanel
              sseState={sseState}
              selectedFrameIndex={selectedIndex}
              sceneDetection={sceneDetection}
              frames={frames}
            />
          ) : rightPanelTab === 'tags' ? (
            <TagApprovalPanel
              digestId={digestId}
              onTagsChange={handleTagsChange}
            />
          ) : (
            <TranscriptPanel transcript={transcript} sceneDetection={sceneDetection} />
          )}
        </div>
      </div>

      {/* Comprehensive Log Modal */}
      <ComprehensiveLogModal
        digestId={digestId}
        isOpen={showFullLog}
        onClose={() => setShowFullLog(false)}
        authHeaders={authHeaders}
      />
    </div>
  );
}

export default DigestDetailView;
