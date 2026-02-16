import { useState, useEffect, useCallback } from 'react';
import { useApi } from './useApi';
import type { ReactionGroup, ReactionDetail, GroupedReactionsResponse, TypedReactionsResponse, ReactionType } from '../types';

export function useMyReactions(days: number = 30) {
  const { get } = useApi();
  const [groups, setGroups] = useState<ReactionGroup[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [daysIncluded, setDaysIncluded] = useState(days);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReactions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await get<GroupedReactionsResponse>(`/api/dashboard/reactions?days=${days}`);
      setGroups(result.groups);
      setTotalCount(result.totalCount);
      setDaysIncluded(result.daysIncluded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reactions');
    } finally {
      setLoading(false);
    }
  }, [get, days]);

  useEffect(() => {
    fetchReactions();
  }, [fetchReactions]);

  return {
    groups,
    totalCount,
    daysIncluded,
    loading,
    error,
    refresh: fetchReactions,
  };
}

export function useReactionDetail(reactionType: ReactionType | null, days: number = 30) {
  const { get } = useApi();
  const [reactions, setReactions] = useState<ReactionDetail[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const fetchReactions = useCallback(async (isLoadMore = false) => {
    if (!reactionType) return;

    try {
      if (isLoadMore) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setOffset(0);
      }
      setError(null);

      const currentOffset = isLoadMore ? offset : 0;
      const result = await get<TypedReactionsResponse>(
        `/api/dashboard/reactions/${reactionType}?days=${days}&limit=${limit}&offset=${currentOffset}`
      );

      if (isLoadMore) {
        setReactions(prev => [...prev, ...result.reactions]);
      } else {
        setReactions(result.reactions);
      }
      setTotal(result.total);
      setHasMore(result.hasMore);
      setOffset(currentOffset + result.reactions.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reactions');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [get, reactionType, days, offset]);

  const loadMore = useCallback(() => {
    if (!loadingMore && hasMore) {
      fetchReactions(true);
    }
  }, [fetchReactions, loadingMore, hasMore]);

  // Reset and fetch when reactionType changes
  useEffect(() => {
    if (reactionType) {
      setReactions([]);
      setOffset(0);
      fetchReactions(false);
    }
  }, [reactionType]); // Only depend on reactionType, not fetchReactions

  return {
    reactions,
    total,
    hasMore,
    loading,
    loadingMore,
    error,
    loadMore,
    refresh: () => fetchReactions(false),
  };
}
