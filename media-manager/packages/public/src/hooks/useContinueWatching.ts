import { useState, useEffect, useCallback } from 'react';
import { useApi } from './useApi';
import type { ContinueWatchingItem, ContinueWatchingResponse } from '../types';

interface UseContinueWatchingResult {
  items: ContinueWatchingItem[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * Hook for fetching videos the user has partially watched.
 * Returns videos with 10-90% progress, ordered by most recently watched.
 */
export function useContinueWatching(limit = 10): UseContinueWatchingResult {
  const { get } = useApi();
  const [items, setItems] = useState<ContinueWatchingItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchContinueWatching = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await get<ContinueWatchingResponse>(
        `/api/public/continue-watching?limit=${limit}`
      );
      setItems(response.data);
    } catch (err) {
      console.error('Failed to fetch continue watching:', err);
      setError('Failed to load continue watching');
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  }, [get, limit]);

  useEffect(() => {
    fetchContinueWatching();
  }, [fetchContinueWatching]);

  return {
    items,
    isLoading,
    error,
    refresh: fetchContinueWatching,
  };
}
