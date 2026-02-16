import React, { useRef, useEffect, useCallback } from 'react';
import { AbstractFrameTooltip } from './AbstractFrameTooltip';
import { FrameStrip } from '../shared/FrameStrip';
import { generateFrameSlots } from '../../utils/frameStripCalculator';
import type { DraggableClip } from './hooks/useAbstractDragDrop';
import { useCenterIndicator } from './hooks/useCenterIndicator';

// SequenceClip extends DraggableClip which now includes all tooltip fields
type SequenceClip = DraggableClip;

interface InsertionPointData {
  timestamp: number;
  sequenceInsertIndex: number;
  timelinePercentage: number;
}

interface MergedStats {
  mergedCount: number;
  mergedDuration: number;
  originalCount: number;
  originalDuration: number;
}

interface AbstractSequenceFilmstripProps {
  clips: SequenceClip[];
  digestId: number;
  authToken?: string;
  onRemoveClip: (clipId: number) => void;
  onToggleInclude: (clipId: number) => void;
  onSetAsHook?: (clipId: number, isHook: boolean) => void;
  emptyMessage?: string;
  // Master/slave sync props
  onPointerDown?: () => void;
  onActiveClipChange?: (frameUrl: string, timestamp: number) => void;
  syncToFrameUrl?: string | null;  // Sync by frameUrl for reliable matching
  isMaster?: boolean;
  // Insertion point indicator (for clips not yet in sequence)
  showInsertionPoint?: InsertionPointData | { timestamp: number } | null;
  // Merged stats for display (preview of actual output after merging)
  mergedStats?: MergedStats;
}

// Constants for scroll calculations
const CARD_GAP = 12;

// Proportional width calculation
const PIXELS_PER_SECOND = 20;
const MIN_WIDTH = 120;
const MAX_WIDTH = 500;

function getCardWidth(duration: number): number {
  const raw = duration * PIXELS_PER_SECOND;
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, raw));
}

// Clip type colors
const CLIP_TYPE_COLORS: Record<string, { bg: string; border: string; badge: string }> = {
  hook: { bg: 'bg-yellow-500/10', border: 'border-yellow-500/50', badge: 'bg-yellow-500' },
  intro: { bg: 'bg-blue-500/10', border: 'border-blue-500/50', badge: 'bg-blue-500' },
  action: { bg: 'bg-orange-500/10', border: 'border-orange-500/50', badge: 'bg-orange-500' },
  climax: { bg: 'bg-red-500/10', border: 'border-red-500/50', badge: 'bg-red-500' },
  highlight: { bg: 'bg-purple-500/10', border: 'border-purple-500/50', badge: 'bg-purple-500' },
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`;
}

// Individual clip in the sequence (no drag-drop, click to toggle include/exclude)
function SequenceClipCard({
  clip,
  index,
  onRemove,
  onToggleInclude,
  onSetAsHook,
  isActive,
  cardWidth,
  digestId,
  authToken,
}: {
  clip: SequenceClip;
  index: number;
  onRemove: (id: number) => void;
  onToggleInclude: (id: number) => void;
  onSetAsHook?: (id: number, isHook: boolean) => void;
  isActive?: boolean;
  cardWidth: number;
  digestId: number;
  authToken?: string;
}) {
  // Calculate frame slots based on card width and clip duration
  const frameSlots = React.useMemo(() => {
    return generateFrameSlots({
      digestId,
      startTime: clip.startTime,
      endTime: clip.endTime,
      cardWidth,
      authToken,
    });
  }, [digestId, clip.startTime, clip.endTime, cardWidth, authToken]);
  const isHook = clip.isHook === 1;
  const isHookCopy = clip.hookSourceClipId != null; // This is a hook copy (appears at front)
  const isHookSource = isHook && !isHookCopy; // This is the original that has a copy at front
  // Use hook colors if this is the hook, otherwise use clip type colors
  const colors = isHook ? CLIP_TYPE_COLORS.hook : (CLIP_TYPE_COLORS[clip.clipType] || CLIP_TYPE_COLORS.highlight);
  const isExcluded = clip.isIncluded === 0;

  // Build tooltip data from sequence clip
  const tooltipData = {
    id: clip.id,
    clipType: clip.clipType,
    startTime: clip.startTime,
    endTime: clip.endTime,
    duration: clip.duration,
    position: clip.position,
    tags: clip.tags,
    frameUrl: clip.frameUrl,
    reason: clip.reason,
    interestScore: clip.interestScore,
    isIncluded: clip.isIncluded,
    sequenceOrder: index,
  };

  return (
    <AbstractFrameTooltip data={tooltipData}>
      <div
        className={`
          relative flex-shrink-0 cursor-pointer group transition-transform duration-200
          ${isExcluded ? 'opacity-60' : ''}
          ${isActive ? 'scale-105 z-10' : ''}
        `}
      >
        {/* Hook copy special glow effect */}
        {isHookCopy && !isExcluded && (
          <div className="absolute -inset-1 bg-gradient-to-r from-yellow-500/30 via-yellow-400/20 to-yellow-500/30 rounded-xl blur-sm animate-pulse" />
        )}

        {/* Sequence number badge */}
        <div className={`absolute -top-2 -left-2 z-10 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-lg ${
          isHookCopy ? 'bg-yellow-500'
            : isHookSource ? 'bg-yellow-500/30 border-2 border-yellow-500 text-yellow-300'
            : isExcluded ? 'bg-gray-500'
            : 'bg-purple-600'
        }`}>
          {isHookCopy ? '★' : isHookSource ? '◯' : index + 1}
        </div>

        {/* Main clip container */}
        <div
          tabIndex={0}
          role="button"
          aria-label={`${clip.clipType} clip, ${formatDuration(clip.duration)}, ${isExcluded ? 'excluded' : 'included'}. Press Enter to toggle.`}
          aria-pressed={!isExcluded}
          onClick={() => onToggleInclude(clip.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onToggleInclude(clip.id);
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
              e.preventDefault();
              onRemove(clip.id);
            }
          }}
          style={{ width: `${cardWidth}px` }}
          className={`
            relative rounded-lg overflow-hidden border-2 transition-all
            ${isHookCopy && !isExcluded ? 'border-yellow-500 shadow-lg shadow-yellow-500/20' : ''}
            ${isHookSource && !isExcluded ? 'border-yellow-500/50 shadow-md shadow-yellow-500/10' : ''}
            ${isExcluded ? 'bg-gray-700/30 border-gray-600' : !isHook ? `${colors.bg} ${colors.border}` : 'bg-yellow-500/10'}
            hover:border-white/50 hover:shadow-lg
            focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-800
          `}
        >
          {/* Frame strip thumbnail */}
          <div className="relative h-36 bg-gray-900">
            <FrameStrip
              slots={frameSlots}
              containerHeight={144}
              className={isExcluded ? 'grayscale' : ''}
            />

            {/* Clip type badge */}
            <div className={`absolute top-1 left-1 px-1.5 py-0.5 text-[10px] font-medium text-white rounded ${isExcluded ? 'bg-gray-500' : colors.badge}`}>
              {isHookCopy ? 'HOOK' : isHookSource ? 'HOOK SRC' : clip.clipType}
            </div>

            {/* Hook toggle button - only show on non-hook-copy, non-excluded clips */}
            {onSetAsHook && !isHook && !isHookCopy && !isExcluded && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSetAsHook(clip.id, true);
                }}
                className="absolute top-1 left-16 z-20 p-1 bg-yellow-500/80 rounded opacity-0 group-hover:opacity-100 transition-opacity hover:bg-yellow-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                title="Set as hook (creates copy at start)"
                aria-label="Set as hook clip, creates a copy at the start of the sequence"
              >
                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
              </button>
            )}

            {/* Remove hook button for hook source (the original clip) */}
            {onSetAsHook && isHookSource && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSetAsHook(clip.id, false);
                }}
                className="absolute top-1 left-16 z-20 p-1 bg-yellow-600 rounded hover:bg-yellow-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                title="Remove hook (deletes front copy)"
                aria-label="Remove hook status, deletes front copy"
              >
                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}

            {/* Remove hook copy button - calls onSetAsHook on the ORIGINAL to unset hook */}
            {onSetAsHook && isHookCopy && clip.hookSourceClipId && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSetAsHook(clip.hookSourceClipId!, false);
                }}
                className="absolute top-1 left-16 z-20 p-1 bg-red-500/80 rounded hover:bg-red-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                title="Remove hook copy"
                aria-label="Remove hook copy from sequence"
              >
                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            )}

            {/* Duration badge */}
            <div className="absolute bottom-1 left-1 bg-black/70 px-1.5 py-0.5 text-[10px] text-white rounded font-mono">
              {formatDuration(clip.duration)}
            </div>

            {/* Excluded overlay with click hint */}
            {isExcluded && (
              <div className="absolute inset-0 bg-black/50 flex items-center justify-center pointer-events-none">
                <span className="text-xs text-gray-300 font-medium">Click to Include</span>
              </div>
            )}

            {/* Delete button - always visible, removes from sequence entirely */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRemove(clip.id);
              }}
              className="absolute top-1 right-1 z-30 p-1.5 bg-red-500/90 rounded-full shadow-lg hover:bg-red-600 hover:scale-110 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              title="Delete from sequence"
              aria-label="Remove clip from sequence"
            >
              <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Include/Exclude indicator on hover for included clips */}
            {!isExcluded && (
              <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                <span className="text-xs text-white font-medium">Click to Exclude</span>
              </div>
            )}
          </div>

          {/* Tags preview */}
          {clip.tags && clip.tags.length > 0 && (
            <div className="px-2 py-1 flex gap-1 overflow-hidden bg-gray-900/50">
              {clip.tags.slice(0, 2).map((tag) => (
                <span
                  key={tag}
                  className="text-[9px] px-1 bg-gray-700 text-gray-300 rounded truncate"
                >
                  {tag}
                </span>
              ))}
              {clip.tags.length > 2 && (
                <span className="text-[9px] text-gray-500">+{clip.tags.length - 2}</span>
              )}
            </div>
          )}
        </div>
      </div>
    </AbstractFrameTooltip>
  );
}

// Find where a timestamp would be inserted in the sequence (by time order)
function findInsertionIndex(timestamp: number, clips: SequenceClip[]): number {
  for (let i = 0; i < clips.length; i++) {
    if (clips[i].startTime > timestamp) {
      return i;
    }
  }
  return clips.length;
}

export function AbstractSequenceFilmstrip({
  clips,
  digestId,
  authToken,
  onRemoveClip,
  onToggleInclude,
  onSetAsHook,
  emptyMessage = 'Add clips from the source filmstrip above',
  onPointerDown,
  onActiveClipChange,
  syncToFrameUrl,
  isMaster = false,
  showInsertionPoint,
  mergedStats,
}: AbstractSequenceFilmstripProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isSyncingRef = useRef(false);
  const prevActiveIndexRef = useRef<number | null>(null);

  // Drag scroll state
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragScrollLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);

  // Drag scroll handlers
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current || e.button !== 0) return;
    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    dragStartXRef.current = e.pageX - containerRef.current.offsetLeft;
    dragScrollLeftRef.current = containerRef.current.scrollLeft;
    containerRef.current.style.cursor = 'grabbing';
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
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (!containerRef.current) return;
    isDraggingRef.current = false;
    containerRef.current.style.cursor = 'grab';
  }, []);

  // Separate hook copies from regular clips (must be before hooks that use them)
  const hookCopies = clips.filter((c) => c.hookSourceClipId != null);
  const regularClips = clips.filter((c) => c.hookSourceClipId == null);

  // Compute proportional card widths based on duration
  const cardWidths = React.useMemo(
    () => regularClips.map((clip) => getCardWidth(clip.duration)),
    [regularClips]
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

  // Use center indicator hook to detect which clip is at center (only regular clips are scrollable)
  const { activeIndex } = useCenterIndicator({
    containerRef,
    cardWidth: cardWidths[0] || 200, // Fallback for empty, used only for leading spacer calculation in fixed-width mode
    cardGap: CARD_GAP,
    itemCount: regularClips.length,
    cardWidths: cardWidths.length > 0 ? cardWidths : undefined,
  });

  // Keyboard navigation handler (defined after variables it depends on)
  const handleContainerKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (!containerRef.current || regularClips.length === 0) return;

    let newIndex = activeIndex ?? 0;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      newIndex = Math.max(0, newIndex - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      newIndex = Math.min(regularClips.length - 1, newIndex + 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (activeIndex !== null && regularClips[activeIndex]) {
        onToggleInclude(regularClips[activeIndex].id);
      }
      return;
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (activeIndex !== null && regularClips[activeIndex]) {
        onRemoveClip(regularClips[activeIndex].id);
      }
      return;
    } else if (e.key === 'Home') {
      e.preventDefault();
      newIndex = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      newIndex = regularClips.length - 1;
    } else {
      return;
    }

    // Scroll to the new index
    const scrollLeft = cumulativePositions[newIndex] || 0;
    containerRef.current.scrollTo({
      left: Math.max(0, scrollLeft),
      behavior: 'smooth',
    });
  }, [activeIndex, regularClips, onToggleInclude, onRemoveClip, cumulativePositions]);

  // Emit active clip change when center clip changes (only if onActiveClipChange is provided = we are master)
  useEffect(() => {
    if (
      activeIndex === null ||
      activeIndex === prevActiveIndexRef.current ||
      isSyncingRef.current ||
      !onActiveClipChange ||
      regularClips.length === 0
    ) {
      return;
    }

    prevActiveIndexRef.current = activeIndex;
    const clip = regularClips[activeIndex];
    if (clip && clip.frameUrl) {
      onActiveClipChange(clip.frameUrl, clip.startTime);
    }
  }, [activeIndex, regularClips, onActiveClipChange]);

  // Calculate insertion index for the insertion point indicator (only in regular clips)
  const insertionIndex = showInsertionPoint
    ? findInsertionIndex(showInsertionPoint.timestamp, regularClips)
    : null;

  // Handle incoming sync request - scroll to clip with matching frameUrl (only regular clips)
  // Only scrolls when a matching frameUrl is found
  // Does NOT scroll if no match - just shows the insertion indicator
  useEffect(() => {
    console.log('[SYNC] Sequence receives:', {
      syncToFrameUrl: syncToFrameUrl?.split('/').pop(),
      regularClipsCount: regularClips.length,
      showInsertionPoint: !!showInsertionPoint,
      insertionIndex,
    });

    if (!syncToFrameUrl || !containerRef.current || regularClips.length === 0) {
      console.log('[SYNC] Sequence: skipping - no syncToFrameUrl or empty');
      return;
    }

    // Find clip with matching frameUrl in regular clips
    const targetIndex = regularClips.findIndex((clip) => clip.frameUrl === syncToFrameUrl);
    console.log('[SYNC] Sequence: frameUrl match search:', {
      syncToFrameUrl: syncToFrameUrl.split('/').pop(),
      targetIndex,
      clipFrameUrls: regularClips.map(c => c.frameUrl?.split('/').pop()),
    });

    if (targetIndex === -1) {
      // No matching frameUrl - don't scroll, just show insertion indicator
      console.log('[SYNC] Sequence: no clip has matching frameUrl, showing insertion indicator');
      return;
    }

    isSyncingRef.current = true;

    // Calculate scroll position to center that clip using cumulative positions
    // The leading spacer positions scrollLeft=cumulativePositions[i] to center card i
    const scrollLeft = cumulativePositions[targetIndex] || 0;
    const finalScroll = Math.max(0, scrollLeft);

    console.log('[SYNC] Sequence: clip found at index', targetIndex, '- scrolling to', finalScroll);

    containerRef.current.scrollTo({
      left: finalScroll,
      behavior: 'smooth',
    });

    // Update prev index to prevent emitting this scroll
    prevActiveIndexRef.current = targetIndex;

    setTimeout(() => {
      isSyncingRef.current = false;
    }, 600);
  }, [syncToFrameUrl, regularClips, cumulativePositions]);

  // Calculate total duration (only included clips, excluding hook copies as they're duplicates)
  const totalDuration = regularClips
    .filter((c) => c.isIncluded === 1)
    .reduce((sum, c) => sum + c.duration, 0);

  const includedCount = regularClips.filter((c) => c.isIncluded === 1).length;
  const excludedCount = regularClips.filter((c) => c.isIncluded === 0).length;

  return (
    <div className={`bg-gray-800 rounded-lg p-1.5 transition-all duration-300 ${
      isMaster ? 'ring-2 ring-cyan-500/60 shadow-[0_0_15px_rgba(6,182,212,0.3)]' : ''
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-1 px-1 text-[10px]">
        <span className="text-gray-400 uppercase font-medium">
          Sequence ({mergedStats ? mergedStats.mergedCount : includedCount}{excludedCount > 0 ? `/${excludedCount} excl` : ''})
          {hookCopies.length > 0 && <span className="text-yellow-400 ml-1">+ {hookCopies.length} hook</span>}
          {mergedStats && mergedStats.originalCount > mergedStats.mergedCount && (
            <span className="text-purple-400 ml-1">({mergedStats.originalCount - mergedStats.mergedCount} merged)</span>
          )}
        </span>
        <span className="text-gray-500">
          {mergedStats ? (
            <>
              {Math.floor(mergedStats.mergedDuration / 60)}m {Math.round(mergedStats.mergedDuration % 60)}s
            </>
          ) : (
            <>{Math.floor(totalDuration / 60)}m {Math.round(totalDuration % 60)}s</>
          )}
        </span>
      </div>

      {/* Main content with static hook and scrollable filmstrip */}
      <div className="flex gap-2">
        {/* Static Hook Container - always visible at left, doesn't scroll */}
        {hookCopies.length > 0 && (
          <div className="flex-shrink-0 flex flex-col items-center">
            <div className="text-[9px] text-yellow-400 font-medium mb-1 uppercase">Hook</div>
            <div className="relative">
              {/* Glow effect */}
              <div className="absolute -inset-2 bg-gradient-to-r from-yellow-500/40 via-yellow-400/30 to-yellow-500/40 rounded-xl blur-md" />
              {hookCopies.map((hookClip, idx) => (
                <SequenceClipCard
                  key={hookClip.id}
                  clip={hookClip}
                  index={idx}
                  onRemove={onRemoveClip}
                  onToggleInclude={onToggleInclude}
                  onSetAsHook={onSetAsHook}
                  isActive={false}
                  cardWidth={getCardWidth(hookClip.duration)}
                  digestId={digestId}
                  authToken={authToken}
                />
              ))}
            </div>
            {/* Separator line */}
            <div className="w-full h-full mt-2 flex items-center justify-center">
              <div className="w-0.5 h-full bg-gradient-to-b from-yellow-500/50 to-transparent" />
            </div>
          </div>
        )}

        {/* Scrollable filmstrip with center indicator */}
        <div className="relative flex-1 min-w-0">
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
            {activeIndex !== null && regularClips[activeIndex] && (
              <div className="mt-1 px-2 py-0.5 bg-gray-900/90 rounded text-[10px] text-cyan-400 font-mono whitespace-nowrap border border-cyan-500/30">
                {regularClips[activeIndex].frameUrl?.split('/').pop()?.split('?')[0] || `#${activeIndex + 1}`}
                <span className="text-gray-400 ml-1">
                  {formatDuration(regularClips[activeIndex].startTime)}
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
            tabIndex={0}
            role="listbox"
            aria-label={`Sequence filmstrip with ${regularClips.length} clips`}
            aria-activedescendant={activeIndex !== null && regularClips[activeIndex] ? `clip-${regularClips[activeIndex].id}` : undefined}
            onPointerDown={onPointerDown}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseLeave}
            onKeyDown={handleContainerKeyDown}
            className="flex gap-3 p-2 min-h-[220px] rounded-lg overflow-x-auto bg-gray-900/30 cursor-grab select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-inset"
            style={{
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
            }}
          >
            {regularClips.length > 0 ? (
              <>
                {/* Leading spacer for centering first clip */}
                <div className="flex-shrink-0" style={{ width: `calc(50% - ${(cardWidths[0] || 200) / 2}px)` }} />

                {regularClips.map((clip, index) => (
                  <div key={clip.id} className="flex items-stretch">
                    {/* Insertion point indicator BEFORE this clip */}
                    {insertionIndex === index && showInsertionPoint && (
                      <div className="flex flex-col items-center justify-center w-8 mx-1 flex-shrink-0">
                        {/* Down arrow at top */}
                        <div
                          className="w-0 h-0 mb-1 animate-bounce"
                          style={{
                            borderLeft: '8px solid transparent',
                            borderRight: '8px solid transparent',
                            borderTop: '10px solid rgb(74, 222, 128)',
                          }}
                        />
                        {/* Vertical line */}
                        <div className="flex-1 w-0.5 bg-green-400 animate-pulse" />
                        <span className="text-[9px] text-green-400 font-medium mt-1 whitespace-nowrap">
                          Insert
                        </span>
                      </div>
                    )}

                    <SequenceClipCard
                      clip={clip}
                      index={index}
                      onRemove={onRemoveClip}
                      onToggleInclude={onToggleInclude}
                      onSetAsHook={onSetAsHook}
                      isActive={activeIndex === index}
                      cardWidth={cardWidths[index]}
                      digestId={digestId}
                      authToken={authToken}
                    />
                    {/* Insertion point indicator AFTER last clip */}
                    {insertionIndex === regularClips.length && index === regularClips.length - 1 && showInsertionPoint && (
                      <div className="flex flex-col items-center justify-center w-8 mx-1 flex-shrink-0">
                        {/* Down arrow at top */}
                        <div
                          className="w-0 h-0 mb-1 animate-bounce"
                          style={{
                            borderLeft: '8px solid transparent',
                            borderRight: '8px solid transparent',
                            borderTop: '10px solid rgb(74, 222, 128)',
                          }}
                        />
                        {/* Vertical line */}
                        <div className="flex-1 w-0.5 bg-green-400 animate-pulse" />
                        <span className="text-[9px] text-green-400 font-medium mt-1 whitespace-nowrap">
                          Insert
                        </span>
                      </div>
                    )}
                  </div>
                ))}

                {/* Trailing spacer for centering last clip */}
                <div className="flex-shrink-0" style={{ width: `calc(50% - ${(cardWidths[cardWidths.length - 1] || 200) / 2}px)` }} />
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-gray-500 text-sm">
                {showInsertionPoint ? (
                  <div className="text-center">
                    <div className="flex flex-col items-center justify-center w-8 mx-auto mb-2">
                      {/* Down arrow at top */}
                      <div
                        className="w-0 h-0 mb-1 animate-bounce"
                        style={{
                          borderLeft: '8px solid transparent',
                          borderRight: '8px solid transparent',
                          borderTop: '10px solid rgb(74, 222, 128)',
                        }}
                      />
                      {/* Vertical line */}
                      <div className="h-16 w-0.5 bg-green-400 animate-pulse" />
                    </div>
                    <span className="text-green-400 text-xs">Add clip here</span>
                  </div>
                ) : (
                  <div className="text-center">
                    <svg className="w-12 h-12 mx-auto mb-2 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                    </svg>
                    {emptyMessage}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-2 mt-1 px-1 text-[9px] text-gray-500">
        <span>Click=toggle</span>
        <span>·</span>
        <span>X=delete</span>
      </div>
    </div>
  );
}

export default AbstractSequenceFilmstrip;
