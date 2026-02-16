import { useEffect, useRef, useCallback, RefObject } from 'react';
import { useVideoPlayback } from '../contexts/VideoPlaybackContext';

interface UseVideoStatePreservationOptions {
  mediaId: number;
  videoRef: RefObject<HTMLVideoElement | null>;
  enabled?: boolean;
  saveInterval?: number; // ms between state saves
}

interface UseVideoStatePreservationReturn {
  setAsPlaying: () => void;
  clearSavedState: () => void;
}

export function useVideoStatePreservation({
  mediaId,
  videoRef,
  enabled = true,
  saveInterval = 1000,
}: UseVideoStatePreservationOptions): UseVideoStatePreservationReturn {
  const { saveState, getState, clearState, setActivePlayingId } = useVideoPlayback();
  const restoredRef = useRef(false);
  const saveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Restore state on mount
  useEffect(() => {
    if (!enabled || restoredRef.current) return;

    const video = videoRef.current;
    if (!video) return;

    const savedState = getState(mediaId);

    if (savedState && savedState.currentTime > 0) {
      // Wait for video to be ready before seeking
      const restoreState = () => {
        if (video.readyState >= 1) {
          video.currentTime = savedState.currentTime;
          video.volume = savedState.volume;
          video.muted = savedState.muted;
          restoredRef.current = true;
        }
      };

      if (video.readyState >= 1) {
        restoreState();
      } else {
        video.addEventListener('loadedmetadata', restoreState, { once: true });
        return () => video.removeEventListener('loadedmetadata', restoreState);
      }
    }
  }, [mediaId, videoRef, enabled, getState]);

  // Save state periodically during playback
  useEffect(() => {
    if (!enabled) return;

    const video = videoRef.current;
    if (!video) return;

    const save = () => {
      if (video && !video.paused && video.currentTime > 0) {
        saveState(mediaId, {
          currentTime: video.currentTime,
          isPlaying: !video.paused,
          volume: video.volume,
          muted: video.muted,
        });
      }
    };

    // Save periodically while playing
    saveIntervalRef.current = setInterval(() => {
      if (!video.paused) {
        save();
      }
    }, saveInterval);

    // Save on pause/seeking
    const handlePause = () => save();
    const handleSeeked = () => save();

    video.addEventListener('pause', handlePause);
    video.addEventListener('seeked', handleSeeked);

    return () => {
      if (saveIntervalRef.current) {
        clearInterval(saveIntervalRef.current);
        saveIntervalRef.current = null;
      }
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('seeked', handleSeeked);

      // Final save on unmount
      if (video.currentTime > 0) {
        saveState(mediaId, {
          currentTime: video.currentTime,
          isPlaying: !video.paused,
          volume: video.volume,
          muted: video.muted,
        });
      }
    };
  }, [mediaId, videoRef, enabled, saveInterval, saveState]);

  // Track active playing video
  const setAsPlaying = useCallback(() => {
    setActivePlayingId(mediaId);
  }, [mediaId, setActivePlayingId]);

  const clearSavedState = useCallback(() => {
    clearState(mediaId);
  }, [mediaId, clearState]);

  return { setAsPlaying, clearSavedState };
}
