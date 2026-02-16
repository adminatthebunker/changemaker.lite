import { useState, useEffect, useRef, useMemo } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { formatTime } from '../utils/dateFormat';
import type { Comment, PaginatedResponse, CommentSafetyStatus, CommentModerationStatus, VideoReaction, ChatReactionsResponse } from '../types';

// Limits to prevent unbounded array growth
const MAX_COMMENTS = 200;
const MAX_REACTIONS = 500;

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

interface LiveChatProps {
  mediaId: number;
  isOpen: boolean;
  onRequestLogin?: () => void;
  flexWidth?: boolean;  // When true, chat fills available parent container space
}

// Union type for chat messages
interface ChatMessage {
  type: 'comment' | 'reaction';
  id: string;
  createdAt: string;
  username: string | null;
  isTrusted?: boolean | null;
  // Comment-specific
  content?: string;
  safetyStatus?: CommentSafetyStatus;
  safetyCategories?: string[] | null;
  moderationStatus?: CommentModerationStatus | null;
  // Reaction-specific
  reactionType?: string;
  reactionEmoji?: string;
  videoTimestamp?: number;
  formattedTime?: string;
}

export function LiveChat({ mediaId, isOpen, onRequestLogin, flexWidth = false }: LiveChatProps) {
  const { get, post } = useApi();
  const { user, isApproved } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [reactions, setReactions] = useState<VideoReaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' && window.innerWidth < 768);

  // Track window resize for mobile detection
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Merge comments and reactions into a single timeline
  const messages = useMemo<ChatMessage[]>(() => {
    const commentMessages: ChatMessage[] = comments.map(c => ({
      type: 'comment' as const,
      id: `comment-${c.id}`,
      createdAt: c.createdAt,
      username: c.username || null,
      isTrusted: c.isTrusted,
      content: c.content,
      safetyStatus: c.safetyStatus,
      safetyCategories: c.safetyCategories,
      moderationStatus: c.moderationStatus,
    }));

    const reactionMessages: ChatMessage[] = reactions.map(r => ({
      type: 'reaction' as const,
      id: `reaction-${r.id}`,
      createdAt: r.createdAt,
      username: r.username,
      reactionType: r.reactionType,
      reactionEmoji: r.reactionEmoji,
      videoTimestamp: r.videoTimestamp,
      formattedTime: r.formattedTime,
    }));

    // Merge and sort by timestamp
    return [...commentMessages, ...reactionMessages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [comments, reactions]);

  useEffect(() => {
    if (isOpen && mediaId) {
      loadComments();
      loadReactions();
    }
  }, [isOpen, mediaId]);

  // Subscribe to SSE for real-time updates (reactions and comments)
  useEffect(() => {
    if (!isOpen || !mediaId) return;

    const eventSource = new EventSource(`/api/reactions/${mediaId}/stream`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'new_reaction') {
          const r = data.reaction;
          const newReaction: VideoReaction = {
            id: Date.now(),
            mediaId,
            userId: 0,
            username: r.username,
            reactionType: r.reactionType,
            reactionEmoji: r.reactionEmoji,
            videoTimestamp: r.videoTimestamp,
            formattedTime: r.formattedTime,
            createdAt: r.timestamp,
          };
          setReactions(prev => {
            const updated = [...prev, newReaction];
            return updated.length > MAX_REACTIONS ? updated.slice(-MAX_REACTIONS) : updated;
          });
        } else if (data.type === 'new_comment') {
          const c = data.comment;
          // Avoid duplicates - check if comment already exists by id
          setComments(prev => {
            if (prev.some(existing => existing.id === c.id)) {
              return prev;
            }
            const updated = [...prev, {
              id: c.id,
              mediaId: c.mediaId,
              sessionId: '',
              userId: null,
              username: c.username,
              content: c.content,
              createdAt: c.createdAt,
              safetyStatus: c.safetyStatus,
              safetyCategories: c.safetyCategories,
            }];
            return updated.length > MAX_COMMENTS ? updated.slice(-MAX_COMMENTS) : updated;
          });
        }
      } catch (err) {
        console.debug('Failed to parse SSE message:', err);
      }
    };

    return () => {
      eventSource.close();
    };
  }, [isOpen, mediaId]);

  // Mark thread as read when chat is opened (for authenticated users)
  useEffect(() => {
    if (isOpen && mediaId && user) {
      post(`/api/dashboard/chats/${mediaId}/read`, {}).catch((err) => {
        // Silently fail - this is not critical
        console.debug('Failed to mark thread as read:', err);
      });
    }
  }, [isOpen, mediaId, user, post]);

  useEffect(() => {
    if (isNearBottom) {
      scrollToBottom();
    }
  }, [messages, isNearBottom]);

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

  const loadReactions = async () => {
    try {
      const response = await get<ChatReactionsResponse>(
        `/api/reactions/${mediaId}/chat`
      );
      setReactions(response.reactions);
    } catch (err) {
      console.error('Failed to load reactions:', err);
    }
  };

  const scrollToBottom = () => {
    // Use block: 'nearest' to prevent scrolling the entire page
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
      // Add with duplicate check (SSE may have already added this comment)
      setComments(prev => {
        if (prev.some(existing => existing.id === response.comment.id)) {
          return prev;
        }
        return [...prev, response.comment];
      });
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
    <div
      className="h-full overflow-hidden transition-all duration-300 ease-out"
      style={{
        width: isOpen
          ? flexWidth
            ? '100%'  /* Fill parent when flexWidth is true */
            : isMobile
              ? '100%'
              : '320px'
          : '0px',
        opacity: isOpen ? 1 : 0,
      }}
    >
      <div className={`bg-gray-900/95 rounded-lg border border-gray-800 h-full flex flex-col ${
        flexWidth ? 'w-full' : isMobile ? 'w-full' : 'w-[320px]'
      }`}>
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
          ) : messages.length === 0 ? (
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
              {messages.map((message) => {
                if (message.type === 'reaction') {
                  // Render reaction as system message
                  return (
                    <div key={message.id} className="text-sm italic text-gray-400 flex items-center gap-1.5">
                      <span className="text-gray-600 text-xs">
                        {formatTime(message.createdAt)}
                      </span>
                      <span className="text-lg">{message.reactionEmoji}</span>
                      <span className="text-purple-400">{message.username}</span>
                      <span>reacted at</span>
                      <span className="text-purple-300 font-medium">{message.formattedTime}</span>
                    </div>
                  );
                }

                // Render comment
                const warning = getSafetyWarning(message.safetyStatus, message.safetyCategories);
                const isReviewed = message.moderationStatus && message.moderationStatus !== 'pending';
                return (
                  <div key={message.id} className="text-sm">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="text-gray-600 text-xs">
                        {formatTime(message.createdAt)}
                      </span>
                      <span className={`font-medium ${message.username ? 'text-purple-400' : 'text-gray-500'}`}>
                        {message.username || 'Anonymous'}
                      </span>
                      {message.isTrusted && (
                        <span className="text-cyan-400" title="Trusted User">
                          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                        </span>
                      )}
                      {isReviewed && (
                        <span
                          className="inline-flex items-center px-1 py-0.5 bg-green-500/20 text-green-400 rounded text-xs"
                          title="Reviewed by moderator"
                        >
                          <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        </span>
                      )}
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
                      {message.content}
                    </p>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Scroll to bottom button */}
        {!isNearBottom && messages.length > 0 && (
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
    </div>
  );
}
