import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { formatDateTime } from '../utils/dateFormat';
import type { Comment, PaginatedResponse } from '../types';

interface CommentSectionProps {
  mediaId: number;
  isOpen: boolean;
  onClose: () => void;
  onRequestLogin?: () => void;
}

export function CommentSection({ mediaId, isOpen, onClose, onRequestLogin }: CommentSectionProps) {
  const { get, post } = useApi();
  const { user, isApproved } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && mediaId) {
      loadComments();
    }
  }, [isOpen, mediaId]);

  const loadComments = async () => {
    setLoading(true);
    try {
      const response = await get<PaginatedResponse<Comment>>(
        `/api/public/media/${mediaId}/comments`
      );
      setComments(response.data);
    } catch (err) {
      console.error('Failed to load comments:', err);
    } finally {
      setLoading(false);
    }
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
      setComments([response.comment, ...comments]);
      setNewComment('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add comment');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const canComment = isApproved;

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 rounded-xl max-w-2xl w-full max-h-[80vh] flex flex-col">
        <div className="p-4 border-b border-gray-800 flex justify-between items-center">
          <h3 className="text-lg font-semibold text-white">Comments</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Comment Form or Sign In Prompt */}
        <div className="p-4 border-b border-gray-800">
          {canComment ? (
            <form onSubmit={handleSubmit}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-purple-400 text-sm font-medium">{user?.username}</span>
              </div>
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Add a comment..."
                maxLength={124}
                rows={3}
                className="w-full bg-gray-800 text-white rounded-lg px-4 py-3 resize-none focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
              {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
              <div className="flex justify-between items-center mt-2">
                <span className="text-gray-500 text-sm">
                  {newComment.length}/124
                </span>
                <button
                  type="submit"
                  disabled={!newComment.trim() || submitting}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {submitting ? 'Posting...' : 'Post'}
                </button>
              </div>
            </form>
          ) : (
            <div className="text-center py-4">
              {user ? (
                // User is logged in but not approved
                <div>
                  <p className="text-gray-400 text-sm mb-2">
                    Your account is pending approval. You can comment once approved.
                  </p>
                </div>
              ) : (
                // User is not logged in
                <div>
                  <p className="text-gray-400 text-sm mb-3">
                    Sign in to leave a comment
                  </p>
                  {onRequestLogin && (
                    <button
                      onClick={() => {
                        onClose();
                        onRequestLogin();
                      }}
                      className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors"
                    >
                      Sign In
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-auto p-4 space-y-4">
          {loading ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
            </div>
          ) : comments.length === 0 ? (
            <p className="text-gray-500 text-center py-8">
              No comments yet. {canComment ? 'Be the first to comment!' : ''}
            </p>
          ) : (
            comments.map((comment) => (
              <div key={comment.id} className="bg-gray-800 rounded-lg p-4">
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`text-sm ${comment.username ? 'text-purple-400 font-medium' : 'text-gray-400'}`}>
                      {comment.username || 'Anonymous'}
                    </span>
                    {/* Trusted user badge */}
                    {comment.isTrusted && (
                      <span className="text-cyan-400" title="Trusted User">
                        <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                        </svg>
                      </span>
                    )}
                    {/* Reviewed badge - shown for approved or rejected comments */}
                    {comment.moderationStatus && comment.moderationStatus !== 'pending' && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-green-500/20 text-green-400 text-xs rounded"
                        title={`Reviewed by moderator${comment.moderatedAt ? ` on ${formatDateTime(comment.moderatedAt)}` : ''}`}
                      >
                        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                        Reviewed
                      </span>
                    )}
                  </div>
                  <span className="text-gray-500 text-xs">
                    {formatDateTime(comment.createdAt)}
                  </span>
                </div>
                <p className="text-white whitespace-pre-wrap break-words">
                  {comment.content}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
