import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FriendActivityEvent } from '../types';

interface WatchPartyInviteNotificationProps {
  invite: FriendActivityEvent;
  onAccept: (inviteId: number) => Promise<{ success: boolean; partyId?: number; error?: string }>;
  onDecline: (inviteId: number) => Promise<{ success: boolean; error?: string }>;
  onDismiss: () => void;
  autoCloseDelay?: number; // milliseconds, 0 to disable
}

export function WatchPartyInviteNotification({
  invite,
  onAccept,
  onDecline,
  onDismiss,
  autoCloseDelay = 30000, // 30 seconds default
}: WatchPartyInviteNotificationProps) {
  const navigate = useNavigate();
  const [isAccepting, setIsAccepting] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  // Slide in animation
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50);
    return () => clearTimeout(timer);
  }, []);

  // Auto-close timer
  useEffect(() => {
    if (autoCloseDelay <= 0) return;

    const timer = setTimeout(() => {
      handleDismiss();
    }, autoCloseDelay);

    return () => clearTimeout(timer);
  }, [autoCloseDelay]);

  const handleDismiss = () => {
    setIsVisible(false);
    setTimeout(onDismiss, 200); // Wait for slide out animation
  };

  const handleAccept = async () => {
    if (!invite.inviteId) return;

    setIsAccepting(true);
    setError(null);

    const result = await onAccept(invite.inviteId);

    if (result.success && result.partyId) {
      setIsVisible(false);
      setTimeout(() => {
        navigate(`/watch-party/${result.partyId}`);
        onDismiss();
      }, 200);
    } else {
      setError(result.error || 'Failed to accept invite');
      setIsAccepting(false);
    }
  };

  const handleDecline = async () => {
    if (!invite.inviteId) return;

    setIsDeclining(true);
    setError(null);

    const result = await onDecline(invite.inviteId);

    if (result.success) {
      handleDismiss();
    } else {
      setError(result.error || 'Failed to decline invite');
      setIsDeclining(false);
    }
  };

  return (
    <div
      className={`fixed bottom-4 right-4 z-50 max-w-sm transform transition-all duration-200 ${
        isVisible ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'
      }`}
    >
      <div className="bg-gray-900 rounded-xl shadow-xl border border-purple-500/50 overflow-hidden">
        {/* Header with dismiss button */}
        <div className="flex items-center justify-between px-4 py-2 bg-purple-600/20 border-b border-purple-500/30">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            <span className="text-sm font-medium text-purple-300">Watch Party Invite</span>
          </div>
          <button
            onClick={handleDismiss}
            className="text-gray-400 hover:text-white transition-colors p-1"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-4">
          <div className="flex gap-3">
            {/* Thumbnail */}
            {invite.mediaThumbnail && invite.mediaId && (
              <img
                src={`/api/public/media/${invite.mediaId}/thumbnail`}
                alt=""
                className="w-20 h-14 object-cover rounded"
              />
            )}

            <div className="flex-1 min-w-0">
              <p className="text-sm text-white">
                <span className="font-semibold text-purple-400">{invite.friendUsername}</span>
                {' '}invited you to watch
              </p>
              {invite.mediaTitle && (
                <p className="text-xs text-gray-400 truncate mt-0.5">
                  {invite.mediaTitle}
                </p>
              )}
            </div>
          </div>

          {/* Error message */}
          {error && (
            <div className="mt-3 text-xs text-red-400 bg-red-500/20 rounded px-2 py-1">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 mt-4">
            <button
              onClick={handleDecline}
              disabled={isDeclining || isAccepting}
              className="flex-1 px-3 py-2 text-sm text-gray-300 hover:text-white bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors disabled:opacity-50"
            >
              {isDeclining ? 'Declining...' : 'Decline'}
            </button>
            <button
              onClick={handleAccept}
              disabled={isAccepting || isDeclining}
              className="flex-1 px-3 py-2 text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 rounded-lg transition-colors disabled:opacity-50"
            >
              {isAccepting ? 'Joining...' : 'Join Party'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
