import React, { useRef, useEffect, useCallback } from 'react';
import { useCenterIndicator } from './hooks/useCenterIndicator';
import { FrameStrip } from '../shared/FrameStrip';
import { generateFrameSlots } from '../../utils/frameStripCalculator';
import type { Segment, SegmentType } from './AbstractView';

interface AbstractSegmentFilmstripProps {
  segments: Segment[];
  digestId: number;
  authToken?: string;
  onAddToSequence: (segmentId: number) => void;
  onSetAsHook?: (segmentId: number) => void;
  activeTab: 'scenes' | 'transitions' | 'vocals' | 'all';
  // Master/slave sync props
  onPointerDown?: () => void;
  onActiveSegmentChange?: (frameUrl: string, timestamp: number, isInSequence: boolean) => void;
  syncToFrameUrl?: string | null;
  syncToTimestamp?: number | null;
  isMaster?: boolean;
}

// Constants for scroll calculations
const CARD_GAP = 8; // gap-2 = 0.5rem = 8px

// Proportional width calculation (smaller scale for segment cards)
const PIXELS_PER_SECOND = 12;
const MIN_WIDTH = 100;
const MAX_WIDTH = 300;

function getCardWidth(duration: number): number {
  const raw = duration * PIXELS_PER_SECOND;
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, raw));
}

// Type colors
const TYPE_COLORS: Record<SegmentType, { ring: string; bg: string; label: string }> = {
  scene: { ring: 'ring-blue-500', bg: 'bg-blue-600', label: 'scene' },
  tag_change: { ring: 'ring-orange-500', bg: 'bg-orange-600', label: 'transition' },
  vocal: { ring: 'ring-purple-500', bg: 'bg-purple-600', label: 'vocal' },
  fixed_interval: { ring: 'ring-gray-500', bg: 'bg-gray-600', label: 'interval' },
};

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Segment card component
function SegmentCard({
  segment,
  isActive,
  onAddToSequence,
  onSetAsHook,
  cardWidth,
  digestId,
  authToken,
}: {
  segment: Segment;
  isActive: boolean;
  onAddToSequence: () => void;
  onSetAsHook?: () => void;
  cardWidth: number;
  digestId: number;
  authToken?: string;
}) {
  const typeStyle = TYPE_COLORS[segment.segmentType] || TYPE_COLORS.fixed_interval;

  // Calculate frame slots based on card width and segment duration
  const frameSlots = React.useMemo(() => {
    return generateFrameSlots({
      digestId,
      startTime: segment.startTime,
      endTime: segment.endTime,
      cardWidth,
      authToken,
    });
  }, [digestId, segment.startTime, segment.endTime, cardWidth, authToken]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onAddToSequence();
    }
  };

  return (
    <div
      tabIndex={0}
      role="button"
      aria-label={`${typeStyle.label} segment from ${formatTimestamp(segment.startTime)} to ${formatTimestamp(segment.endTime)}, ${Math.floor(segment.duration)} seconds${segment.isIncluded ? ', in sequence' : ''}`}
      aria-pressed={segment.isIncluded}
      className={`
        relative flex-shrink-0 transition-all duration-200 cursor-pointer group
        ${isActive ? 'ring-2 ring-cyan-400 scale-105 z-10' : ''}
        ${segment.isIncluded && !isActive ? 'ring-2 ring-green-500' : ''}
        ${!segment.isIncluded && !isActive ? `hover:ring-2 hover:ring-purple-500` : ''}
        focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800
      `}
      style={{ width: `${cardWidth}px` }}
      onClick={onAddToSequence}
      onKeyDown={handleKeyDown}
    >
      {/* Frame strip thumbnail */}
      <div className="relative h-24 bg-gray-900 rounded-t overflow-hidden">
        <FrameStrip
          slots={frameSlots}
          containerHeight={96}
        />

        {/* Segment type badge */}
        <div className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-medium text-white ${typeStyle.bg}`}>
          {typeStyle.label}
        </div>

        {/* Duration badge */}
        <div className="absolute bottom-1 right-1 px-1.5 py-0.5 bg-black/70 rounded text-[10px] text-white">
          {Math.floor(segment.duration)}s
        </div>

        {/* Included indicator */}
        {segment.isIncluded && (
          <div className="absolute top-1 right-1 w-5 h-5 bg-green-500 rounded-full flex items-center justify-center">
            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          </div>
        )}

        {/* Hook indicator */}
        {segment.isHook && (
          <div className="absolute top-1 right-7 w-5 h-5 bg-yellow-500 rounded-full flex items-center justify-center text-[10px]">
            ★
          </div>
        )}

        {/* Hover actions */}
        {!segment.isIncluded && (
          <div className="absolute inset-0 bg-purple-500/0 hover:bg-purple-500/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all">
            <div className="flex gap-2">
              <div className="bg-green-500 rounded-full p-1.5 shadow-lg transform scale-0 group-hover:scale-100 transition-transform">
                <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" />
                </svg>
              </div>
              {onSetAsHook && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetAsHook();
                  }}
                  className="bg-yellow-500 rounded-full p-1.5 shadow-lg transform scale-0 group-hover:scale-100 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  title="Set as hook (teaser)"
                  aria-label="Set as hook clip for teaser"
                >
                  <span className="text-white text-xs" aria-hidden="true">★</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active frame glow */}
        {isActive && (
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute inset-0 border-2 border-cyan-400 rounded-t animate-pulse" />
          </div>
        )}
      </div>

      {/* Segment info */}
      <div className="p-1.5 bg-gray-700 rounded-b space-y-0.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-400 font-mono">
            {formatTimestamp(segment.startTime)} → {formatTimestamp(segment.endTime)}
          </span>
          <span className={`px-1 rounded ${
            segment.interestScore >= 100 ? 'bg-green-600' :
            segment.interestScore >= 50 ? 'bg-yellow-600' : 'bg-gray-600'
          } text-white text-[10px]`}>
            {segment.interestScore}
          </span>
        </div>

        {/* Position/change info */}
        {segment.positionChange && (
          <div className="text-[10px] text-orange-400 truncate">
            {segment.positionChange}
          </div>
        )}
        {segment.dominantPosition && !segment.positionChange && (
          <div className="text-[10px] text-gray-400 truncate">
            {segment.dominantPosition}
          </div>
        )}
        {segment.vocalCategory && (
          <div className="text-[10px] text-purple-400 truncate">
            {segment.vocalCategory.replace('_', ' ')}
          </div>
        )}

        {/* Indicators */}
        <div className="flex gap-1">
          {segment.hasEyeContact && (
            <span className="text-[10px] px-1 bg-blue-900 text-blue-300 rounded">👁</span>
          )}
          {segment.isClimaxMoment && (
            <span className="text-[10px] px-1 bg-red-900 text-red-300 rounded">🔥</span>
          )}
          {segment.hasFullSentence && (
            <span className="text-[10px] px-1 bg-gray-900 text-gray-300 rounded">💬</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function AbstractSegmentFilmstrip({
  segments,
  digestId,
  authToken,
  onAddToSequence,
  onSetAsHook,
  activeTab,
  onPointerDown,
  onActiveSegmentChange,
  syncToFrameUrl,
  syncToTimestamp,
  isMaster = false,
}: AbstractSegmentFilmstripProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const prevActiveIndexRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);

  // Drag scroll state
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragScrollLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);

  // Sort segments by startTime
  const sortedSegments = React.useMemo(
    () => [...segments].sort((a, b) => a.startTime - b.startTime),
    [segments]
  );

  // Compute proportional card widths based on duration
  const cardWidths = React.useMemo(
    () => sortedSegments.map((segment) => getCardWidth(segment.duration)),
    [sortedSegments]
  );

  // Compute cumulative positions for scroll calculations
  const cumulativePositions = React.useMemo(() => {
    const positions: number[] = [];
    let cumulative = 0;
    for (let i = 0; i < cardWidths.length; i++) {
      positions.push(cumulative);
      cumulative += cardWidths[i] + CARD_GAP;
    }
    return positions;
  }, [cardWidths]);

  // Use center indicator hook to detect which segment is at center
  const { activeIndex } = useCenterIndicator({
    containerRef,
    cardWidth: cardWidths[0] || 150, // Fallback for empty
    cardGap: CARD_GAP,
    itemCount: sortedSegments.length,
    cardWidths: cardWidths.length > 0 ? cardWidths : undefined,
  });

  // Emit active segment change when center segment changes (only if we are master)
  useEffect(() => {
    if (
      activeIndex === null ||
      activeIndex === prevActiveIndexRef.current ||
      isSyncingRef.current ||
      !onActiveSegmentChange ||
      sortedSegments.length === 0
    ) {
      return;
    }

    prevActiveIndexRef.current = activeIndex;
    const segment = sortedSegments[activeIndex];
    if (segment) {
      onActiveSegmentChange(
        segment.keyframeUrl || `segment-${segment.id}`,
        segment.startTime,
        segment.isIncluded
      );
    }
  }, [activeIndex, sortedSegments, onActiveSegmentChange]);

  // Handle incoming sync request - scroll to segment with matching frameUrl or timestamp
  useEffect(() => {
    if (!containerRef.current || sortedSegments.length === 0) {
      return;
    }

    // Try to find by frameUrl first, then by closest timestamp
    let targetIndex = -1;

    if (syncToFrameUrl) {
      targetIndex = sortedSegments.findIndex(
        (seg) => seg.keyframeUrl === syncToFrameUrl || `segment-${seg.id}` === syncToFrameUrl
      );
    }

    if (targetIndex === -1 && syncToTimestamp != null) {
      // Find closest segment by timestamp
      let minDiff = Infinity;
      sortedSegments.forEach((seg, idx) => {
        const diff = Math.abs(seg.startTime - syncToTimestamp);
        if (diff < minDiff) {
          minDiff = diff;
          targetIndex = idx;
        }
      });
    }

    if (targetIndex === -1) {
      return;
    }

    // Mark that we're syncing to prevent emitting during programmatic scroll
    isSyncingRef.current = true;

    // Calculate scroll position to center that segment using cumulative positions
    const scrollLeft = cumulativePositions[targetIndex] || 0;

    containerRef.current.scrollTo({
      left: Math.max(0, scrollLeft),
      behavior: 'smooth',
    });

    prevActiveIndexRef.current = targetIndex;

    // Release sync flag after animation
    setTimeout(() => {
      isSyncingRef.current = false;
    }, 600);
  }, [syncToFrameUrl, syncToTimestamp, sortedSegments, cumulativePositions]);

  // Handle horizontal scroll with mouse wheel
  const handleWheel = useCallback((e: WheelEvent) => {
    if (containerRef.current && e.deltaY !== 0) {
      e.preventDefault();
      containerRef.current.scrollLeft += e.deltaY;
    }
  }, []);

  // Keyboard navigation handler
  const handleContainerKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (!containerRef.current || sortedSegments.length === 0) return;

    let newIndex = activeIndex ?? 0;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      newIndex = Math.max(0, newIndex - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      newIndex = Math.min(sortedSegments.length - 1, newIndex + 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (activeIndex !== null && sortedSegments[activeIndex]) {
        onAddToSequence(sortedSegments[activeIndex].id);
      }
      return;
    } else if (e.key === 'Home') {
      e.preventDefault();
      newIndex = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      newIndex = sortedSegments.length - 1;
    } else {
      return;
    }

    // Scroll to the new index
    const scrollLeft = cumulativePositions[newIndex] || 0;
    containerRef.current.scrollTo({
      left: Math.max(0, scrollLeft),
      behavior: 'smooth',
    });
  }, [activeIndex, sortedSegments, onAddToSequence, cumulativePositions]);

  // Drag scroll handlers
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current || e.button !== 0) return;
    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    dragStartXRef.current = e.pageX - containerRef.current.offsetLeft;
    dragScrollLeftRef.current = containerRef.current.scrollLeft;
    containerRef.current.style.cursor = 'grabbing';
    containerRef.current.style.scrollBehavior = 'auto';
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    e.preventDefault();
    const x = e.pageX - containerRef.current.offsetLeft;
    const walk = (x - dragStartXRef.current) * 1.5;

    if (!hasDraggedRef.current && Math.abs(walk) > 5) {
      hasDraggedRef.current = true;
      onPointerDown?.();
    }

    containerRef.current.scrollLeft = dragScrollLeftRef.current - walk;
  }, [onPointerDown]);

  const handleMouseUp = useCallback(() => {
    if (!containerRef.current) return;
    isDraggingRef.current = false;
    containerRef.current.style.cursor = 'grab';
    containerRef.current.style.scrollBehavior = 'smooth';
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (!containerRef.current) return;
    isDraggingRef.current = false;
    containerRef.current.style.cursor = 'grab';
    containerRef.current.style.scrollBehavior = 'smooth';
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (container) {
      container.addEventListener('wheel', handleWheel, { passive: false });
      return () => container.removeEventListener('wheel', handleWheel);
    }
  }, [handleWheel]);

  if (sortedSegments.length === 0) {
    return (
      <div className="bg-gray-800 rounded-lg p-4 text-center text-gray-400 text-sm">
        No {activeTab === 'all' ? 'segments' : activeTab} found. Run digest analysis to generate segments.
      </div>
    );
  }

  const tabDescriptions: Record<string, string> = {
    scenes: 'Scene boundaries detected by AI',
    transitions: 'Position/activity changes',
    vocals: 'Dialogue, climax, and vocal moments',
    all: 'All detected segments',
  };

  const includedCount = sortedSegments.filter((s) => s.isIncluded).length;

  return (
    <div className={`bg-gray-800 rounded-lg p-1.5 transition-all duration-300 ${
      isMaster ? 'ring-2 ring-cyan-500/60 shadow-[0_0_15px_rgba(6,182,212,0.3)]' : ''
    }`}>
      {/* Navigation hint */}
      <div className="flex justify-between items-center mb-1 px-1 text-[10px] text-gray-500">
        <span>
          {sortedSegments.length} {activeTab === 'all' ? 'segments' : activeTab} | {includedCount} in sequence
        </span>
        <span>
          {tabDescriptions[activeTab]} · Click to add
        </span>
      </div>

      {/* Filmstrip container with center indicator */}
      <div className="relative">
        {/* Center arrow indicator */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center">
          <div
            className="w-0 h-0"
            style={{
              borderLeft: '8px solid transparent',
              borderRight: '8px solid transparent',
              borderTop: '10px solid rgba(255, 255, 255, 0.8)',
            }}
          />
          {/* Centered segment info label */}
          {activeIndex !== null && sortedSegments[activeIndex] && (
            <div className="mt-1 px-2 py-0.5 bg-gray-900/90 rounded text-[10px] text-cyan-400 font-mono whitespace-nowrap border border-cyan-500/30">
              {TYPE_COLORS[sortedSegments[activeIndex].segmentType]?.label || 'segment'}
              <span className="text-gray-400 ml-1">
                {formatTimestamp(sortedSegments[activeIndex].startTime)}
              </span>
              {sortedSegments[activeIndex].isIncluded && (
                <span className="text-green-400 ml-1">✓</span>
              )}
            </div>
          )}
        </div>

        {/* Center vertical line */}
        <div
          className="absolute top-3 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-white/20 z-20 pointer-events-none"
        />

        <div
          ref={containerRef}
          tabIndex={0}
          role="listbox"
          aria-label={`${activeTab} segments filmstrip, ${sortedSegments.length} items`}
          aria-activedescendant={activeIndex !== null ? `segment-${sortedSegments[activeIndex]?.id}` : undefined}
          onPointerDown={onPointerDown}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          onKeyDown={handleContainerKeyDown}
          className="flex gap-2 overflow-x-auto pb-2 cursor-grab select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-inset"
          style={{
            scrollBehavior: 'smooth',
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
          }}
        >
          {/* Leading spacer for centering first segment */}
          <div className="flex-shrink-0" style={{ width: `calc(50% - ${(cardWidths[0] || 150) / 2}px)` }} />

          {sortedSegments.map((segment, index) => {
            const isActive = activeIndex === index;
            return (
              <SegmentCard
                key={segment.id}
                segment={segment}
                isActive={isActive}
                onAddToSequence={() => onAddToSequence(segment.id)}
                onSetAsHook={onSetAsHook ? () => onSetAsHook(segment.id) : undefined}
                cardWidth={cardWidths[index]}
                digestId={digestId}
                authToken={authToken}
              />
            );
          })}

          {/* Trailing spacer for centering last segment */}
          <div className="flex-shrink-0" style={{ width: `calc(50% - ${(cardWidths[cardWidths.length - 1] || 150) / 2}px)` }} />
        </div>
      </div>

      {/* Active segment info */}
      {activeIndex !== null && sortedSegments[activeIndex] && (
        <div className="mt-1 px-2 text-xs text-gray-400">
          Segment {activeIndex + 1} of {sortedSegments.length}
          {sortedSegments[activeIndex].transcriptSnippet && (
            <span className="ml-2 text-gray-500 italic truncate inline-block max-w-xs align-bottom">
              "{sortedSegments[activeIndex].transcriptSnippet}"
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default AbstractSegmentFilmstrip;
