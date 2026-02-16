import { useState } from 'react';
import { useReactionsContext } from '../contexts/ReactionsContext';
import { REACTION_CONFIG, REACTION_TYPES, COOLDOWN_SECONDS } from '../constants/reactions';
import type { ReactionType } from '../constants/reactions';

interface QuickieReactionFABProps {
  getCurrentTime: () => number;
}

export function QuickieReactionFAB({ getCurrentTime }: QuickieReactionFABProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { createReaction, canReact, getCountdown } = useReactionsContext();

  const handleReaction = async (type: ReactionType) => {
    if (!canReact(type)) return;

    try {
      await createReaction(type, getCurrentTime());
      // Haptic feedback on mobile
      if ('vibrate' in navigator) {
        navigator.vibrate(50);
      }
    } catch (err) {
      console.error('Failed to create reaction:', err);
    }
  };

  // Filter out 'finish' as it's typically the main action
  const reactionTypes = REACTION_TYPES.filter(type => type !== 'finish');

  return (
    <div className="absolute right-4 bottom-32 flex flex-col items-center gap-3 z-40">
      {/* Expanded reaction buttons */}
      <div
        className={`flex flex-col gap-2 transition-all duration-200 ${
          isExpanded ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        {/* Finish button at top */}
        <ReactionButton
          type="finish"
          config={REACTION_CONFIG.finish}
          onReact={handleReaction}
          canReact={canReact('finish')}
          countdown={getCountdown('finish')}
        />

        {/* Other reactions */}
        {reactionTypes.map(type => (
          <ReactionButton
            key={type}
            type={type}
            config={REACTION_CONFIG[type]}
            onReact={handleReaction}
            canReact={canReact(type)}
            countdown={getCountdown(type)}
          />
        ))}
      </div>

      {/* Main FAB toggle */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className={`w-14 h-14 rounded-full bg-purple-600 hover:bg-purple-500
          flex items-center justify-center text-2xl shadow-xl
          transition-all duration-200 ${isExpanded ? 'rotate-45 bg-gray-700' : ''}`}
      >
        <svg
          className="w-6 h-6 text-white"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 6v6m0 0v6m0-6h6m-6 0H6"
          />
        </svg>
      </button>
    </div>
  );
}

interface ReactionButtonProps {
  type: ReactionType;
  config: typeof REACTION_CONFIG[ReactionType];
  onReact: (type: ReactionType) => void;
  canReact: boolean;
  countdown: number;
}

function ReactionButton({ type, config, onReact, canReact, countdown }: ReactionButtonProps) {
  const [isAnimating, setIsAnimating] = useState(false);

  const handleClick = () => {
    if (!canReact) return;

    setIsAnimating(true);
    setTimeout(() => setIsAnimating(false), 300);
    onReact(type);
  };

  const isDisabled = !canReact;
  const progress = isDisabled && countdown > 0 ? (countdown / COOLDOWN_SECONDS) * 100 : 0;

  return (
    <button
      onClick={handleClick}
      disabled={isDisabled}
      className={`relative w-12 h-12 rounded-full ${config.bgColor} ${config.hoverColor}
        flex items-center justify-center text-xl shadow-lg
        transition-all duration-150 hover:scale-110 disabled:opacity-60 disabled:cursor-not-allowed
        ${isAnimating ? 'scale-125' : ''}`}
      title={isDisabled ? `Wait ${countdown}s` : config.label}
    >
      {/* Cooldown ring */}
      {isDisabled && countdown > 0 && (
        <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 48 48">
          <circle
            cx="24"
            cy="24"
            r="22"
            fill="none"
            stroke="rgba(255,255,255,0.3)"
            strokeWidth="3"
          />
          <circle
            cx="24"
            cy="24"
            r="22"
            fill="none"
            stroke="white"
            strokeWidth="3"
            strokeDasharray={`${(1 - progress / 100) * 138.2} 138.2`}
            strokeLinecap="round"
          />
        </svg>
      )}

      {/* Emoji */}
      <span className={`relative z-10 ${isAnimating ? 'animate-ping' : ''}`}>
        {config.emoji}
      </span>

      {/* Countdown number */}
      {isDisabled && countdown > 0 && (
        <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white bg-black/40 rounded-full z-20">
          {countdown}
        </span>
      )}

      {/* Animation burst */}
      {isAnimating && (
        <span className="absolute inset-0 rounded-full bg-white/30 animate-ping" />
      )}
    </button>
  );
}
