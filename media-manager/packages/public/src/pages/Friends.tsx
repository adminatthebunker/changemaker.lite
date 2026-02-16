import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useFriends } from '../hooks/useFriends';
import { usePokes } from '../hooks/usePokes';
import { useGallery } from '../hooks/useGallery';
import { useFriendActivity } from '../hooks/useFriendActivity';
import { VIDEO_BASE_URL } from '../utils/videoUrl';
import { Friend, UserSearchResult, FriendProfile, PlaylistSummary, GalleryImage } from '../types';

type Tab = 'friends' | 'requests' | 'blocked' | 'gallery';

export function Friends() {
  const navigate = useNavigate();
  const { user, isApproved } = useAuth();
  const {
    friends,
    incomingRequests,
    outgoingRequests,
    blockedUsers,
    isLoading,
    error,
    setError,
    searchUsers,
    sendFriendRequest,
    acceptRequest,
    declineRequest,
    cancelRequest,
    removeFriend,
    blockUser,
    unblockUser,
    getFriendProfile,
    getFriendPlaylists,
    getFriendGallery,
    requestCount,
  } = useFriends();
  const { pokes, unreadCount: unreadPokes, sendPoke, markPokeAsRead, markAllPokesAsRead } = usePokes();
  const { images: galleryImages, isUploading, uploadImage, deleteImage, canUploadMore, remainingSlots } = useGallery();
  const { onlineFriends, isConnected } = useFriendActivity();

  const [activeTab, setActiveTab] = useState<Tab>('friends');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedFriend, setSelectedFriend] = useState<Friend | null>(null);
  const [friendProfile, setFriendProfile] = useState<FriendProfile | null>(null);
  const [friendPlaylists, setFriendPlaylists] = useState<PlaylistSummary[]>([]);
  const [friendGallery, setFriendGallery] = useState<GalleryImage[]>([]);
  const [showPokeToast, setShowPokeToast] = useState(false);
  const [pokeMessage, setPokeMessage] = useState('');
  const [showFriendRequestToast, setShowFriendRequestToast] = useState(false);
  const [friendRequestMessage, setFriendRequestMessage] = useState('');
  const [showAcceptToast, setShowAcceptToast] = useState(false);
  const [acceptMessage, setAcceptMessage] = useState('');

  // Search users with debounce
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (searchQuery.length >= 2) {
        setIsSearching(true);
        const results = await searchUsers(searchQuery);
        setSearchResults(results);
        setIsSearching(false);
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, searchUsers]);

  // Load friend profile when selected
  useEffect(() => {
    if (selectedFriend) {
      Promise.all([
        getFriendProfile(selectedFriend.id),
        getFriendPlaylists(selectedFriend.id),
        getFriendGallery(selectedFriend.id),
      ]).then(([profile, playlists, gallery]) => {
        setFriendProfile(profile);
        setFriendPlaylists(playlists);
        setFriendGallery(gallery);
      });
    }
  }, [selectedFriend, getFriendProfile, getFriendPlaylists, getFriendGallery]);

  const handlePoke = async (friendId: number, username: string) => {
    const result = await sendPoke(friendId);
    if (result.success) {
      setPokeMessage(`Poked ${username}!`);
      setShowPokeToast(true);
      setTimeout(() => setShowPokeToast(false), 3000);
    } else {
      setError(result.error || 'Failed to poke');
    }
  };

  const handleSendFriendRequest = async (userId: number, username: string) => {
    const success = await sendFriendRequest(userId);
    if (success) {
      setFriendRequestMessage(`Friend request sent to ${username}! They'll need to accept before you become friends.`);
      setShowFriendRequestToast(true);
      setTimeout(() => setShowFriendRequestToast(false), 5000);
    }
  };

  const handleAcceptRequest = async (requestId: number, username: string) => {
    const success = await acceptRequest(requestId);
    if (success) {
      setAcceptMessage(`You and ${username} are now friends!`);
      setShowAcceptToast(true);
      setActiveTab('friends'); // Switch to friends tab to show the new friend
      setTimeout(() => setShowAcceptToast(false), 4000);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await uploadImage(file);
      e.target.value = '';
    }
  };

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return 'Unknown';
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-white mb-2">Sign in to access Friends</h2>
          <p className="text-gray-400">Create an account or sign in to connect with friends.</p>
        </div>
      </div>
    );
  }

  if (!isApproved) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-white mb-2">Account Pending</h2>
          <p className="text-gray-400">Your account needs to be approved to access Friends.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Friends</h1>
        <p className="text-gray-400">Connect with friends and see what they're watching</p>
      </div>

      {/* Online Friends Bar */}
      {onlineFriends.length > 0 && (
        <div className="mb-6 p-4 bg-gray-800 rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-gray-500'}`} />
            <h3 className="text-sm font-medium text-white">Online Friends ({onlineFriends.length})</h3>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {onlineFriends.map(friend => (
              <div
                key={friend.id}
                className="flex-shrink-0 p-3 bg-gray-700 rounded-lg cursor-pointer hover:bg-gray-600 transition-colors"
                onClick={() => {
                  const fullFriend = friends.find(f => f.id === friend.id);
                  if (fullFriend) setSelectedFriend(fullFriend);
                }}
              >
                <p className="text-white font-medium">{friend.username}</p>
                {friend.currentMediaTitle && (
                  <p className="text-xs text-purple-400 truncate max-w-[150px]">
                    Watching: {friend.currentMediaTitle}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error Toast */}
      {error && (
        <div className="mb-4 p-3 bg-red-900/50 border border-red-700 rounded-lg flex items-center justify-between">
          <p className="text-red-300 text-sm">{error}</p>
          <button onClick={() => setError(null)} className="text-red-300 hover:text-white">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Poke Toast */}
      {showPokeToast && (
        <div className="fixed top-4 right-4 p-4 bg-purple-600 rounded-lg shadow-lg z-50 animate-pulse">
          <p className="text-white font-medium">{pokeMessage}</p>
        </div>
      )}

      {/* Friend Request Toast */}
      {showFriendRequestToast && (
        <div className="fixed top-4 right-4 p-4 bg-green-600 rounded-lg shadow-lg z-50 max-w-sm">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-white flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <p className="text-white text-sm">{friendRequestMessage}</p>
          </div>
        </div>
      )}

      {/* Friend Accepted Toast */}
      {showAcceptToast && (
        <div className="fixed top-4 right-4 p-4 bg-gradient-to-r from-purple-600 to-pink-600 rounded-lg shadow-lg z-50 max-w-sm">
          <div className="flex items-start gap-3">
            <span className="text-xl">🎉</span>
            <p className="text-white font-medium">{acceptMessage}</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-6 border-b border-gray-700">
        {[
          { id: 'friends', label: 'Friends', count: friends.length },
          { id: 'requests', label: 'Requests', count: requestCount },
          { id: 'blocked', label: 'Blocked', count: blockedUsers.length },
          { id: 'gallery', label: 'My Gallery', count: galleryImages.length },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as Tab)}
            className={`px-4 py-2 -mb-px border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-purple-500 text-purple-400'
                : 'border-transparent text-gray-400 hover:text-white'
            }`}
          >
            {tab.label}
            {tab.count > 0 && (
              <span className="ml-2 px-2 py-0.5 text-xs rounded-full bg-gray-700">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'friends' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Friends List */}
          <div>
            {/* Search */}
            <div className="mb-4">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search users to add..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-purple-500"
                />
                {isSearching && (
                  <div className="absolute right-3 top-2.5">
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-purple-500" />
                  </div>
                )}
              </div>

              {/* Search Results */}
              {searchResults.length > 0 && (
                <div className="mt-2 p-2 bg-gray-800 border border-gray-700 rounded-lg max-h-60 overflow-y-auto">
                  {searchResults.map(result => (
                    <div
                      key={result.id}
                      className="flex items-center justify-between p-2 hover:bg-gray-700 rounded"
                    >
                      <div className="flex flex-col">
                        <span className="text-white">{result.username}</span>
                        {result.mutualFriendCount && result.mutualFriendCount > 0 && (
                          <span className="text-xs text-gray-400">
                            {result.mutualFriendCount} mutual {result.mutualFriendCount === 1 ? 'friend' : 'friends'}
                          </span>
                        )}
                      </div>
                      {result.friendshipStatus === 'none' && (
                        <button
                          onClick={() => handleSendFriendRequest(result.id, result.username)}
                          className="px-3 py-1 text-sm bg-purple-600 hover:bg-purple-700 text-white rounded"
                        >
                          Add Friend
                        </button>
                      )}
                      {result.friendshipStatus === 'pending_sent' && (
                        <span className="text-sm text-yellow-400">Request Sent</span>
                      )}
                      {result.friendshipStatus === 'pending_received' && (
                        <span className="text-sm text-green-400">Pending</span>
                      )}
                      {result.friendshipStatus === 'accepted' && (
                        <span className="text-sm text-purple-400">Already Friends</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Friends */}
            <div className="space-y-2">
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
                </div>
              ) : friends.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <p>No friends yet. Search for users above to add friends!</p>
                </div>
              ) : (
                friends.map(friend => (
                  <div
                    key={friend.id}
                    className={`p-4 bg-gray-800 rounded-lg cursor-pointer transition-colors ${
                      selectedFriend?.id === friend.id ? 'ring-2 ring-purple-500' : 'hover:bg-gray-700'
                    }`}
                    onClick={() => setSelectedFriend(friend)}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className={`w-3 h-3 rounded-full ${friend.isOnline ? 'bg-green-500' : 'bg-gray-500'}`} />
                        <div>
                          <p className="text-white font-medium">{friend.username}</p>
                          {friend.currentMediaTitle && (
                            <p className="text-xs text-purple-400">
                              Watching: {friend.currentMediaTitle}
                            </p>
                          )}
                          {!friend.isOnline && friend.lastActivityAt && (
                            <p className="text-xs text-gray-500">
                              Last seen {formatTime(friend.lastActivityAt)}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePoke(friend.id, friend.username);
                          }}
                          className="p-2 text-gray-400 hover:text-purple-400 hover:bg-gray-600 rounded-lg transition-colors"
                          title="Poke"
                        >
                          👉
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Remove ${friend.username} as a friend?`)) {
                              removeFriend(friend.id);
                            }
                          }}
                          className="p-2 text-gray-400 hover:text-red-400 hover:bg-gray-600 rounded-lg transition-colors"
                          title="Remove Friend"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7a4 4 0 11-8 0 4 4 0 018 0zM9 14a6 6 0 00-6 6v1h12v-1a6 6 0 00-6-6zM21 12h-6" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Friend Profile */}
          <div>
            {selectedFriend ? (
              <div className="p-4 bg-gray-800 rounded-lg">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-white">{selectedFriend.username}</h3>
                  <button
                    onClick={() => setSelectedFriend(null)}
                    className="text-gray-400 hover:text-white"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Stats */}
                {friendProfile && (
                  <div className="mb-4">
                    <h4 className="text-sm font-medium text-gray-400 mb-2">Stats</h4>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="p-2 bg-gray-700 rounded">
                        <p className="text-gray-400">Watch Time</p>
                        <p className="text-white font-medium">
                          {Math.floor(friendProfile.stats.totalWatchTimeSeconds / 3600)}h
                        </p>
                      </div>
                      <div className="p-2 bg-gray-700 rounded">
                        <p className="text-gray-400">Videos</p>
                        <p className="text-white font-medium">
                          {friendProfile.stats.totalVideosWatched}
                        </p>
                      </div>
                      <div className="p-2 bg-gray-700 rounded">
                        <p className="text-gray-400">Streak</p>
                        <p className="text-white font-medium">
                          {friendProfile.stats.currentDayStreak} days
                        </p>
                      </div>
                      <div className="p-2 bg-gray-700 rounded">
                        <p className="text-gray-400">Finishes</p>
                        <p className="text-white font-medium">
                          {friendProfile.stats.totalFinishes}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Gallery Preview */}
                {friendGallery.length > 0 && (
                  <div className="mb-4">
                    <h4 className="text-sm font-medium text-gray-400 mb-2">Gallery</h4>
                    <div className="grid grid-cols-5 gap-1">
                      {friendGallery.slice(0, 5).map(img => (
                        <img
                          key={img.id}
                          src={`${VIDEO_BASE_URL}/gallery/${selectedFriend.id}/${img.filename}`}
                          alt=""
                          className="w-full aspect-square object-cover rounded"
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Playlists */}
                {friendPlaylists.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-gray-400 mb-2">
                      Public Playlists ({friendPlaylists.length})
                    </h4>
                    <div className="space-y-2">
                      {friendPlaylists.slice(0, 3).map(playlist => (
                        <div key={playlist.id} className="p-2 bg-gray-700 rounded">
                          <p className="text-white text-sm font-medium">{playlist.name}</p>
                          <p className="text-xs text-gray-400">
                            {playlist.videoCount} videos
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="mt-4 pt-4 border-t border-gray-700 space-y-2">
                  <button
                    onClick={() => navigate(`/friend/${selectedFriend.id}`)}
                    className="w-full px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white rounded-lg transition-colors font-medium"
                  >
                    View Full Dashboard
                  </button>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handlePoke(selectedFriend.id, selectedFriend.username)}
                      className="flex-1 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
                    >
                      Poke 👉
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Block ${selectedFriend.username}?`)) {
                          blockUser(selectedFriend.id);
                          setSelectedFriend(null);
                        }
                      }}
                      className="px-4 py-2 bg-gray-700 hover:bg-red-900 text-white rounded-lg transition-colors"
                    >
                      Block
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 bg-gray-800 rounded-lg text-center text-gray-400">
                <p>Select a friend to view their profile</p>
              </div>
            )}

            {/* Recent Pokes */}
            {pokes.filter(p => !p.isRead).length > 0 && (
              <div className="mt-4 p-4 bg-gray-800 rounded-lg">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-medium text-white">Recent Pokes ({unreadPokes})</h4>
                  <button
                    onClick={markAllPokesAsRead}
                    className="text-xs text-purple-400 hover:text-purple-300"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="space-y-2">
                  {pokes.filter(p => !p.isRead).slice(0, 5).map(poke => (
                    <div
                      key={poke.id}
                      className="flex items-center justify-between p-2 bg-purple-900/30 rounded"
                      onClick={() => markPokeAsRead(poke.id)}
                    >
                      <p className="text-white text-sm">
                        <span className="font-medium">{poke.fromUsername}</span> poked you 👉
                      </p>
                      <span className="text-xs text-gray-400">{formatTime(poke.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'requests' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Incoming Requests */}
          <div>
            <h3 className="text-lg font-semibold text-white mb-4">
              Incoming Requests ({incomingRequests.length})
            </h3>
            <div className="space-y-2">
              {incomingRequests.length === 0 ? (
                <p className="text-gray-400 text-center py-4">No incoming requests</p>
              ) : (
                incomingRequests.map(request => (
                  <div key={request.id} className="p-4 bg-gray-800 rounded-lg">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-white font-medium">{request.username}</p>
                        <div className="flex items-center gap-2">
                          <p className="text-xs text-gray-500">{formatTime(request.createdAt)}</p>
                          {request.mutualFriendCount && request.mutualFriendCount > 0 && (
                            <span className="text-xs text-purple-400">
                              • {request.mutualFriendCount} mutual {request.mutualFriendCount === 1 ? 'friend' : 'friends'}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleAcceptRequest(request.id, request.username)}
                          className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-sm"
                        >
                          Accept
                        </button>
                        <button
                          onClick={() => declineRequest(request.id)}
                          className="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Outgoing Requests */}
          <div>
            <h3 className="text-lg font-semibold text-white mb-4">
              Outgoing Requests ({outgoingRequests.length})
            </h3>
            <div className="space-y-2">
              {outgoingRequests.length === 0 ? (
                <p className="text-gray-400 text-center py-4">No outgoing requests</p>
              ) : (
                outgoingRequests.map(request => (
                  <div key={request.id} className="p-4 bg-gray-800 rounded-lg">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-white font-medium">{request.username}</p>
                        <p className="text-xs text-gray-500">{formatTime(request.createdAt)}</p>
                      </div>
                      <button
                        onClick={() => cancelRequest(request.id)}
                        className="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'blocked' && (
        <div>
          <h3 className="text-lg font-semibold text-white mb-4">
            Blocked Users ({blockedUsers.length})
          </h3>
          <div className="space-y-2">
            {blockedUsers.length === 0 ? (
              <p className="text-gray-400 text-center py-8">No blocked users</p>
            ) : (
              blockedUsers.map(blocked => (
                <div key={blocked.id} className="p-4 bg-gray-800 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white font-medium">{blocked.username}</p>
                      <p className="text-xs text-gray-500">Blocked {formatTime(blocked.createdAt)}</p>
                    </div>
                    <button
                      onClick={() => unblockUser(blocked.userId)}
                      className="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm"
                    >
                      Unblock
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'gallery' && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-white">
              My Gallery ({galleryImages.length}/10)
            </h3>
            {canUploadMore && (
              <label className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg cursor-pointer transition-colors">
                {isUploading ? (
                  <span className="flex items-center gap-2">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                    Uploading...
                  </span>
                ) : (
                  <span>Upload Image ({remainingSlots} left)</span>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  onChange={handleFileUpload}
                  disabled={isUploading}
                  className="hidden"
                />
              </label>
            )}
          </div>
          <p className="text-gray-400 text-sm mb-4">
            Your gallery is visible only to your friends.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {galleryImages.map(image => (
              <div key={image.id} className="relative group">
                <img
                  src={image.url}
                  alt={image.originalFilename || 'Gallery image'}
                  className="w-full aspect-square object-cover rounded-lg"
                />
                <button
                  onClick={() => {
                    if (confirm('Delete this image?')) {
                      deleteImage(image.id);
                    }
                  }}
                  className="absolute top-2 right-2 p-1 bg-red-600 text-white rounded opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>
            ))}
            {galleryImages.length === 0 && (
              <div className="col-span-full text-center py-12 text-gray-400">
                <p>No images yet. Upload some to show your friends!</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
