import { useState, useEffect, useCallback } from 'react';

interface ClipTag {
  id: number;
  clipId: number;
  tagId: number;
  source: 'auto' | 'manual' | 'frame_inherit';
  tagName: string;
  categoryName: string;
}

interface Tag {
  id: number;
  categoryId: number;
  name: string;
}

interface TagCategory {
  id: number;
  name: string;
}

interface ClipTagEditorProps {
  digestId: number;
  clipId: number;
  compact?: boolean;
  onTagsChange?: () => void;
}

export function ClipTagEditor({
  digestId,
  clipId,
  compact = false,
  onTagsChange,
}: ClipTagEditorProps) {
  const [clipTags, setClipTags] = useState<ClipTag[]>([]);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [categories, setCategories] = useState<TagCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);
  const [processing, setProcessing] = useState<Set<number>>(new Set());

  const getAuthHeaders = useCallback(() => {
    const token = localStorage.getItem('accessToken');
    return {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }, []);

  const loadClipTags = useCallback(async () => {
    try {
      const res = await fetch(`/api/digests/${digestId}/clips/${clipId}/tags`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setClipTags(data.tags || []);
      }
    } catch (err) {
      console.error('Failed to load clip tags:', err);
    }
  }, [digestId, clipId, getAuthHeaders]);

  const loadAvailableTags = useCallback(async () => {
    try {
      const [categoriesRes, tagsRes] = await Promise.all([
        fetch('/api/admin/tags/categories', { headers: getAuthHeaders() }),
        fetch('/api/admin/tags', { headers: getAuthHeaders() }),
      ]);

      if (categoriesRes.ok) {
        const data = await categoriesRes.json();
        setCategories(data.data || []);
      }
      if (tagsRes.ok) {
        const data = await tagsRes.json();
        setAvailableTags(data.data || []);
      }
    } catch (err) {
      console.error('Failed to load available tags:', err);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    async function init() {
      setLoading(true);
      await Promise.all([loadClipTags(), loadAvailableTags()]);
      setLoading(false);
    }
    init();
  }, [loadClipTags, loadAvailableTags]);

  const handleAddTag = async () => {
    if (!selectedTagId) return;

    setProcessing(prev => new Set(prev).add(selectedTagId));
    try {
      const res = await fetch(`/api/digests/${digestId}/clips/${clipId}/tags`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ tagId: selectedTagId, source: 'manual' }),
      });

      if (res.ok) {
        await loadClipTags();
        setShowAddModal(false);
        setSelectedTagId(null);
        onTagsChange?.();
      }
    } catch (err) {
      console.error('Failed to add tag:', err);
    } finally {
      setProcessing(prev => {
        const next = new Set(prev);
        next.delete(selectedTagId);
        return next;
      });
    }
  };

  const handleRemoveTag = async (tagId: number) => {
    setProcessing(prev => new Set(prev).add(tagId));
    try {
      const res = await fetch(`/api/digests/${digestId}/clips/${clipId}/tags/${tagId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });

      if (res.ok) {
        setClipTags(prev => prev.filter(t => t.tagId !== tagId));
        onTagsChange?.();
      }
    } catch (err) {
      console.error('Failed to remove tag:', err);
    } finally {
      setProcessing(prev => {
        const next = new Set(prev);
        next.delete(tagId);
        return next;
      });
    }
  };

  // Filter out already-assigned tags
  const assignedTagIds = new Set(clipTags.map(ct => ct.tagId));
  const availableToAdd = availableTags.filter(t => !assignedTagIds.has(t.id));

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-gray-400 text-sm">
        <div className="animate-spin w-4 h-4 border-2 border-purple-500 border-t-transparent rounded-full" />
        Loading tags...
      </div>
    );
  }

  if (compact) {
    return (
      <div className="flex items-center gap-1 flex-wrap">
        {clipTags.map(tag => (
          <span
            key={tag.id}
            className={`
              inline-flex items-center gap-1 text-xs rounded
              ${tag.source === 'manual' ? 'bg-purple-500/20 text-purple-300' : 'bg-gray-700 text-gray-300'}
              ${processing.has(tag.tagId) ? 'opacity-50' : ''}
            `}
          >
            <span className="px-1.5 py-0.5">{tag.tagName}</span>
            <button
              onClick={() => handleRemoveTag(tag.tagId)}
              disabled={processing.has(tag.tagId)}
              className="p-0.5 hover:bg-red-500/30 text-red-400 hover:text-red-300 transition-colors rounded-r"
              title="Remove tag"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </span>
        ))}
        <button
          onClick={() => setShowAddModal(true)}
          className="p-1 text-gray-400 hover:text-purple-400 transition-colors"
          title="Add tag"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        </button>

        {/* Add Modal */}
        {showAddModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowAddModal(false)}>
            <div className="bg-gray-800 rounded-lg p-4 w-full max-w-sm mx-4 border border-gray-700" onClick={e => e.stopPropagation()}>
              <h3 className="text-lg font-medium text-white mb-3">Add Tag to Clip</h3>
              <select
                value={selectedTagId || ''}
                onChange={(e) => setSelectedTagId(parseInt(e.target.value))}
                className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 mb-3"
              >
                <option value="">Select a tag</option>
                {categories.map(cat => (
                  <optgroup key={cat.id} label={cat.name}>
                    {availableToAdd
                      .filter(t => t.categoryId === cat.id)
                      .map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 text-sm bg-gray-700 text-white rounded hover:bg-gray-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddTag}
                  disabled={!selectedTagId || processing.size > 0}
                  className="px-3 py-1.5 text-sm bg-purple-600 text-white rounded hover:bg-purple-700 transition-colors disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Full view
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium text-gray-400">Clip Tags</h4>
        <button
          onClick={() => setShowAddModal(true)}
          className="text-sm text-purple-400 hover:text-purple-300 transition-colors flex items-center gap-1"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Tag
        </button>
      </div>

      {clipTags.length === 0 ? (
        <p className="text-gray-500 text-sm">No tags assigned to this clip</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {clipTags.map(tag => (
            <div
              key={tag.id}
              className={`
                inline-flex items-center gap-2 px-2 py-1 rounded text-sm
                ${tag.source === 'manual' ? 'bg-purple-500/20 text-purple-300' : 'bg-gray-700 text-gray-300'}
                ${processing.has(tag.tagId) ? 'opacity-50' : ''}
              `}
            >
              <span className="text-xs text-gray-500">{tag.categoryName}</span>
              <span>{tag.tagName}</span>
              <button
                onClick={() => handleRemoveTag(tag.tagId)}
                disabled={processing.has(tag.tagId)}
                className="p-0.5 hover:bg-red-500/30 text-red-400 hover:text-red-300 transition-colors rounded"
                title="Remove tag"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowAddModal(false)}>
          <div className="bg-gray-800 rounded-lg p-5 w-full max-w-md mx-4 border border-gray-700" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">Add Tag to Clip</h3>

            {availableToAdd.length === 0 ? (
              <p className="text-gray-400 text-sm mb-4">All available tags are already assigned to this clip.</p>
            ) : (
              <div className="mb-4">
                <label className="block text-sm text-gray-400 mb-1">Select tag:</label>
                <select
                  value={selectedTagId || ''}
                  onChange={(e) => setSelectedTagId(parseInt(e.target.value))}
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">Choose a tag</option>
                  {categories.map(cat => {
                    const catTags = availableToAdd.filter(t => t.categoryId === cat.id);
                    if (catTags.length === 0) return null;
                    return (
                      <optgroup key={cat.id} label={cat.name}>
                        {catTags.map(t => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setSelectedTagId(null);
                }}
                className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleAddTag}
                disabled={!selectedTagId || processing.size > 0}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50"
              >
                Add Tag
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ClipTagEditor;
