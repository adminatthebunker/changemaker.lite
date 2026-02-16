import { useState, useCallback } from 'react';
import { useApi } from './useApi';
import { useDeviceId } from './useDeviceId';
import type { FinishResponse, UnlockedAchievement } from '../types';

interface RecordFinishResult {
  newAchievements: UnlockedAchievement[];
  mediaFinishCount?: number;
}

export function useFinish() {
  const { post } = useApi();
  const { deviceId } = useDeviceId();
  const [isLoading, setIsLoading] = useState(false);
  const [lastFinishTime, setLastFinishTime] = useState<number | null>(null);

  const recordFinish = useCallback(async (
    mediaId?: number,
    watchTimeSeconds?: number
  ): Promise<RecordFinishResult> => {
    if (isLoading) return { newAchievements: [] };

    setIsLoading(true);
    try {
      const result = await post<FinishResponse>('/api/dashboard/finish', {
        mediaId,
        sessionId: deviceId,
        watchTimeSeconds,
      });

      setLastFinishTime(Date.now());
      return {
        newAchievements: result.newAchievements || [],
        mediaFinishCount: result.mediaFinishCount,
      };
    } catch (err) {
      console.error('Failed to record finish:', err);
      return { newAchievements: [] };
    } finally {
      setIsLoading(false);
    }
  }, [post, deviceId, isLoading]);

  return {
    recordFinish,
    isLoading,
    lastFinishTime,
  };
}
