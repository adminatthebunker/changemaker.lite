import { useState, useEffect, useRef, useMemo, memo } from 'react';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../contexts/AuthContext';
import { formatTime } from '../../utils/dateFormat';
import type { Comment, PaginatedResponse, CommentSafetyStatus, VideoReaction, ChatReactionsResponse } from '../../types';

// Limits to prevent unbounded array growth
const MAX_COMMENTS = 200;
const MAX_REACTIONS = 500;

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
  const names = (categories || []).map((c) => CATEGORY_NAMES[c] || c).join(', ');
  return names || 'Flagged';
}

interface MiniLiveChatProps {
  mediaId: number;
}

// Union type for chat messages
interface ChatMessage {
  type: 'comment' | 'reaction';
  id: string;
  createdAt: string;
  username: string | null;
  content?: string;
  safetyStatus?: CommentSafetyStatus;
  safetyCategories?: string[] | null;
  reactionEmoji?: string;
  formattedTime?: string;
}

export const MiniLiveChat = memo(function MiniLiveChat({ mediaId }: MiniLiveChatProps) {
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

  // Merge comments and reactions
  const messages = useMemo<ChatMessage[]>(() => {
    const commentMessages: ChatMessage[] = comments.map(c => ({
      type: 'comment' as const,
      id: `comment-${c.id}`,
      createdAt: c.createdAt,
      username: c.username || null,
      content: c.content,
      safetyStatus: c.safetyStatus,
      safetyCategories: c.safetyCategories,
    }));

    const reactionMessages: ChatMessage[] = reactions.map(r => ({
      type: 'reaction' as const,
      id: `reaction-${r.id}`,
      createdAt: r.createdAt,
      username: r.username,
      reactionEmoji: r.reactionEmoji,
      formattedTime: r.formattedTime,
    }));

    return [...commentMessages, ...reactionMessages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [comments, reactions]);

  useEffect(() => {
    if (mediaId) {
      loadComments();
      loadReactions();
    }
  }, [mediaId]);

  // Subscribe to SSE for real-time updates (reactions and comments)
  useEffect(() => {
    if (!mediaId) return;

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
  }, [mediaId]);

  // Mark thread as read when chat is opened (for authenticated users)
  useEffect(() => {
    if (mediaId && user) {
      post(`/api/dashboard/chats/${mediaId}/read`, {}).catch((err) => {
        console.debug('Failed to mark thread as read:', err);
      });
    }
  }, [mediaId, user, post]);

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
    <div className="flex flex-col h-full bg-purple-900/30">
      {/* Messages area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-2 py-1.5 min-h-0"
      >
        {loading ? (
          <div className="flex justify-center py-4">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-purple-400" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-4 text-center">
            <svg className="w-8 h-8 text-purple-500/50 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <p className="text-purple-300/70 text-xs">No messages yet</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {messages.map((message) => {
              if (message.type === 'reaction') {
                // Render reaction as system message
                return (
                  <div key={message.id} className="text-[10px] italic text-gray-400 flex items-center gap-1">
                    <span className="text-gray-600">{formatTime(message.createdAt)}</span>
                    <span>{message.reactionEmoji}</span>
                    <span className="text-purple-400">{message.username}</span>
                    <span>at {message.formattedTime}</span>
                  </div>
                );
              }

              const warning = getSafetyWarning(message.safetyStatus, message.safetyCategories);
              return (
                <div key={message.id} className="text-xs">
                  <div className="flex items-baseline gap-1 flex-wrap">
                    <span className="text-gray-600 text-[10px]">
                      {formatTime(message.createdAt)}
                    </span>
                    <span className={`font-medium ${message.username ? 'text-purple-400' : 'text-gray-500'}`}>
                      {message.username || 'Anon'}
                    </span>
                    {warning && (
                      <span className="inline-flex items-center gap-0.5 px-1 py-0.5 bg-amber-500/20 text-amber-400 rounded text-[10px]">
                        <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                      </span>
                    )}
                  </div>
                  <p className={`text-xs break-words ${warning ? 'text-gray-400' : 'text-white'}`}>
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
        <div className="flex justify-center py-0.5 border-t border-purple-700/30">
          <button
            onClick={scrollToBottom}
            className="px-2 py-0.5 bg-purple-600 text-white text-[10px] rounded-full hover:bg-purple-500 transition-colors flex items-center gap-1"
          >
            <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
            New
          </button>
        </div>
      )}

      {/* Input area */}
      <div className="border-t border-purple-700/30 px-2 py-1.5 flex-shrink-0 bg-purple-900/40">
        {canComment ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message..."
              maxLength={124}
              className="flex-1 bg-purple-800/50 text-white text-xs rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-purple-400 placeholder-purple-300/50"
              disabled={submitting}
            />
            <button
              type="submit"
              disabled={!newComment.trim() || submitting}
              className="p-1.5 bg-purple-600 text-white rounded hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? (
                <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-white" />
              ) : (
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              )}
            </button>
          </form>
        ) : user ? (
          <p className="text-gray-500 text-[10px] text-center py-0.5">
            Pending approval
          </p>
        ) : (
          <p className="text-gray-500 text-[10px] text-center py-0.5">
            Sign in to chat
          </p>
        )}
        {error && (
          <p className="text-red-400 text-[10px] mt-0.5">{error}</p>
        )}
      </div>
    </div>
  );
});
