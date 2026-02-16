import type { Achievement, AchievementRarity } from '../../types';
import { formatShortDate } from '../../utils/dateFormat';

interface AchievementCardProps {
  achievement: Achievement;
  showProgress?: boolean;
}

const rarityColors: Record<AchievementRarity, string> = {
  common: 'border-gray-500',
  uncommon: 'border-green-500',
  rare: 'border-blue-500',
  epic: 'border-purple-500',
  legendary: 'border-yellow-500 shadow-lg shadow-yellow-500/20',
};

const rarityBgColors: Record<AchievementRarity, string> = {
  common: 'bg-gray-500/10',
  uncommon: 'bg-green-500/10',
  rare: 'bg-blue-500/10',
  epic: 'bg-purple-500/10',
  legendary: 'bg-yellow-500/10',
};

const rarityLabels: Record<AchievementRarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
};

const rarityTextColors: Record<AchievementRarity, string> = {
  common: 'text-gray-400',
  uncommon: 'text-green-400',
  rare: 'text-blue-400',
  epic: 'text-purple-400',
  legendary: 'text-yellow-400',
};

export function AchievementCard({ achievement, showProgress = true }: AchievementCardProps) {
  const { isUnlocked, rarity, icon, name, description, progress, currentValue, threshold, unlockedAt } = achievement;

  if (isUnlocked) {
    return (
      <div className={`bg-gray-800 rounded-xl p-4 border-2 ${rarityColors[rarity]} ${rarityBgColors[rarity]}`}>
        <div className="flex items-start gap-3">
          <span className="text-4xl">{icon}</span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-white font-bold truncate">{name}</h3>
              <span className={`text-xs px-1.5 py-0.5 rounded ${rarityTextColors[rarity]} ${rarityBgColors[rarity]}`}>
                {rarityLabels[rarity]}
              </span>
            </div>
            <p className="text-gray-400 text-sm mt-1">{description}</p>
            {unlockedAt && (
              <p className="text-xs text-gray-500 mt-2">Unlocked {formatShortDate(unlockedAt)}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Locked achievement
  return (
    <div className="bg-gray-800/50 rounded-xl p-4 border border-gray-700 opacity-60 hover:opacity-80 transition-opacity">
      <div className="flex items-start gap-3">
        <span className="text-4xl grayscale">{icon}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-gray-400 font-bold truncate">{name}</h3>
            <span className={`text-xs px-1.5 py-0.5 rounded ${rarityTextColors[rarity]} bg-gray-700/50`}>
              {rarityLabels[rarity]}
            </span>
          </div>
          <p className="text-gray-500 text-sm mt-1">{description}</p>
          {showProgress && (
            <>
              <div className="mt-3 bg-gray-700 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-purple-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {currentValue.toLocaleString()} / {threshold.toLocaleString()}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function AchievementCardCompact({ achievement }: { achievement: Achievement }) {
  const { isUnlocked, rarity, icon, name } = achievement;

  return (
    <div
      className={`flex items-center gap-2 p-2 rounded-lg ${
        isUnlocked
          ? `${rarityBgColors[rarity]} border ${rarityColors[rarity]}`
          : 'bg-gray-800/30 border border-gray-700 opacity-50'
      }`}
      title={`${name}${isUnlocked ? '' : ' (Locked)'}`}
    >
      <span className={`text-2xl ${isUnlocked ? '' : 'grayscale'}`}>{icon}</span>
      <span className={`text-sm truncate ${isUnlocked ? 'text-white' : 'text-gray-500'}`}>
        {name}
      </span>
    </div>
  );
}
