import { useState, useEffect } from 'react';
import type { ChatWindow } from '../../types';

interface MinimizedChatProps {
  window: ChatWindow;
  onExpand: () => void;
  onClose: () => void;
}

export function MinimizedChat({ window: chatWindow, onExpand, onClose }: MinimizedChatProps) {
  const { media, unreadCount } = chatWindow;
  const [isMobile, setIsMobile] = useState(typeof globalThis.window !== 'undefined' && globalThis.window.innerWidth < 768);

  // Track window resize for mobile detection
  useEffect(() => {
    const handleResize = () => setIsMobile(globalThis.window.innerWidth < 768);
    globalThis.window.addEventListener('resize', handleResize);
    return () => globalThis.window.removeEventListener('resize', handleResize);
  }, []);

  // Parse display title from filename
  const displayTitle = media.filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim()
    .slice(0, 30);

  const thumbnailUrl = media.thumbnailUrl || (media.thumbnailPath ? `/api/public/media/${media.id}/thumbnail` : null);

  // Mobile: Square thumbnail only
  if (isMobile) {
    return (
      <button
        onClick={onExpand}
        className="relative w-12 h-12 rounded-lg overflow-hidden bg-purple-900/60 border border-purple-700/50 hover:bg-purple-800/60 transition-all duration-300 ease-out group"
      >
        {/* Thumbnail */}
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt=""
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-purple-800/50 flex items-center justify-center">
            <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
        )}

        {/* Unread badge */}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-purple-500 text-white text-[10px] px-1 py-0.5 rounded-full min-w-[16px] text-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}

        {/* Close button - overlaid on corner */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="absolute top-0 right-0 bg-black/60 text-white p-0.5 rounded-bl opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </button>
    );
  }

  // Desktop: Original bar layout
  return (
    <button
      onClick={onExpand}
      className="flex items-center gap-2 bg-purple-900/60 border border-purple-700/50 rounded-t-lg px-3 py-2 hover:bg-purple-800/60 transition-all duration-300 ease-out min-w-[200px] max-w-[280px] group"
    >
      {/* Thumbnail */}
      {thumbnailUrl ? (
        <img
          src={thumbnailUrl}
          alt=""
          className="w-8 h-8 rounded object-cover flex-shrink-0"
        />
      ) : (
        <div className="w-8 h-8 rounded bg-purple-800/50 flex-shrink-0 flex items-center justify-center">
          <svg className="w-4 h-4 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
        </div>
      )}

      {/* Title */}
      <span className="text-white text-sm truncate flex-1 text-left">
        {displayTitle}
      </span>

      {/* Unread badge */}
      {unreadCount > 0 && (
        <span className="bg-purple-500 text-white text-xs px-1.5 py-0.5 rounded-full min-w-[20px] text-center flex-shrink-0">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}

      {/* Close button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="text-purple-300 hover:text-white transition-colors p-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </button>
  );
}
