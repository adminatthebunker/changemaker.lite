import type { PublicMedia } from '../types';

interface RelatedVideosListProps {
  videos: PublicMedia[];
  currentId: number;
  onSelect: (media: PublicMedia) => void;
}

export function RelatedVideosList({ videos, currentId, onSelect }: RelatedVideosListProps) {
  const formatDuration = (seconds: number | null) => {
    if (!seconds) return '0:00';
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
      return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const parseTitle = (filename: string) => {
    return filename
      .replace(/\.[^.]+$/, '')
      .replace(/\[.*?\]/g, '')
      .trim();
  };

  if (videos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <svg className="w-10 h-10 text-gray-700 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
          />
        </svg>
        <p className="text-gray-500 text-sm">No other videos in this section</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {videos.map((video) => {
        const isActive = video.id === currentId;
        const title = parseTitle(video.filename);
        const thumbnailUrl = video.thumbnailUrl || (video.thumbnailPath ? `/api/public/media/${video.id}/thumbnail` : null);

        return (
          <button
            key={video.id}
            onClick={() => !isActive && onSelect(video)}
            disabled={isActive}
            className={`w-full flex items-center gap-3 p-2 rounded-lg transition-colors text-left ${
              isActive
                ? 'bg-purple-600/30 ring-1 ring-purple-500 cursor-default'
                : 'bg-gray-800/50 hover:bg-gray-800 cursor-pointer'
            }`}
          >
            {/* Thumbnail */}
            <div className="relative w-24 h-14 flex-shrink-0 rounded overflow-hidden bg-gray-900">
              {thumbnailUrl ? (
                <img
                  src={thumbnailUrl}
                  alt={title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <svg className="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                    />
                  </svg>
                </div>
              )}

              {/* Duration badge */}
              <div className="absolute bottom-1 right-1 bg-black/80 px-1.5 py-0.5 rounded text-xs text-white">
                {formatDuration(video.durationSeconds)}
              </div>

              {/* Playing indicator */}
              {isActive && (
                <div className="absolute inset-0 bg-purple-600/40 flex items-center justify-center">
                  <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </div>
              )}
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-medium truncate ${isActive ? 'text-purple-300' : 'text-white'}`}>
                {title}
              </p>
              <div className="flex items-center gap-2 mt-1 text-xs text-gray-400">
                {video.quality && (
                  <span className="bg-purple-600/60 px-1.5 py-0.5 rounded text-white">
                    {video.quality}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                    />
                  </svg>
                  {video.viewCount}
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
