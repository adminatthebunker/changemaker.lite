import { useEffect, RefObject } from 'react';

/**
 * Hook to detect clicks outside of one or more elements and trigger handlers
 *
 * @param refs - Array of refs to monitor for outside clicks
 * @param handlers - Array of handler functions to call when clicking outside respective refs
 *
 * @example
 * const dropdownRef = useRef<HTMLDivElement>(null);
 * const [isOpen, setIsOpen] = useState(false);
 * useClickOutside([dropdownRef], [() => setIsOpen(false)]);
 */
export function useClickOutside(
  refs: RefObject<HTMLElement | null>[],
  handlers: (() => void)[]
): void {
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      refs.forEach((ref, index) => {
        if (ref.current && !ref.current.contains(event.target as Node)) {
          handlers[index]?.();
        }
      });
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [refs, handlers]);
}
