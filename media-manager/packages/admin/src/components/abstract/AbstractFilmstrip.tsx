import { useRef, useEffect, useCallback } from 'react';

export interface DigestFrame {
  filename: string;
  url: string;
  timestamp: number;
  analysis?: {
    position?: string;
    setting?: string;
    intensity?: string;
    visualInterestScore?: number;
  } | null;
}

export interface SelectedClip {
  id: number;
  clipType: 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  duration: number;
  isIncluded: number;
  reason?: string;
  interestScore?: number;
  position?: string;
}

interface AbstractFilmstripProps {
  frames: DigestFrame[];
  clips: SelectedClip[];
  selectedFrameIndex: number | null;
  onSelectFrame: (index: number) => void;
  onFrameClick?: (timestamp: number) => void;
}

// Clip type colors
const CLIP_TYPE_COLORS: Record<string, { ring: string; bg: string }> = {
  intro: { ring: 'ring-blue-500', bg: 'bg-blue-500' },
  action: { ring: 'ring-orange-500', bg: 'bg-orange-500' },
  climax: { ring: 'ring-red-500', bg: 'bg-red-500' },
  highlight: { ring: 'ring-purple-500', bg: 'bg-purple-500' },
};

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function AbstractFilmstrip({
  frames,
  clips,
  selectedFrameIndex,
  onSelectFrame,
  onFrameClick,
}: AbstractFilmstripProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);

  // Find which clip (if any) a frame belongs to
  const getFrameClip = useCallback((timestamp: number): SelectedClip | null => {
    return clips.find(
      (clip) => clip.isIncluded === 1 && timestamp >= clip.startTime && timestamp < clip.endTime
    ) || null;
  }, [clips]);

  // Scroll selected frame into view
  useEffect(() => {
    if (selectedRef.current && containerRef.current) {
      selectedRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [selectedFrameIndex]);

  // Handle keyboard navigation
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (selectedFrameIndex === null) return;

    if (e.key === 'ArrowLeft' && selectedFrameIndex > 0) {
      e.preventDefault();
      onSelectFrame(selectedFrameIndex - 1);
    } else if (e.key === 'ArrowRight' && selectedFrameIndex < frames.length - 1) {
      e.preventDefault();
      onSelectFrame(selectedFrameIndex + 1);
    }
  }, [selectedFrameIndex, frames.length, onSelectFrame]);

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

  const handleFrameClick = (index: number, timestamp: number) => {
    onSelectFrame(index);
    onFrameClick?.(timestamp);
  };

  if (frames.length === 0) {
    return (
      <div className="bg-gray-800 rounded-lg p-4 text-center text-gray-400">
        No frames available for this digest
      </div>
    );
  }

  const includedClipsCount = clips.filter((c) => c.isIncluded === 1).length;

  return (
    <div className="bg-gray-800 rounded-lg p-2">
      {/* Navigation hint */}
      <div className="flex justify-between items-center mb-2 px-2 text-xs text-gray-400">
        <span>{frames.length} frames | {includedClipsCount} clips selected</span>
        <span>Arrow keys or scroll to navigate | Click to jump</span>
      </div>

      {/* Filmstrip container */}
      <div
        ref={containerRef}
        className="flex gap-1 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-gray-800"
        style={{ scrollBehavior: 'smooth' }}
      >
        {frames.map((frame, index) => {
          const isSelected = selectedFrameIndex === index;
          const frameClip = getFrameClip(frame.timestamp);
          const clipColors = frameClip ? CLIP_TYPE_COLORS[frameClip.clipType] : null;

          return (
            <div
              key={frame.filename}
              ref={isSelected ? selectedRef : null}
              onClick={() => handleFrameClick(index, frame.timestamp)}
              className={`
                relative flex-shrink-0 cursor-pointer transition-all duration-200
                ${isSelected ? 'ring-2 ring-white scale-105 z-10' : ''}
                ${frameClip && !isSelected ? `ring-2 ${clipColors?.ring}` : ''}
                ${!frameClip && !isSelected ? 'hover:ring-1 hover:ring-gray-500' : ''}
              `}
              style={{ width: '100px' }}
            >
              {/* Frame image */}
              <div className="relative aspect-video bg-gray-900 rounded overflow-hidden">
                <img
                  src={frame.url}
                  alt={`Frame at ${formatTimestamp(frame.timestamp)}`}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />

                {/* Checkmark for frames in clips */}
                {frameClip && (
                  <div className={`absolute top-0.5 right-0.5 w-4 h-4 ${clipColors?.bg} rounded-full flex items-center justify-center`}>
                    <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                )}

                {/* Clip type indicator */}
                {frameClip && (
                  <div className={`absolute top-0.5 left-0.5 text-[9px] px-1 rounded font-medium text-white ${clipColors?.bg}`}>
                    {frameClip.clipType}
                  </div>
                )}

                {/* Interest score */}
                {frame.analysis?.visualInterestScore && (
                  <div className="absolute bottom-4 right-0.5 bg-black/70 text-white text-[9px] px-1 rounded">
                    {frame.analysis.visualInterestScore}/10
                  </div>
                )}

                {/* Timestamp at bottom */}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-1 py-0.5">
                  <span className="text-[10px] text-white font-mono">
                    {formatTimestamp(frame.timestamp)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected frame indicator */}
      {selectedFrameIndex !== null && frames[selectedFrameIndex] && (
        <div className="mt-2 text-center text-sm text-gray-300">
          Frame {selectedFrameIndex + 1} of {frames.length}
          <span className="text-gray-500 ml-2">
            ({formatTimestamp(frames[selectedFrameIndex].timestamp)})
          </span>
          {getFrameClip(frames[selectedFrameIndex].timestamp) && (
            <span className="ml-2 text-purple-400">
              In {getFrameClip(frames[selectedFrameIndex].timestamp)?.clipType} clip
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default AbstractFilmstrip;
