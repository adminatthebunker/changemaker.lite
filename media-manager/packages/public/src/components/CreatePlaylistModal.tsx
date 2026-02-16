import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import type { PlaylistSummary, CreatePlaylistRequest } from '../types';

interface CreatePlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (playlist: PlaylistSummary) => void;
  editPlaylist?: PlaylistSummary | null;
}

export function CreatePlaylistModal({ isOpen, onClose, onCreated, editPlaylist }: CreatePlaylistModalProps) {
  const { post, put } = useApi();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Sync form state when editPlaylist changes or modal opens
  useEffect(() => {
    if (isOpen) {
      setName(editPlaylist?.name || '');
      setDescription(editPlaylist?.description || '');
      setIsPublic(editPlaylist?.isPublic || false);
      setError('');
    }
  }, [editPlaylist, isOpen]);

  if (!isOpen) return null;

  const isEditing = !!editPlaylist;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const body: CreatePlaylistRequest = {
        name: name.trim(),
        description: description.trim() || undefined,
        isPublic,
      };

      let playlist: PlaylistSummary;
      if (isEditing) {
        playlist = await put<PlaylistSummary>(`/api/playlists/${editPlaylist.id}`, body);
      } else {
        playlist = await post<PlaylistSummary>('/api/playlists', body);
      }

      onCreated(playlist);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save playlist');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setName('');
    setDescription('');
    setIsPublic(false);
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 rounded-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <h2 className="text-xl font-semibold text-white">
            {isEditing ? 'Edit Playlist' : 'Create Playlist'}
          </h2>
          <button
            onClick={handleClose}
            className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-6">
          {error && (
            <div className="bg-red-500/20 border border-red-500/50 rounded-lg p-3 mb-4">
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Playlist Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-gray-800 text-white rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
                placeholder="My Awesome Playlist"
                maxLength={100}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Description <span className="text-gray-500">(optional)</span>
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-gray-800 text-white rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
                placeholder="What's this playlist about?"
                rows={3}
                maxLength={500}
              />
            </div>

            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="isPublic"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="w-5 h-5 rounded bg-gray-800 border-gray-700 text-purple-500 focus:ring-purple-500 focus:ring-offset-0"
              />
              <label htmlFor="isPublic" className="text-gray-300">
                Make this playlist public
              </label>
            </div>

            {isPublic && (
              <p className="text-sm text-gray-500 -mt-2 ml-8">
                Public playlists can be viewed by anyone and may appear on the Curated page
              </p>
            )}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !name.trim()}
                className="flex-1 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                {loading ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Playlist'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
