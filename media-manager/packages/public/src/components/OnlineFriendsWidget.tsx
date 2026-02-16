import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFriendActivity } from '../hooks/useFriendActivity';
import { useFriends } from '../hooks/useFriends';
import { useAuth } from '../contexts/AuthContext';

// Format relative time for "last seen"
function formatLastSeen(dateStr: string | null): string {
  if (!dateStr) return 'Unknown';

  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

export function OnlineFriendsWidget() {
  const { user, isApproved } = useAuth();
  const { onlineFriends } = useFriendActivity();
  const { friends } = useFriends();
  const navigate = useNavigate();
  const [showOffline, setShowOffline] = useState(false);

  // Get offline friends sorted by most recently seen
  const onlineFriendIds = new Set(onlineFriends.map(f => f.id));
  const offlineFriends = friends
    .filter(f => !f.isOnline && !onlineFriendIds.has(f.id))
    .sort((a, b) => {
      const aTime = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
      const bTime = b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0;
      return bTime - aTime;
    });

  // Don't show if not logged in or not approved
  if (!user || !isApproved) {
    return null;
  }

  const hasOnlineFriends = onlineFriends.length > 0;
  const hasOfflineFriends = offlineFriends.length > 0;

  // Don't show if no friends at all
  if (!hasOnlineFriends && !hasOfflineFriends) {
    return (
      <div className="px-4 py-2">
        <p className="text-xs text-gray-500 italic">No friends yet</p>
      </div>
    );
  }

  return (
    <div className="px-4 py-2">

      {hasOnlineFriends ? (
        <ul className="space-y-1 max-h-32 overflow-y-auto mb-2">
          {onlineFriends.slice(0, 5).map((friend) => (
            <li key={friend.id}>
              <div className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-gray-800 transition-colors">
                <button
                  onClick={() => navigate(`/friend/${friend.id}`)}
                  className="flex items-center gap-2 flex-1 min-w-0 text-left"
                >
                  <span className="relative flex-shrink-0">
                    <span className="w-6 h-6 rounded-full bg-purple-600 flex items-center justify-center text-xs text-white font-medium">
                      {friend.username.charAt(0).toUpperCase()}
                    </span>
                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 rounded-full border border-gray-900" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white font-medium truncate">{friend.username}</p>
                    {friend.currentMediaTitle ? (
                      <p className="text-xs text-gray-400 truncate">
                        Watching: {friend.currentMediaTitle}
                      </p>
                    ) : (
                      <p className="text-xs text-gray-500">Online</p>
                    )}
                  </div>
                </button>
                {friend.currentMediaId && (
                  <button
                    onClick={() => navigate(`/?openVideo=${friend.currentMediaId}`)}
                    className="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded bg-purple-600/50 hover:bg-purple-600 text-white transition-colors"
                    title={`Watch ${friend.currentMediaTitle}`}
                  >
                    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </button>
                )}
              </div>
            </li>
          ))}
          {onlineFriends.length > 5 && (
            <li>
              <button
                onClick={() => navigate('/friends')}
                className="w-full text-xs text-purple-400 hover:text-purple-300 py-1 text-center"
              >
                +{onlineFriends.length - 5} more online
              </button>
            </li>
          )}
        </ul>
      ) : (
        <p className="text-xs text-gray-500 italic mb-2">No friends online</p>
      )}

      {/* Offline Friends Section (collapsible) */}
      {hasOfflineFriends && (
        <>
          <button
            onClick={() => setShowOffline(!showOffline)}
            className="w-full flex items-center justify-between text-xs text-gray-500 hover:text-gray-400 py-1 transition-colors"
          >
            <span>Recently Active ({offlineFriends.length})</span>
            <svg
              className={`w-3 h-3 transition-transform ${showOffline ? 'rotate-180' : ''}`}
              fill="currentColor"
              viewBox="0 0 24 24"
            >
              <path d="M7 10l5 5 5-5z" />
            </svg>
          </button>

          {showOffline && (
            <ul className="space-y-1 max-h-32 overflow-y-auto mt-1">
              {offlineFriends.slice(0, 5).map((friend) => (
                <li key={friend.id}>
                  <button
                    onClick={() => navigate(`/friend/${friend.id}`)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-gray-800 transition-colors text-left"
                  >
                    <span className="relative flex-shrink-0">
                      <span className="w-6 h-6 rounded-full bg-gray-600 flex items-center justify-center text-xs text-gray-300 font-medium">
                        {friend.username.charAt(0).toUpperCase()}
                      </span>
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-gray-500 rounded-full border border-gray-900" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-400 font-medium truncate">{friend.username}</p>
                      <p className="text-xs text-gray-600">
                        Last seen {formatLastSeen(friend.lastActivityAt)}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
              {offlineFriends.length > 5 && (
                <li>
                  <button
                    onClick={() => navigate('/friends')}
                    className="w-full text-xs text-gray-500 hover:text-gray-400 py-1 text-center"
                  >
                    +{offlineFriends.length - 5} more
                  </button>
                </li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
