import { useState, useEffect, useCallback } from 'react';
import { useApi } from './useApi';
import type { ChatThread, ChatThreadsResponse } from '../types';

export function useChats() {
  const { get, post } = useApi();
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchChats = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await get<ChatThreadsResponse>('/api/dashboard/chats');
      setThreads(result.threads);
      setTotalUnread(result.totalUnread);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chats');
    } finally {
      setLoading(false);
    }
  }, [get]);

  const markAsRead = useCallback(async (mediaId: number) => {
    try {
      await post(`/api/dashboard/chats/${mediaId}/read`, {});
      // Update local state to reflect the change
      setThreads(prev => prev.map(thread =>
        thread.mediaId === mediaId
          ? { ...thread, unreadCount: 0 }
          : thread
      ));
      // Recalculate total unread
      setTotalUnread(prev => {
        const thread = threads.find(t => t.mediaId === mediaId);
        return prev - (thread?.unreadCount || 0);
      });
    } catch (err) {
      console.error('Failed to mark thread as read:', err);
    }
  }, [post, threads]);

  useEffect(() => {
    fetchChats();
  }, [fetchChats]);

  return {
    threads,
    totalUnread,
    loading,
    error,
    refresh: fetchChats,
    markAsRead,
  };
}
