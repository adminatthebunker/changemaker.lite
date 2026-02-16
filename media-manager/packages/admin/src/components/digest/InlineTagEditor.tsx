import { useState, useRef, useEffect, useCallback } from 'react';

interface InlineTagEditorProps {
  tags: string[];
  onSave: (tags: string[]) => Promise<void>;
  onCancel: () => void;
  suggestedTags?: string[];
  title?: string;
}

export function InlineTagEditor({
  tags,
  onSave,
  onCancel,
  suggestedTags = [],
  title = 'Edit Tags',
}: InlineTagEditorProps) {
  const [editedTags, setEditedTags] = useState<string[]>(tags);
  const [inputValue, setInputValue] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Handle click outside to cancel
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onCancel();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onCancel]);

  const handleAddTag = useCallback(() => {
    const trimmed = inputValue.trim().toLowerCase();
    if (trimmed && !editedTags.includes(trimmed)) {
      setEditedTags([...editedTags, trimmed]);
      setInputValue('');
    }
  }, [inputValue, editedTags]);

  const handleRemoveTag = useCallback((tag: string) => {
    setEditedTags(editedTags.filter(t => t !== tag));
  }, [editedTags]);

  const handleAddSuggestedTag = useCallback((tag: string) => {
    if (!editedTags.includes(tag)) {
      setEditedTags([...editedTags, tag]);
    }
  }, [editedTags]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddTag();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    } else if (e.key === 'Backspace' && inputValue === '' && editedTags.length > 0) {
      // Remove last tag on backspace when input is empty
      setEditedTags(editedTags.slice(0, -1));
    }
  }, [handleAddTag, onCancel, inputValue, editedTags]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(editedTags);
    } finally {
      setSaving(false);
    }
  };

  // Filter suggested tags to exclude already added ones
  const filteredSuggestions = suggestedTags.filter(t => !editedTags.includes(t)).slice(0, 6);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 bg-gray-900/95 z-20 p-2 flex flex-col rounded-lg"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">
          {title}
        </span>
        <button
          onClick={onCancel}
          className="text-gray-500 hover:text-white p-0.5"
          title="Cancel (Esc)"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Tag list */}
      <div className="flex flex-wrap gap-1 mb-2 max-h-16 overflow-y-auto">
        {editedTags.map(tag => (
          <span
            key={tag}
            className="text-[10px] bg-gray-700 text-gray-200 px-1.5 py-0.5 rounded flex items-center gap-1 group"
          >
            {tag}
            <button
              onClick={() => handleRemoveTag(tag)}
              className="text-gray-400 hover:text-red-400 opacity-60 group-hover:opacity-100"
            >
              <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </span>
        ))}
        {editedTags.length === 0 && (
          <span className="text-[10px] text-gray-500 italic">No tags added</span>
        )}
      </div>

      {/* Input */}
      <div className="flex gap-1 mb-2">
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type tag + Enter..."
          className="flex-1 text-xs bg-gray-800 text-white px-2 py-1 rounded border border-gray-600 focus:border-cyan-500 outline-none"
        />
        <button
          onClick={handleAddTag}
          disabled={!inputValue.trim()}
          className="text-xs px-2 py-1 bg-gray-700 text-white rounded hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
          title="Add tag"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        </button>
      </div>

      {/* Suggested tags */}
      {filteredSuggestions.length > 0 && (
        <div className="mb-2">
          <span className="text-[9px] text-gray-500 uppercase tracking-wide">Suggestions:</span>
          <div className="flex flex-wrap gap-1 mt-1">
            {filteredSuggestions.map(tag => (
              <button
                key={tag}
                onClick={() => handleAddSuggestedTag(tag)}
                className="text-[9px] bg-gray-700/50 text-gray-400 px-1.5 py-0.5 rounded hover:bg-gray-600 hover:text-white transition-colors"
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex justify-end gap-2 mt-auto pt-1 border-t border-gray-700">
        <button
          onClick={onCancel}
          className="text-xs px-2 py-1 text-gray-400 hover:text-white"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="text-xs px-3 py-1 bg-cyan-600 text-white rounded hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-wait"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  );
}
