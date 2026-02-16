import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import type { PublicMedia, Friend, FriendsResponse } from '../types';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  media: PublicMedia;
}

export function ShareModal({ isOpen, onClose, media }: ShareModalProps) {
  const { get, post } = useApi();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Parse display title from filename
  const displayTitle = media.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();

  // Fetch friends on open
  useEffect(() => {
    if (isOpen) {
      setSelectedFriendId(null);
      setMessage('');
      setError(null);
      setSuccess(false);
      fetchFriends();
    }
  }, [isOpen]);

  const fetchFriends = async () => {
    setIsLoading(true);
    try {
      const response = await get<FriendsResponse>('/api/friends');
      setFriends(response.data);
    } catch (err) {
      setError('Failed to load friends');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = async () => {
    if (!selectedFriendId) {
      setError('Please select a friend');
      return;
    }

    setIsSending(true);
    setError(null);

    try {
      await post('/api/friends/recommend', {
        friendId: selectedFriendId,
        mediaId: media.id,
        message: message.trim() || undefined,
      });
      setSuccess(true);
      // Close modal after brief success display
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send recommendation');
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-gray-900 rounded-xl w-full max-w-md mx-4 max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
            Share Video
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Video preview */}
          <div className="bg-gray-800 rounded-lg p-4">
            <div className="flex items-start gap-4">
              {media.thumbnailPath && (
                <img
                  src={media.thumbnailUrl || `/api/public/media/${media.id}/thumbnail`}
                  alt=""
                  className="w-20 h-14 object-cover rounded"
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium line-clamp-2">{displayTitle}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {media.durationSeconds
                    ? `${Math.floor(media.durationSeconds / 60)}:${String(media.durationSeconds % 60).padStart(2, '0')}`
                    : 'Unknown duration'}
                </p>
              </div>
            </div>
          </div>

          {/* Success state */}
          {success ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-white font-medium">Sent!</p>
              <p className="text-gray-400 text-sm mt-1">Your friend will be notified</p>
            </div>
          ) : (
            <>
              {/* Friend selection */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Send to Friend
                </label>
                {isLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <div className="w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : friends.length === 0 ? (
                  <div className="text-center py-6 bg-gray-800 rounded-lg">
                    <p className="text-gray-400 text-sm">No friends yet</p>
                    <p className="text-gray-500 text-xs mt-1">Add friends to share videos with them</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {friends.map((friend) => (
                      <button
                        key={friend.id}
                        onClick={() => setSelectedFriendId(friend.id)}
                        className={`w-full flex items-center gap-3 p-3 rounded-lg transition-colors text-left ${
                          selectedFriendId === friend.id
                            ? 'bg-purple-600/30 ring-2 ring-purple-500'
                            : 'bg-gray-800 hover:bg-gray-700'
                        }`}
                      >
                        {/* Avatar placeholder */}
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white font-medium ${
                          friend.isOnline ? 'bg-green-600' : 'bg-gray-600'
                        }`}>
                          {friend.username.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-white font-medium truncate">{friend.username}</p>
                          <p className="text-xs text-gray-400">
                            {friend.isOnline ? (
                              <span className="text-green-400">Online</span>
                            ) : (
                              'Offline'
                            )}
                          </p>
                        </div>
                        {selectedFriendId === friend.id && (
                          <svg className="w-5 h-5 text-purple-400 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                          </svg>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Message (optional) */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Message <span className="text-gray-500">(optional)</span>
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Check this out!"
                  maxLength={200}
                  rows={2}
                  className="w-full bg-gray-800 text-white text-sm rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
                />
                <p className="text-xs text-gray-500 mt-1 text-right">{message.length}/200</p>
              </div>

              {/* Error */}
              {error && (
                <div className="bg-red-500/20 border border-red-500/50 rounded-lg px-4 py-3">
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!success && (
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-800">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-300 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSend}
              disabled={!selectedFriendId || isSending || friends.length === 0}
              className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
            >
              {isSending ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                  Send
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
