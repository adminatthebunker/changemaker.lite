import { useState, useEffect, useCallback } from 'react';

// Types
interface ContentItem {
  id: number;
  filename: string;
  thumbnailPath?: string;
  tagCount: number;
}

interface TagCategory {
  id: number;
  name: string;
  displayOrder: number;
  tags: Tag[];
}

interface Tag {
  id: number;
  categoryId: number;
  name: string;
  displayOrder: number;
  usageCount?: number;
}

type ContentType = 'public' | 'library';
type ApplyMode = 'add' | 'replace';

const API_BASE = '/api';

export default function ManualTagsTab() {
  // Content selection state
  const [contentType, setContentType] = useState<ContentType>('public');
  const [content, setContent] = useState<ContentItem[]>([]);
  const [selectedContentIds, setSelectedContentIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Tag selection state
  const [categories, setCategories] = useState<TagCategory[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<Set<number>>(new Set());
  const [expandedCategories, setExpandedCategories] = useState<Set<number>>(new Set());
  const [tagSearchTerm, setTagSearchTerm] = useState('');

  // Apply state
  const [applyMode, setApplyMode] = useState<ApplyMode>('add');
  const [isApplying, setIsApplying] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [applyResult, setApplyResult] = useState<{ applied: number; skipped: number } | null>(null);

  // Pagination
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const limit = 50;

  // Load content list
  const loadContent = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const searchParam = searchTerm ? `&search=${encodeURIComponent(searchTerm)}` : '';
      const res = await fetch(
        `${API_BASE}/admin/tags/content?type=${contentType}&limit=${limit}&offset=${offset}${searchParam}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.ok) {
        const data = await res.json();
        setContent(data.items || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error('Failed to load content:', err);
    } finally {
      setLoading(false);
    }
  }, [contentType, offset, searchTerm]);

  // Load tags grouped by category
  const loadTags = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${API_BASE}/tags`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories || []);
        // Expand all categories by default
        setExpandedCategories(new Set(data.categories?.map((c: TagCategory) => c.id) || []));
      }
    } catch (err) {
      console.error('Failed to load tags:', err);
    }
  }, []);

  useEffect(() => {
    loadContent();
  }, [loadContent]);

  useEffect(() => {
    loadTags();
  }, [loadTags]);

  // Reset selection when content type changes
  useEffect(() => {
    setSelectedContentIds(new Set());
    setOffset(0);
  }, [contentType]);

  // Content selection handlers
  const toggleContentSelection = (id: number) => {
    setSelectedContentIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAllContent = () => {
    setSelectedContentIds(new Set(content.map(c => c.id)));
  };

  const clearContentSelection = () => {
    setSelectedContentIds(new Set());
  };

  // Tag selection handlers
  const toggleTagSelection = (id: number) => {
    setSelectedTagIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleCategoryExpanded = (id: number) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAllTagsInCategory = (categoryId: number) => {
    const category = categories.find(c => c.id === categoryId);
    if (!category) return;

    setSelectedTagIds(prev => {
      const next = new Set(prev);
      category.tags.forEach(t => next.add(t.id));
      return next;
    });
  };

  const clearTagSelection = () => {
    setSelectedTagIds(new Set());
  };

  // Apply tags
  const applyTags = async () => {
    if (selectedContentIds.size === 0 || selectedTagIds.size === 0) return;

    setIsApplying(true);
    setShowConfirmModal(false);

    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${API_BASE}/admin/tags/bulk-apply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          contentType,
          contentIds: Array.from(selectedContentIds),
          tagIds: Array.from(selectedTagIds),
          mode: applyMode,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setApplyResult({ applied: data.applied, skipped: data.skipped });
        // Refresh content list to update tag counts
        loadContent();
        // Clear selections
        setSelectedContentIds(new Set());
        setSelectedTagIds(new Set());
      } else {
        const error = await res.json();
        alert(error.error || 'Failed to apply tags');
      }
    } catch (err) {
      console.error('Failed to apply tags:', err);
      alert('Failed to apply tags');
    } finally {
      setIsApplying(false);
    }
  };

  // Get selected tag names for confirmation
  const getSelectedTagNames = () => {
    const names: string[] = [];
    categories.forEach(category => {
      category.tags.forEach(tag => {
        if (selectedTagIds.has(tag.id)) {
          names.push(`${category.name}: ${tag.name}`);
        }
      });
    });
    return names;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Apply Tags Manually</h2>
            <p className="text-sm text-gray-400">Select videos and tags to apply them in bulk</p>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-gray-400">
              <span className="text-purple-400 font-medium">{selectedContentIds.size}</span> videos selected
            </span>
            <span className="text-gray-400">
              <span className="text-purple-400 font-medium">{selectedTagIds.size}</span> tags selected
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left side: Video Selection */}
        <div className="lg:col-span-2 space-y-4">
          {/* Filters */}
          <div className="flex items-center gap-4 flex-wrap">
            <div>
              <label className="text-sm text-gray-400 mr-2">Source:</label>
              <select
                value={contentType}
                onChange={(e) => setContentType(e.target.value as ContentType)}
                className="bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 focus:ring-2 focus:ring-purple-500"
              >
                <option value="public">Public Media</option>
                <option value="library">Library Videos</option>
              </select>
            </div>
            <div className="flex-1">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search videos..."
                className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 focus:ring-2 focus:ring-purple-500"
              />
            </div>
            <div className="flex items-center gap-2">
              {selectedContentIds.size > 0 && (
                <span className="text-sm text-gray-400">
                  {selectedContentIds.size} selected
                </span>
              )}
              <button
                onClick={selectAllContent}
                className="px-3 py-2 text-sm bg-gray-700 text-white rounded-lg hover:bg-gray-600"
              >
                Select All
              </button>
              {selectedContentIds.size > 0 && (
                <button
                  onClick={clearContentSelection}
                  className="px-3 py-2 text-sm bg-gray-700 text-white rounded-lg hover:bg-gray-600"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Content Grid */}
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
            </div>
          ) : content.length === 0 ? (
            <div className="bg-gray-800 rounded-lg p-8 text-center border border-gray-700">
              <p className="text-gray-400">No content found</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {content.map(item => (
                  <ContentCard
                    key={item.id}
                    item={item}
                    isSelected={selectedContentIds.has(item.id)}
                    onToggle={() => toggleContentSelection(item.id)}
                  />
                ))}
              </div>

              {/* Pagination */}
              {total > limit && (
                <div className="flex items-center justify-center gap-4">
                  <button
                    onClick={() => setOffset(Math.max(0, offset - limit))}
                    disabled={offset === 0}
                    className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Previous
                  </button>
                  <span className="text-gray-400">
                    {offset + 1} - {Math.min(offset + limit, total)} of {total}
                  </span>
                  <button
                    onClick={() => setOffset(offset + limit)}
                    disabled={offset + limit >= total}
                    className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right side: Tag Selection */}
        <div className="space-y-4">
          <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-white">Tags to Apply</h3>
              {selectedTagIds.size > 0 && (
                <button
                  onClick={clearTagSelection}
                  className="text-sm text-gray-400 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Tag search */}
            <div className="mb-4">
              <input
                type="text"
                value={tagSearchTerm}
                onChange={(e) => setTagSearchTerm(e.target.value)}
                placeholder="Search tags..."
                className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 focus:ring-2 focus:ring-purple-500 text-sm"
              />
            </div>

            {/* Apply mode toggle */}
            <div className="mb-4">
              <label className="text-sm text-gray-400">Apply mode:</label>
              <div className="flex gap-2 mt-1">
                <button
                  onClick={() => setApplyMode('add')}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm transition-colors ${
                    applyMode === 'add'
                      ? 'bg-purple-600 text-white'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                >
                  Add to existing
                </button>
                <button
                  onClick={() => setApplyMode('replace')}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm transition-colors ${
                    applyMode === 'replace'
                      ? 'bg-red-600 text-white'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                >
                  Replace all
                </button>
              </div>
            </div>

            {/* Category/Tag list */}
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {categories.length === 0 ? (
                <p className="text-gray-500 text-sm">No tags available</p>
              ) : (
                (() => {
                  const searchLower = tagSearchTerm.toLowerCase().trim();
                  const filteredCategories = searchLower
                    ? categories.map(category => ({
                        ...category,
                        tags: category.tags.filter(tag =>
                          tag.name.toLowerCase().includes(searchLower) ||
                          category.name.toLowerCase().includes(searchLower)
                        ),
                      })).filter(category => category.tags.length > 0)
                    : categories;

                  if (filteredCategories.length === 0) {
                    return <p className="text-gray-500 text-sm">No tags match your search</p>;
                  }

                  return filteredCategories.map(category => (
                    <div key={category.id} className="border border-gray-700 rounded-lg overflow-hidden">
                      <button
                        onClick={() => toggleCategoryExpanded(category.id)}
                        className="w-full px-3 py-2 bg-gray-700 text-left flex items-center justify-between hover:bg-gray-600 transition-colors"
                      >
                        <span className="text-white font-medium">{category.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400">{category.tags.length} tags</span>
                          <svg
                            className={`w-4 h-4 text-gray-400 transition-transform ${
                              expandedCategories.has(category.id) ? 'rotate-180' : ''
                            }`}
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </div>
                      </button>

                      {(expandedCategories.has(category.id) || searchLower) && (
                        <div className="p-2 bg-gray-800 space-y-1">
                          {!searchLower && (
                            <button
                              onClick={() => selectAllTagsInCategory(category.id)}
                              className="text-xs text-purple-400 hover:text-purple-300 mb-1"
                            >
                              Select all in category
                            </button>
                          )}
                          <div className="flex flex-wrap gap-1">
                            {category.tags.map(tag => (
                              <button
                                key={tag.id}
                                onClick={() => toggleTagSelection(tag.id)}
                                className={`px-2 py-1 rounded text-sm transition-colors ${
                                  selectedTagIds.has(tag.id)
                                    ? 'bg-purple-600 text-white'
                                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                                }`}
                              >
                                {tag.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ));
                })()
              )}
            </div>
          </div>

          {/* Apply Button */}
          <button
            onClick={() => setShowConfirmModal(true)}
            disabled={selectedContentIds.size === 0 || selectedTagIds.size === 0 || isApplying}
            className="w-full px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
          >
            {isApplying ? (
              <span className="flex items-center justify-center gap-2">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                Applying...
              </span>
            ) : (
              `Apply ${selectedTagIds.size} Tag${selectedTagIds.size !== 1 ? 's' : ''} to ${selectedContentIds.size} Video${selectedContentIds.size !== 1 ? 's' : ''}`
            )}
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="bg-gray-900 rounded-lg p-6 max-w-lg w-full mx-4 border border-gray-700">
            <h3 className="text-xl font-bold text-white mb-4">Apply Tags Confirmation</h3>

            <div className="space-y-4 text-gray-300">
              <p>
                You are about to apply <span className="text-purple-400 font-medium">{selectedTagIds.size} tag{selectedTagIds.size !== 1 ? 's' : ''}</span> to{' '}
                <span className="text-purple-400 font-medium">{selectedContentIds.size} video{selectedContentIds.size !== 1 ? 's' : ''}</span>:
              </p>

              <div className="bg-gray-800 rounded-lg p-3 max-h-32 overflow-y-auto">
                <div className="flex flex-wrap gap-1">
                  {getSelectedTagNames().map((name, idx) => (
                    <span key={idx} className="px-2 py-1 bg-purple-600/30 text-purple-300 rounded text-sm">
                      {name}
                    </span>
                  ))}
                </div>
              </div>

              <div className={`px-3 py-2 rounded-lg ${applyMode === 'replace' ? 'bg-red-900/30 text-red-300' : 'bg-blue-900/30 text-blue-300'}`}>
                <strong>Mode:</strong> {applyMode === 'add' ? 'Add to existing tags' : 'Replace all existing tags'}
                {applyMode === 'replace' && (
                  <p className="text-sm mt-1">Warning: This will remove all existing tags from the selected videos.</p>
                )}
              </div>

              <p className="text-sm text-gray-500">
                This will create up to {selectedContentIds.size * selectedTagIds.size} tag associations.
                {applyMode === 'add' && ' Videos that already have these tags will be skipped.'}
              </p>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={applyTags}
                className={`px-4 py-2 text-white rounded-lg transition-colors ${
                  applyMode === 'replace'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-green-600 hover:bg-green-700'
                }`}
              >
                Apply Tags
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Result Modal */}
      {applyResult && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="bg-gray-900 rounded-lg p-6 max-w-md w-full mx-4 border border-gray-700">
            <div className="text-center">
              <div className="w-16 h-16 bg-green-600/20 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Tags Applied Successfully</h3>
              <p className="text-gray-400">
                Applied <span className="text-green-400 font-medium">{applyResult.applied}</span> tag associations
                {applyResult.skipped > 0 && (
                  <span> ({applyResult.skipped} skipped as duplicates)</span>
                )}
              </p>
            </div>
            <button
              onClick={() => setApplyResult(null)}
              className="w-full mt-6 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Helper to get thumbnail URL from path
function getThumbnailUrl(thumbnailPath: string | undefined): string | null {
  if (!thumbnailPath) return null;
  const filename = thumbnailPath.split('/').pop();
  if (!filename) return null;
  return `http://localhost:8081/thumbnails/${encodeURIComponent(filename)}`;
}

// Content card component
function ContentCard({
  item,
  isSelected,
  onToggle,
}: {
  item: ContentItem;
  isSelected: boolean;
  onToggle: () => void;
}) {
  const [imageError, setImageError] = useState(false);
  const thumbnailUrl = getThumbnailUrl(item.thumbnailPath);

  return (
    <div
      onClick={onToggle}
      className={`relative bg-gray-800 rounded-lg overflow-hidden cursor-pointer transition-all ${
        isSelected ? 'ring-2 ring-purple-500' : 'hover:ring-1 hover:ring-gray-600'
      }`}
    >
      {/* Thumbnail */}
      <div className="aspect-video bg-gray-900 relative">
        {thumbnailUrl && !imageError ? (
          <img
            src={thumbnailUrl}
            alt={item.filename}
            className="w-full h-full object-cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-600">
            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
        )}

        {/* Selection checkbox */}
        <div className={`absolute top-2 left-2 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
          isSelected ? 'bg-purple-500 border-purple-500' : 'bg-black/50 border-white'
        }`}>
          {isSelected && (
            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </div>

        {/* Tag count badge */}
        <div className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-xs font-medium ${
          item.tagCount > 0 ? 'bg-green-500/80 text-white' : 'bg-yellow-500/80 text-black'
        }`}>
          {item.tagCount}
        </div>
      </div>

      {/* Filename */}
      <div className="p-1.5">
        <p className="text-xs text-white truncate" title={item.filename}>
          {item.filename}
        </p>
      </div>
    </div>
  );
}
