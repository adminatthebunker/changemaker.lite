import { useRef, useEffect, useState, useCallback } from 'react';
import { useExpandedVideo } from '../contexts/ExpandedVideoContext';
import { useWatchTime } from '../hooks/useWatchTime';
import { useVerticalVideoLayout } from '../hooks/useVerticalVideoLayout';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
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
import { ReportModal } from './ReportModal';
import { ShareModal } from './ShareModal';
import { SocialShareModal } from './SocialShareModal';
import { PlyrVideoPlayer, PlyrVideoPlayerHandle, VideoDimensions } from './PlyrVideoPlayer';
// Video URLs now use API proxy by ID - no longer need VIDEO_BASE_URL
import type { UnlockedAchievement } from '../types';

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

// Sidebar width in pixels (matches Tailwind w-64 = 16rem = 256px)
const SIDEBAR_WIDTH = 256;

export function ExpandedVideoView() {
  const { state, collapseVideo, setAnimationComplete } = useExpandedVideo();
  const { media, sourceRect, isExpanded, isAnimating } = state;

  const videoRef = useRef<HTMLVideoElement>(null);
  const plyrRef = useRef<PlyrVideoPlayerHandle>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const { watchTime } = useWatchTime(media?.id ?? null, videoRef);
  const { openChatOnly } = useChatBar();
  const { isApproved } = useAuth();

  const [newAchievements, setNewAchievements] = useState<UnlockedAchievement[]>([]);
  const [showContent, setShowContent] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showSocialShareModal, setShowSocialShareModal] = useState(false);
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);
  const [isDesktopChatVisible, setIsDesktopChatVisible] = useState(true);
  const [animationPhase, setAnimationPhase] = useState<'initial' | 'expanding' | 'expanded' | 'collapsing'>('initial');
  const [videoHeight, setVideoHeight] = useState<number>(0);
  const [detectedDimensions, setDetectedDimensions] = useState<VideoDimensions | null>(null);

  // Use shared layout hook for responsive behavior
  const { isMobile, canShowSideBySide } = useVerticalVideoLayout();

  // Determine if video is vertical (from metadata or detected dimensions)
  const isVertical = media ? determineIsVertical(media.orientation, detectedDimensions) : null;

  // Handle dimension detection callback from video element
  const handleDimensionsDetected = useCallback((dimensions: VideoDimensions) => {
    setDetectedDimensions(dimensions);
  }, []);


  // Handle expand animation: start at card position, then expand
  // Uses position: fixed so viewport coordinates work directly - no scroll offset needed
  useEffect(() => {
    if (isExpanded && isAnimating && sourceRect) {
      // Phase 1: Render at card position (no transition)
      setAnimationPhase('initial');
      setShowContent(false);

      // Phase 2: Trigger expand animation after browser paints initial state
      const expandTimer = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setAnimationPhase('expanding');
        });
      });

      // Phase 3: Show content after animation completes
      const contentTimer = setTimeout(() => {
        setShowContent(true);
        setAnimationPhase('expanded');
        setAnimationComplete();
      }, 400); // Match transition duration + buffer

      return () => {
        cancelAnimationFrame(expandTimer);
        clearTimeout(contentTimer);
      };
    }
  }, [isExpanded, isAnimating, sourceRect, setAnimationComplete]);

  // Handle collapse animation: animate back to card position
  useEffect(() => {
    if (!isExpanded && animationPhase === 'expanded') {
      // Start collapse animation
      setShowContent(false);
      setAnimationPhase('collapsing');
    }
  }, [isExpanded, animationPhase]);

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

    // Initial measurement
    updateHeight();

    // Watch for size changes
    const resizeObserver = new ResizeObserver(updateHeight);
    resizeObserver.observe(videoContainer);

    return () => resizeObserver.disconnect();
  }, [showContent]);

  // Keyboard shortcuts for video playback
  useKeyboardShortcuts({
    playerRef: plyrRef,
    onClose: collapseVideo,
    enabled: !!media,
  });

  const handleMinimize = useCallback(() => {
    if (media) {
      // Hide the desktop chat panel with smooth animation
      setIsDesktopChatVisible(false);
      // Open chat-only window in the chat bar (video stays playing)
      openChatOnly(media);
    }
  }, [media, openChatOnly]);

  const handleDownload = useCallback(() => {
    if (!media) return;
    const url = getVideoUrl(media.path);
    const link = document.createElement('a');
    link.href = url;
    link.download = media.filename;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [media]);

  const handleNewAchievements = (achievements: UnlockedAchievement[]) => {
    setNewAchievements((prev) => [...achievements, ...prev]);
  };

  const handleDismissAchievement = (id: string) => {
    setNewAchievements((prev) => prev.filter((a) => a.id !== id));
  };

  const getVideoUrl = (_path: string) => {
    if (!media) return '';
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

  // Don't render if no media
  if (!media) return null;

  const displayTitle = media.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();

  // Calculate animation styles based on animation phase
  // Uses position: fixed so sourceRect viewport coordinates work directly
  const getContainerStyle = (): React.CSSProperties => {
    // iOS-style spring curve for smooth "grow" effect
    const baseTransition = 'all 0.35s cubic-bezier(0.32, 0.72, 0, 1)';

    // Determine if sidebar is visible (desktop only, md breakpoint = 768px)
    const sidebarOffset = isMobile ? 0 : SIDEBAR_WIDTH;

    // No source rect - just use full size (fallback)
    if (!sourceRect) {
      return {
        position: 'fixed',
        top: 0,
        left: sidebarOffset,
        right: 0,
        bottom: 0,
        transition: baseTransition,
      };
    }

    // Initial phase - position exactly at card location (no transition)
    if (animationPhase === 'initial') {
      return {
        position: 'fixed',
        top: sourceRect.top,
        left: sourceRect.left,
        width: sourceRect.width,
        height: sourceRect.height,
        transition: 'none',
      };
    }

    // Expanding or expanded - fill main content area (to the right of sidebar)
    if (animationPhase === 'expanding' || animationPhase === 'expanded') {
      return {
        position: 'fixed',
        top: 0,
        left: sidebarOffset,
        right: 0,
        bottom: 0,
        transition: baseTransition,
      };
    }

    // Collapsing - animate back to card position
    if (animationPhase === 'collapsing') {
      return {
        position: 'fixed',
        top: sourceRect.top,
        left: sourceRect.left,
        width: sourceRect.width,
        height: sourceRect.height,
        transition: baseTransition,
      };
    }

    // Default fallback
    return {
      position: 'fixed',
      top: 0,
      left: sidebarOffset,
      right: 0,
      bottom: 0,
    };
  };

  return (
    <ReactionsProvider mediaId={media.id}>
      <>
        {/* Main expanded container */}
        <div
          ref={containerRef}
          style={getContainerStyle()}
          className={`bg-gray-950 z-40 overflow-hidden transition-opacity duration-200 ${
            isMobile ? '' : 'rounded-lg'
          } ${
            animationPhase === 'collapsing' ? 'opacity-0' : animationPhase === 'initial' ? 'opacity-90' : 'opacity-100'
          }`}
        >
        {/* Content - fades in after expansion */}
        <div
          className={`h-full flex flex-col transition-opacity duration-200 ${
            showContent ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {/* Header bar */}
          <div className={`flex items-center justify-between py-3 border-b border-gray-800 flex-shrink-0 ${isMobile ? 'px-3' : 'px-4'}`}>
            {/* Back button and title */}
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <button
                onClick={collapseVideo}
                className="p-1 text-gray-400 hover:text-white transition-colors flex-shrink-0"
                title="Back to grid"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10 19l-7-7m0 0l7-7m-7 7h18"
                  />
                </svg>
              </button>
              <h2 className="text-lg font-semibold text-white truncate">{displayTitle}</h2>
              {/* Performer avatars */}
              {media.performers && media.performers.length > 0 && (
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {media.performers.slice(0, 4).map((p) => (
                    <button
                      key={p.id}
                      className="flex items-center gap-1 cursor-pointer hover:opacity-80 transition-opacity"
                      title={p.name}
                    >
                      <div className="w-7 h-7 rounded-full border border-gray-600 overflow-hidden flex-shrink-0 hover:ring-2 hover:ring-purple-400 transition-shadow">
                        {p.profileImageUrl ? (
                          <img
                            src={p.profileImageUrl}
                            alt={p.name}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }}
                          />
                        ) : null}
                        <div className={`w-full h-full bg-purple-600/50 flex items-center justify-center text-white text-xs font-medium ${p.profileImageUrl ? 'hidden' : ''}`}>
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                      </div>
                      <span className="hidden md:inline text-sm text-gray-400 max-w-[100px] truncate">{p.name}</span>
                    </button>
                  ))}
                  {media.performers.length > 4 && (
                    <span className="text-sm text-gray-400">+{media.performers.length - 4}</span>
                  )}
                </div>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2 flex-shrink-0">
              {/* Minimize to chat bar - only for approved users */}
              {isApproved && (
                <button
                  onClick={handleMinimize}
                  className="p-2 text-gray-400 hover:text-white transition-colors"
                  title="Minimize to chat bar"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 14l-7 7m0 0l-7-7m7 7V3"
                    />
                  </svg>
                </button>
              )}
              {/* Close button */}
              <button
                onClick={collapseVideo}
                className="p-2 text-gray-400 hover:text-white transition-colors"
                title="Close"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
          </div>

          {/* Main content area */}
          <div className={`flex-1 flex gap-4 overflow-hidden ${
            isMobile
              ? 'p-0 flex-col'
              : isVertical && canShowSideBySide
                ? 'p-4 flex-row'  /* Side-by-side for vertical when enough space */
                : isVertical
                  ? 'p-4 flex-col items-center'  /* Stacked when not enough space */
                  : 'p-4 md:flex-row'  /* Horizontal videos unchanged */
          }`}>
            {/* Video section - left side for side-by-side, top when stacked */}
            <div className={`flex flex-col min-w-0 ${
              isVertical && !isMobile
                ? canShowSideBySide
                  ? 'flex-shrink-0'  /* Don't grow/shrink, let chat fill space */
                  : 'items-center w-full'  /* Center when stacked */
                : 'flex-1'
            }`}>
              {/* Video player - using Plyr for custom controls (no download button) */}
              <div
                ref={videoContainerRef}
                className={`relative ${
                  isVertical
                    ? isMobile ? 'w-full' : 'max-h-[75vh]'
                    : 'w-full'
                }`}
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

              {/* Info bar below video */}
              <div className={`mt-3 flex flex-wrap items-center justify-between gap-3 ${isMobile ? 'px-3' : ''}`}>
                <div className="flex items-center gap-3 text-sm text-gray-400">
                  {media.quality && (
                    <span className="bg-purple-600/80 px-2 py-0.5 rounded text-white text-xs">
                      {media.quality}
                    </span>
                  )}
                  <span>{formatDuration(media.durationSeconds)}</span>
                  <span className="flex items-center gap-1">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
                    {media.viewCount} views
                  </span>
                </div>

                {/* Mobile chat toggle - only visible on mobile */}
                <button
                  onClick={() => setIsMobileChatOpen(!isMobileChatOpen)}
                  className={`md:hidden flex items-center gap-2 px-3 py-1.5 rounded-lg transition-colors ${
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

              {/* Mobile chat (collapsible) */}
              {isMobileChatOpen && (
                <div className={`md:hidden mt-4 flex-1 min-h-[300px] ${isMobile ? 'px-3' : ''}`}>
                  <div className="bg-gray-900 rounded-lg border border-gray-800 h-full">
                    <LiveChat
                      mediaId={media.id}
                      isOpen={true}
                      onRequestLogin={() => setShowLoginModal(true)}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Right panel - desktop only, animates when chat is minimized */}
            <div
              className={`flex-col gap-3 overflow-hidden transition-all duration-300 ease-out ${
                isVertical && !isMobile
                  ? canShowSideBySide
                    ? `flex flex-1 min-w-[280px] ${isDesktopChatVisible ? 'opacity-100' : 'w-0 min-w-0 opacity-0'}`
                    : `flex w-full max-w-[600px] ${isDesktopChatVisible ? 'opacity-100' : 'h-0 opacity-0'}`
                  : `hidden md:flex flex-shrink-0 ${isDesktopChatVisible ? 'w-80 opacity-100' : 'w-0 opacity-0'}`
              }`}
            >
              {/* Chat section - matches video height for side-by-side, fixed for stacked */}
              <div
                className="flex flex-col overflow-hidden"
                style={{
                  height: isVertical && !isMobile && canShowSideBySide
                    ? videoHeight > 0 ? `${videoHeight}px` : 'auto'  /* Match video height */
                    : isVertical && !isMobile
                      ? '400px'  /* Fixed height when stacked */
                      : videoHeight > 0 ? `${videoHeight}px` : 'auto'
                }}
              >
                <h3 className="text-sm font-medium text-gray-300 mb-2 px-1 flex items-center gap-2 flex-shrink-0">
                  <svg className="w-4 h-4 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                    />
                  </svg>
                  Chat ({media.commentCount})
                </h3>
                <div className="flex-1 min-h-0">
                  <LiveChat
                    mediaId={media.id}
                    isOpen={true}
                    onRequestLogin={() => setShowLoginModal(true)}
                    flexWidth={!!isVertical && canShowSideBySide}
                  />
                </div>
              </div>

              {/* Action buttons below chat */}
              <div className="flex flex-wrap items-center gap-2 pt-2">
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
                {/* Download button - approved users only */}
                {isApproved && (
                  <button
                    onClick={handleDownload}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 transition-colors"
                    title="Download video"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Download
                  </button>
                )}
                {/* Share button - available to all users */}
                <button
                  onClick={() => setShowSocialShareModal(true)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-purple-400 transition-colors"
                  title="Share"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                  </svg>
                  Share
                </button>
                {/* Report button */}
                <button
                  onClick={() => setShowReportModal(true)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-red-400 transition-colors"
                  title="Report content"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9" />
                  </svg>
                  Report
                </button>
              </div>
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

      {/* Report modal */}
      {media && (
        <ReportModal
          isOpen={showReportModal}
          onClose={() => setShowReportModal(false)}
          mediaId={media.id}
          mediaTitle={displayTitle}
        />
      )}

      {/* Share modal (for friend sharing) */}
      {media && (
        <ShareModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          media={media}
        />
      )}

      {/* Social share modal */}
      {media && (
        <SocialShareModal
          isOpen={showSocialShareModal}
          onClose={() => setShowSocialShareModal(false)}
          media={media}
          onShareWithFriend={isApproved ? () => setShowShareModal(true) : undefined}
        />
      )}
      </>
    </ReactionsProvider>
  );
}
