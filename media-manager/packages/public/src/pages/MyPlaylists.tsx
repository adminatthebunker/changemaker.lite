import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { CreatePlaylistModal } from '../components/CreatePlaylistModal';
import { PlaylistModal } from '../components/PlaylistModal';
import { EditPlaylistVideosModal } from '../components/EditPlaylistVideosModal';
import { LoginModal } from '../components/LoginModal';
import { RegisterModal } from '../components/RegisterModal';
import type { PlaylistSummary, PlaylistsResponse, PlaylistDetail } from '../types';

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

export function MyPlaylists() {
  const { get, del } = useApi();
  const { user } = useAuth();
  const isAuthenticated = !!user;
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<PlaylistSummary | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistDetail | null>(null);
  const [showPlaylistModal, setShowPlaylistModal] = useState(false);
  const [editVideosPlaylist, setEditVideosPlaylist] = useState<PlaylistSummary | null>(null);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      loadPlaylists();
    } else {
      setLoading(false);
    }
  }, [isAuthenticated]);

  const loadPlaylists = async () => {
    setLoading(true);
    try {
      const response = await get<PlaylistsResponse>('/api/playlists/my');
      setPlaylists(response.data);
    } catch (err) {
      console.error('Failed to load playlists:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePlaylistCreated = (playlist: PlaylistSummary) => {
    if (editingPlaylist) {
      setPlaylists(prev => prev.map(p => p.id === playlist.id ? playlist : p));
    } else {
      setPlaylists(prev => [playlist, ...prev]);
    }
    setEditingPlaylist(null);
  };

  const handleDeletePlaylist = async (playlistId: number) => {
    if (!confirm('Are you sure you want to delete this playlist? This action cannot be undone.')) {
      return;
    }

    setDeletingId(playlistId);
    try {
      await del(`/api/playlists/${playlistId}`);
      setPlaylists(prev => prev.filter(p => p.id !== playlistId));
    } catch (err) {
      console.error('Failed to delete playlist:', err);
      alert('Failed to delete playlist');
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpenPlaylist = async (playlist: PlaylistSummary) => {
    try {
      const details = await get<PlaylistDetail>(`/api/playlists/${playlist.id}`);
      setSelectedPlaylist(details);
      setShowPlaylistModal(true);
    } catch (err) {
      console.error('Failed to load playlist:', err);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
        <svg className="w-16 h-16 text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
        </svg>
        <h2 className="text-2xl font-bold text-white mb-2">My Playlists</h2>
        <p className="text-gray-400 text-center mb-6">Sign in to create and manage your playlists</p>
        <button
          onClick={() => setShowLoginModal(true)}
          className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
        >
          Sign In
        </button>

        <LoginModal
          isOpen={showLoginModal}
          onClose={() => setShowLoginModal(false)}
          onSwitchToRegister={() => {
            setShowLoginModal(false);
            setShowRegisterModal(true);
          }}
        />
        <RegisterModal
          isOpen={showRegisterModal}
          onClose={() => setShowRegisterModal(false)}
          onSuccess={() => setShowRegisterModal(false)}
          onSwitchToLogin={() => {
            setShowRegisterModal(false);
            setShowLoginModal(true);
          }}
        />
      </div>
    );
  }

  return (
    <div className="px-4 py-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">My Playlists</h1>
          <p className="text-gray-400 text-sm">
            {playlists.length} playlist{playlists.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Playlist
        </button>
      </div>

      {/* Loading state */}
      {loading && (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
        </div>
      )}

      {/* Empty state */}
      {!loading && playlists.length === 0 && (
        <div className="text-center py-12">
          <svg className="w-16 h-16 mx-auto text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
          </svg>
          <h3 className="text-xl font-semibold text-white mb-2">No playlists yet</h3>
          <p className="text-gray-400 mb-6">Create your first playlist to organize your favorite videos</p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
          >
            Create Playlist
          </button>
        </div>
      )}

      {/* Playlist grid */}
      {!loading && playlists.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {playlists.map((playlist) => (
            <div
              key={playlist.id}
              className="bg-gray-800 rounded-lg overflow-hidden hover:ring-2 hover:ring-purple-500/50 transition-all group"
            >
              {/* Thumbnail area */}
              <button
                onClick={() => handleOpenPlaylist(playlist)}
                className="w-full aspect-video bg-gradient-to-br from-purple-600/30 to-pink-600/30 relative overflow-hidden"
              >
                <img
                  src={`/api/playlists/${playlist.id}/thumbnail`}
                  alt=""
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    // Hide broken image and show placeholder
                    e.currentTarget.style.display = 'none';
                    const placeholder = e.currentTarget.nextElementSibling as HTMLElement;
                    if (placeholder) placeholder.style.display = 'flex';
                  }}
                />
                <div className="w-full h-full flex items-center justify-center absolute inset-0" style={{ display: 'none' }}>
                  <svg className="w-16 h-16 text-purple-400/50" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                  </svg>
                </div>

                {/* Play overlay */}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <div className="w-12 h-12 bg-white/20 rounded-full flex items-center justify-center backdrop-blur-sm">
                    <svg className="w-6 h-6 text-white ml-1" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
                    </svg>
                  </div>
                </div>

                {/* Video count badge */}
                <div className="absolute bottom-2 right-2 bg-black/70 px-2 py-1 rounded text-xs text-white">
                  {playlist.videoCount} video{playlist.videoCount !== 1 ? 's' : ''}
                </div>

                {/* Public badge */}
                {playlist.isPublic && (
                  <div className="absolute top-2 left-2 bg-purple-600/80 px-2 py-1 rounded text-xs text-white">
                    Public
                  </div>
                )}
              </button>

              {/* Info */}
              <div className="p-4">
                <h3 className="font-semibold text-white truncate mb-1">{playlist.name}</h3>
                {playlist.description && (
                  <p className="text-sm text-gray-400 truncate mb-2">{playlist.description}</p>
                )}
                <div className="flex items-center justify-between text-sm text-gray-500">
                  <span>{formatDuration(playlist.totalDurationSeconds)}</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setEditVideosPlaylist(playlist)}
                      className="p-1.5 hover:bg-gray-700 rounded transition-colors"
                      title="Edit Videos"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                      </svg>
                    </button>
                    <button
                      onClick={() => {
                        setEditingPlaylist(playlist);
                        setShowCreateModal(true);
                      }}
                      className="p-1.5 hover:bg-gray-700 rounded transition-colors"
                      title="Edit Details"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button
                      onClick={() => handleDeletePlaylist(playlist.id)}
                      disabled={deletingId === playlist.id}
                      className="p-1.5 hover:bg-red-600/20 hover:text-red-400 rounded transition-colors disabled:opacity-50"
                      title="Delete"
                    >
                      {deletingId === playlist.id ? (
                        <div className="w-4 h-4 animate-spin rounded-full border-2 border-gray-500 border-t-transparent"></div>
                      ) : (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create/Edit Modal */}
      <CreatePlaylistModal
        isOpen={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          setEditingPlaylist(null);
        }}
        onCreated={handlePlaylistCreated}
        editPlaylist={editingPlaylist}
      />

      {/* Playlist Modal */}
      {showPlaylistModal && selectedPlaylist && (
        <PlaylistModal
          playlist={selectedPlaylist.videos}
          initialIndex={0}
          onClose={() => {
            setShowPlaylistModal(false);
            setSelectedPlaylist(null);
          }}
          onRequestLogin={() => setShowLoginModal(true)}
          playlistInfo={{
            id: selectedPlaylist.id,
            name: selectedPlaylist.name,
            description: selectedPlaylist.description,
            creator: selectedPlaylist.creator,
            isOwner: selectedPlaylist.isOwner,
            shareToken: selectedPlaylist.shareToken,
          }}
        />
      )}

      {/* Edit Videos Modal */}
      {editVideosPlaylist && (
        <EditPlaylistVideosModal
          isOpen={!!editVideosPlaylist}
          onClose={() => setEditVideosPlaylist(null)}
          playlistId={editVideosPlaylist.id}
          playlistName={editVideosPlaylist.name}
          onUpdated={loadPlaylists}
        />
      )}

      {/* Login Modal */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        onSwitchToRegister={() => {
          setShowLoginModal(false);
          setShowRegisterModal(true);
        }}
      />
      <RegisterModal
        isOpen={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        onSuccess={() => setShowRegisterModal(false)}
        onSwitchToLogin={() => {
          setShowRegisterModal(false);
          setShowLoginModal(true);
        }}
      />
    </div>
  );
}
