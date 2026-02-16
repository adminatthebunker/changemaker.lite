import { useState, useEffect, useCallback, useMemo } from 'react';
import { SceneFilmstrip, type Scene } from './SceneFilmstrip';
import { ClipsFilmstrip, type ClipData } from './ClipsFilmstrip';
import { VocalFilmstrip, type VocalSegment } from './VocalFilmstrip';
import { GenerateClipsModal } from './GenerateClipsModal';
import { mergeContiguousItems } from '../../utils/mergeContiguousItems';

interface ClipPanelProps {
  digestId: number;
  videoId: number;
  video: {
    filename: string;
    path: string;
    studio?: string | null;
    performer?: string | null;
  };
  authHeaders: Record<string, string>;
}

interface ScenesResponse {
  digestId: number;
  videoId: number;
  sceneCount: number;
  videoDuration: number;
  scenes: Scene[];
}

interface ClipsResponse {
  digestId: number;
  videoId: number;
  clipCount: number;
  includedCount: number;
  clips: ClipData[];
}

interface VocalResponse {
  digestId: number;
  videoId: number;
  vocalCount: number;
  includedCount: number;
  segments: VocalSegment[];
}

// Simple toast notification component
function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error'; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div
      className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-lg shadow-lg flex items-center gap-3
        ${type === 'success' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'}`}
      style={{
        animation: 'slideUp 0.3s ease-out',
      }}
    >
      <style>{`
        @keyframes slideUp {
          from {
            transform: translateY(100%);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }
      `}</style>
      <span className="text-lg">{type === 'success' ? '✓' : '✗'}</span>
      <span className="text-sm">{message}</span>
      <button onClick={onClose} className="ml-2 text-white/70 hover:text-white">×</button>
    </div>
  );
}

export function ClipPanel({ digestId, videoId: _videoId, video: _video, authHeaders }: ClipPanelProps) {
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [clips, setClips] = useState<ClipData[]>([]);
  const [vocalSegments, setVocalSegments] = useState<VocalSegment[]>([]);
  const [selectedSceneId, setSelectedSceneId] = useState<number | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<number | null>(null);
  const [selectedVocalId, setSelectedVocalId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Generation state - simplified for non-blocking
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [isStartingGeneration, setIsStartingGeneration] = useState(false);

  // Toast notification state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Auto-tag state
  const [isAutoTagging, setIsAutoTagging] = useState(false);

  // Quick Select filter state - controls BOTH visibility and selection
  const [enabledTypes, setEnabledTypes] = useState<Set<string>>(new Set(['intro', 'action', 'climax', 'highlight']));
  const [enabledPositions, setEnabledPositions] = useState<Set<string>>(new Set());
  const [enabledVocalCategories, setEnabledVocalCategories] = useState<Set<string>>(
  new Set(['dialogue', 'dirty_talk', 'climax', 'interview', 'moan'])
);
  const [filtersInitialized, setFiltersInitialized] = useState(false);

  // Extract auth token from headers
  const authToken = authHeaders['Authorization']?.replace('Bearer ', '') || '';

  // Fetch scenes, clips, and vocal segments data
  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [scenesRes, clipsRes, vocalRes] = await Promise.all([
        fetch(`/api/digests/${digestId}/scenes`, { headers: authHeaders }),
        fetch(`/api/digests/${digestId}/clips-with-faces`, { headers: authHeaders }),
        fetch(`/api/digests/${digestId}/vocal-segments`, { headers: authHeaders }),
      ]);

      if (scenesRes.ok) {
        const scenesData: ScenesResponse = await scenesRes.json();
        setScenes(scenesData.scenes);
      } else if (scenesRes.status !== 404) {
        console.error('Failed to fetch scenes:', await scenesRes.text());
      }

      if (clipsRes.ok) {
        const clipsData: ClipsResponse = await clipsRes.json();
        setClips(clipsData.clips);
      } else {
        throw new Error('Failed to fetch clips');
      }

      if (vocalRes.ok) {
        const vocalData: VocalResponse = await vocalRes.json();
        setVocalSegments(vocalData.segments);
      } else if (vocalRes.status !== 404) {
        console.error('Failed to fetch vocal segments:', await vocalRes.text());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [digestId, authHeaders]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Initialize position and vocal category filters after data loads
  useEffect(() => {
    if (!filtersInitialized && clips.length > 0) {
      const positions = new Set(clips.map(c => c.position).filter(Boolean) as string[]);
      setEnabledPositions(positions);
    }
  }, [clips, filtersInitialized]);

  useEffect(() => {
    if (!filtersInitialized && vocalSegments.length > 0) {
      const categories = new Set(vocalSegments.map(s => s.vocalCategory).filter(Boolean) as string[]);
      setEnabledVocalCategories(categories);
    }
  }, [vocalSegments, filtersInitialized]);

  // Mark filters as initialized once we have data
  useEffect(() => {
    if (!filtersInitialized && (clips.length > 0 || vocalSegments.length > 0)) {
      setFiltersInitialized(true);
    }
  }, [clips, vocalSegments, filtersInitialized]);

  // Computed values for unique positions and vocal categories
  const uniquePositions = useMemo(() => {
    const positions = new Set<string>();
    clips.forEach(c => {
      if (c.position) positions.add(c.position);
    });
    return Array.from(positions).sort();
  }, [clips]);

  const uniqueVocalCategories = useMemo(() => {
    const categories = new Set<string>();
    vocalSegments.forEach(s => {
      if (s.vocalCategory) categories.add(s.vocalCategory);
    });
    return Array.from(categories);
  }, [vocalSegments]);

  // Toggle filter functions
  const toggleTypeFilter = useCallback((type: string) => {
    setEnabledTypes(prev => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }, []);

  const togglePositionFilter = useCallback((position: string) => {
    setEnabledPositions(prev => {
      const next = new Set(prev);
      if (next.has(position)) next.delete(position);
      else next.add(position);
      return next;
    });
  }, []);

  const toggleVocalFilter = useCallback((category: string) => {
    setEnabledVocalCategories(prev => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }, []);

  // Handle toggle inclusion for clips/segments (uses includeInClips, independent from Abstract)
  const handleToggleIncluded = useCallback(async (segmentId: number, _newState: boolean) => {
    try {
      const res = await fetch(`/api/digests/${digestId}/segments/${segmentId}/toggle-clips`, {
        method: 'POST',
        headers: authHeaders,
      });

      if (res.ok) {
        const data = await res.json();
        // Update local state for clips
        setClips(prev => prev.map(c =>
          c.id === segmentId ? { ...c, includeInClips: data.includeInClips ? 1 : 0 } : c
        ));
        // Update local state for vocal segments
        setVocalSegments(prev => prev.map(s =>
          s.id === segmentId ? { ...s, includeInClips: data.includeInClips } : s
        ));
      }
    } catch (err) {
      console.error('Failed to toggle inclusion:', err);
    }
  }, [digestId, authHeaders]);

  // Handle update tags for clips/segments
  const handleUpdateTags = useCallback(async (segmentId: number, tags: string[]) => {
    try {
      const res = await fetch(`/api/digests/${digestId}/segments/${segmentId}`, {
        method: 'PATCH',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags }),
      });

      if (res.ok) {
        // Update local state for clips
        setClips(prev => prev.map(c =>
          c.id === segmentId ? { ...c, tags } : c
        ));
        // Update local state for vocal segments
        setVocalSegments(prev => prev.map(s =>
          s.id === segmentId ? { ...s, tags } : s
        ));
      }
    } catch (err) {
      console.error('Failed to update tags:', err);
    }
  }, [digestId, authHeaders]);

  // Handle select all for bulk toggling (uses includeInClips, independent from Abstract)
  const handleSelectAll = useCallback(async (segmentIds: number[], selectAll: boolean) => {
    // Toggle each segment to the desired state
    const promises = segmentIds.map(async (segmentId) => {
      // Find current state
      const clip = clips.find(c => c.id === segmentId);
      const vocal = vocalSegments.find(s => s.id === segmentId);
      const currentlyIncluded = clip ? clip.includeInClips === 1 : vocal?.includeInClips ?? false;

      // Only toggle if state needs to change
      if (currentlyIncluded !== selectAll) {
        try {
          const res = await fetch(`/api/digests/${digestId}/segments/${segmentId}/toggle-clips`, {
            method: 'POST',
            headers: authHeaders,
          });

          if (res.ok) {
            const data = await res.json();
            return { segmentId, includeInClips: data.includeInClips };
          }
        } catch (err) {
          console.error(`Failed to toggle segment ${segmentId}:`, err);
        }
      }
      return null;
    });

    const results = await Promise.all(promises);

    // Update local state in batch
    const updates = results.filter(Boolean) as { segmentId: number; includeInClips: boolean }[];
    if (updates.length > 0) {
      setClips(prev => prev.map(c => {
        const update = updates.find(u => u.segmentId === c.id);
        return update ? { ...c, includeInClips: update.includeInClips ? 1 : 0 } : c;
      }));
      setVocalSegments(prev => prev.map(s => {
        const update = updates.find(u => u.segmentId === s.id);
        return update ? { ...s, includeInClips: update.includeInClips } : s;
      }));
    }
  }, [digestId, authHeaders, clips, vocalSegments]);

  // Select all clips matching current filters (only visible tracks)
  const handleSelectAllFiltered = useCallback(async () => {
    // Get clip IDs from enabled type tracks
    const clipIdsByType = clips
      .filter(c => c.clipType !== 'hook')
      .filter(c => enabledTypes.has(c.clipType))
      .map(c => c.id);

    // Get clip IDs from enabled position tracks
    const clipIdsByPosition = clips
      .filter(c => c.clipType !== 'hook')
      .filter(c => c.position && enabledPositions.has(c.position))
      .map(c => c.id);

    // Combine unique clip IDs
    const allClipIds = [...new Set([...clipIdsByType, ...clipIdsByPosition])];

    // Get vocal segment IDs from enabled categories
    const vocalIds = vocalSegments
      .filter(s => s.vocalCategory && enabledVocalCategories.has(s.vocalCategory))
      .map(s => s.id);

    await handleSelectAll([...allClipIds, ...vocalIds], true);
  }, [clips, vocalSegments, enabledTypes, enabledPositions, enabledVocalCategories, handleSelectAll]);

  // Deselect all (regardless of filters)
  const handleDeselectAll = useCallback(async () => {
    const allIds = [
      ...clips.filter(c => c.clipType !== 'hook').map(c => c.id),
      ...vocalSegments.map(s => s.id)
    ];
    await handleSelectAll(allIds, false);
  }, [clips, vocalSegments, handleSelectAll]);

  // Auto-link ephemeral tags to formal taxonomy
  const handleAutoTag = useCallback(async () => {
    setIsAutoTagging(true);
    try {
      const response = await fetch(`/api/digests/${digestId}/clips/auto-tag`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ minConfidence: 0.85 }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to auto-tag clips');
      }

      const result = await response.json();
      setToast({
        message: `Linked ${result.totalLinked} tags (${result.unmatchedTags.length} unmatched)`,
        type: 'success',
      });

      // Refresh clips data to get updated formal tags
      await fetchData();
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Auto-tag failed',
        type: 'error',
      });
    } finally {
      setIsAutoTagging(false);
    }
  }, [digestId, authHeaders, fetchData]);

  const handleGenerate = async (options: { generateScenes: boolean; generateClips: boolean }) => {
    setIsStartingGeneration(true);

    try {
      const response = await fetch(`/api/digests/${digestId}/generate-clips`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(options),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to start generation');
      }

      // Close modal and show success toast
      setShowGenerateModal(false);
      setToast({
        message: 'Clip generation started! Track progress in the Jobs sidebar.',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Failed to start generation',
        type: 'error',
      });
    } finally {
      setIsStartingGeneration(false);
    }
  };

  // Count only non-hook clips for display
  const nonHookClips = clips.filter(c => c.clipType !== 'hook');
  const includedClipCount = nonHookClips.filter(c => c.includeInClips === 1).length;
  const includedVocalCount = vocalSegments.filter(s => s.includeInClips).length;

  // Calculate merged clip count (matching backend generation logic)
  const mergedClipStats = useMemo(() => {
    const includedClips = nonHookClips.filter(c => c.includeInClips === 1);

    if (includedClips.length === 0) {
      return { mergedCount: 0, originalCount: 0 };
    }

    const mergeableClips = includedClips.map(c => ({
      id: c.id,
      startTime: c.startTime,
      endTime: c.endTime,
      duration: c.duration,
      position: c.position,
      isIncluded: c.includeInClips,
    }));

    // Merge using position grouping (same as backend)
    const merged = mergeContiguousItems(mergeableClips, 'position');

    return {
      mergedCount: merged.length,
      originalCount: includedClips.length,
    };
  }, [nonHookClips]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-400">Loading clip data...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-6">
          {/* Left column: Title and selection counts */}
          <div>
            <h2 className="text-xl font-semibold text-white">Clip Extraction</h2>
            <p className="text-sm text-gray-400 mt-1">
              {scenes.length} scenes • {includedClipCount} clips selected • {includedVocalCount} vocal segments
            </p>
          </div>

          {/* Right column: Merge preview (only show if clips are selected) */}
          {mergedClipStats.originalCount > 0 && (
            <div className="border-l border-gray-700 pl-6">
              <p className="text-sm text-gray-300 font-medium">Generation Preview</p>
              <p className="text-sm text-gray-400 mt-1">
                {mergedClipStats.originalCount} clips → {mergedClipStats.mergedCount} output files
                {mergedClipStats.originalCount > mergedClipStats.mergedCount && (
                  <span className="text-cyan-400 ml-1">
                    ({mergedClipStats.originalCount - mergedClipStats.mergedCount} merged)
                  </span>
                )}
              </p>
            </div>
          )}
        </div>

        <button
          onClick={() => setShowGenerateModal(true)}
          disabled={scenes.length === 0 && includedClipCount === 0}
          className="flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Generate Clips
        </button>
      </div>

      {error && (
        <div className="bg-red-900/30 border border-red-700 text-red-300 px-4 py-3 rounded-lg">
          {error}
          <button
            onClick={() => setError(null)}
            className="ml-2 text-red-400 hover:text-red-200"
          >
            ×
          </button>
        </div>
      )}

      {/* Quick Select Panel */}
      <div className="bg-gray-800/50 rounded-lg p-4 space-y-3">
        <h3 className="text-sm font-medium text-gray-300">Quick Select</h3>

        {/* Type filters */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-gray-500 w-16 flex-shrink-0">Types:</span>
          {['intro', 'action', 'climax', 'highlight'].map(type => (
            <button
              key={type}
              onClick={() => toggleTypeFilter(type)}
              className={`text-xs px-2 py-1 rounded-full transition-colors capitalize
                ${enabledTypes.has(type)
                  ? 'bg-cyan-600 text-white'
                  : 'bg-gray-700 text-gray-400 hover:bg-gray-600'}`}
            >
              {type}
            </button>
          ))}
        </div>

        {/* Position filters */}
        {uniquePositions.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-gray-500 w-16 flex-shrink-0">Positions:</span>
            {uniquePositions.map(pos => (
              <button
                key={pos}
                onClick={() => togglePositionFilter(pos)}
                className={`text-xs px-2 py-1 rounded-full transition-colors capitalize
                  ${enabledPositions.has(pos)
                    ? 'bg-amber-600 text-white'
                    : 'bg-gray-700 text-gray-400 hover:bg-gray-600'}`}
              >
                {pos}
              </button>
            ))}
          </div>
        )}

        {/* Vocal category filters */}
        {uniqueVocalCategories.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-gray-500 w-16 flex-shrink-0">Vocals:</span>
            {uniqueVocalCategories.map(cat => (
              <button
                key={cat}
                onClick={() => toggleVocalFilter(cat)}
                className={`text-xs px-2 py-1 rounded-full transition-colors
                  ${enabledVocalCategories.has(cat)
                    ? 'bg-pink-600 text-white'
                    : 'bg-gray-700 text-gray-400 hover:bg-gray-600'}`}
              >
                {cat.replace('_', ' ')}
              </button>
            ))}
          </div>
        )}

        {/* Action buttons */}
        <div className="flex items-center justify-between pt-2 border-t border-gray-700">
          <div className="flex gap-2">
            <button
              onClick={handleSelectAllFiltered}
              className="text-xs px-3 py-1.5 bg-green-600 text-white rounded hover:bg-green-500 transition-colors"
            >
              Select Filtered
            </button>
            <button
              onClick={handleDeselectAll}
              className="text-xs px-3 py-1.5 bg-gray-600 text-white rounded hover:bg-gray-500 transition-colors"
            >
              Deselect All
            </button>
            <button
              onClick={handleAutoTag}
              disabled={isAutoTagging || clips.length === 0}
              className="text-xs px-3 py-1.5 bg-purple-600 text-white rounded hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
              title="Auto-link ephemeral tags to formal taxonomy"
            >
              {isAutoTagging ? (
                <>
                  <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Linking...
                </>
              ) : (
                <>
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                  </svg>
                  Auto-Link Tags
                </>
              )}
            </button>
          </div>
          <span className="text-xs text-gray-400">
            {includedClipCount + includedVocalCount} selected
          </span>
        </div>
      </div>

      {/* Scenes Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-medium text-white flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-500"></span>
            All Detected Scenes
          </h3>
          <span className="text-sm text-gray-400">{scenes.length} scenes</span>
        </div>
        <SceneFilmstrip
          scenes={scenes}
          selectedSceneId={selectedSceneId}
          onSelectScene={setSelectedSceneId}
          authToken={authToken}
        />
      </div>

      {/* Clips Section - 4 types grouped (excluding hooks) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-medium text-white flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-purple-500"></span>
            Selected Clips
          </h3>
          <span className="text-sm text-gray-400">
            {includedClipCount} included / {nonHookClips.length} total
          </span>
        </div>
        <ClipsFilmstrip
          clips={clips}
          selectedClipId={selectedClipId}
          onSelectClip={setSelectedClipId}
          onToggleIncluded={handleToggleIncluded}
          onUpdateTags={handleUpdateTags}
          onSelectAll={handleSelectAll}
          authToken={authToken}
          showHooks={false}
          groupByType={true}
          groupByPosition={true}
          enabledTypes={enabledTypes}
          enabledPositions={enabledPositions}
        />
      </div>

      {/* Vocal Segments Section */}
      {vocalSegments.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-medium text-white flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-pink-500"></span>
              Vocal Segments
            </h3>
            <span className="text-sm text-gray-400">
              {includedVocalCount} included / {vocalSegments.length} total
            </span>
          </div>
          <VocalFilmstrip
            segments={vocalSegments}
            selectedSegmentId={selectedVocalId}
            onSelectSegment={setSelectedVocalId}
            onToggleIncluded={handleToggleIncluded}
            onSelectAll={handleSelectAll}
            onEditSegment={(id) => {
              // Could open a detail panel or modal here
              setSelectedVocalId(id);
            }}
            authToken={authToken}
            groupByCategory={true}
            enabledCategories={enabledVocalCategories}
          />
        </div>
      )}

      {/* Generation Modal */}
      <GenerateClipsModal
        isOpen={showGenerateModal}
        onClose={() => setShowGenerateModal(false)}
        onGenerate={handleGenerate}
        sceneCount={scenes.length}
        clipCount={includedClipCount}
        isStarting={isStartingGeneration}
      />

      {/* Toast notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}
