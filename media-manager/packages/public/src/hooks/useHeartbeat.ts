import { useEffect, useRef } from 'react';

const HEARTBEAT_INTERVAL = 30000; // 30 seconds

export function useHeartbeat(deviceId: string | null) {
  const intervalRef = useRef<ReturnType<typeof setInterval>>();

  useEffect(() => {
    if (!deviceId) return;

    const sendHeartbeat = async () => {
      try {
        await fetch('/api/public/session/heartbeat', {
          method: 'POST',
          headers: { 'x-device-id': deviceId },
        });
      } catch (err) {
        // Silently fail - heartbeat is not critical
        console.debug('Heartbeat failed:', err);
      }
    };

    // Send initial heartbeat
    sendHeartbeat();

    // Set up interval
    intervalRef.current = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL);

    // Pause when tab hidden, resume when visible
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Tab is hidden - clear interval to stop heartbeats
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = undefined;
        }
      } else {
        // Tab is visible again - send heartbeat and restart interval
        sendHeartbeat();
        if (!intervalRef.current) {
          intervalRef.current = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [deviceId]);
}
