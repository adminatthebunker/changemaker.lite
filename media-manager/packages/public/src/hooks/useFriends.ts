import { useState, useCallback, useEffect } from 'react';
import { useApi } from './useApi';
import {
  Friend,
  FriendRequest,
  UserSearchResult,
  BlockedUser,
  FriendsResponse,
  FriendRequestsResponse,
  UserSearchResponse,
  BlockedUsersResponse,
  FriendProfile,
  PlaylistSummary,
  GalleryImage,
  FriendActivityItem,
  FriendActivityResponse,
} from '../types';

export function useFriends() {
  const { get, post, del } = useApi();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchFriends = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await get<FriendsResponse>('/api/friends');
      setFriends(response.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch friends');
    } finally {
      setIsLoading(false);
    }
  }, [get]);

  const fetchIncomingRequests = useCallback(async () => {
    try {
      const response = await get<FriendRequestsResponse>('/api/friends/requests/incoming');
      setIncomingRequests(response.data);
    } catch (err) {
      console.error('Failed to fetch incoming requests:', err);
    }
  }, [get]);

  const fetchOutgoingRequests = useCallback(async () => {
    try {
      const response = await get<FriendRequestsResponse>('/api/friends/requests/outgoing');
      setOutgoingRequests(response.data);
    } catch (err) {
      console.error('Failed to fetch outgoing requests:', err);
    }
  }, [get]);

  const fetchBlockedUsers = useCallback(async () => {
    try {
      const response = await get<BlockedUsersResponse>('/api/friends/blocked');
      setBlockedUsers(response.data);
    } catch (err) {
      console.error('Failed to fetch blocked users:', err);
    }
  }, [get]);

  const searchUsers = useCallback(async (query: string): Promise<UserSearchResult[]> => {
    if (query.length < 2) return [];
    try {
      const response = await get<UserSearchResponse>(`/api/friends/search?q=${encodeURIComponent(query)}`);
      return response.data;
    } catch (err) {
      console.error('Failed to search users:', err);
      return [];
    }
  }, [get]);

  const sendFriendRequest = useCallback(async (userId: number): Promise<boolean> => {
    try {
      await post<{ success: boolean }>('/api/friends/request', { userId });
      await fetchOutgoingRequests();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send friend request');
      return false;
    }
  }, [post, fetchOutgoingRequests]);

  const acceptRequest = useCallback(async (requestId: number): Promise<boolean> => {
    try {
      await post<{ success: boolean }>(`/api/friends/accept/${requestId}`);
      await Promise.all([fetchFriends(), fetchIncomingRequests()]);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept request');
      return false;
    }
  }, [post, fetchFriends, fetchIncomingRequests]);

  const declineRequest = useCallback(async (requestId: number): Promise<boolean> => {
    try {
      await post<{ success: boolean }>(`/api/friends/decline/${requestId}`);
      await fetchIncomingRequests();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to decline request');
      return false;
    }
  }, [post, fetchIncomingRequests]);

  const cancelRequest = useCallback(async (requestId: number): Promise<boolean> => {
    try {
      await del<{ success: boolean }>(`/api/friends/requests/${requestId}`);
      await fetchOutgoingRequests();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel request');
      return false;
    }
  }, [del, fetchOutgoingRequests]);

  const removeFriend = useCallback(async (friendId: number): Promise<boolean> => {
    try {
      await del<{ success: boolean }>(`/api/friends/${friendId}`);
      setFriends(prev => prev.filter(f => f.id !== friendId));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove friend');
      return false;
    }
  }, [del]);

  const blockUser = useCallback(async (userId: number): Promise<boolean> => {
    try {
      await post<{ success: boolean }>('/api/friends/block', { userId });
      await Promise.all([fetchFriends(), fetchBlockedUsers()]);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to block user');
      return false;
    }
  }, [post, fetchFriends, fetchBlockedUsers]);

  const unblockUser = useCallback(async (userId: number): Promise<boolean> => {
    try {
      await del<{ success: boolean }>(`/api/friends/block/${userId}`);
      setBlockedUsers(prev => prev.filter(b => b.userId !== userId));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unblock user');
      return false;
    }
  }, [del]);

  const getFriendProfile = useCallback(async (friendId: number): Promise<FriendProfile | null> => {
    try {
      return await get<FriendProfile>(`/api/friends/${friendId}/stats`);
    } catch (err) {
      console.error('Failed to get friend profile:', err);
      return null;
    }
  }, [get]);

  const getFriendPlaylists = useCallback(async (friendId: number): Promise<PlaylistSummary[]> => {
    try {
      const response = await get<{ data: PlaylistSummary[] }>(`/api/friends/${friendId}/playlists`);
      return response.data;
    } catch (err) {
      console.error('Failed to get friend playlists:', err);
      return [];
    }
  }, [get]);

  const getFriendGallery = useCallback(async (friendId: number): Promise<GalleryImage[]> => {
    try {
      const response = await get<{ data: GalleryImage[] }>(`/api/friends/${friendId}/gallery`);
      return response.data;
    } catch (err) {
      console.error('Failed to get friend gallery:', err);
      return [];
    }
  }, [get]);

  const getFriendActivity = useCallback(async (friendId: number, limit: number = 30): Promise<FriendActivityItem[]> => {
    try {
      const response = await get<FriendActivityResponse>(`/api/friends/${friendId}/activity?limit=${limit}`);
      return response.data;
    } catch (err) {
      console.error('Failed to get friend activity:', err);
      return [];
    }
  }, [get]);

  // Initial fetch
  useEffect(() => {
    fetchFriends();
    fetchIncomingRequests();
    fetchOutgoingRequests();
    fetchBlockedUsers();
  }, [fetchFriends, fetchIncomingRequests, fetchOutgoingRequests, fetchBlockedUsers]);

  return {
    friends,
    incomingRequests,
    outgoingRequests,
    blockedUsers,
    isLoading,
    error,
    setError,
    fetchFriends,
    fetchIncomingRequests,
    fetchOutgoingRequests,
    searchUsers,
    sendFriendRequest,
    acceptRequest,
    declineRequest,
    cancelRequest,
    removeFriend,
    blockUser,
    unblockUser,
    getFriendProfile,
    getFriendPlaylists,
    getFriendGallery,
    getFriendActivity,
    requestCount: incomingRequests.length,
  };
}
