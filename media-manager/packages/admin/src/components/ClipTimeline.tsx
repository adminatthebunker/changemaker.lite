interface Clip {
  id?: number;
  clipType: 'hook' | 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
}

interface ClipTimelineProps {
  duration: number;
  clips: Clip[];
  currentTime?: number;
  onSeek?: (time: number) => void;
  frameInterval?: number;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const clipTypeColors: Record<string, string> = {
  hook: 'bg-yellow-500',      // Cinematic hook - attention-grabbing teaser
  intro: 'bg-blue-500',
  action: 'bg-orange-500',
  climax: 'bg-red-500',
  highlight: 'bg-purple-500',
};

export function ClipTimeline({
  duration,
  clips,
  currentTime,
  onSeek,
  frameInterval = 30,
}: ClipTimelineProps) {
  if (duration <= 0) return null;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = x / rect.width;
    const time = percentage * duration;
    onSeek(Math.max(0, Math.min(duration, time)));
  };

  // Generate tick marks at frame intervals
  const ticks: number[] = [];
  for (let t = 0; t <= duration; t += frameInterval) {
    ticks.push(t);
  }

  return (
    <div className="space-y-2">
      {/* Timeline bar */}
      <div
        className={`relative h-8 bg-gray-800 rounded-lg overflow-hidden ${
          onSeek ? 'cursor-pointer' : ''
        }`}
        onClick={handleClick}
      >
        {/* Frame interval markers */}
        {ticks.map((t) => (
          <div
            key={t}
            className="absolute top-0 bottom-0 w-px bg-gray-700"
            style={{ left: `${(t / duration) * 100}%` }}
          />
        ))}

        {/* Clip regions */}
        {clips.map((clip, index) => {
          const left = (clip.startTime / duration) * 100;
          const width = ((clip.endTime - clip.startTime) / duration) * 100;
          return (
            <div
              key={clip.id ?? index}
              className={`absolute top-1 bottom-1 rounded ${clipTypeColors[clip.clipType]} opacity-70`}
              style={{ left: `${left}%`, width: `${width}%` }}
              title={`${clip.clipType}: ${formatTime(clip.startTime)} - ${formatTime(clip.endTime)}`}
            />
          );
        })}

        {/* Current time indicator */}
        {currentTime !== undefined && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white"
            style={{ left: `${(currentTime / duration) * 100}%` }}
          />
        )}
      </div>

      {/* Time labels */}
      <div className="flex justify-between text-xs text-gray-400">
        <span>0:00</span>
        <span>{formatTime(duration / 4)}</span>
        <span>{formatTime(duration / 2)}</span>
        <span>{formatTime((duration * 3) / 4)}</span>
        <span>{formatTime(duration)}</span>
      </div>

      {/* Legend */}
      {clips.length > 0 && (
        <div className="flex items-center gap-4 text-xs">
          {['hook', 'intro', 'action', 'climax', 'highlight'].map((type) => {
            const hasType = clips.some((c) => c.clipType === type);
            if (!hasType) return null;
            return (
              <div key={type} className="flex items-center gap-1">
                <div className={`w-3 h-3 rounded ${clipTypeColors[type]}`} />
                <span className="text-gray-400 capitalize">{type}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
