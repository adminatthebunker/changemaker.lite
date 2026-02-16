import { createContext, useContext, ReactNode } from 'react';
import { useReactions } from '../hooks/useReactions';
import type { ReactionType, AggregatedReaction, VideoReaction, CreateReactionResponse } from '../types';

interface ReactionsContextType {
  // State
  reactions: AggregatedReaction[];
  chatReactions: VideoReaction[];
  rawCount: number;
  uniqueUsers: number;
  isLoading: boolean;
  error: string | null;

  // Cooldown state
  canReact: (type: ReactionType) => boolean;
  getCountdown: (type: ReactionType) => number;

  // Actions
  createReaction: (type: ReactionType, videoTimestamp: number) => Promise<CreateReactionResponse | null>;
  refetch: () => Promise<void>;
}

const ReactionsContext = createContext<ReactionsContextType | null>(null);

interface ReactionsProviderProps {
  mediaId: number;
  children: ReactNode;
}

/**
 * ReactionsProvider wraps components that need access to reactions data.
 * It ensures a single SSE connection and set of API calls per video,
 * shared across all consuming components (ProgressBarMarkers, ReactionButtons, etc.)
 */
export function ReactionsProvider({ mediaId, children }: ReactionsProviderProps) {
  const reactionsData = useReactions(mediaId);

  return (
    <ReactionsContext.Provider value={reactionsData}>
      {children}
    </ReactionsContext.Provider>
  );
}

/**
 * Hook to consume reactions data from the nearest ReactionsProvider.
 * Must be used within a ReactionsProvider.
 */
export function useReactionsContext(): ReactionsContextType {
  const context = useContext(ReactionsContext);
  if (!context) {
    throw new Error('useReactionsContext must be used within a ReactionsProvider');
  }
  return context;
}

/**
 * Hook to optionally consume reactions data if available.
 * Returns null if not within a ReactionsProvider (allows gradual migration).
 */
export function useOptionalReactionsContext(): ReactionsContextType | null {
  return useContext(ReactionsContext);
}
