import { useRef, useCallback, useState, useEffect, useMemo } from 'react';
import { UpvoteButton } from './UpvoteButton';
import { ReportModal } from './ReportModal';
import { ShareModal } from './ShareModal';
import { SocialShareModal } from './SocialShareModal';
import { useAuth } from '../contexts/AuthContext';
import { useSFWMode } from '../contexts/SFWContext';
import type { PublicMedia } from '../types';

interface VideoCardProps {
  media: PublicMedia;
  onPlay: () => void;
  onComment: () => void;
  onAddToPlaylist?: () => void;
  isFocused?: boolean;
}

export function VideoCard({ media, onPlay, onComment, onAddToPlaylist, isFocused = false }: VideoCardProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const { isApproved, user } = useAuth();
  const { sfwMode } = useSFWMode();
  const [showReportModal, setShowReportModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showSocialShareModal, setShowSocialShareModal] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const videoUrl = useMemo(() => {
    if (media.videoUrl) return media.videoUrl;
    return `/api/public/media/${media.id}/video`;
  }, [media.id, media.videoUrl]);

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

  const formatViews = (views: number) => {
    if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M`;
    if (views >= 1000) return `${(views / 1000).toFixed(1)}K`;
    return views.toString();
  };

  const handleMouseEnter = () => {
    // Debounce: only create video element if user hovers for 200ms
    // Prevents connection saturation when quickly scanning across the grid
    hoverTimerRef.current = setTimeout(() => {
      setShowVideo(true);
    }, 200);
  };

  const handleMouseLeave = () => {
    // Cancel pending hover timer
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    // Abort any in-flight video load to free the connection slot
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    setShowVideo(false);
  };

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  // Auto-play video when it loads during hover
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !showVideo) return;

    const handleCanPlay = () => {
      video.play().catch(() => {});
    };

    if (video.readyState >= 2) {
      video.play().catch(() => {});
    } else {
      video.addEventListener('canplay', handleCanPlay, { once: true });
    }

    return () => {
      video.removeEventListener('canplay', handleCanPlay);
    };
  }, [showVideo]);

  const handleDownload = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const link = document.createElement('a');
    link.href = videoUrl;
    link.download = media.filename;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [videoUrl, media.filename]);

  // Parse title from filename
  const displayTitle = media.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();

  // Scroll into view when focused
  useEffect(() => {
    if (isFocused && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isFocused]);

  return (
    <div
      ref={cardRef}
      className={`group relative bg-gray-900 rounded-none md:rounded-xl overflow-hidden transition-all cursor-pointer active:scale-[0.98] duration-100 ${
        isFocused
          ? 'ring-2 ring-purple-500 ring-offset-2 ring-offset-gray-900'
          : 'hover:ring-2 hover:ring-purple-500'
      }`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Video preview */}
      <div className="relative aspect-video bg-gray-800" onClick={onPlay}>
        {/* SFW Mode - show purple placeholder instead of thumbnails */}
        {sfwMode ? (
          <>
            <div className="w-full h-full bg-purple-900 flex items-center justify-center">
              <div className="text-center">
                <svg
                  className="w-12 h-12 text-purple-400 mx-auto mb-2"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                <span className="text-purple-300 text-xs font-medium">SFW Mode</span>
              </div>
            </div>
            {/* Show lock indicator if locked */}
            {media.isLocked && (
              <div className="absolute top-2 left-2 bg-black/60 px-2 py-1 rounded flex items-center gap-1">
                <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" />
                </svg>
                <span className="text-white text-[10px]">Locked</span>
              </div>
            )}
          </>
        ) : media.isLocked ? (
          /* For locked videos, show thumbnail only (no video URL in DOM for security) */
          <>
            {media.thumbnailPath ? (
              <img
                src={media.thumbnailUrl || `/api/public/media/${media.id}/thumbnail`}
                alt=""
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gray-700">
                <svg className="w-16 h-16 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </div>
            )}
            {/* Lock overlay */}
            <div className="absolute inset-0 bg-black/60 flex items-center justify-center z-10">
              <div className="text-center">
                <svg
                  className="w-12 h-12 text-white mx-auto mb-2"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" />
                </svg>
                <span className="text-white text-sm font-medium">Members Only</span>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Thumbnail image as base layer - always visible as fallback */}
            {media.thumbnailPath && (
              <img
                src={media.thumbnailUrl || `/api/public/media/${media.id}/thumbnail`}
                alt=""
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            {/* Video preview for unlocked videos - only created on hover to avoid mass requests */}
            {showVideo && (
              <video
                ref={videoRef}
                src={videoUrl}
                className="absolute inset-0 w-full h-full object-cover"
                muted
                loop
                playsInline
                preload="auto"
              />
            )}
            {/* Overlay */}
            <div className="absolute inset-0 bg-black/40 group-hover:bg-black/20 transition-colors" />
            {/* Play button */}
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-16 h-16 rounded-full bg-purple-600/80 flex items-center justify-center transform group-hover:scale-110 transition-transform">
                <svg
                  className="w-8 h-8 text-white ml-1"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
              </div>
            </div>
          </>
        )}

        {/* Duration badge */}
        <div className="absolute bottom-2 right-2 bg-black/80 px-2 py-1 rounded text-xs text-white">
          {formatDuration(media.durationSeconds)}
        </div>

        {/* Quality badge */}
        {media.quality && (
          <div className="absolute top-2 left-2 bg-purple-600/80 px-2 py-1 rounded text-xs text-white font-medium">
            {media.quality}
          </div>
        )}

        {/* Category badge */}
        <div className="absolute top-2 right-2 bg-gray-800/80 px-2 py-1 rounded text-xs text-gray-300 capitalize">
          {media.category}
        </div>
      </div>

      {/* Info */}
      <div className="p-3 md:p-4">
        {/* Title row with stats */}
        <div className="flex items-center gap-2">
          <h3 className="text-white font-medium truncate flex-1 min-w-0" title={displayTitle}>
            {displayTitle}
          </h3>
          <div className="flex items-center gap-2 flex-shrink-0 text-sm text-gray-400">
            <UpvoteButton
              mediaId={media.id}
              initialCount={media.upvoteCount}
              initialUpvoted={media.userUpvoted || false}
              size="sm"
            />
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              {formatViews(media.viewCount)}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onComment();
              }}
              className="flex items-center gap-1 hover:text-white transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
              {media.commentCount}
            </button>
            {onAddToPlaylist && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToPlaylist();
                }}
                className="flex items-center gap-1 hover:text-white transition-colors"
                title="Add to playlist"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              </button>
            )}
            {isApproved && (
              <button
                onClick={handleDownload}
                className="flex items-center gap-1 hover:text-white transition-colors"
                title="Download video"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowSocialShareModal(true);
              }}
              className="flex items-center gap-1 hover:text-purple-400 transition-colors"
              title="Share"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowReportModal(true);
              }}
              className="flex items-center gap-1 hover:text-red-400 transition-colors"
              title="Report content"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Report Modal */}
      <ReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        mediaId={media.id}
        mediaTitle={displayTitle}
      />

      {/* Share Modal (for friend sharing) */}
      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        media={media}
      />

      {/* Social Share Modal */}
      <SocialShareModal
        isOpen={showSocialShareModal}
        onClose={() => setShowSocialShareModal(false)}
        media={media}
        onShareWithFriend={user ? () => setShowShareModal(true) : undefined}
      />
    </div>
  );
}
