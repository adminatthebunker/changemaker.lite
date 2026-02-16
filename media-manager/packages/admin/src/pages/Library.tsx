import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { VideoPlayerModal } from '../components/VideoPlayerModal';
import { DeleteConfirmModal } from '../components/DeleteConfirmModal';
import { OperationProgressModal } from '../components/OperationProgressModal';
import { DigestWarningModal } from '../components/DigestWarningModal';
import { useSFWMode } from '../contexts/SFWContext';
import { PUBLIC_DIR_BADGES } from '@media-manager/shared';
import {
  AdminPageHeader,
  SelectionActionBar,
  AdminMediaCard,
  FileTreePanel,
  FileTree,
  type ActionGroup,
} from '../components/shared';
import { useClickOutside, useLocalStorageState, useAutoScanSettings, useFileTree } from '../hooks';
import { getAuthHeaders } from '../utils/api';

interface Video {
  id: number;
  path: string;
  filename: string;
  studio: string | null;
  performer: string | null;
  title: string | null;
  durationSeconds: number | null;
  quality: string | null;
  orientation: 'H' | 'V' | null;
  thumbnailPath: string | null;
  publicDirs: string[];
  digestId: number | null;
  digestStatus: string | null;
}


interface Subdirectory {
  name: string;
  videoCount: number;
}

interface DirectoryType {
  type: string;
  subdirectories: Subdirectory[];
  videoCount: number;
  hasSubdirectories: boolean;
}

interface OperationResult {
  id: number;
  filename: string;
  success: boolean;
  error?: string;
}

interface OperationProgress {
  total: number;
  completed: number;
  currentFile: string;
  results: OperationResult[];
  isComplete: boolean;
}

export default function Library() {
  const { sfwMode } = useSFWMode();
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [orientation, setOrientation] = useState<string>('');
  const [studios, setStudios] = useState<string[]>([]);
  const [selectedStudios, setSelectedStudios] = useState<string[]>([]);
  const [directoryTypes, setDirectoryTypes] = useState<DirectoryType[]>([]);
  const [selectedDirectoryType, setSelectedDirectoryType] = useState<string | null>(null);
  const [selectedSubdirectories, setSelectedSubdirectories] = useState<string[]>([]);

  // File tree state
  const { isVisible: treeVisible, toggleVisible: toggleTreeVisible, isCollapsed: treeCollapsed, setCollapsed: setTreeCollapsed, expandedTypes, toggleExpanded } = useFileTree('library');
  const [showSubdirDropdown, setShowSubdirDropdown] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const subdirDropdownRef = useRef<HTMLDivElement>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [selectedVideo, setSelectedVideo] = useState<Video | null>(null);
  const [showStudioDropdown, setShowStudioDropdown] = useState(false);
  const studioDropdownRef = useRef<HTMLDivElement>(null);

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);

  // View mode state (grid or compact) - persisted to localStorage
  const [viewMode, setViewMode] = useLocalStorageState<'grid' | 'compact'>('library-view-mode', 'grid');

  // Auto-scan settings from custom hook
  const {
    autoScanEnabled,
    autoScanTime,
    nextScheduledRun,
    autoScanLoading,
    handleAutoScanToggle,
    handleAutoScanTimeChange,
  } = useAutoScanSettings('/api/admin/settings/auto-scan');

  // Operation state
  const [operationInProgress, setOperationInProgress] = useState<'copy' | 'delete-public' | 'delete-local' | 'move-to-inbox' | null>(null);
  const [operationProgress, setOperationProgress] = useState<OperationProgress | null>(null);

  // Move to inbox confirmation modal
  const [showMoveToInboxModal, setShowMoveToInboxModal] = useState(false);

  // Digest warning modal
  const [showDigestWarning, setShowDigestWarning] = useState(false);
  const [digestWarningVideos, setDigestWarningVideos] = useState<Array<{ id: number; filename: string; digestStatus: string }>>([]);

  // Delete confirmation modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteType, setDeleteType] = useState<'public' | 'local' | null>(null);

  // Duplicate confirmation modal
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [pendingCopy, setPendingCopy] = useState<{
    category: 'videos' | 'compilations' | 'curated' | 'playback' | 'quickies';
    videoIds: number[];
    duplicateCount: number;
  } | null>(null);

  // Close dropdowns when clicking outside - using custom hook
  const closeStudioDropdown = useCallback(() => setShowStudioDropdown(false), []);
  const closeSubdirDropdown = useCallback(() => setShowSubdirDropdown(false), []);
  const dropdownRefs = useMemo(() => [studioDropdownRef, subdirDropdownRef], []);
  const dropdownHandlers = useMemo(() => [closeStudioDropdown, closeSubdirDropdown], [closeStudioDropdown, closeSubdirDropdown]);
  useClickOutside(dropdownRefs, dropdownHandlers);

  // Handle file tree type selection
  const handleSelectType = useCallback((type: string | null) => {
    setSelectedDirectoryType(type);
    setSelectedSubdirectories([]);
    setOffset(0);
  }, []);

  // Handle subdirectory toggle in file tree
  const handleToggleSubdirectory = useCallback((subdir: string) => {
    setSelectedSubdirectories(prev => {
      if (prev.includes(subdir)) {
        return prev.filter(s => s !== subdir);
      } else {
        return [...prev, subdir];
      }
    });
    setOffset(0);
  }, []);

  useEffect(() => {
    const headers = getAuthHeaders();

    Promise.all([
      fetch('/api/videos/studios', { headers }).then((res) => res.json()),
      fetch('/api/videos/directory-types?scope=local', { headers }).then((res) => res.json()),
    ])
      .then(([studiosData, directoryTypesData]) => {
        setStudios(studiosData);
        setDirectoryTypes(directoryTypesData);
      })
      .catch(console.error);
  }, []);

  const fetchVideos = useCallback((append = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }

    const params = new URLSearchParams();
    params.set('scope', 'local');  // Only show local library content (exclude compilations, public content)
    if (search) params.set('search', search);
    if (orientation) params.set('orientation', orientation);
    if (selectedStudios.length > 0) params.set('studios', selectedStudios.join(','));
    if (selectedDirectoryType) params.set('directoryType', selectedDirectoryType);
    if (selectedSubdirectories.length > 0) params.set('subdirectories', selectedSubdirectories.join(','));
    params.set('offset', append ? offset.toString() : '0');
    params.set('limit', '48');

    fetch(`/api/videos?${params}`, { headers: getAuthHeaders() })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`API error: ${res.status}`);
        }
        return res.json();
      })
      .then((data) => {
        if (append) {
          setVideos(prev => [...prev, ...(data.data || [])]);
        } else {
          setVideos(data.data || []);
        }
        setTotal(data.total || 0);
        setLoading(false);
        setLoadingMore(false);
      })
      .catch((err) => {
        console.error(err);
        if (!append) {
          setVideos([]);
        }
        setTotal(0);
        setLoading(false);
        setLoadingMore(false);
      });
  }, [search, orientation, selectedStudios, selectedDirectoryType, selectedSubdirectories, offset]);

  // Initial fetch and filter changes
  useEffect(() => {
    setOffset(0);
    setVideos([]);
    fetchVideos(false);
  }, [search, orientation, selectedStudios, selectedDirectoryType, selectedSubdirectories]);

  // Load more when offset changes (but not on initial load)
  useEffect(() => {
    if (offset > 0) {
      fetchVideos(true);
    }
  }, [offset]);

  // Infinite scroll observer
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loading && !loadingMore && videos.length < total) {
          setOffset(prev => prev + 48);
        }
      },
      { threshold: 0.1 }
    );

    if (loadMoreRef.current) {
      observer.observe(loadMoreRef.current);
    }

    return () => observer.disconnect();
  }, [loading, loadingMore, videos.length, total]);

  // Selection functions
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
    if (selectedIds.size === videos.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(videos.map(v => v.id)));
    }
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  // SSE operation handler
  const executeOperation = async (
    endpoint: string,
    operation: 'copy' | 'delete-public' | 'delete-local' | 'move-to-inbox',
    bodyKey: string,
    ids: number[],
    extraBody?: Record<string, unknown>
  ) => {
    setOperationInProgress(operation);
    setOperationProgress({
      total: ids.length,
      completed: 0,
      currentFile: '',
      results: [],
      isComplete: false,
    });

    const token = localStorage.getItem('accessToken');

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ [bodyKey]: ids, ...extraBody }),
      });

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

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

              if (data.type === 'progress') {
                setOperationProgress(prev => prev ? {
                  ...prev,
                  completed: data.completed,
                  currentFile: data.currentFile,
                } : null);
              } else if (data.type === 'file_complete') {
                setOperationProgress(prev => prev ? {
                  ...prev,
                  completed: prev.completed + 1,
                  results: [...prev.results, {
                    id: data.videoId || data.id,
                    filename: data.filename,
                    success: true,
                  }],
                } : null);
              } else if (data.type === 'file_error') {
                setOperationProgress(prev => prev ? {
                  ...prev,
                  completed: prev.completed + 1,
                  results: [...prev.results, {
                    id: data.videoId || data.id,
                    filename: data.filename,
                    success: false,
                    error: data.error,
                  }],
                } : null);
              } else if (data.type === 'complete') {
                setOperationProgress(prev => prev ? {
                  ...prev,
                  isComplete: true,
                } : null);
                // Refresh video list after operation
                fetchVideos();
                // Clear selection
                setSelectedIds(new Set());
              }
            } catch (parseErr) {
              console.error('Failed to parse SSE data:', parseErr);
            }
          }
        }
      }
    } catch (err) {
      console.error('Operation failed:', err);
      setOperationProgress(prev => prev ? {
        ...prev,
        isComplete: true,
        results: [...prev.results, {
          id: 0,
          filename: 'Operation failed',
          success: false,
          error: err instanceof Error ? err.message : 'Unknown error',
        }],
      } : null);
    }
  };

  // Operation handlers
  const handleCopyTo = (category: 'videos' | 'compilations' | 'curated' | 'playback' | 'quickies') => {
    if (selectedIds.size === 0) return;

    let videoIds = Array.from(selectedIds);

    // Validate duration for quickies - only videos <=60 seconds allowed
    if (category === 'quickies') {
      const selectedVideos = videos.filter(v => selectedIds.has(v.id));
      const invalidVideos = selectedVideos.filter(v => !v.durationSeconds || v.durationSeconds > 60);

      if (invalidVideos.length === selectedVideos.length) {
        alert(`Cannot copy to Quickies: All ${invalidVideos.length} selected video(s) exceed 60 seconds.`);
        return;
      }

      if (invalidVideos.length > 0) {
        const validCount = selectedVideos.length - invalidVideos.length;
        const proceed = window.confirm(
          `${invalidVideos.length} video(s) exceed 60 seconds and will be skipped.\n\n` +
          `Continue copying ${validCount} valid video(s) to Quickies?`
        );
        if (!proceed) return;
        // Filter to only valid video IDs
        const invalidIds = new Set(invalidVideos.map(v => v.id));
        videoIds = videoIds.filter(id => !invalidIds.has(id));
      }
    }

    // Check for duplicates
    const duplicateCount = videos.filter(
      v => videoIds.includes(v.id) && v.publicDirs?.includes(category)
    ).length;

    if (duplicateCount > 0) {
      // Show confirmation modal
      setPendingCopy({ category, videoIds, duplicateCount });
      setShowDuplicateModal(true);
    } else {
      // No duplicates, proceed directly
      executeOperation(
        '/api/admin/videos/copy-to-public',
        'copy',
        'videoIds',
        videoIds,
        { category }
      );
    }
  };

  const confirmDuplicateCopy = () => {
    if (!pendingCopy) return;
    setShowDuplicateModal(false);
    executeOperation(
      '/api/admin/videos/copy-to-public',
      'copy',
      'videoIds',
      pendingCopy.videoIds,
      { category: pendingCopy.category }
    );
    setPendingCopy(null);
  };

  const cancelDuplicateCopy = () => {
    setShowDuplicateModal(false);
    setPendingCopy(null);
  };

  const handleDeleteFromPublic = () => {
    if (selectedIds.size === 0) return;
    setDeleteType('public');
    setShowDeleteModal(true);
  };

  const handleDeleteFromLocal = () => {
    if (selectedIds.size === 0) return;
    setDeleteType('local');
    setShowDeleteModal(true);
  };

  const handleMoveToInbox = () => {
    if (selectedIds.size === 0) return;

    // Check if any selected videos are in the digest system
    const selectedVideos = videos.filter(v => selectedIds.has(v.id));
    const videosWithDigest = selectedVideos.filter(
      v => v.digestStatus && v.digestStatus !== 'failed'
    );

    if (videosWithDigest.length > 0) {
      // Show digest warning first
      setDigestWarningVideos(videosWithDigest.map(v => ({
        id: v.id,
        filename: v.filename,
        digestStatus: v.digestStatus!,
      })));
      setShowDigestWarning(true);
      return;
    }

    setShowMoveToInboxModal(true);
  };

  const confirmMoveWithDigestWarning = () => {
    setShowDigestWarning(false);
    setDigestWarningVideos([]);
    setShowMoveToInboxModal(true);
  };

  const confirmMoveToInbox = () => {
    setShowMoveToInboxModal(false);
    executeOperation(
      '/api/admin/videos/move-to-inbox',
      'move-to-inbox',
      'videoIds',
      Array.from(selectedIds)
    );
  };

  const confirmDelete = () => {
    setShowDeleteModal(false);
    if (deleteType === 'public') {
      executeOperation(
        '/api/admin/videos/delete-from-public',
        'delete-public',
        'publicMediaIds',
        Array.from(selectedIds)
      );
    } else if (deleteType === 'local') {
      executeOperation(
        '/api/admin/videos/delete-local',
        'delete-local',
        'videoIds',
        Array.from(selectedIds)
      );
    }
    setDeleteType(null);
  };

  const closeProgressModal = () => {
    setOperationInProgress(null);
    setOperationProgress(null);
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Library"
        stats={<span className="text-gray-400">{total.toLocaleString()} videos</span>}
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
        }}
      />

      {/* Selection Action Bar */}
      <SelectionActionBar
        isVisible={selectionMode}
        selectedCount={selectedIds.size}
        totalCount={videos.length}
        onSelectAll={handleSelectAll}
        onClearSelection={clearSelection}
        selectAllChecked={selectedIds.size === videos.length && videos.length > 0}
        actionGroups={[
          {
            label: 'Copy to:',
            actions: [
              { id: 'videos', label: 'Videos', onClick: () => handleCopyTo('videos'), variant: 'success', disabled: operationInProgress !== null },
              { id: 'curated', label: 'Curated', onClick: () => handleCopyTo('curated'), variant: 'info', disabled: operationInProgress !== null },
              { id: 'compilations', label: 'Compilations', onClick: () => handleCopyTo('compilations'), variant: 'primary', disabled: operationInProgress !== null },
              { id: 'playback', label: 'Playback', onClick: () => handleCopyTo('playback'), variant: 'info', disabled: operationInProgress !== null },
              { id: 'quickies', label: 'Quickies', onClick: () => handleCopyTo('quickies'), variant: 'primary', title: 'Videos must be 60 seconds or less', disabled: operationInProgress !== null },
            ],
          },
          {
            actions: [
              { id: 'move-inbox', label: 'Move to Inbox', onClick: handleMoveToInbox, variant: 'warning', title: 'Move selected videos to inbox (removes from library)', disabled: operationInProgress !== null },
            ],
          },
          {
            actions: [
              { id: 'delete-public', label: 'Delete from Public', onClick: handleDeleteFromPublic, variant: 'warning', disabled: operationInProgress !== null },
              { id: 'delete-local', label: 'Delete from Local', onClick: handleDeleteFromLocal, variant: 'danger', disabled: operationInProgress !== null },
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
            (orientation || selectedStudios.length > 0 || selectedDirectoryType) ? 'bg-purple-600 hover:bg-purple-700' : 'bg-gray-700 hover:bg-gray-600'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
          </svg>
          Filters
          {(orientation || selectedStudios.length > 0 || selectedDirectoryType) && (
            <span className="bg-white/20 rounded-full px-1.5 text-xs">
              {(orientation ? 1 : 0) + (selectedStudios.length > 0 ? 1 : 0) + (selectedDirectoryType ? 1 : 0)}
            </span>
          )}
        </button>
      </div>
      <div className={`${mobileFiltersOpen ? 'flex' : 'hidden'} md:flex flex-col md:flex-row flex-wrap gap-4`}>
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
        <select
          value={orientation}
          onChange={(e) => {
            setOrientation(e.target.value);
            setOffset(0);
          }}
          className="w-full md:w-auto px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500"
        >
          <option value="">All Orientations</option>
          <option value="H">Horizontal</option>
          <option value="V">Vertical</option>
        </select>

        {/* Directory type and subdirectory dropdowns - only when tree is hidden */}
        {!treeVisible && (
          <>
            <select
              value={selectedDirectoryType || ''}
              onChange={(e) => {
                setSelectedDirectoryType(e.target.value || null);
                setSelectedSubdirectories([]);
                setOffset(0);
              }}
              className="w-full md:w-auto px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500"
            >
              <option value="">All Directory Types</option>
              {directoryTypes.map((dt) => (
                <option key={dt.type} value={dt.type}>
                  {dt.type} ({dt.videoCount})
                </option>
              ))}
            </select>
            {/* Multi-select Subdirectories Dropdown - only show if selected type has subdirectories */}
            {selectedDirectoryType && directoryTypes.find((dt) => dt.type === selectedDirectoryType)?.hasSubdirectories && (
              <div className="relative" ref={subdirDropdownRef}>
                <button
                  type="button"
                  onClick={() => setShowSubdirDropdown(!showSubdirDropdown)}
                  className="w-full md:w-auto px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500 min-w-[200px] text-left flex items-center justify-between"
                >
                  <span className="truncate">
                    {selectedSubdirectories.length === 0
                      ? 'All Subdirectories'
                      : selectedSubdirectories.length === 1
                      ? selectedSubdirectories[0]
                      : `${selectedSubdirectories.length} selected`}
                  </span>
                  <svg
                    className={`w-4 h-4 ml-2 transition-transform ${showSubdirDropdown ? 'rotate-180' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {showSubdirDropdown && (
                  <div className="absolute z-50 mt-1 w-80 bg-gray-800 border border-gray-700 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                    <div className="p-2 border-b border-gray-700 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSubdirectories([]);
                          setOffset(0);
                        }}
                        className="px-2 py-1 text-xs bg-gray-700 rounded hover:bg-gray-600"
                      >
                        Clear All
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const allSubdirs = directoryTypes
                            .find((dt) => dt.type === selectedDirectoryType)
                            ?.subdirectories.map((s) => s.name) || [];
                          setSelectedSubdirectories(allSubdirs);
                          setOffset(0);
                        }}
                        className="px-2 py-1 text-xs bg-gray-700 rounded hover:bg-gray-600"
                      >
                        Select All
                      </button>
                    </div>
                    {directoryTypes
                      .find((dt) => dt.type === selectedDirectoryType)
                      ?.subdirectories.map((subdir) => (
                        <label
                          key={subdir.name}
                          className="flex items-center px-3 py-2 hover:bg-gray-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedSubdirectories.includes(subdir.name)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedSubdirectories([...selectedSubdirectories, subdir.name]);
                              } else {
                                setSelectedSubdirectories(selectedSubdirectories.filter((s) => s !== subdir.name));
                              }
                              setOffset(0);
                            }}
                            className="mr-3 w-4 h-4 accent-purple-500"
                          />
                          <span className="truncate flex-1">{subdir.name}</span>
                          <span className="text-xs text-gray-500 ml-2">({subdir.videoCount})</span>
                        </label>
                      ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Multi-select Studios Dropdown */}
        <div className="relative" ref={studioDropdownRef}>
          <button
            type="button"
            onClick={() => setShowStudioDropdown(!showStudioDropdown)}
            className="w-full md:w-auto px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500 min-w-[200px] text-left flex items-center justify-between"
          >
            <span className="truncate">
              {selectedStudios.length === 0
                ? 'All Studios'
                : selectedStudios.length === 1
                ? selectedStudios[0]
                : `${selectedStudios.length} studios selected`}
            </span>
            <svg
              className={`w-4 h-4 ml-2 transition-transform ${showStudioDropdown ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {showStudioDropdown && (
            <div className="absolute z-50 mt-1 w-72 bg-gray-800 border border-gray-700 rounded-lg shadow-lg max-h-64 overflow-y-auto">
              <div className="p-2 border-b border-gray-700 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudios([]);
                    setOffset(0);
                  }}
                  className="px-2 py-1 text-xs bg-gray-700 rounded hover:bg-gray-600"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudios([...studios]);
                    setOffset(0);
                  }}
                  className="px-2 py-1 text-xs bg-gray-700 rounded hover:bg-gray-600"
                >
                  Select All
                </button>
              </div>
              {studios.map((studio) => (
                <label
                  key={studio}
                  className="flex items-center px-3 py-2 hover:bg-gray-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedStudios.includes(studio)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedStudios([...selectedStudios, studio]);
                      } else {
                        setSelectedStudios(selectedStudios.filter((s) => s !== studio));
                      }
                      setOffset(0);
                    }}
                    className="mr-3 w-4 h-4 accent-purple-500"
                  />
                  <span className="truncate">{studio}</span>
                </label>
              ))}
            </div>
          )}
        </div>
        {selectedStudios.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSelectedStudios([]);
              setOffset(0);
            }}
            className="w-full md:w-auto px-3 py-2 bg-purple-600 rounded-lg hover:bg-purple-700 text-sm"
          >
            Clear Studios
          </button>
        )}
      </div>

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
              selectedType={selectedDirectoryType}
              selectedSubdirectories={selectedSubdirectories}
              expandedTypes={expandedTypes}
              onSelectType={handleSelectType}
              onToggleSubdirectory={handleToggleSubdirectory}
              onToggleExpanded={toggleExpanded}
            />
          </FileTreePanel>
        )}

        {/* Content Area */}
        <div className={treeVisible ? 'flex-1 min-w-0 space-y-4' : 'space-y-4'}>
          {/* Video grid */}
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
            </div>
          ) : (
            <div className={`grid ${
              viewMode === 'compact'
                ? treeVisible
                  ? 'grid-cols-2 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-2'
                  : 'grid-cols-2 md:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8 gap-2'
                : treeVisible
                  ? 'grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-4'
                  : 'grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 md:gap-4'
            }`}>
              {videos.map((video) => (
                <AdminMediaCard
                  key={video.id}
                  id={video.id}
                  title={video.title || video.filename}
                  subtitle={`${video.studio || ''}${video.performer ? ` - ${video.performer}` : ''}`}
                  thumbnailUrl={video.thumbnailPath ? `/thumbnails/${video.id}.jpg` : null}
                  duration={video.durationSeconds}
                  selectionMode={selectionMode}
                  isSelected={selectedIds.has(video.id)}
                  onToggleSelect={() => toggleSelection(video.id)}
                  onClick={() => setSelectedVideo(video)}
                  orientation={video.orientation}
                  quality={video.quality}
                  sfwMode={sfwMode}
                  compact={viewMode === 'compact'}
                  badges={[
                    // Digest badge
                    ...(video.digestStatus && video.digestStatus !== 'failed'
                      ? [{
                          label: 'D',
                          color: video.digestStatus === 'completed' ? 'bg-green-600' : 'bg-cyan-600',
                          title: `Digest: ${video.digestStatus.charAt(0).toUpperCase() + video.digestStatus.slice(1)}`,
                        }]
                      : []),
                    // Public directory badges
                    ...(video.publicDirs || []).map((dir) => {
                      const badge = PUBLIC_DIR_BADGES[dir];
                      if (!badge) return null;
                      return {
                        label: badge.label,
                        color: badge.color,
                        title: dir.charAt(0).toUpperCase() + dir.slice(1),
                      };
                    }).filter(Boolean) as { label: string; color: string; title: string }[],
                  ]}
                />
              ))}
            </div>
          )}

          {/* Infinite scroll sentinel */}
          <div ref={loadMoreRef} className="flex justify-center py-8">
            {loadingMore && (
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
            )}
            {!loadingMore && videos.length >= total && videos.length > 0 && (
              <span className="text-gray-500 text-sm">All {total} videos loaded</span>
            )}
          </div>
        </div>
      </div>

      <VideoPlayerModal
        video={selectedVideo}
        isOpen={selectedVideo !== null}
        onClose={() => setSelectedVideo(null)}
        onCopyTo={(videoId, category) => {
          const video = videos.find(v => v.id === videoId);
          const isDuplicate = video?.publicDirs?.includes(category);

          if (isDuplicate) {
            setSelectedVideo(null);
            setPendingCopy({ category, videoIds: [videoId], duplicateCount: 1 });
            setShowDuplicateModal(true);
          } else {
            setSelectedVideo(null);
            executeOperation(
              '/api/admin/videos/copy-to-public',
              'copy',
              'videoIds',
              [videoId],
              { category }
            );
          }
        }}
        onMoveToInbox={(videoId) => {
          const video = videos.find(v => v.id === videoId);
          setSelectedVideo(null);
          setSelectedIds(new Set([videoId]));

          // Check if video is in digest system
          if (video?.digestStatus && video.digestStatus !== 'failed') {
            setDigestWarningVideos([{
              id: video.id,
              filename: video.filename,
              digestStatus: video.digestStatus,
            }]);
            setShowDigestWarning(true);
          } else {
            setShowMoveToInboxModal(true);
          }
        }}
        onDeleteFromPublic={(videoId) => {
          setSelectedVideo(null);
          setSelectedIds(new Set([videoId]));
          setDeleteType('public');
          setShowDeleteModal(true);
        }}
        onDeleteFromLocal={(videoId) => {
          setSelectedVideo(null);
          setSelectedIds(new Set([videoId]));
          setDeleteType('local');
          setShowDeleteModal(true);
        }}
        operationInProgress={operationInProgress !== null}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setDeleteType(null);
        }}
        onConfirm={confirmDelete}
        title={deleteType === 'local' ? 'Delete from Local Library' : 'Delete from Public'}
        message={
          deleteType === 'local'
            ? `You are about to permanently delete ${selectedIds.size} video${selectedIds.size !== 1 ? 's' : ''} from your local library.`
            : `You are about to delete ${selectedIds.size} video${selectedIds.size !== 1 ? 's' : ''} from the public folder.`
        }
        warningText={
          deleteType === 'local'
            ? 'This action cannot be undone. The files will be permanently deleted from your disk.'
            : 'The files and their database entries will be removed from the public folder.'
        }
        confirmButtonText={deleteType === 'local' ? 'Delete Permanently' : 'Delete from Public'}
        itemCount={selectedIds.size}
      />

      {/* Duplicate Confirmation Modal */}
      {showDuplicateModal && pendingCopy && (
        <div
          className="fixed inset-0 bg-black/80 flex items-end md:items-center justify-center z-50"
          onClick={(e) => {
            if (e.target === e.currentTarget) cancelDuplicateCopy();
          }}
        >
          <div className="bg-gray-900 rounded-t-lg md:rounded-lg p-6 max-w-md w-full md:mx-4">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <span className={`w-6 h-6 ${PUBLIC_DIR_BADGES[pendingCopy.category]?.color || 'bg-gray-600'} rounded flex items-center justify-center text-sm font-bold`}>
                {PUBLIC_DIR_BADGES[pendingCopy.category]?.label || '?'}
              </span>
              Duplicate Content Detected
            </h3>
            <p className="text-gray-300 mb-4">
              {pendingCopy.duplicateCount === 1
                ? 'This video already exists in'
                : `${pendingCopy.duplicateCount} of ${pendingCopy.videoIds.length} selected videos already exist in`}
              {' '}
              <span className="font-semibold text-white">
                {pendingCopy.category.charAt(0).toUpperCase() + pendingCopy.category.slice(1)}
              </span>.
            </p>
            <p className="text-gray-400 text-sm mb-6">
              Copying will overwrite existing files. Do you want to continue?
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={cancelDuplicateCopy}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmDuplicateCopy}
                className={`px-4 py-2 ${PUBLIC_DIR_BADGES[pendingCopy.category]?.color || 'bg-purple-600'} hover:opacity-90 rounded-lg text-sm font-medium transition-colors`}
              >
                Copy Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Digest Warning Modal */}
      <DigestWarningModal
        isOpen={showDigestWarning}
        onClose={() => {
          setShowDigestWarning(false);
          setDigestWarningVideos([]);
        }}
        onConfirm={confirmMoveWithDigestWarning}
        videosInDigest={digestWarningVideos}
      />

      {/* Move to Inbox Confirmation Modal */}
      {showMoveToInboxModal && (
        <div
          className="fixed inset-0 bg-black/80 flex items-end md:items-center justify-center z-50"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowMoveToInboxModal(false);
          }}
        >
          <div className="bg-gray-900 rounded-t-lg md:rounded-lg p-6 max-w-md w-full md:mx-4">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <span className="w-6 h-6 bg-yellow-600 rounded flex items-center justify-center">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                </svg>
              </span>
              Move to Inbox
            </h3>
            <p className="text-gray-300 mb-4">
              Move {selectedIds.size} video{selectedIds.size !== 1 ? 's' : ''} to inbox?
            </p>
            <p className="text-gray-400 text-sm mb-6">
              Files will be moved from their current location. They will be removed from the library until re-imported.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowMoveToInboxModal(false)}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmMoveToInbox}
                className="px-4 py-2 bg-yellow-600 hover:bg-yellow-700 rounded-lg text-sm font-medium transition-colors"
              >
                Move to Inbox
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Operation Progress Modal */}
      {operationInProgress && operationProgress && (
        <OperationProgressModal
          isOpen={true}
          operation={operationInProgress}
          total={operationProgress.total}
          completed={operationProgress.completed}
          currentFile={operationProgress.currentFile}
          results={operationProgress.results}
          isComplete={operationProgress.isComplete}
          onClose={closeProgressModal}
        />
      )}
    </div>
  );
}

