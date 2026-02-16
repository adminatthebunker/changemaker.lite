import { useRef, useCallback, useEffect } from 'react';

interface UseDragScrollOptions {
  /** Called when drag starts (useful for setting master state) */
  onDragStart?: () => void;
  /** Whether to disable drag scroll */
  disabled?: boolean;
}

interface UseDragScrollReturn {
  /** Ref to attach to the scrollable container */
  containerRef: React.RefObject<HTMLDivElement>;
  /** Whether currently dragging */
  isDragging: boolean;
  /** Event handlers to spread onto the container */
  handlers: {
    onMouseDown: (e: React.MouseEvent) => void;
    onMouseMove: (e: React.MouseEvent) => void;
    onMouseUp: () => void;
    onMouseLeave: () => void;
  };
}

/**
 * Hook to enable click-hold-drag scrolling on a container
 */
export function useDragScroll(options: UseDragScrollOptions = {}): UseDragScrollReturn {
  const { onDragStart, disabled = false } = options;
  const containerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (disabled || !containerRef.current) return;

    // Only respond to primary mouse button
    if (e.button !== 0) return;

    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    startXRef.current = e.pageX - containerRef.current.offsetLeft;
    scrollLeftRef.current = containerRef.current.scrollLeft;
    containerRef.current.style.cursor = 'grabbing';
    containerRef.current.style.userSelect = 'none';
  }, [disabled]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;

    e.preventDefault();
    const x = e.pageX - containerRef.current.offsetLeft;
    const walk = (x - startXRef.current) * 1.5; // Multiplier for scroll speed

    // Only trigger onDragStart after significant movement
    if (!hasDraggedRef.current && Math.abs(walk) > 5) {
      hasDraggedRef.current = true;
      onDragStart?.();
    }

    containerRef.current.scrollLeft = scrollLeftRef.current - walk;
  }, [onDragStart]);

  const handleMouseUp = useCallback(() => {
    if (!containerRef.current) return;
    isDraggingRef.current = false;
    containerRef.current.style.cursor = 'grab';
    containerRef.current.style.userSelect = '';
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (!containerRef.current) return;
    isDraggingRef.current = false;
    containerRef.current.style.cursor = 'grab';
    containerRef.current.style.userSelect = '';
  }, []);

  // Set initial cursor style
  useEffect(() => {
    if (containerRef.current && !disabled) {
      containerRef.current.style.cursor = 'grab';
    }
  }, [disabled]);

  return {
    containerRef,
    isDragging: isDraggingRef.current,
    handlers: {
      onMouseDown: handleMouseDown,
      onMouseMove: handleMouseMove,
      onMouseUp: handleMouseUp,
      onMouseLeave: handleMouseLeave,
    },
  };
}

export default useDragScroll;
