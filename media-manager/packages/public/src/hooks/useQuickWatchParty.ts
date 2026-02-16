import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from './useApi';
import type { QuickStartWatchPartyResponse } from '../types';

interface QuickStartOptions {
  mediaId: number;
  friendIds?: number[];
  maxParticipants?: number;
  allowChat?: boolean;
  navigateToParty?: boolean;
}

interface UseQuickWatchPartyReturn {
  quickStart: (options: QuickStartOptions) => Promise<QuickStartWatchPartyResponse | null>;
  isLoading: boolean;
  error: string | null;
}

/**
 * Hook for quick-starting a watch party with optional friend invites.
 * Creates a party and sends invites in a single API call.
 */
export function useQuickWatchParty(): UseQuickWatchPartyReturn {
  const { post } = useApi();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quickStart = useCallback(async (options: QuickStartOptions): Promise<QuickStartWatchPartyResponse | null> => {
    const { mediaId, friendIds = [], maxParticipants, allowChat, navigateToParty = true } = options;

    setIsLoading(true);
    setError(null);

    try {
      const response = await post<QuickStartWatchPartyResponse>('/api/watch-party/quick-start', {
        mediaId,
        friendIds,
        maxParticipants,
        allowChat,
      });

      // Navigate to the party room if requested
      if (navigateToParty && response.party) {
        navigate(`/watch-party/${response.party.id}`);
      }

      return response;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start watch party';
      setError(message);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [post, navigate]);

  return {
    quickStart,
    isLoading,
    error,
  };
}
