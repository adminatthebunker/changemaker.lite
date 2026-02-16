import { useState } from 'react';
import type { SocialLink, SocialPlatform } from '../types';
import { PLATFORM_CONFIG, SOCIAL_PLATFORMS, getDisplayText } from '../utils/socialPlatforms';

interface SocialLinksModalProps {
  isOpen: boolean;
  onClose: () => void;
  links: SocialLink[];
  isPublic: boolean;
  onAddLink: (data: { platform: SocialPlatform; url: string; displayName?: string }) => Promise<SocialLink | null>;
  onUpdateLink: (linkId: number, data: { platform?: SocialPlatform; url?: string; displayName?: string }) => Promise<boolean>;
  onDeleteLink: (linkId: number) => Promise<boolean>;
  onMoveLinkUp: (linkId: number) => Promise<boolean>;
  onMoveLinkDown: (linkId: number) => Promise<boolean>;
  onSetVisibility: (isPublic: boolean) => Promise<boolean>;
}

export function SocialLinksModal({
  isOpen,
  onClose,
  links,
  isPublic,
  onAddLink,
  onUpdateLink,
  onDeleteLink,
  onMoveLinkUp,
  onMoveLinkDown,
  onSetVisibility,
}: SocialLinksModalProps) {
  const [newPlatform, setNewPlatform] = useState<SocialPlatform>('twitter');
  const [newUrl, setNewUrl] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editUrl, setEditUrl] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!newUrl.trim()) {
      setError('URL is required');
      return;
    }

    // Basic URL validation
    try {
      const url = new URL(newUrl);
      if (!['http:', 'https:'].includes(url.protocol)) {
        setError('URL must start with http:// or https://');
        return;
      }
    } catch {
      setError('Please enter a valid URL');
      return;
    }

    setLoading(true);
    const result = await onAddLink({
      platform: newPlatform,
      url: newUrl.trim(),
      displayName: newDisplayName.trim() || undefined,
    });
    setLoading(false);

    if (result) {
      setNewUrl('');
      setNewDisplayName('');
      setNewPlatform('twitter');
    } else {
      setError('Failed to add link');
    }
  };

  const handleStartEdit = (link: SocialLink) => {
    setEditingId(link.id);
    setEditUrl(link.url);
    setEditDisplayName(link.displayName || '');
  };

  const handleSaveEdit = async (linkId: number) => {
    setError('');
    setLoading(true);
    const success = await onUpdateLink(linkId, {
      url: editUrl.trim() || undefined,
      displayName: editDisplayName.trim() || undefined,
    });
    setLoading(false);

    if (success) {
      setEditingId(null);
    } else {
      setError('Failed to update link');
    }
  };

  const handleDelete = async (linkId: number) => {
    if (!confirm('Are you sure you want to delete this link?')) return;
    setLoading(true);
    await onDeleteLink(linkId);
    setLoading(false);
  };

  const handleClose = () => {
    setEditingId(null);
    setNewUrl('');
    setNewDisplayName('');
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 rounded-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <h2 className="text-xl font-semibold text-white">Manage Social Links</h2>
          <button
            onClick={handleClose}
            className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          {/* Error Display */}
          {error && (
            <div className="bg-red-500/20 border border-red-500/50 rounded-lg p-3 mb-4">
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}

          {/* Visibility Toggle */}
          <div className="flex items-center justify-between p-3 bg-gray-800 rounded-lg mb-4">
            <div>
              <p className="text-white font-medium">Link Visibility</p>
              <p className="text-sm text-gray-400">
                {isPublic ? 'Anyone can see your links' : 'Only friends can see your links'}
              </p>
            </div>
            <button
              onClick={() => onSetVisibility(!isPublic)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                isPublic ? 'bg-purple-600' : 'bg-gray-600'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  isPublic ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Current Links */}
          {links.length > 0 && (
            <div className="space-y-2 mb-4">
              <h3 className="text-sm font-medium text-gray-400 uppercase tracking-wider">
                Your Links ({links.length}/10)
              </h3>
              {links.map((link, index) => {
                const config = PLATFORM_CONFIG[link.platform];
                const isEditing = editingId === link.id;

                return (
                  <div
                    key={link.id}
                    className="flex items-center gap-2 p-3 bg-gray-800 rounded-lg"
                  >
                    {/* Platform Icon */}
                    <span className="text-xl">{config.icon}</span>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            type="url"
                            value={editUrl}
                            onChange={(e) => setEditUrl(e.target.value)}
                            className="w-full bg-gray-700 text-white rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-purple-500"
                            placeholder="URL"
                          />
                          <input
                            type="text"
                            value={editDisplayName}
                            onChange={(e) => setEditDisplayName(e.target.value)}
                            className="w-full bg-gray-700 text-white rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-purple-500"
                            placeholder="Display name (optional)"
                            maxLength={50}
                          />
                        </div>
                      ) : (
                        <>
                          <p className="text-white text-sm font-medium truncate">
                            {getDisplayText(link.displayName, link.url, link.platform)}
                          </p>
                          <p className="text-gray-500 text-xs truncate">{link.url}</p>
                        </>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1">
                      {isEditing ? (
                        <>
                          <button
                            onClick={() => handleSaveEdit(link.id)}
                            disabled={loading}
                            className="p-1.5 text-green-400 hover:bg-gray-700 rounded transition-colors"
                            title="Save"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="p-1.5 text-gray-400 hover:bg-gray-700 rounded transition-colors"
                            title="Cancel"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </>
                      ) : (
                        <>
                          {/* Move Up */}
                          <button
                            onClick={() => onMoveLinkUp(link.id)}
                            disabled={index === 0 || loading}
                            className="p-1.5 text-gray-400 hover:bg-gray-700 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                            title="Move up"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                            </svg>
                          </button>
                          {/* Move Down */}
                          <button
                            onClick={() => onMoveLinkDown(link.id)}
                            disabled={index === links.length - 1 || loading}
                            className="p-1.5 text-gray-400 hover:bg-gray-700 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                            title="Move down"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </button>
                          {/* Edit */}
                          <button
                            onClick={() => handleStartEdit(link)}
                            disabled={loading}
                            className="p-1.5 text-gray-400 hover:bg-gray-700 rounded transition-colors"
                            title="Edit"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                            </svg>
                          </button>
                          {/* Delete */}
                          <button
                            onClick={() => handleDelete(link.id)}
                            disabled={loading}
                            className="p-1.5 text-red-400 hover:bg-gray-700 rounded transition-colors"
                            title="Delete"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add New Link Form */}
          {links.length < 10 && (
            <form onSubmit={handleAddLink} className="space-y-3">
              <h3 className="text-sm font-medium text-gray-400 uppercase tracking-wider">
                Add New Link
              </h3>

              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newPlatform}
                  onChange={(e) => setNewPlatform(e.target.value as SocialPlatform)}
                  className="col-span-1 bg-gray-800 text-white rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  {SOCIAL_PLATFORMS.map((platform) => (
                    <option key={platform} value={platform}>
                      {PLATFORM_CONFIG[platform].icon} {PLATFORM_CONFIG[platform].name}
                    </option>
                  ))}
                </select>

                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder={PLATFORM_CONFIG[newPlatform].placeholder}
                  className="col-span-2 bg-gray-800 text-white rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <input
                type="text"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="Display name (optional - e.g., @username)"
                maxLength={50}
                className="w-full bg-gray-800 text-white rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
              />

              <button
                type="submit"
                disabled={loading || !newUrl.trim()}
                className="w-full px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                {loading ? 'Adding...' : 'Add Link'}
              </button>
            </form>
          )}

          {links.length >= 10 && (
            <p className="text-center text-gray-500 text-sm">
              Maximum of 10 links reached. Delete a link to add more.
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-gray-800">
          <button
            onClick={handleClose}
            className="w-full px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
