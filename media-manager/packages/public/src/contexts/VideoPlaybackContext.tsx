import { createContext, useContext, useState, useCallback, useRef, useMemo, ReactNode } from 'react';

interface VideoPlaybackState {
  mediaId: number;
  currentTime: number;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  lastUpdated: number;
}

interface VideoPlaybackContextType {
  saveState: (mediaId: number, state: Partial<Omit<VideoPlaybackState, 'mediaId' | 'lastUpdated'>>) => void;
  getState: (mediaId: number) => VideoPlaybackState | undefined;
  clearState: (mediaId: number) => void;
  clearAllStates: () => void;
  activePlayingId: number | null;
  setActivePlayingId: (id: number | null) => void;
}

const VideoPlaybackContext = createContext<VideoPlaybackContextType | null>(null);

// TTL for stale entries (5 minutes)
const STATE_TTL_MS = 5 * 60 * 1000;

interface VideoPlaybackProviderProps {
  children: ReactNode;
}

export function VideoPlaybackProvider({ children }: VideoPlaybackProviderProps) {
  const statesRef = useRef<Map<number, VideoPlaybackState>>(new Map());
  const [activePlayingId, setActivePlayingId] = useState<number | null>(null);

  const saveState = useCallback((
    mediaId: number,
    state: Partial<Omit<VideoPlaybackState, 'mediaId' | 'lastUpdated'>>
  ) => {
    const existing = statesRef.current.get(mediaId);
    statesRef.current.set(mediaId, {
      mediaId,
      currentTime: state.currentTime ?? existing?.currentTime ?? 0,
      isPlaying: state.isPlaying ?? existing?.isPlaying ?? false,
      volume: state.volume ?? existing?.volume ?? 1,
      muted: state.muted ?? existing?.muted ?? false,
      lastUpdated: Date.now(),
    });
  }, []);

  const getState = useCallback((mediaId: number): VideoPlaybackState | undefined => {
    const state = statesRef.current.get(mediaId);
    if (state && Date.now() - state.lastUpdated > STATE_TTL_MS) {
      // State is stale, clean it up
      statesRef.current.delete(mediaId);
      return undefined;
    }
    return state;
  }, []);

  const clearState = useCallback((mediaId: number) => {
    statesRef.current.delete(mediaId);
  }, []);

  const clearAllStates = useCallback(() => {
    statesRef.current.clear();
  }, []);

  const value = useMemo(() => ({
    saveState,
    getState,
    clearState,
    clearAllStates,
    activePlayingId,
    setActivePlayingId,
  }), [saveState, getState, clearState, clearAllStates, activePlayingId]);

  return (
    <VideoPlaybackContext.Provider value={value}>
      {children}
    </VideoPlaybackContext.Provider>
  );
}

export function useVideoPlayback() {
  const context = useContext(VideoPlaybackContext);
  if (!context) {
    throw new Error('useVideoPlayback must be used within VideoPlaybackProvider');
  }
  return context;
}
