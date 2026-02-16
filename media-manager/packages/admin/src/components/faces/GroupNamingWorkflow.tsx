import { useState, useEffect, useCallback, useRef } from 'react';
import { GroupFaceThumbnail } from './GroupFaceThumbnail';

interface EnhancedFace {
  id: number;
  faceCropPath: string | null;
  gender: number | null;
  age: number | null;
  detectionScore: number | null;
  similarityToCentroid: number;
  isOutlier: boolean;
}

interface GroupQuality {
  cohesion: number;
  minSimilarity: number;
  maxSimilarity: number;
  outlierCandidates: number[];
}

interface EnhancedFaceGroup {
  id: string;
  representativeFaceId: number;
  faceCropPath: string | null;
  gender: number | null;
  avgAge: number;
  faceIds: number[];
  count: number;
  quality: GroupQuality;
  faces: EnhancedFace[];
}

interface Performer {
  id: number;
  name: string;
  primaryFaceCropPath?: string | null;
}

interface PerformerSuggestion {
  performerId: number;
  performerName: string;
  matchingFaces: number;
  avgSimilarity: number;
  highestSimilarity: number;
  representativeFaceCropPath: string | null;
}

interface MultiFaceStats {
  singleFaceFrames: number;
  multiFaceFrames: number;
  total: number;
}

interface GroupNamingWorkflowProps {
  authHeaders: Record<string, string>;
  onComplete: () => void;
}

export function GroupNamingWorkflow({ authHeaders, onComplete }: GroupNamingWorkflowProps) {
  const [groups, setGroups] = useState<EnhancedFaceGroup[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [performerName, setPerformerName] = useState('');
  const [performers, setPerformers] = useState<Performer[]>([]);
  const [suggestions, setSuggestions] = useState<PerformerSuggestion[]>([]);
  const [selectedFaceIds, setSelectedFaceIds] = useState<Set<number>>(new Set());
  const [namedCount, setNamedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);

  // Filtering options
  const [excludeMultiFace, setExcludeMultiFace] = useState(true); // Default: only show single-face frames
  const [multiFaceStats, setMultiFaceStats] = useState<MultiFaceStats | null>(null);
  const [isIgnoringMultiFace, setIsIgnoringMultiFace] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch groups with filtering options
  const fetchGroups = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ minSize: '2' });
      if (excludeMultiFace) {
        params.set('excludeMultiFace', 'true');
      }

      const response = await fetch(`/api/admin/faces/groups?${params}`, {
        headers: authHeaders,
      });
      if (response.ok) {
        const data = await response.json();
        setGroups(data.groups || []);
      }
    } catch (err) {
      console.error('Failed to fetch groups:', err);
    } finally {
      setIsLoading(false);
    }
  }, [authHeaders, excludeMultiFace]);

  // Fetch multi-face stats
  const fetchMultiFaceStats = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/faces/multi-face-stats', {
        headers: authHeaders,
      });
      if (response.ok) {
        const data = await response.json();
        setMultiFaceStats(data.summary);
      }
    } catch (err) {
      console.error('Failed to fetch multi-face stats:', err);
    }
  }, [authHeaders]);

  // Ignore all faces from multi-face frames
  const ignoreMultiFaceFaces = useCallback(async () => {
    if (!confirm('This will mark all faces from frames with 2+ faces as ignored. Continue?')) {
      return;
    }

    setIsIgnoringMultiFace(true);
    try {
      const response = await fetch('/api/admin/faces/bulk-ignore', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ minFacesInFrame: 2 }),
      });

      if (response.ok) {
        const data = await response.json();
        console.log(`Ignored ${data.affectedCount} faces from multi-face frames`);
        // Refresh data
        await fetchGroups();
        await fetchMultiFaceStats();
      }
    } catch (err) {
      console.error('Failed to ignore multi-face frames:', err);
    } finally {
      setIsIgnoringMultiFace(false);
    }
  }, [authHeaders, fetchGroups, fetchMultiFaceStats]);

  // Fetch performers for autocomplete
  const fetchPerformers = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/performers?limit=200', {
        headers: authHeaders,
      });
      if (response.ok) {
        const data = await response.json();
        setPerformers(data.performers || []);
      }
    } catch (err) {
      console.error('Failed to fetch performers:', err);
    }
  }, [authHeaders]);

  // Fetch suggestions for current group
  const fetchSuggestions = useCallback(async (faceId: number) => {
    try {
      const response = await fetch(`/api/admin/faces/${faceId}`, {
        headers: authHeaders,
      });
      if (response.ok) {
        const data = await response.json();
        setSuggestions(data.suggestions || []);
      }
    } catch (err) {
      console.error('Failed to fetch suggestions:', err);
    }
  }, [authHeaders]);

  useEffect(() => {
    fetchGroups();
    fetchPerformers();
    fetchMultiFaceStats();
  }, [fetchGroups, fetchPerformers, fetchMultiFaceStats]);

  // Fetch suggestions when current group changes
  useEffect(() => {
    const currentGroup = groups[currentIndex];
    if (currentGroup) {
      fetchSuggestions(currentGroup.representativeFaceId);
      setPerformerName('');
      setSelectedFaceIds(new Set());
    }
  }, [currentIndex, groups, fetchSuggestions]);

  // Focus input when group changes
  useEffect(() => {
    inputRef.current?.focus();
  }, [currentIndex]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't handle if in input
      if (e.target instanceof HTMLInputElement) {
        if (e.key === 'Enter' && performerName.trim()) {
          e.preventDefault();
          handleSave();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          handleSkip();
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'n') {
        handleSkip();
      } else if (e.key === 'ArrowLeft' || e.key === 'p') {
        goToPrevious();
      } else if (e.key >= '1' && e.key <= '9') {
        const idx = parseInt(e.key) - 1;
        if (suggestions[idx]) {
          setPerformerName(suggestions[idx].performerName);
          inputRef.current?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [performerName, suggestions]);

  const currentGroup = groups[currentIndex];

  // Filter autocomplete suggestions
  const filteredPerformers = performerName.trim()
    ? performers.filter(p =>
        p.name.toLowerCase().includes(performerName.toLowerCase())
      ).slice(0, 8)
    : [];

  // Handle save
  const handleSave = async () => {
    if (!currentGroup || !performerName.trim()) return;

    setIsSaving(true);
    try {
      // If some faces are selected (for removal), only merge the unselected ones
      const faceIdsToMerge = selectedFaceIds.size > 0
        ? currentGroup.faceIds.filter(id => !selectedFaceIds.has(id))
        : currentGroup.faceIds;

      if (faceIdsToMerge.length === 0) {
        // All faces were excluded, skip to next
        handleSkip();
        return;
      }

      const response = await fetch('/api/admin/faces/merge', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          faceIds: faceIdsToMerge,
          performerName: performerName.trim(),
          primaryFaceId: currentGroup.representativeFaceId,
        }),
      });

      if (response.ok) {
        setNamedCount(prev => prev + 1);
        // Remove the current group from the list
        setGroups(prev => prev.filter((_, i) => i !== currentIndex));
        // Reset state for next group
        setPerformerName('');
        setSelectedFaceIds(new Set());
        setSuggestions([]);

        // If this was the last group, we're done
        if (currentIndex >= groups.length - 1) {
          onComplete();
        }
      }
    } catch (err) {
      console.error('Failed to merge faces:', err);
    } finally {
      setIsSaving(false);
    }
  };

  // Handle skip
  const handleSkip = () => {
    setSkippedCount(prev => prev + 1);
    setPerformerName('');
    setSelectedFaceIds(new Set());
    setSuggestions([]);

    if (currentIndex < groups.length - 1) {
      setCurrentIndex(prev => prev + 1);
    } else {
      // End of groups
      onComplete();
    }
  };

  // Go to previous
  const goToPrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1);
    }
  };

  // Toggle face selection (for removal)
  const toggleFaceSelection = (faceId: number) => {
    setSelectedFaceIds(prev => {
      const next = new Set(prev);
      if (next.has(faceId)) {
        next.delete(faceId);
      } else {
        next.add(faceId);
      }
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-400 text-lg mb-2">No face groups to name</p>
        <p className="text-gray-500 text-sm mb-4">
          All face groups have been processed or there are no groups with 2+ faces.
        </p>

        {/* Show multi-face stats if there are excluded faces */}
        {multiFaceStats && multiFaceStats.multiFaceFrames > 0 && excludeMultiFace && (
          <div className="bg-gray-800 rounded-lg p-4 mb-4 max-w-md mx-auto">
            <p className="text-sm text-orange-400 mb-2">
              {multiFaceStats.multiFaceFrames} faces hidden (multi-person frames)
            </p>
            <div className="flex gap-2 justify-center">
              <button
                onClick={() => setExcludeMultiFace(false)}
                className="px-3 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 rounded text-white"
              >
                Show multi-face
              </button>
              <button
                onClick={ignoreMultiFaceFaces}
                disabled={isIgnoringMultiFace}
                className="px-3 py-1.5 text-sm bg-orange-600/20 hover:bg-orange-600/30 text-orange-400 rounded border border-orange-600/30 disabled:opacity-50"
              >
                {isIgnoringMultiFace ? 'Ignoring...' : 'Ignore all'}
              </button>
            </div>
          </div>
        )}

        <button
          onClick={onComplete}
          className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded text-white"
        >
          Done
        </button>
      </div>
    );
  }

  const cohesionPercent = Math.round(currentGroup.quality.cohesion * 100);
  const primaryFace = currentGroup.faces.find(f => f.id === currentGroup.representativeFaceId) || currentGroup.faces[0];
  const primaryImageUrl = primaryFace?.faceCropPath
    ? `/api/faces/crops${primaryFace.faceCropPath.replace(/^.*\/face_crops/, '')}`
    : null;

  return (
    <div className="max-w-4xl mx-auto">
      {/* Multi-face filter options */}
      {multiFaceStats && multiFaceStats.multiFaceFrames > 0 && (
        <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-3 mb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeMultiFace}
                  onChange={e => setExcludeMultiFace(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-500 text-purple-500 focus:ring-purple-500 bg-gray-700"
                />
                <span className="text-sm text-gray-300">Hide multi-face frames</span>
              </label>
              <span className="text-xs text-gray-500">
                {multiFaceStats.multiFaceFrames} faces in multi-person frames
              </span>
            </div>
            <button
              onClick={ignoreMultiFaceFaces}
              disabled={isIgnoringMultiFace}
              className="px-3 py-1 text-xs bg-orange-600/20 hover:bg-orange-600/30 text-orange-400 rounded border border-orange-600/30 disabled:opacity-50"
            >
              {isIgnoringMultiFace ? 'Ignoring...' : 'Ignore all multi-face'}
            </button>
          </div>
        </div>
      )}

      {/* Header with progress and naming input */}
      <div className="bg-gray-800 rounded-lg p-4 mb-6">
        {/* Top row: progress info */}
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm text-gray-400">
            Group {currentIndex + 1} of {groups.length}
          </span>
          <span className="text-sm text-gray-400">
            {namedCount} named, {skippedCount} skipped
          </span>
        </div>
        <div className="w-full bg-gray-700 rounded-full h-2 mb-4">
          <div
            className="bg-purple-500 h-2 rounded-full transition-all"
            style={{ width: `${((namedCount + skippedCount) / (groups.length + namedCount)) * 100}%` }}
          />
        </div>

        {/* Name input row */}
        <div className="relative">
          <div className="flex items-center gap-3">
            <label className="text-sm text-gray-400 whitespace-nowrap">
              Name this person:
            </label>
            <div className="flex-1 relative">
              <input
                ref={inputRef}
                type="text"
                value={performerName}
                onChange={e => setPerformerName(e.target.value)}
                placeholder="Enter performer name..."
                className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-purple-500"
                autoFocus
              />

              {/* Autocomplete dropdown */}
              {filteredPerformers.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-gray-700 border border-gray-600 rounded-lg shadow-lg z-10 max-h-48 overflow-y-auto">
                  {filteredPerformers.map(p => (
                    <button
                      key={p.id}
                      onClick={() => setPerformerName(p.name)}
                      className="w-full px-4 py-2 text-left text-white hover:bg-gray-600 flex items-center gap-2"
                    >
                      {p.primaryFaceCropPath && (
                        <img
                          src={`/api/faces/crops${p.primaryFaceCropPath.replace(/^.*\/face_crops/, '')}`}
                          alt=""
                          className="w-6 h-6 rounded-full object-cover"
                        />
                      )}
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={handleSkip}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded text-white text-sm whitespace-nowrap"
            >
              Skip
            </button>
            <button
              onClick={handleSave}
              disabled={!performerName.trim() || isSaving}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed rounded text-white text-sm font-medium whitespace-nowrap"
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </div>

      {/* Current group panel */}
      <div className="bg-gray-800 rounded-lg p-6 border border-gray-700">
        {/* Group header */}
        <div className="flex items-start gap-6 mb-6">
          {/* Primary face */}
          <div className="flex-shrink-0">
            <div className="w-32 h-32 rounded-full overflow-hidden bg-gray-700">
              {primaryImageUrl ? (
                <img
                  src={primaryImageUrl}
                  alt="Primary face"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-400 text-2xl">?</div>
              )}
            </div>
            <div className="text-center mt-2 text-sm text-gray-400">
              {currentGroup.gender === 0 ? 'Female' : currentGroup.gender === 1 ? 'Male' : 'Unknown'}
              {currentGroup.avgAge > 0 && `, ~${Math.round(currentGroup.avgAge)}y`}
            </div>
          </div>

          {/* Face info and suggestions */}
          <div className="flex-1">
            <div className="flex items-center gap-4 mb-4">
              <h3 className="text-lg font-medium text-white">
                {currentGroup.count} faces
              </h3>
              <span
                className={`px-2 py-0.5 rounded text-xs ${
                  cohesionPercent >= 80
                    ? 'bg-green-900/50 text-green-400'
                    : cohesionPercent >= 60
                    ? 'bg-yellow-900/50 text-yellow-400'
                    : 'bg-orange-900/50 text-orange-400'
                }`}
              >
                {cohesionPercent}% cohesion
              </span>
            </div>

            {/* AI Suggestions */}
            {suggestions.length > 0 && (
              <div>
                <label className="block text-sm text-gray-400 mb-2">
                  Suggestions:
                </label>
                <div className="flex flex-wrap gap-2">
                  {suggestions.slice(0, 5).map((s, idx) => (
                    <button
                      key={s.performerId}
                      onClick={() => setPerformerName(s.performerName)}
                      className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm text-white flex items-center gap-2"
                    >
                      <span className="text-gray-500 text-xs">{idx + 1}</span>
                      {s.performerName}
                      <span className="text-purple-400 text-xs">
                        {Math.round(s.highestSimilarity * 100)}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* All faces in group */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <label className="text-sm text-gray-400">
              All faces in group (click to exclude):
            </label>
            {selectedFaceIds.size > 0 && (
              <span className="text-sm text-orange-400">
                {selectedFaceIds.size} excluded
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            {currentGroup.faces.map(face => (
              <GroupFaceThumbnail
                key={face.id}
                face={face}
                isSelected={selectedFaceIds.has(face.id)}
                onClick={() => toggleFaceSelection(face.id)}
                showSimilarity={true}
                size="medium"
              />
            ))}
          </div>
          {currentGroup.quality.outlierCandidates.length > 0 && (
            <p className="mt-2 text-xs text-orange-400">
              {currentGroup.quality.outlierCandidates.length} face(s) may not belong to this group (orange border)
            </p>
          )}
        </div>

        {/* Navigation and hints */}
        <div className="flex items-center justify-between pt-4 border-t border-gray-700">
          <button
            onClick={goToPrevious}
            disabled={currentIndex === 0}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed rounded text-white"
          >
            Previous
          </button>

          {/* Keyboard hints */}
          <div className="text-xs text-gray-500">
            <kbd className="px-1 bg-gray-700 rounded">Enter</kbd> save,{' '}
            <kbd className="px-1 bg-gray-700 rounded">Esc</kbd> skip,{' '}
            <kbd className="px-1 bg-gray-700 rounded">1-5</kbd> suggestion
          </div>
        </div>
      </div>
    </div>
  );
}
