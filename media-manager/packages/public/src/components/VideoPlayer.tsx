import { useRef, useEffect, useState } from 'react';
import { useWatchTime } from '../hooks/useWatchTime';
import { useVerticalVideoLayout } from '../hooks/useVerticalVideoLayout';
import { useCast } from '../hooks/useCast';
import { UpvoteButton } from './UpvoteButton';
import { FinishButton } from './dashboard/FinishButton';
import { ReactionButtons } from './ReactionButtons';
import { ProgressBarMarkers } from './ProgressBarMarkers';
import { AchievementToastContainer } from './dashboard/AchievementToast';
import { LiveChat } from './LiveChat';
import { CastButton } from './CastButton';
import { ReportModal } from './ReportModal';
import { useChatBar } from '../contexts/ChatBarContext';
import { useAuth } from '../contexts/AuthContext';
import { ReactionsProvider } from '../contexts/ReactionsContext';
import { PlyrVideoPlayer, PlyrVideoPlayerHandle, VideoDimensions } from './PlyrVideoPlayer';
// Video URLs now use API proxy by ID - no longer need VIDEO_BASE_URL
import type { PublicMedia, UnlockedAchievement } from '../types';

// Helper to determine if video is vertical from orientation or dimensions
function determineIsVertical(
  orientation: 'H' | 'V' | null | undefined,
  detectedDimensions: VideoDimensions | null
): boolean | null {
  // First try metadata orientation
  if (orientation === 'V') return true;
  if (orientation === 'H') return false;
  // Fall back to detected dimensions
  if (detectedDimensions) return detectedDimensions.isVertical;
  // Unknown
  return null;
}

interface VideoPlayerProps {
  media: PublicMedia;
  onClose: () => void;
  onRequestLogin?: () => void;
  initialChatOpen?: boolean;
  initialTime?: number; // seconds to seek to on load
}

export function VideoPlayer({ media, onClose, onRequestLogin, initialChatOpen = false, initialTime }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const plyrRef = useRef<PlyrVideoPlayerHandle>(null);
  const initialTimeSeekDone = useRef(false);
  const { watchTime } = useWatchTime(media.id, videoRef);
  const [newAchievements, setNewAchievements] = useState<UnlockedAchievement[]>([]);
  const [isChatOpen, setIsChatOpen] = useState(initialChatOpen);
  const [showReportModal, setShowReportModal] = useState(false);
  const { openChatOnly } = useChatBar();
  const { isApproved } = useAuth();
  const [detectedDimensions, setDetectedDimensions] = useState<VideoDimensions | null>(null);

  // Use shared layout hook for responsive behavior
  const { isMobile, canShowSideBySide, contentWidth } = useVerticalVideoLayout();

  // Determine if video is vertical (from metadata or detected dimensions)
  const isVertical = determineIsVertical(media.orientation, detectedDimensions);

  // Handle dimension detection callback from video element
  const handleDimensionsDetected = (dimensions: VideoDimensions) => {
    setDetectedDimensions(dimensions);
  };


  // Cast functionality
  const cast = useCast();
  const castStartedRef = useRef(false);

  const handleMinimize = () => {
    // Close inline chat panel with smooth animation
    setIsChatOpen(false);
    // Open chat-only window in the chat bar (video stays playing in modal)
    openChatOnly(media);
  };

  const handleNewAchievements = (achievements: UnlockedAchievement[]) => {
    setNewAchievements(prev => [...achievements, ...prev]);
  };

  const handleDismissAchievement = (id: string) => {
    setNewAchievements(prev => prev.filter(a => a.id !== id));
  };

  const getVideoUrl = (_path: string) => {
    // Use direct nginx URL if available, otherwise fall back to API proxy
    return media.videoUrl || `/api/public/media/${media.id}/video`;
  };

  // Get absolute URL for casting (uses window.location.origin for network-accessible URL)
  const getAbsoluteVideoUrl = (_path: string) => {
    const relativeUrl = media.videoUrl || `/api/public/media/${media.id}/video`;
    return `${window.location.origin}${relativeUrl}`;
  };

  // When cast session connects, load the media
  useEffect(() => {
    if (cast.isConnected && !castStartedRef.current) {
      castStartedRef.current = true;
      // Pause local video and start casting
      plyrRef.current?.pause();
      const currentTime = plyrRef.current?.getCurrentTime() || 0;
      const videoUrl = getAbsoluteVideoUrl(media.path);
      const title = media.filename.replace(/\.[^.]+$/, '').replace(/\[.*?\]/g, '').trim();
      cast.loadMedia(videoUrl, title, undefined, currentTime);
    } else if (!cast.isConnected) {
      castStartedRef.current = false;
    }
  }, [cast.isConnected, cast.loadMedia, media.path, media.filename]);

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

  // Close on escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Parse title from filename
  const displayTitle = media.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();

  return (
    <ReactionsProvider mediaId={media.id}>
      <div
        className={`fixed inset-0 bg-black flex z-50 ${
          isMobile ? 'flex-col overflow-y-auto p-0 m-0' : 'items-center justify-center bg-black/90'
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
      {/* Top right buttons */}
      <div className={`absolute right-4 flex items-center gap-2 z-10 ${isMobile ? 'top-2' : 'top-4'}`}>
        {/* Minimize to chat bar button - only for approved users */}
        {isApproved && (
          <button
            onClick={handleMinimize}
            className="text-gray-400 hover:text-white transition-colors bg-black/50 rounded-full p-1"
            title="Minimize to chat bar"
          >
            <svg className={isMobile ? 'w-6 h-6' : 'w-8 h-8'} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
          </button>
        )}
        {/* Close button */}
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-white transition-colors bg-black/50 rounded-full p-1"
        >
          <svg className={isMobile ? 'w-6 h-6' : 'w-8 h-8'} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Main container with video and chat - side-by-side for vertical when space permits */}
      <div
        className={`flex transition-all duration-300 ease-out ${
          isMobile
            ? 'flex-col w-screen'
            : isVertical && canShowSideBySide
              ? 'flex-row items-start mx-4 gap-4'  /* Side-by-side */
              : isVertical
                ? 'flex-col items-center mx-4 gap-4'  /* Stacked when narrow */
                : 'flex-row items-start mx-4 gap-4'  /* Horizontal unchanged */
        }`}
        style={{
          maxWidth: isMobile
            ? '100vw'
            : isVertical && canShowSideBySide
              ? `${contentWidth - 32}px`  /* Use available content width */
              : isVertical
                ? '600px'  /* Narrow container when stacked */
                : isChatOpen
                  ? '1400px'
                  : '1152px'
        }}
      >
        {/* Video section - natural sizing for vertical side-by-side */}
        <div
          className={`transition-all duration-300 ease-out ${
            isMobile ? 'w-screen' : isVertical && canShowSideBySide ? 'flex-shrink-0' : ''
          }`}
          style={{
            width: isMobile
              ? '100vw'
              : isVertical && canShowSideBySide
                ? 'auto'  /* Natural width based on aspect ratio */
                : isVertical
                  ? '100%'  /* Full width of narrow container */
                  : isChatOpen
                    ? 'calc(100% - 340px)'
                    : '100%'
          }}
        >
          {/* Video - using Plyr for custom controls (no download button) */}
          <div
            className={`${isMobile ? 'w-screen' : 'relative'} ${
              isVertical && !isMobile ? 'max-h-[80vh] mx-auto' : ''
            }`}
            style={isVertical && !isMobile ? { aspectRatio: '9/16' } : undefined}
          >
            <PlyrVideoPlayer
              ref={plyrRef}
              src={getVideoUrl(media.path)}
              autoPlay={!cast.isConnected}
              videoRef={videoRef}
              onDimensionsDetected={handleDimensionsDetected}
              className={`overflow-hidden ${isMobile ? 'w-screen rounded-none' : 'w-full h-full rounded-lg'}`}
            />
            {/* Progress bar reaction markers */}
            <ProgressBarMarkers
              mediaId={media.id}
              durationSeconds={media.durationSeconds || 0}
            />
            {/* Casting overlay */}
            {cast.isConnected && (
              <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center rounded-lg">
                <svg className="w-16 h-16 text-blue-400 mb-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11zm20-7H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" />
                </svg>
                <p className="text-white text-lg font-medium">Casting to {cast.deviceName}</p>
                <p className="text-gray-400 text-sm mt-2">Use your Chromecast remote to control playback</p>
              </div>
            )}
          </div>

          {/* Info bar */}
          <div className={`mt-4 flex flex-wrap items-center justify-between gap-4 ${isMobile ? 'px-3' : ''}`}>
            <div className="min-w-0 flex-1">
              <h2 className={`font-bold text-white truncate ${isMobile ? 'text-base' : 'text-xl'}`}>{displayTitle}</h2>
              <div className="flex items-center gap-4 mt-2 text-sm text-gray-400">
                {media.quality && (
                  <span className="bg-purple-600/80 px-2 py-0.5 rounded text-white text-xs">
                    {media.quality}
                  </span>
                )}
                <span>{formatDuration(media.durationSeconds)}</span>
                <span className="flex items-center gap-1">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                  {media.viewCount} views
                </span>
              </div>
            </div>

            <div className={`flex items-center flex-shrink-0 ${isMobile ? 'gap-2 flex-wrap' : 'gap-3'}`}>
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
              <CastButton
                isAvailable={cast.isAvailable}
                isConnected={cast.isConnected}
                deviceName={cast.deviceName}
                onRequestSession={cast.requestSession}
                onEndSession={cast.endSession}
                className="p-2 rounded-lg bg-gray-800 hover:bg-gray-700 transition-colors"
              />
              <button
                onClick={() => setIsChatOpen(!isChatOpen)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${
                  isChatOpen
                    ? 'bg-purple-600 text-white hover:bg-purple-700'
                    : 'bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white'
                }`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
                {!isMobile && <span>{media.commentCount} Chat</span>}
                {isMobile && <span>{media.commentCount}</span>}
              </button>
              <button
                onClick={() => setShowReportModal(true)}
                className={`flex items-center gap-2 rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-red-400 transition-colors ${isMobile ? 'p-2' : 'px-4 py-2'}`}
                title="Report content"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Live Chat Panel - side-by-side for vertical when space permits */}
        <div
          className={`transition-all duration-300 ${
            isVertical && !isMobile && canShowSideBySide
              ? 'flex-1 min-w-[280px] h-full'  /* Fill remaining space side-by-side */
              : isVertical && !isMobile
                ? 'w-full max-h-[400px] overflow-hidden'  /* Below video when stacked */
                : ''
          }`}
          style={{
            display: isChatOpen ? 'block' : 'none',
          }}
        >
          <LiveChat
            mediaId={media.id}
            isOpen={isChatOpen}
            onRequestLogin={onRequestLogin}
            flexWidth={!!isVertical && canShowSideBySide}
          />
        </div>
      </div>

      {/* Achievement Toasts */}
      <AchievementToastContainer
        achievements={newAchievements}
        onDismiss={handleDismissAchievement}
      />

      {/* Report Modal */}
      <ReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        mediaId={media.id}
        mediaTitle={displayTitle}
      />
      </div>
    </ReactionsProvider>
  );
}
