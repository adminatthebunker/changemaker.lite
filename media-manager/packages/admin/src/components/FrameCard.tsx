interface FrameAnalysis {
  timestamp: number;
  position: string;
  setting: string;
  intensity: 'soft' | 'moderate' | 'intense';
  performerCount: number;
  genders: string[];
  cameraAngle: string;
  notableElements: string[];
  visualInterestScore: number;
  description: string;
}

interface Frame {
  filename: string;
  url: string;
  analysis: FrameAnalysis | null;
}

interface FrameCardProps {
  frame: Frame;
  isSelected: boolean;
  isInSelectedRange: boolean;
  onClick: () => void;
  onHover?: () => void;
}

function formatTimestamp(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function FrameCard({
  frame,
  isSelected,
  isInSelectedRange,
  onClick,
  onHover,
}: FrameCardProps) {
  const timestamp = frame.analysis?.timestamp ?? 0;
  const intensity = frame.analysis?.intensity;
  const score = frame.analysis?.visualInterestScore;

  const intensityColors = {
    soft: 'bg-green-500/20 text-green-400',
    moderate: 'bg-yellow-500/20 text-yellow-400',
    intense: 'bg-red-500/20 text-red-400',
  };

  return (
    <div
      className={`relative cursor-pointer rounded-lg overflow-hidden transition-all group ${
        isSelected
          ? 'ring-2 ring-purple-500 ring-offset-2 ring-offset-gray-900'
          : isInSelectedRange
          ? 'ring-2 ring-purple-500/50'
          : 'hover:ring-2 hover:ring-gray-500'
      }`}
      onClick={onClick}
      onMouseEnter={onHover}
    >
      {/* Frame image */}
      <img
        src={frame.url}
        alt={`Frame at ${formatTimestamp(timestamp)}`}
        className="w-full aspect-video object-cover"
        loading="lazy"
      />

      {/* Timestamp overlay */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-2">
        <div className="flex items-center justify-between">
          <span className="text-white text-sm font-mono">
            {formatTimestamp(timestamp)}
          </span>
          {score !== undefined && (
            <span className="text-xs px-1.5 py-0.5 bg-purple-500/30 text-purple-300 rounded">
              {score}/10
            </span>
          )}
        </div>
      </div>

      {/* Selection indicator */}
      {isSelected && (
        <div className="absolute top-2 right-2 w-6 h-6 bg-purple-600 rounded-full flex items-center justify-center">
          <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
      )}

      {/* Hover info overlay */}
      {frame.analysis && (
        <div className="absolute inset-0 bg-black/90 opacity-0 group-hover:opacity-100 transition-opacity p-3 flex flex-col justify-end">
          <div className="space-y-1 text-xs">
            {intensity && (
              <span className={`inline-block px-2 py-0.5 rounded ${intensityColors[intensity]}`}>
                {intensity}
              </span>
            )}
            {frame.analysis.position && (
              <p className="text-gray-300">
                <span className="text-gray-500">Position:</span> {frame.analysis.position}
              </p>
            )}
            {frame.analysis.setting && (
              <p className="text-gray-300">
                <span className="text-gray-500">Setting:</span> {frame.analysis.setting}
              </p>
            )}
            {frame.analysis.description && (
              <p className="text-gray-400 line-clamp-2">{frame.analysis.description}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
