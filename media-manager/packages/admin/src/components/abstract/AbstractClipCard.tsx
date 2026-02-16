import { useState } from 'react';

export interface SelectedClip {
  id: number;
  clipType: 'hook' | 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  duration: number;
  isIncluded: number;
  isHook: number; // 1 = this clip is the cinematic hook (teaser at start)
  sequenceOrder: number;
  reason?: string | null;
  interestScore?: number | null;
  position?: string | null;
  transcriptHint?: string | null;
  tags?: string[] | null;
  source: 'machine' | 'manual';
}

interface AbstractClipCardProps {
  clip: SelectedClip;
  thumbnailUrl?: string;
  sequenceNumber: number; // 1-based display number
  isFirst: boolean;
  isLast: boolean;
  onToggleIncluded: (clipId: number, included: boolean) => void;
  onUpdateClipType: (clipId: number, clipType: SelectedClip['clipType']) => void;
  onSetAsHook?: (clipId: number, isHook: boolean) => void;
  onDelete?: (clipId: number) => void;
  onJumpToTime?: (timestamp: number) => void;
  onMoveUp?: (clipId: number) => void;
  onMoveDown?: (clipId: number) => void;
}

const CLIP_TYPE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  hook: { bg: 'bg-yellow-500/20', text: 'text-yellow-400', border: 'border-yellow-500' },
  intro: { bg: 'bg-blue-500/20', text: 'text-blue-400', border: 'border-blue-500' },
  action: { bg: 'bg-orange-500/20', text: 'text-orange-400', border: 'border-orange-500' },
  climax: { bg: 'bg-red-500/20', text: 'text-red-400', border: 'border-red-500' },
  highlight: { bg: 'bg-purple-500/20', text: 'text-purple-400', border: 'border-purple-500' },
};

const CLIP_TYPE_ICONS: Record<string, string> = {
  hook: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9', // Bell/notification icon for hook
  intro: 'M5 3l14 9-14 9V3z', // Play
  action: 'M13 10V3L4 14h7v7l9-11h-7z', // Lightning
  climax: 'M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c-1.5 2-3 10-3 10l2.5-5S11 8 13 8c0 2-3 6-3 6l4.5-2S18 8 17.657 18.657z', // Fire
  highlight: 'M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z', // Star
};

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

export function AbstractClipCard({
  clip,
  thumbnailUrl,
  sequenceNumber,
  isFirst,
  isLast,
  onToggleIncluded,
  onUpdateClipType,
  onSetAsHook,
  onDelete,
  onJumpToTime,
  onMoveUp,
  onMoveDown,
}: AbstractClipCardProps) {
  const [showTypeDropdown, setShowTypeDropdown] = useState(false);
  const isHook = clip.isHook === 1;
  // Use hook colors if this is the hook, otherwise use clip type colors
  const colors = isHook ? CLIP_TYPE_COLORS.hook : CLIP_TYPE_COLORS[clip.clipType];
  const isIncluded = clip.isIncluded === 1;

  return (
    <div
      className={`
        relative p-3 rounded-lg border transition-all
        ${isIncluded ? colors.bg : 'bg-gray-800/50'}
        ${isIncluded ? colors.border : 'border-gray-700'}
        ${!isIncluded ? 'opacity-60' : ''}
      `}
    >
      <div className="flex gap-3">
        {/* Sequence order controls */}
        <div className="flex flex-col items-center justify-center gap-1 flex-shrink-0">
          {/* Up arrow */}
          <button
            onClick={() => onMoveUp?.(clip.id)}
            disabled={isFirst}
            className={`p-0.5 rounded transition-colors ${
              isFirst
                ? 'text-gray-600 cursor-not-allowed'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
            title="Move up"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
            </svg>
          </button>
          {/* Sequence number badge */}
          <span className="text-xs font-bold text-gray-300 bg-gray-700 w-6 h-6 flex items-center justify-center rounded">
            {sequenceNumber}
          </span>
          {/* Down arrow */}
          <button
            onClick={() => onMoveDown?.(clip.id)}
            disabled={isLast}
            className={`p-0.5 rounded transition-colors ${
              isLast
                ? 'text-gray-600 cursor-not-allowed'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
            title="Move down"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>

        {/* Thumbnail */}
        {thumbnailUrl && (
          <div
            className="w-20 h-14 bg-gray-900 rounded overflow-hidden cursor-pointer flex-shrink-0"
            onClick={() => onJumpToTime?.(clip.startTime)}
          >
            <img
              src={thumbnailUrl}
              alt={`${clip.clipType} clip thumbnail`}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Header with checkbox and type */}
          <div className="flex items-center gap-2 mb-1">
            {/* Include checkbox */}
            <label className="flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isIncluded}
                onChange={(e) => onToggleIncluded(clip.id, e.target.checked)}
                className="w-4 h-4 rounded border-gray-600 bg-gray-700 text-purple-500 focus:ring-purple-500"
              />
            </label>

            {/* Clip type badge with dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowTypeDropdown(!showTypeDropdown)}
                className={`
                  flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium
                  ${colors.bg} ${colors.text} hover:opacity-80
                `}
              >
                <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                  <path d={CLIP_TYPE_ICONS[clip.clipType]} />
                </svg>
                {clip.clipType}
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* Type dropdown */}
              {showTypeDropdown && (
                <div className="absolute top-full left-0 mt-1 bg-gray-800 border border-gray-600 rounded-lg shadow-lg z-20 min-w-[120px]">
                  {(['hook', 'intro', 'action', 'climax', 'highlight'] as const).map((type) => (
                    <button
                      key={type}
                      onClick={() => {
                        onUpdateClipType(clip.id, type);
                        setShowTypeDropdown(false);
                      }}
                      className={`
                        w-full px-3 py-1.5 text-left text-sm flex items-center gap-2 hover:bg-gray-700
                        ${clip.clipType === type ? CLIP_TYPE_COLORS[type].text : 'text-gray-300'}
                      `}
                    >
                      <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                        <path d={CLIP_TYPE_ICONS[type]} />
                      </svg>
                      {type}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Hook indicator/button */}
            {isHook ? (
              <button
                onClick={() => onSetAsHook?.(clip.id, false)}
                className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/30 text-yellow-300 hover:bg-yellow-500/40 transition-colors"
                title="Remove as hook"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={CLIP_TYPE_ICONS.hook} />
                </svg>
                HOOK
              </button>
            ) : onSetAsHook && (
              <button
                onClick={() => onSetAsHook(clip.id, true)}
                className="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 text-gray-400 hover:bg-yellow-500/20 hover:text-yellow-400 transition-colors"
                title="Set as hook (teaser at start)"
              >
                Set Hook
              </button>
            )}

            {/* Source badge */}
            <span className={`text-[10px] px-1.5 py-0.5 rounded ${clip.source === 'manual' ? 'bg-green-500/20 text-green-400' : 'bg-gray-600/50 text-gray-400'}`}>
              {clip.source === 'manual' ? 'Manual' : 'AI'}
            </span>

            {/* Interest score */}
            {clip.interestScore && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-600/50 text-gray-300">
                Score: {clip.interestScore}/10
              </span>
            )}
          </div>

          {/* Time range */}
          <div
            className="text-sm text-gray-300 cursor-pointer hover:text-white"
            onClick={() => onJumpToTime?.(clip.startTime)}
          >
            {formatTime(clip.startTime)} - {formatTime(clip.endTime)}
            <span className="text-gray-500 ml-2">({formatDuration(clip.duration)})</span>
          </div>

          {/* Position for action clips */}
          {clip.position && (
            <div className="text-xs text-gray-400 mt-0.5">
              Position: {clip.position}
            </div>
          )}

          {/* Transcript hint for climax */}
          {clip.transcriptHint && (
            <div className="text-xs text-gray-400 mt-0.5 italic">
              "{clip.transcriptHint}"
            </div>
          )}

          {/* Reason */}
          {clip.reason && (
            <div className="text-xs text-gray-500 mt-1 line-clamp-1">
              {clip.reason}
            </div>
          )}

          {/* Tags */}
          {clip.tags && clip.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {clip.tags.slice(0, 5).map((tag, i) => (
                <span key={i} className="text-[10px] px-1 py-0.5 bg-gray-700 text-gray-300 rounded">
                  {tag}
                </span>
              ))}
              {clip.tags.length > 5 && (
                <span className="text-[10px] px-1 py-0.5 text-gray-500">
                  +{clip.tags.length - 5}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Delete button for manual clips */}
        {clip.source === 'manual' && onDelete && (
          <button
            onClick={() => onDelete(clip.id)}
            className="self-start p-1 text-gray-500 hover:text-red-400 transition-colors"
            title="Delete clip"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        )}
      </div>

      {/* Click outside to close dropdown */}
      {showTypeDropdown && (
        <div
          className="fixed inset-0 z-10"
          onClick={() => setShowTypeDropdown(false)}
        />
      )}
    </div>
  );
}

export default AbstractClipCard;
