import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import type { PlaylistSummary, PlaylistsResponse, PublicMedia } from '../types';

interface AddToPlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  media: PublicMedia;
  onOpenCreatePlaylist: () => void;
}

export function AddToPlaylistModal({ isOpen, onClose, media, onOpenCreatePlaylist }: AddToPlaylistModalProps) {
  const { get, post } = useApi();
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadPlaylists();
    }
  }, [isOpen]);

  const loadPlaylists = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await get<PlaylistsResponse>('/api/playlists/my');
      setPlaylists(response.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load playlists');
    } finally {
      setLoading(false);
    }
  };

  const handleAddToPlaylist = async (playlistId: number, playlistName: string) => {
    setAddingTo(playlistId);
    setError('');
    setSuccess(null);
    try {
      await post(`/api/playlists/${playlistId}/videos`, { mediaId: media.id });
      setSuccess(`Added to "${playlistName}"`);
      // Auto-close after success
      setTimeout(() => {
        onClose();
        setSuccess(null);
      }, 1500);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to add to playlist';
      if (errorMsg.includes('already in playlist')) {
        setError('This video is already in that playlist');
      } else {
        setError(errorMsg);
      }
    } finally {
      setAddingTo(null);
    }
  };

  if (!isOpen) return null;

  // Get title from filename
  const mediaTitle = media.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\s*\[[^\]]*\]\s*/g, ' ')
    .trim();

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 rounded-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <h2 className="text-xl font-semibold text-white">Add to Playlist</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-4">
          {/* Video being added */}
          <div className="flex items-center gap-3 p-3 bg-gray-800/50 rounded-lg mb-4">
            <div className="w-16 h-10 bg-gray-700 rounded overflow-hidden flex-shrink-0">
              {media.thumbnailPath && (
                <img
                  src={media.thumbnailUrl || `/api/public/media/${media.id}/thumbnail`}
                  alt=""
                  className="w-full h-full object-cover"
                />
              )}
            </div>
            <p className="text-sm text-gray-300 truncate flex-1">{mediaTitle}</p>
          </div>

          {/* Success message */}
          {success && (
            <div className="bg-green-500/20 border border-green-500/50 rounded-lg p-3 mb-4">
              <p className="text-green-400 text-sm flex items-center gap-2">
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                {success}
              </p>
            </div>
          )}

          {/* Error message */}
          {error && (
            <div className="bg-red-500/20 border border-red-500/50 rounded-lg p-3 mb-4">
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}

          {/* Playlist list */}
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
            </div>
          ) : playlists.length === 0 ? (
            <div className="text-center py-8">
              <svg className="w-12 h-12 mx-auto text-gray-600 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
              <p className="text-gray-400 mb-4">You don't have any playlists yet</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {playlists.map((playlist) => (
                <button
                  key={playlist.id}
                  onClick={() => handleAddToPlaylist(playlist.id, playlist.name)}
                  disabled={addingTo !== null}
                  className="w-full flex items-center gap-3 p-3 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors disabled:opacity-50"
                >
                  <div className="w-10 h-10 bg-gradient-to-br from-purple-600 to-pink-600 rounded flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                    </svg>
                  </div>
                  <div className="flex-1 text-left">
                    <p className="text-white font-medium truncate">{playlist.name}</p>
                    <p className="text-xs text-gray-500">
                      {playlist.videoCount} video{playlist.videoCount !== 1 ? 's' : ''}
                      {playlist.isPublic && <span className="ml-2 text-purple-400">Public</span>}
                    </p>
                  </div>
                  {addingTo === playlist.id ? (
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-purple-500"></div>
                  ) : (
                    <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Create new playlist button */}
          <button
            onClick={() => {
              onClose();
              onOpenCreatePlaylist();
            }}
            className="w-full mt-4 flex items-center justify-center gap-2 p-3 border-2 border-dashed border-gray-700 hover:border-purple-500 rounded-lg transition-colors text-gray-400 hover:text-purple-400"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Create New Playlist
          </button>
        </div>
      </div>
    </div>
  );
}
