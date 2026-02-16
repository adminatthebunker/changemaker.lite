import { useState, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useOptionalReactionsContext } from '../contexts/ReactionsContext';
import { useReactions } from '../hooks/useReactions';
import { REACTION_CONFIG, REACTION_TYPES, COOLDOWN_SECONDS } from '../constants/reactions';
import type { ReactionType } from '../types';

interface ReactionButtonsProps {
  mediaId: number;
  getCurrentTime: () => number;
  compact?: boolean;
  onReactionCreated?: (type: ReactionType, timestamp: number) => void;
}

interface CooldownRingProps {
  countdown: number;
  size?: number;
}

function CooldownRing({ countdown, size = 36 }: CooldownRingProps) {
  const progress = countdown / COOLDOWN_SECONDS;
  const circumference = 2 * Math.PI * 14; // radius = 14
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <svg
      className="absolute inset-0 w-full h-full -rotate-90"
      viewBox="0 0 36 36"
      style={{ width: size, height: size }}
    >
      {/* Background circle */}
      <circle
        cx="18"
        cy="18"
        r="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        className="text-gray-700/50"
      />
      {/* Progress circle */}
      <circle
        cx="18"
        cy="18"
        r="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeDasharray={circumference}
        strokeDashoffset={strokeDashoffset}
        strokeLinecap="round"
        className="text-purple-400 transition-all duration-100"
      />
    </svg>
  );
}

interface SingleReactionButtonProps {
  type: ReactionType;
  countdown: number;
  onClick: () => void;
  compact?: boolean;
  disabled?: boolean;
}

function SingleReactionButton({
  type,
  countdown,
  onClick,
  compact = false,
  disabled = false,
}: SingleReactionButtonProps) {
  const [isAnimating, setIsAnimating] = useState(false);
  const config = REACTION_CONFIG[type];
  const isOnCooldown = countdown > 0;

  const handleClick = () => {
    if (disabled || isOnCooldown) return;

    // Trigger animation
    setIsAnimating(true);
    setTimeout(() => setIsAnimating(false), 300);

    onClick();
  };

  return (
    <button
      onClick={handleClick}
      disabled={disabled || isOnCooldown}
      className={`
        relative flex items-center justify-center
        ${compact ? 'w-8 h-8' : 'px-3 py-2 gap-1.5'}
        rounded-lg transition-all duration-200
        ${isOnCooldown
          ? 'bg-gray-800/60 cursor-not-allowed'
          : `bg-gray-800 hover:bg-gray-700 hover:scale-105 active:scale-95`
        }
        ${isAnimating ? 'scale-110 bg-gradient-to-r from-purple-600 to-pink-600' : ''}
        ${disabled && !isOnCooldown ? 'opacity-50 cursor-not-allowed' : ''}
      `}
      title={isOnCooldown ? `Wait ${countdown}s` : config.label}
    >
      {/* Emoji */}
      <span className={`${compact ? 'text-base' : 'text-xl'} ${isOnCooldown ? 'opacity-40' : ''}`}>
        {config.emoji}
      </span>

      {/* Label (non-compact mode) */}
      {!compact && (
        <span className={`text-sm text-gray-300 ${isOnCooldown ? 'opacity-40' : ''}`}>
          {config.label}
        </span>
      )}

      {/* Cooldown overlay */}
      {isOnCooldown && (
        <div className="absolute inset-0 flex items-center justify-center">
          <CooldownRing countdown={countdown} size={compact ? 28 : 40} />
          <span className="absolute text-xs font-bold text-white z-10">
            {countdown}
          </span>
        </div>
      )}

      {/* Animation burst */}
      {isAnimating && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="absolute animate-ping text-2xl opacity-75">{config.emoji}</span>
        </div>
      )}
    </button>
  );
}

export function ReactionButtons({
  mediaId,
  getCurrentTime,
  compact = false,
  onReactionCreated,
}: ReactionButtonsProps) {
  const { user, isApproved } = useAuth();
  // Use shared context if available, otherwise fall back to direct hook
  const contextData = useOptionalReactionsContext();
  const directData = useReactions(contextData ? null : mediaId);
  const { getCountdown, createReaction } = contextData || directData;

  const handleReaction = useCallback(async (type: ReactionType) => {
    const timestamp = getCurrentTime();
    const result = await createReaction(type, timestamp);

    if (result?.success && onReactionCreated) {
      onReactionCreated(type, timestamp);
    }
  }, [getCurrentTime, createReaction, onReactionCreated]);

  // Don't show for non-authenticated users
  if (!user) {
    return null;
  }

  // Show disabled state for non-approved users
  const isDisabled = !isApproved;

  // Filter out 'finish' since it has its own button
  const reactionTypes = REACTION_TYPES.filter(type => type !== 'finish');

  return (
    <div className="flex items-center gap-1">
      {reactionTypes.map(type => (
        <SingleReactionButton
          key={type}
          type={type}
          countdown={getCountdown(type)}
          onClick={() => handleReaction(type)}
          compact={compact}
          disabled={isDisabled}
        />
      ))}
    </div>
  );
}
