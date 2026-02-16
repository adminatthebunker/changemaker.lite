import { useState, useEffect, useCallback, useRef } from 'react';
import { useApi } from './useApi';
import { useAuth } from '../contexts/AuthContext';
import { useReactionCooldown } from './useReactionCooldown';
import type {
  ReactionType,
  AggregatedReaction,
  ReactionsResponse,
  CreateReactionResponse,
  VideoReaction,
  ChatReactionsResponse,
} from '../types';
import { REACTION_CONFIG } from '../constants/reactions';

interface UseReactionsReturn {
  // State
  reactions: AggregatedReaction[];
  chatReactions: VideoReaction[];
  rawCount: number;
  uniqueUsers: number;
  isLoading: boolean;
  error: string | null;

  // Cooldown state (from useReactionCooldown)
  canReact: (type: ReactionType) => boolean;
  getCountdown: (type: ReactionType) => number;

  // Actions
  createReaction: (type: ReactionType, videoTimestamp: number) => Promise<CreateReactionResponse | null>;
  refetch: () => Promise<void>;
}

export function useReactions(mediaId: number | null): UseReactionsReturn {
  const { get, post } = useApi();
  const { isApproved } = useAuth();
  const { canReact, getCountdown, startCooldown } = useReactionCooldown(mediaId);

  const [reactions, setReactions] = useState<AggregatedReaction[]>([]);
  const [chatReactions, setChatReactions] = useState<VideoReaction[]>([]);
  const [rawCount, setRawCount] = useState(0);
  const [uniqueUsers, setUniqueUsers] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);

  // Fetch initial reactions
  const fetchReactions = useCallback(async () => {
    if (!mediaId) return;

    setIsLoading(true);
    setError(null);

    try {
      // Fetch aggregated reactions for progress bar
      const aggregatedResponse = await get<ReactionsResponse>(`/api/reactions/${mediaId}`);
      setReactions(aggregatedResponse.reactions);
      setRawCount(aggregatedResponse.rawCount);
      setUniqueUsers(aggregatedResponse.uniqueUsers);

      // Fetch individual reactions for chat
      const chatResponse = await get<ChatReactionsResponse>(`/api/reactions/${mediaId}/chat`);
      setChatReactions(chatResponse.reactions);
    } catch (err) {
      console.error('Failed to fetch reactions:', err);
      setError(err instanceof Error ? err.message : 'Failed to load reactions');
    } finally {
      setIsLoading(false);
    }
  }, [mediaId, get]);

  // Initial fetch
  useEffect(() => {
    fetchReactions();
  }, [fetchReactions]);

  // SSE subscription for real-time updates
  useEffect(() => {
    if (!mediaId) return;

    // Create EventSource for real-time updates (relative URL goes through nginx proxy)
    const url = `/api/reactions/${mediaId}/stream`;
    const eventSource = new EventSource(url);
    eventSourceRef.current = eventSource;

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'initial') {
          // Initial reactions from SSE
          setReactions(data.reactions);
        } else if (data.type === 'new_reaction') {
          // New reaction received
          const reaction = data.reaction;

          // Add to chat reactions
          const chatReaction: VideoReaction = {
            id: Date.now(),
            mediaId,
            userId: 0,
            username: reaction.username,
            reactionType: reaction.reactionType,
            reactionEmoji: REACTION_CONFIG[reaction.reactionType as ReactionType].emoji,
            videoTimestamp: reaction.videoTimestamp,
            formattedTime: reaction.formattedTime,
            createdAt: reaction.timestamp,
          };
          setChatReactions(prev => [...prev, chatReaction]);

          // Update aggregated reactions optimistically (no API call needed)
          const timestamp = reaction.videoTimestamp;
          const WINDOW_SECONDS = 10;
          const windowBucket = Math.floor(timestamp / WINDOW_SECONDS) * WINDOW_SECONDS + (WINDOW_SECONDS / 2);

          setReactions(prev => {
            const existingIndex = prev.findIndex(
              agg => Math.abs(agg.timestamp - windowBucket) < WINDOW_SECONDS
            );

            if (existingIndex >= 0) {
              // Update existing aggregation bucket
              const updated = [...prev];
              const agg = { ...updated[existingIndex] };
              const typeIndex = agg.reactions.findIndex(r => r.type === reaction.reactionType);

              if (typeIndex >= 0) {
                agg.reactions = [...agg.reactions];
                agg.reactions[typeIndex] = {
                  ...agg.reactions[typeIndex],
                  count: agg.reactions[typeIndex].count + 1,
                };
              } else {
                agg.reactions = [...agg.reactions, {
                  type: reaction.reactionType,
                  count: 1,
                  users: [reaction.username],
                }];
              }
              updated[existingIndex] = agg;
              return updated;
            } else {
              // Add new aggregation bucket
              return [...prev, {
                timestamp: windowBucket,
                reactions: [{
                  type: reaction.reactionType,
                  count: 1,
                  users: [reaction.username],
                }],
              }].sort((a, b) => a.timestamp - b.timestamp);
            }
          });

          // Update raw count
          setRawCount(prev => prev + 1);
        }
      } catch (err) {
        console.error('Failed to parse SSE message:', err);
      }
    };

    eventSource.onerror = () => {
      // Will auto-reconnect
      console.debug('SSE connection error, will reconnect');
    };

    return () => {
      eventSource.close();
      eventSourceRef.current = null;
    };
  }, [mediaId, fetchReactions]);

  // Create a reaction
  const createReaction = useCallback(async (
    type: ReactionType,
    videoTimestamp: number
  ): Promise<CreateReactionResponse | null> => {
    if (!mediaId || !isApproved) {
      return null;
    }

    // Check cooldown
    if (!canReact(type)) {
      setError(`Please wait ${getCountdown(type)} seconds before using this reaction again`);
      return null;
    }

    try {
      const response = await post<CreateReactionResponse>('/api/reactions', {
        mediaId,
        reactionType: type,
        videoTimestamp: Math.floor(videoTimestamp),
      });

      if (response.success) {
        // Start cooldown locally
        startCooldown(type);

        // The SSE will handle updating the reactions list
        // But we can optimistically add the chat reaction
        const optimisticReaction: VideoReaction = {
          id: response.reaction.id,
          mediaId,
          userId: 0,
          username: response.reaction.username,
          reactionType: type,
          reactionEmoji: REACTION_CONFIG[type].emoji,
          videoTimestamp: Math.floor(videoTimestamp),
          formattedTime: formatVideoTime(Math.floor(videoTimestamp)),
          createdAt: response.reaction.createdAt,
        };
        setChatReactions(prev => [...prev, optimisticReaction]);

        setError(null);
        return response;
      }

      return null;
    } catch (err) {
      if (err instanceof Error && err.message.includes('429')) {
        setError('Please wait before using this reaction again');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to create reaction');
      }
      return null;
    }
  }, [mediaId, isApproved, canReact, getCountdown, startCooldown, post]);

  return {
    reactions,
    chatReactions,
    rawCount,
    uniqueUsers,
    isLoading,
    error,
    canReact,
    getCountdown,
    createReaction,
    refetch: fetchReactions,
  };
}

// Helper function to format video time
function formatVideoTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}
