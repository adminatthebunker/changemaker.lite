import { useRef } from 'react';

export interface CardRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface WatchCurationCardProps {
  totalVideos: number;
  totalDuration: number;
  onClick: (rect: CardRect) => void;
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

export function WatchCurationCard({ totalVideos, totalDuration, onClick }: WatchCurationCardProps) {
  const cardRef = useRef<HTMLButtonElement>(null);

  const handleClick = () => {
    if (cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      onClick({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      });
    }
  };

  return (
    <button
      ref={cardRef}
      onClick={handleClick}
      className="w-full text-left bg-gray-800/50 rounded-lg overflow-hidden hover:ring-2 hover:ring-purple-500/50 transition-all group"
    >
      {/* Thumbnail area */}
      <div className="aspect-video bg-gradient-to-br from-purple-600/30 to-pink-600/30 relative overflow-hidden">
        <div className="w-full h-full flex items-center justify-center">
          <svg className="w-12 h-12 text-purple-400/50" fill="currentColor" viewBox="0 0 24 24">
            <path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8 12.5v-9l6 4.5-6 4.5z"/>
          </svg>
        </div>

        {/* Play overlay */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center backdrop-blur-sm">
            <svg className="w-5 h-5 text-white ml-0.5" fill="currentColor" viewBox="0 0 20 20">
              <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
            </svg>
          </div>
        </div>

        {/* Video count badge */}
        <div className="absolute bottom-2 right-2 bg-black/70 px-2 py-0.5 rounded text-xs text-white">
          {totalVideos} video{totalVideos !== 1 ? 's' : ''}
        </div>

        {/* Curated badge */}
        <div className="absolute top-2 left-2 bg-gradient-to-r from-purple-500 to-pink-600 px-2 py-0.5 rounded text-xs text-white font-medium flex items-center gap-1">
          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
          Curated
        </div>
      </div>

      {/* Info */}
      <div className="p-3">
        <h3 className="font-medium text-white truncate text-sm">Watch Curation</h3>
        <div className="flex items-center justify-between mt-1">
          <div className="flex items-center gap-1.5 text-xs text-gray-400">
            <span>Staff Picks</span>
            <span className="text-gray-600">-</span>
            <span>{formatDuration(totalDuration)}</span>
          </div>
        </div>
      </div>
    </button>
  );
}
