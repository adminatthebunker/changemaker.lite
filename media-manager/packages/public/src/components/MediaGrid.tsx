import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { useKeyboardNavigation } from '../contexts/KeyboardNavigationContext';
import { VideoCard } from './VideoCard';
import { ExpandedVideoCard } from './ExpandedVideoCard';
import { VirtualizedMediaGrid } from './VirtualizedMediaGrid';
import { CommentSection } from './CommentSection';
import { LoginModal } from './LoginModal';
import { RegisterModal } from './RegisterModal';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { CreatePlaylistModal } from './CreatePlaylistModal';
import { AdCard } from './AdCard';
import { TagFilterBar } from './TagFilterBar';
import { KeyboardHelpOverlay } from './KeyboardHelpOverlay';
import type { PublicMedia, PaginatedResponse, MediaCategory, PublicAd, AdsResponse } from '../types';

// Threshold for enabling virtual scrolling - reduces DOM nodes for large grids
const VIRTUAL_SCROLL_THRESHOLD = 50;

interface MediaGridProps {
  category?: MediaCategory;
  title: string;
  firstCard?: React.ReactNode;
}

// Grid item type for mixing media and ads
type GridItem =
  | { type: 'media'; data: PublicMedia }
  | { type: 'ad'; data: PublicAd };

// Calculate number of columns based on viewport width and grid size
function getColumns(gridSize: 'normal' | 'compact'): number {
  if (typeof window === 'undefined') return 4;
  const width = window.innerWidth;

  if (gridSize === 'compact') {
    if (width >= 1536) return 6;  // 2xl
    if (width >= 1280) return 5;  // xl
    if (width >= 1024) return 4;  // lg
    if (width >= 768) return 3;   // md
    return 2;
  } else {
    if (width >= 1280) return 4;  // xl
    if (width >= 1024) return 3;  // lg
    if (width >= 768) return 2;   // md
    return 1;
  }
}

export function MediaGrid({ category, title, firstCard }: MediaGridProps) {
  const { get, put, apiFetch } = useApi();
  const { user, isApproved } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Keyboard navigation
  const {
    focusedIndex,
    setTotalItems,
    setColumns,
    setMode,
    mode,
    isHelpVisible,
    setIsHelpVisible,
    registerCallbacks,
    registerSearchInputRef,
    registerItemTypeChecker,
  } = useKeyboardNavigation();
  const [media, setMedia] = useState<PublicMedia[]>([]);
  const [ads, setAds] = useState<PublicAd[]>([]);
  const [adSettings, setAdSettings] = useState<{ enabled: boolean; frequency: number }>({ enabled: false, frequency: 4 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [totalMedia, setTotalMedia] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [expandedMedia, setExpandedMedia] = useState<PublicMedia | null>(null);
  const [initialVideoTime, setInitialVideoTime] = useState<number | undefined>(undefined);
  const [showComments, setShowComments] = useState(false);
  const [commentMediaId, setCommentMediaId] = useState<number | null>(null);
  const [sort, setSort] = useState<'recent' | 'popular' | 'most_viewed' | 'random'>('recent');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [orientation, setOrientation] = useState<'all' | 'horizontal' | 'vertical'>('all');
  const [quality, setQuality] = useState<string>('all');
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [selectedPerformer, setSelectedPerformer] = useState<{ id: number; name: string } | null>(null);
  const [gridSize, setGridSize] = useState<'normal' | 'compact'>('normal');
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [playlistMedia, setPlaylistMedia] = useState<PublicMedia | null>(null);
  const [showCreatePlaylistModal, setShowCreatePlaylistModal] = useState(false);
  const [shuffleCount, setShuffleCount] = useState(0);
  const shouldExpandRandomRef = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const prevExpandedRef = useRef<PublicMedia | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Save user tag preferences when they change (debounced)
  const isInitialMount = useRef(true);
  useEffect(() => {
    // Skip on initial mount (don't save when loading preferences)
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    // Only save if user is logged in
    if (!user) return;

    const timer = setTimeout(async () => {
      try {
        await put('/api/user/tag-preferences', { tagIds: selectedTags });
      } catch (error) {
        // Silently fail - preference saving is non-critical
        console.error('Failed to save tag preferences:', error);
      }
    }, 1000); // 1 second debounce

    return () => clearTimeout(timer);
  }, [selectedTags, user, put]);

  // Load media and ads
  useEffect(() => {
    loadMedia();
    loadAds();
  }, [category, sort, debouncedSearch, orientation, quality, selectedTags, selectedPerformer, shuffleCount]);

  // Refresh media when expanded view closes to update view counts
  useEffect(() => {
    if (prevExpandedRef.current && !expandedMedia) {
      // We had a video expanded and now it's closed - refresh to update view counts
      loadMedia();
    }
    prevExpandedRef.current = expandedMedia;
  }, [expandedMedia]);

  // Handle URL params for auto-opening video from chat threads or reactions
  useEffect(() => {
    const openVideoId = searchParams.get('openVideo');
    const timeParam = searchParams.get('t');

    if (openVideoId && media.length > 0) {
      const videoToOpen = media.find(m => m.id === parseInt(openVideoId, 10));
      if (videoToOpen) {
        // Set initial time if provided
        if (timeParam) {
          const time = parseInt(timeParam, 10);
          if (!isNaN(time) && time > 0) {
            setInitialVideoTime(time);
          }
        }
        setExpandedMedia(videoToOpen);
        // Clear the URL params
        setSearchParams({});
      }
    }
  }, [searchParams, media, setSearchParams]);

  const PAGE_SIZE = 100;

  const loadMedia = async (append = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    try {
      const currentOffset = append ? media.length : 0;
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      params.set('sort', sort);
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(currentOffset));
      if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
      if (orientation !== 'all') params.set('orientation', orientation);
      if (quality !== 'all') params.set('quality', quality);
      if (selectedTags.length > 0) params.set('tags', selectedTags.join(','));
      if (selectedPerformer) params.set('performer', String(selectedPerformer.id));

      const response = await apiFetch<PaginatedResponse<PublicMedia>>(
        `/api/public/media?${params.toString()}`,
        { skipCache: sort === 'random' }
      );

      if (append) {
        setMedia(prev => [...prev, ...response.data]);
      } else {
        setMedia(response.data);
      }
      setTotalMedia(response.total);
      const loaded = (append ? media.length : 0) + response.data.length;
      setHasMore(loaded < response.total);

      // Auto-expand a random video when shuffle was clicked
      if (!append && shouldExpandRandomRef.current && response.data.length > 0) {
        const randomIndex = Math.floor(Math.random() * response.data.length);
        setExpandedMedia(response.data[randomIndex]);
        shouldExpandRandomRef.current = false;
      }
    } catch (error) {
      console.error('Failed to load media:', error);
    } finally {
      if (append) {
        setLoadingMore(false);
      } else {
        setLoading(false);
      }
    }
  };

  const loadMore = useCallback(() => {
    if (!loadingMore && hasMore) {
      loadMedia(true);
    }
  }, [loadingMore, hasMore, media.length, category, sort, debouncedSearch, orientation, quality, selectedTags, selectedPerformer]);

  const loadAds = async () => {
    try {
      const response = await get<AdsResponse>('/api/public/ads');
      setAds(response.data);
      setAdSettings(response.settings);
    } catch (error) {
      console.error('Failed to load ads:', error);
      // Fail silently - ads are non-critical
    }
  };

  // Build grid items by interleaving media with ads at the configured frequency
  const gridItems = useMemo((): GridItem[] => {
    if (!adSettings.enabled || ads.length === 0) {
      return media.map(m => ({ type: 'media' as const, data: m }));
    }

    const items: GridItem[] = [];
    let adIndex = 0;
    const frequency = adSettings.frequency;

    for (let i = 0; i < media.length; i++) {
      items.push({ type: 'media', data: media[i] });

      // Insert ad at the configured frequency
      // e.g., if frequency is 4, insert after positions 3, 7, 11, etc. (0-indexed)
      if ((i + 1) % frequency === 0 && ads.length > 0) {
        items.push({ type: 'ad', data: ads[adIndex % ads.length] });
        adIndex++;
      }
    }

    return items;
  }, [media, ads, adSettings]);

  // Keep columns in sync with grid size for keyboard navigation
  useEffect(() => {
    const updateColumns = () => {
      setColumns(getColumns(gridSize));
    };

    updateColumns();
    window.addEventListener('resize', updateColumns);
    return () => window.removeEventListener('resize', updateColumns);
  }, [gridSize, setColumns]);

  // Update total items for keyboard navigation
  useEffect(() => {
    setTotalItems(gridItems.length);
  }, [gridItems.length, setTotalItems]);

  // Register item type checker for ad skipping
  useEffect(() => {
    registerItemTypeChecker((index: number) => {
      const item = gridItems[index];
      return item?.type === 'ad' ? 'ad' : 'media';
    });
  }, [gridItems, registerItemTypeChecker]);

  // Update mode when expanded video changes
  useEffect(() => {
    if (expandedMedia) {
      setMode('expanded');
    } else if (mode === 'expanded') {
      setMode('normal');
    }
  }, [expandedMedia, mode, setMode]);

  // Helper to get media item from grid index
  const getMediaAtIndex = useCallback((index: number): PublicMedia | null => {
    const item = gridItems[index];
    if (item?.type === 'media') {
      return item.data;
    }
    return null;
  }, [gridItems]);

  // Sort order cycle: recent -> popular -> most_viewed -> random -> recent
  const cycleSort = useCallback(() => {
    const sortOrder: Array<'recent' | 'popular' | 'most_viewed' | 'random'> = ['recent', 'popular', 'most_viewed', 'random'];
    const currentIndex = sortOrder.indexOf(sort);
    const nextIndex = (currentIndex + 1) % sortOrder.length;
    setSort(sortOrder[nextIndex]);
  }, [sort]);

  // Filter panel toggle (expand/collapse TagFilterBar)
  // Note: TagFilterBar manages its own internal collapse state, so we track it here
  // for potential future use but primarily use the callback to sync state
  const [, setIsFilterPanelCollapsed] = useState(true);
  const toggleFilterPanel = useCallback(() => {
    setIsFilterPanelCollapsed(prev => !prev);
    // TagFilterBar has its own internal collapse state - this is a placeholder
    // for when we add external control via props
  }, []);

  const handlePlay = useCallback((item: PublicMedia) => {
    // Check if video is locked and user can access it
    if (item.isLocked) {
      if (!user) {
        // Not logged in - show login modal
        setShowLoginModal(true);
        return;
      }
      if (!isApproved) {
        // Logged in but not approved - show login modal with message
        setShowLoginModal(true);
        return;
      }
    }
    // User can access - expand video inline
    setExpandedMedia(item);
  }, [user, isApproved]);

  const handleCloseExpanded = useCallback(() => {
    setExpandedMedia(null);
    setInitialVideoTime(undefined); // Clear initial time when closing
  }, []);

  const handleSwitchVideo = useCallback((newMedia: PublicMedia) => {
    setExpandedMedia(newMedia);
  }, []);

  const handleComment = (mediaId: number) => {
    setCommentMediaId(mediaId);
    setShowComments(true);
  };

  const handleAddToPlaylist = useCallback((item: PublicMedia) => {
    if (!user) {
      setShowLoginModal(true);
      return;
    }
    setPlaylistMedia(item);
  }, [user]);

  // Register keyboard navigation callbacks
  useEffect(() => {
    registerCallbacks({
      onPlay: (index: number) => {
        const mediaItem = getMediaAtIndex(index);
        if (mediaItem) {
          handlePlay(mediaItem);
        }
      },
      onAddToPlaylist: (index: number) => {
        const mediaItem = getMediaAtIndex(index);
        if (mediaItem) {
          handleAddToPlaylist(mediaItem);
        }
      },
      onUpvote: (index: number) => {
        // Upvote is handled by the UpvoteButton component
        // For now this is a placeholder - users can click or use Enter to expand
        console.log('Upvote shortcut for index:', index);
      },
      onOpenInNewTab: (index: number) => {
        const mediaItem = getMediaAtIndex(index);
        if (mediaItem) {
          window.open(mediaItem.videoUrl || `/api/public/media/${mediaItem.id}/video`, '_blank');
        }
      },
      onCycleSort: cycleSort,
      onToggleGridSize: () => {
        setGridSize(prev => prev === 'normal' ? 'compact' : 'normal');
      },
      onToggleFilterPanel: toggleFilterPanel,
      onCloseExpanded: handleCloseExpanded,
      getMediaUrl: (index: number) => {
        const mediaItem = getMediaAtIndex(index);
        if (mediaItem) {
          return mediaItem.videoUrl || `/api/public/media/${mediaItem.id}/video`;
        }
        return null;
      },
    });
  }, [getMediaAtIndex, handlePlay, handleAddToPlaylist, cycleSort, toggleFilterPanel, registerCallbacks]);

  // Check if any filters are active
  const hasActiveFilters = search.trim() !== '' || orientation !== 'all' || quality !== 'all' || sort !== 'recent' || selectedTags.length > 0 || selectedPerformer !== null;

  // Clear all filters
  const clearFilters = () => {
    setSearch('');
    setOrientation('all');
    setQuality('all');
    setSort('recent');
    setSelectedTags([]);
    setSelectedPerformer(null);
  };

  // Shuffle - randomize grid and auto-expand a random video
  const handleShuffle = () => {
    shouldExpandRandomRef.current = true;
    if (sort === 'random') {
      // Already random - force a new random fetch
      setShuffleCount(c => c + 1);
    } else {
      setSort('random');
    }
  };

  // Handle performer click from expanded card - filter grid by performer
  const handlePerformerClick = useCallback((performer: { id: number; name: string }) => {
    setSelectedPerformer(performer);
    setExpandedMedia(null);
  }, []);

  // Grid classes based on size (reduced spacing for tighter layout)
  // Using grid-flow-dense to allow items to fill gaps when expanded cards use col-span
  // Compact mode: more columns, smaller gaps for denser view
  const gridClasses = gridSize === 'compact'
    ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-1 grid-flow-dense'
    : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 grid-flow-dense';

  return (
    <div className="min-h-full">
      {/* Unified Header Bar - sidebar style */}
      <TagFilterBar
        selectedTags={selectedTags}
        onTagsChange={setSelectedTags}
        title={title}
        videoCount={totalMedia || media.length}
        search={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
        orientation={orientation}
        onOrientationChange={setOrientation}
        quality={quality}
        onQualityChange={setQuality}
        gridSize={gridSize}
        onGridSizeChange={setGridSize}
        onShuffle={handleShuffle}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearFilters}
        searchInputRef={registerSearchInputRef}
        expandedMediaTags={expandedMedia?.tags}
        selectedPerformer={selectedPerformer}
        onPerformerClear={() => setSelectedPerformer(null)}
      />

      {/* Keyboard Help Overlay */}
      <KeyboardHelpOverlay
        isOpen={isHelpVisible}
        onClose={() => setIsHelpVisible(false)}
      />

      {/* Content with bottom padding for floating footer */}
      <div className="px-0 py-2 md:p-4 pb-24">

      {/* Grid */}
      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500" />
        </div>
      ) : media.length === 0 ? (
        <div className="text-center py-12">
          <svg
            className="w-16 h-16 text-gray-600 mx-auto mb-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
            />
          </svg>
          <p className="text-gray-400 text-lg">No videos found</p>
          <p className="text-gray-500 text-sm mt-1">
            Run a scan to populate this category
          </p>
        </div>
      ) : media.length >= VIRTUAL_SCROLL_THRESHOLD && !expandedMedia ? (
        /* Use virtualized grid for large datasets (disabled when video expanded to prevent scroll issues) */
        <VirtualizedMediaGrid
          items={gridItems}
          expandedMedia={expandedMedia}
          initialVideoTime={initialVideoTime}
          onPlay={handlePlay}
          onCloseExpanded={handleCloseExpanded}
          onSwitchVideo={handleSwitchVideo}
          onComment={handleComment}
          onAddToPlaylist={handleAddToPlaylist}
          onPerformerClick={handlePerformerClick}
          onRegisterClick={() => setShowRegisterModal(true)}
          gridSize={gridSize}
          allMedia={media}
          focusedIndex={focusedIndex}
          onLoadMore={loadMore}
          hasMore={hasMore}
          loadingMore={loadingMore}
        />
      ) : (
        /* Standard grid for smaller datasets */
        <div
          ref={gridRef}
          className={gridClasses}
        >
          {firstCard}
          {gridItems.map((item, index) => {
            if (item.type === 'ad') {
              return (
                <AdCard
                  key={`ad-${item.data.id}-${index}`}
                  ad={item.data}
                  onRegisterClick={() => setShowRegisterModal(true)}
                />
              );
            }

            const mediaItem = item.data;
            const isExpanded = expandedMedia?.id === mediaItem.id;
            const isFocused = index === focusedIndex;
            return (
              <div key={mediaItem.id} className="contents">
                {/* Video card - hidden when this video is expanded */}
                {!isExpanded && (
                  <VideoCard
                    media={mediaItem}
                    onPlay={() => handlePlay(mediaItem)}
                    onComment={() => handleComment(mediaItem.id)}
                    onAddToPlaylist={() => handleAddToPlaylist(mediaItem)}
                    isFocused={isFocused}
                  />
                )}
                {/* Expanded card - renders inline when this video is expanded */}
                {isExpanded && (
                  <ExpandedVideoCard
                    media={mediaItem}
                    relatedMedia={media}
                    onClose={handleCloseExpanded}
                    onSwitchVideo={handleSwitchVideo}
                    onPerformerClick={handlePerformerClick}
                    initialTime={initialVideoTime}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Loading more indicator for standard grid */}
      {loadingMore && (
        <div className="flex justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
        </div>
      )}

      {/* Comments modal */}
      <CommentSection
        mediaId={commentMediaId || 0}
        isOpen={showComments}
        onClose={() => {
          setShowComments(false);
          setCommentMediaId(null);
        }}
        onRequestLogin={() => setShowLoginModal(true)}
      />

      {/* Login modal */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        onSwitchToRegister={() => {
          setShowLoginModal(false);
          setShowRegisterModal(true);
        }}
      />

      {/* Register modal */}
      <RegisterModal
        isOpen={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        onSuccess={() => setShowRegisterModal(false)}
        onSwitchToLogin={() => {
          setShowRegisterModal(false);
          setShowLoginModal(true);
        }}
      />

      {/* Add to playlist modal */}
      {playlistMedia && (
        <AddToPlaylistModal
          isOpen={!!playlistMedia}
          onClose={() => setPlaylistMedia(null)}
          media={playlistMedia}
          onOpenCreatePlaylist={() => {
            setPlaylistMedia(null);
            setShowCreatePlaylistModal(true);
          }}
        />
      )}

      {/* Create playlist modal */}
      <CreatePlaylistModal
        isOpen={showCreatePlaylistModal}
        onClose={() => setShowCreatePlaylistModal(false)}
        onCreated={(_playlist) => {
          setShowCreatePlaylistModal(false);
        }}
      />
      </div>
    </div>
  );
}
