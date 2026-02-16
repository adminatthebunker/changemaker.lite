import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  ReactNode,
} from 'react';
import { useSFWMode } from './SFWContext';

// Navigation modes
type NavigationMode = 'normal' | 'search' | 'expanded';

// Callback types for actions
export interface KeyboardNavigationCallbacks {
  onPlay?: (index: number) => void;
  onAddToPlaylist?: (index: number) => void;
  onUpvote?: (index: number) => void;
  onOpenInNewTab?: (index: number) => void;
  onCycleSort?: () => void;
  onToggleGridSize?: () => void;
  onToggleFilterPanel?: () => void;
  onCloseExpanded?: () => void;
  getMediaUrl?: (index: number) => string | null;
}

interface KeyboardNavigationContextType {
  // State
  mode: NavigationMode;
  focusedIndex: number;
  isHelpVisible: boolean;
  commandBuffer: string;

  // Actions
  setMode: (mode: NavigationMode) => void;
  setFocusedIndex: (index: number) => void;
  setTotalItems: (count: number) => void;
  setColumns: (count: number) => void;
  setIsHelpVisible: (visible: boolean) => void;
  registerCallbacks: (callbacks: KeyboardNavigationCallbacks) => void;
  registerSearchInputRef: (ref: HTMLInputElement | null) => void;

  // Focus management
  moveFocus: (direction: 'up' | 'down' | 'left' | 'right') => void;
  jumpToFirst: () => void;
  jumpToLast: () => void;
  moveBy: (count: number) => void;

  // Item type checking (to skip ads during navigation)
  registerItemTypeChecker: (checker: (index: number) => 'media' | 'ad') => void;
}

const KeyboardNavigationContext = createContext<KeyboardNavigationContextType | null>(null);

// Double-tap escape threshold in ms
const DOUBLE_TAP_THRESHOLD = 400;
// Command buffer timeout
const COMMAND_BUFFER_TIMEOUT = 500;
// Boss key URL
const BOSS_KEY_URL = 'https://www.theweathernetwork.com';

export function KeyboardNavigationProvider({ children }: { children: ReactNode }) {
  // Core state
  const [mode, setMode] = useState<NavigationMode>('normal');
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [totalItems, setTotalItems] = useState(0);
  const [columns, setColumns] = useState(4);
  const [isHelpVisible, setIsHelpVisible] = useState(false);
  const [commandBuffer, setCommandBuffer] = useState('');

  // Refs for callbacks and inputs
  const callbacksRef = useRef<KeyboardNavigationCallbacks>({});
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const itemTypeCheckerRef = useRef<(index: number) => 'media' | 'ad'>(() => 'media');
  const lastEscapeTimeRef = useRef(0);
  const commandBufferTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Get SFW mode context for escape key handling
  const { sfwMode, setSfwMode } = useSFWMode();

  // Register callbacks from MediaGrid
  const registerCallbacks = useCallback((callbacks: KeyboardNavigationCallbacks) => {
    callbacksRef.current = callbacks;
  }, []);

  // Register search input ref for / key focus
  const registerSearchInputRef = useCallback((ref: HTMLInputElement | null) => {
    searchInputRef.current = ref;
  }, []);

  // Register item type checker to skip ads
  const registerItemTypeChecker = useCallback((checker: (index: number) => 'media' | 'ad') => {
    itemTypeCheckerRef.current = checker;
  }, []);

  // Find next valid media index (skipping ads)
  const findNextMediaIndex = useCallback((startIndex: number, direction: 1 | -1): number => {
    let index = startIndex;
    const maxIterations = totalItems; // Prevent infinite loops
    let iterations = 0;

    while (iterations < maxIterations) {
      index = index + direction;

      // Handle boundaries
      if (index < 0) return 0;
      if (index >= totalItems) return totalItems - 1;

      // Check if it's a media item
      if (itemTypeCheckerRef.current(index) === 'media') {
        return index;
      }

      iterations++;
    }

    return startIndex;
  }, [totalItems]);

  // Movement functions
  const moveFocus = useCallback((direction: 'up' | 'down' | 'left' | 'right') => {
    setFocusedIndex(current => {
      let newIndex = current;

      switch (direction) {
        case 'up':
          newIndex = Math.max(0, current - columns);
          break;
        case 'down':
          newIndex = Math.min(totalItems - 1, current + columns);
          break;
        case 'left':
          // Don't wrap at row start
          if (current % columns > 0) {
            newIndex = current - 1;
          }
          break;
        case 'right':
          // Don't wrap at row end
          if (current % columns < columns - 1 && current < totalItems - 1) {
            newIndex = current + 1;
          }
          break;
      }

      // Skip ads if moving to an ad
      if (newIndex !== current && itemTypeCheckerRef.current(newIndex) === 'ad') {
        const directionNum = direction === 'up' || direction === 'left' ? -1 : 1;
        newIndex = findNextMediaIndex(newIndex, directionNum);
      }

      return newIndex;
    });
  }, [columns, totalItems, findNextMediaIndex]);

  const jumpToFirst = useCallback(() => {
    let index = 0;
    // Skip initial ads
    while (index < totalItems && itemTypeCheckerRef.current(index) === 'ad') {
      index++;
    }
    setFocusedIndex(index);
  }, [totalItems]);

  const jumpToLast = useCallback(() => {
    let index = totalItems - 1;
    // Skip trailing ads
    while (index >= 0 && itemTypeCheckerRef.current(index) === 'ad') {
      index--;
    }
    setFocusedIndex(Math.max(0, index));
  }, [totalItems]);

  const moveBy = useCallback((count: number) => {
    setFocusedIndex(current => {
      const direction = count > 0 ? 1 : -1;
      let newIndex = current;
      let remaining = Math.abs(count);

      while (remaining > 0 && newIndex >= 0 && newIndex < totalItems) {
        newIndex = findNextMediaIndex(newIndex, direction);
        remaining--;
      }

      return Math.max(0, Math.min(totalItems - 1, newIndex));
    });
  }, [totalItems, findNextMediaIndex]);

  // Handle escape key with double-tap detection and context-aware behavior
  const handleEscape = useCallback(() => {
    const now = Date.now();

    // Double-tap detection - always takes priority (boss key)
    if (now - lastEscapeTimeRef.current < DOUBLE_TAP_THRESHOLD) {
      window.location.href = BOSS_KEY_URL;
      return;
    }
    lastEscapeTimeRef.current = now;

    // Single escape - context-aware behavior
    if (isHelpVisible) {
      setIsHelpVisible(false);
    } else if (mode === 'search') {
      searchInputRef.current?.blur();
      setMode('normal');
    } else if (mode === 'expanded') {
      callbacksRef.current.onCloseExpanded?.();
      setMode('normal');
    } else {
      // Normal mode with nothing open - enable SFW mode
      if (!sfwMode) {
        setSfwMode(true);
      }
    }
  }, [isHelpVisible, mode, sfwMode, setSfwMode]);

  // Process command buffer for vim commands (gg, G, number prefixes)
  const processCommandBuffer = useCallback((buffer: string): boolean => {
    // Check for gg (jump to first)
    if (buffer === 'gg') {
      jumpToFirst();
      return true;
    }

    // Check for number + motion (e.g., 5j)
    const numberMatch = buffer.match(/^(\d+)([jk])$/);
    if (numberMatch) {
      const count = parseInt(numberMatch[1], 10);
      const motion = numberMatch[2];
      if (motion === 'j') {
        moveBy(count * columns);
      } else if (motion === 'k') {
        moveBy(-count * columns);
      }
      return true;
    }

    return false;
  }, [jumpToFirst, moveBy, columns]);

  // Main keyboard handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInInput =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable;

      // Escape always works (for boss key double-tap)
      if (e.key === 'Escape') {
        e.preventDefault();
        handleEscape();
        return;
      }

      // Don't process other keys when in input (except for special cases)
      if (isInInput) {
        return;
      }

      // Help toggle with ?
      if (e.key === '?') {
        e.preventDefault();
        setIsHelpVisible(prev => !prev);
        return;
      }

      // If help is visible, only ? and Escape work
      if (isHelpVisible) {
        return;
      }

      // Expanded mode - let the existing keyboard shortcuts hook handle it
      if (mode === 'expanded') {
        return;
      }

      // Normal mode navigation and commands
      if (mode === 'normal') {
        // Clear command buffer timeout
        if (commandBufferTimeoutRef.current) {
          clearTimeout(commandBufferTimeoutRef.current);
        }

        // Handle vim-style navigation
        switch (e.key) {
          case 'h':
            e.preventDefault();
            moveFocus('left');
            setCommandBuffer('');
            return;
          case 'j':
            e.preventDefault();
            // Check for number prefix in buffer
            if (commandBuffer && /^\d+$/.test(commandBuffer)) {
              const newBuffer = commandBuffer + 'j';
              if (processCommandBuffer(newBuffer)) {
                setCommandBuffer('');
                return;
              }
            }
            moveFocus('down');
            setCommandBuffer('');
            return;
          case 'k':
            e.preventDefault();
            // Check for number prefix in buffer
            if (commandBuffer && /^\d+$/.test(commandBuffer)) {
              const newBuffer = commandBuffer + 'k';
              if (processCommandBuffer(newBuffer)) {
                setCommandBuffer('');
                return;
              }
            }
            moveFocus('up');
            setCommandBuffer('');
            return;
          case 'l':
            e.preventDefault();
            moveFocus('right');
            setCommandBuffer('');
            return;
          case 'g':
            e.preventDefault();
            const newBuffer = commandBuffer + 'g';
            if (processCommandBuffer(newBuffer)) {
              setCommandBuffer('');
            } else {
              setCommandBuffer(newBuffer);
              // Set timeout to clear buffer
              commandBufferTimeoutRef.current = setTimeout(() => {
                setCommandBuffer('');
              }, COMMAND_BUFFER_TIMEOUT);
            }
            return;
          case 'G':
            e.preventDefault();
            jumpToLast();
            setCommandBuffer('');
            return;
        }

        // Number keys for count prefix
        if (/^[0-9]$/.test(e.key)) {
          e.preventDefault();
          setCommandBuffer(prev => prev + e.key);
          commandBufferTimeoutRef.current = setTimeout(() => {
            setCommandBuffer('');
          }, COMMAND_BUFFER_TIMEOUT);
          return;
        }

        // Action shortcuts
        switch (e.key) {
          case 'Enter':
          case ' ':
            e.preventDefault();
            callbacksRef.current.onPlay?.(focusedIndex);
            setMode('expanded');
            return;
          case '/':
            e.preventDefault();
            searchInputRef.current?.focus();
            setMode('search');
            return;
          case 'f':
            e.preventDefault();
            callbacksRef.current.onToggleFilterPanel?.();
            return;
          case 's':
            e.preventDefault();
            callbacksRef.current.onCycleSort?.();
            return;
          case 'c':
            e.preventDefault();
            callbacksRef.current.onToggleGridSize?.();
            return;
          case 'a':
            e.preventDefault();
            callbacksRef.current.onAddToPlaylist?.(focusedIndex);
            return;
          case 'u':
            e.preventDefault();
            callbacksRef.current.onUpvote?.(focusedIndex);
            return;
          case 'o':
            e.preventDefault();
            const url = callbacksRef.current.getMediaUrl?.(focusedIndex);
            if (url) {
              window.open(url, '_blank');
            }
            return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    mode,
    focusedIndex,
    isHelpVisible,
    commandBuffer,
    handleEscape,
    moveFocus,
    jumpToFirst,
    jumpToLast,
    processCommandBuffer,
  ]);

  // Listen for search input blur to return to normal mode
  useEffect(() => {
    const input = searchInputRef.current;
    if (!input) return;

    const handleBlur = () => {
      if (mode === 'search') {
        setMode('normal');
      }
    };

    input.addEventListener('blur', handleBlur);
    return () => input.removeEventListener('blur', handleBlur);
  }, [mode]);

  // Memoize context value
  const value = useMemo(() => ({
    mode,
    focusedIndex,
    isHelpVisible,
    commandBuffer,
    setMode,
    setFocusedIndex,
    setTotalItems,
    setColumns,
    setIsHelpVisible,
    registerCallbacks,
    registerSearchInputRef,
    moveFocus,
    jumpToFirst,
    jumpToLast,
    moveBy,
    registerItemTypeChecker,
  }), [
    mode,
    focusedIndex,
    isHelpVisible,
    commandBuffer,
    moveFocus,
    jumpToFirst,
    jumpToLast,
    moveBy,
    registerCallbacks,
    registerSearchInputRef,
    registerItemTypeChecker,
  ]);

  return (
    <KeyboardNavigationContext.Provider value={value}>
      {children}
    </KeyboardNavigationContext.Provider>
  );
}

export function useKeyboardNavigation() {
  const context = useContext(KeyboardNavigationContext);
  if (!context) {
    throw new Error('useKeyboardNavigation must be used within a KeyboardNavigationProvider');
  }
  return context;
}
