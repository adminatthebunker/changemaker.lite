import { useEffect, useRef, useCallback } from 'react';
import { useDeviceId } from './useDeviceId';

const UPDATE_INTERVAL = 30000; // Update every 30 seconds

export function useWatchTime(mediaId: number | null, videoRef: React.RefObject<HTMLVideoElement>) {
  const { deviceId } = useDeviceId();
  const lastUpdateRef = useRef<number>(0);
  const watchTimeRef = useRef<number>(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const sendUpdate = useCallback(async () => {
    if (!mediaId || !deviceId) return;

    const currentTime = Math.floor(watchTimeRef.current);
    if (currentTime <= lastUpdateRef.current) return;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Device-ID': deviceId,
      };

      // Include auth token if available (for friend activity tracking)
      const token = localStorage.getItem('accessToken');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      await fetch(`/api/public/media/${mediaId}/view`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ watchTimeSeconds: currentTime }),
      });
      lastUpdateRef.current = currentTime;
    } catch (error) {
      console.error('Failed to update watch time:', error);
    }
  }, [mediaId, deviceId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !mediaId) return;

    // Reset for new media (-1 ensures initial sendUpdate() goes through)
    watchTimeRef.current = 0;
    lastUpdateRef.current = -1;

    const handleTimeUpdate = () => {
      watchTimeRef.current = video.currentTime;
    };

    const handlePause = () => {
      sendUpdate();
    };

    const handleEnded = () => {
      sendUpdate();
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('pause', handlePause);
    video.addEventListener('ended', handleEnded);

    // Periodic update while playing
    intervalRef.current = setInterval(() => {
      if (!video.paused) {
        sendUpdate();
      }
    }, UPDATE_INTERVAL);

    // Initial view record
    sendUpdate();

    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('ended', handleEnded);

      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }

      // Final update on unmount
      sendUpdate();
    };
  }, [mediaId, videoRef, sendUpdate]);

  return { watchTime: watchTimeRef.current };
}
