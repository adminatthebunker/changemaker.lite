import { createContext, useContext, useCallback, useMemo, ReactNode } from 'react';

interface DigestContextValue {
  digestId: number;
  authToken: string | null;
  /** Helper to append auth token to a URL for img tags */
  addTokenToUrl: (url: string) => string;
  /** Build a frame URL for a specific frame index */
  buildFrameUrl: (frameIndex: number) => string;
}

const DigestContext = createContext<DigestContextValue | null>(null);

interface DigestProviderProps {
  digestId: number;
  authToken: string | null;
  children: ReactNode;
}

/**
 * Provides digest context to child components, eliminating prop drilling
 * for digestId and authToken across filmstrip components.
 *
 * @example
 * <DigestProvider digestId={digest.id} authToken={authToken}>
 *   <AbstractSegmentFilmstrip ... />
 *   <AbstractSequenceFilmstrip ... />
 * </DigestProvider>
 */
export function DigestProvider({ digestId, authToken, children }: DigestProviderProps) {
  const addTokenToUrl = useCallback((url: string): string => {
    if (!authToken || !url) return url;
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}token=${authToken}`;
  }, [authToken]);

  const buildFrameUrl = useCallback((frameIndex: number): string => {
    const paddedIndex = String(frameIndex).padStart(4, '0');
    let url = `/api/digest-frames/${digestId}/frame_${paddedIndex}.jpg`;
    if (authToken) {
      url += `?token=${authToken}`;
    }
    return url;
  }, [digestId, authToken]);

  const value = useMemo(() => ({
    digestId,
    authToken,
    addTokenToUrl,
    buildFrameUrl,
  }), [digestId, authToken, addTokenToUrl, buildFrameUrl]);

  return (
    <DigestContext.Provider value={value}>
      {children}
    </DigestContext.Provider>
  );
}

/**
 * Hook to access digest context.
 * Must be used within a DigestProvider.
 *
 * @throws Error if used outside DigestProvider
 *
 * @example
 * const { digestId, authToken, addTokenToUrl, buildFrameUrl } = useDigest();
 */
export function useDigest(): DigestContextValue {
  const context = useContext(DigestContext);
  if (!context) {
    throw new Error('useDigest must be used within a DigestProvider');
  }
  return context;
}

/**
 * Hook to optionally access digest context.
 * Returns null if not within a DigestProvider (useful for components
 * that can work with or without context).
 */
export function useDigestOptional(): DigestContextValue | null {
  return useContext(DigestContext);
}
