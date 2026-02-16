import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { useFriendActivity } from '../hooks/useFriendActivity';
import { useWatchPartyInvites } from '../hooks/useWatchPartyInvites';
import { useAuth } from './AuthContext';
import { WatchPartyInviteNotification } from '../components/WatchPartyInviteNotification';
import type { FriendActivityEvent, WatchPartyInvite } from '../types';

interface WatchPartyInviteContextType {
  pendingInvites: WatchPartyInvite[];
  unreadCount: number;
  dismissInvite: (inviteId: number) => void;
}

const WatchPartyInviteContext = createContext<WatchPartyInviteContextType | null>(null);

export function useWatchPartyInviteContext() {
  const context = useContext(WatchPartyInviteContext);
  if (!context) {
    throw new Error('useWatchPartyInviteContext must be used within WatchPartyInviteProvider');
  }
  return context;
}

interface Props {
  children: ReactNode;
}

export function WatchPartyInviteProvider({ children }: Props) {
  const { user } = useAuth();
  const [activeNotification, setActiveNotification] = useState<FriendActivityEvent | null>(null);
  const [dismissedIds, setDismissedIds] = useState<Set<number>>(new Set());

  const { invites, acceptInvite, declineInvite, addInviteFromEvent, removeInvite } = useWatchPartyInvites();

  // Handle incoming watch party invite from SSE
  const handleWatchPartyInvite = useCallback((event: FriendActivityEvent) => {
    if (event.inviteId && !dismissedIds.has(event.inviteId)) {
      // Add to invites list
      addInviteFromEvent({
        id: event.inviteId,
        partyId: event.partyId || 0,
        fromUserId: event.friendId,
        fromUsername: event.friendUsername,
        mediaId: event.mediaId,
        mediaFilename: event.mediaTitle,
        mediaThumbnailPath: event.mediaThumbnail,
        participantCount: 0,
        createdAt: event.timestamp,
      });

      // Show notification if no active notification
      if (!activeNotification) {
        setActiveNotification(event);
      }
    }
  }, [dismissedIds, activeNotification, addInviteFromEvent]);

  // Use friend activity with watch party invite handler
  useFriendActivity(user ? { onWatchPartyInvite: handleWatchPartyInvite } : undefined);

  const handleAccept = useCallback(async (inviteId: number) => {
    const result = await acceptInvite(inviteId);
    if (result.success) {
      setDismissedIds(prev => new Set([...prev, inviteId]));
    }
    return result;
  }, [acceptInvite]);

  const handleDecline = useCallback(async (inviteId: number) => {
    const result = await declineInvite(inviteId);
    if (result.success) {
      setDismissedIds(prev => new Set([...prev, inviteId]));
    }
    return result;
  }, [declineInvite]);

  const handleDismiss = useCallback(() => {
    if (activeNotification?.inviteId) {
      setDismissedIds(prev => new Set([...prev, activeNotification.inviteId!]));
    }
    setActiveNotification(null);
  }, [activeNotification]);

  const dismissInvite = useCallback((inviteId: number) => {
    setDismissedIds(prev => new Set([...prev, inviteId]));
    removeInvite(inviteId);
    if (activeNotification?.inviteId === inviteId) {
      setActiveNotification(null);
    }
  }, [activeNotification, removeInvite]);

  // Filter out dismissed invites
  const pendingInvites = invites.filter(inv => !dismissedIds.has(inv.id));

  // Clear dismissed IDs periodically to prevent memory buildup
  useEffect(() => {
    const interval = setInterval(() => {
      setDismissedIds(new Set());
    }, 30 * 60 * 1000); // Clear every 30 minutes

    return () => clearInterval(interval);
  }, []);

  return (
    <WatchPartyInviteContext.Provider
      value={{
        pendingInvites,
        unreadCount: pendingInvites.length,
        dismissInvite,
      }}
    >
      {children}

      {/* Global notification popup */}
      {activeNotification && user && (
        <WatchPartyInviteNotification
          invite={activeNotification}
          onAccept={handleAccept}
          onDecline={handleDecline}
          onDismiss={handleDismiss}
          autoCloseDelay={30000}
        />
      )}
    </WatchPartyInviteContext.Provider>
  );
}
