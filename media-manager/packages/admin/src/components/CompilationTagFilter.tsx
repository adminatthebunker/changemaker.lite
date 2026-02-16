import { useState, useMemo, useRef, useEffect } from 'react';

interface Tag {
  id: number;
  name: string;
  displayOrder: number;
}

interface TagCategory {
  id: number;
  name: string;
  displayOrder: number;
  tags: Tag[];
}

interface CompilationTagFilterProps {
  tagCategories: TagCategory[];
  includeTags: number[];
  onIncludeTagsChange: (tagIds: number[]) => void;
  includeTagsMode: 'any' | 'all';
  onIncludeTagsModeChange: (mode: 'any' | 'all') => void;
  excludeTags: number[];
  onExcludeTagsChange: (tagIds: number[]) => void;
}

export function CompilationTagFilter({
  tagCategories,
  includeTags,
  onIncludeTagsChange,
  includeTagsMode,
  onIncludeTagsModeChange,
  excludeTags,
  onExcludeTagsChange,
}: CompilationTagFilterProps) {
  const [showIncludeModal, setShowIncludeModal] = useState(false);
  const [showExcludeModal, setShowExcludeModal] = useState(false);

  // Get tag names from IDs
  const getTagName = (tagId: number): string => {
    for (const category of tagCategories) {
      const tag = category.tags.find(t => t.id === tagId);
      if (tag) return tag.name;
    }
    return `Tag #${tagId}`;
  };

  const removeIncludeTag = (tagId: number) => {
    onIncludeTagsChange(includeTags.filter(id => id !== tagId));
  };

  const removeExcludeTag = (tagId: number) => {
    onExcludeTagsChange(excludeTags.filter(id => id !== tagId));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
        </svg>
        <h4 className="font-medium text-white">Tag Filters</h4>
      </div>

      {/* Include Tags Section */}
      <div className="p-4 bg-gray-700/50 rounded-lg border border-gray-600">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-green-400">Include Tags</span>
            <span className="text-xs text-gray-400">Videos must have these tags</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400">Match:</span>
            <button
              onClick={() => onIncludeTagsModeChange('any')}
              className={`px-2 py-1 text-xs rounded transition-colors ${
                includeTagsMode === 'any'
                  ? 'bg-green-600 text-white'
                  : 'bg-gray-600 text-gray-300 hover:bg-gray-500'
              }`}
            >
              Any
            </button>
            <button
              onClick={() => onIncludeTagsModeChange('all')}
              className={`px-2 py-1 text-xs rounded transition-colors ${
                includeTagsMode === 'all'
                  ? 'bg-green-600 text-white'
                  : 'bg-gray-600 text-gray-300 hover:bg-gray-500'
              }`}
            >
              All
            </button>
          </div>
        </div>

        {/* Selected include tags */}
        <div className="flex flex-wrap gap-2 mb-3">
          {includeTags.length === 0 ? (
            <span className="text-xs text-gray-500 italic">No include filters (all videos eligible)</span>
          ) : (
            includeTags.map(tagId => (
              <span
                key={tagId}
                className="inline-flex items-center gap-1 px-2 py-1 bg-green-600/30 border border-green-500/50 rounded text-xs text-green-300"
              >
                {getTagName(tagId)}
                <button
                  onClick={() => removeIncludeTag(tagId)}
                  className="hover:text-white transition-colors"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ))
          )}
        </div>

        <button
          onClick={() => setShowIncludeModal(true)}
          className="px-3 py-1.5 text-xs bg-green-600/20 border border-green-500/50 text-green-300 rounded hover:bg-green-600/30 transition-colors"
        >
          + Add Include Tags
        </button>
      </div>

      {/* Exclude Tags Section */}
      <div className="p-4 bg-gray-700/50 rounded-lg border border-gray-600">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-red-400">Exclude Tags</span>
            <span className="text-xs text-gray-400">Videos with these tags are excluded</span>
          </div>
        </div>

        {/* Selected exclude tags */}
        <div className="flex flex-wrap gap-2 mb-3">
          {excludeTags.length === 0 ? (
            <span className="text-xs text-gray-500 italic">No exclude filters</span>
          ) : (
            excludeTags.map(tagId => (
              <span
                key={tagId}
                className="inline-flex items-center gap-1 px-2 py-1 bg-red-600/30 border border-red-500/50 rounded text-xs text-red-300"
              >
                {getTagName(tagId)}
                <button
                  onClick={() => removeExcludeTag(tagId)}
                  className="hover:text-white transition-colors"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ))
          )}
        </div>

        <button
          onClick={() => setShowExcludeModal(true)}
          className="px-3 py-1.5 text-xs bg-red-600/20 border border-red-500/50 text-red-300 rounded hover:bg-red-600/30 transition-colors"
        >
          + Add Exclude Tags
        </button>
      </div>

      {/* Include Tags Modal */}
      {showIncludeModal && (
        <TagSelectionModal
          title="Select Tags to Include"
          subtitle="Videos must have these tags to be included"
          categories={tagCategories}
          selectedTags={includeTags}
          disabledTags={excludeTags}
          onTagsChange={onIncludeTagsChange}
          onClose={() => setShowIncludeModal(false)}
          accentColor="green"
        />
      )}

      {/* Exclude Tags Modal */}
      {showExcludeModal && (
        <TagSelectionModal
          title="Select Tags to Exclude"
          subtitle="Videos with these tags will be excluded"
          categories={tagCategories}
          selectedTags={excludeTags}
          disabledTags={includeTags}
          onTagsChange={onExcludeTagsChange}
          onClose={() => setShowExcludeModal(false)}
          accentColor="red"
        />
      )}
    </div>
  );
}

interface TagSelectionModalProps {
  title: string;
  subtitle: string;
  categories: TagCategory[];
  selectedTags: number[];
  disabledTags: number[];
  onTagsChange: (tagIds: number[]) => void;
  onClose: () => void;
  accentColor: 'green' | 'red';
}

function TagSelectionModal({
  title,
  subtitle,
  categories,
  selectedTags,
  disabledTags,
  onTagsChange,
  onClose,
  accentColor,
}: TagSelectionModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Filter categories based on search
  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return categories;

    const query = searchQuery.toLowerCase();
    return categories
      .map(category => ({
        ...category,
        tags: category.tags.filter(tag =>
          tag.name.toLowerCase().includes(query)
        ),
      }))
      .filter(category => category.tags.length > 0);
  }, [categories, searchQuery]);

  // Focus search on mount
  useEffect(() => {
    const timer = setTimeout(() => searchInputRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, []);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const toggleTag = (tagId: number) => {
    if (disabledTags.includes(tagId)) return;

    const newTags = selectedTags.includes(tagId)
      ? selectedTags.filter(id => id !== tagId)
      : [...selectedTags, tagId];
    onTagsChange(newTags);
  };

  const accentClasses = accentColor === 'green'
    ? {
        selected: 'bg-green-600 text-white hover:bg-green-500',
        unselected: 'bg-gray-700 text-gray-300 hover:bg-gray-600',
        disabled: 'bg-gray-800 text-gray-500 cursor-not-allowed opacity-50',
        border: 'border-green-500',
        icon: 'text-green-400',
        button: 'bg-green-600 hover:bg-green-700',
      }
    : {
        selected: 'bg-red-600 text-white hover:bg-red-500',
        unselected: 'bg-gray-700 text-gray-300 hover:bg-gray-600',
        disabled: 'bg-gray-800 text-gray-500 cursor-not-allowed opacity-50',
        border: 'border-red-500',
        icon: 'text-red-400',
        button: 'bg-red-600 hover:bg-red-700',
      };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 rounded-xl w-full max-w-2xl overflow-hidden max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-gray-800 flex-shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg className={`w-5 h-5 ${accentClasses.icon}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
              <div>
                <h2 className="text-lg font-semibold text-white">{title}</h2>
                <p className="text-xs text-gray-400">{subtitle}</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
            >
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          {/* Search Input */}
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search tags..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pl-10 pr-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:${accentClasses.border} focus:ring-1 focus:ring-${accentColor}-500`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-700 rounded"
              >
                <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Body - Scrollable */}
        <div className="p-4 overflow-y-auto flex-1">
          {filteredCategories.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              {searchQuery ? 'No tags match your search' : 'No tags available'}
            </div>
          ) : (
            <div className="space-y-6">
              {filteredCategories.map(category => (
                <div key={category.id}>
                  <div className="text-sm font-medium text-gray-400 uppercase tracking-wider mb-3">
                    {category.name}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {category.tags.map(tag => {
                      const isSelected = selectedTags.includes(tag.id);
                      const isDisabled = disabledTags.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          onClick={() => toggleTag(tag.id)}
                          disabled={isDisabled}
                          title={isDisabled ? 'This tag is already used in the other filter' : undefined}
                          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                            isDisabled
                              ? accentClasses.disabled
                              : isSelected
                              ? accentClasses.selected
                              : accentClasses.unselected
                          }`}
                        >
                          {tag.name}
                          {isSelected && (
                            <span className="ml-1.5 opacity-70">&times;</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-gray-800 flex-shrink-0">
          <span className="text-sm text-gray-400">
            {selectedTags.length} tag{selectedTags.length !== 1 ? 's' : ''} selected
          </span>
          <div className="flex gap-3">
            {selectedTags.length > 0 && (
              <button
                onClick={() => onTagsChange([])}
                className="px-4 py-2 text-sm text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
              >
                Clear All
              </button>
            )}
            <button
              onClick={onClose}
              className={`px-4 py-2 ${accentClasses.button} text-white text-sm font-medium rounded-lg transition-colors`}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
