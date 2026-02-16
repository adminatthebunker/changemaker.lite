import { useState, useEffect, RefObject } from 'react';

/**
 * Hook that tracks whether an element is visible in the viewport using IntersectionObserver.
 * Useful for lazy loading content only when it becomes visible.
 *
 * @param ref - React ref to the element to observe
 * @param options - IntersectionObserver options (root, rootMargin, threshold)
 * @returns boolean indicating if the element is currently intersecting
 *
 * @example
 * const containerRef = useRef<HTMLDivElement>(null);
 * const isVisible = useIntersectionObserver(containerRef, { rootMargin: '100px' });
 *
 * return (
 *   <div ref={containerRef}>
 *     {isVisible && <ExpensiveContent />}
 *   </div>
 * );
 */
export function useIntersectionObserver(
  ref: RefObject<Element>,
  options?: IntersectionObserverInit
): boolean {
  const [isIntersecting, setIsIntersecting] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    // Check if IntersectionObserver is supported
    if (typeof IntersectionObserver === 'undefined') {
      // Fallback: assume always visible
      setIsIntersecting(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsIntersecting(entry.isIntersecting);
      },
      {
        root: options?.root ?? null,
        rootMargin: options?.rootMargin ?? '0px',
        threshold: options?.threshold ?? 0,
      }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [ref, options?.root, options?.rootMargin, options?.threshold]);

  return isIntersecting;
}

/**
 * Hook that tracks visibility and stays true once element has been seen.
 * Useful for one-time lazy loading where you don't want to unload content.
 *
 * @param ref - React ref to the element to observe
 * @param options - IntersectionObserver options
 * @returns boolean that becomes true once element is first visible and stays true
 */
export function useHasBeenVisible(
  ref: RefObject<Element>,
  options?: IntersectionObserverInit
): boolean {
  const [hasBeenVisible, setHasBeenVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || hasBeenVisible) return;

    if (typeof IntersectionObserver === 'undefined') {
      setHasBeenVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setHasBeenVisible(true);
          observer.disconnect();
        }
      },
      {
        root: options?.root ?? null,
        rootMargin: options?.rootMargin ?? '0px',
        threshold: options?.threshold ?? 0,
      }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [ref, hasBeenVisible, options?.root, options?.rootMargin, options?.threshold]);

  return hasBeenVisible;
}
