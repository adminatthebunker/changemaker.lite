import { useState, useEffect, useRef, useCallback } from 'react';
import { FriendActivityEvent, OnlineFriend } from '../types';
import { useAuth } from '../contexts/AuthContext';

interface InitialFriendData {
  friendId: number;
  friendUsername: string;
  isOnline: boolean;
  currentMediaId: number | null;
  currentMediaTitle: string | null;
}

interface FriendActivityMessage {
  type: 'initial' | FriendActivityEvent['type'];
  friends?: InitialFriendData[];
  friendId?: number;
  friendUsername?: string;
  mediaId?: number;
  mediaTitle?: string;
  timestamp?: string;
  // Watch party invite specific fields
  inviteId?: number;
  partyId?: number;
  mediaThumbnail?: string | null;
}

interface UseFriendActivityOptions {
  onWatchPartyInvite?: (event: FriendActivityEvent) => void;
}

const MAX_EVENTS = 50;

export function useFriendActivity(options?: UseFriendActivityOptions) {
  const { accessToken, isAuthReady } = useAuth();
  const [onlineFriends, setOnlineFriends] = useState<OnlineFriend[]>([]);
  const [recentEvents, setRecentEvents] = useState<FriendActivityEvent[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const onWatchPartyInviteRef = useRef(options?.onWatchPartyInvite);
  const currentTokenRef = useRef<string | null>(null);

  // Keep callback ref up to date
  useEffect(() => {
    onWatchPartyInviteRef.current = options?.onWatchPartyInvite;
  }, [options?.onWatchPartyInvite]);

  const connect = useCallback((token: string) => {
    // Close existing connection
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    // Store current token for reconnection
    currentTokenRef.current = token;

    // Connect with auth token as query param (SSE doesn't support headers)
    const eventSource = new EventSource(`/api/friends/activity/stream?token=${token}`);
    eventSourceRef.current = eventSource;

    eventSource.onopen = () => {
      setIsConnected(true);
      console.log('Friend activity stream connected');
    };

    eventSource.onmessage = (event) => {
      try {
        const data: FriendActivityMessage = JSON.parse(event.data);

        if (data.type === 'initial' && data.friends) {
          // Initial list of online friends
          setOnlineFriends(data.friends.map(f => ({
            id: f.friendId,
            username: f.friendUsername,
            isOnline: f.isOnline,
            currentMediaId: f.currentMediaId,
            currentMediaTitle: f.currentMediaTitle,
            lastActivityAt: null,
            lastVideoChangeAt: null,
          })));
        } else if (data.friendId && data.friendUsername) {
          // Real-time event
          const activityEvent: FriendActivityEvent = {
            type: data.type as FriendActivityEvent['type'],
            friendId: data.friendId,
            friendUsername: data.friendUsername,
            mediaId: data.mediaId,
            mediaTitle: data.mediaTitle,
            timestamp: data.timestamp || new Date().toISOString(),
            // Watch party invite specific fields
            inviteId: data.inviteId,
            partyId: data.partyId,
            mediaThumbnail: data.mediaThumbnail,
          };

          // Add to recent events
          setRecentEvents(prev => [activityEvent, ...prev].slice(0, MAX_EVENTS));

          // Handle watch party invite callback
          if (data.type === 'watch_party_invite' && onWatchPartyInviteRef.current) {
            onWatchPartyInviteRef.current(activityEvent);
          }

          // Update online friends state
          switch (data.type) {
            case 'friend_online':
              setOnlineFriends(prev => {
                const exists = prev.some(f => f.id === data.friendId);
                if (exists) {
                  return prev.map(f =>
                    f.id === data.friendId
                      ? { ...f, isOnline: true }
                      : f
                  );
                }
                return [...prev, {
                  id: data.friendId!,
                  username: data.friendUsername!,
                  isOnline: true,
                  currentMediaId: null,
                  currentMediaTitle: null,
                  lastActivityAt: data.timestamp || null,
                  lastVideoChangeAt: null,
                }];
              });
              break;

            case 'friend_offline':
              setOnlineFriends(prev =>
                prev.filter(f => f.id !== data.friendId)
              );
              break;

            case 'friend_watching':
              setOnlineFriends(prev =>
                prev.map(f =>
                  f.id === data.friendId
                    ? {
                        ...f,
                        currentMediaId: data.mediaId || null,
                        currentMediaTitle: data.mediaTitle || null,
                        lastVideoChangeAt: data.timestamp || null,
                      }
                    : f
                )
              );
              break;
          }
        }
      } catch (err) {
        console.error('Error parsing friend activity event:', err);
      }
    };

    eventSource.onerror = () => {
      setIsConnected(false);
      eventSource.close();

      // Attempt reconnect after 5 seconds, but only if we still have a valid token
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      reconnectTimeoutRef.current = window.setTimeout(() => {
        // Use the current token ref for reconnection
        const tokenForReconnect = currentTokenRef.current;
        if (tokenForReconnect) {
          console.log('Attempting to reconnect friend activity stream...');
          connect(tokenForReconnect);
        }
      }, 5000);
    };
  }, []);

  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    currentTokenRef.current = null;
    setIsConnected(false);
    setOnlineFriends([]);
    setRecentEvents([]);
  }, []);

  // Connect when auth is ready and we have a token, disconnect when token is gone
  useEffect(() => {
    if (!isAuthReady) {
      // Auth not ready yet, don't connect
      return;
    }

    if (accessToken) {
      // Token changed or became available, reconnect
      connect(accessToken);
    } else {
      // No token (logged out), disconnect
      disconnect();
    }

    return () => {
      disconnect();
    };
  }, [isAuthReady, accessToken, connect, disconnect]);

  return {
    onlineFriends,
    recentEvents,
    isConnected,
    connect: () => accessToken && connect(accessToken),
    disconnect,
  };
}
