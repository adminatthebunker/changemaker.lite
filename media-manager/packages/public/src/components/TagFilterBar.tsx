import { useState, useEffect, useRef, useCallback } from 'react';
import { TagCategory, TagsResponse } from '../types';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { useSidebar } from '../contexts/SidebarContext';
import { AllTagsModal } from './AllTagsModal';

interface TagFilterBarProps {
  selectedTags: number[];
  onTagsChange: (tagIds: number[]) => void;
  // Header props
  title: string;
  videoCount: number;
  search: string;
  onSearchChange: (value: string) => void;
  sort: 'recent' | 'popular' | 'most_viewed' | 'random';
  onSortChange: (value: 'recent' | 'popular' | 'most_viewed' | 'random') => void;
  orientation: 'all' | 'horizontal' | 'vertical';
  onOrientationChange: (value: 'all' | 'horizontal' | 'vertical') => void;
  quality: string;
  onQualityChange: (value: string) => void;
  gridSize: 'normal' | 'compact';
  onGridSizeChange: (value: 'normal' | 'compact') => void;
  onShuffle: () => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  // Collapse state callback
  onCollapsedChange?: (isCollapsed: boolean) => void;
  // Height callback for dynamic layout
  onHeightChange?: (height: number) => void;
  // Autoplay toggle (optional, for Quickies feed)
  autoplay?: boolean;
  onAutoplayChange?: (enabled: boolean) => void;
  // Search input ref callback for keyboard navigation
  searchInputRef?: (ref: HTMLInputElement | null) => void;
  // Tags from the currently expanded video (shown as greyed out options)
  expandedMediaTags?: { id: number; name: string; categoryId: number }[];
  // Performer filter
  selectedPerformer?: { id: number; name: string } | null;
  onPerformerClear?: () => void;
}

export function TagFilterBar({
  selectedTags,
  onTagsChange,
  title,
  videoCount,
  search,
  onSearchChange,
  sort,
  onSortChange,
  orientation,
  onOrientationChange,
  quality,
  onQualityChange,
  gridSize,
  onGridSizeChange,
  onShuffle,
  hasActiveFilters,
  onClearFilters,
  onCollapsedChange,
  onHeightChange,
  autoplay,
  onAutoplayChange,
  searchInputRef,
  expandedMediaTags,
  selectedPerformer,
  onPerformerClear,
}: TagFilterBarProps) {
  const [categories, setCategories] = useState<TagCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCollapsed, setIsCollapsed] = useState(true); // Start collapsed on mobile
  const [isPaused, setIsPaused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Notify parent of collapse state changes
  useEffect(() => {
    onCollapsedChange?.(isCollapsed);
  }, [isCollapsed, onCollapsedChange]);

  // Track height changes and notify parent + set CSS variable for ChatBar positioning
  useEffect(() => {
    if (!containerRef.current) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const height = entry.contentRect.height;
        onHeightChange?.(height);
        // Set CSS variable for ChatBar positioning
        document.documentElement.style.setProperty('--filter-bar-height', `${height}px`);
      }
    });

    observer.observe(containerRef.current);
    // Initial height
    const initialHeight = containerRef.current.offsetHeight;
    onHeightChange?.(initialHeight);
    document.documentElement.style.setProperty('--filter-bar-height', `${initialHeight}px`);

    return () => {
      observer.disconnect();
      // Reset when component unmounts (navigating away from page with filter bar)
      document.documentElement.style.setProperty('--filter-bar-height', '0px');
    };
  }, [onHeightChange]);

  const [isDragging, setIsDragging] = useState(false);
  const [isAllTagsModalOpen, setIsAllTagsModalOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const videoTagsRef = useRef<HTMLDivElement>(null);
  const dragStartX = useRef(0);
  const scrollStartX = useRef(0);
  const animationRef = useRef<number>();
  const [isVideoTagsDragging, setIsVideoTagsDragging] = useState(false);
  const videoTagsDragStartX = useRef(0);
  const videoTagsScrollStartX = useRef(0);
  const { get } = useApi();
  const { user } = useAuth();
  const { isCollapsed: sidebarCollapsed } = useSidebar();

  // Drag handlers for video tags scrolling
  const handleVideoTagsMouseDown = useCallback((e: React.MouseEvent) => {
    const container = e.currentTarget as HTMLDivElement;
    setIsVideoTagsDragging(true);
    videoTagsDragStartX.current = e.clientX;
    videoTagsScrollStartX.current = container.scrollLeft;
    container.style.cursor = 'grabbing';
  }, []);

  const handleVideoTagsMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isVideoTagsDragging) return;
    const container = e.currentTarget as HTMLDivElement;
    const dx = e.clientX - videoTagsDragStartX.current;
    container.scrollLeft = videoTagsScrollStartX.current - dx;
  }, [isVideoTagsDragging]);

  const handleVideoTagsMouseUp = useCallback((e: React.MouseEvent) => {
    setIsVideoTagsDragging(false);
    const container = e.currentTarget as HTMLDivElement;
    container.style.cursor = 'grab';
  }, []);

  const handleVideoTagsMouseLeave = useCallback((e: React.MouseEvent) => {
    if (isVideoTagsDragging) {
      setIsVideoTagsDragging(false);
      const container = e.currentTarget as HTMLDivElement;
      container.style.cursor = 'grab';
    }
  }, [isVideoTagsDragging]);

  const handleVideoTagsTouchStart = useCallback((e: React.TouchEvent) => {
    const container = e.currentTarget as HTMLDivElement;
    videoTagsDragStartX.current = e.touches[0].clientX;
    videoTagsScrollStartX.current = container.scrollLeft;
  }, []);

  const handleVideoTagsTouchMove = useCallback((e: React.TouchEvent) => {
    const container = e.currentTarget as HTMLDivElement;
    const dx = e.touches[0].clientX - videoTagsDragStartX.current;
    container.scrollLeft = videoTagsScrollStartX.current - dx;
  }, []);

  useEffect(() => {
    loadTags();
    if (user) {
      loadUserPreferences();
    }
  }, [user]);

  const loadTags = async () => {
    setLoading(true);
    try {
      const data = await get<TagsResponse>('/api/tags');
      if (data?.categories) {
        setCategories(data.categories);
      }
    } catch (error) {
      console.error('Failed to load tags:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadUserPreferences = async () => {
    try {
      const data = await get<{ tagIds: number[] }>('/api/user/tag-preferences');
      if (data?.tagIds && data.tagIds.length > 0) {
        onTagsChange(data.tagIds);
      }
    } catch {
      // User may not be logged in, ignore
    }
  };

  const toggleTag = (tagId: number) => {
    const newTags = selectedTags.includes(tagId)
      ? selectedTags.filter(id => id !== tagId)
      : [...selectedTags, tagId];
    onTagsChange(newTags);
  };

  // Get all tags flat
  const allTags = categories.flatMap(c => c.tags);
  const selectedTagObjects = allTags.filter(t => selectedTags.includes(t.id));
  const unselectedTags = allTags.filter(t => !selectedTags.includes(t.id));

  // Video-specific tags (from expanded video) that are NOT already selected
  const expandedVideoUnselectedTags = expandedMediaTags?.filter(
    tag => !selectedTags.includes(tag.id)
  ) ?? [];

  // Auto-scroll animation for unselected tags only
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || isPaused || isDragging || isCollapsed || unselectedTags.length === 0) return;

    let scrollPos = container.scrollLeft;
    const scrollSpeed = 0.5;

    const animate = () => {
      if (!container) return;

      scrollPos += scrollSpeed;

      if (scrollPos >= container.scrollWidth - container.clientWidth) {
        scrollPos = 0;
      }

      container.scrollLeft = scrollPos;
      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isPaused, isDragging, isCollapsed, categories, unselectedTags.length]);

  // Drag/touch to scroll handlers
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    const container = scrollContainerRef.current;
    if (!container) return;

    setIsDragging(true);
    dragStartX.current = e.clientX;
    scrollStartX.current = container.scrollLeft;
    container.style.cursor = 'grabbing';
  }, []);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const container = scrollContainerRef.current;
    if (!container) return;

    setIsDragging(true);
    setIsPaused(true);
    dragStartX.current = e.touches[0].clientX;
    scrollStartX.current = container.scrollLeft;
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const dx = e.clientX - dragStartX.current;
    container.scrollLeft = scrollStartX.current - dx;
  }, [isDragging]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!isDragging) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const dx = e.touches[0].clientX - dragStartX.current;
    container.scrollLeft = scrollStartX.current - dx;
  }, [isDragging]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
    const container = scrollContainerRef.current;
    if (container) {
      container.style.cursor = 'grab';
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    setIsDragging(false);
    // Keep paused for a moment after touch to prevent jarring scroll resume
    setTimeout(() => setIsPaused(false), 1000);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (isDragging) {
      setIsDragging(false);
      const container = scrollContainerRef.current;
      if (container) {
        container.style.cursor = 'grab';
      }
    }
    setIsPaused(false);
  }, [isDragging]);

  // Collapsed state - show expand button with filter indicator
  if (isCollapsed) {
    return (
      <div ref={containerRef} className={`fixed bottom-14 md:bottom-0 mobile-landscape:bottom-0 mobile-landscape:left-12 left-0 right-0 z-50 bg-gray-900 border-t border-gray-800 transition-[margin] duration-300 ${sidebarCollapsed ? 'lg:ml-14' : 'lg:ml-64'}`}>
        <button
          onClick={() => setIsCollapsed(false)}
          className="w-full flex items-center justify-center gap-3 py-2 text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
          title="Tap to open filters, search & tags"
        >
          {/* Expand chevron */}
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
          </svg>

          {/* Title and count - hidden on mobile */}
          <span className="text-sm font-medium text-white hidden md:inline">
            {title}
          </span>
          <span className="text-sm text-gray-500 hidden md:inline">
            {videoCount} videos
          </span>

          {/* Filter indicator */}
          <span className={`flex items-center justify-center w-7 h-7 rounded-full text-xs ${hasActiveFilters ? 'bg-purple-600 text-white' : 'bg-gray-800 text-gray-400'}`} title="Filters">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
          </span>

          {/* Autoplay toggle */}
          {onAutoplayChange && (
            <span
              onClick={(e) => { e.stopPropagation(); onAutoplayChange(!autoplay); }}
              className={`flex items-center justify-center w-7 h-7 rounded-full text-xs cursor-pointer transition-colors ${
                autoplay ? 'bg-purple-600 text-white' : 'bg-gray-800 text-gray-400'
              }`}
              title={autoplay ? 'Autoplay on' : 'Loop mode'}
            >
              {autoplay ? '▶' : '⏸'}
            </span>
          )}

          {/* Random button */}
          <span
            onClick={(e) => { e.stopPropagation(); onShuffle(); }}
            className="flex items-center justify-center w-7 h-7 rounded-full text-xs cursor-pointer transition-colors bg-gray-800 text-gray-400 hover:bg-purple-600 hover:text-white"
            title="Random"
          >
            🎲
          </span>

          {/* Active performer filter badge */}
          {selectedPerformer && (
            <span
              onClick={(e) => { e.stopPropagation(); onPerformerClear?.(); }}
              className="px-2 py-0.5 rounded-full bg-purple-600 text-white text-xs cursor-pointer hover:bg-purple-500 flex items-center gap-1"
            >
              {selectedPerformer.name} <span className="opacity-70">&times;</span>
            </span>
          )}

          {/* Active filter badges */}
          {selectedTags.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-purple-600 text-white text-xs">
              {selectedTags.length} tags
            </span>
          )}

          {/* Expanded video's tags (greyed out, clickable to select) - scrollable with drag */}
          {expandedVideoUnselectedTags.length > 0 && (
            <div
              className="flex items-center gap-1 overflow-x-auto max-w-[40vw] cursor-grab select-none"
              style={{ scrollbarWidth: 'none' }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={handleVideoTagsMouseDown}
              onMouseMove={handleVideoTagsMouseMove}
              onMouseUp={handleVideoTagsMouseUp}
              onMouseLeave={handleVideoTagsMouseLeave}
              onTouchStart={handleVideoTagsTouchStart}
              onTouchMove={handleVideoTagsTouchMove}
            >
              {expandedVideoUnselectedTags.map(tag => (
                <span
                  key={tag.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    // Only toggle if not dragging (prevent click after drag)
                    if (Math.abs(e.clientX - videoTagsDragStartX.current) < 5) {
                      toggleTag(tag.id);
                    }
                  }}
                  className="px-2 py-0.5 rounded-full text-xs bg-gray-700 text-gray-400 hover:bg-purple-600 hover:text-white cursor-pointer transition-colors whitespace-nowrap flex-shrink-0"
                >
                  {tag.name}
                </span>
              ))}
            </div>
          )}
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`fixed bottom-14 md:bottom-0 mobile-landscape:bottom-0 mobile-landscape:left-12 left-0 right-0 z-50 bg-gray-900 border-t border-gray-800 transition-[margin] duration-300 ${sidebarCollapsed ? 'lg:ml-14' : 'lg:ml-64'}`}>
      {/* Mobile: Stacked layout, Desktop: Single row */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3 p-3">

        {/* Row 1: Title section */}
        <div className="flex items-center gap-2 lg:gap-3">
          {/* Collapse toggle */}
          <button
            onClick={() => setIsCollapsed(true)}
            className="flex-shrink-0 p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors touch-manipulation"
            title="Collapse header"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
            </svg>
          </button>

          {/* Title - hidden on mobile */}
          <h1 className="text-lg lg:text-xl font-bold text-white flex-shrink-0 hidden md:block">{title}</h1>

          {/* Video count - hidden on mobile */}
          <span className="text-sm text-gray-400 flex-shrink-0 hidden md:inline">{videoCount}</span>

          {/* Divider - desktop only */}
          <div className="hidden lg:block w-px h-6 bg-gray-700 flex-shrink-0" />
        </div>

        {/* Row 2: Search and filters */}
        <div className="flex items-center gap-2 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0" style={{ scrollbarWidth: 'none' }}>
          {/* Search input */}
          <div className="relative flex-shrink-0">
            <input
              ref={(el) => searchInputRef?.(el)}
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search..."
              className="w-32 sm:w-36 bg-gray-800 text-white text-sm rounded-lg pl-9 pr-3 py-2.5 border border-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500 placeholder-gray-500 touch-manipulation"
            />
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>

          {/* Sort dropdown */}
          <select
            value={sort}
            onChange={(e) => onSortChange(e.target.value as typeof sort)}
            className="bg-gray-800 text-white text-sm rounded-lg px-3 py-2.5 border border-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500 flex-shrink-0 touch-manipulation"
          >
            <option value="recent">Recent</option>
            <option value="popular">Popular</option>
            <option value="most_viewed">Views</option>
            <option value="random">Random</option>
          </select>

          {/* Orientation filter */}
          <select
            value={orientation}
            onChange={(e) => onOrientationChange(e.target.value as typeof orientation)}
            className="bg-gray-800 text-white text-sm rounded-lg px-3 py-2.5 border border-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500 flex-shrink-0 touch-manipulation"
          >
            <option value="all">All</option>
            <option value="horizontal">H</option>
            <option value="vertical">V</option>
          </select>

          {/* Quality filter */}
          <select
            value={quality}
            onChange={(e) => onQualityChange(e.target.value)}
            className="bg-gray-800 text-white text-sm rounded-lg px-3 py-2.5 border border-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500 flex-shrink-0 touch-manipulation"
          >
            <option value="all">Qual</option>
            <option value="4K">4K</option>
            <option value="1440p">1440p</option>
            <option value="1080p">1080p</option>
            <option value="720p">720p</option>
          </select>

          {/* Action buttons group */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Random button */}
            <button
              onClick={onShuffle}
              className="flex items-center justify-center w-9 h-9 rounded-full text-sm cursor-pointer transition-colors bg-gray-800 text-gray-400 hover:bg-purple-600 hover:text-white touch-manipulation"
              title="Random"
            >
              🎲
            </button>

            {/* Grid size toggle */}
            <button
              onClick={() => onGridSizeChange(gridSize === 'normal' ? 'compact' : 'normal')}
              className="p-2.5 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors touch-manipulation"
              title={gridSize === 'normal' ? 'Compact view' : 'Normal view'}
            >
              {gridSize === 'normal' ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
              )}
            </button>

            {/* Clear filters button */}
            {hasActiveFilters && (
              <button
                onClick={onClearFilters}
                className="p-2.5 text-red-400 hover:text-red-300 hover:bg-gray-800 rounded-lg transition-colors touch-manipulation"
                title="Clear all filters"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Divider - desktop only */}
        <div className="hidden lg:block w-px h-6 bg-gray-700 flex-shrink-0" />

        {/* Row 3 (mobile) / Inline (desktop): Tags section */}
        {!loading && allTags.length > 0 && (
          <div className="flex items-center gap-2 lg:flex-1 lg:min-w-0">
            {/* All Tags button */}
            <button
              onClick={() => setIsAllTagsModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium bg-purple-600/20 text-purple-400 hover:bg-purple-600/30 hover:text-purple-300 border border-purple-600/50 transition-colors whitespace-nowrap flex-shrink-0 touch-manipulation"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
              All Tags
            </button>

            {/* Expanded video's tags (greyed out, clickable to select) - scrollable with drag */}
            {expandedVideoUnselectedTags.length > 0 && (
              <div
                ref={videoTagsRef}
                className="flex items-center gap-1.5 flex-shrink-0 overflow-x-auto max-w-[50vw] lg:max-w-[30vw] cursor-grab select-none"
                style={{ scrollbarWidth: 'none' }}
                onMouseDown={handleVideoTagsMouseDown}
                onMouseMove={handleVideoTagsMouseMove}
                onMouseUp={handleVideoTagsMouseUp}
                onMouseLeave={handleVideoTagsMouseLeave}
                onTouchStart={handleVideoTagsTouchStart}
                onTouchMove={handleVideoTagsTouchMove}
              >
                {expandedVideoUnselectedTags.map(tag => (
                  <button
                    key={tag.id}
                    onClick={(e) => {
                      // Only toggle if not dragging (prevent click after drag)
                      if (Math.abs(e.clientX - videoTagsDragStartX.current) < 5) {
                        toggleTag(tag.id);
                      }
                    }}
                    className="px-3 py-1.5 rounded-full text-sm font-medium bg-gray-700 text-gray-400 hover:bg-purple-600 hover:text-white transition-colors whitespace-nowrap flex-shrink-0 touch-manipulation"
                  >
                    {tag.name}
                  </button>
                ))}
                {(selectedTagObjects.length > 0 || unselectedTags.length > 0) && (
                  <div className="hidden lg:block w-px h-5 bg-gray-700 ml-1 flex-shrink-0" />
                )}
              </div>
            )}

            {/* Active performer filter chip */}
            {selectedPerformer && (
              <button
                onClick={() => onPerformerClear?.()}
                className="px-3 py-1.5 rounded-full text-sm font-medium bg-purple-600 text-white shadow-sm hover:bg-purple-500 active:bg-purple-700 transition-colors whitespace-nowrap flex-shrink-0 touch-manipulation flex items-center gap-1.5"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                {selectedPerformer.name}
                <span className="opacity-70">&times;</span>
              </button>
            )}

            {/* Pinned selected tags */}
            {selectedTagObjects.length > 0 && (
              <div className="flex items-center gap-1.5 flex-shrink-0 overflow-x-auto lg:overflow-visible" style={{ scrollbarWidth: 'none' }}>
                {selectedTagObjects.map(tag => (
                  <button
                    key={tag.id}
                    onClick={() => toggleTag(tag.id)}
                    className="px-3 py-1.5 rounded-full text-sm font-medium bg-purple-600 text-white shadow-sm hover:bg-purple-500 active:bg-purple-700 transition-colors whitespace-nowrap touch-manipulation"
                  >
                    {tag.name}
                    <span className="ml-1.5 opacity-70">&times;</span>
                  </button>
                ))}
                <div className="hidden lg:block w-px h-5 bg-gray-700 ml-1 flex-shrink-0" />
              </div>
            )}

            {/* Scrolling unselected tags */}
            {unselectedTags.length > 0 && (
              <div
                ref={scrollContainerRef}
                className="flex-1 flex items-center gap-1.5 overflow-x-scroll cursor-grab select-none min-w-0"
                style={{
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none',
                  WebkitOverflowScrolling: 'touch',
                }}
                onMouseEnter={() => setIsPaused(true)}
                onMouseLeave={handleMouseLeave}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
              >
                <div className="flex items-center gap-1.5">
                  {unselectedTags.map(tag => (
                    <button
                      key={tag.id}
                      onClick={(e) => {
                        if (Math.abs(e.clientX - dragStartX.current) > 5) return;
                        toggleTag(tag.id);
                      }}
                      className="px-3 py-1.5 rounded-full text-sm font-medium bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white active:bg-gray-600 transition-colors whitespace-nowrap touch-manipulation"
                    >
                      {tag.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="flex gap-1.5 overflow-hidden flex-1">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="h-8 w-16 bg-gray-800 rounded-full animate-pulse flex-shrink-0" />
            ))}
          </div>
        )}
      </div>

      {/* All Tags Modal */}
      <AllTagsModal
        isOpen={isAllTagsModalOpen}
        onClose={() => setIsAllTagsModalOpen(false)}
        categories={categories}
        selectedTags={selectedTags}
        onTagsChange={onTagsChange}
        expandedMediaTags={expandedMediaTags}
      />
    </div>
  );
}
