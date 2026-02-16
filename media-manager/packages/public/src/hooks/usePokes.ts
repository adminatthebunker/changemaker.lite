import { useState, useCallback, useEffect } from 'react';
import { useApi } from './useApi';
import { Poke, PokesResponse } from '../types';

export function usePokes() {
  const { get, post } = useApi();
  const [pokes, setPokes] = useState<Poke[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  const fetchPokes = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await get<PokesResponse>('/api/friends/pokes');
      setPokes(response.data);
      setUnreadCount(response.data.filter(p => !p.isRead).length);
    } catch (err) {
      console.error('Failed to fetch pokes:', err);
    } finally {
      setIsLoading(false);
    }
  }, [get]);

  const sendPoke = useCallback(async (friendId: number): Promise<{ success: boolean; error?: string }> => {
    try {
      await post<{ success: boolean }>(`/api/friends/poke/${friendId}`);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to poke'
      };
    }
  }, [post]);

  const markPokeAsRead = useCallback(async (pokeId: number): Promise<boolean> => {
    try {
      await post<{ success: boolean }>(`/api/friends/pokes/${pokeId}/read`);
      setPokes(prev => prev.map(p => p.id === pokeId ? { ...p, isRead: true } : p));
      setUnreadCount(prev => Math.max(0, prev - 1));
      return true;
    } catch (err) {
      console.error('Failed to mark poke as read:', err);
      return false;
    }
  }, [post]);

  const markAllPokesAsRead = useCallback(async (): Promise<boolean> => {
    try {
      await post<{ success: boolean }>('/api/friends/pokes/read-all');
      setPokes(prev => prev.map(p => ({ ...p, isRead: true })));
      setUnreadCount(0);
      return true;
    } catch (err) {
      console.error('Failed to mark all pokes as read:', err);
      return false;
    }
  }, [post]);

  // Add a new poke from SSE event
  const addPoke = useCallback((poke: Poke) => {
    setPokes(prev => [poke, ...prev]);
    setUnreadCount(prev => prev + 1);
  }, []);

  useEffect(() => {
    fetchPokes();
  }, [fetchPokes]);

  return {
    pokes,
    unreadCount,
    isLoading,
    fetchPokes,
    sendPoke,
    markPokeAsRead,
    markAllPokesAsRead,
    addPoke,
  };
}
