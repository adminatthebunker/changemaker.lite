import { useState, useEffect, useRef } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { formatTime } from '../utils/dateFormat';
import type { Comment, PaginatedResponse, CommentSafetyStatus } from '../types';

// Map safety category codes to display names
const CATEGORY_NAMES: Record<string, string> = {
  S1: 'Violence',
  S2: 'Sexual',
  S6: 'Self-Harm',
  S8: 'Hate',
  S10: 'Harassment',
  S11: 'Threat',
  S12: 'Profanity',
};

function getSafetyWarning(status?: CommentSafetyStatus, categories?: string[] | null): string | null {
  if (status !== 'flagged') return null;

  const names = (categories || [])
    .map((c) => CATEGORY_NAMES[c] || c)
    .join(', ');

  return names || 'Flagged content';
}

interface PlaylistChatProps {
  mediaId: number;
  onRequestLogin?: () => void;
}

export function PlaylistChat({ mediaId, onRequestLogin }: PlaylistChatProps) {
  const { get, post } = useApi();
  const { user, isApproved } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);

  useEffect(() => {
    if (mediaId) {
      loadComments();
    }
  }, [mediaId]);

  // Mark thread as read when chat is opened (for authenticated users)
  useEffect(() => {
    if (mediaId && user) {
      post(`/api/dashboard/chats/${mediaId}/read`, {}).catch((err) => {
        // Silently fail - this is not critical
        console.debug('Failed to mark thread as read:', err);
      });
    }
  }, [mediaId, user, post]);

  useEffect(() => {
    if (isNearBottom) {
      scrollToBottom();
    }
  }, [comments, isNearBottom]);

  const loadComments = async () => {
    setLoading(true);
    try {
      const response = await get<PaginatedResponse<Comment>>(
        `/api/public/media/${mediaId}/comments`
      );
      // Reverse to show oldest first (chat style)
      setComments(response.data.reverse());
    } catch (err) {
      console.error('Failed to load comments:', err);
    } finally {
      setLoading(false);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleScroll = () => {
    if (!scrollContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    const nearBottom = scrollHeight - scrollTop - clientHeight < 50;
    setIsNearBottom(nearBottom);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || submitting || !isApproved) return;

    setSubmitting(true);
    setError(null);

    try {
      const response = await post<{ comment: Comment }>(
        `/api/public/media/${mediaId}/comments`,
        { content: newComment.trim() }
      );
      setComments([...comments, response.comment]);
      setNewComment('');
      setIsNearBottom(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send');
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const canComment = isApproved;

  return (
    <div className="flex-1 min-h-0 bg-gray-900 rounded-xl flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-800 flex-shrink-0">
        <h3 className="text-sm font-medium text-white flex items-center gap-2">
          <svg className="w-4 h-4 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
          Live Chat
        </h3>
      </div>

      {/* Messages area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-3 py-2 min-h-0"
      >
        {loading ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-500" />
          </div>
        ) : comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <svg className="w-10 h-10 text-gray-700 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <p className="text-gray-500 text-sm">No messages yet</p>
            {canComment && (
              <p className="text-gray-600 text-xs mt-1">Start the conversation!</p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {comments.map((comment) => {
              const warning = getSafetyWarning(comment.safetyStatus, comment.safetyCategories);
              return (
                <div key={comment.id} className="text-sm">
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-gray-600 text-xs">
                      {formatTime(comment.createdAt)}
                    </span>
                    <span className={`font-medium ${comment.username ? 'text-purple-400' : 'text-gray-500'}`}>
                      {comment.username || 'Anonymous'}
                    </span>
                    <span className="text-gray-600">:</span>
                    {warning && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-500/20 text-amber-400 rounded text-xs"
                        title={warning}
                      >
                        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                        {warning}
                      </span>
                    )}
                  </div>
                  <p className={`text-sm break-words pl-0 mt-0.5 ${warning ? 'text-gray-400' : 'text-white'}`}>
                    {comment.content}
                  </p>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Scroll to bottom button */}
      {!isNearBottom && comments.length > 0 && (
        <div className="flex justify-center py-1 border-t border-gray-800/50">
          <button
            onClick={scrollToBottom}
            className="px-3 py-1 bg-purple-600/80 text-white text-xs rounded-full hover:bg-purple-600 transition-colors flex items-center gap-1"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
            New messages
          </button>
        </div>
      )}

      {/* Input area */}
      <div className="border-t border-gray-800 px-3 py-2 flex-shrink-0">
        {canComment ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Send a message..."
              maxLength={124}
              className="flex-1 bg-gray-800 text-white text-sm rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-purple-500"
              disabled={submitting}
            />
            <button
              type="submit"
              disabled={!newComment.trim() || submitting}
              className="p-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              )}
            </button>
          </form>
        ) : user ? (
          <p className="text-gray-500 text-sm text-center py-1">
            Account pending approval
          </p>
        ) : (
          <div className="flex items-center justify-center gap-2 py-1">
            <span className="text-gray-500 text-sm">Sign in to chat</span>
            {onRequestLogin && (
              <button
                onClick={onRequestLogin}
                className="text-purple-400 text-sm hover:text-purple-300 transition-colors"
              >
                Sign In
              </button>
            )}
          </div>
        )}
        {error && (
          <p className="text-red-400 text-xs mt-1">{error}</p>
        )}
      </div>
    </div>
  );
}
