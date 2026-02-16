import { useState, useRef, useEffect, useCallback } from 'react';
import { useWatchTime } from '../hooks/useWatchTime';
import { ReactionsProvider } from '../contexts/ReactionsContext';
import { UpvoteButton } from './UpvoteButton';
import { FinishButton } from './dashboard/FinishButton';
import { ReactionButtons } from './ReactionButtons';
import { ProgressBarMarkers } from './ProgressBarMarkers';
import { AchievementToastContainer } from './dashboard/AchievementToast';
import { PlaylistPanel } from './PlaylistPanel';
import { PlaylistChat } from './PlaylistChat';
import { PlyrVideoPlayer, PlyrVideoPlayerHandle } from './PlyrVideoPlayer';
// Video URLs now use API proxy by ID - no longer need VIDEO_BASE_URL
import type { PublicMedia, UnlockedAchievement, PlaylistCreator } from '../types';
import type { CardRect } from './WatchCurationCard';

interface PlaylistInfo {
  id: number;
  name: string;
  description: string | null;
  creator: PlaylistCreator | null;
  isOwner: boolean;
  shareToken: string | null;
}

interface PlaylistModalProps {
  playlist: PublicMedia[];
  initialIndex: number;
  onClose: () => void;
  onRequestLogin?: () => void;
  initialRect?: CardRect | null;
  playlistInfo?: PlaylistInfo;
}

function getVideoUrl(media: PublicMedia): string {
  return media.videoUrl || `/api/public/media/${media.id}/video`;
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

export function PlaylistModal({ playlist, initialIndex, onClose, onRequestLogin, initialRect, playlistInfo }: PlaylistModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [newAchievements, setNewAchievements] = useState<UnlockedAchievement[]>([]);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [showShareCopied, setShowShareCopied] = useState(false);
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' && window.innerWidth < 768);
  const videoRef = useRef<HTMLVideoElement>(null);
  const plyrRef = useRef<PlyrVideoPlayerHandle>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Track window resize for mobile detection
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const currentMedia = playlist[currentIndex];
  const { watchTime } = useWatchTime(currentMedia?.id || 0, videoRef);

  // Get current video time for reactions
  const getCurrentTime = useCallback(() => {
    return videoRef.current?.currentTime || 0;
  }, []);

  // Trigger expand animation on mount
  useEffect(() => {
    // Small delay to ensure the initial state is rendered first
    const timer = setTimeout(() => {
      setIsExpanded(true);
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  // Handle video ended - auto-advance to next video
  const handleVideoEnded = () => {
    if (currentIndex < playlist.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  // Handle selecting a video from the sidebar
  const handleSelectVideo = (index: number) => {
    setCurrentIndex(index);
  };

  // Handle achievements
  const handleNewAchievements = (achievements: UnlockedAchievement[]) => {
    setNewAchievements(prev => [...achievements, ...prev]);
  };

  const handleDismissAchievement = (id: string) => {
    setNewAchievements(prev => prev.filter(a => a.id !== id));
  };

  // Handle share
  const handleShare = () => {
    if (playlistInfo) {
      const shareUrl = playlistInfo.shareToken
        ? `${window.location.origin}/playlist/share/${playlistInfo.shareToken}`
        : `${window.location.origin}/playlist/${playlistInfo.id}`;
      navigator.clipboard.writeText(shareUrl);
      setShowShareCopied(true);
      setTimeout(() => setShowShareCopied(false), 2000);
    }
  };

  // Handle close with animation
  const handleClose = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    if (isClosing) return;
    setIsClosing(true);
    setIsExpanded(false);
    // Wait for animation to complete before calling onClose
    setTimeout(() => {
      onClose();
    }, 300);
  };

  // Plyr handles video playback via key prop change and autoPlay option

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isClosing) return;
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'ArrowRight' && currentIndex < playlist.length - 1) {
        setCurrentIndex(currentIndex + 1);
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        setCurrentIndex(currentIndex - 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, playlist.length, isClosing]);

  if (!currentMedia) {
    return null;
  }

  const displayTitle = getDisplayTitle(currentMedia.filename);

  // Calculate initial and final styles for animation
  // Sidebar is w-64 (256px) and only visible on md+ screens
  const getContainerStyle = (): React.CSSProperties => {
    const baseStyle: React.CSSProperties = {
      pointerEvents: isClosing ? 'none' : 'auto',
    };

    if (!isExpanded && initialRect) {
      // Collapsed state with initialRect - animate from card position
      return {
        ...baseStyle,
        position: 'fixed',
        top: initialRect.top,
        left: initialRect.left,
        width: initialRect.width,
        height: initialRect.height,
        borderRadius: '12px',
        opacity: 1,
        zIndex: 50,
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        overflow: 'hidden',
      };
    }

    if (!isExpanded && !initialRect) {
      // Collapsed state without initialRect - fade/scale animation
      return {
        ...baseStyle,
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        borderRadius: 0,
        opacity: 0,
        transform: 'scale(0.95)',
        zIndex: 50,
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        overflow: 'hidden',
      };
    }

    // Expanded state - overlay content area only (not sidebar)
    // On mobile (< md), sidebar is hidden so use full width
    // On md+, offset by sidebar width
    return {
      ...baseStyle,
      position: 'fixed',
      top: 0,
      right: 0,
      bottom: 0,
      borderRadius: 0,
      opacity: 1,
      transform: 'scale(1)',
      zIndex: 50,
      transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
      overflow: 'hidden',
    };
  };

  return (
    <ReactionsProvider mediaId={currentMedia.id}>
      <div
        ref={containerRef}
        style={getContainerStyle()}
        className={`bg-gray-950 ${isExpanded ? 'left-0 md:left-64' : ''}`}
      >
      {/* Gradient overlay during card animation - only show when animating from a card */}
      {!isExpanded && initialRect && (
        <div className="absolute inset-0 bg-gradient-to-br from-purple-600 to-pink-600 flex flex-col items-center justify-center">
          <svg className="w-16 h-16 text-white mb-2" fill="currentColor" viewBox="0 0 24 24">
            <path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8 12.5v-9l6 4.5-6 4.5z"/>
          </svg>
          <h3 className="text-xl font-bold text-white">{playlistInfo?.name || 'Watch Curation'}</h3>
        </div>
      )}

      {/* Main content - fades in after expansion */}
      <div
        className={`h-full p-3 flex gap-3 transition-opacity duration-200 ${
          isExpanded ? 'opacity-100' : 'opacity-0'
        } ${isMobile ? 'flex-col overflow-y-auto' : 'flex-row'}`}
      >
        {/* Mobile: Playlist at top */}
        {isMobile && (
          <div className="flex-shrink-0 h-32">
            <PlaylistPanel
              playlist={playlist}
              currentIndex={currentIndex}
              onSelect={handleSelectVideo}
            />
          </div>
        )}

        {/* Video Player - Large floating element */}
        <div className={`flex flex-col min-w-0 bg-gray-900 rounded-xl overflow-hidden relative ${isMobile ? 'flex-shrink-0' : 'flex-1'}`}>
          {/* Top bar with back button and playlist info */}
          <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between p-3 bg-gradient-to-b from-black/80 to-transparent">
            {/* Back button */}
            <button
              onClick={(e) => handleClose(e)}
              className="flex items-center gap-2 px-3 py-2 bg-black/60 hover:bg-black/80 text-white rounded-lg transition-colors backdrop-blur-sm"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              <span className="text-sm font-medium">Back</span>
            </button>

            {/* Playlist info */}
            {playlistInfo && (
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <h3 className="text-white font-semibold text-sm truncate max-w-[200px]">
                    {playlistInfo.name}
                  </h3>
                  {playlistInfo.creator && (
                    <p className="text-gray-400 text-xs flex items-center justify-end gap-1">
                      by {playlistInfo.creator.username}
                      {playlistInfo.creator.role === 'admin' && (
                        <span className="bg-gradient-to-r from-yellow-500 to-amber-600 text-white text-[10px] px-1.5 py-0.5 rounded font-medium">
                          Admin
                        </span>
                      )}
                    </p>
                  )}
                </div>
                <button
                  onClick={handleShare}
                  className="p-2 bg-black/60 hover:bg-black/80 text-white rounded-lg transition-colors backdrop-blur-sm relative"
                  title="Share playlist"
                >
                  {showShareCopied ? (
                    <svg className="w-5 h-5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                    </svg>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Video */}
          <div className="flex-1 flex items-center justify-center bg-black min-h-0 relative">
            {isExpanded && (
              <>
                <PlyrVideoPlayer
                  ref={plyrRef}
                  key={currentMedia.id}
                  src={getVideoUrl(currentMedia)}
                  autoPlay
                  videoRef={videoRef}
                  className="max-w-full max-h-full w-full"
                  onEnded={handleVideoEnded}
                />
                {/* Progress bar reaction markers */}
                <ProgressBarMarkers
                  mediaId={currentMedia.id}
                  durationSeconds={currentMedia.durationSeconds || 0}
                />
              </>
            )}
          </div>

          {/* Info bar */}
          <div className={`bg-gray-900 border-t border-gray-800 flex-shrink-0 ${isMobile ? 'p-2' : 'p-4'}`}>
            <div className={`flex flex-wrap items-center justify-between ${isMobile ? 'gap-2' : 'gap-4'}`}>
              <div className="min-w-0 flex-1">
                <h2 className={`font-bold text-white truncate ${isMobile ? 'text-sm' : 'text-lg'}`}>{displayTitle}</h2>
                <div className={`flex items-center mt-1 text-gray-400 ${isMobile ? 'gap-2 text-xs' : 'gap-4 text-sm'}`}>
                  {currentMedia.quality && (
                    <span className="bg-purple-600/80 px-2 py-0.5 rounded text-white text-xs">
                      {currentMedia.quality}
                    </span>
                  )}
                  <span>{formatDuration(currentMedia.durationSeconds)}</span>
                  <span className="flex items-center gap-1">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    {currentMedia.viewCount} views
                  </span>
                  <span className="text-gray-500">
                    {currentIndex + 1} / {playlist.length}
                  </span>
                </div>
              </div>

              <div className={`flex items-center flex-shrink-0 flex-wrap ${isMobile ? 'gap-1' : 'gap-3'}`}>
                {/* Previous/Next buttons */}
                <button
                  onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
                  disabled={currentIndex === 0}
                  className={`rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${isMobile ? 'p-1.5' : 'p-2'}`}
                  title="Previous (Left Arrow)"
                >
                  <svg className={isMobile ? 'w-4 h-4' : 'w-5 h-5'} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <button
                  onClick={() => setCurrentIndex(Math.min(playlist.length - 1, currentIndex + 1))}
                  disabled={currentIndex === playlist.length - 1}
                  className={`rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${isMobile ? 'p-1.5' : 'p-2'}`}
                  title="Next (Right Arrow)"
                >
                  <svg className={isMobile ? 'w-4 h-4' : 'w-5 h-5'} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>

                <ReactionButtons
                  mediaId={currentMedia.id}
                  getCurrentTime={getCurrentTime}
                  compact
                />
                <FinishButton
                  mediaId={currentMedia.id}
                  initialFinishCount={currentMedia.finishCount || 0}
                  watchTimeSeconds={Math.floor(watchTime)}
                  getCurrentTime={getCurrentTime}
                  onNewAchievements={handleNewAchievements}
                  compact
                />
                <UpvoteButton
                  mediaId={currentMedia.id}
                  initialCount={currentMedia.upvoteCount}
                  initialUpvoted={currentMedia.userUpvoted || false}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Playlist (top) + Chat (bottom) - Desktop only */}
        {!isMobile && (
          <div className="w-80 flex flex-col gap-3 flex-shrink-0">
            {/* Playlist Panel - Top */}
            <PlaylistPanel
              playlist={playlist}
              currentIndex={currentIndex}
              onSelect={handleSelectVideo}
            />

            {/* Chat Panel - Bottom */}
            <PlaylistChat
              key={currentMedia.id}
              mediaId={currentMedia.id}
              onRequestLogin={onRequestLogin}
            />
          </div>
        )}

        {/* Mobile: Chat at bottom */}
        {isMobile && (
          <div className="flex-shrink-0 h-64">
            <PlaylistChat
              key={currentMedia.id}
              mediaId={currentMedia.id}
              onRequestLogin={onRequestLogin}
            />
          </div>
        )}
      </div>

      {/* Achievement Toasts */}
      <AchievementToastContainer
        achievements={newAchievements}
        onDismiss={handleDismissAchievement}
      />
      </div>
    </ReactionsProvider>
  );
}
