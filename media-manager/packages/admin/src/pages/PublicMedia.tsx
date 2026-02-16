import { useEffect, useState, useRef, useCallback } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { SortableMediaCard } from '../components/SortableMediaCard';
import { DeleteConfirmModal } from '../components/DeleteConfirmModal';
import { OperationProgressModal } from '../components/OperationProgressModal';
import { MoveToLocalModal } from '../components/MoveToLocalModal';
import { useSFWMode } from '../contexts/SFWContext';
import {
  AdminPageHeader,
  SelectionActionBar,
  AdminMediaCard,
  LockOverlay,
  FileTreePanel,
  FileTree,
  type ActionGroup,
  type DirectoryType,
} from '../components/shared';
import { useLocalStorageState, useAutoScanSettings, useFileTree } from '../hooks';
import { getAuthHeaders } from '../utils/api';

interface PublicMediaItem {
  id: number;
  path: string;
  filename: string;
  category: 'compilations' | 'curated' | 'playback' | 'videos' | 'quickies';
  durationSeconds: number | null;
  quality: string | null;
  orientation: 'H' | 'V' | null;
  thumbnailPath: string | null;
  viewCount: number;
  upvoteCount: number;
  isLocked: boolean;
  lockedAt: string | null;
  position: number;
}

interface Stats {
  total: number;
  locked: number;
  unlocked: number;
}

export default function PublicMedia() {
  const { sfwMode } = useSFWMode();
  const [media, setMedia] = useState<PublicMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [lockedFilter, setLockedFilter] = useState<string>('');
  const [sort, setSort] = useState<string>('recent');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [reorderMode, setReorderMode] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const limit = 48;

  // File tree state
  const { isVisible: treeVisible, toggleVisible: toggleTreeVisible, isCollapsed: treeCollapsed, setCollapsed: setTreeCollapsed, expandedTypes, toggleExpanded } = useFileTree('public-media');
  const [directoryTypes, setDirectoryTypes] = useState<DirectoryType[]>([]);

  // View mode state (grid or compact) - persisted to localStorage
  const [viewMode, setViewMode] = useLocalStorageState<'grid' | 'compact'>('public-media-view-mode', 'grid');

  // Delete/Move operation state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [operationInProgress, setOperationInProgress] = useState<'delete' | 'move' | null>(null);
  const [operationProgress, setOperationProgress] = useState({
    total: 0,
    completed: 0,
    currentFile: '',
    results: [] as Array<{ id: number; filename: string; success: boolean; error?: string }>,
    isComplete: false,
  });
  const [showProgressModal, setShowProgressModal] = useState(false);
  // For single-item operations, temporarily store the item ID
  const [singleItemId, setSingleItemId] = useState<number | null>(null);
  // Public scan state
  const [scanLoading, setScanLoading] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Auto-scan settings from custom hook
  const {
    autoScanEnabled,
    autoScanTime,
    nextScheduledRun,
    autoScanLoading,
    handleAutoScanToggle,
    handleAutoScanTimeChange,
  } = useAutoScanSettings('/api/admin/settings/auto-public-scan');

  // DnD Kit sensors for drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Handle drag end for reordering
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = media.findIndex((m) => m.id === active.id);
      const newIndex = media.findIndex((m) => m.id === over.id);

      const newOrder = arrayMove(media, oldIndex, newIndex);
      setMedia(newOrder);

      // Save to server
      await saveReorder(newOrder);
    }
  };

  // Save reorder to server
  const saveReorder = async (items: PublicMediaItem[]) => {
    setSavingOrder(true);
    try {
      const token = localStorage.getItem('accessToken');
      const reorderItems = items.map((m, idx) => ({ id: m.id, position: idx }));
      await fetch('/api/admin/public-media/reorder', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ items: reorderItems }),
      });
    } catch (err) {
      console.error('Failed to save reorder:', err);
    } finally {
      setSavingOrder(false);
    }
  };

  const fetchMedia = useCallback(async (append = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }

    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (category) params.set('category', category);
    if (lockedFilter) params.set('isLocked', lockedFilter);
    if (sort) params.set('sort', sort);
    params.set('offset', append ? offset.toString() : '0');
    params.set('limit', limit.toString());

    try {
      const response = await fetch(`/api/admin/public-media?${params}`, {
        headers: getAuthHeaders(),
      });
      const data = await response.json();
      if (append) {
        setMedia(prev => [...prev, ...data.data]);
      } else {
        setMedia(data.data);
      }
      setTotal(data.total);
    } catch (err) {
      console.error('Failed to fetch public media:', err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [search, category, lockedFilter, sort, offset, limit]);

  const fetchStats = async () => {
    try {
      const response = await fetch('/api/admin/public-media/stats', {
        headers: getAuthHeaders(),
      });
      const data = await response.json();
      setStats(data);
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  // Initial fetch and filter changes
  useEffect(() => {
    setOffset(0);
    setMedia([]);
    fetchMedia(false);
  }, [search, category, lockedFilter, sort]);

  // Load more when offset changes (but not on initial load)
  useEffect(() => {
    if (offset > 0) {
      fetchMedia(true);
    }
  }, [offset]);

  // Infinite scroll observer (disabled in reorder mode)
  useEffect(() => {
    if (reorderMode) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loading && !loadingMore && media.length < total) {
          setOffset(prev => prev + limit);
        }
      },
      { threshold: 0.1 }
    );

    if (loadMoreRef.current) {
      observer.observe(loadMoreRef.current);
    }

    return () => observer.disconnect();
  }, [loading, loadingMore, media.length, total, reorderMode, limit]);

  useEffect(() => {
    fetchStats();
    // Fetch directory types for file tree
    fetch('/api/videos/directory-types?scope=public', { headers: getAuthHeaders() })
      .then(res => res.json())
      .then(data => setDirectoryTypes(data))
      .catch(err => console.error('Failed to fetch directory types:', err));
  }, []);

  // Handle file tree category selection
  const handleSelectCategory = useCallback((cat: string | null) => {
    setCategory(cat);
    setOffset(0);
  }, []);

  const handleLock = async (id: number) => {
    setActionLoading(true);
    try {
      await fetch(`/api/admin/public-media/${id}/lock`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      await Promise.all([fetchMedia(), fetchStats()]);
    } catch (err) {
      console.error('Failed to lock video:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleUnlock = async (id: number) => {
    setActionLoading(true);
    try {
      await fetch(`/api/admin/public-media/${id}/unlock`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      await Promise.all([fetchMedia(), fetchStats()]);
    } catch (err) {
      console.error('Failed to unlock video:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleBulkLock = async () => {
    if (selectedIds.size === 0) return;
    setActionLoading(true);
    try {
      await fetch('/api/admin/public-media/bulk-lock', {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      });
      setSelectedIds(new Set());
      await Promise.all([fetchMedia(), fetchStats()]);
    } catch (err) {
      console.error('Failed to bulk lock:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleBulkUnlock = async () => {
    if (selectedIds.size === 0) return;
    setActionLoading(true);
    try {
      await fetch('/api/admin/public-media/bulk-unlock', {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      });
      setSelectedIds(new Set());
      await Promise.all([fetchMedia(), fetchStats()]);
    } catch (err) {
      console.error('Failed to bulk unlock:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const toggleSelection = (id: number) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const handleSelectAll = () => {
    if (selectedIds.size === media.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(media.map((m) => m.id)));
    }
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  // Execute SSE operation (delete or move)
  const executeOperation = async (
    endpoint: string,
    operation: 'delete' | 'move',
    body: Record<string, unknown>
  ) => {
    setOperationInProgress(operation);
    setOperationProgress({
      total: 0,
      completed: 0,
      currentFile: '',
      results: [],
      isComplete: false,
    });
    setShowProgressModal(true);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));

              if (data.type === 'start') {
                setOperationProgress(prev => ({
                  ...prev,
                  total: data.totalFiles,
                }));
              } else if (data.type === 'progress') {
                setOperationProgress(prev => ({
                  ...prev,
                  currentFile: data.currentFile,
                  completed: data.completed,
                }));
              } else if (data.type === 'file_complete' || data.type === 'file_error') {
                setOperationProgress(prev => ({
                  ...prev,
                  results: [...prev.results, {
                    id: data.id,
                    filename: data.filename,
                    success: data.type === 'file_complete',
                    error: data.error,
                  }],
                }));
              } else if (data.type === 'complete') {
                setOperationProgress(prev => ({
                  ...prev,
                  completed: prev.total,
                  isComplete: true,
                }));
              }
            } catch (e) {
              console.error('Failed to parse SSE event:', e);
            }
          }
        }
      }
    } catch (err) {
      console.error('Operation failed:', err);
      setOperationProgress(prev => ({
        ...prev,
        isComplete: true,
      }));
    }
  };

  // Handle delete confirmation
  const handleDeleteConfirm = async () => {
    const ids = getOperationIds();
    setShowDeleteModal(false);
    await executeOperation(
      '/api/admin/videos/delete-from-public',
      'delete',
      { publicMediaIds: ids }
    );
  };

  // Handle move confirmation
  const handleMoveConfirm = async (destinationType: string, subdirectory?: string) => {
    const ids = getOperationIds();
    setShowMoveModal(false);
    await executeOperation(
      '/api/admin/videos/move-to-local',
      'move',
      {
        publicMediaIds: ids,
        destinationType,
        subdirectory,
      }
    );
  };

  // Handle modal close without action
  const handleDeleteModalClose = () => {
    setShowDeleteModal(false);
    setSingleItemId(null);
  };

  const handleMoveModalClose = () => {
    setShowMoveModal(false);
    setSingleItemId(null);
  };

  // Close progress modal and refresh
  const handleProgressClose = () => {
    setShowProgressModal(false);
    setOperationInProgress(null);
    setSelectedIds(new Set());
    setSingleItemId(null);
    fetchMedia();
    fetchStats();
  };

  // Run public scan
  const handleRunPublicScan = async () => {
    setScanLoading(true);
    try {
      await fetch('/api/jobs', {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'public_scan',
          params: {},
        }),
      });
      // Close the modal after starting the scan
      handleProgressClose();
    } catch (err) {
      console.error('Failed to start public scan:', err);
    } finally {
      setScanLoading(false);
    }
  };

  // Single-item delete
  const handleSingleDelete = (id: number) => {
    setSingleItemId(id);
    setShowDeleteModal(true);
  };

  // Single-item move
  const handleSingleMove = (id: number) => {
    setSingleItemId(id);
    setShowMoveModal(true);
  };

  // Get the IDs to operate on (either selected or single item)
  const getOperationIds = (): number[] => {
    if (singleItemId !== null) {
      return [singleItemId];
    }
    return Array.from(selectedIds);
  };

  const operationItemCount = singleItemId !== null ? 1 : selectedIds.size;

  return (
    <div className="space-y-6">
      {/* Header */}
      <AdminPageHeader
        title="Public Media"
        stats={
          stats && (
            <div className="flex items-center gap-4 text-sm text-gray-400">
              <span>{stats.total} total</span>
              <span className="text-red-400">{stats.locked} locked</span>
              <span className="text-green-400">{stats.unlocked} unlocked</span>
            </div>
          )
        }
        autoScan={{
          enabled: autoScanEnabled,
          time: autoScanTime,
          loading: autoScanLoading,
          nextScheduledRun,
          onToggle: handleAutoScanToggle,
          onTimeChange: handleAutoScanTimeChange,
        }}
        viewMode={{
          current: viewMode,
          onToggle: () => setViewMode(viewMode === 'grid' ? 'compact' : 'grid'),
        }}
        selectionMode={{
          active: selectionMode,
          onToggle: () => {
            if (selectionMode) {
              clearSelection();
            } else {
              setSelectionMode(true);
            }
          },
          label: 'Select Media',
        }}
      />

      {/* Selection Action Bar */}
      <SelectionActionBar
        isVisible={selectionMode}
        selectedCount={selectedIds.size}
        totalCount={media.length}
        onSelectAll={handleSelectAll}
        onClearSelection={clearSelection}
        selectAllChecked={selectedIds.size === media.length && media.length > 0}
        actionGroups={[
          {
            actions: [
              { id: 'lock', label: `Lock ${selectedIds.size}`, onClick: handleBulkLock, variant: 'danger', disabled: actionLoading || operationInProgress !== null },
              { id: 'unlock', label: `Unlock ${selectedIds.size}`, onClick: handleBulkUnlock, variant: 'success', disabled: actionLoading || operationInProgress !== null },
            ],
          },
          {
            actions: [
              { id: 'move', label: `Move to Local (${selectedIds.size})`, onClick: () => setShowMoveModal(true), variant: 'info', disabled: actionLoading || operationInProgress !== null },
              { id: 'delete', label: `Delete (${selectedIds.size})`, onClick: () => setShowDeleteModal(true), variant: 'danger', disabled: actionLoading || operationInProgress !== null },
            ],
          },
        ] as ActionGroup[]}
      />

      {/* Filters */}
      {/* Mobile filter toggle */}
      <div className="md:hidden flex items-center gap-2">
        <button
          onClick={toggleTreeVisible}
          className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
            treeVisible
              ? 'bg-purple-600 hover:bg-purple-700'
              : 'bg-gray-700 hover:bg-gray-600'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
          </svg>
          Tree
        </button>
        <input
          type="text"
          placeholder="Search..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
          className="flex-1 px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500"
        />
        <button
          onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
          className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
            (category || lockedFilter || sort !== 'recent') ? 'bg-purple-600 hover:bg-purple-700' : 'bg-gray-700 hover:bg-gray-600'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
          </svg>
          Filters
          {(category || lockedFilter || sort !== 'recent') && (
            <span className="bg-white/20 rounded-full px-1.5 text-xs">
              {(category ? 1 : 0) + (lockedFilter ? 1 : 0) + (sort !== 'recent' ? 1 : 0)}
            </span>
          )}
        </button>
      </div>
      <div className={`${mobileFiltersOpen ? 'flex' : 'hidden'} md:flex flex-wrap gap-2 md:gap-4 items-center`}>
        {/* Tree view toggle button */}
        <button
          onClick={toggleTreeVisible}
          className={`hidden md:flex px-3 py-2 rounded-lg text-sm font-medium transition-colors items-center gap-2 ${
            treeVisible
              ? 'bg-purple-600 hover:bg-purple-700'
              : 'bg-gray-700 hover:bg-gray-600'
          }`}
          title={treeVisible ? 'Hide folder tree' : 'Show folder tree'}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
          </svg>
          Tree
        </button>

        <input
          type="text"
          placeholder="Search..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
          className="hidden md:block w-full md:w-auto px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500"
        />

        {/* Category dropdown - only when tree is hidden */}
        {!treeVisible && (
          <select
            value={category || ''}
            onChange={(e) => {
              setCategory(e.target.value || null);
              setOffset(0);
            }}
            className="flex-1 md:flex-none px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500"
          >
            <option value="">All Categories</option>
            <option value="compilations">Compilations</option>
            <option value="curated">Curated</option>
            <option value="playback">Playback</option>
            <option value="quickies">Quickies</option>
            <option value="videos">Videos</option>
          </select>
        )}

        <select
          value={lockedFilter}
          onChange={(e) => {
            setLockedFilter(e.target.value);
            setOffset(0);
          }}
          className="flex-1 md:flex-none px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500"
        >
          <option value="">All Status</option>
          <option value="true">Locked Only</option>
          <option value="false">Unlocked Only</option>
        </select>
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setOffset(0);
          }}
          className="flex-1 md:flex-none px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500"
          disabled={reorderMode}
        >
          <option value="recent">Most Recent</option>
          <option value="popular">Most Popular</option>
          <option value="most_viewed">Most Viewed</option>
        </select>

        {/* View mode toggle */}
        <button
          onClick={() => setViewMode(viewMode === 'grid' ? 'compact' : 'grid')}
          className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
            viewMode === 'compact'
              ? 'bg-purple-600 hover:bg-purple-700'
              : 'bg-gray-700 hover:bg-gray-600'
          }`}
          title={viewMode === 'grid' ? 'Switch to compact view' : 'Switch to grid view'}
        >
          {viewMode === 'grid' ? (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
            </svg>
          ) : (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
            </svg>
          )}
          <span className="hidden md:inline">{viewMode === 'grid' ? 'Compact' : 'Grid'}</span>
        </button>

        {/* Reorder Playlist button (only for curated category) */}
        {category === 'curated' && (
          <button
            onClick={() => setReorderMode(!reorderMode)}
            disabled={savingOrder}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              reorderMode
                ? 'bg-purple-600 hover:bg-purple-700'
                : 'bg-gray-700 hover:bg-gray-600'
            }`}
          >
            {savingOrder ? (
              <span className="flex items-center gap-2">
                <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>
                Saving...
              </span>
            ) : reorderMode ? (
              'Done Reordering'
            ) : (
              'Reorder Playlist'
            )}
          </button>
        )}
      </div>

      {/* Reorder mode info banner */}
      {reorderMode && (
        <div className="bg-purple-600/20 border border-purple-500/50 rounded-lg p-3 text-sm text-purple-200">
          Drag and drop videos to reorder the curated playlist. Changes are saved automatically.
        </div>
      )}

      {/* Main content with optional file tree */}
      <div className={treeVisible ? 'flex flex-col md:flex-row gap-4' : ''}>
        {/* File Tree Panel - only when visible */}
        {treeVisible && (
          <FileTreePanel
            isCollapsed={treeCollapsed}
            onToggleCollapse={() => setTreeCollapsed(!treeCollapsed)}
          >
            <FileTree
              directoryTypes={directoryTypes}
              selectedType={category}
              selectedSubdirectories={[]}
              expandedTypes={expandedTypes}
              onSelectType={handleSelectCategory}
              onToggleSubdirectory={() => {}}
              onToggleExpanded={toggleExpanded}
            />
          </FileTreePanel>
        )}

        {/* Content Area */}
        <div className={treeVisible ? 'flex-1 min-w-0 space-y-4' : 'space-y-4'}>
          {/* Media grid */}
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
            </div>
          ) : media.length === 0 ? (
            <div className="text-center text-gray-400 py-12">
              No public media found. Run a scan to populate the public gallery.
            </div>
          ) : reorderMode ? (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext items={media.map((m) => m.id)} strategy={rectSortingStrategy}>
                <div className={`grid ${
                  viewMode === 'compact'
                    ? treeVisible
                      ? 'grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-2'
                      : 'grid-cols-3 md:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8 gap-2'
                    : treeVisible
                      ? 'grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4'
                      : 'grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4'
                }`}>
                  {media.map((item, index) => {
                    // Extract title from filename (remove extension and metadata brackets)
                    const title = item.filename
                      .replace(/\.[^.]+$/, '')
                      .replace(/\s*\[[^\]]*\]\s*/g, ' ')
                      .trim();
                    // Get thumbnail URL
                    const thumbnailUrl = item.thumbnailPath
                      ? `http://localhost:8081/thumbnails/${encodeURIComponent(item.thumbnailPath.split('/').pop() || '')}`
                      : null;

                    return (
                      <SortableMediaCard key={item.id} id={item.id}>
                        <div className="relative">
                          {/* Position number badge */}
                          <div className="absolute bottom-1 left-1 z-20 px-2 py-0.5 bg-purple-600 rounded text-xs font-bold">
                            #{index + 1}
                          </div>
                          <AdminMediaCard
                            id={item.id}
                            title={title}
                            thumbnailUrl={thumbnailUrl}
                            duration={item.durationSeconds}
                            selectionMode={false}
                            isSelected={false}
                            onToggleSelect={() => {}}
                            topRightBadge={item.category}
                            sfwMode={sfwMode}
                            compact={viewMode === 'compact'}
                            disabled={actionLoading || savingOrder || operationInProgress !== null}
                            overlay={item.isLocked ? <LockOverlay /> : undefined}
                            stats={
                              <div className="flex gap-2">
                                <span>{item.viewCount} views</span>
                                <span>{item.upvoteCount} upvotes</span>
                              </div>
                            }
                          />
                        </div>
                      </SortableMediaCard>
                    );
                  })}
                </div>
              </SortableContext>
            </DndContext>
          ) : (
            <div className={`grid ${
              viewMode === 'compact'
                ? treeVisible
                  ? 'grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-2'
                  : 'grid-cols-3 md:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8 gap-2'
                : treeVisible
                  ? 'grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4'
                  : 'grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4'
            }`}>
              {media.map((item) => {
                // Extract title from filename (remove extension and metadata brackets)
                const title = item.filename
                  .replace(/\.[^.]+$/, '')
                  .replace(/\s*\[[^\]]*\]\s*/g, ' ')
                  .trim();
                // Get thumbnail URL
                const thumbnailUrl = item.thumbnailPath
                  ? `http://localhost:8081/thumbnails/${encodeURIComponent(item.thumbnailPath.split('/').pop() || '')}`
                  : null;

                return (
                  <AdminMediaCard
                    key={item.id}
                    id={item.id}
                    title={title}
                    thumbnailUrl={thumbnailUrl}
                    duration={item.durationSeconds}
                    selectionMode={selectionMode}
                    isSelected={selectedIds.has(item.id)}
                    onToggleSelect={() => toggleSelection(item.id)}
                    topRightBadge={item.category}
                    sfwMode={sfwMode}
                    compact={viewMode === 'compact'}
                    disabled={actionLoading || operationInProgress !== null}
                    overlay={item.isLocked ? <LockOverlay /> : undefined}
                    stats={
                      <div className="flex gap-2">
                        <span>{item.viewCount} views</span>
                        <span>{item.upvoteCount} upvotes</span>
                      </div>
                    }
                    quickActions={[
                      {
                        id: 'lock-toggle',
                        label: item.isLocked ? 'Unlock' : 'Lock',
                        onClick: () => item.isLocked ? handleUnlock(item.id) : handleLock(item.id),
                        variant: item.isLocked ? 'success' : 'danger',
                        disabled: actionLoading || operationInProgress !== null,
                      },
                      {
                        id: 'move',
                        icon: (
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                          </svg>
                        ),
                        onClick: () => handleSingleMove(item.id),
                        variant: 'info',
                        title: 'Move to Local',
                        disabled: actionLoading || operationInProgress !== null,
                      },
                      {
                        id: 'delete',
                        icon: (
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        ),
                        onClick: () => handleSingleDelete(item.id),
                        variant: 'danger',
                        title: 'Delete',
                        disabled: actionLoading || operationInProgress !== null,
                      },
                    ]}
                  />
                );
              })}
            </div>
          )}

          {/* Infinite scroll sentinel */}
          {!reorderMode && (
            <div ref={loadMoreRef} className="flex justify-center py-8">
              {loadingMore && (
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
              )}
              {!loadingMore && media.length >= total && media.length > 0 && (
                <span className="text-gray-500 text-sm">All {total} items loaded</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={showDeleteModal}
        onClose={handleDeleteModalClose}
        onConfirm={handleDeleteConfirm}
        title="Delete from Public Gallery"
        message={`Are you sure you want to delete ${operationItemCount} video${operationItemCount !== 1 ? 's' : ''} from the public gallery?`}
        warningText="This will permanently delete the files and all associated engagement data (views, upvotes, comments). This action cannot be undone."
        confirmButtonText="Delete Videos"
        itemCount={operationItemCount}
        loading={operationInProgress === 'delete'}
      />

      {/* Move to Local Modal */}
      <MoveToLocalModal
        isOpen={showMoveModal}
        onClose={handleMoveModalClose}
        onConfirm={handleMoveConfirm}
        itemCount={operationItemCount}
        loading={operationInProgress === 'move'}
      />

      {/* Operation Progress Modal */}
      <OperationProgressModal
        isOpen={showProgressModal}
        operation={operationInProgress === 'move' ? 'move-to-local' : 'delete-public'}
        total={operationProgress.total}
        completed={operationProgress.completed}
        currentFile={operationProgress.currentFile}
        results={operationProgress.results}
        onClose={handleProgressClose}
        isComplete={operationProgress.isComplete}
        onRunPublicScan={handleRunPublicScan}
        scanLoading={scanLoading}
      />
    </div>
  );
}

