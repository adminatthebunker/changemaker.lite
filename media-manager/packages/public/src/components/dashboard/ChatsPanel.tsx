import { useState } from 'react';
import { useChats } from '../../hooks/useChats';
import { useApi } from '../../hooks/useApi';
import { VideoPlayer } from '../VideoPlayer';
import { formatRelativeTime } from '../../utils/dateFormat';
import type { ChatThread, PublicMedia } from '../../types';

function truncateTitle(title: string, maxLength: number = 30): string {
  if (title.length <= maxLength) return title;
  return title.substring(0, maxLength - 3) + '...';
}

interface ChatThreadCardProps {
  thread: ChatThread;
  onClick: () => void;
}

function ChatThreadCard({ thread, onClick }: ChatThreadCardProps) {
  const hasUnread = thread.unreadCount > 0;

  return (
    <div
      onClick={onClick}
      className={`relative rounded-xl overflow-hidden cursor-pointer transition-all hover:scale-[1.02] hover:shadow-lg ${
        hasUnread
          ? 'ring-2 ring-purple-500 shadow-purple-500/20 shadow-lg'
          : 'ring-1 ring-gray-700 hover:ring-gray-600'
      }`}
    >
      {/* Thumbnail */}
      <div className="aspect-video bg-gray-700 relative">
        {thread.thumbnailPath ? (
          <img
            src={`/api/public/media/${thread.mediaId}/thumbnail`}
            alt=""
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-500">
            <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
        )}

        {/* Overlay gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

        {/* Unread badge */}
        {hasUnread && (
          <div className="absolute top-2 right-2 px-2 py-1 bg-purple-600 text-white text-xs font-bold rounded-full flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            {thread.unreadCount} new
          </div>
        )}

        {/* Time badge */}
        <div className="absolute top-2 left-2 px-2 py-1 bg-black/60 text-gray-300 text-xs rounded">
          {formatRelativeTime(thread.lastActivityAt)}
        </div>

        {/* Chat icon */}
        <div className="absolute bottom-2 right-2 flex items-center gap-1 px-2 py-1 bg-black/60 text-white text-xs rounded">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
          {thread.userCommentCount + thread.totalReplies}
        </div>
      </div>

      {/* Content */}
      <div className="p-3 bg-gray-800">
        <h3 className="text-white text-sm font-medium truncate" title={thread.mediaTitle}>
          {truncateTitle(thread.mediaTitle)}
        </h3>
        <div className="flex items-center gap-2 text-xs text-gray-400 mt-1">
          <span>{thread.userCommentCount} by you</span>
          <span>·</span>
          <span>{thread.totalReplies} {thread.totalReplies === 1 ? 'reply' : 'replies'}</span>
        </div>
      </div>
    </div>
  );
}

export function ChatsPanel() {
  const { get } = useApi();
  const { threads, totalUnread, loading, error, refresh, markAsRead } = useChats();
  const [selectedMedia, setSelectedMedia] = useState<PublicMedia | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);

  const handleOpenThread = async (thread: ChatThread) => {
    setLoadingMedia(true);
    try {
      // Fetch the media details
      const media = await get<PublicMedia>(`/api/public/media/${thread.mediaId}`);
      setSelectedMedia(media);
      // Mark as read
      markAsRead(thread.mediaId);
    } catch (err) {
      console.error('Failed to load media:', err);
    } finally {
      setLoadingMedia(false);
    }
  };

  const handleClosePlayer = () => {
    setSelectedMedia(null);
    // Refresh to update counts
    refresh();
  };

  return (
    <>
      <div className="bg-gray-800 rounded-xl border border-gray-700">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <div className="flex items-center gap-2">
            <span className="text-xl">💬</span>
            <h2 className="text-lg font-bold text-white">Chats</h2>
            {totalUnread > 0 && (
              <span className="px-2 py-0.5 text-xs font-bold bg-purple-600 text-white rounded-full">
                {totalUnread}
              </span>
            )}
          </div>
          <button
            onClick={refresh}
            className="text-gray-400 hover:text-white transition-colors"
            title="Refresh"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-4">
          {loading ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
            </div>
          ) : error ? (
            <div className="text-center py-8">
              <p className="text-red-400 mb-2">{error}</p>
              <button
                onClick={refresh}
                className="text-purple-400 hover:text-purple-300"
              >
                Try again
              </button>
            </div>
          ) : threads.length === 0 ? (
            <div className="text-center py-8">
              <span className="text-4xl mb-2 block">💬</span>
              <p className="text-gray-400">No conversations yet</p>
              <p className="text-gray-500 text-sm mt-1">
                Start commenting on videos to see your chats here
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {threads.map(thread => (
                <ChatThreadCard
                  key={thread.mediaId}
                  thread={thread}
                  onClick={() => handleOpenThread(thread)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Loading overlay */}
      {loadingMedia && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500" />
        </div>
      )}

      {/* Video player modal */}
      {selectedMedia && (
        <VideoPlayer
          media={selectedMedia}
          onClose={handleClosePlayer}
          initialChatOpen={true}
        />
      )}
    </>
  );
}
