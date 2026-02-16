import { useState, useMemo, useCallback } from 'react';

export interface PotentialClip {
  frameIndex: number;
  timestamp: number;
  suggestedStartTime: number;
  suggestedEndTime: number;
  suggestedDuration: number;
  keyMomentType: 'intro' | 'narrative' | 'action_peak' | 'transition' | 'climax' | 'outro' | null;
  keyMomentReason: string | null;
  visualInterestScore: number;
  position: string;
  setting: string;
  intensity: 'soft' | 'moderate' | 'intense';
  tags: string[];
  frameUrl: string;
  isSelected: boolean;
  selectedClipId: number | null;
  description: string;
  notableElements: string[];
}

export interface FilterState {
  selectedTypes: string[];
  selectedTags: string[];
  minScore: number;
}

export interface AvailableFilters {
  keyMomentTypes: Array<{ type: string; count: number }>;
  tags: Array<{ tag: string; count: number }>;
}

export interface UseAbstractFiltersProps {
  potentialClips: PotentialClip[];
  availableFilters?: AvailableFilters;
}

export interface UseAbstractFiltersReturn {
  // Filter state
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;

  // Individual setters
  setSelectedTypes: (types: string[]) => void;
  setSelectedTags: (tags: string[]) => void;
  setMinScore: (score: number) => void;

  // Toggle helpers
  toggleType: (type: string) => void;
  toggleTag: (tag: string) => void;
  clearFilters: () => void;

  // Filtered results
  filteredClips: PotentialClip[];

  // Derived filter options (from all clips, not filtered)
  availableTypes: Array<{ type: string; count: number }>;
  availableTags: Array<{ tag: string; count: number }>;

  // Stats
  totalClips: number;
  filteredCount: number;
  selectedCount: number;
}

const DEFAULT_FILTERS: FilterState = {
  selectedTypes: [],
  selectedTags: [],
  minScore: 0,
};

export function useAbstractFilters({
  potentialClips,
  availableFilters,
}: UseAbstractFiltersProps): UseAbstractFiltersReturn {
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);

  // Individual setters
  const setSelectedTypes = useCallback((types: string[]) => {
    setFilters((prev) => ({ ...prev, selectedTypes: types }));
  }, []);

  const setSelectedTags = useCallback((tags: string[]) => {
    setFilters((prev) => ({ ...prev, selectedTags: tags }));
  }, []);

  const setMinScore = useCallback((score: number) => {
    setFilters((prev) => ({ ...prev, minScore: score }));
  }, []);

  // Toggle helpers
  const toggleType = useCallback((type: string) => {
    setFilters((prev) => ({
      ...prev,
      selectedTypes: prev.selectedTypes.includes(type)
        ? prev.selectedTypes.filter((t) => t !== type)
        : [...prev.selectedTypes, type],
    }));
  }, []);

  const toggleTag = useCallback((tag: string) => {
    setFilters((prev) => ({
      ...prev,
      selectedTags: prev.selectedTags.includes(tag)
        ? prev.selectedTags.filter((t) => t !== tag)
        : [...prev.selectedTags, tag],
    }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  // Derive available types from all clips
  const availableTypes = useMemo(() => {
    if (availableFilters?.keyMomentTypes) {
      return availableFilters.keyMomentTypes;
    }

    const typeCounts = new Map<string, number>();
    for (const clip of potentialClips) {
      if (clip.keyMomentType) {
        typeCounts.set(clip.keyMomentType, (typeCounts.get(clip.keyMomentType) || 0) + 1);
      }
    }
    return Array.from(typeCounts.entries())
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count);
  }, [potentialClips, availableFilters?.keyMomentTypes]);

  // Derive available tags from all clips
  const availableTags = useMemo(() => {
    if (availableFilters?.tags) {
      return availableFilters.tags;
    }

    const tagCounts = new Map<string, number>();
    for (const clip of potentialClips) {
      for (const tag of clip.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }
    return Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 50); // Top 50 tags
  }, [potentialClips, availableFilters?.tags]);

  // Filter clips based on current filters
  const filteredClips = useMemo(() => {
    return potentialClips.filter((clip) => {
      // Type filter
      if (filters.selectedTypes.length > 0) {
        if (!clip.keyMomentType || !filters.selectedTypes.includes(clip.keyMomentType)) {
          return false;
        }
      }

      // Tag filter
      if (filters.selectedTags.length > 0) {
        const hasMatchingTag = clip.tags.some((tag) =>
          filters.selectedTags.includes(tag.toLowerCase())
        );
        if (!hasMatchingTag) {
          return false;
        }
      }

      // Min score filter
      if (clip.visualInterestScore < filters.minScore) {
        return false;
      }

      return true;
    });
  }, [potentialClips, filters]);

  // Stats
  const totalClips = potentialClips.length;
  const filteredCount = filteredClips.length;
  const selectedCount = potentialClips.filter((c) => c.isSelected).length;

  return {
    filters,
    setFilters,
    setSelectedTypes,
    setSelectedTags,
    setMinScore,
    toggleType,
    toggleTag,
    clearFilters,
    filteredClips,
    availableTypes,
    availableTags,
    totalClips,
    filteredCount,
    selectedCount,
  };
}

export default useAbstractFilters;
