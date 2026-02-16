import { useEffect, useState } from 'react';
import type { UnlockedAchievement, AchievementRarity } from '../../types';

interface AchievementToastProps {
  achievement: UnlockedAchievement;
  onDismiss: () => void;
  duration?: number;
}

const rarityBorderColors: Record<AchievementRarity, string> = {
  common: 'border-gray-500',
  uncommon: 'border-green-500',
  rare: 'border-blue-500',
  epic: 'border-purple-500',
  legendary: 'border-yellow-500',
};

const rarityGlowColors: Record<AchievementRarity, string> = {
  common: '',
  uncommon: 'shadow-green-500/20',
  rare: 'shadow-blue-500/30',
  epic: 'shadow-purple-500/40',
  legendary: 'shadow-yellow-500/50 shadow-2xl',
};

export function AchievementToast({ achievement, onDismiss, duration = 5000 }: AchievementToastProps) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // Trigger enter animation
    requestAnimationFrame(() => {
      setIsVisible(true);
    });

    const timer = setTimeout(() => {
      setIsVisible(false);
      setTimeout(onDismiss, 300); // Wait for exit animation
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, onDismiss]);

  return (
    <div
      className={`
        fixed bottom-20 right-4 md:bottom-4 z-50 transition-all duration-300
        ${isVisible ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'}
      `}
    >
      <div
        className={`
          bg-gray-800 rounded-xl p-4 border-2 shadow-2xl max-w-sm
          ${rarityBorderColors[achievement.rarity]}
          ${rarityGlowColors[achievement.rarity]}
        `}
      >
        <div className="flex items-center gap-3">
          <span className="text-4xl animate-bounce">{achievement.icon}</span>
          <div>
            <p className="text-xs text-purple-400 uppercase tracking-wider font-bold">
              Achievement Unlocked!
            </p>
            <h3 className="text-white font-bold text-lg">{achievement.name}</h3>
            <p className="text-gray-400 text-sm">{achievement.description}</p>
          </div>
        </div>

        <button
          onClick={() => {
            setIsVisible(false);
            setTimeout(onDismiss, 300);
          }}
          className="absolute top-2 right-2 text-gray-500 hover:text-white transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

interface AchievementToastContainerProps {
  achievements: UnlockedAchievement[];
  onDismiss: (id: string) => void;
}

export function AchievementToastContainer({ achievements, onDismiss }: AchievementToastContainerProps) {
  if (achievements.length === 0) return null;

  // Show only the first achievement, queue the rest
  const current = achievements[0];

  return (
    <AchievementToast
      key={current.id}
      achievement={current}
      onDismiss={() => onDismiss(current.id)}
    />
  );
}
