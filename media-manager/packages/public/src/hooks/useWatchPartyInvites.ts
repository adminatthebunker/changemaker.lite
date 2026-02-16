import { useState, useEffect, useCallback } from 'react';
import { useApi } from './useApi';
import type {
  WatchPartyInvite,
  WatchPartyInvitesResponse,
  SendInviteResponse,
  AcceptInviteResponse,
} from '../types';

interface UseWatchPartyInvitesReturn {
  // State
  invites: WatchPartyInvite[];
  isLoading: boolean;
  error: string | null;

  // Actions
  fetchInvites: () => Promise<void>;
  acceptInvite: (inviteId: number) => Promise<{ success: boolean; partyId?: number; error?: string }>;
  declineInvite: (inviteId: number) => Promise<{ success: boolean; error?: string }>;
  sendInvites: (partyId: number, friendIds: number[]) => Promise<SendInviteResponse | null>;

  // Add invite from SSE event
  addInviteFromEvent: (invite: WatchPartyInvite) => void;
  removeInvite: (inviteId: number) => void;
}

export function useWatchPartyInvites(): UseWatchPartyInvitesReturn {
  const { get, post } = useApi();
  const [invites, setInvites] = useState<WatchPartyInvite[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch pending invites
  const fetchInvites = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await get<WatchPartyInvitesResponse>('/api/watch-party/invites');
      setInvites(response.data || []);
    } catch (err) {
      console.error('Failed to fetch watch party invites:', err);
      setError(err instanceof Error ? err.message : 'Failed to load invites');
    } finally {
      setIsLoading(false);
    }
  }, [get]);

  // Accept an invite
  const acceptInvite = useCallback(async (inviteId: number): Promise<{ success: boolean; partyId?: number; error?: string }> => {
    try {
      const response = await post<AcceptInviteResponse>(`/api/watch-party/invites/${inviteId}/accept`, {});
      // Remove from local state
      setInvites(prev => prev.filter(inv => inv.id !== inviteId));
      return { success: true, partyId: response.partyId };
    } catch (err) {
      console.error('Failed to accept invite:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to accept invite';
      return { success: false, error: errorMessage };
    }
  }, [post]);

  // Decline an invite
  const declineInvite = useCallback(async (inviteId: number): Promise<{ success: boolean; error?: string }> => {
    try {
      await post(`/api/watch-party/invites/${inviteId}/decline`, {});
      // Remove from local state
      setInvites(prev => prev.filter(inv => inv.id !== inviteId));
      return { success: true };
    } catch (err) {
      console.error('Failed to decline invite:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to decline invite';
      return { success: false, error: errorMessage };
    }
  }, [post]);

  // Send invites to friends (for host)
  const sendInvites = useCallback(async (partyId: number, friendIds: number[]): Promise<SendInviteResponse | null> => {
    try {
      const response = await post<SendInviteResponse>(`/api/watch-party/${partyId}/invite`, { friendIds });
      return response;
    } catch (err) {
      console.error('Failed to send invites:', err);
      return null;
    }
  }, [post]);

  // Add invite from SSE event (for real-time updates)
  const addInviteFromEvent = useCallback((invite: WatchPartyInvite) => {
    setInvites(prev => {
      // Avoid duplicates
      if (prev.some(inv => inv.id === invite.id)) {
        return prev;
      }
      return [invite, ...prev];
    });
  }, []);

  // Remove invite by ID (for when user navigates away or party ends)
  const removeInvite = useCallback((inviteId: number) => {
    setInvites(prev => prev.filter(inv => inv.id !== inviteId));
  }, []);

  // Initial fetch on mount
  useEffect(() => {
    fetchInvites();
  }, [fetchInvites]);

  return {
    invites,
    isLoading,
    error,
    fetchInvites,
    acceptInvite,
    declineInvite,
    sendInvites,
    addInviteFromEvent,
    removeInvite,
  };
}
