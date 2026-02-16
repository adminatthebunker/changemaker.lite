import { useEffect, useRef, useCallback, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { Notification, NotificationEvent } from '../types';
import { API_BASE } from '../config/api';

interface UseNotificationSSEOptions {
  onNotification?: (notification: Notification, unreadCount: number) => void;
  onConnected?: (unreadCount: number) => void;
  onError?: (error: Event) => void;
  enabled?: boolean;
}

interface UseNotificationSSEResult {
  isConnected: boolean;
  lastNotification: Notification | null;
  unreadCount: number;
}

export function useNotificationSSE(options: UseNotificationSSEOptions = {}): UseNotificationSSEResult {
  const {
    onNotification,
    onConnected,
    onError,
    enabled = true,
  } = options;

  const { isApproved } = useAuth();
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [lastNotification, setLastNotification] = useState<Notification | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const connect = useCallback(() => {
    const token = localStorage.getItem('accessToken');
    if (!token || !isApproved || !enabled) return;

    // Close existing connection
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    // Clear any pending reconnect
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
    }

    try {
      // Create SSE connection with auth token in query param (EventSource doesn't support headers)
      const url = `${API_BASE}/api/notifications/stream?token=${encodeURIComponent(token)}`;
      const eventSource = new EventSource(url, { withCredentials: true });
      eventSourceRef.current = eventSource;

      eventSource.onopen = () => {
        setIsConnected(true);
      };

      // Handle initial connection event
      eventSource.addEventListener('connected', (event) => {
        try {
          const data = JSON.parse(event.data);
          setUnreadCount(data.unreadCount);
          onConnected?.(data.unreadCount);
        } catch {
          // Ignore parse errors
        }
      });

      // Handle notification events
      eventSource.addEventListener('notification', (event) => {
        try {
          const data: NotificationEvent = JSON.parse(event.data);
          setLastNotification(data.notification);
          setUnreadCount(data.unreadCount);
          onNotification?.(data.notification, data.unreadCount);
        } catch {
          // Ignore parse errors
        }
      });

      eventSource.onerror = (error) => {
        setIsConnected(false);
        onError?.(error);

        // Attempt to reconnect after 5 seconds
        eventSource.close();
        reconnectTimeoutRef.current = setTimeout(() => {
          connect();
        }, 5000);
      };
    } catch (err) {
      console.error('Failed to create notification SSE connection:', err);
    }
  }, [isApproved, enabled, onNotification, onConnected, onError]);

  // Connect on mount and when dependencies change
  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (enabled && token && isApproved) {
      connect();
    }

    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      setIsConnected(false);
    };
  }, [connect, enabled, isApproved]);

  return {
    isConnected,
    lastNotification,
    unreadCount,
  };
}
