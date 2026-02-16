import { useRef, useState, useEffect, useCallback, RefObject, useMemo } from 'react';

interface UseCenterIndicatorOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  cardWidth: number;
  cardGap: number;
  itemCount: number;
  disabled?: boolean;
  /** Optional array of individual card widths for variable-width cards */
  cardWidths?: number[];
}

interface UseCenterIndicatorResult {
  activeIndex: number | null;
}

/**
 * Hook that detects which item is at the center of a horizontally scrollable container.
 * Only emits changes when the centered item INDEX changes, not on every scroll.
 * Supports both fixed-width cards (cardWidth) and variable-width cards (cardWidths array).
 */
export function useCenterIndicator({
  containerRef,
  cardWidth,
  cardGap,
  itemCount,
  disabled = false,
  cardWidths,
}: UseCenterIndicatorOptions): UseCenterIndicatorResult {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const prevIndexRef = useRef<number | null>(null);

  // Pre-compute cumulative positions for variable-width cards
  const cumulativePositions = useMemo(() => {
    if (!cardWidths || cardWidths.length === 0) return null;

    const positions: number[] = [];
    let cumulative = 0;
    for (let i = 0; i < cardWidths.length; i++) {
      positions.push(cumulative);
      cumulative += cardWidths[i] + cardGap;
    }
    return positions;
  }, [cardWidths, cardGap]);

  const calculateCenterIndex = useCallback(() => {
    const container = containerRef.current;
    if (!container || itemCount === 0 || disabled) {
      return null;
    }

    const { scrollLeft, clientWidth } = container;
    const viewportCenter = scrollLeft + clientWidth / 2;

    // Variable-width cards path
    if (cardWidths && cardWidths.length > 0 && cumulativePositions) {
      // Leading spacer is clientWidth/2 - firstCardWidth/2
      const firstCardWidth = cardWidths[0];
      const leadingSpacerWidth = clientWidth / 2 - firstCardWidth / 2;
      const adjustedCenter = viewportCenter - leadingSpacerWidth;

      // Binary search to find which card contains the center point
      let left = 0;
      let right = cardWidths.length - 1;

      while (left < right) {
        const mid = Math.floor((left + right + 1) / 2);
        if (cumulativePositions[mid] <= adjustedCenter) {
          left = mid;
        } else {
          right = mid - 1;
        }
      }

      return Math.max(0, Math.min(left, itemCount - 1));
    }

    // Fixed-width cards path (original logic)
    const cardTotalWidth = cardWidth + cardGap;

    // Account for the leading spacer (which is clientWidth/2 - cardWidth/2)
    const leadingSpacerWidth = clientWidth / 2 - cardWidth / 2;
    const adjustedCenter = viewportCenter - leadingSpacerWidth;

    // Calculate which card index the center point falls on
    const rawIndex = Math.floor(adjustedCenter / cardTotalWidth);

    // Clamp to valid range
    return Math.max(0, Math.min(rawIndex, itemCount - 1));
  }, [containerRef, cardWidth, cardGap, itemCount, disabled, cardWidths, cumulativePositions]);

  const updateActiveIndex = useCallback(() => {
    const newIndex = calculateCenterIndex();

    // Only update if index actually changed
    if (newIndex !== prevIndexRef.current) {
      prevIndexRef.current = newIndex;
      setActiveIndex(newIndex);
    }
  }, [calculateCenterIndex]);

  // Handle scroll events with RAF for smooth updates
  const handleScroll = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = requestAnimationFrame(updateActiveIndex);
  }, [updateActiveIndex]);

  // Set up scroll listener
  useEffect(() => {
    const container = containerRef.current;
    if (!container || disabled) return;

    // Initial calculation
    updateActiveIndex();

    container.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [containerRef, handleScroll, updateActiveIndex, disabled]);

  // Recalculate when item count changes
  useEffect(() => {
    if (!disabled) {
      updateActiveIndex();
    }
  }, [itemCount, updateActiveIndex, disabled]);

  return { activeIndex };
}

export default useCenterIndicator;
