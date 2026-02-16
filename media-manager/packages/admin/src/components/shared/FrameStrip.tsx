import { useState, useCallback } from 'react';
import { FRAME_THUMBNAIL_WIDTH, type FrameSlot } from '../../utils/frameStripCalculator';

export interface FrameStripProps {
  slots: FrameSlot[];
  containerHeight?: number;
  className?: string;
  onFrameError?: (slot: FrameSlot) => void;
  onFrameClick?: (slot: FrameSlot) => void;
  activeTimestamp?: number;
  showTimestampOnHover?: boolean;
}

/** Format seconds as M:SS or H:MM:SS */
function formatTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Renders a horizontal strip of fixed-size frame thumbnails.
 * Used by filmstrip components to show multiple frames across a proportional card width.
 *
 * Features:
 * - Shimmer loading state while frames load
 * - Error fallback with retry capability
 * - Optional timestamp tooltip on hover
 * - Optional click-to-seek callback
 * - Active frame highlighting
 */
export function FrameStrip({
  slots,
  containerHeight = 96,
  className = '',
  onFrameError,
  onFrameClick,
  activeTimestamp,
  showTimestampOnHover = false,
}: FrameStripProps) {
  // Track which frames have loaded
  const [loadedFrames, setLoadedFrames] = useState<Set<number>>(new Set());
  // Track failed frames with retry count
  const [failedFrames, setFailedFrames] = useState<Map<number, number>>(new Map());
  // Track hovered frame for timestamp display
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const handleLoad = useCallback((index: number) => {
    setLoadedFrames((prev) => new Set(prev).add(index));
    // Clear from failed if it was retrying
    setFailedFrames((prev) => {
      if (prev.has(index)) {
        const next = new Map(prev);
        next.delete(index);
        return next;
      }
      return prev;
    });
  }, []);

  const handleError = useCallback((slot: FrameSlot) => {
    setFailedFrames((prev) => {
      const next = new Map(prev);
      next.set(slot.index, (prev.get(slot.index) || 0) + 1);
      return next;
    });
    onFrameError?.(slot);
  }, [onFrameError]);

  const retryFrame = useCallback((index: number) => {
    // Remove from failed to trigger re-render with fresh img
    setFailedFrames((prev) => {
      const next = new Map(prev);
      next.delete(index);
      return next;
    });
    setLoadedFrames((prev) => {
      const next = new Set(prev);
      next.delete(index);
      return next;
    });
  }, []);

  // Find active frame index based on timestamp
  const activeSlotIndex = activeTimestamp != null
    ? slots.findIndex((s) => Math.abs(s.timestamp - activeTimestamp) < 1.5)
    : -1;

  // Empty state
  if (slots.length === 0) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gray-900 text-gray-500 ${className}`}
        style={{ height: containerHeight }}
      >
        <svg
          className="w-6 h-6 mb-1 opacity-50"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"
          />
        </svg>
        <span className="text-xs">No frames available</span>
        <span className="text-[10px] text-gray-600">Run digest to extract frames</span>
      </div>
    );
  }

  return (
    <div
      className={`relative flex overflow-hidden bg-gray-900 ${className}`}
      style={{ height: containerHeight }}
    >
      {slots.map((slot) => {
        const isLoaded = loadedFrames.has(slot.index);
        const isFailed = failedFrames.has(slot.index);
        const retryCount = failedFrames.get(slot.index) || 0;
        const isActive = activeSlotIndex === slot.index;
        const isHovered = hoveredIndex === slot.index;

        return (
          <div
            key={slot.index}
            className={`relative flex-shrink-0 ${isActive ? 'ring-2 ring-cyan-400 ring-inset z-10' : ''}`}
            style={{
              width: FRAME_THUMBNAIL_WIDTH,
              height: containerHeight,
            }}
            onMouseEnter={() => setHoveredIndex(slot.index)}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            {/* Shimmer loading placeholder */}
            {!isLoaded && !isFailed && (
              <div
                className="absolute inset-0 animate-pulse bg-gradient-to-r from-gray-800 via-gray-700 to-gray-800"
                style={{
                  backgroundSize: '200% 100%',
                  animation: 'shimmer 1.5s infinite',
                }}
              />
            )}

            {/* Error state with retry */}
            {isFailed ? (
              <div
                className="absolute inset-0 bg-gray-800 flex flex-col items-center justify-center cursor-pointer hover:bg-gray-700 transition-colors"
                onClick={() => retryFrame(slot.index)}
                title={`Failed to load. Click to retry (attempt ${retryCount})`}
              >
                <svg
                  className="w-5 h-5 text-gray-500 mb-1"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                <span className="text-[9px] text-gray-500">Retry</span>
              </div>
            ) : (
              <img
                key={`${slot.frameUrl}-${retryCount}`} // Force re-mount on retry
                src={slot.frameUrl}
                alt={`Frame at ${formatTimestamp(slot.timestamp)}`}
                className={`w-full h-full object-cover transition-opacity duration-200 ${
                  isLoaded ? 'opacity-100' : 'opacity-0'
                } ${onFrameClick ? 'cursor-pointer hover:brightness-110' : ''}`}
                loading="lazy"
                draggable={false}
                onLoad={() => handleLoad(slot.index)}
                onError={() => handleError(slot)}
                onClick={onFrameClick ? () => onFrameClick(slot) : undefined}
              />
            )}

            {/* Timestamp tooltip on hover */}
            {showTimestampOnHover && isHovered && isLoaded && !isFailed && (
              <div className="absolute bottom-0 left-0 right-0 bg-black/80 text-white text-[10px] px-1 py-0.5 text-center pointer-events-none">
                {formatTimestamp(slot.timestamp)}
              </div>
            )}
          </div>
        );
      })}

      {/* Subtle progression gradient overlay */}
      {slots.length > 1 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.02) 50%, transparent 100%)',
          }}
        />
      )}

      {/* Shimmer animation keyframes */}
      <style>{`
        @keyframes shimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>
    </div>
  );
}
