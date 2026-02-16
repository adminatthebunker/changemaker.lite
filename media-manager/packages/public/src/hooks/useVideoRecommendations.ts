import { useState, useCallback, useEffect } from 'react';
import { useApi } from './useApi';
import {
  VideoRecommendation,
  VideoRecommendationsResponse,
  VideoRecommendationCountResponse,
  SendVideoRecommendationResponse,
} from '../types';

export function useVideoRecommendations() {
  const { get, post, del } = useApi();
  const [recommendations, setRecommendations] = useState<VideoRecommendation[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchRecommendations = useCallback(async (unreadOnly = false) => {
    setIsLoading(true);
    setError(null);
    try {
      const params = unreadOnly ? '?unreadOnly=true' : '';
      const response = await get<VideoRecommendationsResponse>(`/api/friends/recommendations${params}`);
      setRecommendations(response.data);
      setUnreadCount(response.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch recommendations');
    } finally {
      setIsLoading(false);
    }
  }, [get]);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const response = await get<VideoRecommendationCountResponse>('/api/friends/recommendations/count');
      setUnreadCount(response.unreadCount);
    } catch (err) {
      console.error('Failed to fetch unread count:', err);
    }
  }, [get]);

  const sendRecommendation = useCallback(async (
    friendId: number,
    mediaId: number,
    message?: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      await post<SendVideoRecommendationResponse>('/api/friends/recommend', {
        friendId,
        mediaId,
        message,
      });
      return { success: true };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to send recommendation';
      return { success: false, error: errorMessage };
    }
  }, [post]);

  const markAsRead = useCallback(async (recommendationId: number): Promise<boolean> => {
    try {
      await post<{ success: boolean }>(`/api/friends/recommendations/${recommendationId}/read`);
      setRecommendations(prev =>
        prev.map(r => r.id === recommendationId ? { ...r, isRead: true } : r)
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
      return true;
    } catch (err) {
      console.error('Failed to mark as read:', err);
      return false;
    }
  }, [post]);

  const markAllAsRead = useCallback(async (): Promise<boolean> => {
    try {
      await post<{ success: boolean }>('/api/friends/recommendations/read-all');
      setRecommendations(prev => prev.map(r => ({ ...r, isRead: true })));
      setUnreadCount(0);
      return true;
    } catch (err) {
      console.error('Failed to mark all as read:', err);
      return false;
    }
  }, [post]);

  const deleteRecommendation = useCallback(async (recommendationId: number): Promise<boolean> => {
    try {
      await del<{ success: boolean }>(`/api/friends/recommendations/${recommendationId}`);
      const deletedRec = recommendations.find(r => r.id === recommendationId);
      setRecommendations(prev => prev.filter(r => r.id !== recommendationId));
      if (deletedRec && !deletedRec.isRead) {
        setUnreadCount(prev => Math.max(0, prev - 1));
      }
      return true;
    } catch (err) {
      console.error('Failed to delete recommendation:', err);
      return false;
    }
  }, [del, recommendations]);

  // Fetch unread count on mount
  useEffect(() => {
    fetchUnreadCount();
  }, [fetchUnreadCount]);

  return {
    recommendations,
    unreadCount,
    isLoading,
    error,
    fetchRecommendations,
    fetchUnreadCount,
    sendRecommendation,
    markAsRead,
    markAllAsRead,
    deleteRecommendation,
  };
}
