import { useRef, useEffect, useCallback } from 'react';

export interface DetectedFace {
  faceId: number;
  performerId: number | null;
  performerName: string | null;
  faceCropPath: string | null;
  confidence: number | null;
  gender: number | null;
  detectionScore: number | null;
}

export interface DigestFrame {
  filename: string;
  url: string;
  analysis: {
    timestamp: number;
    position: string;
    setting: string;
    intensity: string;
    performerCount: number;
    performerBreakdown?: { women: number; men: number };
    visualInterestScore: number;
    description: string;
    fullDescription?: string;
    isKeyMoment?: boolean;
    keyMomentType?: string;
    keyMomentReason?: string;
    extractedTags?: Array<{
      category: string;
      value: string;
      confidence: number;
      source?: 'vlm' | 'joytag' | 'merged';
    }>;
    // JoyTag visual tags (direct from JoyTag service)
    joytagTags?: Array<{
      tag: string;
      confidence: number;
      category?: string;
      mappedValue?: string;
    }>;
    joytagInferenceMs?: number;
    // Face detection data
    detectedFaces?: DetectedFace[];
  } | null;
}

interface SceneDetectionInfo {
  cuts: number[];
  sceneCount: number;
  duration: number;
  detector: string;
  threshold: number;
  cachedAt: Date | null;
}

interface FilmstripViewerProps {
  frames: DigestFrame[];
  selectedIndex: number | null;
  onSelectFrame: (index: number) => void;
  analysisProgress?: {
    currentFrame: number | null;
    currentStage: 'description' | 'tagging' | 'classification' | null;
  };
  sceneDetection?: SceneDetectionInfo | null;
}

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Check if there's a scene cut between two timestamps
function getSceneCutsBetween(
  startTime: number,
  endTime: number,
  cuts: number[]
): number[] {
  return cuts.filter(cut => cut > startTime && cut < endTime);
}

// Get the scene number for a given timestamp (1-indexed)
function getSceneForTimestamp(timestamp: number, cuts: number[]): number {
  if (cuts.length === 0) return 1;
  let scene = 1;
  for (const cut of cuts) {
    if (timestamp >= cut) {
      scene++;
    } else {
      break;
    }
  }
  return scene;
}

// Scene background colors (subtle alternating colors)
const sceneColors = [
  'bg-gray-800/40',
  'bg-gray-750/40',
];

// Get background color for a scene (alternates between colors)
function getSceneBackground(sceneNumber: number): string {
  return sceneColors[(sceneNumber - 1) % sceneColors.length];
}

export function FilmstripViewer({
  frames,
  selectedIndex,
  onSelectFrame,
  analysisProgress,
  sceneDetection,
}: FilmstripViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);

  // Scroll selected frame into view
  useEffect(() => {
    if (selectedRef.current && containerRef.current) {
      selectedRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [selectedIndex]);

  // Handle keyboard navigation
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (selectedIndex === null) return;

    if (e.key === 'ArrowLeft' && selectedIndex > 0) {
      e.preventDefault();
      onSelectFrame(selectedIndex - 1);
    } else if (e.key === 'ArrowRight' && selectedIndex < frames.length - 1) {
      e.preventDefault();
      onSelectFrame(selectedIndex + 1);
    }
  }, [selectedIndex, frames.length, onSelectFrame]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Handle horizontal scroll with mouse wheel
  const handleWheel = useCallback((e: WheelEvent) => {
    if (containerRef.current && e.deltaY !== 0) {
      e.preventDefault();
      containerRef.current.scrollLeft += e.deltaY;
    }
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (container) {
      container.addEventListener('wheel', handleWheel, { passive: false });
      return () => container.removeEventListener('wheel', handleWheel);
    }
  }, [handleWheel]);

  if (frames.length === 0) {
    return (
      <div className="bg-gray-800 rounded-lg p-4 text-center text-gray-400">
        No frames extracted yet
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-lg p-2">
      {/* Navigation hint */}
      <div className="flex justify-between items-center mb-2 px-2 text-xs text-gray-400">
        <div className="flex items-center gap-3">
          <span>{frames.length} frames</span>
          {sceneDetection && (
            <span className="flex items-center gap-1">
              <span className="w-1 h-3 bg-orange-500 rounded-full inline-block" />
              <span>{sceneDetection.sceneCount} scenes</span>
            </span>
          )}
        </div>
        <span>Use arrow keys or scroll to navigate</span>
      </div>

      {/* Filmstrip container */}
      <div
        ref={containerRef}
        className="flex gap-1 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-gray-800"
        style={{ scrollBehavior: 'smooth' }}
      >
        {frames.map((frame, index) => {
          const isSelected = selectedIndex === index;
          const isAnalyzing = analysisProgress?.currentFrame === index;
          const analysis = frame.analysis;

          // Check if there's a scene cut between this frame and the next
          const currentTimestamp = analysis?.timestamp ?? index * 30;
          const nextFrame = frames[index + 1];
          const nextTimestamp = nextFrame?.analysis?.timestamp ?? (index + 1) * 30;
          const sceneCutsBetween = sceneDetection?.cuts
            ? getSceneCutsBetween(currentTimestamp, nextTimestamp, sceneDetection.cuts)
            : [];
          const hasSceneCutAfter = sceneCutsBetween.length > 0;

          // Get scene number for this frame
          const sceneNumber = sceneDetection?.cuts
            ? getSceneForTimestamp(currentTimestamp, sceneDetection.cuts)
            : 1;
          const sceneBackground = getSceneBackground(sceneNumber);

          return (
            <div key={frame.filename} className="flex items-stretch">
              {/* Frame */}
              <div
                ref={isSelected ? selectedRef : null}
                onClick={() => onSelectFrame(index)}
                className={`
                  relative flex-shrink-0 cursor-pointer transition-all duration-200
                  ${isSelected ? 'ring-2 ring-blue-500 scale-105' : 'hover:ring-1 hover:ring-gray-500'}
                  ${isAnalyzing ? 'ring-2 ring-yellow-500 animate-pulse' : ''}
                `}
                style={{ width: '120px' }}
              >
              {/* Frame image with scene background */}
              <div className={`relative aspect-video ${sceneBackground} rounded overflow-hidden`}>
                <img
                  src={frame.url}
                  alt={`Frame at ${formatTimestamp(analysis?.timestamp || index * 30)}`}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />

                {/* Score badge */}
                {analysis && (
                  <div className="absolute top-1 right-1 bg-black/70 text-white text-xs px-1 rounded">
                    {analysis.visualInterestScore}/10
                  </div>
                )}

                {/* Key moment badge */}
                {analysis?.isKeyMoment && (
                  <div className={`
                    absolute top-1 left-1 text-xs px-1 rounded font-medium
                    ${analysis.keyMomentType === 'climax' ? 'bg-pink-500' : ''}
                    ${analysis.keyMomentType === 'action_peak' ? 'bg-orange-500' : ''}
                    ${analysis.keyMomentType === 'intro' ? 'bg-green-500' : ''}
                    ${analysis.keyMomentType === 'transition' ? 'bg-cyan-500' : ''}
                    ${analysis.keyMomentType === 'outro' ? 'bg-purple-500' : ''}
                    ${!analysis.keyMomentType ? 'bg-yellow-500' : ''}
                  `}>
                    {analysis.keyMomentType || 'key'}
                  </div>
                )}

                {/* Performer count badge */}
                {analysis && analysis.performerCount > 0 && analysis.performerBreakdown && (
                  <div className="absolute bottom-1 right-1 bg-black/70 text-white text-xs px-1 rounded flex items-center gap-0.5">
                    {analysis.performerBreakdown.women > 0 && (
                      <span className="text-pink-400">{analysis.performerBreakdown.women}F</span>
                    )}
                    {analysis.performerBreakdown.women > 0 && analysis.performerBreakdown.men > 0 && (
                      <span className="text-gray-400">/</span>
                    )}
                    {analysis.performerBreakdown.men > 0 && (
                      <span className="text-blue-400">{analysis.performerBreakdown.men}M</span>
                    )}
                  </div>
                )}

                {/* Analyzing overlay */}
                {isAnalyzing && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <div className="flex flex-col items-center">
                      <div className="w-6 h-6 border-2 border-yellow-500 border-t-transparent rounded-full animate-spin" />
                      <span className="text-xs text-yellow-400 mt-1">
                        {analysisProgress?.currentStage || 'analyzing'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Timestamp at bottom with scene info */}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-white font-mono">
                      {formatTimestamp(currentTimestamp)}
                    </span>
                    {sceneDetection && sceneDetection.cuts.length > 0 && (
                      <span className="text-xs text-gray-400 font-mono">
                        S{sceneNumber}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              </div>

              {/* Scene cut marker */}
              {hasSceneCutAfter && index < frames.length - 1 && (
                <div
                  className="flex-shrink-0 w-1 mx-0.5 bg-orange-500 rounded-full self-stretch opacity-80 hover:opacity-100 cursor-help"
                  title={`Scene cut${sceneCutsBetween.length > 1 ? 's' : ''} at ${sceneCutsBetween.map(t => formatTimestamp(t)).join(', ')}`}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Selected frame indicator with scene info */}
      {selectedIndex !== null && (
        <div className="mt-2 text-center text-sm text-gray-300">
          Frame {selectedIndex + 1} of {frames.length}
          {frames[selectedIndex]?.analysis && (
            <>
              <span className="text-gray-500 mx-1">•</span>
              <span className="text-white">
                {formatTimestamp(frames[selectedIndex].analysis?.timestamp || 0)}
              </span>
              {sceneDetection && sceneDetection.cuts.length > 0 && (
                <span className="text-gray-400 ml-1">
                  (Scene {getSceneForTimestamp(
                    frames[selectedIndex].analysis?.timestamp || selectedIndex * 30,
                    sceneDetection.cuts
                  )})
                </span>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default FilmstripViewer;
