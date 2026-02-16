import React, { useRef, useEffect, useCallback } from 'react';
import type { PotentialClip } from './hooks/useAbstractFilters';
import { AbstractFrameTooltip } from './AbstractFrameTooltip';
import { useCenterIndicator } from './hooks/useCenterIndicator';

interface InsertionPointData {
  timestamp: number;
  sequenceInsertIndex: number;
  timelinePercentage: number;
}

interface AbstractSourceFilmstripProps {
  potentialClips: PotentialClip[];
  selectedFrameIndex: number | null;
  onSelectFrame: (index: number) => void;
  onFrameClick?: (clip: PotentialClip) => void;
  onQuickAdd?: (frameIndex: number) => void;
  // Master/slave sync props
  onPointerDown?: () => void;
  onActiveClipChange?: (frameUrl: string, timestamp: number, isInSequence: boolean) => void;
  syncToFrameUrl?: string | null;  // Sync by frameUrl for reliable matching
  isMaster?: boolean;
  showInsertionPoint?: InsertionPointData | null;
}

// Constants for scroll calculations
const CARD_WIDTH = 280;
const CARD_GAP = 12; // gap-3 = 0.75rem = 12px
const CARD_TOTAL_WIDTH = CARD_WIDTH + CARD_GAP;

// Type colors
const TYPE_COLORS: Record<string, { ring: string; bg: string }> = {
  intro: { ring: 'ring-blue-500', bg: 'bg-blue-500' },
  action_peak: { ring: 'ring-orange-500', bg: 'bg-orange-500' },
  climax: { ring: 'ring-red-500', bg: 'bg-red-500' },
  narrative: { ring: 'ring-green-500', bg: 'bg-green-500' },
  transition: { ring: 'ring-gray-500', bg: 'bg-gray-500' },
  outro: { ring: 'ring-purple-500', bg: 'bg-purple-500' },
};

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatTypeName(type: string): string {
  return type.replace(/_/g, ' ').split(' ').map(w => w[0]).join('');
}

// Source frame card component (no drag-drop, click to preview, button to add)
function SourceFrameCard({
  clip,
  isSelected,
  onSelect,
  onClick,
  onQuickAdd,
  isInsertionCandidate,
}: {
  clip: PotentialClip;
  isSelected: boolean;
  onSelect: () => void;
  onClick?: () => void;
  onQuickAdd?: () => void;
  isInsertionCandidate?: boolean;
}) {
  const typeColors = clip.keyMomentType
    ? TYPE_COLORS[clip.keyMomentType] || { ring: 'ring-gray-500', bg: 'bg-gray-500' }
    : null;

  const handleClick = () => {
    onSelect();
    onClick?.();
  };

  return (
    <AbstractFrameTooltip data={clip}>
      <div
        onClick={handleClick}
        className={`
          relative flex-shrink-0 transition-all duration-200
          cursor-pointer group
          ${isSelected ? 'ring-2 ring-white scale-105 z-10' : ''}
          ${clip.isSelected && !isSelected ? 'ring-2 ring-purple-500' : ''}
          ${typeColors && !isSelected && !clip.isSelected ? `ring-1 ${typeColors.ring}` : ''}
          ${!typeColors && !isSelected && !clip.isSelected ? 'hover:ring-1 hover:ring-gray-500' : ''}
        `}
        style={{ width: '280px' }}
      >
        {/* Frame image */}
        <div className="relative aspect-video bg-gray-900 rounded overflow-hidden">
          <img
            src={clip.frameUrl}
            alt={`Frame at ${formatTimestamp(clip.timestamp)}`}
            className="w-full h-full object-cover"
            loading="lazy"
            draggable={false}
          />

          {/* Selected indicator (in sequence) */}
          {clip.isSelected && (
            <div className="absolute top-0.5 right-0.5 w-4 h-4 bg-purple-500 rounded-full flex items-center justify-center">
              <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            </div>
          )}

          {/* Key moment type indicator */}
          {clip.keyMomentType && (
            <div className={`absolute top-1 left-1 text-[10px] px-1.5 py-0.5 rounded font-medium text-white ${typeColors?.bg}`}>
              {formatTypeName(clip.keyMomentType)}
            </div>
          )}

          {/* Interest score */}
          <div className={`absolute bottom-5 right-1 text-[10px] px-1.5 py-0.5 rounded font-mono
            ${clip.visualInterestScore >= 7 ? 'bg-green-500/80 text-white' :
              clip.visualInterestScore >= 5 ? 'bg-yellow-500/80 text-white' :
                'bg-black/70 text-white'}`}
          >
            {clip.visualInterestScore}/10
          </div>

          {/* Timestamp at bottom */}
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 py-1">
            <span className="text-xs text-white font-mono">
              {formatTimestamp(clip.timestamp)}
            </span>
          </div>

          {/* Quick add button (on hover) */}
          {!clip.isSelected && onQuickAdd && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd();
              }}
              className="absolute inset-0 bg-green-500/0 hover:bg-green-500/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"
            >
              <div className="bg-green-500 rounded-full p-1.5 shadow-lg transform scale-0 group-hover:scale-100 transition-transform">
                <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" />
                </svg>
              </div>
            </button>
          )}

          {/* Insertion candidate highlight */}
          {isInsertionCandidate && !clip.isSelected && (
            <div className="absolute inset-0 ring-2 ring-green-400 rounded animate-pulse pointer-events-none">
              <span className="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[9px] text-green-400 whitespace-nowrap font-medium bg-gray-900/90 px-1.5 py-0.5 rounded">
                Add to sequence
              </span>
            </div>
          )}
        </div>
      </div>
    </AbstractFrameTooltip>
  );
}

export function AbstractSourceFilmstrip({
  potentialClips,
  selectedFrameIndex,
  onSelectFrame,
  onFrameClick,
  onQuickAdd,
  onPointerDown,
  onActiveClipChange,
  syncToFrameUrl,
  isMaster = false,
  showInsertionPoint,
}: AbstractSourceFilmstripProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);
  const prevActiveIndexRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);

  // Drag scroll state
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragScrollLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);

  // Use center indicator hook to detect which clip is at center
  const { activeIndex } = useCenterIndicator({
    containerRef,
    cardWidth: CARD_WIDTH,
    cardGap: CARD_GAP,
    itemCount: potentialClips.length,
  });

  // Emit active clip change when center clip changes (only if onActiveClipChange is provided = we are master)
  useEffect(() => {
    console.log('[SYNC] Source useEffect:', {
      activeIndex,
      prevActiveIndex: prevActiveIndexRef.current,
      isSyncing: isSyncingRef.current,
      hasCallback: !!onActiveClipChange,
      clipsCount: potentialClips.length,
    });

    if (
      activeIndex === null ||
      activeIndex === prevActiveIndexRef.current ||
      isSyncingRef.current ||
      !onActiveClipChange ||
      potentialClips.length === 0
    ) {
      console.log('[SYNC] Source: skipping emit');
      return;
    }

    prevActiveIndexRef.current = activeIndex;
    const clip = potentialClips[activeIndex];
    if (clip) {
      console.log('[SYNC] Source EMITTING:', {
        index: activeIndex,
        timestamp: clip.timestamp.toFixed(1),
        isSelected: clip.isSelected,
        frameUrl: clip.frameUrl.slice(-30),
      });
      onActiveClipChange(clip.frameUrl, clip.timestamp, clip.isSelected || false);
    }
  }, [activeIndex, potentialClips, onActiveClipChange]);

  // Scroll selected frame into view
  useEffect(() => {
    if (selectedRef.current && containerRef.current && selectedFrameIndex !== null) {
      selectedRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [selectedFrameIndex]);

  // Handle incoming sync request - scroll to clip with matching frameUrl (when we are slave)
  useEffect(() => {
    console.log('[SYNC] Source receives sync request:', {
      syncToFrameUrl: syncToFrameUrl?.split('/').pop(),
      hasContainer: !!containerRef.current,
      clipsCount: potentialClips.length,
    });

    if (!syncToFrameUrl || !containerRef.current || potentialClips.length === 0) {
      console.log('[SYNC] Source: skipping sync - no frameUrl or empty');
      return;
    }

    // Find clip with matching frameUrl
    const targetIndex = potentialClips.findIndex((clip) => clip.frameUrl === syncToFrameUrl);
    if (targetIndex === -1) {
      console.log('[SYNC] Source: no matching frameUrl found');
      return;
    }

    console.log('[SYNC] Source: found matching frameUrl at index', targetIndex, 'timestamp', potentialClips[targetIndex].timestamp);

    // Mark that we're syncing to prevent emitting during programmatic scroll
    isSyncingRef.current = true;

    // Calculate scroll position to center that clip
    // The leading spacer is designed so scrollLeft=0 centers card 0, scrollLeft=CARD_TOTAL_WIDTH centers card 1, etc.
    const scrollLeft = targetIndex * CARD_TOTAL_WIDTH;

    containerRef.current.scrollTo({
      left: Math.max(0, scrollLeft),
      behavior: 'smooth',
    });

    // Update prev index to match where we scrolled
    prevActiveIndexRef.current = targetIndex;

    // Release sync flag after animation
    setTimeout(() => {
      isSyncingRef.current = false;
    }, 600);
  }, [syncToFrameUrl, potentialClips]);

  // Handle keyboard navigation
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (selectedFrameIndex === null) return;

    if (e.key === 'ArrowLeft' && selectedFrameIndex > 0) {
      e.preventDefault();
      onSelectFrame(selectedFrameIndex - 1);
    } else if (e.key === 'ArrowRight' && selectedFrameIndex < potentialClips.length - 1) {
      e.preventDefault();
      onSelectFrame(selectedFrameIndex + 1);
    } else if ((e.key === 'Enter' || e.key === ' ') && onQuickAdd) {
      e.preventDefault();
      const clip = potentialClips[selectedFrameIndex];
      if (clip && !clip.isSelected) {
        onQuickAdd(clip.frameIndex);
      }
    }
  }, [selectedFrameIndex, potentialClips, onSelectFrame, onQuickAdd]);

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

  if (potentialClips.length === 0) {
    return (
      <div className="bg-gray-800 rounded-lg p-4 text-center text-gray-400">
        No potential clips found. Try adjusting the filters.
      </div>
    );
  }

  const selectedCount = potentialClips.filter((c) => c.isSelected).length;

  return (
    <div className={`bg-gray-800 rounded-lg p-1.5 transition-all duration-300 ${
      isMaster ? 'ring-2 ring-cyan-500/60 shadow-[0_0_15px_rgba(6,182,212,0.3)]' : ''
    }`}>
      {/* Navigation hint */}
      <div className="flex justify-between items-center mb-1 px-1 text-[10px] text-gray-500">
        <span>
          {potentialClips.length} potential | {selectedCount} in sequence
        </span>
        <span>
          Click to preview · Hover + to add
        </span>
      </div>

      {/* Filmstrip container with center indicator */}
      <div className="relative">
        {/* Center arrow indicator with frame info */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center">
          <div
            className="w-0 h-0"
            style={{
              borderLeft: '10px solid transparent',
              borderRight: '10px solid transparent',
              borderTop: '12px solid rgba(255, 255, 255, 0.8)',
            }}
          />
          {/* Centered frame info label */}
          {activeIndex !== null && potentialClips[activeIndex] && (
            <div className="mt-1 px-2 py-0.5 bg-gray-900/90 rounded text-[10px] text-cyan-400 font-mono whitespace-nowrap border border-cyan-500/30">
              {potentialClips[activeIndex].frameUrl?.split('/').pop()?.split('?')[0] || `#${activeIndex + 1}`}
              <span className="text-gray-400 ml-1">
                {formatTimestamp(potentialClips[activeIndex].timestamp)}
              </span>
            </div>
          )}
        </div>
        {/* Center vertical line */}
        <div
          className="absolute top-3 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-white/20 z-20 pointer-events-none"
        />

        <div
          ref={containerRef}
          onPointerDown={onPointerDown}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          className="flex gap-3 overflow-x-auto pb-2 cursor-grab select-none"
          style={{
            scrollBehavior: 'smooth',
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
          }}
        >
          {/* Leading spacer for centering first clip */}
          <div className="flex-shrink-0" style={{ width: 'calc(50% - 140px)' }} />

          {potentialClips.map((clip, index) => {
            const isSelected = selectedFrameIndex === index;
            const isInsertionCandidate = showInsertionPoint != null &&
              !clip.isSelected &&
              clip.timestamp === showInsertionPoint.timestamp;
            return (
              <div
                key={`${clip.frameIndex}-${clip.timestamp}`}
                ref={isSelected ? selectedRef : null}
              >
                <SourceFrameCard
                  clip={clip}
                  isSelected={isSelected}
                  onSelect={() => onSelectFrame(index)}
                  onClick={() => onFrameClick?.(clip)}
                  onQuickAdd={onQuickAdd ? () => onQuickAdd(clip.frameIndex) : undefined}
                  isInsertionCandidate={isInsertionCandidate}
                />
              </div>
            );
          })}

          {/* Trailing spacer for centering last clip */}
          <div className="flex-shrink-0" style={{ width: 'calc(50% - 140px)' }} />
        </div>
      </div>

      {/* Selected frame info */}
      {selectedFrameIndex !== null && potentialClips[selectedFrameIndex] && (
        <div className="mt-2 px-2 text-sm text-gray-300">
          <div className="flex items-center justify-between">
            <div>
              Frame {selectedFrameIndex + 1} of {potentialClips.length}
              <span className="text-gray-500 ml-2">
                ({formatTimestamp(potentialClips[selectedFrameIndex].timestamp)})
              </span>
              {potentialClips[selectedFrameIndex].keyMomentType && (
                <span className="ml-2 text-orange-400">
                  {potentialClips[selectedFrameIndex].keyMomentType?.replace(/_/g, ' ')}
                </span>
              )}
            </div>
            {potentialClips[selectedFrameIndex].isSelected && (
              <span className="text-purple-400 text-xs">Already in sequence</span>
            )}
          </div>
          {potentialClips[selectedFrameIndex].position && (
            <div className="text-xs text-gray-500 mt-1">
              Position: {potentialClips[selectedFrameIndex].position} |
              Setting: {potentialClips[selectedFrameIndex].setting} |
              Intensity: {potentialClips[selectedFrameIndex].intensity}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default AbstractSourceFilmstrip;
