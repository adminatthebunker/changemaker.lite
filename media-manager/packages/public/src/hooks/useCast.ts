import { useState, useEffect, useCallback, useRef } from 'react';

// Type definitions for Google Cast SDK
declare global {
  interface Window {
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
    cast?: typeof cast;
    chrome?: {
      cast?: typeof chrome.cast;
    };
  }
}

export interface CastState {
  isAvailable: boolean;
  isConnected: boolean;
  deviceName: string | null;
  isPaused: boolean;
  currentTime: number;
  duration: number;
}

interface UseCastOptions {
  onSessionStart?: () => void;
  onSessionEnd?: () => void;
  onMediaUpdate?: (currentTime: number, duration: number) => void;
}

export function useCast(options: UseCastOptions = {}) {
  const [state, setState] = useState<CastState>({
    isAvailable: false,
    isConnected: false,
    deviceName: null,
    isPaused: true,
    currentTime: 0,
    duration: 0,
  });

  const sessionRef = useRef<cast.framework.CastSession | null>(null);
  const mediaRef = useRef<chrome.cast.media.Media | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // Initialize Cast SDK
  useEffect(() => {
    const initializeCast = () => {
      if (!window.cast?.framework) {
        return;
      }

      const context = cast.framework.CastContext.getInstance();

      context.setOptions({
        receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
        autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
      });

      // Listen for cast state changes
      context.addEventListener(
        cast.framework.CastContextEventType.CAST_STATE_CHANGED,
        (event: cast.framework.CastStateEventData) => {
          const isAvailable = event.castState !== cast.framework.CastState.NO_DEVICES_AVAILABLE;
          setState(prev => ({ ...prev, isAvailable }));
        }
      );

      // Listen for session state changes
      context.addEventListener(
        cast.framework.CastContextEventType.SESSION_STATE_CHANGED,
        (event: cast.framework.SessionStateEventData) => {
          const session = context.getCurrentSession();
          sessionRef.current = session;

          if (event.sessionState === cast.framework.SessionState.SESSION_STARTED ||
              event.sessionState === cast.framework.SessionState.SESSION_RESUMED) {
            setState(prev => ({
              ...prev,
              isConnected: true,
              deviceName: session?.getCastDevice()?.friendlyName || null,
            }));
            optionsRef.current.onSessionStart?.();
          } else if (event.sessionState === cast.framework.SessionState.SESSION_ENDED) {
            sessionRef.current = null;
            mediaRef.current = null;
            setState(prev => ({
              ...prev,
              isConnected: false,
              deviceName: null,
              isPaused: true,
              currentTime: 0,
              duration: 0,
            }));
            optionsRef.current.onSessionEnd?.();
          }
        }
      );

      // Check initial state
      const currentState = context.getCastState();
      setState(prev => ({
        ...prev,
        isAvailable: currentState !== cast.framework.CastState.NO_DEVICES_AVAILABLE,
      }));
    };

    // Wait for Cast SDK to be available
    if (window.cast?.framework) {
      initializeCast();
    } else {
      window.__onGCastApiAvailable = (isAvailable: boolean) => {
        if (isAvailable) {
          initializeCast();
        }
      };
    }

    return () => {
      window.__onGCastApiAvailable = undefined;
    };
  }, []);

  // Open the cast device picker
  const requestSession = useCallback(async () => {
    if (!window.cast?.framework) return;

    try {
      const context = cast.framework.CastContext.getInstance();
      await context.requestSession();
    } catch (error) {
      // User cancelled or error occurred
      console.debug('Cast session request cancelled or failed:', error);
    }
  }, []);

  // End the current cast session
  const endSession = useCallback(() => {
    if (!window.cast?.framework) return;

    const context = cast.framework.CastContext.getInstance();
    const session = context.getCurrentSession();
    if (session) {
      session.endSession(true);
    }
  }, []);

  // Load media on the cast device
  const loadMedia = useCallback(async (
    url: string,
    title?: string,
    thumbnailUrl?: string,
    startTime: number = 0
  ) => {
    const session = sessionRef.current;
    if (!session || !window.chrome?.cast) return;

    const mediaInfo = new chrome.cast.media.MediaInfo(url, 'video/mp4');
    mediaInfo.metadata = new chrome.cast.media.GenericMediaMetadata();
    if (title) {
      mediaInfo.metadata.title = title;
    }
    if (thumbnailUrl) {
      mediaInfo.metadata.images = [{ url: thumbnailUrl }];
    }

    const request = new chrome.cast.media.LoadRequest(mediaInfo);
    request.currentTime = startTime;
    request.autoplay = true;

    try {
      await session.loadMedia(request);
      const media = session.getMediaSession();
      mediaRef.current = media;

      if (media) {
        // Set up media status listener
        media.addUpdateListener((isAlive: boolean) => {
          if (!isAlive) {
            mediaRef.current = null;
            return;
          }

          const currentTime = media.getEstimatedTime();
          const duration = media.media?.duration || 0;
          const isPaused = media.playerState === chrome.cast.media.PlayerState.PAUSED;

          setState(prev => ({
            ...prev,
            currentTime,
            duration,
            isPaused,
          }));

          optionsRef.current.onMediaUpdate?.(currentTime, duration);
        });

        setState(prev => ({
          ...prev,
          duration: media.media?.duration || 0,
          isPaused: false,
        }));
      }
    } catch (error) {
      console.error('Failed to load media on cast device:', error);
    }
  }, []);

  // Play/pause control
  const play = useCallback(async () => {
    const media = mediaRef.current;
    if (!media || !window.chrome?.cast) return;

    try {
      await new Promise<void>((resolve, reject) => {
        media.play(
          new chrome.cast.media.PlayRequest(),
          () => resolve(),
          (error: chrome.cast.Error) => reject(error)
        );
      });
    } catch (error) {
      console.error('Failed to play:', error);
    }
  }, []);

  const pause = useCallback(async () => {
    const media = mediaRef.current;
    if (!media || !window.chrome?.cast) return;

    try {
      await new Promise<void>((resolve, reject) => {
        media.pause(
          new chrome.cast.media.PauseRequest(),
          () => resolve(),
          (error: chrome.cast.Error) => reject(error)
        );
      });
    } catch (error) {
      console.error('Failed to pause:', error);
    }
  }, []);

  // Seek control
  const seek = useCallback(async (time: number) => {
    const media = mediaRef.current;
    if (!media || !window.chrome?.cast) return;

    try {
      const request = new chrome.cast.media.SeekRequest();
      request.currentTime = time;

      await new Promise<void>((resolve, reject) => {
        media.seek(
          request,
          () => resolve(),
          (error: chrome.cast.Error) => reject(error)
        );
      });
    } catch (error) {
      console.error('Failed to seek:', error);
    }
  }, []);

  // Stop media (but keep session)
  const stop = useCallback(async () => {
    const media = mediaRef.current;
    if (!media || !window.chrome?.cast) return;

    try {
      await new Promise<void>((resolve, reject) => {
        media.stop(
          new chrome.cast.media.StopRequest(),
          () => resolve(),
          (error: chrome.cast.Error) => reject(error)
        );
      });
      mediaRef.current = null;
    } catch (error) {
      console.error('Failed to stop:', error);
    }
  }, []);

  return {
    ...state,
    requestSession,
    endSession,
    loadMedia,
    play,
    pause,
    seek,
    stop,
  };
}
