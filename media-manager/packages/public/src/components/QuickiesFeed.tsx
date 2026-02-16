import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { useChatBar } from '../contexts/ChatBarContext';
import { useSFWMode } from '../contexts/SFWContext';
import { ReactionsProvider, useReactionsContext } from '../contexts/ReactionsContext';
import { TagFilterBar } from './TagFilterBar';
import { QuickieAdItem } from './QuickieAdItem';
import { RegisterModal } from './RegisterModal';
import { LoginModal } from './LoginModal';
import { ShareModal } from './ShareModal';
import { SocialShareModal } from './SocialShareModal';
import { useLandscapeMode } from '../hooks/useLandscapeMode';
import { useReactionAnimation, ReactionAnimationOverlay } from './ReactionAnimation';
import { REACTION_CONFIG, REACTION_TYPES, COOLDOWN_SECONDS } from '../constants/reactions';
import type { ReactionType } from '../constants/reactions';
import type { PublicMedia, PublicAd, AdsResponse } from '../types';

const VIDEO_BASE_URL = import.meta.env.VITE_VIDEO_URL || '';

type OrientationFilter = 'all' | 'vertical' | 'horizontal';
type SortOption = 'recent' | 'popular' | 'most_viewed' | 'random';

// Feed item type for mixing quickies and ads
type FeedItem =
  | { type: 'quickie'; data: PublicMedia }
  | { type: 'ad'; data: PublicAd };

interface QuickiesFeedProps {
  initialIndex?: number;
}

export function QuickiesFeed({ initialIndex = 0 }: QuickiesFeedProps) {
  const navigate = useNavigate();
  const { apiFetch } = useApi();
  const { isApproved } = useAuth();
  const { sfwMode } = useSFWMode();
  const [quickies, setQuickies] = useState<PublicMedia[]>([]);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isScrolling = useRef(false);
  const requestIdRef = useRef(0);

  // Scroll velocity detection — ref avoids re-renders during scroll
  const isFastScrollingRef = useRef(false);
  const scrollDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [scrollSettled, setScrollSettled] = useState(0);

  // Filter states - matching TagFilterBar
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [selectedPerformer, setSelectedPerformer] = useState<{ id: number; name: string } | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState<SortOption>('recent');
  const [orientation, setOrientation] = useState<OrientationFilter>('all');
  const [quality, setQuality] = useState('all');
  const [gridSize, setGridSize] = useState<'normal' | 'compact'>('normal');
  const [retryCount, setRetryCount] = useState(0);
  const [filterBarHeight, setFilterBarHeight] = useState(0);
  const [isMobile, setIsMobile] = useState(false);

  // Landscape mode detection - must be before BOTTOM_NAV_HEIGHT which uses it
  const { isMobileLandscape } = useLandscapeMode();

  // BottomNav height constant (h-14 = 56px) plus buffer for breathing room
  // In landscape mobile, BottomNav is hidden so height is 0
  const BOTTOM_NAV_HEIGHT = isMobileLandscape ? 0 : 56;
  const MOBILE_BOTTOM_BUFFER = isMobileLandscape ? 16 : 64; // Smaller buffer in landscape for compact info

  // Detect mobile for BottomNav offset
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768); // md breakpoint
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Debounce search input for performance
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Ads state
  const [ads, setAds] = useState<PublicAd[]>([]);
  const [adSettings, setAdSettings] = useState<{ enabled: boolean; frequency: number }>({ enabled: false, frequency: 4 });

  // Global mute state - persists across videos when scrolling
  const [isMuted, setIsMuted] = useState(true);

  // Autoplay state - when enabled, scrolls to next video on end instead of looping
  const [autoplay, setAutoplay] = useState(() => {
    return localStorage.getItem('quickies_autoplay') === 'true';
  });

  // Persist autoplay preference
  useEffect(() => {
    localStorage.setItem('quickies_autoplay', autoplay ? 'true' : 'false');
  }, [autoplay]);

  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);

  // Global fullscreen state - persists across videos when scrolling
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Global zoom state - toggles between fit (object-contain) and fill (object-cover)
  const [isZoomed, setIsZoomed] = useState(false);

  // Fetch quickies - using request ID pattern to handle race conditions
  useEffect(() => {
    const currentRequestId = ++requestIdRef.current;

    const fetchData = async () => {
      // Only show loading spinner if no data yet
      if (quickies.length === 0) {
        setLoading(true);
      }

      const params = new URLSearchParams();
      params.set('limit', '50');
      params.set('offset', '0');
      params.set('sort', sort);

      if (orientation !== 'all') {
        params.set('orientation', orientation);
      }
      if (quality !== 'all') {
        params.set('quality', quality);
      }
      if (debouncedSearch) {
        params.set('search', debouncedSearch);
      }
      if (selectedTags.length > 0) {
        params.set('tags', selectedTags.join(','));
      }
      if (selectedPerformer) {
        params.set('performer', String(selectedPerformer.id));
      }

      const url = `/api/public/quickies?${params.toString()}`;

      try {
        const data = await apiFetch<{ data: PublicMedia[]; total: number }>(url, { skipCache: sort === 'random' });

        // Only update state if this is still the latest request
        if (requestIdRef.current === currentRequestId) {
          setQuickies(data.data);
          setTotalCount(data.total);
          setHasMore(data.data.length === 50);
          setError(null);
          setLoading(false);
          setCurrentIndex(0);
          if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = 0;
          }
        }
      } catch (err) {
        console.error('Failed to fetch quickies:', err);
        if (requestIdRef.current === currentRequestId) {
          setError('Failed to load quickies');
          setLoading(false);
        }
      }
    };

    fetchData();
  }, [apiFetch, sort, orientation, quality, debouncedSearch, selectedTags, selectedPerformer, retryCount]);

  // Fetch ads on mount
  useEffect(() => {
    const loadAds = async () => {
      try {
        const response = await fetch('/api/public/ads');
        if (response.ok) {
          const data: AdsResponse = await response.json();
          setAds(data.data);
          setAdSettings(data.settings);
        }
      } catch (error) {
        console.error('Failed to load ads:', error);
        // Fail silently - ads are non-critical
      }
    };
    loadAds();
  }, []);

  // Build feed items by interleaving quickies with ads at the configured frequency
  const feedItems = useMemo((): FeedItem[] => {
    if (!adSettings.enabled || ads.length === 0) {
      return quickies.map((q: PublicMedia) => ({ type: 'quickie' as const, data: q }));
    }

    const items: FeedItem[] = [];
    let adIndex = 0;
    const frequency = adSettings.frequency;

    for (let i = 0; i < quickies.length; i++) {
      items.push({ type: 'quickie', data: quickies[i] });

      // Insert ad after every `frequency` quickies
      if ((i + 1) % frequency === 0 && ads.length > 0) {
        items.push({ type: 'ad', data: ads[adIndex % ads.length] });
        adIndex++;
      }
    }

    return items;
  }, [quickies, ads, adSettings]);

  // Scroll velocity detection — passive listener, debounces 150ms
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const onScroll = () => {
      isFastScrollingRef.current = true;
      if (scrollDebounceRef.current) clearTimeout(scrollDebounceRef.current);
      scrollDebounceRef.current = setTimeout(() => {
        isFastScrollingRef.current = false;
        setScrollSettled(c => c + 1);
      }, 150);
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      if (scrollDebounceRef.current) clearTimeout(scrollDebounceRef.current);
    };
  }, [feedItems.length]);

  // Load more function for pagination
  const loadMore = useCallback(async () => {
    if (loading || !hasMore) return;

    const params = new URLSearchParams();
    params.set('limit', '50');
    params.set('offset', String(quickies.length));
    params.set('sort', sort);

    if (orientation !== 'all') {
      params.set('orientation', orientation);
    }
    if (quality !== 'all') {
      params.set('quality', quality);
    }
    if (search) {
      params.set('search', search);
    }
    if (selectedTags.length > 0) {
      params.set('tags', selectedTags.join(','));
    }
    if (selectedPerformer) {
      params.set('performer', String(selectedPerformer.id));
    }

    try {
      const response = await apiFetch<{ data: PublicMedia[]; total: number }>(
        `/api/public/quickies?${params.toString()}`,
        { method: 'GET', skipCache: true }
      );

      setQuickies(prev => [...prev, ...response.data]);
      setHasMore(response.data.length === 50);
    } catch (err) {
      console.error('Failed to load more quickies:', err);
    }
  }, [apiFetch, sort, orientation, quality, search, selectedTags, selectedPerformer, quickies.length, loading, hasMore]);

  // Load more when approaching end (account for ads in feed)
  useEffect(() => {
    if (currentIndex >= feedItems.length - 5 && hasMore && !loading) {
      loadMore();
    }
  }, [currentIndex, feedItems.length, hasMore, loading, loadMore]);

  // Prefetch next N videos for seamless scrolling (suppressed during fast scroll)
  const PREFETCH_AHEAD = 2;

  useEffect(() => {
    // Clean up previous prefetch links
    document.querySelectorAll('link[data-quickie-prefetch]').forEach(l => l.remove());

    // During fast scroll: don't create any prefetch links
    if (isFastScrollingRef.current) return;

    // Prefetch next N videos
    for (let i = 1; i <= PREFETCH_AHEAD; i++) {
      const targetIndex = currentIndex + i;
      if (targetIndex >= feedItems.length) break;

      const item = feedItems[targetIndex];
      if (item?.type !== 'quickie') continue;

      const url = item.data.videoUrl
        || (item.data.path.startsWith('/media/')
          ? `${VIDEO_BASE_URL}${item.data.path}`
          : `/api/public/media/${item.data.id}/video`);

      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'video';
      link.href = url;
      link.setAttribute('data-quickie-prefetch', 'true');
      document.head.appendChild(link);
    }

    return () => {
      document.querySelectorAll('link[data-quickie-prefetch]').forEach(l => l.remove());
    };
  }, [currentIndex, feedItems, scrollSettled]);

  // Use IntersectionObserver for efficient visibility detection
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || feedItems.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            const index = parseInt(entry.target.getAttribute('data-index') || '0', 10);
            if (!isNaN(index)) {
              setCurrentIndex(index);
            }
          }
        });
      },
      {
        root: container,
        threshold: 0.5
      }
    );

    // Observe all feed items
    container.querySelectorAll('[data-index]').forEach(el => observer.observe(el));

    return () => observer.disconnect();
  }, [feedItems.length]);

  // Scroll to index programmatically
  const scrollToIndex = useCallback((index: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;

    isScrolling.current = true;
    container.scrollTo({
      top: index * container.clientHeight,
      behavior: 'smooth'
    });

    setTimeout(() => {
      isScrolling.current = false;
      setCurrentIndex(index);
    }, 300);
  }, []);

  // Navigate to next/previous item with looping
  const navigateNext = useCallback(() => {
    if (feedItems.length === 0) return;

    if (currentIndex < feedItems.length - 1) {
      scrollToIndex(currentIndex + 1);
    } else {
      // Loop back to start
      scrollToIndex(0);
    }
  }, [currentIndex, feedItems.length, scrollToIndex]);

  const navigatePrev = useCallback(() => {
    if (feedItems.length === 0) return;

    if (currentIndex > 0) {
      scrollToIndex(currentIndex - 1);
    } else {
      // Loop to end
      scrollToIndex(feedItems.length - 1);
    }
  }, [currentIndex, feedItems.length, scrollToIndex]);

  // Handle video ended - scroll to next if autoplay is enabled
  const handleVideoEnded = useCallback(() => {
    if (currentIndex < feedItems.length - 1) {
      navigateNext();
    }
  }, [currentIndex, feedItems.length, navigateNext]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      switch (e.key) {
        case 'ArrowDown':
        case 'j':
          e.preventDefault();
          navigateNext();
          break;
        case 'ArrowUp':
        case 'k':
          e.preventDefault();
          navigatePrev();
          break;
        case 'Escape':
          navigate(-1);
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigateNext, navigatePrev, navigate]);

  // Shuffle handler - set sort to random, or force refetch if already random
  const handleShuffle = () => {
    if (sort === 'random') {
      // Already random, force a new random fetch
      setRetryCount((c: number) => c + 1);
    } else {
      setSort('random');
    }
  };

  // Clear filters
  const handleClearFilters = () => {
    setSelectedTags([]);
    setSelectedPerformer(null);
    setSearch('');
    setSort('recent');
    setOrientation('all');
    setQuality('all');
  };

  const hasActiveFilters = selectedTags.length > 0 || selectedPerformer !== null || search !== '' || sort !== 'recent' || orientation !== 'all' || quality !== 'all';

  // Performer click handler for QuickieItem
  const handlePerformerClick = useCallback((p: { id: number; name: string }) => setSelectedPerformer(p), []);

  // Retry handler - increment to force refetch
  const handleRetry = () => setRetryCount(c => c + 1);

  if (loading && quickies.length === 0) {
    return (
      <div className="h-full bg-black flex flex-col">
        <TagFilterBar
          selectedTags={selectedTags}
          onTagsChange={setSelectedTags}
          title="Quickies"
          videoCount={0}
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
          onClearFilters={handleClearFilters}
          selectedPerformer={selectedPerformer}
          onPerformerClear={() => setSelectedPerformer(null)}
        />
        <div className="flex-1 flex items-center justify-center">
          <div className="relative w-full max-w-md h-full animate-pulse">
            {/* Video placeholder */}
            <div className="absolute inset-0 bg-gray-900" />
            {/* Bottom info shimmer */}
            <div className="absolute bottom-20 left-4 right-20 space-y-3">
              <div className="h-5 w-32 bg-gray-700 rounded" />
              <div className="h-4 w-48 bg-gray-800 rounded" />
              <div className="flex gap-2">
                <div className="h-3 w-12 bg-gray-800 rounded" />
                <div className="h-3 w-16 bg-gray-800 rounded" />
              </div>
            </div>
            {/* Right action bar shimmer */}
            <div className="absolute right-4 bottom-32 space-y-4">
              <div className="w-12 h-12 bg-gray-800 rounded-full" />
              <div className="w-12 h-12 bg-gray-800 rounded-full" />
              <div className="w-12 h-12 bg-gray-800 rounded-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error && quickies.length === 0) {
    return (
      <div className="h-full bg-black flex flex-col">
        <TagFilterBar
          selectedTags={selectedTags}
          onTagsChange={setSelectedTags}
          title="Quickies"
          videoCount={0}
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
          onClearFilters={handleClearFilters}
          selectedPerformer={selectedPerformer}
          onPerformerClear={() => setSelectedPerformer(null)}
        />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="text-white text-xl mb-4">{error}</div>
            <button
              onClick={handleRetry}
              className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-500"
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (quickies.length === 0) {
    return (
      <div className="h-full bg-black flex flex-col">
        <TagFilterBar
          selectedTags={selectedTags}
          onTagsChange={setSelectedTags}
          title="Quickies"
          videoCount={0}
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
          onClearFilters={handleClearFilters}
          selectedPerformer={selectedPerformer}
          onPerformerClear={() => setSelectedPerformer(null)}
        />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="text-6xl mb-4">&#9889;</div>
            <div className="text-white text-xl mb-2">No Quickies Found</div>
            <div className="text-gray-400 mb-4">
              {hasActiveFilters
                ? 'No videos match your filters. Try different filters.'
                : 'Be the first to upload a short video!'}
            </div>
            {hasActiveFilters && (
              <button
                onClick={handleClearFilters}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-500"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full bg-black flex flex-col overflow-hidden pb-0 mobile-landscape:pl-12">
      {/* Footer with TagFilterBar */}
      <TagFilterBar
        selectedTags={selectedTags}
        onTagsChange={setSelectedTags}
        title="Quickies"
        videoCount={totalCount}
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
        onClearFilters={handleClearFilters}
        onHeightChange={setFilterBarHeight}
        autoplay={autoplay}
        onAutoplayChange={setAutoplay}
        expandedMediaTags={feedItems[currentIndex]?.type === 'quickie' ? feedItems[currentIndex].data.tags : undefined}
        selectedPerformer={selectedPerformer}
        onPerformerClear={() => setSelectedPerformer(null)}
      />

      {/* Feed container - full height, scroll container handles filter bar spacing */}
      <div className="flex-1 relative overflow-hidden">
        {/* Scroll snap container - explicit height to account for fixed TagFilterBar and BottomNav on mobile */}
        <div
          ref={scrollContainerRef}
          className="overflow-y-scroll snap-y snap-mandatory scrollbar-hide"
          style={{
            height: `calc(100% - ${filterBarHeight + (isMobile ? BOTTOM_NAV_HEIGHT + MOBILE_BOTTOM_BUFFER : 0)}px)`,
            scrollSnapType: 'y mandatory',
            willChange: 'scroll-position'
          }}
        >
          {feedItems.map((item: FeedItem, index: number) => {
            const distance = Math.abs(index - currentIndex);
            const fastScroll = isFastScrollingRef.current;

            // Handle ad items
            if (item.type === 'ad') {
              return (
                <div key={`ad-${item.data.id}-${index}`} data-index={index} className="h-full w-full snap-start snap-always">
                  <QuickieAdItem
                    ad={item.data}
                    isActive={index === currentIndex}
                    onRegisterClick={() => setShowRegisterModal(true)}
                  />
                </div>
              );
            }

            // Handle quickie items
            const quickie = item.data;

            // Placeholder tier: >3 always, or ≥3 during fast scroll
            if (distance > 3 || (fastScroll && distance >= 3)) {
              return (
                <div key={quickie.id} data-index={index} className="h-full w-full snap-start snap-always">
                  <QuickiePlaceholder quickie={quickie} />
                </div>
              );
            }

            // Full component with SSE: ≤1 always, or ≤2 when not fast-scrolling
            if (distance <= 1 || (!fastScroll && distance <= 2)) {
              return (
                <div key={quickie.id} data-index={index} className="h-full w-full snap-start snap-always">
                  <ReactionsProvider mediaId={quickie.id}>
                    <QuickieItem
                      quickie={quickie}
                      isActive={index === currentIndex}
                      isApproved={isApproved}
                      sfwMode={sfwMode}
                      isMuted={isMuted}
                      onToggleMute={() => setIsMuted(!isMuted)}
                      autoplay={autoplay}
                      onVideoEnded={handleVideoEnded}
                      isFullscreen={isFullscreen}
                      onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
                      isZoomed={isZoomed}
                      onToggleZoom={() => setIsZoomed(!isZoomed)}
                      onPerformerClick={handlePerformerClick}
                    />
                  </ReactionsProvider>
                </div>
              );
            }

            // No-reactions tier: distance 2 during fast scroll, or distance 3 normally
            return (
              <div key={quickie.id} data-index={index} className="h-full w-full snap-start snap-always">
                <QuickieItemNoReactions
                  quickie={quickie}
                  isActive={index === currentIndex}
                  isApproved={isApproved}
                  sfwMode={sfwMode}
                  isMuted={isMuted}
                  onToggleMute={() => setIsMuted(!isMuted)}
                  autoplay={autoplay}
                  onVideoEnded={handleVideoEnded}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
                  isZoomed={isZoomed}
                  onToggleZoom={() => setIsZoomed(!isZoomed)}
                />
              </div>
            );
          })}
        </div>

        {/* Progress indicators - only show on desktop */}
        <div className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 flex-col gap-1.5 z-50">
          {feedItems.slice(Math.max(0, currentIndex - 3), currentIndex + 4).map((item: FeedItem, i: number) => {
            const actualIndex = Math.max(0, currentIndex - 3) + i;
            const isAd = item.type === 'ad';
            return (
              <button
                key={isAd ? `ad-${item.data.id}` : item.data.id}
                onClick={() => scrollToIndex(actualIndex)}
                className={`w-1.5 rounded-full transition-all ${
                  actualIndex === currentIndex
                    ? 'h-8 bg-purple-500'
                    : isAd
                      ? 'h-4 bg-yellow-500/50 hover:bg-yellow-500/70'
                      : 'h-4 bg-white/30 hover:bg-white/50'
                }`}
              />
            );
          })}
        </div>

      </div>

      {/* Register modal for make_account ads */}
      <RegisterModal
        isOpen={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        onSuccess={() => setShowRegisterModal(false)}
        onSwitchToLogin={() => {
          setShowRegisterModal(false);
          setShowLoginModal(true);
        }}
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
    </div>
  );
}

// ==========================================
// Quickie Item Component - Maximized for screen space
// ==========================================

interface QuickieItemProps {
  quickie: PublicMedia;
  isActive: boolean;
  isApproved: boolean;
  sfwMode: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  autoplay: boolean;
  onVideoEnded: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isZoomed: boolean;
  onToggleZoom: () => void;
  onPerformerClick?: (performer: { id: number; name: string }) => void;
}

function QuickieItem({ quickie, isActive, isApproved, sfwMode, isMuted, onToggleMute, autoplay, onVideoEnded, isFullscreen, onToggleFullscreen, isZoomed, onToggleZoom, onPerformerClick }: QuickieItemProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showSocialShareModal, setShowSocialShareModal] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { openChat } = useChatBar();

  // Build video URL - prefer direct nginx URL from API
  const videoUrl = quickie.videoUrl
    || (quickie.path.startsWith('/media/')
      ? `${VIDEO_BASE_URL}${quickie.path}`
      : `/api/public/media/${quickie.id}/video`);

  // Auto-play/pause based on active state (disabled in SFW mode)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || sfwMode) return;

    let cancelled = false;

    if (isActive) {
      // Restore src if it was cleared when this item was inactive
      if (!video.getAttribute('src')) {
        video.src = videoUrl;
      }

      const attemptPlay = () => {
        if (cancelled) return;
        const playPromise = video.play();
        if (playPromise) {
          playPromise.catch(() => {});
        }
      };

      if (video.readyState >= 3) {
        attemptPlay();
      } else {
        video.addEventListener('canplay', attemptPlay, { once: true });
      }

      return () => {
        cancelled = true;
        video.removeEventListener('canplay', attemptPlay);
      };
    } else {
      // Wait a tick so any pending play() promise settles before we pause
      const pauseTimer = setTimeout(() => {
        video.pause();
        video.currentTime = 0;
        setProgress(0);
        // Abort in-flight download to free browser connection
        video.removeAttribute('src');
        video.load();
      }, 0);

      return () => clearTimeout(pauseTimer);
    }
  }, [isActive, sfwMode, videoUrl]);

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleMute();
  };

  const togglePlay = () => {
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
      } else {
        videoRef.current.pause();
      }
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const pct = (videoRef.current.currentTime / videoRef.current.duration) * 100;
      setProgress(pct);
    }
  };

  const getCurrentTime = () => {
    return videoRef.current?.currentTime || 0;
  };

  const handleOpenChat = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isApproved) {
      setShowLoginPrompt(true);
      setTimeout(() => setShowLoginPrompt(false), 3000);
      return;
    }
    openChat(quickie);
  };

  // Clean filename for display
  const displayName = quickie.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .replace(/_/g, ' ')
    .trim()
    .slice(0, 60);

  // Determine if video is vertical or horizontal
  const isVertical = quickie.orientation === 'V';

  return (
    <div
      className="h-full w-full snap-start snap-always flex items-center justify-center"
      style={{ scrollSnapAlign: 'start' }}
    >
      {/* Video container - maximizes screen space */}
      <div className={`relative bg-black ${
        isVertical
          ? 'h-full max-w-md w-full md:max-w-lg'
          : 'w-full h-full'
      }`}>
        {/* SFW Mode - show placeholder */}
        {sfwMode ? (
          <div className="w-full h-full bg-purple-900 flex items-center justify-center">
            <div className="text-center">
              <svg
                className="w-20 h-20 text-purple-400 mx-auto mb-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              <span className="text-purple-300 text-lg font-medium">SFW Mode</span>
              <p className="text-purple-400/70 text-sm mt-2">Toggle in sidebar to view content</p>
            </div>
          </div>
        ) : (
          <>
            {/* Video - full container */}
            <video
              ref={videoRef}
              src={videoUrl}
              poster={quickie.thumbnailUrl || quickie.thumbnailPath || undefined}
              preload={isActive ? 'auto' : 'metadata'}
              className={`w-full h-full ${isZoomed ? 'object-cover' : 'object-contain'} bg-black`}
              loop={!autoplay}
              playsInline
              muted={isMuted}
              onClick={togglePlay}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onTimeUpdate={handleTimeUpdate}
              onEnded={autoplay ? onVideoEnded : undefined}
            />

            {/* Progress bar at top */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-white/20">
              <div
                className="h-full bg-purple-500 transition-all duration-100"
                style={{ width: `${progress}%` }}
              />
            </div>

            {/* Play/Pause overlay */}
            {!isPlaying && isActive && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-20 h-20 rounded-full bg-black/60 flex items-center justify-center backdrop-blur-sm">
                  <svg className="w-10 h-10 text-white ml-1" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </div>
              </div>
            )}
          </>
        )}

        {/* Top bar - orientation badge */}
        <div className="absolute top-4 right-4 z-40">
          {/* Orientation badge */}
          <div className="px-2 py-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-xs flex items-center gap-1">
            {isVertical ? (
              <>
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="7" y="2" width="10" height="20" rx="2" />
                </svg>
                V
              </>
            ) : (
              <>
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="2" y="7" width="20" height="10" rx="2" />
                </svg>
                H
              </>
            )}
          </div>
        </div>

        {/* Right action bar - compact, positioned just above filter bar */}
        <div
          className={`absolute right-2 mobile-landscape:right-1.5 flex flex-col items-center gap-1.5 mobile-landscape:gap-1 z-40`}
          style={{ bottom: isFullscreen ? '16px' : 'calc(var(--filter-bar-height, 0px) + 60px)', transition: 'bottom 0.2s ease' }}
        >
          {/* Chat button */}
          {!isFullscreen && (
            <div className="relative">
              <button
                onClick={handleOpenChat}
                className="group active:scale-95 transition-transform duration-100"
                title="Chat"
              >
                <div className={`w-9 h-9 mobile-landscape:w-8 mobile-landscape:h-8 rounded-full backdrop-blur-sm flex items-center justify-center text-white transition-colors ${
                  isApproved
                    ? 'bg-black/50 group-hover:bg-purple-600/70'
                    : 'bg-black/30'
                }`}>
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                  </svg>
                </div>
              </button>
              {/* Login required tooltip */}
              {showLoginPrompt && (
                <div className="absolute right-12 top-1/2 -translate-y-1/2 whitespace-nowrap bg-gray-900 text-white text-sm px-3 py-2 rounded-lg shadow-lg animate-in fade-in slide-in-from-right-2 duration-200">
                  Login required to chat
                  <div className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 rotate-45 w-2 h-2 bg-gray-900" />
                </div>
              )}
            </div>
          )}

          {/* View count */}
          {!isFullscreen && (
            <div className="flex flex-col items-center" title="Views">
              <div className="w-9 h-9 mobile-landscape:w-8 mobile-landscape:h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white">
                <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
              </div>
              <span className="text-white text-[10px] font-medium drop-shadow leading-tight">{quickie.viewCount || 0}</span>
            </div>
          )}

          {/* Share button */}
          {!isFullscreen && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowSocialShareModal(true);
              }}
              className="group active:scale-95 transition-transform duration-100"
              title="Share"
            >
              <div className="w-9 h-9 mobile-landscape:w-8 mobile-landscape:h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white group-hover:bg-purple-600/70 transition-colors">
                <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                </svg>
              </div>
            </button>
          )}

          {/* Zoom toggle button */}
          {!isFullscreen && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleZoom();
              }}
              className="group active:scale-95 transition-transform duration-100"
              title={isZoomed ? 'Fit' : 'Zoom'}
            >
              <div className="w-9 h-9 mobile-landscape:w-8 mobile-landscape:h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white group-hover:bg-purple-600/70 transition-colors">
                {isZoomed ? (
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7" />
                  </svg>
                ) : (
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" />
                  </svg>
                )}
              </div>
            </button>
          )}

          {/* Fullscreen toggle button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleFullscreen();
            }}
            className="group active:scale-95 transition-transform duration-100"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            <div className="w-9 h-9 mobile-landscape:w-8 mobile-landscape:h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white group-hover:bg-purple-600/70 transition-colors">
              {isFullscreen ? (
                <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9V4H4v5h5zm0 11v-5H4v5h5zm11-11V4h-5v5h5zm0 11v-5h-5v5h5z" />
                </svg>
              ) : (
                <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                </svg>
              )}
            </div>
          </button>

          {/* Reactions button - positioned below fullscreen */}
          {!isFullscreen && isApproved && (
            <QuickieActionBar getCurrentTime={getCurrentTime} />
          )}

          {/* Mute button */}
          {!isFullscreen && (
            <button
              onClick={toggleMute}
              className="group active:scale-95 transition-transform duration-100"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              <div className="w-9 h-9 mobile-landscape:w-8 mobile-landscape:h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-white group-hover:bg-purple-600/70 transition-colors">
                {isMuted ? (
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                  </svg>
                ) : (
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  </svg>
                )}
              </div>
            </button>
          )}
        </div>

        {/* Bottom info - at bottom of video container (container padding handles filter bar spacing) */}
        {!isFullscreen && (
          <div
            className="absolute left-0 right-0 bottom-0 mobile-landscape:left-14 mobile-landscape:right-auto mobile-landscape:bottom-12 mobile-landscape:max-w-[220px] p-4 pb-2 mobile-landscape:p-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent mobile-landscape:bg-black/60 mobile-landscape:rounded-lg mobile-landscape:backdrop-blur-sm"
          >
            {/* Username */}
            <p className="font-bold text-white text-lg mobile-landscape:text-sm drop-shadow-lg">
              {quickie.uploaderUsername ? `@${quickie.uploaderUsername}` : 'Anonymous'}
            </p>

            {/* Performers */}
            {quickie.performers && quickie.performers.length > 0 && (
              <div className="flex items-center gap-1.5 mt-1">
                {quickie.performers.slice(0, 3).map((p) => (
                  <button
                    key={p.id}
                    onClick={(e) => { e.stopPropagation(); onPerformerClick?.({ id: p.id, name: p.name }); }}
                    className="flex items-center gap-1 hover:opacity-80 transition-opacity"
                  >
                    <div className="w-6 h-6 rounded-full overflow-hidden ring-1 ring-white/30 hover:ring-purple-400 transition-shadow bg-gray-700 flex-shrink-0">
                      {p.profileImageUrl ? (
                        <img src={p.profileImageUrl} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-white/70">
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <span className="text-white/80 text-xs drop-shadow">{p.name}</span>
                  </button>
                ))}
                {quickie.performers.length > 3 && (
                  <span className="text-white/50 text-xs">+{quickie.performers.length - 3}</span>
                )}
              </div>
            )}

            {/* Description */}
            <p className="text-white/90 text-sm mobile-landscape:text-xs mt-1 line-clamp-2 mobile-landscape:line-clamp-1 drop-shadow pr-16 mobile-landscape:pr-0">
              {displayName}
            </p>

            {/* Meta info */}
            <div className="flex items-center gap-3 mobile-landscape:gap-2 mt-2 mobile-landscape:mt-1 text-white/70 text-xs mobile-landscape:text-[10px]">
              {quickie.durationSeconds && (
                <span className="flex items-center gap-1">
                  <svg className="w-3.5 h-3.5 mobile-landscape:w-3 mobile-landscape:h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  {Math.floor(quickie.durationSeconds / 60)}:{String(quickie.durationSeconds % 60).padStart(2, '0')}
                </span>
              )}
              {quickie.quality && (
                <span className="px-1.5 py-0.5 bg-white/20 rounded text-[10px]">
                  {quickie.quality}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Share Modal (for friend sharing) */}
      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        media={quickie}
      />

      {/* Social Share Modal */}
      <SocialShareModal
        isOpen={showSocialShareModal}
        onClose={() => setShowSocialShareModal(false)}
        media={quickie}
        onShareWithFriend={isApproved ? () => setShowShareModal(true) : undefined}
      />
    </div>
  );
}

// ==========================================
// Simplified item without reactions (for connection limit)
// ==========================================

function QuickieItemNoReactions({ quickie, isActive, isApproved: _isApproved, sfwMode, isMuted, onToggleMute: _onToggleMute, autoplay, onVideoEnded, isFullscreen: _isFullscreen, onToggleFullscreen: _onToggleFullscreen, isZoomed, onToggleZoom: _onToggleZoom }: QuickieItemProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Build video URL - prefer direct nginx URL from API
  const videoUrl = quickie.videoUrl
    || (quickie.path.startsWith('/media/')
      ? `${VIDEO_BASE_URL}${quickie.path}`
      : `/api/public/media/${quickie.id}/video`);

  // Auto-play/pause based on active state (disabled in SFW mode)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || sfwMode) return;

    let cancelled = false;

    if (isActive) {
      // Restore src if it was cleared when this item was inactive
      if (!video.getAttribute('src')) {
        video.src = videoUrl;
      }

      const attemptPlay = () => {
        if (cancelled) return;
        const playPromise = video.play();
        if (playPromise) {
          playPromise.catch(() => {});
        }
      };

      if (video.readyState >= 3) {
        attemptPlay();
      } else {
        video.addEventListener('canplay', attemptPlay, { once: true });
      }

      return () => {
        cancelled = true;
        video.removeEventListener('canplay', attemptPlay);
      };
    } else {
      const pauseTimer = setTimeout(() => {
        video.pause();
        video.currentTime = 0;
        // Abort in-flight download to free browser connection
        video.removeAttribute('src');
        video.load();
      }, 0);

      return () => clearTimeout(pauseTimer);
    }
  }, [isActive, sfwMode, videoUrl]);

  // Clean filename for display
  const displayName = quickie.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .replace(/_/g, ' ')
    .trim()
    .slice(0, 60);

  const isVertical = quickie.orientation === 'V';

  return (
    <div
      className="h-full w-full snap-start snap-always flex items-center justify-center"
      style={{ scrollSnapAlign: 'start' }}
    >
      <div className={`relative bg-black ${
        isVertical
          ? 'h-full max-w-md w-full md:max-w-lg'
          : 'w-full h-full'
      }`}>
        {/* SFW Mode - show placeholder */}
        {sfwMode ? (
          <div className="w-full h-full bg-purple-900 flex items-center justify-center">
            <div className="text-center">
              <svg
                className="w-20 h-20 text-purple-400 mx-auto mb-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              <span className="text-purple-300 text-lg font-medium">SFW Mode</span>
            </div>
          </div>
        ) : (
          <>
            {/* Video - preloads metadata only for distance 3 items */}
            <video
              ref={videoRef}
              src={videoUrl}
              poster={quickie.thumbnailUrl || quickie.thumbnailPath || undefined}
              className={`w-full h-full ${isZoomed ? 'object-cover' : 'object-contain'} bg-black`}
              loop={!autoplay}
              playsInline
              muted={isMuted}
              preload={isActive ? 'auto' : 'metadata'}
              onEnded={autoplay && isActive ? onVideoEnded : undefined}
            />

            {/* Orientation badge */}
            <div className="absolute top-4 right-4 z-40">
              <div className="px-2 py-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-xs flex items-center gap-1">
                {isVertical ? 'V' : 'H'}
              </div>
            </div>

            {/* Bottom info - at bottom of video container */}
            <div className="absolute left-0 right-0 bottom-0 p-4 pb-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
              <p className="font-bold text-white text-lg drop-shadow-lg">
                {quickie.uploaderUsername ? `@${quickie.uploaderUsername}` : 'Anonymous'}
              </p>
              {quickie.performers && quickie.performers.length > 0 && (
                <div className="flex items-center gap-1.5 mt-1">
                  {quickie.performers.slice(0, 3).map((p) => (
                    <div key={p.id} className="flex items-center gap-1">
                      <div className="w-5 h-5 rounded-full overflow-hidden ring-1 ring-white/30 bg-gray-700 flex-shrink-0">
                        {p.profileImageUrl
                          ? <img src={p.profileImageUrl} alt={p.name} className="w-full h-full object-cover" />
                          : <div className="w-full h-full flex items-center justify-center text-[9px] text-white/70">{p.name.charAt(0).toUpperCase()}</div>}
                      </div>
                      <span className="text-white/60 text-xs">{p.name}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-white/90 text-sm mt-1 line-clamp-2 drop-shadow pr-16">
                {displayName}
              </p>
              <div className="flex items-center gap-3 mt-2 text-white/70 text-xs">
                {quickie.durationSeconds && (
                  <span>
                    {Math.floor(quickie.durationSeconds / 60)}:{String(quickie.durationSeconds % 60).padStart(2, '0')}
                  </span>
                )}
                {quickie.quality && (
                  <span className="px-1.5 py-0.5 bg-white/20 rounded text-[10px]">
                    {quickie.quality}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ==========================================
// Lightweight placeholder for off-screen items (memory optimization)
// ==========================================

function QuickiePlaceholder({ quickie }: { quickie: PublicMedia }) {
  const isVertical = quickie.orientation === 'V';

  // Clean filename for display
  const displayName = quickie.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .replace(/_/g, ' ')
    .trim()
    .slice(0, 60);

  return (
    <div
      className="h-full w-full flex items-center justify-center"
      style={{ scrollSnapAlign: 'start' }}
    >
      <div className={`relative bg-gray-900 ${
        isVertical
          ? 'h-full max-w-md w-full md:max-w-lg'
          : 'w-full h-full'
      }`}>
        {/* Thumbnail as placeholder - provides instant visual feedback */}
        {(quickie.thumbnailUrl || quickie.thumbnailPath) && (
          <img
            src={quickie.thumbnailUrl || quickie.thumbnailPath || undefined}
            alt=""
            className="absolute inset-0 w-full h-full object-contain bg-black"
            loading="lazy"
          />
        )}

        {/* Orientation badge */}
        <div className="absolute top-4 right-4 z-40">
          <div className="px-2 py-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-xs flex items-center gap-1">
            {isVertical ? 'V' : 'H'}
          </div>
        </div>

        {/* Bottom info - minimal display */}
        <div className="absolute left-0 right-0 bottom-0 p-4 pb-2 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
          <p className="font-bold text-white text-lg drop-shadow-lg">
            {quickie.uploaderUsername ? `@${quickie.uploaderUsername}` : 'Anonymous'}
          </p>
          {quickie.performers && quickie.performers.length > 0 && (
            <p className="text-white/60 text-xs mt-0.5">
              {quickie.performers.slice(0, 2).map(p => p.name).join(', ')}
            </p>
          )}
          <p className="text-white/90 text-sm mt-1 line-clamp-2 drop-shadow pr-16">
            {displayName}
          </p>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// Action bar component with reactions
// ==========================================

interface QuickieActionBarProps {
  getCurrentTime: () => number;
}

function QuickieActionBar({ getCurrentTime }: QuickieActionBarProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { createReaction, canReact, getCountdown, reactions } = useReactionsContext();
  const { emojis, triggerAnimation } = useReactionAnimation();

  const handleReaction = async (type: ReactionType) => {
    if (!canReact(type)) return;

    try {
      await createReaction(type, getCurrentTime());
      triggerAnimation(REACTION_CONFIG[type].emoji);
      // Haptic feedback
      if (navigator.vibrate) {
        navigator.vibrate(50);
      }
    } catch (err) {
      console.error('Failed to create reaction:', err);
    }
  };

  // Get total reaction count
  const totalReactions = reactions?.length || 0;

  return (
    <>
      <ReactionAnimationOverlay emojis={emojis} />
      <div className="relative flex flex-col items-center">
        {/* Expanded reaction buttons - opens horizontally to the left */}
        {isExpanded && (
          <div className="absolute right-full mr-1.5 top-1/2 -translate-y-1/2 flex flex-row-reverse items-center gap-1.5 animate-in slide-in-from-right-4 duration-200">
            {REACTION_TYPES.map((type) => {
              const config = REACTION_CONFIG[type];
              const countdown = getCountdown(type);
              const canClick = canReact(type);

              return (
                <button
                  key={type}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleReaction(type);
                  }}
                  disabled={!canClick}
                  className={`relative w-9 h-9 rounded-full flex items-center justify-center text-lg transition-all active:scale-95 ${
                    canClick
                      ? 'bg-black/50 backdrop-blur-sm hover:scale-110 hover:bg-purple-600/70'
                      : 'bg-black/30 opacity-50'
                  }`}
                  title={config.label}
                >
                  {config.emoji}
                  {/* Cooldown ring */}
                  {countdown > 0 && (
                    <svg className="absolute inset-0 w-full h-full -rotate-90">
                      <circle
                        cx="18"
                        cy="18"
                        r="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="text-purple-500"
                        strokeDasharray={`${(countdown / COOLDOWN_SECONDS) * 100.5} 100.5`}
                      />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Main FAB toggle */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setIsExpanded(!isExpanded);
          }}
          className={`w-9 h-9 mobile-landscape:w-8 mobile-landscape:h-8 rounded-full flex items-center justify-center text-white transition-all active:scale-95 ${
            isExpanded
              ? 'bg-purple-600 rotate-45'
              : 'bg-black/50 backdrop-blur-sm hover:bg-purple-600/70'
          }`}
        >
          <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        </button>
        <span className="text-white text-[10px] font-medium drop-shadow leading-tight">
          {totalReactions > 0 ? totalReactions : 'React'}
        </span>
      </div>
    </>
  );
}
