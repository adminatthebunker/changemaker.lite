import { useState, useEffect, memo } from 'react';
import { useChatBar } from '../../contexts/ChatBarContext';
import { MinimizedChat } from './MinimizedChat';
import { MiniLiveChat } from './MiniLiveChat';
import type { ChatWindow } from '../../types';

interface MiniChatWindowProps {
  window: ChatWindow;
}

export const MiniChatWindow = memo(function MiniChatWindow({ window: chatWindow }: MiniChatWindowProps) {
  const { closeChat, toggleExpand, clearUnread } = useChatBar();
  const [isAnimating, setIsAnimating] = useState(false);

  const { media, isExpanded, mediaId } = chatWindow;

  // Parse display title from filename
  const displayTitle = media.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();

  // Clear unread when expanded
  useEffect(() => {
    if (isExpanded) {
      clearUnread(mediaId);
    }
  }, [isExpanded, mediaId, clearUnread]);

  // Handle animation state for smooth transitions
  useEffect(() => {
    setIsAnimating(true);
    const timer = setTimeout(() => setIsAnimating(false), 300);
    return () => clearTimeout(timer);
  }, [isExpanded]);

  const handleClose = () => {
    closeChat(mediaId);
  };

  const handleToggleExpand = () => {
    toggleExpand(mediaId);
  };

  const thumbnailUrl = media.thumbnailUrl || (media.thumbnailPath ? `/api/public/media/${media.id}/thumbnail` : null);

  // Render both states but hide the inactive one with CSS
  // MiniLiveChat only mounts when expanded to conserve SSE connections
  return (
    <>
      {/* Minimized state - visible when not expanded */}
      <div className={`animate-slideUp ${isExpanded ? 'hidden' : ''}`}>
        <MinimizedChat
          window={chatWindow}
          onExpand={handleToggleExpand}
          onClose={handleClose}
        />
      </div>

      {/* Expanded state - visible when expanded */}
      <div
        className={`
          bg-gray-900 rounded-t-lg border border-purple-700/50 border-b-0 overflow-hidden
          transition-all duration-300 ease-out
          w-80 flex flex-col
          ${isAnimating ? 'animate-slideUp' : ''}
          ${!isExpanded ? 'hidden' : ''}
        `}
        style={{ height: '380px' }}
      >
        {/* Header with thumbnail */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-purple-700/30 bg-purple-900/60 flex-shrink-0">
          {/* Thumbnail */}
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt=""
              className="w-12 h-12 rounded object-cover flex-shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded bg-purple-800/50 flex-shrink-0 flex items-center justify-center">
              <svg className="w-6 h-6 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
          )}
          <h3 className="text-sm font-medium text-white truncate flex-1">
            {displayTitle.slice(0, 20)}{displayTitle.length > 20 ? '...' : ''}
          </h3>
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Minimize button */}
            <button
              onClick={handleToggleExpand}
              className="text-purple-300 hover:text-white transition-colors p-1"
              title="Minimize"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {/* Close button */}
            <button
              onClick={handleClose}
              className="text-purple-300 hover:text-white transition-colors p-1"
              title="Close"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Chat Section - only mounted when expanded to save SSE connections */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {isExpanded && <MiniLiveChat mediaId={mediaId} />}
        </div>
      </div>
    </>
  );
});
