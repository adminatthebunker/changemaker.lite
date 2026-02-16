import { useState } from 'react';
import { useApi } from '../hooks/useApi';
import type { UpvoteResponse } from '../types';

interface UpvoteButtonProps {
  mediaId: number;
  initialCount: number;
  initialUpvoted: boolean;
  size?: 'sm' | 'md';
}

export function UpvoteButton({
  mediaId,
  initialCount,
  initialUpvoted,
  size = 'md',
}: UpvoteButtonProps) {
  const { post } = useApi();
  const [upvoted, setUpvoted] = useState(initialUpvoted);
  const [count, setCount] = useState(initialCount);
  const [loading, setLoading] = useState(false);

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (loading) return;

    setLoading(true);

    // Optimistic update
    setUpvoted(!upvoted);
    setCount((c) => (upvoted ? c - 1 : c + 1));

    try {
      const response = await post<UpvoteResponse>(
        `/api/public/media/${mediaId}/upvote`,
        {} // Empty body required for JSON content-type
      );
      setUpvoted(response.upvoted);
      setCount(response.upvoteCount);
    } catch (error) {
      // Revert on error
      setUpvoted(upvoted);
      setCount(count);
      console.error('Failed to toggle upvote:', error);
    } finally {
      setLoading(false);
    }
  };

  const sizeClasses = size === 'sm' ? 'text-sm gap-1' : 'text-base gap-2';

  return (
    <button
      onClick={handleClick}
      disabled={loading}
      className={`flex items-center ${sizeClasses} px-3 py-1.5 rounded-lg transition-all ${
        upvoted
          ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
          : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white'
      } ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span className={upvoted ? 'opacity-100' : 'opacity-60'}>❤️</span>
      <span>{count}</span>
    </button>
  );
}
