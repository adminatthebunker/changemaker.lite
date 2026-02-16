import { useState } from 'react';

export interface SelectedClip {
  id: number;
  clipType: 'hook' | 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  duration: number;
  isIncluded: number;
  isHook?: number;
  frameUrl?: string;
}

function formatTimeShort(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface MergedStats {
  mergedCount: number;
  mergedDuration: number;
  originalCount: number;
  originalDuration: number;
}

interface AbstractTimelineProps {
  clips: SelectedClip[];
  videoDuration: number;
  currentTime?: number;
  onClipClick?: (clip: SelectedClip) => void;
  // Master/slave sync props
  isMaster?: boolean;
  onPointerDown?: () => void;
  // Insertion point indicator
  insertionPoint?: { timestamp: number; percentage: number } | null;
  // Merged stats for display (preview of actual output after merging)
  mergedStats?: MergedStats;
}

// Lightweight tooltip for timeline clips
interface TooltipState {
  clip: SelectedClip;
  x: number;
  y: number;
}

const CLIP_TYPE_COLORS: Record<string, string> = {
  hook: 'bg-yellow-500',
  intro: 'bg-blue-500',
  action: 'bg-orange-500',
  climax: 'bg-red-500',
  highlight: 'bg-purple-500',
};

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function AbstractTimeline({
  clips,
  videoDuration,
  currentTime,
  onClipClick,
  isMaster = false,
  onPointerDown,
  insertionPoint,
  mergedStats,
}: AbstractTimelineProps) {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const includedClips = clips.filter((c) => c.isIncluded === 1);
  const excludedClips = clips.filter((c) => c.isIncluded === 0);

  // Handle mouse enter on clip
  const handleClipMouseEnter = (clip: SelectedClip, e: React.MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setTooltip({
      clip,
      x: rect.left + rect.width / 2,
      y: rect.top,
    });
  };

  // Handle mouse leave
  const handleClipMouseLeave = () => {
    setTooltip(null);
  };

  // Calculate position and width percentages for clips
  const getClipStyle = (clip: SelectedClip) => {
    const left = (clip.startTime / videoDuration) * 100;
    const width = ((clip.endTime - clip.startTime) / videoDuration) * 100;
    return { left: `${left}%`, width: `${width}%` };
  };

  // Time markers
  const timeMarkers = [0, 0.25, 0.5, 0.75, 1].map((pct) => ({
    position: pct * 100,
    time: formatTime(pct * videoDuration),
  }));

  // Get unique clip types for legend
  const clipTypes = [...new Set(includedClips.map((c) => c.clipType))];

  return (
    <div
      className={`bg-gray-800 rounded-lg p-3 transition-all duration-300 ${
        isMaster ? 'ring-2 ring-cyan-500/60 shadow-[0_0_15px_rgba(6,182,212,0.3)]' : ''
      }`}
      onPointerDown={onPointerDown}
    >
      {/* Legend */}
      <div className="flex items-center gap-4 mb-2 text-xs">
        <span className="text-gray-400">Clips:</span>
        {clipTypes.map((type) => (
          <div key={type} className="flex items-center gap-1">
            <div className={`w-3 h-3 rounded ${CLIP_TYPE_COLORS[type]}`} />
            <span className="text-gray-300 capitalize">{type}</span>
          </div>
        ))}
        {excludedClips.length > 0 && (
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 rounded bg-gray-600 opacity-50" />
            <span className="text-gray-500">Excluded ({excludedClips.length})</span>
          </div>
        )}
      </div>

      {/* Timeline bar - clips only are clickable */}
      <div
        className="relative h-10 bg-gray-900 rounded"
      >
        {/* Time markers */}
        {timeMarkers.map(({ position, time }) => (
          <div
            key={position}
            className="absolute top-0 bottom-0 border-l border-gray-700"
            style={{ left: `${position}%` }}
          >
            <span className="absolute -bottom-5 -translate-x-1/2 text-[10px] text-gray-500">
              {time}
            </span>
          </div>
        ))}

        {/* Excluded clips (show as faded) */}
        {excludedClips.map((clip) => {
          const style = getClipStyle(clip);
          return (
            <div
              key={`excluded-${clip.id}`}
              className={`absolute top-1 bottom-1 rounded opacity-30 cursor-pointer ${CLIP_TYPE_COLORS[clip.clipType]}`}
              style={style}
              onMouseEnter={(e) => handleClipMouseEnter(clip, e)}
              onMouseLeave={handleClipMouseLeave}
              onClick={(e) => {
                e.stopPropagation();
                onClipClick?.(clip);
              }}
            />
          );
        })}

        {/* Included clips */}
        {includedClips.map((clip) => {
          const style = getClipStyle(clip);
          return (
            <div
              key={clip.id}
              className={`absolute top-1 bottom-1 rounded cursor-pointer hover:brightness-110 transition-all flex items-center justify-center ${CLIP_TYPE_COLORS[clip.clipType]}`}
              style={style}
              onMouseEnter={(e) => handleClipMouseEnter(clip, e)}
              onMouseLeave={handleClipMouseLeave}
              onClick={(e) => {
                e.stopPropagation();
                onClipClick?.(clip);
              }}
            >
              {/* Clip label if wide enough */}
              {parseFloat(style.width) > 8 && (
                <span className="text-[9px] font-medium text-white truncate px-1">
                  {clip.clipType}
                </span>
              )}
            </div>
          );
        })}

        {/* Current time indicator */}
        {currentTime !== undefined && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white z-10"
            style={{ left: `${(currentTime / videoDuration) * 100}%` }}
          >
            <div className="absolute -top-1 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-white" />
          </div>
        )}

        {/* Insertion point indicator */}
        {insertionPoint && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-green-400 z-20 animate-pulse"
            style={{ left: `${insertionPoint.percentage}%` }}
          >
            {/* Arrow pointing down */}
            <div
              className="absolute -top-2 left-1/2 -translate-x-1/2"
              style={{
                width: 0,
                height: 0,
                borderLeft: '6px solid transparent',
                borderRight: '6px solid transparent',
                borderTop: '8px solid rgb(74, 222, 128)',
              }}
            />
            <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-[9px] text-green-400 whitespace-nowrap font-medium bg-gray-900/80 px-1 rounded">
              Insert
            </span>
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="flex justify-between items-center mt-4 text-xs text-gray-400">
        <span>
          Total: {formatTime(videoDuration)}
        </span>
        <span>
          Selected: {mergedStats ? mergedStats.mergedCount : includedClips.length} clips
          {mergedStats && mergedStats.originalCount > mergedStats.mergedCount && (
            <span className="text-purple-400"> ({mergedStats.originalCount} merged)</span>
          )}
          {' '}({formatTime(mergedStats ? mergedStats.mergedDuration : includedClips.reduce((sum, c) => sum + c.duration, 0))})
        </span>
      </div>

      {/* Hover tooltip with thumbnail */}
      {tooltip && (
        <div
          className="fixed z-50 pointer-events-none"
          style={{
            left: tooltip.x,
            top: tooltip.y - 8,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <div className="bg-gray-900 rounded-lg shadow-xl border border-gray-700 overflow-hidden">
            {/* Thumbnail */}
            {tooltip.clip.frameUrl && (
              <div className="w-40 aspect-video bg-gray-800">
                <img
                  src={tooltip.clip.frameUrl}
                  alt="Frame preview"
                  className={`w-full h-full object-cover ${tooltip.clip.isIncluded === 0 ? 'opacity-50 grayscale' : ''}`}
                />
              </div>
            )}
            {/* Info */}
            <div className="p-2 text-xs">
              <div className="flex items-center gap-2 mb-1">
                <span className={`px-1.5 py-0.5 rounded text-white text-[10px] font-medium ${CLIP_TYPE_COLORS[tooltip.clip.clipType]}`}>
                  {tooltip.clip.clipType}
                </span>
                {tooltip.clip.isHook === 1 && (
                  <span className="px-1.5 py-0.5 rounded bg-yellow-500 text-white text-[10px] font-medium">
                    HOOK
                  </span>
                )}
                {tooltip.clip.isIncluded === 0 && (
                  <span className="text-gray-500 text-[10px]">(excluded)</span>
                )}
              </div>
              <div className="text-gray-400 font-mono text-[10px]">
                {formatTimeShort(tooltip.clip.startTime)} - {formatTimeShort(tooltip.clip.endTime)}
              </div>
              <div className="text-gray-500 text-[10px]">
                {tooltip.clip.duration}s · Click to sync
              </div>
            </div>
          </div>
          {/* Arrow pointing down */}
          <div
            className="absolute left-1/2 -translate-x-1/2 -bottom-1"
            style={{
              width: 0,
              height: 0,
              borderLeft: '6px solid transparent',
              borderRight: '6px solid transparent',
              borderTop: '6px solid rgb(55, 65, 81)',
            }}
          />
        </div>
      )}
    </div>
  );
}

export default AbstractTimeline;
