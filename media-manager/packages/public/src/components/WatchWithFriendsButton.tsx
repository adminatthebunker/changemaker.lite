import { useState } from 'react';
import { useFriends } from '../hooks/useFriends';
import { useQuickWatchParty } from '../hooks/useQuickWatchParty';
import { useAuth } from '../contexts/AuthContext';
import type { Friend } from '../types';

interface WatchWithFriendsButtonProps {
  mediaId: number;
  mediaTitle?: string;
  variant?: 'button' | 'icon';
  className?: string;
}

export function WatchWithFriendsButton({
  mediaId,
  mediaTitle,
  variant = 'button',
  className = '',
}: WatchWithFriendsButtonProps) {
  const { user, isApproved } = useAuth();
  const { friends } = useFriends();
  const { quickStart, isLoading, error } = useQuickWatchParty();

  const [showModal, setShowModal] = useState(false);
  const [selectedFriends, setSelectedFriends] = useState<number[]>([]);

  // Only show for approved users
  if (!user || !isApproved) {
    return null;
  }

  // Get online friends first, then offline friends
  const onlineFriends = friends.filter(f => f.isOnline);
  const offlineFriends = friends.filter(f => !f.isOnline);
  const sortedFriends = [...onlineFriends, ...offlineFriends];

  const toggleFriend = (friendId: number) => {
    setSelectedFriends(prev =>
      prev.includes(friendId)
        ? prev.filter(id => id !== friendId)
        : [...prev, friendId]
    );
  };

  const handleQuickStart = async () => {
    const result = await quickStart({
      mediaId,
      friendIds: selectedFriends,
      navigateToParty: true,
    });

    if (result) {
      setShowModal(false);
      setSelectedFriends([]);
    }
  };

  const handleStartAlone = async () => {
    const result = await quickStart({
      mediaId,
      friendIds: [],
      navigateToParty: true,
    });

    if (result) {
      setShowModal(false);
    }
  };

  // Icon variant - just the icon
  if (variant === 'icon') {
    return (
      <>
        <button
          onClick={() => setShowModal(true)}
          className={`p-2 rounded-full bg-purple-600/80 hover:bg-purple-600 text-white transition-colors ${className}`}
          title="Watch with friends"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
          </svg>
        </button>

        {showModal && (
          <WatchPartyModal
            mediaTitle={mediaTitle}
            friends={sortedFriends}
            selectedFriends={selectedFriends}
            onToggleFriend={toggleFriend}
            onStart={handleQuickStart}
            onStartAlone={handleStartAlone}
            onClose={() => {
              setShowModal(false);
              setSelectedFriends([]);
            }}
            isLoading={isLoading}
            error={error}
          />
        )}
      </>
    );
  }

  // Button variant - full button with text
  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        className={`inline-flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors ${className}`}
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
        Watch with Friends
      </button>

      {showModal && (
        <WatchPartyModal
          mediaTitle={mediaTitle}
          friends={sortedFriends}
          selectedFriends={selectedFriends}
          onToggleFriend={toggleFriend}
          onStart={handleQuickStart}
          onStartAlone={handleStartAlone}
          onClose={() => {
            setShowModal(false);
            setSelectedFriends([]);
          }}
          isLoading={isLoading}
          error={error}
        />
      )}
    </>
  );
}

// Modal component for selecting friends
interface WatchPartyModalProps {
  mediaTitle?: string;
  friends: Friend[];
  selectedFriends: number[];
  onToggleFriend: (friendId: number) => void;
  onStart: () => void;
  onStartAlone: () => void;
  onClose: () => void;
  isLoading: boolean;
  error: string | null;
}

function WatchPartyModal({
  mediaTitle,
  friends,
  selectedFriends,
  onToggleFriend,
  onStart,
  onStartAlone,
  onClose,
  isLoading,
  error,
}: WatchPartyModalProps) {
  const hasFriends = friends.length > 0;
  const hasSelection = selectedFriends.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-gray-900 rounded-xl shadow-xl w-full max-w-md mx-4 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-800">
          <h2 className="text-lg font-semibold text-white">Start Watch Party</h2>
          {mediaTitle && (
            <p className="text-sm text-gray-400 mt-1 truncate">{mediaTitle}</p>
          )}
        </div>

        {/* Content */}
        <div className="px-6 py-4">
          {error && (
            <div className="mb-4 p-3 bg-red-900/50 border border-red-700 rounded-lg text-red-300 text-sm">
              {error}
            </div>
          )}

          {hasFriends ? (
            <>
              <p className="text-sm text-gray-400 mb-3">
                Select friends to invite (optional):
              </p>
              <div className="max-h-64 overflow-y-auto space-y-1">
                {friends.map((friend) => (
                  <button
                    key={friend.id}
                    onClick={() => onToggleFriend(friend.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                      selectedFriends.includes(friend.id)
                        ? 'bg-purple-600/30 border border-purple-500'
                        : 'hover:bg-gray-800 border border-transparent'
                    }`}
                  >
                    <span className="relative flex-shrink-0">
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                        friend.isOnline ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}>
                        {friend.username.charAt(0).toUpperCase()}
                      </span>
                      {friend.isOnline && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-gray-900" />
                      )}
                    </span>
                    <span className="flex-1 text-left">
                      <span className={`block text-sm font-medium ${friend.isOnline ? 'text-white' : 'text-gray-400'}`}>
                        {friend.username}
                      </span>
                      <span className="block text-xs text-gray-500">
                        {friend.isOnline ? 'Online' : 'Offline'}
                      </span>
                    </span>
                    {selectedFriends.includes(friend.id) && (
                      <svg className="w-5 h-5 text-purple-400" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                      </svg>
                    )}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-400">
              You don't have any friends yet. You can still start a watch party and share the invite link!
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-800 flex gap-3">
          <button
            onClick={onClose}
            disabled={isLoading}
            className="flex-1 px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          {hasSelection ? (
            <button
              onClick={onStart}
              disabled={isLoading}
              className="flex-1 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Starting...
                </>
              ) : (
                `Start & Invite (${selectedFriends.length})`
              )}
            </button>
          ) : (
            <button
              onClick={onStartAlone}
              disabled={isLoading}
              className="flex-1 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Starting...
                </>
              ) : (
                'Start Watch Party'
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
