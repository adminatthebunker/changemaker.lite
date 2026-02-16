import { useRef, useState, useEffect, useCallback, RefObject } from 'react';

interface UseAutoPiPOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  containerRef: RefObject<HTMLElement | null>; // Element to observe for visibility
  enabled?: boolean;
  visibilityThreshold?: number;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  onPiPEnter?: () => void;
  onPiPExit?: () => void;
}

interface UseAutoPiPReturn {
  isPiPActive: boolean;
  isPiPSupported: boolean;
  manuallyExited: boolean;
  requestPiP: () => Promise<void>;
  exitPiP: () => void;
  resetManualExit: () => void;
}

export function useAutoPiP({
  videoRef,
  containerRef,
  enabled = true,
  visibilityThreshold = 0.3,
  scrollContainerRef,
  onPiPEnter,
  onPiPExit,
}: UseAutoPiPOptions): UseAutoPiPReturn {
  const [isPiPActive, setIsPiPActive] = useState(false);
  const [manuallyExited, setManuallyExited] = useState(false);
  const isVisibleRef = useRef(true);
  const observerRef = useRef<IntersectionObserver | null>(null);

  // Check PiP support
  const isPiPSupported = typeof document !== 'undefined' &&
    'pictureInPictureEnabled' in document &&
    (document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled === true;

  const requestPiP = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !isPiPSupported || isPiPActive) return;

    // Ensure video has loaded enough to enter PiP
    if (video.readyState < 2) {
      console.warn('Video not ready for PiP, readyState:', video.readyState);
      return;
    }

    try {
      await video.requestPictureInPicture();
      setIsPiPActive(true);
      onPiPEnter?.();
    } catch (err) {
      // PiP request can fail for various reasons (user gesture required, video not ready, etc.)
      console.warn('Failed to enter PiP:', err);
    }
  }, [videoRef, isPiPSupported, isPiPActive, onPiPEnter]);

  const exitPiP = useCallback(() => {
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {
        // Ignore errors when exiting PiP
      });
    }
  }, []);

  const resetManualExit = useCallback(() => {
    setManuallyExited(false);
  }, []);

  // Listen for PiP events on the video element
  useEffect(() => {
    if (!enabled || !isPiPSupported) return;

    // Poll for video element since Plyr creates it asynchronously
    let video: HTMLVideoElement | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let cleanedUp = false;

    const handleEnterPiP = () => {
      setIsPiPActive(true);
      onPiPEnter?.();
    };

    const handleLeavePiP = () => {
      setIsPiPActive(false);
      // If video is visible when exiting PiP, user manually closed it
      if (isVisibleRef.current) {
        setManuallyExited(true);
      }
      onPiPExit?.();
    };

    const attachListeners = (videoEl: HTMLVideoElement) => {
      video = videoEl;
      video.addEventListener('enterpictureinpicture', handleEnterPiP);
      video.addEventListener('leavepictureinpicture', handleLeavePiP);
    };

    const checkForVideo = () => {
      if (cleanedUp) return;
      const videoEl = videoRef.current;
      if (videoEl && !video) {
        attachListeners(videoEl);
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
      }
    };

    // Check immediately
    checkForVideo();

    // If not found, poll for it
    if (!video) {
      pollInterval = setInterval(checkForVideo, 100);
      // Stop polling after 5 seconds
      setTimeout(() => {
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
      }, 5000);
    }

    return () => {
      cleanedUp = true;
      if (pollInterval) {
        clearInterval(pollInterval);
      }
      if (video) {
        video.removeEventListener('enterpictureinpicture', handleEnterPiP);
        video.removeEventListener('leavepictureinpicture', handleLeavePiP);
      }
    };
  }, [enabled, isPiPSupported, videoRef, onPiPEnter, onPiPExit]);

  // IntersectionObserver for visibility detection - observe the container, not the video
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled || !isPiPSupported) return;

    // Clean up previous observer
    if (observerRef.current) {
      observerRef.current.disconnect();
    }

    observerRef.current = new IntersectionObserver(
      ([entry]) => {
        const isVisible = entry.intersectionRatio >= visibilityThreshold;
        const wasVisible = isVisibleRef.current;
        isVisibleRef.current = isVisible;

        const video = videoRef.current;

        // Video scrolled out of view while playing - enter PiP
        if (!isVisible && wasVisible && video && !video.paused && !isPiPActive && !manuallyExited) {
          requestPiP();
        }

        // Video scrolled back into view while in PiP - exit PiP
        if (isVisible && !wasVisible && isPiPActive) {
          exitPiP();
        }
      },
      {
        root: scrollContainerRef?.current ?? null,
        threshold: [0, visibilityThreshold, 0.5, 1],
        rootMargin: '0px',
      }
    );

    observerRef.current.observe(container);

    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    };
  }, [
    containerRef,
    videoRef,
    enabled,
    isPiPSupported,
    isPiPActive,
    manuallyExited,
    visibilityThreshold,
    scrollContainerRef,
    requestPiP,
    exitPiP,
  ]);

  // Exit PiP when video pauses or ends
  useEffect(() => {
    if (!enabled) return;

    let video: HTMLVideoElement | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let cleanedUp = false;

    const handlePauseOrEnd = () => {
      if (isPiPActive) {
        exitPiP();
      }
    };

    const attachListeners = (videoEl: HTMLVideoElement) => {
      video = videoEl;
      video.addEventListener('pause', handlePauseOrEnd);
      video.addEventListener('ended', handlePauseOrEnd);
    };

    const checkForVideo = () => {
      if (cleanedUp) return;
      const videoEl = videoRef.current;
      if (videoEl && !video) {
        attachListeners(videoEl);
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
      }
    };

    checkForVideo();

    if (!video) {
      pollInterval = setInterval(checkForVideo, 100);
      setTimeout(() => {
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
      }, 5000);
    }

    return () => {
      cleanedUp = true;
      if (pollInterval) {
        clearInterval(pollInterval);
      }
      if (video) {
        video.removeEventListener('pause', handlePauseOrEnd);
        video.removeEventListener('ended', handlePauseOrEnd);
      }
    };
  }, [enabled, videoRef, isPiPActive, exitPiP]);

  return {
    isPiPActive,
    isPiPSupported,
    manuallyExited,
    requestPiP,
    exitPiP,
    resetManualExit,
  };
}
