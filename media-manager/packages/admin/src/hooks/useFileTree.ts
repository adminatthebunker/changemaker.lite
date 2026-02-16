import { useState, useEffect, useCallback } from 'react';

/**
 * Hook for managing file tree UI state with localStorage persistence
 *
 * @param pageKey - Unique key for the page (e.g., 'library' or 'public-media')
 * @returns Object with visibility state, collapse state, expanded types, and control functions
 */
export function useFileTree(pageKey: string) {
  const visibleKey = `${pageKey}-tree-visible`;
  const collapsedKey = `${pageKey}-tree-collapsed`;
  const expandedKey = `${pageKey}-tree-expanded`;

  // Initialize visibility state from localStorage (default: hidden)
  const [isVisible, setIsVisible] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(visibleKey);
      return stored === 'true';
    } catch {
      return false;
    }
  });

  // Initialize collapsed state from localStorage
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(collapsedKey);
      return stored === 'true';
    } catch {
      return false;
    }
  });

  // Initialize expanded types from localStorage
  const [expandedTypes, setExpandedTypes] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(expandedKey);
      if (stored) {
        return new Set(JSON.parse(stored) as string[]);
      }
    } catch {
      // Ignore parse errors
    }
    return new Set<string>();
  });

  // Persist visibility state
  useEffect(() => {
    try {
      localStorage.setItem(visibleKey, String(isVisible));
    } catch {
      // Ignore storage errors
    }
  }, [visibleKey, isVisible]);

  // Persist collapsed state
  useEffect(() => {
    try {
      localStorage.setItem(collapsedKey, String(isCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [collapsedKey, isCollapsed]);

  // Persist expanded types
  useEffect(() => {
    try {
      localStorage.setItem(expandedKey, JSON.stringify(Array.from(expandedTypes)));
    } catch {
      // Ignore storage errors
    }
  }, [expandedKey, expandedTypes]);

  const setVisible = useCallback((visible: boolean) => {
    setIsVisible(visible);
  }, []);

  const toggleVisible = useCallback(() => {
    setIsVisible(prev => !prev);
  }, []);

  const setCollapsed = useCallback((collapsed: boolean) => {
    setIsCollapsed(collapsed);
  }, []);

  const toggleExpanded = useCallback((type: string) => {
    setExpandedTypes(prev => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  }, []);

  return {
    isVisible,
    isCollapsed,
    expandedTypes,
    setVisible,
    toggleVisible,
    setCollapsed,
    toggleExpanded,
  };
}
