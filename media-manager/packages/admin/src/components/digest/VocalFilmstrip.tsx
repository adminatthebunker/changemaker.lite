import { useRef, useEffect, useCallback, useState, useMemo } from 'react';
import { FaceThumbnailRow, type FaceData } from './FaceThumbnailRow';
import { mergeContiguousItems } from '../../utils/mergeContiguousItems';

export type VocalCategory = 'dialogue' | 'dirty_talk' | 'climax' | 'interview' | 'moan';

// Extended type with merged properties
type MergedVocalSegment = VocalSegment & {
  isMerged?: boolean;
  mergedCount?: number;
  originalIds?: number[];
};

export interface VocalSegment {
  id: number;
  startTime: number;
  endTime: number;
  duration: number;
  transcriptSnippet: string | null;
  vocalCategory: VocalCategory | null;
  tags: string[];
  faces: FaceData[];
  interestScore: number | null;
  isIncluded: boolean;
  includeInClips: boolean;
  sequenceOrder: number | null;
  keyframeUrl: string | null;
}

interface VocalFilmstripProps {
  segments: VocalSegment[];
  selectedSegmentId: number | null;
  onSelectSegment: (segmentId: number) => void;
  onToggleIncluded?: (segmentId: number, newState: boolean) => Promise<void>;
  onSelectAll?: (segmentIds: number[], newState: boolean) => Promise<void>;
  onEditSegment?: (segmentId: number) => void;
  authToken?: string;
  groupByCategory?: boolean;
  enabledCategories?: Set<string>;
}

const CARD_WIDTH = 240;

// Vocal category colors and labels
const VOCAL_COLORS: Record<VocalCategory, { border: string; bg: string; text: string }> = {
  dialogue: { border: 'border-blue-500', bg: 'bg-blue-500', text: 'Dialogue' },
  dirty_talk: { border: 'border-pink-500', bg: 'bg-pink-500', text: 'Dirty Talk' },
  climax: { border: 'border-red-500', bg: 'bg-red-500', text: 'Climax' },
  interview: { border: 'border-cyan-500', bg: 'bg-cyan-500', text: 'Interview' },
  moan: { border: 'border-purple-500', bg: 'bg-purple-500', text: 'Moan' },
};

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${Math.round(seconds)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return secs > 0 ? `${mins}m${secs}s` : `${mins}m`;
}

function VocalCard({
  segment,
  isSelected,
  onSelect,
  onToggleIncluded,
  onToggleMultiple,
  onEdit,
  authToken,
}: {
  segment: MergedVocalSegment;
  isSelected: boolean;
  onSelect: () => void;
  onToggleIncluded?: () => void;
  onToggleMultiple?: (ids: number[], newState: boolean) => Promise<void>;
  onEdit?: () => void;
  authToken?: string;
}) {
  const [isToggling, setIsToggling] = useState(false);

  const category = segment.vocalCategory || 'dialogue';
  const categoryStyle = VOCAL_COLORS[category] || VOCAL_COLORS.dialogue;
  const isExcluded = !segment.includeInClips;
  const isMerged = segment.isMerged && (segment.mergedCount || 1) > 1;

  const frameUrl = segment.keyframeUrl
    ? `${segment.keyframeUrl}${segment.keyframeUrl.includes('?') ? '&' : '?'}token=${authToken || ''}`
    : '';

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isToggling) return;

    setIsToggling(true);
    try {
      // If merged segment with multiple originals, toggle all of them
      if (isMerged && segment.originalIds && segment.originalIds.length > 1 && onToggleMultiple) {
        await onToggleMultiple(segment.originalIds, !segment.includeInClips);
      } else if (onToggleIncluded) {
        await onToggleIncluded();
      }
    } finally {
      setIsToggling(false);
    }
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    onEdit?.();
  };

  return (
    <div
      onClick={onSelect}
      className={`
        relative flex-shrink-0 transition-all duration-200 cursor-pointer
        rounded-lg overflow-hidden bg-gray-800 border-2
        ${isSelected ? 'ring-2 ring-white scale-[1.02]' : ''}
        ${isExcluded ? 'opacity-50 grayscale border-gray-600' : categoryStyle.border}
      `}
      style={{ width: CARD_WIDTH }}
    >
      {/* Thumbnail */}
      <div className="relative aspect-video bg-gray-900">
        {frameUrl ? (
          <img
            src={frameUrl}
            alt="Vocal segment"
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-500">
            <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7z" clipRule="evenodd" />
            </svg>
          </div>
        )}

        {/* Include toggle */}
        <button
          onClick={handleToggle}
          disabled={isToggling}
          className={`absolute top-1 left-1 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors z-10
            ${segment.includeInClips
              ? 'bg-green-500 border-green-500 text-white'
              : 'bg-gray-800/80 border-gray-500 text-gray-500 hover:border-green-400'}
            ${isToggling ? 'opacity-50 cursor-wait' : ''}`}
          title={segment.includeInClips ? 'Click to exclude' : 'Click to include'}
        >
          {segment.includeInClips && (
            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
          )}
        </button>

        {/* Category badge */}
        <div className={`absolute top-1 left-8 ${categoryStyle.bg} text-white text-[9px] px-1.5 py-0.5 rounded font-medium`}>
          {categoryStyle.text}
        </div>

        {/* Merged badge */}
        {isMerged && (
          <div className="absolute top-7 right-1 bg-purple-600 text-white text-[9px] px-1.5 py-0.5 rounded font-medium">
            {segment.mergedCount} merged
          </div>
        )}

        {/* Duration badge */}
        <div className="absolute top-1 right-1 bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded font-mono">
          {formatDuration(segment.duration)}
        </div>

        {/* Interest score */}
        {segment.interestScore !== null && (
          <div className={`absolute bottom-1 right-1 text-[10px] px-1.5 py-0.5 rounded font-mono
            ${segment.interestScore >= 7 ? 'bg-green-500/80 text-white' :
              segment.interestScore >= 5 ? 'bg-yellow-500/80 text-white' :
                'bg-black/70 text-white'}`}
          >
            {segment.interestScore.toFixed(1)}
          </div>
        )}

        {/* Time range at bottom */}
        <div className="absolute bottom-0 left-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 py-1">
          <span className="text-[10px] text-white font-mono">
            {formatTimestamp(segment.startTime)} - {formatTimestamp(segment.endTime)}
          </span>
        </div>

        {/* Excluded overlay */}
        {isExcluded && (
          <div className="absolute inset-0 bg-gray-900/60 flex items-center justify-center">
            <span className="text-xs text-gray-400">Excluded</span>
          </div>
        )}
      </div>

      {/* Transcript snippet */}
      <div className="px-2 py-2 bg-gray-800/80 min-h-[48px]">
        <p className="text-[11px] text-gray-300 line-clamp-2 italic">
          "{segment.transcriptSnippet || 'No transcript'}"
        </p>
      </div>

      {/* Tags row with edit button */}
      <div className="px-2 py-1 bg-gray-800/80">
        <div className="flex items-center justify-between">
          <div className="flex flex-wrap gap-1 min-h-[18px] flex-1">
            {segment.tags.slice(0, 2).map((tag, idx) => (
              <span
                key={idx}
                className="text-[8px] bg-gray-700 text-gray-300 px-1 py-0.5 rounded"
              >
                {tag}
              </span>
            ))}
            {segment.tags.length > 2 && (
              <span className="text-[8px] text-gray-500">+{segment.tags.length - 2}</span>
            )}
            {segment.tags.length === 0 && (
              <span className="text-[8px] text-gray-500 italic">No tags</span>
            )}
          </div>
          <button
            onClick={handleEdit}
            className="text-gray-500 hover:text-cyan-400 p-0.5 ml-1"
            title="Edit segment"
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Faces row */}
      <div className="px-2 pb-1.5 bg-gray-800/80">
        <FaceThumbnailRow faces={segment.faces} maxVisible={4} size="sm" />
      </div>
    </div>
  );
}

// Horizontal filmstrip for a single category
function HorizontalFilmstrip({
  segments,
  selectedSegmentId,
  onSelectSegment,
  onToggleIncluded,
  onToggleMultiple,
  onEditSegment,
  authToken,
}: {
  segments: MergedVocalSegment[];
  selectedSegmentId: number | null;
  onSelectSegment: (segmentId: number) => void;
  onToggleIncluded?: (segmentId: number, newState: boolean) => Promise<void>;
  onToggleMultiple?: (ids: number[], newState: boolean) => Promise<void>;
  onEditSegment?: (segmentId: number) => void;
  authToken?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);

  // Horizontal scroll with mouse wheel
  const handleWheel = useCallback((e: WheelEvent) => {
    if (containerRef.current) {
      e.preventDefault();
      containerRef.current.scrollLeft += e.deltaY;
    }
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (container) {
      container.addEventListener('wheel', handleWheel, { passive: false });
      return () => container.removeEventListener('wheel', handleWheel);
    }
  }, [handleWheel]);

  // Drag scroll
  const handleMouseDown = (e: React.MouseEvent) => {
    if (containerRef.current) {
      isDraggingRef.current = true;
      startXRef.current = e.pageX - containerRef.current.offsetLeft;
      scrollLeftRef.current = containerRef.current.scrollLeft;
      containerRef.current.style.cursor = 'grabbing';
    }
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
    if (containerRef.current) {
      containerRef.current.style.cursor = 'grab';
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    e.preventDefault();
    const x = e.pageX - containerRef.current.offsetLeft;
    const walk = (x - startXRef.current) * 2;
    containerRef.current.scrollLeft = scrollLeftRef.current - walk;
  };

  return (
    <div
      ref={containerRef}
      className="flex gap-2 overflow-x-auto pb-2 cursor-grab select-none"
      style={{ scrollbarWidth: 'thin' }}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onMouseMove={handleMouseMove}
    >
      {segments.map((segment) => (
        <VocalCard
          key={segment.id}
          segment={segment}
          isSelected={selectedSegmentId === segment.id}
          onSelect={() => onSelectSegment(segment.id)}
          onToggleIncluded={onToggleIncluded ? () => onToggleIncluded(segment.id, !segment.includeInClips) : undefined}
          onToggleMultiple={onToggleMultiple}
          onEdit={onEditSegment ? () => onEditSegment(segment.id) : undefined}
          authToken={authToken}
        />
      ))}
    </div>
  );
}

export function VocalFilmstrip({
  segments,
  selectedSegmentId,
  onSelectSegment,
  onToggleIncluded,
  onSelectAll,
  onEditSegment,
  authToken,
  groupByCategory = true,
  enabledCategories,
}: VocalFilmstripProps) {
  const [selectingGroup, setSelectingGroup] = useState<string | null>(null);

  // Apply merging to contiguous segments (within 5 seconds, same vocal category)
  const mergedSegments = useMemo(() => {
    return mergeContiguousItems(segments, 'vocalCategory') as MergedVocalSegment[];
  }, [segments]);

  // Handle toggling multiple segments at once (for merged segments)
  const handleToggleMultiple = useCallback(async (ids: number[], newState: boolean) => {
    if (!onToggleIncluded) return;

    // Toggle each segment in sequence
    for (const id of ids) {
      await onToggleIncluded(id, newState);
    }
  }, [onToggleIncluded]);

  // Handle select all for a category - expand merged segments to get all original IDs
  const handleSelectAll = useCallback(async (categoryKey: string, categorySegments: MergedVocalSegment[], selectAll: boolean) => {
    if (!onSelectAll) return;

    setSelectingGroup(categoryKey);
    try {
      // Expand merged segments to get all original IDs
      const segmentIds = categorySegments.flatMap(s => s.originalIds || [s.id]);
      await onSelectAll(segmentIds, selectAll);
    } finally {
      setSelectingGroup(null);
    }
  }, [onSelectAll]);

  // Group by vocal category (using merged segments)
  const groupedSegments = useMemo((): Record<VocalCategory, MergedVocalSegment[]> => {
    const groups: Record<VocalCategory, MergedVocalSegment[]> = {
      dialogue: [],
      dirty_talk: [],
      climax: [],
      interview: [],
      moan: [],
    };

    if (!groupByCategory) {
      // When not grouping, put all in dialogue as a fallback (won't be used)
      groups.dialogue = mergedSegments;
      return groups;
    }

    mergedSegments.forEach(seg => {
      const cat = seg.vocalCategory || 'dialogue';
      groups[cat].push(seg);
    });

    return groups;
  }, [mergedSegments, groupByCategory]);

  if (mergedSegments.length === 0) {
    return (
      <div className="bg-gray-800/50 rounded-lg p-4 text-center text-gray-400">
        No vocal segments detected. Run transcription in digest analysis.
      </div>
    );
  }

  // If not grouping, render all in one strip
  if (!groupByCategory) {
    return (
      <HorizontalFilmstrip
        segments={mergedSegments}
        selectedSegmentId={selectedSegmentId}
        onSelectSegment={onSelectSegment}
        onToggleIncluded={onToggleIncluded}
        onToggleMultiple={handleToggleMultiple}
        onEditSegment={onEditSegment}
        authToken={authToken}
      />
    );
  }

  // Render grouped sections
  const categoryOrder: VocalCategory[] = ['dialogue', 'dirty_talk', 'climax', 'interview', 'moan'];

  return (
    <div className="space-y-4">
      {categoryOrder.map((category) => {
        // Skip if this category is filtered out
        if (enabledCategories && !enabledCategories.has(category)) return null;

        const catSegments = groupedSegments[category];
        if (!catSegments || catSegments.length === 0) return null;

        const catStyle = VOCAL_COLORS[category];
        const includedCount = catSegments.filter(s => s.includeInClips).length;
        const allSelected = includedCount === catSegments.length;
        const noneSelected = includedCount === 0;

        return (
          <div key={category}>
            <div className="flex items-center gap-2 mb-2">
              <span className={`w-2 h-2 rounded-full ${catStyle.bg}`} />
              <span className="text-sm font-medium text-white">{catStyle.text}</span>
              <span className="text-xs text-gray-400">
                {includedCount}/{catSegments.length} selected
              </span>
              {onSelectAll && (
                <button
                  onClick={() => handleSelectAll(category, catSegments, !allSelected)}
                  disabled={selectingGroup === category}
                  className={`ml-auto text-xs px-2 py-0.5 rounded transition-colors
                    ${allSelected
                      ? 'bg-gray-600 text-gray-300 hover:bg-gray-500'
                      : 'bg-green-600 text-white hover:bg-green-500'}
                    ${selectingGroup === category ? 'opacity-50 cursor-wait' : ''}`}
                >
                  {selectingGroup === category ? '...' : allSelected ? 'Deselect All' : noneSelected ? 'Select All' : 'Select All'}
                </button>
              )}
            </div>
            <HorizontalFilmstrip
              segments={catSegments}
              selectedSegmentId={selectedSegmentId}
              onSelectSegment={onSelectSegment}
              onToggleIncluded={onToggleIncluded}
              onToggleMultiple={handleToggleMultiple}
              onEditSegment={onEditSegment}
              authToken={authToken}
            />
          </div>
        );
      })}
    </div>
  );
}
