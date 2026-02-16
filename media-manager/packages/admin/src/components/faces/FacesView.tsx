import { useState, useEffect, useCallback, useRef, DragEvent } from 'react';
import { FaceThumbnail } from './FaceThumbnail';
import { FaceDetailPanel } from './FaceDetailPanel';
import { MergeFacesModal } from './MergeFacesModal';
import { PerformerSection } from './PerformerSection';

interface Face {
  id: number;
  performerId: number | null;
  performerName: string | null;
  gender: number | null;
  age: number | null;
  detectionScore: number | null;
  faceCropPath: string | null;
  sourceFrame: string | null;
  sourceVideo: string | null;
  sourceDigestId: number | null;
  frameTimestamp: number | null;
  isVerified: boolean;
}

interface Performer {
  id: number;
  name: string;
  slug: string;
  gender: number | null;
  faceCount: number;
  videoCount: number;
  isPublic: boolean;
  primaryFaceId: number | null;
  faces: Face[];
}

interface FacesStats {
  totalFaces: number;
  unknownFaces: number;
  namedFaces: number;
  performerCount: number;
}

interface MultiFaceStats {
  singleFaceFrames: number;
  multiFaceFrames: number;
  total: number;
}

interface FacesViewProps {
  authHeaders: Record<string, string>;
}

export function FacesView({ authHeaders }: FacesViewProps) {
  const [performers, setPerformers] = useState<Performer[]>([]);
  const [unknownFaces, setUnknownFaces] = useState<Face[]>([]);
  const [stats, setStats] = useState<FacesStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFaces, setSelectedFaces] = useState<Set<number>>(new Set());
  const [selectedFaceId, setSelectedFaceId] = useState<number | null>(null);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);

  // Multi-face frame handling
  const [multiFaceStats, setMultiFaceStats] = useState<MultiFaceStats | null>(null);
  const [excludeMultiFace, setExcludeMultiFace] = useState(true);
  const [isIgnoringMultiFace, setIsIgnoringMultiFace] = useState(false);

  // Auto-match state
  const [autoMatchingPerformerId, setAutoMatchingPerformerId] = useState<number | null>(null);

  // Discrepancy count
  const [pendingDiscrepancies, setPendingDiscrepancies] = useState(0);

  // View mode: show all faces or group by clip (one face per clip)
  const [groupByClip, setGroupByClip] = useState(true); // Default to clip mode for less noise

  // Track last clicked face index for range selection
  const lastClickedIndexRef = useRef<number | null>(null);

  // Fetch faces data - always fetch all (performers + unknown)
  const fetchFaces = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set('filter', 'all');
      params.set('limit', '500'); // Get more faces for the unified view
      if (searchTerm) {
        params.set('search', searchTerm);
      }
      if (excludeMultiFace) {
        params.set('excludeMultiFace', 'true');
      }
      if (groupByClip) {
        params.set('groupByClip', 'true');
      }

      const response = await fetch(`/api/admin/faces?${params}`, {
        headers: authHeaders,
      });

      if (!response.ok) {
        throw new Error('Failed to fetch faces');
      }

      const data = await response.json();
      setPerformers(data.performers || []);
      setUnknownFaces(data.unknownFaces || []);
      setStats(data.stats || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, [searchTerm, excludeMultiFace, groupByClip, authHeaders]);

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

  // Fetch discrepancy stats
  const fetchDiscrepancyStats = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/discrepancies/stats', {
        headers: authHeaders,
      });
      if (response.ok) {
        const data = await response.json();
        setPendingDiscrepancies(data.pending || 0);
      }
    } catch (err) {
      console.error('Failed to fetch discrepancy stats:', err);
    }
  }, [authHeaders]);

  // Ignore all faces from multi-face frames
  const ignoreMultiFaceFaces = async () => {
    if (!confirm('This will permanently ignore all faces from frames with 2+ faces. Continue?')) {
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
        await fetchFaces();
        await fetchMultiFaceStats();
      }
    } catch (err) {
      console.error('Failed to ignore multi-face frames:', err);
    } finally {
      setIsIgnoringMultiFace(false);
    }
  };

  useEffect(() => {
    fetchFaces();
    fetchMultiFaceStats();
    fetchDiscrepancyStats();
  }, [fetchFaces, fetchMultiFaceStats, fetchDiscrepancyStats]);

  // Handle face selection with range support
  const handleFaceClick = (faceId: number, index: number, shiftKey: boolean) => {
    if (shiftKey && lastClickedIndexRef.current !== null) {
      // Range selection - select all faces between last clicked and current
      const start = Math.min(lastClickedIndexRef.current, index);
      const end = Math.max(lastClickedIndexRef.current, index);
      const rangeIds = unknownFaces.slice(start, end + 1).map(f => f.id);

      setSelectedFaces(prev => {
        const next = new Set(prev);
        rangeIds.forEach(id => next.add(id));
        return next;
      });
    } else if (shiftKey) {
      // Shift without prior click - toggle single face
      setSelectedFaces(prev => {
        const next = new Set(prev);
        if (next.has(faceId)) {
          next.delete(faceId);
        } else {
          next.add(faceId);
        }
        return next;
      });
      lastClickedIndexRef.current = index;
    } else {
      // Single select - show detail panel
      setSelectedFaceId(faceId);
      setSelectedFaces(new Set([faceId]));
      lastClickedIndexRef.current = index;
    }
  };

  // Handle performer face click (no range selection for performer faces)
  const handlePerformerFaceClick = (faceId: number, shiftKey: boolean) => {
    if (shiftKey) {
      // Toggle selection
      setSelectedFaces(prev => {
        const next = new Set(prev);
        if (next.has(faceId)) {
          next.delete(faceId);
        } else {
          next.add(faceId);
        }
        return next;
      });
    } else {
      // Single select - show detail panel
      setSelectedFaceId(faceId);
      setSelectedFaces(new Set([faceId]));
    }
  };

  // Handle performer assignment from detail panel
  const handleAssignPerformer = async (faceId: number, performerName: string) => {
    try {
      const response = await fetch(`/api/admin/faces/${faceId}`, {
        method: 'PUT',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ performerName }),
      });

      if (!response.ok) {
        throw new Error('Failed to assign performer');
      }

      // Refresh data
      await fetchFaces();
      setSelectedFaceId(null);
      setSelectedFaces(new Set());
    } catch (err) {
      console.error('Failed to assign performer:', err);
    }
  };

  // Handle drag start - include all selected faces if dragging a selected face
  const handleDragStart = (e: DragEvent, faceId: number) => {
    // If the dragged face is part of the selection, include all selected faces
    // Otherwise, just include the single dragged face
    const faceIds = selectedFaces.has(faceId) && selectedFaces.size > 1
      ? Array.from(selectedFaces)
      : [faceId];

    e.dataTransfer.setData('application/json', JSON.stringify({ faceIds }));
    e.dataTransfer.effectAllowed = 'move';
  };

  // Handle drag-and-drop face assignment to performer (supports multiple faces)
  const handleDropFacesOnPerformer = async (faceIds: number[], performerId: number, performerName: string) => {
    if (faceIds.length === 0) return;

    setIsAssigning(true);
    try {
      // Use bulk assignment endpoint
      const response = await fetch('/api/admin/faces/bulk-assign', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ faceIds, performerId }),
      });

      if (!response.ok) {
        throw new Error('Failed to assign faces to performer');
      }

      const result = await response.json();
      console.log(`Assigned ${result.assignedCount} face(s) to ${performerName}`);

      // Refresh data
      await fetchFaces();
      setSelectedFaceId(null);
      setSelectedFaces(new Set());
    } catch (err) {
      console.error('Failed to assign faces to performer:', err);
    } finally {
      setIsAssigning(false);
    }
  };

  // Handle merge completion
  const handleMergeComplete = async () => {
    setShowMergeModal(false);
    setSelectedFaces(new Set());
    setSelectedFaceId(null);
    await fetchFaces();
  };

  // Handle auto-match: find and assign matching unknown faces to a performer
  const handleAutoMatch = async (performerId: number, performerName: string) => {
    setAutoMatchingPerformerId(performerId);
    try {
      const response = await fetch(`/api/admin/performers/${performerId}/auto-match`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ threshold: 0.7 }),
      });

      if (!response.ok) {
        const error = await response.json();
        alert(error.error || 'Failed to auto-match faces');
        return;
      }

      const result = await response.json();
      if (result.matchedCount > 0) {
        console.log(`Auto-matched ${result.matchedCount} faces to ${performerName}`);
        // Refresh data to show updated face assignments
        await fetchFaces();
      } else {
        alert(`No matching faces found for ${performerName}`);
      }
    } catch (err) {
      console.error('Failed to auto-match faces:', err);
      alert('Failed to auto-match faces');
    } finally {
      setAutoMatchingPerformerId(null);
    }
  };

  // Handle toggle performer public visibility
  const handleTogglePublic = async (performerId: number, isPublic: boolean) => {
    try {
      const response = await fetch(`/api/admin/performers/${performerId}`, {
        method: 'PUT',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ isPublic }),
      });

      if (!response.ok) {
        throw new Error('Failed to update performer visibility');
      }

      // Update local state immediately
      setPerformers(prev => prev.map(p =>
        p.id === performerId ? { ...p, isPublic } : p
      ));
    } catch (err) {
      console.error('Failed to toggle performer visibility:', err);
    }
  };

  // Handle face deletion
  const handleDeleteFace = async (faceId: number) => {
    if (!confirm('Are you sure you want to delete this face?')) {
      return;
    }

    try {
      const response = await fetch(`/api/admin/faces/${faceId}`, {
        method: 'DELETE',
        headers: authHeaders,
      });

      if (!response.ok) {
        throw new Error('Failed to delete face');
      }

      await fetchFaces();
      setSelectedFaceId(null);
      setSelectedFaces(new Set());
    } catch (err) {
      console.error('Failed to delete face:', err);
    }
  };

  // Handle bulk ignore selected faces
  const handleBulkIgnore = async () => {
    if (selectedFaces.size === 0) return;
    if (!confirm(`Ignore ${selectedFaces.size} selected face(s)? They won't appear in grouping.`)) {
      return;
    }

    try {
      const response = await fetch('/api/admin/faces/bulk-ignore', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ faceIds: Array.from(selectedFaces) }),
      });

      if (!response.ok) {
        throw new Error('Failed to ignore faces');
      }

      await fetchFaces();
      setSelectedFaceId(null);
      setSelectedFaces(new Set());
      lastClickedIndexRef.current = null;
    } catch (err) {
      console.error('Failed to ignore faces:', err);
    }
  };

  // Handle bulk delete selected faces
  const handleBulkDelete = async () => {
    if (selectedFaces.size === 0) return;
    if (!confirm(`Permanently delete ${selectedFaces.size} selected face(s)? This cannot be undone.`)) {
      return;
    }

    try {
      // Delete each face (could add a bulk delete endpoint later)
      const faceIds = Array.from(selectedFaces);
      await Promise.all(
        faceIds.map(faceId =>
          fetch(`/api/admin/faces/${faceId}`, {
            method: 'DELETE',
            headers: authHeaders,
          })
        )
      );

      await fetchFaces();
      setSelectedFaceId(null);
      setSelectedFaces(new Set());
      lastClickedIndexRef.current = null;
    } catch (err) {
      console.error('Failed to delete faces:', err);
    }
  };

  // Clear selection
  const clearSelection = () => {
    setSelectedFaces(new Set());
    setSelectedFaceId(null);
  };

  // Filter performers by search term
  const filteredPerformers = searchTerm
    ? performers.filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()))
    : performers;

  if (isLoading && !stats) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-900/50 border border-red-500 rounded-lg p-4">
        <p className="text-red-300">{error}</p>
        <button
          onClick={fetchFaces}
          className="mt-2 px-4 py-2 bg-red-600 hover:bg-red-500 rounded text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex gap-4 h-full">
      {/* Main content */}
      <div className="flex-1 min-w-0">
        {/* Header */}
        <div className="flex items-center gap-4 mb-4 flex-wrap">
          {/* Search */}
          <div className="flex-1 max-w-xs">
            <input
              type="text"
              placeholder="Search performers..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-white placeholder-gray-400 focus:outline-none focus:border-purple-500"
            />
          </div>

          {/* Stats */}
          {stats && (
            <div className="text-sm text-gray-400">
              {stats.totalFaces} faces, {stats.performerCount} performers
              {stats.unknownFaces > 0 && (
                <span className="ml-2 text-orange-400">({stats.unknownFaces} unknown)</span>
              )}
            </div>
          )}

          {/* View mode toggle */}
          <div className="flex items-center gap-2 border-l border-gray-600 pl-4">
            <button
              onClick={() => setGroupByClip(false)}
              className={`px-2 py-1 text-xs rounded ${
                !groupByClip
                  ? 'bg-purple-600 text-white'
                  : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
              }`}
            >
              All Faces
            </button>
            <button
              onClick={() => setGroupByClip(true)}
              className={`px-2 py-1 text-xs rounded ${
                groupByClip
                  ? 'bg-purple-600 text-white'
                  : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
              }`}
              title="Show one face per clip (from videos with generated clips)"
            >
              By Clip
            </button>
          </div>

          {/* Selection actions */}
          {selectedFaces.size > 0 && (
            <div className="flex items-center gap-2 ml-auto">
              <span className="text-sm text-purple-400 font-medium">
                {selectedFaces.size} selected
              </span>
              <button
                onClick={() => setShowMergeModal(true)}
                className="px-2 py-1 bg-purple-600 hover:bg-purple-500 rounded text-white text-xs"
              >
                Name
              </button>
              <button
                onClick={handleBulkIgnore}
                className="px-2 py-1 bg-orange-600/30 hover:bg-orange-600/50 text-orange-400 rounded text-xs border border-orange-600/30"
              >
                Ignore
              </button>
              <button
                onClick={handleBulkDelete}
                className="px-2 py-1 bg-red-600/30 hover:bg-red-600/50 text-red-400 rounded text-xs border border-red-600/30"
              >
                Delete
              </button>
              <button
                onClick={clearSelection}
                className="px-2 py-1 bg-gray-600 hover:bg-gray-500 rounded text-white text-xs"
              >
                ✕
              </button>
            </div>
          )}

          {/* Assigning indicator */}
          {isAssigning && (
            <div className="flex items-center gap-2 text-purple-400">
              <div className="animate-spin rounded-full h-4 w-4 border-2 border-purple-500 border-t-transparent"></div>
              <span className="text-sm">Assigning...</span>
            </div>
          )}
        </div>

        {/* Discrepancy alert */}
        {pendingDiscrepancies > 0 && (
          <div className="bg-amber-900/30 border border-amber-600/40 rounded-lg p-3 mb-4">
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span className="text-amber-300 text-sm font-medium">
                {pendingDiscrepancies} performer {pendingDiscrepancies === 1 ? 'discrepancy needs' : 'discrepancies need'} review
              </span>
              <span className="text-amber-400/60 text-xs">
                — Switch to the Discrepancies tab above
              </span>
            </div>
          </div>
        )}

        {/* Multi-face frame controls */}
        {multiFaceStats && multiFaceStats.multiFaceFrames > 0 && (
          <div className="bg-orange-900/20 border border-orange-600/30 rounded-lg p-3 mb-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <span className="text-orange-400 text-sm font-medium">
                  {multiFaceStats.multiFaceFrames} faces in multi-person frames
                </span>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={excludeMultiFace}
                    onChange={e => setExcludeMultiFace(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-500 text-purple-500 focus:ring-purple-500 bg-gray-700"
                  />
                  <span className="text-sm text-gray-300">Hide from view</span>
                </label>
              </div>
              <button
                onClick={ignoreMultiFaceFaces}
                disabled={isIgnoringMultiFace}
                className="px-3 py-1.5 text-sm bg-orange-600/20 hover:bg-orange-600/30 text-orange-400 rounded border border-orange-600/30 disabled:opacity-50"
              >
                {isIgnoringMultiFace ? 'Ignoring...' : 'Ignore all multi-face permanently'}
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              Frames with multiple faces are harder to match. You can hide them or permanently ignore them.
            </p>
          </div>
        )}

        {/* Face grid - unified view */}
        <div className="space-y-6 overflow-y-auto max-h-[calc(100vh-250px)]">
          {/* Named performers (drop targets) */}
          {filteredPerformers.length > 0 && (
            <PerformerSection
              title="Named Performers"
              performers={filteredPerformers}
              selectedFaces={selectedFaces}
              onFaceClick={handlePerformerFaceClick}
              onDropFaces={handleDropFacesOnPerformer}
              onAutoMatch={handleAutoMatch}
              onTogglePublic={handleTogglePublic}
              autoMatchingPerformerId={autoMatchingPerformerId}
            />
          )}

          {/* Unknown faces (draggable) */}
          {unknownFaces.length > 0 && (
            <div>
              <h3 className="text-sm font-medium text-gray-400 mb-2">
                {groupByClip ? 'Faces from Clips' : 'Unknown Faces'} ({unknownFaces.length})
                <span className="text-xs text-gray-500 ml-2">
                  {groupByClip
                    ? 'one best face per clip'
                    : 'shift+click to select range, drag onto performers'}
                </span>
              </h3>
              <div className="grid grid-cols-8 sm:grid-cols-10 md:grid-cols-12 lg:grid-cols-16 xl:grid-cols-20 gap-1.5">
                {unknownFaces.map((face, index) => (
                  <FaceThumbnail
                    key={face.id}
                    face={face}
                    isSelected={selectedFaces.has(face.id)}
                    onClick={(e) => handleFaceClick(face.id, index, e.shiftKey)}
                    draggable={true}
                    onDragStart={(e) => handleDragStart(e, face.id)}
                    selectedCount={selectedFaces.has(face.id) ? selectedFaces.size : undefined}
                    size="small"
                  />
                ))}
              </div>
            </div>
          )}

          {/* Empty state */}
          {filteredPerformers.length === 0 && unknownFaces.length === 0 && (
            <div className="text-center py-12 text-gray-400">
              <p>No faces found.</p>
              <p className="text-sm mt-2">
                {groupByClip
                  ? 'No clips with detected faces. Generate clips from digests first, or switch to "All Faces" mode.'
                  : 'Run a digest with face detection enabled to extract faces.'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Detail panel */}
      {selectedFaceId && (
        <div className="w-80 flex-shrink-0">
          <FaceDetailPanel
            faceId={selectedFaceId}
            authHeaders={authHeaders}
            onAssign={handleAssignPerformer}
            onDelete={handleDeleteFace}
            onClose={() => {
              setSelectedFaceId(null);
              setSelectedFaces(new Set());
            }}
          />
        </div>
      )}

      {/* Merge modal */}
      {showMergeModal && (
        <MergeFacesModal
          faceIds={Array.from(selectedFaces)}
          authHeaders={authHeaders}
          onComplete={handleMergeComplete}
          onClose={() => setShowMergeModal(false)}
        />
      )}
    </div>
  );
}
