import { useState, useEffect } from 'react';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../contexts/AuthContext';
import type { TagsResponse, TagCategory } from '../../types';

export function TagSettings() {
  const { get, put } = useApi();
  const { user } = useAuth();
  const [categories, setCategories] = useState<TagCategory[]>([]);
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');

  // Load tags and user preferences
  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      try {
        // Fetch all tags
        const tagsResponse = await get<TagsResponse>('/api/public/tags');
        setCategories(tagsResponse.categories);

        // Fetch user's saved preferences if logged in
        if (user) {
          try {
            const prefsResponse = await get<{ tagIds: number[] }>('/api/user/tag-preferences');
            setSelectedTags(prefsResponse.tagIds || []);
          } catch {
            // No preferences saved yet
            setSelectedTags([]);
          }
        }
      } catch (err) {
        console.error('Failed to load tags:', err);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, [get, user]);

  // Save preferences when tags change
  useEffect(() => {
    if (!user || isLoading) return;

    const savePreferences = async () => {
      setIsSaving(true);
      try {
        await put('/api/user/tag-preferences', { tagIds: selectedTags });
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus('idle'), 2000);
      } catch (err) {
        console.error('Failed to save preferences:', err);
        setSaveStatus('error');
        setTimeout(() => setSaveStatus('idle'), 3000);
      } finally {
        setIsSaving(false);
      }
    };

    // Debounce saves
    const timer = setTimeout(savePreferences, 500);
    return () => clearTimeout(timer);
  }, [selectedTags, user, put, isLoading]);

  const toggleTag = (tagId: number) => {
    setSelectedTags(prev =>
      prev.includes(tagId)
        ? prev.filter(id => id !== tagId)
        : [...prev, tagId]
    );
  };

  const clearAll = () => {
    setSelectedTags([]);
  };

  if (!user) {
    return (
      <div className="p-6 bg-gray-800 rounded-lg text-center">
        <svg className="w-12 h-12 text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
        <p className="text-gray-400">Sign in to save your tag preferences.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium text-white">Tag Preferences</h3>
          <p className="text-sm text-gray-400 mt-1">
            Select tags to filter content by default. These preferences apply when browsing videos.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Save status indicator */}
          {isSaving && (
            <span className="text-sm text-gray-400 flex items-center gap-1">
              <div className="animate-spin rounded-full h-3 w-3 border-b border-gray-400" />
              Saving...
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="text-sm text-green-400 flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Saved
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="text-sm text-red-400">Failed to save</span>
          )}

          {selectedTags.length > 0 && (
            <button
              onClick={clearAll}
              className="text-sm text-gray-400 hover:text-white"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      {/* Selected count */}
      {selectedTags.length > 0 && (
        <p className="text-sm text-purple-400">
          {selectedTags.length} tag{selectedTags.length !== 1 ? 's' : ''} selected
        </p>
      )}

      {/* Tag categories */}
      <div className="space-y-6">
        {categories.map(category => (
          <div key={category.id} className="p-4 bg-gray-800 rounded-lg">
            <h4 className="font-medium text-white mb-3">{category.name}</h4>
            <div className="flex flex-wrap gap-2">
              {category.tags.map(tag => {
                const isSelected = selectedTags.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    onClick={() => toggleTag(tag.id)}
                    className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
                      isSelected
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {categories.length === 0 && (
          <div className="text-center py-8 text-gray-400">
            <p>No tags available.</p>
          </div>
        )}
      </div>
    </div>
  );
}
