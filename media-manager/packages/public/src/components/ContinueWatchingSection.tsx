import { useRef, useState } from 'react';
import { useContinueWatching } from '../hooks/useContinueWatching';
import { useSFWMode } from '../contexts/SFWContext';
import type { ContinueWatchingItem, PublicMedia } from '../types';

const THUMBNAIL_BASE_URL = import.meta.env.VITE_THUMBNAIL_URL || '';

interface ContinueWatchingSectionProps {
  onPlay: (media: PublicMedia, initialTime: number) => void;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatRemaining(seconds: number): string {
  if (seconds < 60) return `${Math.floor(seconds)}s left`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m left`;
  const hours = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  return `${hours}h ${remainingMins}m left`;
}

export function ContinueWatchingSection({ onPlay }: ContinueWatchingSectionProps) {
  const { items, isLoading } = useContinueWatching(10);
  const { sfwMode } = useSFWMode();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  // Update scroll button visibility
  const updateScrollButtons = () => {
    if (!scrollRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
    setCanScrollLeft(scrollLeft > 0);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 10);
  };

  const scrollLeft = () => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: -300, behavior: 'smooth' });
  };

  const scrollRight = () => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: 300, behavior: 'smooth' });
  };

  // Don't render if loading or no items
  if (isLoading || items.length === 0) {
    return null;
  }

  const handleClick = (item: ContinueWatchingItem) => {
    // Resume from saved position
    onPlay(item as PublicMedia, item.watchTimeSeconds);
  };

  const getThumbnailUrl = (item: ContinueWatchingItem): string => {
    // Prefer direct nginx URL if available
    if (item.thumbnailUrl) return item.thumbnailUrl;
    if (item.thumbnailPath) {
      return `/api/public/media/${item.id}/thumbnail`;
    }
    // Fallback to default thumbnail
    return `${THUMBNAIL_BASE_URL}/thumbnails/default.jpg`;
  };

  return (
    <div className="mb-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-3 px-2 md:px-4">
        <div className="flex items-center gap-2">
          <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <h2 className="text-lg font-semibold text-white">Continue Watching</h2>
          <span className="text-sm text-gray-400">({items.length})</span>
        </div>

        {/* Scroll buttons - hidden on mobile */}
        <div className="hidden md:flex items-center gap-2">
          <button
            onClick={scrollLeft}
            disabled={!canScrollLeft}
            className={`p-1.5 rounded-full transition-colors ${
              canScrollLeft
                ? 'bg-gray-800 text-white hover:bg-gray-700'
                : 'bg-gray-900 text-gray-600 cursor-not-allowed'
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            onClick={scrollRight}
            disabled={!canScrollRight}
            className={`p-1.5 rounded-full transition-colors ${
              canScrollRight
                ? 'bg-gray-800 text-white hover:bg-gray-700'
                : 'bg-gray-900 text-gray-600 cursor-not-allowed'
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Scrollable row */}
      <div
        ref={scrollRef}
        className="flex gap-3 overflow-x-auto pb-2 px-2 md:px-4 scrollbar-hide"
        onScroll={updateScrollButtons}
        onLoad={updateScrollButtons}
      >
        {items.map((item) => (
          <div
            key={item.id}
            onClick={() => handleClick(item)}
            className="flex-shrink-0 w-48 md:w-56 cursor-pointer group"
          >
            {/* Thumbnail with progress bar */}
            <div className="relative aspect-video rounded-lg overflow-hidden bg-gray-800">
              {sfwMode ? (
                <div className="w-full h-full bg-purple-900 flex items-center justify-center">
                  <svg
                    className="w-10 h-10 text-purple-400"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                </div>
              ) : (
                <img
                  src={getThumbnailUrl(item)}
                  alt={item.filename}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  loading="lazy"
                />
              )}

              {/* Play icon overlay */}
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40">
                <div className="w-12 h-12 rounded-full bg-purple-600/90 flex items-center justify-center">
                  <svg className="w-6 h-6 text-white ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </div>
              </div>

              {/* Duration badge */}
              <div className="absolute top-2 right-2 bg-black/70 px-1.5 py-0.5 rounded text-xs text-white">
                {formatTime(item.durationSeconds || 0)}
              </div>

              {/* Progress bar */}
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-900/80">
                <div
                  className="h-full bg-purple-500"
                  style={{ width: `${item.progressPercent}%` }}
                />
              </div>
            </div>

            {/* Title and remaining time */}
            <div className="mt-2">
              <p className="text-sm text-white truncate group-hover:text-purple-400 transition-colors">
                {item.filename.replace(/\.[^.]+$/, '').replace(/\[.*?\]/g, '').trim()}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                {formatRemaining(item.remainingSeconds)}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
