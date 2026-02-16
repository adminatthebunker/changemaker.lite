import { useRef, useCallback, useMemo, useState, useEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { VideoCard } from './VideoCard';
import { ExpandedVideoCard } from './ExpandedVideoCard';
import { AdCard } from './AdCard';
import type { PublicMedia, PublicAd } from '../types';

// Grid item type for mixing media and ads
type GridItem =
  | { type: 'media'; data: PublicMedia }
  | { type: 'ad'; data: PublicAd };

interface VirtualizedMediaGridProps {
  items: GridItem[];
  expandedMedia: PublicMedia | null;
  initialVideoTime?: number;
  onPlay: (media: PublicMedia) => void;
  onCloseExpanded: () => void;
  onSwitchVideo: (media: PublicMedia) => void;
  onComment: (mediaId: number) => void;
  onAddToPlaylist: (media: PublicMedia) => void;
  onPerformerClick?: (performer: { id: number; name: string }) => void;
  onRegisterClick: () => void;
  gridSize: 'normal' | 'compact';
  allMedia: PublicMedia[];
  focusedIndex?: number;
  onLoadMore?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
}

// Number of times to repeat content for infinite scroll effect
const LOOP_MULTIPLIER = 10;

// Calculate number of columns based on viewport width and grid size
function getColumns(gridSize: 'normal' | 'compact'): number {
  if (typeof window === 'undefined') return 4;
  const width = window.innerWidth;

  if (gridSize === 'compact') {
    // Compact: more columns for denser view
    if (width >= 1536) return 6;  // 2xl
    if (width >= 1280) return 5;  // xl
    if (width >= 1024) return 4;  // lg
    if (width >= 768) return 3;   // md
    return 2;
  } else {
    // Normal: comfortable viewing size
    if (width >= 1280) return 4;  // xl
    if (width >= 1024) return 3;  // lg
    if (width >= 768) return 2;   // md
    return 1;
  }
}

function useColumns(gridSize: 'normal' | 'compact'): number {
  const [columns, setColumns] = useState(() => getColumns(gridSize));

  useEffect(() => {
    // Recalculate immediately when gridSize changes
    setColumns(getColumns(gridSize));

    const handleResize = () => {
      setColumns(getColumns(gridSize));
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [gridSize]);

  return columns;
}

export function VirtualizedMediaGrid({
  items,
  expandedMedia,
  initialVideoTime,
  onPlay,
  onCloseExpanded,
  onSwitchVideo,
  onComment,
  onAddToPlaylist,
  onPerformerClick,
  onRegisterClick,
  gridSize,
  allMedia,
  focusedIndex = -1,
  onLoadMore,
  hasMore = false,
  loadingMore = false,
}: VirtualizedMediaGridProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const columns = useColumns(gridSize);

  // Group items into rows
  const rows = useMemo(() => {
    const result: GridItem[][] = [];
    for (let i = 0; i < items.length; i += columns) {
      result.push(items.slice(i, i + columns));
    }
    return result;
  }, [items, columns]);

  const actualRowCount = rows.length;

  // Find which actual row contains the expanded media
  const expandedActualRowIndex = useMemo(() => {
    if (!expandedMedia) return -1;
    return rows.findIndex(row =>
      row.some(item => item.type === 'media' && item.data.id === expandedMedia.id)
    );
  }, [expandedMedia, rows]);

  // Compute effective virtual row index:
  // When expanded, we disable infinite loop, so use actual row index
  // (the clicked virtual row index might be > actualRowCount if in a later loop)
  const effectiveExpandedVirtualRowIndex = useMemo(() => {
    if (!expandedMedia) return -1;
    // Always use actual row index when expanded (since we disable infinite loop)
    return expandedActualRowIndex;
  }, [expandedMedia, expandedActualRowIndex]);

  // Reduced gap sizes for tighter spacing
  const gapPx = gridSize === 'compact' ? 2 : 12;
  const rowHeight = gridSize === 'compact' ? 120 : 280;

  // Estimate row height
  const estimateRowHeight = useCallback((virtualIndex: number) => {
    // If this is the specific virtual row with the expanded video, add space
    if (effectiveExpandedVirtualRowIndex >= 0 && virtualIndex === effectiveExpandedVirtualRowIndex) {
      return rowHeight + 600 + gapPx;
    }

    return rowHeight + gapPx;
  }, [effectiveExpandedVirtualRowIndex, gapPx, rowHeight]);

  // Total virtual rows for infinite scroll
  // When video is expanded, disable infinite loop to prevent scroll issues
  const totalVirtualRows = expandedMedia ? actualRowCount : actualRowCount * LOOP_MULTIPLIER;

  // Use much higher overscan when video is expanded to prevent unmounting
  const overscanCount = expandedMedia ? 20 : 3;

  // Use container-based virtualizer for reliable scrolling
  const virtualizer = useVirtualizer({
    count: totalVirtualRows,
    getScrollElement: () => parentRef.current,
    estimateSize: estimateRowHeight,
    overscan: overscanCount,
    scrollPaddingStart: 0,
    scrollPaddingEnd: 0,
  });

  // Trigger loading more content when scrolling near the end of actual rows
  const onLoadMoreRef = useRef(onLoadMore);
  const hasMoreRef = useRef(hasMore);
  const loadingMoreRef = useRef(loadingMore);
  onLoadMoreRef.current = onLoadMore;
  hasMoreRef.current = hasMore;
  loadingMoreRef.current = loadingMore;

  useEffect(() => {
    const scrollEl = parentRef.current;
    if (!scrollEl) return;

    const handleScroll = () => {
      if (!onLoadMoreRef.current || !hasMoreRef.current || loadingMoreRef.current) return;
      // Approximate height of actual (non-looped) content
      const actualContentHeight = actualRowCount * (rowHeight + gapPx);
      // When scroll position passes 70% of actual content, load more
      if (scrollEl.scrollTop + scrollEl.clientHeight > actualContentHeight * 0.7) {
        onLoadMoreRef.current();
      }
    };

    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => scrollEl.removeEventListener('scroll', handleScroll);
  }, [actualRowCount, rowHeight, gapPx]);

  // Track previous focusedIndex to only scroll when it actually changes
  const prevFocusedIndexRef = useRef(focusedIndex);

  // Scroll to focused row when focusedIndex changes (keyboard navigation only)
  // Don't scroll when a video is expanded to prevent scroll jumping
  useEffect(() => {
    // Don't scroll when a video is expanded
    if (expandedMedia) return;

    // Only scroll if focusedIndex actually changed (not due to virtualizer updates)
    if (focusedIndex === prevFocusedIndexRef.current) return;
    prevFocusedIndexRef.current = focusedIndex;

    if (focusedIndex >= 0 && focusedIndex < items.length) {
      const rowIndex = Math.floor(focusedIndex / columns);
      virtualizer.scrollToIndex(rowIndex, { align: 'auto', behavior: 'smooth' });
    }
  }, [focusedIndex, columns, items.length, virtualizer, expandedMedia]);

  const virtualRows = virtualizer.getVirtualItems() as Array<{
    key: number;
    index: number;
    start: number;
    size: number;
    end: number;
    lane: number;
  }>;

  // Gap class for CSS (minimal spacing in compact mode)
  const gapClass = gridSize === 'compact' ? 'gap-0.5' : 'gap-3';

  return (
    <div
      ref={parentRef}
      className="overflow-auto scrollbar-hide overscroll-contain"
      style={{
        height: `calc(100vh - 56px)`,
        WebkitOverflowScrolling: 'touch',
      }}
    >
      <div
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: '100%',
          position: 'relative',
          willChange: 'transform',
        }}
      >
        {virtualRows.map((virtualRow) => {
          // Get actual row using modulo for infinite loop
          const actualIndex = virtualRow.index % actualRowCount;
          const row = rows[actualIndex];
          // Only show expanded card in the specific virtual row (either clicked or computed)
          const isExpandedRow = expandedMedia && virtualRow.index === effectiveExpandedVirtualRowIndex;

          return (
            <div
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${virtualRow.start}px)`,
                paddingBottom: `${gapPx}px`,
              }}
            >
              {/* Row of cards */}
              <div
                className={`grid ${gapClass}`}
                style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
              >
                {row.map((item, colIndex) => {
                  // Calculate the actual item index in the flat items array
                  const itemIndex = actualIndex * columns + colIndex;

                  if (item.type === 'ad') {
                    return (
                      <AdCard
                        key={`ad-${item.data.id}-${virtualRow.index}-${colIndex}`}
                        ad={item.data}
                        onRegisterClick={onRegisterClick}
                      />
                    );
                  }

                  const mediaItem = item.data;
                  const isExpanded = expandedMedia?.id === mediaItem.id;
                  const isFocused = itemIndex === focusedIndex;

                  return (
                    <div key={`${mediaItem.id}-${virtualRow.index}`}>
                      {!isExpanded && (
                        <VideoCard
                          media={mediaItem}
                          onPlay={() => onPlay(mediaItem)}
                          onComment={() => onComment(mediaItem.id)}
                          onAddToPlaylist={() => onAddToPlaylist(mediaItem)}
                          isFocused={isFocused}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Placeholder for expanded card spacing (actual card rendered outside virtualizer) */}
              {isExpandedRow && expandedMedia && (
                <div className="mt-2 md:mt-3" style={{ height: 600 }} />
              )}
            </div>
          );
        })}

        {/* Expanded card rendered OUTSIDE virtualizer to prevent unmount on scroll */}
        {expandedMedia && effectiveExpandedVirtualRowIndex >= 0 && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              transform: `translateY(${
                // Position after the expanded row's video cards
                virtualizer.getOffsetForIndex(effectiveExpandedVirtualRowIndex, 'start')?.[0] ?? 0
              }px)`,
              marginTop: rowHeight + gapPx + (gridSize === 'compact' ? 4 : 12),
              zIndex: 10,
            }}
          >
            <ExpandedVideoCard
              media={expandedMedia}
              relatedMedia={allMedia}
              onClose={onCloseExpanded}
              onSwitchVideo={onSwitchVideo}
              onPerformerClick={onPerformerClick}
              initialTime={initialVideoTime}
            />
          </div>
        )}
      </div>
    </div>
  );
}
