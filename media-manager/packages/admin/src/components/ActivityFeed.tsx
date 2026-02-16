import { useEffect, useRef, useState } from 'react';
import { useActivityFeed, ActivityEvent } from '../hooks/useActivityFeed';

function formatTimeAgo(timestamp: string): string {
  const seconds = Math.floor((Date.now() - new Date(timestamp).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function truncateTitle(title: string, maxLength = 20): string {
  // Remove file extension and metadata brackets
  const cleaned = title
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();
  return cleaned.length > maxLength ? cleaned.substring(0, maxLength) + '...' : cleaned;
}

function ChatIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M4.804 21.644A6.707 6.707 0 006 21.75a6.721 6.721 0 003.583-1.029c.774.182 1.584.279 2.417.279 5.322 0 9.75-3.97 9.75-9 0-5.03-4.428-9-9.75-9s-9.75 3.97-9.75 9c0 2.409 1.025 4.587 2.674 6.192.232.226.277.428.254.543a3.73 3.73 0 01-.814 1.686.75.75 0 00.44 1.223zM8.25 10.875a1.125 1.125 0 100 2.25 1.125 1.125 0 000-2.25zM10.875 12a1.125 1.125 0 112.25 0 1.125 1.125 0 01-2.25 0zm4.875-1.125a1.125 1.125 0 100 2.25 1.125 1.125 0 000-2.25z" clipRule="evenodd" />
    </svg>
  );
}

function EyeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path d="M12 15a3 3 0 100-6 3 3 0 000 6z" />
      <path fillRule="evenodd" d="M1.323 11.447C2.811 6.976 7.028 3.75 12.001 3.75c4.97 0 9.185 3.223 10.675 7.69.12.362.12.752 0 1.113-1.487 4.471-5.705 7.697-10.677 7.697-4.97 0-9.186-3.223-10.675-7.69a1.762 1.762 0 010-1.113zM17.25 12a5.25 5.25 0 11-10.5 0 5.25 5.25 0 0110.5 0z" clipRule="evenodd" />
    </svg>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M12 3.75a.75.75 0 01.75.75v6.75h6.75a.75.75 0 010 1.5h-6.75v6.75a.75.75 0 01-1.5 0v-6.75H4.5a.75.75 0 010-1.5h6.75V4.5a.75.75 0 01.75-.75z" clipRule="evenodd" />
    </svg>
  );
}

function ActivityFeedItem({ event, isNew }: { event: ActivityEvent; isNew?: boolean }) {
  const timeAgo = formatTimeAgo(event.timestamp);

  const handleTitleClick = () => {
    if (event.category) {
      // Open in public gallery (new tab) since admin doesn't have video playback
      const publicUrl = `${window.location.protocol}//${window.location.hostname}:3080/${event.category}?openVideo=${event.mediaId}`;
      window.open(publicUrl, '_blank');
    }
  };

  const getIcon = () => {
    switch (event.type) {
      case 'finish':
        return <span className="text-[10px]">💦</span>;
      case 'comment':
        return <ChatIcon className="w-3 h-3 text-blue-400" />;
      case 'view':
        return <EyeIcon className="w-3 h-3 text-gray-400" />;
      case 'new_media':
        return <PlusIcon className="w-3 h-3 text-green-400" />;
      case 'reaction':
        return <span className="text-[10px]">{event.reactionEmoji || '👍'}</span>;
    }
  };

  const renderVideoButton = () => {
    if (!event.category) {
      return <span className="text-gray-300">{truncateTitle(event.mediaTitle)}</span>;
    }
    return (
      <button
        onClick={handleTitleClick}
        className="inline-flex items-center gap-0.5 text-purple-300 bg-purple-900/40 hover:bg-purple-700/60 px-1.5 py-0.5 rounded-full text-[9px] font-medium transition-colors border border-purple-700/50 hover:border-purple-500/70"
      >
        <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
        {truncateTitle(event.mediaTitle)}
      </button>
    );
  };

  const getMessage = () => {
    switch (event.type) {
      case 'finish':
        return (
          <>
            <span className="text-purple-400 font-medium">{event.username}</span>
            <span className="text-gray-500"> finished to </span>
            {renderVideoButton()}
          </>
        );
      case 'comment':
        return (
          <>
            <span className="text-purple-400 font-medium">{event.username}</span>
            <span className="text-gray-500"> commented on </span>
            {renderVideoButton()}
          </>
        );
      case 'view':
        return (
          <>
            <span className="text-purple-400 font-medium">{event.username}</span>
            <span className="text-gray-500"> watched </span>
            {renderVideoButton()}
          </>
        );
      case 'new_media':
        return (
          <>
            <span className="text-gray-500">New </span>
            <span className="text-green-400">{event.category}</span>
            <span className="text-gray-500"> added</span>
          </>
        );
      case 'reaction':
        return (
          <>
            <span className="text-purple-400 font-medium">{event.username}</span>
            <span className="text-gray-500"> reacted to </span>
            {renderVideoButton()}
            {event.formattedTime && (
              <span className="text-gray-600"> at {event.formattedTime}</span>
            )}
          </>
        );
    }
  };

  return (
    <div
      className={`flex items-start gap-1.5 text-[10px] py-1 ${isNew ? 'animate-slideDown' : ''}`}
      style={isNew ? {
        animation: 'slideDown 0.3s ease-out forwards',
      } : undefined}
    >
      <span className="flex-shrink-0 mt-0.5 text-[10px]">{getIcon()}</span>
      <div className="flex-1 min-w-0">
        <p className="leading-tight">{getMessage()}</p>
        <p className="text-gray-600 text-[9px]">{timeAgo}</p>
      </div>
    </div>
  );
}

export function ActivityFeed() {
  const { events, isConnected } = useActivityFeed();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [newEventIds, setNewEventIds] = useState<Set<string>>(new Set());
  const isInitialLoadRef = useRef(true);

  // Track new events for animation
  useEffect(() => {
    if (events.length === 0) return;

    // Skip animation for initial load
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }

    // Mark the first event as new (most recent)
    const newestEventId = `${events[0].timestamp}-${events[0].mediaId}`;
    setNewEventIds(new Set([newestEventId]));

    // Clear the "new" status after animation completes
    const timer = setTimeout(() => {
      setNewEventIds(new Set());
    }, 400);

    return () => clearTimeout(timer);
  }, [events]);

  // Auto-scroll to top when new events arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [events]);

  return (
    <div className="border-t border-gray-800 mt-auto pt-2 px-3">
      <style>{`
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-20px);
            max-height: 0;
          }
          to {
            opacity: 1;
            transform: translateY(0);
            max-height: 60px;
          }
        }
      `}</style>
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">
          Activity
        </h3>
        <span
          className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`}
          title={isConnected ? 'Connected' : 'Disconnected'}
        />
      </div>

      <div
        ref={scrollRef}
        className="space-y-0 max-h-32 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
      >
        {events.length === 0 ? (
          <p className="text-gray-600 text-[10px] text-center py-2">
            No recent activity
          </p>
        ) : (
          events.map((event, index) => {
            const eventId = `${event.timestamp}-${event.mediaId}`;
            return (
              <ActivityFeedItem
                key={`${eventId}-${index}`}
                event={event}
                isNew={newEventIds.has(eventId)}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
