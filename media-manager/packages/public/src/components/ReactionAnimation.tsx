import { useState, useCallback } from 'react';

interface FloatingEmoji {
  id: number;
  emoji: string;
  x: number;
  y: number;
}

let nextId = 0;

export function useReactionAnimation() {
  const [emojis, setEmojis] = useState<FloatingEmoji[]>([]);

  const triggerAnimation = useCallback((emoji: string) => {
    const id = nextId++;
    // Random horizontal position in the right third of screen
    const x = 60 + Math.random() * 30; // 60-90% from left
    const y = 30 + Math.random() * 40; // 30-70% from top

    setEmojis(prev => [...prev, { id, emoji, x, y }]);

    // Remove after animation completes
    setTimeout(() => {
      setEmojis(prev => prev.filter(e => e.id !== id));
    }, 1500);
  }, []);

  return { emojis, triggerAnimation };
}

interface ReactionAnimationOverlayProps {
  emojis: FloatingEmoji[];
}

export function ReactionAnimationOverlay({ emojis }: ReactionAnimationOverlayProps) {
  if (emojis.length === 0) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-50">
      {emojis.map(({ id, emoji, x, y }) => (
        <div
          key={id}
          className="absolute animate-bounce-up text-4xl"
          style={{
            left: `${x}%`,
            top: `${y}%`,
          }}
        >
          {emoji}
        </div>
      ))}
    </div>
  );
}
