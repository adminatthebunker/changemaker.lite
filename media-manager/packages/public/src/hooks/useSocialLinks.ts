import { useState, useCallback, useEffect } from 'react';
import { useApi } from './useApi';
import type {
  SocialLink,
  SocialLinksResponse,
  FriendSocialLinksResponse,
  CreateSocialLinkRequest,
  UpdateSocialLinkRequest,
  CreateSocialLinkResponse,
  SocialLinksVisibilityResponse,
} from '../types';

export function useSocialLinks() {
  const { get, post, put, del, invalidateCache } = useApi();
  const [links, setLinks] = useState<SocialLink[]>([]);
  const [isPublic, setIsPublic] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLinks = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await get<SocialLinksResponse>('/api/friends/social-links/my');
      setLinks(response.data);
      setIsPublic(response.isPublic);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch social links');
    } finally {
      setIsLoading(false);
    }
  }, [get]);

  const addLink = useCallback(
    async (data: CreateSocialLinkRequest): Promise<SocialLink | null> => {
      setError(null);
      try {
        const response = await post<CreateSocialLinkResponse>('/api/friends/social-links', data);
        setLinks((prev) => [...prev, response.link]);
        invalidateCache('/api/friends/social-links');
        return response.link;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to add social link');
        return null;
      }
    },
    [post, invalidateCache]
  );

  const updateLink = useCallback(
    async (linkId: number, data: UpdateSocialLinkRequest): Promise<boolean> => {
      setError(null);
      try {
        const response = await put<CreateSocialLinkResponse>(
          `/api/friends/social-links/${linkId}`,
          data
        );
        setLinks((prev) => prev.map((l) => (l.id === linkId ? response.link : l)));
        invalidateCache('/api/friends/social-links');
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update social link');
        return false;
      }
    },
    [put, invalidateCache]
  );

  const deleteLink = useCallback(
    async (linkId: number): Promise<boolean> => {
      setError(null);
      try {
        await del<{ success: boolean }>(`/api/friends/social-links/${linkId}`);
        setLinks((prev) => prev.filter((l) => l.id !== linkId));
        invalidateCache('/api/friends/social-links');
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete social link');
        return false;
      }
    },
    [del, invalidateCache]
  );

  const reorderLinks = useCallback(
    async (linkIds: number[]): Promise<boolean> => {
      setError(null);
      try {
        await put<{ success: boolean }>('/api/friends/social-links/reorder', { linkIds });
        // Reorder local state
        const reordered = linkIds
          .map((id, idx) => {
            const link = links.find((l) => l.id === id);
            return link ? { ...link, position: idx } : null;
          })
          .filter((l): l is SocialLink => l !== null);
        setLinks(reordered);
        invalidateCache('/api/friends/social-links');
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to reorder social links');
        return false;
      }
    },
    [put, links, invalidateCache]
  );

  const setVisibility = useCallback(
    async (newIsPublic: boolean): Promise<boolean> => {
      setError(null);
      try {
        const response = await put<SocialLinksVisibilityResponse>(
          '/api/friends/social-links/visibility',
          { isPublic: newIsPublic }
        );
        setIsPublic(response.isPublic);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update visibility');
        return false;
      }
    },
    [put]
  );

  const getFriendLinks = useCallback(
    async (friendId: number): Promise<SocialLink[]> => {
      try {
        const response = await get<FriendSocialLinksResponse>(
          `/api/friends/${friendId}/social-links`
        );
        return response.data;
      } catch (err) {
        console.error('Failed to get friend social links:', err);
        return [];
      }
    },
    [get]
  );

  // Move link up in order
  const moveLinkUp = useCallback(
    async (linkId: number): Promise<boolean> => {
      const currentIndex = links.findIndex((l) => l.id === linkId);
      if (currentIndex <= 0) return false;

      const newOrder = [...links];
      [newOrder[currentIndex - 1], newOrder[currentIndex]] = [
        newOrder[currentIndex],
        newOrder[currentIndex - 1],
      ];

      return reorderLinks(newOrder.map((l) => l.id));
    },
    [links, reorderLinks]
  );

  // Move link down in order
  const moveLinkDown = useCallback(
    async (linkId: number): Promise<boolean> => {
      const currentIndex = links.findIndex((l) => l.id === linkId);
      if (currentIndex < 0 || currentIndex >= links.length - 1) return false;

      const newOrder = [...links];
      [newOrder[currentIndex], newOrder[currentIndex + 1]] = [
        newOrder[currentIndex + 1],
        newOrder[currentIndex],
      ];

      return reorderLinks(newOrder.map((l) => l.id));
    },
    [links, reorderLinks]
  );

  useEffect(() => {
    fetchLinks();
  }, [fetchLinks]);

  return {
    links,
    isPublic,
    isLoading,
    error,
    setError,
    fetchLinks,
    addLink,
    updateLink,
    deleteLink,
    reorderLinks,
    setVisibility,
    getFriendLinks,
    moveLinkUp,
    moveLinkDown,
  };
}
