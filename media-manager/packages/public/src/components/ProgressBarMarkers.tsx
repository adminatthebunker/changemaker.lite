import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useOptionalReactionsContext } from '../contexts/ReactionsContext';
import { useReactions } from '../hooks/useReactions';
import { REACTION_CONFIG, MARKER_COLORS } from '../constants/reactions';
import type { AggregatedReaction } from '../types';

interface ProgressBarMarkersProps {
  mediaId: number;
  durationSeconds: number;
  containerSelector?: string;
}

interface EmojiMarkerProps {
  aggregated: AggregatedReaction;
  position: number; // percentage
}

function EmojiMarker({ aggregated, position }: EmojiMarkerProps) {
  const [isHovered, setIsHovered] = useState(false);

  // Get all emojis for this marker
  const emojis = aggregated.reactions.map(r => ({
    emoji: REACTION_CONFIG[r.type].emoji,
    count: r.count,
    color: MARKER_COLORS[r.type],
  }));

  // Primary emoji (most reactions)
  const primaryReaction = aggregated.reactions.reduce((max, r) =>
    r.count > max.count ? r : max
  , aggregated.reactions[0]);
  const primaryEmoji = REACTION_CONFIG[primaryReaction.type].emoji;
  const primaryColor = MARKER_COLORS[primaryReaction.type];

  // Total count for sizing
  const totalCount = aggregated.reactions.reduce((sum, r) => sum + r.count, 0);

  return (
    <div
      className="absolute flex flex-col items-center transition-all duration-200"
      style={{
        left: `${position}%`,
        bottom: '100%',
        transform: 'translateX(-50%)',
        zIndex: isHovered ? 50 : 10,
        pointerEvents: 'auto',
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Expanded view on hover - show all emojis with counts */}
      {isHovered && (
        <div
          className="absolute bottom-full mb-1 bg-gray-900/95 border border-gray-700 rounded-lg px-2 py-1.5 shadow-xl whitespace-nowrap animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-center gap-2">
            {emojis.map((e, i) => (
              <span key={i} className="flex items-center gap-0.5">
                <span className="text-xl">{e.emoji}</span>
                {e.count > 1 && (
                  <span className="text-xs text-gray-400 font-medium">×{e.count}</span>
                )}
              </span>
            ))}
          </div>
          {/* Arrow pointing down */}
          <div
            className="absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-0 h-0"
            style={{
              borderLeft: '6px solid transparent',
              borderRight: '6px solid transparent',
              borderTop: '6px solid rgb(55, 65, 81)',
            }}
          />
        </div>
      )}

      {/* Main emoji marker - always visible */}
      <div
        className={`
          flex items-center justify-center rounded-full cursor-pointer
          transition-all duration-200
          ${isHovered ? 'scale-125' : 'hover:scale-110'}
        `}
        style={{
          width: Math.min(32, 20 + totalCount * 3),
          height: Math.min(32, 20 + totalCount * 3),
          backgroundColor: `${primaryColor}40`,
          border: `2px solid ${primaryColor}`,
          boxShadow: `0 0 8px ${primaryColor}80`,
        }}
      >
        <span
          className="select-none"
          style={{
            fontSize: Math.min(20, 14 + totalCount * 2),
            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))',
          }}
        >
          {primaryEmoji}
        </span>
        {/* Count badge for multiple */}
        {totalCount > 1 && (
          <span
            className="absolute -top-1 -right-1 bg-purple-600 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 flex items-center justify-center px-1"
          >
            {totalCount}
          </span>
        )}
        {/* Multi-type indicator */}
        {aggregated.reactions.length > 1 && (
          <span
            className="absolute -bottom-0.5 -right-0.5 text-xs"
            style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.5))' }}
          >
            +{aggregated.reactions.length - 1}
          </span>
        )}
      </div>

      {/* Stem connecting to timeline */}
      <div
        className="w-0.5 h-2 rounded-full"
        style={{ backgroundColor: primaryColor }}
      />
    </div>
  );
}

export function ProgressBarMarkers({
  mediaId,
  durationSeconds,
  containerSelector = '.plyr__progress',
}: ProgressBarMarkersProps) {
  // Use shared context if available, otherwise fall back to direct hook
  const contextData = useOptionalReactionsContext();
  const directData = useReactions(contextData ? null : mediaId);
  const { reactions } = contextData || directData;

  const [progressBar, setProgressBar] = useState<HTMLElement | null>(null);

  // Find the Plyr progress bar element
  useEffect(() => {
    const findProgressBar = () => {
      const element = document.querySelector(containerSelector) as HTMLElement;
      if (element) {
        setProgressBar(element);
      }
    };

    // Try immediately
    findProgressBar();

    // Also try after delays (Plyr may initialize late)
    const timeout = setTimeout(findProgressBar, 500);
    const timeout2 = setTimeout(findProgressBar, 1500);

    // Set up mutation observer to catch dynamic loading
    const observer = new MutationObserver(findProgressBar);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      clearTimeout(timeout);
      clearTimeout(timeout2);
      observer.disconnect();
    };
  }, [containerSelector]);

  if (!progressBar || !durationSeconds || reactions.length === 0) {
    return null;
  }

  return createPortal(
    <div
      className="absolute inset-0 pointer-events-none overflow-visible"
      style={{ zIndex: 10 }}
    >
      {reactions.map((aggregated, index) => {
        const position = (aggregated.timestamp / durationSeconds) * 100;

        // Don't render markers outside valid range
        if (position < 0 || position > 100) return null;

        return (
          <EmojiMarker
            key={`${aggregated.timestamp}-${index}`}
            aggregated={aggregated}
            position={position}
          />
        );
      })}
    </div>,
    progressBar
  );
}
