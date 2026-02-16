import { useState, useEffect, Dispatch, SetStateAction } from 'react';

/**
 * Hook that syncs state with localStorage
 *
 * @param key - The localStorage key to use
 * @param defaultValue - Default value if nothing is stored
 * @returns Tuple of [value, setValue] like useState
 *
 * @example
 * const [viewMode, setViewMode] = useLocalStorageState<'grid' | 'compact'>('library-view-mode', 'grid');
 */
export function useLocalStorageState<T>(
  key: string,
  defaultValue: T
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored === null) {
        return defaultValue;
      }
      // For simple string values, return as-is
      // For complex types, parse JSON
      if (typeof defaultValue === 'string') {
        return stored as unknown as T;
      }
      return JSON.parse(stored) as T;
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    try {
      // For simple string values, store as-is
      // For complex types, stringify
      if (typeof value === 'string') {
        localStorage.setItem(key, value);
      } else {
        localStorage.setItem(key, JSON.stringify(value));
      }
    } catch {
      // Ignore storage errors (e.g., quota exceeded)
    }
  }, [key, value]);

  return [value, setValue];
}
