import { useState, useEffect, useCallback, useRef } from 'react';
import { useApi } from './useApi';
import { useAuth } from '../contexts/AuthContext';
import type {
  WatchPartyDetail,
  WatchPartyParticipant,
  WatchPartyChatMessage,
  WatchPartyEvent,
  WatchPartyPlaybackSyncData,
  WatchPartyParticipantEventData,
  WatchPartyChatMessageData,
  WatchPartyReactionEventData,
} from '../types';

interface UseWatchPartyOptions {
  onReaction?: (reaction: WatchPartyReactionEventData) => void;
}

interface UseWatchPartyReturn {
  // State
  party: WatchPartyDetail | null;
  participants: WatchPartyParticipant[];
  chatMessages: WatchPartyChatMessage[];
  isHost: boolean;
  isConnected: boolean;
  isLoading: boolean;
  error: string | null;

  // Playback state from SSE
  currentTime: number;
  isPlaying: boolean;

  // Actions
  sendPlaybackSync: (currentTime: number, isPlaying: boolean) => Promise<void>;
  sendChatMessage: (content: string) => Promise<boolean>;
  leaveParty: () => Promise<boolean>;
  endParty: () => Promise<boolean>;
  kickParticipant: (userId: number) => Promise<boolean>;
  refetch: () => Promise<void>;
}

export type { WatchPartyReactionEventData };

export function useWatchParty(partyId: number | null, options?: UseWatchPartyOptions): UseWatchPartyReturn {
  const { get, post } = useApi();
  const { user } = useAuth();
  const onReactionRef = useRef(options?.onReaction);

  const [party, setParty] = useState<WatchPartyDetail | null>(null);
  const [participants, setParticipants] = useState<WatchPartyParticipant[]>([]);
  const [chatMessages, setChatMessages] = useState<WatchPartyChatMessage[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Playback state from SSE
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const isHost = party?.hostId === user?.id;

  // Keep onReaction ref up to date
  useEffect(() => {
    onReactionRef.current = options?.onReaction;
  }, [options?.onReaction]);

  // Fetch party details
  const fetchParty = useCallback(async () => {
    if (!partyId) return;

    setIsLoading(true);
    setError(null);

    try {
      const data = await get<WatchPartyDetail>(`/api/watch-party/${partyId}`);
      setParty(data);
      setParticipants(data.participants);
      setChatMessages(data.chatMessages);
      setCurrentTime(data.currentTime || 0);
      setIsPlaying(data.isPlaying || false);
    } catch (err) {
      console.error('Failed to fetch party:', err);
      setError(err instanceof Error ? err.message : 'Failed to load party');
    } finally {
      setIsLoading(false);
    }
  }, [partyId, get]);

  // Initial fetch
  useEffect(() => {
    fetchParty();
  }, [fetchParty]);

  // SSE subscription for real-time updates
  useEffect(() => {
    if (!partyId || !user) return;

    const token = localStorage.getItem('accessToken');
    if (!token) {
      console.error('[WatchParty] No access token found in localStorage');
      return;
    }

    let eventSource: EventSource | null = null;
    let isCancelled = false;

    // Acquire a short-lived ticket before connecting (avoids token in URL)
    const connectWithTicket = async () => {
      try {
        console.log('[WatchParty] Acquiring connection ticket...');
        const response = await fetch(`/api/watch-party/${partyId}/ticket`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          throw new Error(`Failed to acquire ticket: ${response.status}`);
        }

        const { ticket } = await response.json();

        if (isCancelled) {
          console.log('[WatchParty] Connection cancelled before SSE setup');
          return;
        }

        // Create EventSource with ticket (not the JWT token)
        const url = `/api/watch-party/${partyId}/stream?ticket=${encodeURIComponent(ticket)}`;
        console.log('[WatchParty] Creating SSE connection with ticket');

        eventSource = new EventSource(url);
        eventSourceRef.current = eventSource;

        eventSource.onopen = () => {
          console.log('[WatchParty] SSE Connected to party', partyId);
          setIsConnected(true);
        };

        eventSource.onerror = (err) => {
          console.error('[WatchParty] SSE Error:', err);
          console.error('[WatchParty] EventSource readyState:', eventSource?.readyState);
          setIsConnected(false);
        };

        eventSource.onmessage = (event) => {
          try {
            const data: WatchPartyEvent = JSON.parse(event.data);
            console.log('[WatchParty] Received SSE event:', data.type, data);

            switch (data.type) {
              case 'playback_sync': {
                const syncData = data.data as WatchPartyPlaybackSyncData;
                console.log('[WatchParty] Playback sync received:', {
                  currentTime: syncData.currentTime,
                  isPlaying: syncData.isPlaying,
                  timestamp: syncData.timestamp,
                  isHost: party?.hostId === user?.id
                });
                setCurrentTime(syncData.currentTime);
                setIsPlaying(syncData.isPlaying);
                break;
              }

              case 'participant_joined': {
                const joinData = data.data as WatchPartyParticipantEventData;
                setParticipants(prev => {
                  const exists = prev.some(p => p.userId === joinData.userId);
                  if (exists) {
                    return prev.map(p =>
                      p.userId === joinData.userId ? { ...p, isConnected: true } : p
                    );
                  }
                  return [...prev, {
                    id: Date.now(),
                    userId: joinData.userId,
                    username: joinData.username,
                    isConnected: true,
                    joinedAt: new Date().toISOString(),
                  }];
                });
                break;
              }

              case 'participant_left': {
                const leftData = data.data as WatchPartyParticipantEventData;
                setParticipants(prev =>
                  prev.map(p =>
                    p.userId === leftData.userId ? { ...p, isConnected: false } : p
                  )
                );
                break;
              }

              case 'participant_kicked': {
                const kickData = data.data as WatchPartyParticipantEventData;
                if (kickData.userId === user?.id) {
                  setError('You have been removed from the party');
                  eventSource?.close();
                  setIsConnected(false);
                } else {
                  setParticipants(prev =>
                    prev.filter(p => p.userId !== kickData.userId)
                  );
                }
                break;
              }

              case 'chat_message': {
                const msgData = data.data as WatchPartyChatMessageData;
                setChatMessages(prev => [...prev, {
                  id: msgData.id,
                  userId: msgData.userId,
                  username: msgData.username,
                  content: msgData.content,
                  createdAt: msgData.createdAt,
                }]);
                break;
              }

              case 'party_ended': {
                setParty(prev => prev ? { ...prev, status: 'ended' } : null);
                eventSource?.close();
                setIsConnected(false);
                break;
              }

              case 'heartbeat':
                break;

              case 'reaction': {
                const reactionData = data.data as WatchPartyReactionEventData;
                console.log('[WatchParty] Reaction received:', reactionData);
                onReactionRef.current?.(reactionData);
                break;
              }
            }
          } catch (err) {
            console.error('Failed to parse SSE message:', err);
          }
        };
      } catch (err) {
        console.error('[WatchParty] Failed to acquire ticket:', err);
        setError('Failed to connect to party');
      }
    };

    connectWithTicket();

    return () => {
      isCancelled = true;
      eventSource?.close();
      eventSourceRef.current = null;
      setIsConnected(false);
    };
  }, [partyId, user]);

  // Send playback sync (host only)
  const sendPlaybackSync = useCallback(async (time: number, playing: boolean) => {
    console.log('[useWatchParty] sendPlaybackSync called:', {
      partyId,
      isHost,
      time,
      playing
    });

    if (!partyId || !isHost) {
      console.log('[useWatchParty] Skipping sync - not host or no partyId');
      return;
    }

    try {
      console.log(`[useWatchParty] Sending POST to /api/watch-party/${partyId}/sync`);
      const response = await post(`/api/watch-party/${partyId}/sync`, {
        currentTime: time,
        isPlaying: playing,
      });
      console.log('[useWatchParty] Sync response:', response);
    } catch (err) {
      console.error('[useWatchParty] Failed to sync playback:', err);
    }
  }, [partyId, isHost, post]);

  // Send chat message
  const sendChatMessage = useCallback(async (content: string): Promise<boolean> => {
    if (!partyId) return false;

    try {
      await post(`/api/watch-party/${partyId}/chat`, { content });
      return true;
    } catch (err) {
      console.error('Failed to send chat message:', err);
      return false;
    }
  }, [partyId, post]);

  // Leave party
  const leaveParty = useCallback(async (): Promise<boolean> => {
    if (!partyId) return false;

    try {
      await post(`/api/watch-party/${partyId}/leave`, {});
      eventSourceRef.current?.close();
      setIsConnected(false);
      return true;
    } catch (err) {
      console.error('Failed to leave party:', err);
      return false;
    }
  }, [partyId, post]);

  // End party (host only)
  const endParty = useCallback(async (): Promise<boolean> => {
    if (!partyId || !isHost) return false;

    try {
      await post(`/api/watch-party/${partyId}/end`, {});
      return true;
    } catch (err) {
      console.error('Failed to end party:', err);
      return false;
    }
  }, [partyId, isHost, post]);

  // Kick participant (host only)
  const kickParticipant = useCallback(async (userId: number): Promise<boolean> => {
    if (!partyId || !isHost) return false;

    try {
      await post(`/api/watch-party/${partyId}/kick/${userId}`, {});
      return true;
    } catch (err) {
      console.error('Failed to kick participant:', err);
      return false;
    }
  }, [partyId, isHost, post]);

  return {
    party,
    participants,
    chatMessages,
    isHost,
    isConnected,
    isLoading,
    error,
    currentTime,
    isPlaying,
    sendPlaybackSync,
    sendChatMessage,
    leaveParty,
    endParty,
    kickParticipant,
    refetch: fetchParty,
  };
}
