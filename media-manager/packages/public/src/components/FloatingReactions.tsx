import { useState, useEffect, useCallback, useRef } from 'react';

interface FloatingReaction {
  id: string;
  emoji: string;
  username: string;
  x: number; // horizontal position (0-100%)
  createdAt: number;
}

interface FloatingReactionsProps {
  reactions: FloatingReaction[];
}

/**
 * Floating reactions overlay for watch parties
 * Displays animated emojis that float up from the bottom
 */
export function FloatingReactions({ reactions }: FloatingReactionsProps) {
  const [visibleReactions, setVisibleReactions] = useState<FloatingReaction[]>([]);
  const timeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Cleanup all timeouts on unmount
  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach((timeout) => clearTimeout(timeout));
      timeoutsRef.current.clear();
    };
  }, []);

  // Add new reactions when they come in
  useEffect(() => {
    if (reactions.length > 0) {
      const latestReaction = reactions[reactions.length - 1];

      // Check if this reaction is already visible
      if (!visibleReactions.find(r => r.id === latestReaction.id)) {
        setVisibleReactions(prev => [...prev, latestReaction]);

        // Remove after animation completes (3 seconds)
        const timeoutId = setTimeout(() => {
          setVisibleReactions(prev => prev.filter(r => r.id !== latestReaction.id));
          timeoutsRef.current.delete(latestReaction.id);
        }, 3000);
        timeoutsRef.current.set(latestReaction.id, timeoutId);
      }
    }
  }, [reactions]);

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
      {visibleReactions.map((reaction) => (
        <div
          key={reaction.id}
          className="absolute animate-float-up"
          style={{
            left: `${reaction.x}%`,
            bottom: '10%',
          }}
        >
          <div className="flex flex-col items-center">
            <span className="text-4xl md:text-5xl drop-shadow-lg">{reaction.emoji}</span>
            <span className="text-xs text-white bg-black/50 px-2 py-0.5 rounded-full mt-1 whitespace-nowrap">
              {reaction.username}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Hook to manage floating reactions state
 */
export function useFloatingReactions() {
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  const addReaction = useCallback((reaction: {
    id: string;
    emoji: string;
    username: string;
  }) => {
    const floatingReaction: FloatingReaction = {
      ...reaction,
      x: 10 + Math.random() * 80, // Random horizontal position (10-90%)
      createdAt: Date.now(),
    };

    setReactions(prev => [...prev, floatingReaction]);
  }, []);

  return { reactions, addReaction };
}

export default FloatingReactions;
