import { useRef, useEffect, useState, useCallback } from 'react';
import { useWatchTime } from '../hooks/useWatchTime';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useVideoStatePreservation } from '../hooks/useVideoStatePreservation';
import { useAuth } from '../contexts/AuthContext';
import { useChatBar } from '../contexts/ChatBarContext';
import { ReactionsProvider } from '../contexts/ReactionsContext';
import { UpvoteButton } from './UpvoteButton';
import { FinishButton } from './dashboard/FinishButton';
import { ReactionButtons } from './ReactionButtons';
import { ProgressBarMarkers } from './ProgressBarMarkers';
import { AchievementToastContainer } from './dashboard/AchievementToast';
import { LiveChat } from './LiveChat';
import { LoginModal } from './LoginModal';
import { RegisterModal } from './RegisterModal';
import { PlyrVideoPlayer, PlyrVideoPlayerHandle, VideoDimensions } from './PlyrVideoPlayer';
// Video URLs now use API proxy by ID - no longer need VIDEO_BASE_URL
import type { PublicMedia, UnlockedAchievement } from '../types';

// Helper to determine if video is vertical from orientation or dimensions
function determineIsVertical(
  orientation: 'H' | 'V' | null | undefined,
  detectedDimensions: VideoDimensions | null
): boolean | null {
  if (orientation === 'V') return true;
  if (orientation === 'H') return false;
  if (detectedDimensions) return detectedDimensions.isVertical;
  return null;
}

interface ExpandedVideoCardProps {
  media: PublicMedia;
  relatedMedia?: PublicMedia[];
  onClose: () => void;
  onSwitchVideo?: (media: PublicMedia) => void;
  onPerformerClick?: (performer: { id: number; name: string }) => void;
  initialTime?: number; // seconds to seek to on load
}

export function ExpandedVideoCard({
  media,
  onClose,
  onPerformerClick,
  initialTime,
}: ExpandedVideoCardProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const plyrRef = useRef<PlyrVideoPlayerHandle>(null);
  const initialTimeSeekDone = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const { watchTime } = useWatchTime(media.id, videoRef);
  const { openChatOnly } = useChatBar();
  const { isApproved } = useAuth();

  // Preserve playback state across unmount/remount
  const { setAsPlaying } = useVideoStatePreservation({
    mediaId: media.id,
    videoRef,
    enabled: true,
  });

  const [newAchievements, setNewAchievements] = useState<UnlockedAchievement[]>([]);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);
  const [isExpanding, setIsExpanding] = useState(true);
  const [videoHeight, setVideoHeight] = useState<number>(0);
  const [isDesktopChatVisible, setIsDesktopChatVisible] = useState(true);
  const [detectedDimensions, setDetectedDimensions] = useState<VideoDimensions | null>(null);
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' && window.innerWidth < 768);

  // Determine if video is vertical (from metadata or detected dimensions)
  const isVertical = determineIsVertical(media.orientation, detectedDimensions);

  // Track window resize for mobile detection
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Handle dimension detection callback from video element
  const handleDimensionsDetected = useCallback((dimensions: VideoDimensions) => {
    setDetectedDimensions(dimensions);
  }, []);

  // Track when video starts playing for state preservation
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlay = () => {
      setAsPlaying();
    };

    video.addEventListener('play', handlePlay);
    return () => video.removeEventListener('play', handlePlay);
  }, [setAsPlaying]);

  // Trigger expand animation after mount
  useEffect(() => {
    // Small delay to let the browser paint the initial state
    const timer = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setIsExpanding(false);
      });
    });
    return () => cancelAnimationFrame(timer);
  }, []);

  // Keyboard shortcuts for video playback
  useKeyboardShortcuts({
    playerRef: plyrRef,
    onClose,
    enabled: true,
  });

  // Scroll the expanded card into view smoothly
  useEffect(() => {
    // Wait for expansion animation to complete (300ms) before scrolling
    const timer = setTimeout(() => {
      if (containerRef.current) {
        const isMobileDevice = window.innerWidth < 768;
        containerRef.current.scrollIntoView({
          behavior: isMobileDevice ? 'instant' : 'smooth',
          block: 'nearest',
        });
      }
    }, 350);

    return () => clearTimeout(timer);
  }, []);

  // Pause video on scroll to prevent flash/restart from virtualizer remounting
  useEffect(() => {
    const handleScroll = () => {
      // Pause video immediately when scroll detected using Plyr API
      const video = videoRef.current;
      if (video && !video.paused && plyrRef.current) {
        plyrRef.current.pause();
      }
    };

    // Listen on window for scroll events (captures virtualizer scroll too)
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, []);

  // Seek to initial time when video is ready
  useEffect(() => {
    if (initialTime === undefined || initialTime <= 0 || initialTimeSeekDone.current) {
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    const handleCanPlay = () => {
      if (!initialTimeSeekDone.current && plyrRef.current) {
        plyrRef.current.setCurrentTime(initialTime);
        initialTimeSeekDone.current = true;
      }
    };

    // If video is already ready, seek immediately
    if (video.readyState >= 3) {
      handleCanPlay();
    } else {
      video.addEventListener('canplay', handleCanPlay, { once: true });
      return () => video.removeEventListener('canplay', handleCanPlay);
    }
  }, [initialTime]);

  // Track video container height for chat sizing
  useEffect(() => {
    const videoContainer = videoContainerRef.current;
    if (!videoContainer) return;

    const updateHeight = () => {
      const height = videoContainer.offsetHeight;
      if (height > 0) {
        setVideoHeight(height);
      }
    };

    // Initial measurement after expansion completes
    const timer = setTimeout(updateHeight, 350);

    // Watch for size changes
    const resizeObserver = new ResizeObserver(updateHeight);
    resizeObserver.observe(videoContainer);

    return () => {
      clearTimeout(timer);
      resizeObserver.disconnect();
    };
  }, [isExpanding]);

  const handleMinimize = useCallback(() => {
    // Hide the desktop chat panel with smooth animation
    setIsDesktopChatVisible(false);
    // Open chat-only window in the chat bar (video stays playing)
    openChatOnly(media);
  }, [media, openChatOnly]);

  const handleNewAchievements = (achievements: UnlockedAchievement[]) => {
    setNewAchievements((prev) => [...achievements, ...prev]);
  };

  const handleDismissAchievement = (id: string) => {
    setNewAchievements((prev) => prev.filter((a) => a.id !== id));
  };

  const getVideoUrl = (_path: string) => {
    // Use direct nginx URL if available, otherwise fall back to API proxy
    return media.videoUrl || `/api/public/media/${media.id}/video`;
  };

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

  const displayTitle = media.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();

  return (
    <ReactionsProvider mediaId={media.id}>
      <>
        {/* Expanded card - full width for horizontal, partial with row-span for vertical */}
        <div
          ref={containerRef}
          className={`bg-gray-900 rounded-xl overflow-hidden transition-all duration-300 ease-out will-change-auto ${
            isExpanding ? 'opacity-0 max-h-0' : 'opacity-100 max-h-[2000px]'
          } ${isVertical && !isMobile ? 'col-span-2 row-span-3' : 'col-span-full'}`}
          style={isVertical && !isMobile ? undefined : { gridColumn: '1 / -1' }}
        >
        <div className="flex flex-col">
          {/* Main content area - side by side for vertical, stacked then row for horizontal */}
          <div className={`flex gap-3 ${
            isVertical && !isMobile ? 'p-3 flex-row h-full' : 'p-2 md:p-4 flex-col md:flex-row gap-4'
          }`}>
            {/* Video section */}
            <div className={`flex flex-col min-w-0 ${
              isVertical && !isMobile ? 'w-[55%] flex-shrink-0' : 'flex-1'
            }`}>
              {/* Video player - using Plyr for custom controls (no download button) */}
              <div
                ref={videoContainerRef}
                className="relative w-full"
                style={isVertical ? { aspectRatio: '9/16' } : undefined}
              >
                <PlyrVideoPlayer
                  ref={plyrRef}
                  key={media.id}
                  src={getVideoUrl(media.path)}
                  autoPlay
                  videoRef={videoRef}
                  onDimensionsDetected={handleDimensionsDetected}
                  className={`overflow-hidden h-full w-full ${
                    isMobile ? '' : 'rounded-lg'
                  } ${
                    !isVertical ? 'aspect-video' : ''
                  }`}
                />
                {/* Progress bar reaction markers */}
                <ProgressBarMarkers
                  mediaId={media.id}
                  durationSeconds={media.durationSeconds || 0}
                />
              </div>

              {/* Mobile reactions row - above title (hidden for vertical desktop) */}
              <div className={`items-center justify-center gap-0.5 mt-1 overflow-x-auto ${
                isVertical && !isMobile ? 'hidden' : 'flex md:hidden'
              }`}>
                <FinishButton
                  mediaId={media.id}
                  initialFinishCount={media.finishCount || 0}
                  watchTimeSeconds={Math.floor(watchTime)}
                  getCurrentTime={() => plyrRef.current?.getCurrentTime() || 0}
                  onNewAchievements={handleNewAchievements}
                  compact
                />
                <ReactionButtons
                  mediaId={media.id}
                  getCurrentTime={() => plyrRef.current?.getCurrentTime() || 0}
                  compact
                />
                <UpvoteButton
                  mediaId={media.id}
                  initialCount={media.upvoteCount}
                  initialUpvoted={media.userUpvoted || false}
                />
              </div>

              {/* Compact info bar below video */}
              <div className={`mt-2 flex items-center ${isVertical && !isMobile ? 'gap-1' : 'gap-2'}`}>
                {/* Close button */}
                <button
                  onClick={onClose}
                  className="p-1.5 md:p-1 text-gray-400 hover:text-white transition-colors flex-shrink-0 touch-manipulation"
                  title="Close"
                >
                  <svg className={`${isVertical && !isMobile ? 'w-4 h-4' : 'w-5 h-5'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>

                {/* Video info - shown inline for vertical */}
                {isVertical && !isMobile ? (
                  <>
                    {media.quality && (
                      <span className="bg-purple-600/80 px-1 py-0.5 rounded text-white text-xs">
                        {media.quality}
                      </span>
                    )}
                    <span className="text-xs text-gray-400">{formatDuration(media.durationSeconds)}</span>
                    <span className="text-xs text-gray-400 flex items-center gap-0.5">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      {media.viewCount}
                    </span>
                    {/* Performer avatars (vertical compact) */}
                    {media.performers && media.performers.length > 0 && (
                      <div className="flex items-center gap-0.5 ml-1">
                        {media.performers.slice(0, 2).map((p) => (
                          <button
                            key={p.id}
                            onClick={() => onPerformerClick?.({ id: p.id, name: p.name })}
                            className="w-5 h-5 rounded-full border border-gray-600 overflow-hidden flex-shrink-0 cursor-pointer hover:ring-2 hover:ring-purple-400 transition-shadow"
                            title={p.name}
                          >
                            {p.profileImageUrl ? (
                              <img
                                src={p.profileImageUrl}
                                alt={p.name}
                                className="w-full h-full object-cover"
                                loading="lazy"
                                onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }}
                              />
                            ) : null}
                            <div className={`w-full h-full bg-purple-600/50 flex items-center justify-center text-white text-[9px] font-medium ${p.profileImageUrl ? 'hidden' : ''}`}>
                              {p.name.charAt(0).toUpperCase()}
                            </div>
                          </button>
                        ))}
                        {media.performers.length > 2 && (
                          <span className="text-[9px] text-gray-400">+{media.performers.length - 2}</span>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  /* Title and performers - takes all available space (horizontal only) */
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <h2 className="text-xs md:text-sm font-medium text-white truncate">{displayTitle}</h2>
                    {media.performers && media.performers.length > 0 && (
                      <div className="flex items-center gap-1 flex-shrink-0">
                        {media.performers.slice(0, 3).map((p) => (
                          <button
                            key={p.id}
                            onClick={() => onPerformerClick?.({ id: p.id, name: p.name })}
                            className="flex items-center gap-1 cursor-pointer hover:opacity-80 transition-opacity"
                            title={p.name}
                          >
                            <div className="w-6 h-6 rounded-full border border-gray-600 overflow-hidden flex-shrink-0 hover:ring-2 hover:ring-purple-400 transition-shadow">
                              {p.profileImageUrl ? (
                                <img
                                  src={p.profileImageUrl}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }}
                                />
                              ) : null}
                              <div className={`w-full h-full bg-purple-600/50 flex items-center justify-center text-white text-[10px] font-medium ${p.profileImageUrl ? 'hidden' : ''}`}>
                                {p.name.charAt(0).toUpperCase()}
                              </div>
                            </div>
                            <span className="hidden lg:inline text-xs text-gray-400 max-w-[80px] truncate">{p.name}</span>
                          </button>
                        ))}
                        {media.performers.length > 3 && (
                          <span className="text-xs text-gray-400">+{media.performers.length - 3}</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Right side: Video info + Reactions (horizontal desktop only) */}
                <div className={`items-center gap-2 flex-shrink-0 ${
                  isVertical && !isMobile ? 'hidden' : 'hidden md:flex'
                }`}>
                  {/* Video info */}
                  {media.quality && (
                    <span className="bg-purple-600/80 px-1.5 py-0.5 rounded text-white text-xs">
                      {media.quality}
                    </span>
                  )}
                  <span className="text-xs text-gray-400">{formatDuration(media.durationSeconds)}</span>
                  <span className="text-xs text-gray-400 flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    {media.viewCount}
                  </span>

                  {/* Separator */}
                  <span className="text-gray-600">|</span>

                  {/* Action buttons */}
                  <FinishButton
                    mediaId={media.id}
                    initialFinishCount={media.finishCount || 0}
                    watchTimeSeconds={Math.floor(watchTime)}
                    getCurrentTime={() => plyrRef.current?.getCurrentTime() || 0}
                    onNewAchievements={handleNewAchievements}
                    compact
                  />
                  <ReactionButtons
                    mediaId={media.id}
                    getCurrentTime={() => plyrRef.current?.getCurrentTime() || 0}
                    compact
                  />
                  <UpvoteButton
                    mediaId={media.id}
                    initialCount={media.upvoteCount}
                    initialUpvoted={media.userUpvoted || false}
                  />
                </div>

                {/* Mobile chat toggle (hidden for vertical desktop) */}
                <button
                  onClick={() => setIsMobileChatOpen(!isMobileChatOpen)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-colors w-fit touch-manipulation ${
                    isVertical && !isMobile ? 'hidden' : 'md:hidden'
                  } ${
                    isMobileChatOpen
                      ? 'bg-purple-600 text-white'
                      : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                  }`}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                    />
                  </svg>
                  {media.commentCount}
                </button>
              </div>

              {/* Reactions row for vertical videos */}
              {isVertical && !isMobile && (
                <div className="flex items-center justify-center gap-1 mt-2 flex-wrap">
                  <FinishButton
                    mediaId={media.id}
                    initialFinishCount={media.finishCount || 0}
                    watchTimeSeconds={Math.floor(watchTime)}
                    getCurrentTime={() => plyrRef.current?.getCurrentTime() || 0}
                    onNewAchievements={handleNewAchievements}
                    compact
                  />
                  <ReactionButtons
                    mediaId={media.id}
                    getCurrentTime={() => plyrRef.current?.getCurrentTime() || 0}
                    compact
                  />
                  <UpvoteButton
                    mediaId={media.id}
                    initialCount={media.upvoteCount}
                    initialUpvoted={media.userUpvoted || false}
                  />
                </div>
              )}

              {/* Mobile chat (collapsible) */}
              {isMobileChatOpen && (
                <div className="md:hidden mt-4">
                  <div className="bg-gray-800 rounded-lg border border-gray-700 h-[250px]">
                    <LiveChat
                      mediaId={media.id}
                      isOpen={true}
                      onRequestLogin={() => setShowLoginModal(true)}
                    />
                  </div>
                  {/* Mobile minimize button */}
                  {isApproved && (
                    <button
                      onClick={handleMinimize}
                      className="mt-2 w-full flex items-center justify-center gap-2 px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors font-medium"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19 14l-7 7m0 0l-7-7m7 7V3"
                        />
                      </svg>
                      Minimize to Chat Bar
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Right panel - side by side for vertical, below for horizontal on mobile */}
            <div
              className={`flex-col transition-all duration-300 ease-out ${
                isVertical && !isMobile
                  ? `flex w-[45%] ${isDesktopChatVisible ? 'opacity-100' : 'w-0 opacity-0 overflow-hidden'}`
                  : `hidden md:flex flex-shrink-0 ${isDesktopChatVisible ? 'w-80 opacity-100' : 'w-0 opacity-0 overflow-hidden'}`
              }`}
            >
              {/* Chat section - matches video height for vertical, fixed for horizontal */}
              <div
                className="min-h-0 overflow-hidden flex-1 bg-gray-800 rounded-lg border border-gray-700"
                style={{
                  height: isVertical && !isMobile
                    ? videoHeight > 0 ? `${videoHeight}px` : 'auto'
                    : videoHeight > 0 ? `${videoHeight}px` : '400px',
                  maxHeight: isVertical && !isMobile
                    ? videoHeight > 0 ? `${videoHeight}px` : 'none'
                    : videoHeight > 0 ? `${videoHeight}px` : '400px'
                }}
              >
                <LiveChat
                  mediaId={media.id}
                  isOpen={true}
                  onRequestLogin={() => setShowLoginModal(true)}
                  flexWidth={!!isVertical && !isMobile}
                />
              </div>

              {/* Minimize to chat bar button - aligned with info bar below */}
              {isApproved && (
                <button
                  onClick={handleMinimize}
                  className="mt-2 w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-sm transition-colors"
                  title="Minimize to chat bar"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 14l-7 7m0 0l-7-7m7 7V3"
                    />
                  </svg>
                  Minimize to Chat Bar
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Achievement Toasts */}
      <AchievementToastContainer
        achievements={newAchievements}
        onDismiss={handleDismissAchievement}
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
      </>
    </ReactionsProvider>
  );
}
