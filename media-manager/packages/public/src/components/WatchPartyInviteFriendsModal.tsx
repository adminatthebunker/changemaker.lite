import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import type { OnlineFriend, SendInviteResponse } from '../types';

interface WatchPartyInviteFriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  partyId: number;
  existingParticipantIds: number[];
}

export function WatchPartyInviteFriendsModal({
  isOpen,
  onClose,
  partyId,
  existingParticipantIds,
}: WatchPartyInviteFriendsModalProps) {
  const { get, post } = useApi();
  const [friends, setFriends] = useState<OnlineFriend[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SendInviteResponse | null>(null);

  // Fetch online friends when modal opens
  useEffect(() => {
    if (!isOpen) return;

    const fetchFriends = async () => {
      setIsLoading(true);
      setError(null);
      setResult(null);
      setSelectedIds(new Set());

      try {
        // Fetch all friends (not just online ones, so host can invite anyone)
        const response = await get<{ data: OnlineFriend[] }>('/api/friends');
        // Filter out users already in the party
        const availableFriends = response.data.filter(
          (friend) => !existingParticipantIds.includes(friend.id)
        );
        setFriends(availableFriends);
      } catch (err) {
        setError('Failed to load friends');
      } finally {
        setIsLoading(false);
      }
    };

    fetchFriends();
  }, [isOpen, get, existingParticipantIds]);

  const toggleFriend = (friendId: number) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(friendId)) {
        newSet.delete(friendId);
      } else {
        newSet.add(friendId);
      }
      return newSet;
    });
  };

  const handleSendInvites = async () => {
    if (selectedIds.size === 0) return;

    setIsSending(true);
    setError(null);

    try {
      const response = await post<SendInviteResponse>(
        `/api/watch-party/${partyId}/invite`,
        { friendIds: Array.from(selectedIds) }
      );
      setResult(response);

      // Remove invited friends from the list
      if (response.invited.length > 0) {
        const invitedIds = new Set(response.invited.map((i) => i.userId));
        setFriends((prev) => prev.filter((f) => !invitedIds.has(f.id)));
        setSelectedIds(new Set());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invites');
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-gray-900 rounded-xl w-full max-w-md mx-4 max-h-[80vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <h2 className="text-lg font-semibold text-white">Invite Friends</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
            </div>
          ) : error ? (
            <div className="bg-red-500/20 border border-red-500/50 rounded-lg px-4 py-3">
              <p className="text-sm text-red-400">{error}</p>
            </div>
          ) : friends.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-400">No friends available to invite</p>
              <p className="text-sm text-gray-500 mt-1">
                All your friends are already in the party or you haven't added any friends yet.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {friends.map((friend) => (
                <button
                  key={friend.id}
                  onClick={() => toggleFriend(friend.id)}
                  className={`w-full flex items-center gap-3 p-3 rounded-lg transition-colors ${
                    selectedIds.has(friend.id)
                      ? 'bg-purple-600/20 border border-purple-500'
                      : 'bg-gray-800 hover:bg-gray-700 border border-transparent'
                  }`}
                >
                  {/* Selection indicator */}
                  <div
                    className={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                      selectedIds.has(friend.id)
                        ? 'bg-purple-600 border-purple-600'
                        : 'border-gray-600'
                    }`}
                  >
                    {selectedIds.has(friend.id) && (
                      <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                        <path
                          fillRule="evenodd"
                          d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                          clipRule="evenodd"
                        />
                      </svg>
                    )}
                  </div>

                  {/* Friend info */}
                  <div className="flex-1 text-left">
                    <p className="text-sm font-medium text-white">{friend.username}</p>
                    {friend.isOnline ? (
                      <p className="text-xs text-green-400">
                        Online
                        {friend.currentMediaTitle && (
                          <span className="text-gray-400"> - watching something</span>
                        )}
                      </p>
                    ) : (
                      <p className="text-xs text-gray-500">Offline</p>
                    )}
                  </div>

                  {/* Online indicator */}
                  <div
                    className={`w-2 h-2 rounded-full ${
                      friend.isOnline ? 'bg-green-500' : 'bg-gray-600'
                    }`}
                  />
                </button>
              ))}
            </div>
          )}

          {/* Result feedback */}
          {result && (
            <div className="mt-4 space-y-2">
              {result.invited.length > 0 && (
                <div className="bg-green-500/20 border border-green-500/50 rounded-lg px-4 py-3">
                  <p className="text-sm text-green-400">
                    Invited: {result.invited.map((i) => i.username).join(', ')}
                  </p>
                </div>
              )}
              {result.errors.length > 0 && (
                <div className="bg-yellow-500/20 border border-yellow-500/50 rounded-lg px-4 py-3">
                  <p className="text-sm text-yellow-400">
                    Could not invite some users:
                  </p>
                  <ul className="text-xs text-yellow-300 mt-1 list-disc list-inside">
                    {result.errors.map((e) => (
                      <li key={e.userId}>{e.reason}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-800">
          <span className="text-sm text-gray-400">
            {selectedIds.size} selected
          </span>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-300 hover:text-white transition-colors"
            >
              {result?.invited.length ? 'Done' : 'Cancel'}
            </button>
            <button
              onClick={handleSendInvites}
              disabled={selectedIds.size === 0 || isSending}
              className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              {isSending ? 'Sending...' : 'Send Invites'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
