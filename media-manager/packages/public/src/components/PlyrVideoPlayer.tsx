import { useRef, useEffect, forwardRef, useImperativeHandle } from 'react';
import Plyr from 'plyr-react';
import 'plyr-react/plyr.css';

/**
 * Detect MIME type from file extension
 */
function getMimeType(src: string): string {
  const ext = src.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'webm':
      return 'video/webm';
    case 'mkv':
      return 'video/x-matroska';
    case 'ogv':
      return 'video/ogg';
    case 'mp4':
    default:
      return 'video/mp4';
  }
}

export interface VideoDimensions {
  width: number;
  height: number;
  isVertical: boolean;
}

interface PlyrVideoPlayerProps {
  src: string;
  autoPlay?: boolean;
  className?: string;
  videoRef?: React.RefObject<HTMLVideoElement>;
  onEnded?: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onSeeked?: () => void;
  onDimensionsDetected?: (dimensions: VideoDimensions) => void;
  controls?: boolean;
}

export interface PlyrVideoPlayerHandle {
  getCurrentTime: () => number;
  setCurrentTime: (time: number) => void;
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => void;
  toggleMute: () => void;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  isMuted: () => boolean;
  toggleFullscreen: () => void;
  seekForward: (seconds: number) => void;
  seekBackward: (seconds: number) => void;
  getVideoElement: () => HTMLVideoElement | null;
}

export const PlyrVideoPlayer = forwardRef<PlyrVideoPlayerHandle, PlyrVideoPlayerProps>(
  ({ src, autoPlay = false, className, videoRef, onEnded, onPlay, onPause, onSeeked, onDimensionsDetected, controls = true }, ref) => {
    const plyrRef = useRef<any>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    // Get the underlying video element
    const getVideoElement = (): HTMLVideoElement | null => {
      return containerRef.current?.querySelector('video') || null;
    };

    // Expose methods via ref
    useImperativeHandle(ref, () => ({
      getCurrentTime: () => {
        return plyrRef.current?.plyr?.currentTime || 0;
      },
      setCurrentTime: (time: number) => {
        if (plyrRef.current?.plyr) {
          plyrRef.current.plyr.currentTime = time;
        }
      },
      play: async () => {
        try {
          const plyr = plyrRef.current?.plyr;
          if (!plyr) {
            console.error('[PlyrVideoPlayer] Play failed: Plyr not ready');
            return;
          }
          await plyr.play();
        } catch (err) {
          console.error('[PlyrVideoPlayer] Play failed:', err);
        }
      },
      pause: () => {
        const plyr = plyrRef.current?.plyr;
        if (!plyr) {
          console.error('[PlyrVideoPlayer] Pause failed: Plyr not ready');
          return;
        }
        plyr.pause();
      },
      togglePlay: () => {
        const plyr = plyrRef.current?.plyr;
        if (!plyr) return;
        plyr.togglePlay();
      },
      toggleMute: () => {
        const plyr = plyrRef.current?.plyr;
        if (!plyr) return;
        plyr.muted = !plyr.muted;
      },
      setVolume: (volume: number) => {
        const plyr = plyrRef.current?.plyr;
        if (!plyr) return;
        plyr.volume = Math.max(0, Math.min(1, volume));
      },
      getVolume: () => {
        return plyrRef.current?.plyr?.volume || 1;
      },
      isMuted: () => {
        return plyrRef.current?.plyr?.muted || false;
      },
      toggleFullscreen: () => {
        const plyr = plyrRef.current?.plyr;
        if (!plyr) return;
        plyr.fullscreen.toggle();
      },
      seekForward: (seconds: number) => {
        const plyr = plyrRef.current?.plyr;
        if (!plyr) return;
        plyr.forward(seconds);
      },
      seekBackward: (seconds: number) => {
        const plyr = plyrRef.current?.plyr;
        if (!plyr) return;
        plyr.rewind(seconds);
      },
      getVideoElement,
    }));

    // Copy the video element reference to the external ref if provided
    useEffect(() => {
      if (videoRef && containerRef.current) {
        const video = containerRef.current.querySelector('video');
        if (video && videoRef.current !== video) {
          // We can't directly set videoRef.current, but we can use a workaround
          // by using a MutableRefObject
          (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = video;
        }
      }
    }, [videoRef, src]);

    // Handle video ended event
    useEffect(() => {
      if (!onEnded) return;

      const video = containerRef.current?.querySelector('video');
      if (video) {
        video.addEventListener('ended', onEnded);
        return () => video.removeEventListener('ended', onEnded);
      }
    }, [onEnded, src]);

    // Handle play/pause/seek events - attach to video element using MutationObserver
    // This replaces polling (50ms intervals) with efficient DOM observation
    useEffect(() => {
      let video: HTMLVideoElement | null = null;
      let observer: MutationObserver | null = null;

      const attachListeners = (videoEl: HTMLVideoElement) => {
        video = videoEl;
        if (onPlay) video.addEventListener('play', onPlay);
        if (onPause) video.addEventListener('pause', onPause);
        if (onSeeked) video.addEventListener('seeked', onSeeked);
      };

      const detachListeners = () => {
        if (video) {
          if (onPlay) video.removeEventListener('play', onPlay);
          if (onPause) video.removeEventListener('pause', onPause);
          if (onSeeked) video.removeEventListener('seeked', onSeeked);
          video = null;
        }
      };

      // Check if video already exists
      const existingVideo = containerRef.current?.querySelector('video');
      if (existingVideo) {
        attachListeners(existingVideo);
      } else if (containerRef.current) {
        // Use MutationObserver to detect when video element is added
        observer = new MutationObserver((mutations) => {
          for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
              if (node instanceof HTMLVideoElement) {
                attachListeners(node);
                observer?.disconnect();
                return;
              }
              // Check children of added nodes
              if (node instanceof HTMLElement) {
                const videoEl = node.querySelector('video');
                if (videoEl) {
                  attachListeners(videoEl);
                  observer?.disconnect();
                  return;
                }
              }
            }
          }
        });

        observer.observe(containerRef.current, { childList: true, subtree: true });
      }

      return () => {
        observer?.disconnect();
        detachListeners();
      };
    }, [onPlay, onPause, onSeeked, src]);

    // Handle video errors for debugging
    useEffect(() => {
      const video = containerRef.current?.querySelector('video');
      if (video) {
        const handleError = () => {
          const error = video.error;
          console.error('Video playback error:', {
            code: error?.code,
            message: error?.message,
            src,
            mimeType: getMimeType(src),
          });
        };
        video.addEventListener('error', handleError);
        return () => video.removeEventListener('error', handleError);
      }
    }, [src]);

    // Detect video dimensions when metadata loads
    useEffect(() => {
      if (!onDimensionsDetected) return;

      const video = containerRef.current?.querySelector('video');
      if (video) {
        const handleLoadedMetadata = () => {
          const { videoWidth, videoHeight } = video;
          if (videoWidth > 0 && videoHeight > 0) {
            onDimensionsDetected({
              width: videoWidth,
              height: videoHeight,
              isVertical: videoHeight > videoWidth,
            });
          }
        };

        // Check if metadata is already loaded
        if (video.readyState >= 1) {
          handleLoadedMetadata();
        } else {
          video.addEventListener('loadedmetadata', handleLoadedMetadata);
          return () => video.removeEventListener('loadedmetadata', handleLoadedMetadata);
        }
      }
    }, [src, onDimensionsDetected]);

    // Plyr options - NO download button included
    const plyrOptions: Plyr.Options = {
      controls: controls ? [
        'play-large',
        'play',
        'progress',
        'current-time',
        'duration',
        'mute',
        'volume',
        'captions',
        'settings',
        'pip',
        'airplay',
        'fullscreen',
        // 'download' is intentionally NOT included
      ] : [],
      settings: ['captions', 'quality', 'speed'],
      speed: { selected: 1, options: [0.5, 0.75, 1, 1.25, 1.5, 2] },
      keyboard: { focused: true, global: false },
      tooltips: { controls: true, seek: true },
      hideControls: true,
      resetOnEnd: false,
      disableContextMenu: true,
      autoplay: autoPlay,
    };

    const plyrSource: Plyr.SourceInfo = {
      type: 'video',
      sources: [
        {
          src,
          type: getMimeType(src),
        },
      ],
    };

    return (
      <div ref={containerRef} className={className} onContextMenu={(e) => e.preventDefault()}>
        <Plyr
          ref={plyrRef}
          source={plyrSource}
          options={plyrOptions}
        />
      </div>
    );
  }
);

PlyrVideoPlayer.displayName = 'PlyrVideoPlayer';
