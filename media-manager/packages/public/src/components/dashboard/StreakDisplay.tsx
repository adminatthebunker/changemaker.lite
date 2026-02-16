interface StreakDisplayProps {
  currentStreak: number;
  longestStreak: number;
}

export function StreakDisplay({ currentStreak, longestStreak }: StreakDisplayProps) {
  const isOnFire = currentStreak >= 3;
  const isHot = currentStreak >= 7;
  const isBlazing = currentStreak >= 30;

  return (
    <div className="flex items-center gap-4">
      <div className="flex items-center gap-2">
        <span className={`text-3xl ${isOnFire ? 'animate-pulse' : ''}`}>
          {isBlazing ? '🔥' : isHot ? '🔥' : isOnFire ? '🔥' : '📅'}
        </span>
        <div>
          <div className="text-2xl font-bold text-white">
            {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
          </div>
          <div className="text-sm text-gray-400">Current streak</div>
        </div>
      </div>
      {longestStreak > currentStreak && (
        <div className="text-sm text-gray-500">
          Best: {longestStreak} days
        </div>
      )}
    </div>
  );
}
