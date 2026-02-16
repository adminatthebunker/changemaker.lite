import { useState, useEffect, useCallback } from 'react';
import { useApi } from './useApi';
import type { DashboardData, Achievement, UnlockedAchievement } from '../types';

export function useDashboard() {
  const { get, post } = useApi();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await get<DashboardData>('/api/dashboard/stats');
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [get]);

  const acknowledgeAchievements = useCallback(async (achievementIds: string[]) => {
    try {
      await post('/api/dashboard/achievements/acknowledge', { achievementIds });
      // Refresh data to clear notifications
      await fetchDashboard();
    } catch (err) {
      console.error('Failed to acknowledge achievements:', err);
    }
  }, [post, fetchDashboard]);

  const recalculateStats = useCallback(async () => {
    try {
      await post('/api/dashboard/recalculate', {});
      await fetchDashboard();
    } catch (err) {
      console.error('Failed to recalculate stats:', err);
    }
  }, [post, fetchDashboard]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  return {
    data,
    loading,
    error,
    refresh: fetchDashboard,
    acknowledgeAchievements,
    recalculateStats,
  };
}

export function useAchievements() {
  const { get } = useApi();
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [byCategory, setByCategory] = useState<Record<string, Achievement[]>>({});
  const [summary, setSummary] = useState({ unlocked: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAchievements = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await get<{
        achievements: Achievement[];
        byCategory: Record<string, Achievement[]>;
        summary: { unlocked: number; total: number };
      }>('/api/dashboard/achievements');
      setAchievements(result.achievements);
      setByCategory(result.byCategory);
      setSummary(result.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load achievements');
    } finally {
      setLoading(false);
    }
  }, [get]);

  useEffect(() => {
    fetchAchievements();
  }, [fetchAchievements]);

  return {
    achievements,
    byCategory,
    summary,
    loading,
    error,
    refresh: fetchAchievements,
  };
}

export function useRecentAchievements() {
  const { get, post } = useApi();
  const [achievements, setAchievements] = useState<UnlockedAchievement[]>([]);

  const fetchRecent = useCallback(async () => {
    try {
      const result = await get<{ achievements: UnlockedAchievement[] }>('/api/dashboard/achievements/recent');
      setAchievements(result.achievements);
    } catch (err) {
      console.error('Failed to fetch recent achievements:', err);
    }
  }, [get]);

  const acknowledge = useCallback(async (id: string) => {
    // Always remove from state first to prevent infinite loops
    setAchievements(prev => prev.filter(a => a.id !== id));
    try {
      await post(`/api/dashboard/achievements/${id}/acknowledge`, {});
    } catch (err) {
      console.error('Failed to acknowledge achievement:', err);
    }
  }, [post]);

  useEffect(() => {
    fetchRecent();
  }, [fetchRecent]);

  return {
    achievements,
    acknowledge,
    refresh: fetchRecent,
  };
}
