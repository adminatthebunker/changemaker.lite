import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import type { PublicMedia, CreateWatchPartyResponse } from '../types';

interface CreateWatchPartyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (partyId: number, inviteUrl: string) => void;
  preselectedMedia?: PublicMedia | null;
}

export function CreateWatchPartyModal({
  isOpen,
  onClose,
  onCreated,
  preselectedMedia,
}: CreateWatchPartyModalProps) {
  const { get, post } = useApi();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicMedia[]>([]);
  const [selectedMedia, setSelectedMedia] = useState<PublicMedia | null>(preselectedMedia || null);
  const [maxParticipants, setMaxParticipants] = useState(20);
  const [allowChat, setAllowChat] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedMedia(preselectedMedia || null);
      setSearchQuery('');
      setSearchResults([]);
      setMaxParticipants(20);
      setAllowChat(true);
      setError(null);
    }
  }, [isOpen, preselectedMedia]);

  // Search for videos
  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        search: searchQuery,
        limit: '20',
      });
      const response = await get<{ data: PublicMedia[] }>(`/api/public/media?${params}`);
      setSearchResults(response.data);
    } catch (err) {
      setError('Failed to search videos');
    } finally {
      setIsSearching(false);
    }
  };

  // Create party
  const handleCreate = async () => {
    if (!selectedMedia) {
      setError('Please select a video');
      return;
    }

    setIsCreating(true);
    setError(null);

    try {
      const response = await post<CreateWatchPartyResponse>('/api/watch-party', {
        mediaId: selectedMedia.id,
        maxParticipants,
        allowChat,
      });

      onCreated(response.party.id, response.inviteUrl);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create party');
    } finally {
      setIsCreating(false);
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
      <div className="relative bg-gray-900 rounded-xl w-full max-w-lg mx-4 max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <h2 className="text-lg font-semibold text-white">Create Watch Party</h2>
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
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Selected video */}
          {selectedMedia ? (
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="flex items-start gap-4">
                {selectedMedia.thumbnailPath && (
                  <img
                    src={`/api/public/media/${selectedMedia.id}/thumbnail`}
                    alt=""
                    className="w-24 h-16 object-cover rounded"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white font-medium truncate">
                    {selectedMedia.filename}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    {selectedMedia.durationSeconds
                      ? `${Math.floor(selectedMedia.durationSeconds / 60)}:${String(selectedMedia.durationSeconds % 60).padStart(2, '0')}`
                      : 'Unknown duration'}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedMedia(null)}
                  className="text-gray-400 hover:text-white"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Search */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Select a Video
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    placeholder="Search videos..."
                    className="flex-1 bg-gray-800 text-white text-sm rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <button
                    onClick={handleSearch}
                    disabled={isSearching}
                    className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg transition-colors"
                  >
                    {isSearching ? 'Searching...' : 'Search'}
                  </button>
                </div>
              </div>

              {/* Search results */}
              {searchResults.length > 0 && (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {searchResults.map((media) => (
                    <button
                      key={media.id}
                      onClick={() => setSelectedMedia(media)}
                      className="w-full flex items-center gap-3 p-2 rounded-lg bg-gray-800 hover:bg-gray-700 transition-colors text-left"
                    >
                      {media.thumbnailPath && (
                        <img
                          src={`/api/public/media/${media.id}/thumbnail`}
                          alt=""
                          className="w-16 h-10 object-cover rounded"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-white truncate">{media.filename}</p>
                        <p className="text-xs text-gray-400">
                          {media.category} - {media.viewCount} views
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Settings */}
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Max Participants
              </label>
              <select
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(parseInt(e.target.value))}
                className="w-full bg-gray-800 text-white text-sm rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
              >
                <option value={5}>5 people</option>
                <option value={10}>10 people</option>
                <option value={20}>20 people</option>
                <option value={50}>50 people</option>
              </select>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-300">Enable Chat</span>
              <button
                onClick={() => setAllowChat(!allowChat)}
                className={`w-11 h-6 rounded-full transition-colors ${
                  allowChat ? 'bg-purple-600' : 'bg-gray-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    allowChat ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="bg-red-500/20 border border-red-500/50 rounded-lg px-4 py-3">
              <p className="text-sm text-red-400">{error}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-800">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-300 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={!selectedMedia || isCreating}
            className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            {isCreating ? 'Creating...' : 'Create Party'}
          </button>
        </div>
      </div>
    </div>
  );
}
