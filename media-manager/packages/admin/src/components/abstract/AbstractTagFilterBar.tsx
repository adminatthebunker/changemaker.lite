import { useMemo, useState } from 'react';

interface AbstractTagFilterBarProps {
  // Type filters
  availableTypes: Array<{ type: string; count: number }>;
  selectedTypes: string[];
  onToggleType: (type: string) => void;

  // Tag filters
  availableTags: Array<{ tag: string; count: number }>;
  selectedTags: string[];
  onToggleTag: (tag: string) => void;

  // Score filter
  minScore: number;
  onMinScoreChange: (score: number) => void;

  // Clear
  onClearFilters: () => void;

  // Stats
  totalClips: number;
  filteredCount: number;
  selectedCount: number;

  // Diversity metrics (optional)
  diversityMetrics?: {
    positionCount: number;
    tagCount: number;
    averageScore: number;
  };
}

// Type colors for badges
const TYPE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  intro: { bg: 'bg-blue-500/20', text: 'text-blue-400', border: 'border-blue-500' },
  action_peak: { bg: 'bg-orange-500/20', text: 'text-orange-400', border: 'border-orange-500' },
  climax: { bg: 'bg-red-500/20', text: 'text-red-400', border: 'border-red-500' },
  narrative: { bg: 'bg-green-500/20', text: 'text-green-400', border: 'border-green-500' },
  transition: { bg: 'bg-gray-500/20', text: 'text-gray-400', border: 'border-gray-500' },
  outro: { bg: 'bg-purple-500/20', text: 'text-purple-400', border: 'border-purple-500' },
};

const DEFAULT_TYPE_COLORS = { bg: 'bg-gray-500/20', text: 'text-gray-400', border: 'border-gray-500' };

function formatTypeName(type: string): string {
  return type
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function AbstractTagFilterBar({
  availableTypes,
  selectedTypes,
  onToggleType,
  availableTags,
  selectedTags,
  onToggleTag,
  minScore,
  onMinScoreChange,
  onClearFilters,
  totalClips,
  filteredCount,
  selectedCount,
  diversityMetrics,
}: AbstractTagFilterBarProps) {
  // State for expanded tags view
  const [tagsExpanded, setTagsExpanded] = useState(false);

  // Check if any filters are active
  const hasActiveFilters = useMemo(() => {
    return (
      selectedTypes.length > 0 ||
      selectedTags.length > 0 ||
      minScore > 0
    );
  }, [selectedTypes, selectedTags, minScore]);

  // Sort tags: selected first, then by count
  const sortedTags = useMemo(() => {
    const selectedSet = new Set(selectedTags);
    const selected = availableTags.filter((t) => selectedSet.has(t.tag));
    const unselected = availableTags.filter((t) => !selectedSet.has(t.tag));
    return [...selected, ...unselected];
  }, [availableTags, selectedTags]);

  // Limit displayed tags unless expanded
  const displayedTags = useMemo(() => {
    if (tagsExpanded) {
      return sortedTags;
    }
    return sortedTags.slice(0, 15);
  }, [sortedTags, tagsExpanded]);

  const hiddenTagsCount = sortedTags.length - 15;

  return (
    <div className="bg-gray-800 rounded-lg p-3 md:p-4 space-y-3 md:space-y-4">
      {/* Row 1: Type filters and stats */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
        {/* Type chips */}
        <div className="flex items-center gap-2 md:gap-2.5 flex-wrap">
          <span className="text-xs md:text-sm text-gray-500 uppercase font-medium">Types:</span>
          {availableTypes.map(({ type, count }) => {
            const colors = TYPE_COLORS[type] || DEFAULT_TYPE_COLORS;
            const isSelected = selectedTypes.includes(type);
            return (
              <button
                key={type}
                onClick={() => onToggleType(type)}
                className={`
                  px-2.5 md:px-3 py-1 md:py-1.5 rounded-md text-xs md:text-sm font-medium transition-all border
                  ${isSelected
                    ? `${colors.bg} ${colors.text} ${colors.border}`
                    : 'bg-gray-700/50 text-gray-400 border-gray-600 hover:border-gray-500'
                  }
                `}
              >
                {formatTypeName(type)}
                <span className="ml-1 md:ml-1.5 opacity-60">({count})</span>
              </button>
            );
          })}
          {availableTypes.length === 0 && (
            <span className="text-xs text-gray-500">No types available</span>
          )}
        </div>

        {/* Stats */}
        <div className="flex items-center gap-3 md:gap-4 text-xs flex-wrap">
          <span className="text-gray-400">
            Showing <span className="text-white font-medium">{filteredCount}</span> of {totalClips}
          </span>
          <span className="text-purple-400">
            {selectedCount} in sequence
          </span>
          {diversityMetrics && (
            <span className="text-gray-500">
              {diversityMetrics.positionCount} positions | {diversityMetrics.tagCount} tags | Avg: {diversityMetrics.averageScore.toFixed(1)}
            </span>
          )}
        </div>
      </div>

      {/* Row 2: Min score + clear (moved above tags on mobile so tags can flow freely) */}
      <div className="flex items-center gap-3 justify-between md:hidden">
        <div className="flex items-center gap-2 flex-1">
          <label className="text-xs text-gray-500 whitespace-nowrap">Min Score:</label>
          <input
            type="range"
            min={0}
            max={10}
            value={minScore}
            onChange={(e) => onMinScoreChange(parseInt(e.target.value))}
            className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
          />
          <span className="text-xs text-white w-4">{minScore}</span>
        </div>
        {hasActiveFilters && (
          <button
            onClick={onClearFilters}
            className="px-2 py-1 text-xs text-gray-400 hover:text-white transition-colors"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Row 3: Tag filters and controls */}
      <div className="flex items-start md:items-center justify-between gap-4 flex-wrap">
        {/* Tag pills */}
        <div className="flex items-center gap-1.5 md:gap-2.5 flex-wrap flex-1 min-w-0">
          <span className="text-xs md:text-sm text-gray-500 uppercase font-medium">Tags:</span>
          {displayedTags.map(({ tag, count }) => {
            const isSelected = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                onClick={() => onToggleTag(tag)}
                className={`
                  px-2 md:px-3 py-0.5 md:py-1 rounded-full text-xs md:text-sm transition-all
                  ${isSelected
                    ? 'bg-purple-500/30 text-purple-300 ring-1 ring-purple-500'
                    : 'bg-gray-700/50 text-gray-400 hover:bg-gray-700 hover:text-gray-300'
                  }
                `}
              >
                {tag}
                <span className="ml-1 md:ml-1.5 opacity-60">({count})</span>
              </button>
            );
          })}
          {!tagsExpanded && hiddenTagsCount > 0 && (
            <button
              onClick={() => setTagsExpanded(true)}
              className="px-2 md:px-3 py-0.5 md:py-1 rounded-full text-xs md:text-sm bg-gray-700/50 text-purple-400 hover:bg-gray-700 hover:text-purple-300 transition-all"
            >
              +{hiddenTagsCount} more
            </button>
          )}
          {tagsExpanded && sortedTags.length > 15 && (
            <button
              onClick={() => setTagsExpanded(false)}
              className="px-2 md:px-3 py-0.5 md:py-1 rounded-full text-xs md:text-sm bg-gray-700/50 text-gray-400 hover:bg-gray-700 hover:text-gray-300 transition-all"
            >
              Show less
            </button>
          )}
        </div>

        {/* Controls - desktop only (mobile version is above) */}
        <div className="hidden md:flex items-center gap-3 flex-shrink-0">
          {/* Min score slider */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-gray-500">Min Score:</label>
            <input
              type="range"
              min={0}
              max={10}
              value={minScore}
              onChange={(e) => onMinScoreChange(parseInt(e.target.value))}
              className="w-20 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
            />
            <span className="text-xs text-white w-4">{minScore}</span>
          </div>

          {/* Clear filters */}
          {hasActiveFilters && (
            <button
              onClick={onClearFilters}
              className="px-2 py-1 text-xs text-gray-400 hover:text-white transition-colors"
            >
              Clear all
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default AbstractTagFilterBar;
