import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from './useApi';
import type {
  PrivacySettings,
  CloseFriend,
  PrivacySettingsResponse,
  UpdatePrivacySettingsResponse,
  CloseFriendsResponse,
} from '../types';

interface UsePrivacySettingsReturn {
  // Privacy settings
  settings: PrivacySettings | null;
  isLoading: boolean;
  error: string | null;
  updateSettings: (updates: Partial<PrivacySettings>) => Promise<void>;
  refreshSettings: () => Promise<void>;

  // Close friends
  closeFriends: CloseFriend[];
  isLoadingCloseFriends: boolean;
  addCloseFriend: (friendId: number) => Promise<boolean>;
  removeCloseFriend: (friendId: number) => Promise<boolean>;
  isCloseFriend: (friendId: number) => boolean;
  refreshCloseFriends: () => Promise<void>;
}

const DEFAULT_SETTINGS: PrivacySettings = {
  showOnlineStatus: true,
  showCurrentlyWatching: true,
  showInFriendActivity: true,
  anonymizePublicComments: false,
  hidePublicReactions: false,
  hidePublicFinishes: false,
  allowFriendRequests: true,
  closeFriendsOnlyWatching: false,
};

export function usePrivacySettings(): UsePrivacySettingsReturn {
  const { user } = useAuth();
  const { get, put, post, del } = useApi();
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [closeFriends, setCloseFriends] = useState<CloseFriend[]>([]);
  const [isLoadingCloseFriends, setIsLoadingCloseFriends] = useState(false);

  // Fetch privacy settings
  const fetchSettings = useCallback(async () => {
    if (!user) {
      setSettings(DEFAULT_SETTINGS);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const data = await get<PrivacySettingsResponse>('/api/friends/privacy');
      setSettings(data.data);
    } catch (err) {
      console.error('Error fetching privacy settings:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
      setSettings(DEFAULT_SETTINGS);
    } finally {
      setIsLoading(false);
    }
  }, [user, get]);

  // Fetch close friends
  const fetchCloseFriends = useCallback(async () => {
    if (!user) {
      setCloseFriends([]);
      return;
    }

    setIsLoadingCloseFriends(true);

    try {
      const data = await get<CloseFriendsResponse>('/api/friends/close');
      setCloseFriends(data.data);
    } catch (err) {
      console.error('Error fetching close friends:', err);
      setCloseFriends([]);
    } finally {
      setIsLoadingCloseFriends(false);
    }
  }, [user, get]);

  // Update settings
  const updateSettings = useCallback(
    async (updates: Partial<PrivacySettings>) => {
      if (!user) {
        throw new Error('Not authenticated');
      }

      setError(null);

      try {
        const data = await put<UpdatePrivacySettingsResponse>('/api/friends/privacy', updates);
        setSettings(data.data);
      } catch (err) {
        console.error('Error updating privacy settings:', err);
        setError(err instanceof Error ? err.message : 'Unknown error');
        throw err;
      }
    },
    [user, put]
  );

  // Add close friend
  const addCloseFriend = useCallback(
    async (friendId: number): Promise<boolean> => {
      if (!user) {
        return false;
      }

      try {
        await post<{ success: boolean }>(`/api/friends/close/${friendId}`);
        await fetchCloseFriends();
        return true;
      } catch (err) {
        console.error('Error adding close friend:', err);
        return false;
      }
    },
    [user, post, fetchCloseFriends]
  );

  // Remove close friend
  const removeCloseFriend = useCallback(
    async (friendId: number): Promise<boolean> => {
      if (!user) {
        return false;
      }

      try {
        await del<{ success: boolean }>(`/api/friends/close/${friendId}`);
        await fetchCloseFriends();
        return true;
      } catch (err) {
        console.error('Error removing close friend:', err);
        return false;
      }
    },
    [user, del, fetchCloseFriends]
  );

  // Check if a user is a close friend
  const isCloseFriend = useCallback(
    (friendId: number): boolean => {
      return closeFriends.some((cf) => cf.closeFriendId === friendId);
    },
    [closeFriends]
  );

  // Initial fetch
  useEffect(() => {
    if (user) {
      fetchSettings();
      fetchCloseFriends();
    } else {
      setSettings(null);
      setCloseFriends([]);
    }
  }, [user, fetchSettings, fetchCloseFriends]);

  return {
    settings,
    isLoading,
    error,
    updateSettings,
    refreshSettings: fetchSettings,
    closeFriends,
    isLoadingCloseFriends,
    addCloseFriend,
    removeCloseFriend,
    isCloseFriend,
    refreshCloseFriends: fetchCloseFriends,
  };
}
