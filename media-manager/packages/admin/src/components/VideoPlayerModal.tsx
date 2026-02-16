import { useEffect, useRef } from 'react';
import { formatDuration, PUBLIC_DIR_BADGES } from '@media-manager/shared';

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
  publicDirs?: string[];
  digestId?: number | null;
  digestStatus?: string | null;
}

type CopyCategory = 'videos' | 'compilations' | 'curated' | 'playback' | 'quickies';

interface VideoPlayerModalProps {
  video: Video | null;
  isOpen: boolean;
  onClose: () => void;
  onCopyTo?: (videoId: number, category: CopyCategory) => void;
  onMoveToInbox?: (videoId: number) => void;
  onDeleteFromPublic?: (videoId: number) => void;
  onDeleteFromLocal?: (videoId: number) => void;
  operationInProgress?: boolean;
}

/**
 * Convert database path to streaming URL
 * Maps container paths to nginx-served URLs
 */
function getVideoUrl(path: string): string {
  if (path.startsWith('/media/studios/')) {
    return `http://localhost:8081/videos/library/studios/${path.slice('/media/studios/'.length)}`;
  }
  if (path.startsWith('/media/gifs/')) {
    return `http://localhost:8081/videos/library/gifs/${path.slice('/media/gifs/'.length)}`;
  }
  if (path.startsWith('/media/public/curated/')) {
    return `http://localhost:8081/videos/public/${path.slice('/media/public/curated/'.length)}`;
  }
  if (path.startsWith('/media/playback/')) {
    return `http://localhost:8081/videos/playback/${path.slice('/media/playback/'.length)}`;
  }
  if (path.startsWith('/media/compilations/')) {
    return `http://localhost:8081/videos/compilations/${path.slice('/media/compilations/'.length)}`;
  }
  // Handle inbox videos - serve through API endpoint with auth
  if (path.includes('/inbox/')) {
    const filename = path.split('/').pop() || '';
    const token = localStorage.getItem('accessToken') || '';
    return `/api/admin/inbox/video/${encodeURIComponent(filename)}?token=${encodeURIComponent(token)}`;
  }
  if (path.startsWith('/media/')) {
    return `http://localhost:8081/videos/library/${path.slice('/media/'.length)}`;
  }
  return path;
}

export function VideoPlayerModal({
  video,
  isOpen,
  onClose,
  onCopyTo,
  onMoveToInbox,
  onDeleteFromPublic,
  onDeleteFromLocal,
  operationInProgress,
}: VideoPlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen && videoRef.current) {
      videoRef.current.pause();
    }
  }, [isOpen]);

  if (!isOpen || !video) return null;

  const videoUrl = getVideoUrl(video.path);
  const hasActions = onCopyTo || onMoveToInbox || onDeleteFromPublic || onDeleteFromLocal;

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-gray-900 overflow-hidden w-full h-full md:h-auto md:rounded-lg md:max-w-6xl md:mx-4 md:max-h-[95vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <div className="flex-1 min-w-0">
            <h3 className="text-lg font-semibold truncate">
              {video.title || video.filename}
            </h3>
            <div className="flex items-center gap-3 text-sm text-gray-400 mt-1">
              {video.studio && <span>{video.studio}</span>}
              {video.performer && (
                <>
                  <span className="text-gray-600">•</span>
                  <span>{video.performer}</span>
                </>
              )}
              {video.quality && (
                <>
                  <span className="text-gray-600">•</span>
                  <span className="text-purple-400">{video.quality}</span>
                </>
              )}
              {video.durationSeconds && (
                <>
                  <span className="text-gray-600">•</span>
                  <span>{formatDuration(video.durationSeconds)}</span>
                </>
              )}
              {video.orientation && (
                <>
                  <span className="text-gray-600">•</span>
                  <span className="px-1.5 py-0.5 bg-purple-600/50 rounded text-xs">
                    {video.orientation}
                  </span>
                </>
              )}
              {/* Digest badge */}
              {video.digestStatus && video.digestStatus !== 'failed' && (
                <>
                  <span className="text-gray-600">•</span>
                  <span
                    className={`${
                      video.digestStatus === 'completed' ? 'bg-green-600' : 'bg-cyan-600'
                    } text-white text-[10px] font-bold w-4 h-4 flex items-center justify-center rounded`}
                    title={`Digest: ${video.digestStatus.charAt(0).toUpperCase() + video.digestStatus.slice(1)}`}
                  >
                    D
                  </span>
                </>
              )}
              {video.publicDirs && video.publicDirs.length > 0 && (
                <>
                  <span className="text-gray-600">•</span>
                  <div className="flex gap-1">
                    {video.publicDirs.map((dir) => {
                      const badge = PUBLIC_DIR_BADGES[dir];
                      if (!badge) return null;
                      return (
                        <span
                          key={dir}
                          className={`${badge.color} text-white text-[10px] font-bold w-4 h-4 flex items-center justify-center rounded`}
                          title={`In ${dir.charAt(0).toUpperCase() + dir.slice(1)}`}
                        >
                          {badge.label}
                        </span>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          <button
            onClick={onClose}
            className="ml-4 p-2 hover:bg-gray-700 rounded-lg transition-colors"
            title="Close (Esc)"
          >
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Video player */}
        <div className="flex-1 bg-black flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            autoPlay
            className={`max-h-[calc(95vh-12rem)] ${
              video.orientation === 'V' ? 'max-w-md' : 'w-full'
            }`}
          >
            Your browser does not support the video tag.
          </video>
        </div>

        {/* Action buttons footer */}
        {hasActions && (
          <div className="flex flex-col gap-3 p-4 border-t border-gray-700 bg-gray-900">
            {/* Copy buttons row */}
            {onCopyTo && (
              <div className="flex items-center justify-center gap-2">
                <span className="text-sm text-gray-400 mr-2">Copy to:</span>
                <button
                  onClick={() => onCopyTo(video.id, 'videos')}
                  disabled={operationInProgress}
                  className="px-3 py-1.5 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors"
                >
                  Videos
                </button>
                <button
                  onClick={() => onCopyTo(video.id, 'curated')}
                  disabled={operationInProgress}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors"
                >
                  Curated
                </button>
                <button
                  onClick={() => onCopyTo(video.id, 'compilations')}
                  disabled={operationInProgress}
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors"
                >
                  Compilations
                </button>
                <button
                  onClick={() => onCopyTo(video.id, 'playback')}
                  disabled={operationInProgress}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors"
                >
                  Playback
                </button>
                <button
                  onClick={() => onCopyTo(video.id, 'quickies')}
                  disabled={operationInProgress || !video.durationSeconds || video.durationSeconds > 60}
                  className="px-3 py-1.5 bg-pink-600 hover:bg-pink-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors"
                  title={
                    !video.durationSeconds || video.durationSeconds > 60
                      ? `Video is ${video.durationSeconds || 'unknown'}s - must be 60s or less`
                      : 'Copy to Quickies'
                  }
                >
                  Quickies
                </button>
              </div>
            )}
            {/* Move/Delete buttons row */}
            {(onMoveToInbox || onDeleteFromPublic || onDeleteFromLocal) && (
              <div className="flex items-center justify-center gap-3">
                {onMoveToInbox && (
                  <button
                    onClick={() => onMoveToInbox(video.id)}
                    disabled={operationInProgress}
                    className="px-4 py-2 bg-yellow-600 hover:bg-yellow-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                    </svg>
                    Move to Inbox
                  </button>
                )}
                {onDeleteFromPublic && (
                  <button
                    onClick={() => onDeleteFromPublic(video.id)}
                    disabled={operationInProgress}
                    className="px-4 py-2 bg-orange-600 hover:bg-orange-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Delete from Public
                  </button>
                )}
                {onDeleteFromLocal && (
                  <button
                    onClick={() => onDeleteFromLocal(video.id)}
                    disabled={operationInProgress}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    Delete from Local
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
