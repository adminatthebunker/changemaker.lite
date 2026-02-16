import { useState, useEffect, useRef } from 'react';

export type ActivityEventType = 'finish' | 'comment' | 'view' | 'new_media' | 'reaction';

export interface ActivityEvent {
  type: ActivityEventType;
  mediaId: number;
  mediaTitle: string;
  username: string;
  timestamp: string;
  preview?: string;
  category?: string;
  isTrusted?: boolean;
  // Reaction-specific fields
  reactionType?: string;
  reactionEmoji?: string;
  videoTimestamp?: number;
  formattedTime?: string;
}

interface ActivityStreamMessage {
  type: 'initial' | 'event';
  events?: ActivityEvent[];
  event?: ActivityEvent;
}

const MAX_EVENTS = 50;

export function useActivityFeed() {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    // Use relative URL - nginx proxies /api/* to the API server
    const eventSource = new EventSource('/api/public/activity/stream');
    eventSourceRef.current = eventSource;

    eventSource.onopen = () => {
      setIsConnected(true);
    };

    eventSource.onmessage = (event) => {
      try {
        const data: ActivityStreamMessage = JSON.parse(event.data);

        if (data.type === 'initial' && data.events) {
          setEvents(data.events);
        } else if (data.type === 'event' && data.event) {
          setEvents((prev) => [data.event!, ...prev].slice(0, MAX_EVENTS));
        }
      } catch (err) {
        console.error('Error parsing activity event:', err);
      }
    };

    eventSource.onerror = () => {
      setIsConnected(false);
      // EventSource will auto-reconnect
    };

    return () => {
      eventSource.close();
      setIsConnected(false);
    };
  }, []);

  return { events, isConnected };
}
