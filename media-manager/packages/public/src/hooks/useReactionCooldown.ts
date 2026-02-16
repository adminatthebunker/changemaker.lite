import { useState, useEffect, useCallback, useRef } from 'react';
import { useApi } from './useApi';
import type { ReactionType, UserCooldownsResponse } from '../types';
import { COOLDOWN_SECONDS, REACTION_TYPES } from '../constants/reactions';

interface CooldownState {
  [key: string]: number; // reactionType -> cooldownEndsAt timestamp (ms)
}

interface UseReactionCooldownReturn {
  cooldowns: Map<ReactionType, number>; // reactionType -> remaining seconds
  startCooldown: (type: ReactionType) => void;
  canReact: (type: ReactionType) => boolean;
  getCountdown: (type: ReactionType) => number;
  isLoading: boolean;
}

function getStorageKey(mediaId: number): string {
  return `reaction_cooldowns_${mediaId}`;
}

export function useReactionCooldown(mediaId: number | null): UseReactionCooldownReturn {
  const { get } = useApi();
  const [cooldownState, setCooldownState] = useState<CooldownState>({});
  const [countdowns, setCountdowns] = useState<Map<ReactionType, number>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const intervalRef = useRef<number | null>(null);

  // Load cooldowns from localStorage and API on mount
  useEffect(() => {
    if (!mediaId) {
      setIsLoading(false);
      return;
    }

    const loadCooldowns = async () => {
      setIsLoading(true);

      // First load from localStorage
      try {
        const stored = localStorage.getItem(getStorageKey(mediaId));
        if (stored) {
          const parsed: CooldownState = JSON.parse(stored);
          const now = Date.now();
          // Filter out expired cooldowns
          const validCooldowns: CooldownState = {};
          for (const [type, endsAt] of Object.entries(parsed)) {
            if (endsAt > now) {
              validCooldowns[type] = endsAt;
            }
          }
          setCooldownState(validCooldowns);
        }
      } catch (e) {
        console.error('Failed to load cooldowns from localStorage:', e);
      }

      // Then fetch from API (more authoritative)
      try {
        const response = await get<UserCooldownsResponse>(`/api/reactions/${mediaId}/user`);
        if (response.cooldowns && response.cooldowns.length > 0) {
          const apiCooldowns: CooldownState = {};
          for (const cooldown of response.cooldowns) {
            apiCooldowns[cooldown.reactionType] = new Date(cooldown.cooldownEndsAt).getTime();
          }
          setCooldownState(prev => ({ ...prev, ...apiCooldowns }));
          // Save to localStorage
          localStorage.setItem(getStorageKey(mediaId), JSON.stringify(apiCooldowns));
        }
      } catch (e) {
        // Ignore API errors - localStorage is fallback
        console.debug('Failed to fetch cooldowns from API:', e);
      }

      setIsLoading(false);
    };

    loadCooldowns();
  }, [mediaId, get]);

  // Update countdown values every second (only when there are active cooldowns)
  useEffect(() => {
    // Check if there are any active cooldowns
    const now = Date.now();
    const hasActiveCooldowns = Object.values(cooldownState).some(endsAt => endsAt > now);

    // If no active cooldowns, just set all to 0 and skip the interval
    if (!hasActiveCooldowns) {
      setCountdowns(new Map(REACTION_TYPES.map(t => [t, 0])));
      return;
    }

    const updateCountdowns = () => {
      const now = Date.now();
      const newCountdowns = new Map<ReactionType, number>();

      for (const type of REACTION_TYPES) {
        const endsAt = cooldownState[type];
        if (endsAt && endsAt > now) {
          newCountdowns.set(type, Math.ceil((endsAt - now) / 1000));
        } else {
          newCountdowns.set(type, 0);
        }
      }

      setCountdowns(newCountdowns);

      // Clean up expired cooldowns from state and localStorage
      const now2 = Date.now();
      const hasExpired = Object.entries(cooldownState).some(([, endsAt]) => endsAt <= now2);
      if (hasExpired && mediaId) {
        const validCooldowns: CooldownState = {};
        for (const [type, endsAt] of Object.entries(cooldownState)) {
          if (endsAt > now2) {
            validCooldowns[type] = endsAt;
          }
        }
        setCooldownState(validCooldowns);
        if (Object.keys(validCooldowns).length > 0) {
          localStorage.setItem(getStorageKey(mediaId), JSON.stringify(validCooldowns));
        } else {
          localStorage.removeItem(getStorageKey(mediaId));
        }
      }
    };

    // Initial update
    updateCountdowns();

    // Set up interval at 1 second (was 100ms)
    intervalRef.current = window.setInterval(updateCountdowns, 1000);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [cooldownState, mediaId]);

  const startCooldown = useCallback((type: ReactionType) => {
    if (!mediaId) return;

    const endsAt = Date.now() + COOLDOWN_SECONDS * 1000;
    setCooldownState(prev => {
      const updated = { ...prev, [type]: endsAt };
      localStorage.setItem(getStorageKey(mediaId), JSON.stringify(updated));
      return updated;
    });
  }, [mediaId]);

  const canReact = useCallback((type: ReactionType): boolean => {
    const remaining = countdowns.get(type) || 0;
    return remaining === 0;
  }, [countdowns]);

  const getCountdown = useCallback((type: ReactionType): number => {
    return countdowns.get(type) || 0;
  }, [countdowns]);

  return {
    cooldowns: countdowns,
    startCooldown,
    canReact,
    getCountdown,
    isLoading,
  };
}
