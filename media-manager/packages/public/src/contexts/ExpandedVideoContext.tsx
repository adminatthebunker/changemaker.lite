import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import type { PublicMedia, MediaCategory } from '../types';

export interface CardRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface ExpandedVideoState {
  media: PublicMedia | null;
  category: MediaCategory | null;
  sourceRect: CardRect | null;
  isExpanded: boolean;
  isAnimating: boolean;
  relatedMedia: PublicMedia[];
}

interface ExpandedVideoContextType {
  state: ExpandedVideoState;
  expandVideo: (
    media: PublicMedia,
    category: MediaCategory | null,
    rect: CardRect,
    relatedMedia: PublicMedia[]
  ) => void;
  collapseVideo: () => void;
  switchVideo: (media: PublicMedia) => void;
  setAnimationComplete: () => void;
}

const initialState: ExpandedVideoState = {
  media: null,
  category: null,
  sourceRect: null,
  isExpanded: false,
  isAnimating: false,
  relatedMedia: [],
};

const ExpandedVideoContext = createContext<ExpandedVideoContextType | null>(null);

export function ExpandedVideoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ExpandedVideoState>(initialState);

  const expandVideo = useCallback(
    (
      media: PublicMedia,
      category: MediaCategory | null,
      rect: CardRect,
      relatedMedia: PublicMedia[]
    ) => {
      setState({
        media,
        category,
        sourceRect: rect,
        isExpanded: true,
        isAnimating: true,
        relatedMedia: relatedMedia.filter((m) => m.id !== media.id),
      });
    },
    []
  );

  const collapseVideo = useCallback(() => {
    setState((prev) => ({
      ...prev,
      isAnimating: true,
      isExpanded: false,
    }));

    // After collapse animation completes, reset state
    setTimeout(() => {
      setState(initialState);
    }, 350); // Slightly longer than animation duration
  }, []);

  const switchVideo = useCallback((newMedia: PublicMedia) => {
    setState((prev) => {
      // Add the current video back to related videos, remove the new one
      const updatedRelated = prev.media
        ? [prev.media, ...prev.relatedMedia.filter((m) => m.id !== newMedia.id)]
        : prev.relatedMedia.filter((m) => m.id !== newMedia.id);

      return {
        ...prev,
        media: newMedia,
        relatedMedia: updatedRelated,
      };
    });
  }, []);

  const setAnimationComplete = useCallback(() => {
    setState((prev) => ({
      ...prev,
      isAnimating: false,
    }));
  }, []);

  return (
    <ExpandedVideoContext.Provider
      value={{
        state,
        expandVideo,
        collapseVideo,
        switchVideo,
        setAnimationComplete,
      }}
    >
      {children}
    </ExpandedVideoContext.Provider>
  );
}

export function useExpandedVideo() {
  const context = useContext(ExpandedVideoContext);
  if (!context) {
    throw new Error('useExpandedVideo must be used within an ExpandedVideoProvider');
  }
  return context;
}
