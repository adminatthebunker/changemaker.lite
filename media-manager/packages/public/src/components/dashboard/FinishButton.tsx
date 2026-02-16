import { useState } from 'react';
import { useFinish } from '../../hooks/useFinish';
import { useAuth } from '../../contexts/AuthContext';
import { useApi } from '../../hooks/useApi';
import { useReactionCooldown } from '../../hooks/useReactionCooldown';
import type { UnlockedAchievement, CreateReactionResponse } from '../../types';
import { COOLDOWN_SECONDS } from '../../constants/reactions';

interface FinishButtonProps {
  mediaId?: number;
  initialFinishCount?: number;
  watchTimeSeconds?: number;
  getCurrentTime?: () => number;
  onNewAchievements?: (achievements: UnlockedAchievement[]) => void;
  compact?: boolean;
}

export function FinishButton({
  mediaId,
  initialFinishCount = 0,
  watchTimeSeconds,
  getCurrentTime,
  onNewAchievements,
  compact = false,
}: FinishButtonProps) {
  const { user, isApproved } = useAuth();
  const { recordFinish, isLoading } = useFinish();
  const { post } = useApi();
  const { getCountdown, startCooldown } = useReactionCooldown(mediaId ?? null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [finishCount, setFinishCount] = useState(initialFinishCount);

  if (!user) {
    return null; // Only show for logged-in users
  }

  const countdown = getCountdown('finish');
  const isOnCooldown = countdown > 0;

  const handleClick = async () => {
    if (isLoading || isAnimating || isOnCooldown) return;

    setIsAnimating(true);
    setShowConfetti(true);

    // Optimistic update
    setFinishCount(prev => prev + 1);

    // Record finish for achievements
    const result = await recordFinish(mediaId, watchTimeSeconds);

    if (onNewAchievements && result.newAchievements.length > 0) {
      onNewAchievements(result.newAchievements);
    }

    // Update with server count if available
    if (result.mediaFinishCount !== undefined) {
      setFinishCount(result.mediaFinishCount);
    }

    // Also create a timestamped reaction if we have the video time and mediaId
    if (mediaId && getCurrentTime && isApproved) {
      const videoTimestamp = Math.floor(getCurrentTime());
      try {
        await post<CreateReactionResponse>('/api/reactions', {
          mediaId,
          reactionType: 'finish',
          videoTimestamp,
        });
        // Start cooldown
        startCooldown('finish');
      } catch (err) {
        // Ignore errors - the achievement system already recorded the finish
        console.debug('Failed to create finish reaction:', err);
      }
    }

    // Reset animation after a delay
    setTimeout(() => {
      setIsAnimating(false);
    }, 1000);

    setTimeout(() => {
      setShowConfetti(false);
    }, 2000);
  };

  // Calculate cooldown progress for ring
  const cooldownProgress = isOnCooldown ? countdown / COOLDOWN_SECONDS : 0;
  const circumference = 2 * Math.PI * 14;

  if (compact) {
    return (
      <button
        onClick={handleClick}
        disabled={isLoading || isOnCooldown}
        className={`
          relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all
          ${isAnimating
            ? 'bg-gradient-to-r from-pink-500 via-purple-500 to-pink-500 scale-110'
            : isOnCooldown
              ? 'bg-gray-700 cursor-not-allowed'
              : 'bg-purple-600 hover:bg-purple-500'
          }
          text-white shadow-lg hover:shadow-purple-500/30
          disabled:opacity-50 disabled:cursor-not-allowed
        `}
        title={isOnCooldown ? `Wait ${countdown}s` : 'I Finished'}
      >
        <span className={`text-base ${isOnCooldown ? 'opacity-50' : ''}`}>💦</span>
        {isOnCooldown ? (
          <span className="flex items-center gap-1">
            <svg className="w-5 h-5 -rotate-90" viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeWidth="3" className="text-gray-600" />
              <circle
                cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeWidth="3"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - cooldownProgress)}
                strokeLinecap="round"
                className="text-purple-400"
              />
            </svg>
            <span className="text-sm">{countdown}</span>
          </span>
        ) : (
          <span>{finishCount}</span>
        )}
        {isAnimating && (
          <div className="absolute inset-0 rounded-lg animate-ping bg-purple-400 opacity-30" />
        )}
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={handleClick}
        disabled={isLoading || isOnCooldown}
        className={`
          relative px-6 py-3 rounded-full font-bold transition-all
          ${isAnimating
            ? 'bg-gradient-to-r from-pink-500 via-purple-500 to-pink-500 animate-pulse scale-110'
            : isOnCooldown
              ? 'bg-gray-700 cursor-not-allowed'
              : 'bg-purple-600 hover:bg-purple-500 hover:scale-105'
          }
          text-white shadow-lg hover:shadow-purple-500/30
          disabled:opacity-50 disabled:cursor-not-allowed
        `}
        title={isOnCooldown ? `Wait ${countdown}s` : undefined}
      >
        <span className="flex items-center gap-2">
          <span className={`text-xl ${isOnCooldown ? 'opacity-50' : ''}`}>💦</span>
          {isLoading ? (
            'Recording...'
          ) : isOnCooldown ? (
            <span className="flex items-center gap-2">
              <svg className="w-5 h-5 -rotate-90" viewBox="0 0 36 36">
                <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeWidth="3" className="text-gray-600" />
                <circle
                  cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeWidth="3"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - cooldownProgress)}
                  strokeLinecap="round"
                  className="text-purple-400"
                />
              </svg>
              <span>Wait {countdown}s</span>
            </span>
          ) : (
            `I Finished (${finishCount})`
          )}
        </span>
        {isAnimating && (
          <div className="absolute inset-0 rounded-full animate-ping bg-purple-400 opacity-30" />
        )}
      </button>

      {/* Confetti effect */}
      {showConfetti && (
        <div className="absolute -top-8 left-1/2 -translate-x-1/2 flex gap-1 animate-bounce">
          {['🎉', '✨', '💦', '🔥', '✨'].map((emoji, i) => (
            <span
              key={i}
              className="text-2xl animate-ping"
              style={{ animationDelay: `${i * 100}ms` }}
            >
              {emoji}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
