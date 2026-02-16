import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { ChatNotification } from '../types';

const MAX_NOTIFICATIONS = 10;

export function useChatNotifications() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<ChatNotification[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);

  const dismissNotification = useCallback((id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  useEffect(() => {
    // Only connect if user is authenticated
    if (!user) {
      setIsConnected(false);
      return;
    }

    const token = localStorage.getItem('accessToken');
    if (!token) {
      setIsConnected(false);
      return;
    }

    // Connect to SSE with token as query param (EventSource doesn't support headers)
    const eventSource = new EventSource(`/api/public/chat-notifications/stream?token=${encodeURIComponent(token)}`);
    eventSourceRef.current = eventSource;

    eventSource.onopen = () => {
      setIsConnected(true);
    };

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        // Skip connection confirmation messages
        if (data.type === 'connected') {
          return;
        }

        // Handle chat reply notifications
        if (data.type === 'chat_reply') {
          const notification: ChatNotification = {
            id: `${data.mediaId}-${Date.now()}`,
            mediaId: data.mediaId,
            mediaTitle: data.mediaTitle,
            username: data.username,
            preview: data.preview,
            timestamp: data.timestamp,
            category: data.category,
          };

          setNotifications(prev => [notification, ...prev].slice(0, MAX_NOTIFICATIONS));
        }
      } catch (err) {
        console.error('Error parsing chat notification:', err);
      }
    };

    eventSource.onerror = () => {
      setIsConnected(false);
      // EventSource will auto-reconnect
    };

    return () => {
      eventSource.close();
      eventSourceRef.current = null;
      setIsConnected(false);
    };
  }, [user]);

  return {
    notifications,
    isConnected,
    dismissNotification,
    clearAll,
  };
}
