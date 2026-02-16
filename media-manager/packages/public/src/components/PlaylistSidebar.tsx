import { useRef, useEffect, forwardRef } from 'react';
import type { PublicMedia } from '../types';

interface PlaylistSidebarProps {
  playlist: PublicMedia[];
  currentIndex: number;
  onSelect: (index: number) => void;
  onBack?: () => void;
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return '0:00';
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getDisplayTitle(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();
}

export function PlaylistSidebar({ playlist, currentIndex, onSelect, onBack }: PlaylistSidebarProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const currentItemRef = useRef<HTMLDivElement>(null);

  // Scroll current item into view when it changes
  useEffect(() => {
    currentItemRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [currentIndex]);

  return (
    <div className="w-72 bg-gray-900 flex flex-col border-r border-gray-800 flex-shrink-0">
      {/* Back button */}
      {onBack && (
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-3 py-2 text-gray-400 hover:text-white hover:bg-gray-800 transition-colors border-b border-gray-800"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          <span className="text-sm">Back to Grid</span>
        </button>
      )}

      {/* Header */}
      <div className="p-3 border-b border-gray-800 flex-shrink-0">
        <h3 className="text-white font-medium flex items-center gap-2">
          <svg className="w-5 h-5 text-purple-400" fill="currentColor" viewBox="0 0 24 24">
            <path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8 12.5v-9l6 4.5-6 4.5z"/>
          </svg>
          Curated Playlist
        </h3>
        <p className="text-gray-500 text-sm">{playlist.length} videos</p>
      </div>

      {/* Playlist items */}
      <div ref={containerRef} className="flex-1 overflow-y-auto">
        <div className="space-y-1 p-2">
          {playlist.map((item, index) => (
            <PlaylistItem
              key={item.id}
              ref={index === currentIndex ? currentItemRef : null}
              item={item}
              index={index}
              isPlaying={index === currentIndex}
              onClick={() => onSelect(index)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

interface PlaylistItemProps {
  item: PublicMedia;
  index: number;
  isPlaying: boolean;
  onClick: () => void;
}

const PlaylistItem = forwardRef<HTMLDivElement, PlaylistItemProps>(
  ({ item, index, isPlaying, onClick }, ref) => {
    const thumbnailUrl = item.thumbnailUrl || (item.thumbnailPath ? `/api/public/media/${item.id}/thumbnail` : null);
    const displayTitle = getDisplayTitle(item.filename);

    return (
      <div
        ref={ref}
        onClick={onClick}
        className={`flex gap-2 p-2 rounded cursor-pointer transition-colors ${
          isPlaying ? 'bg-purple-600' : 'hover:bg-gray-800'
        }`}
      >
        {/* Index number */}
        <div className="w-5 flex items-center justify-center flex-shrink-0">
          {isPlaying ? (
            <svg className="w-4 h-4 text-white animate-pulse" fill="currentColor" viewBox="0 0 24 24">
              <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>
            </svg>
          ) : (
            <span className="text-gray-500 text-xs">{index + 1}</span>
          )}
        </div>

        {/* Thumbnail */}
        <div className="w-24 h-14 bg-gray-800 rounded overflow-hidden flex-shrink-0 relative">
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt={displayTitle}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gray-700">
              <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
          )}
          {isPlaying && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <span className="text-white text-xs font-medium">Now Playing</span>
            </div>
          )}
          {/* Duration badge */}
          <div className="absolute bottom-0.5 right-0.5 px-1 py-0.5 bg-black/70 rounded text-[10px] text-white">
            {formatDuration(item.durationSeconds)}
          </div>
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <p className={`text-sm truncate ${isPlaying ? 'text-white' : 'text-gray-300'}`}>
            {displayTitle}
          </p>
          {item.quality && (
            <span className="text-[10px] text-gray-500">{item.quality}</span>
          )}
        </div>
      </div>
    );
  }
);

PlaylistItem.displayName = 'PlaylistItem';
