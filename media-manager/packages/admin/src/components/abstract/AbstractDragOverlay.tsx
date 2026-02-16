import type { DragItem } from './hooks/useAbstractDragDrop';

interface AbstractDragOverlayProps {
  activeItem: DragItem | null;
}

// Type colors
const TYPE_COLORS: Record<string, { bg: string; badge: string }> = {
  intro: { bg: 'ring-blue-500', badge: 'bg-blue-500' },
  action: { bg: 'ring-orange-500', badge: 'bg-orange-500' },
  action_peak: { bg: 'ring-orange-500', badge: 'bg-orange-500' },
  climax: { bg: 'ring-red-500', badge: 'bg-red-500' },
  highlight: { bg: 'ring-purple-500', badge: 'bg-purple-500' },
  narrative: { bg: 'ring-green-500', badge: 'bg-green-500' },
  transition: { bg: 'ring-gray-500', badge: 'bg-gray-500' },
  outro: { bg: 'ring-purple-500', badge: 'bg-purple-500' },
};

function formatTypeName(type: string | null): string {
  if (!type) return 'clip';
  return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`;
}

export function AbstractDragOverlay({ activeItem }: AbstractDragOverlayProps) {
  if (!activeItem) return null;

  // Potential clip (from source filmstrip)
  if (activeItem.type === 'potential') {
    const typeColors = TYPE_COLORS[activeItem.keyMomentType || ''] || TYPE_COLORS.highlight;

    return (
      <div className={`w-32 rounded-lg overflow-hidden shadow-2xl ring-2 ${typeColors.bg} bg-gray-900`}>
        <div className="relative aspect-video">
          <img
            src={activeItem.frameUrl}
            alt="Dragging clip"
            className="w-full h-full object-cover"
            draggable={false}
          />

          {/* Type badge */}
          {activeItem.keyMomentType && (
            <div className={`absolute top-1 left-1 px-1.5 py-0.5 text-[10px] font-medium text-white rounded ${typeColors.badge}`}>
              {formatTypeName(activeItem.keyMomentType)}
            </div>
          )}

          {/* Score badge */}
          <div className="absolute bottom-1 right-1 bg-black/70 px-1.5 py-0.5 text-[10px] text-white rounded font-mono">
            {activeItem.visualInterestScore}/10
          </div>

          {/* Add indicator */}
          <div className="absolute inset-0 bg-green-500/20 flex items-center justify-center">
            <div className="bg-green-500 rounded-full p-2">
              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Sequence clip (reordering)
  if (activeItem.type === 'sequence') {
    const { clip } = activeItem;
    const typeColors = TYPE_COLORS[clip.clipType] || TYPE_COLORS.highlight;

    return (
      <div className={`w-40 rounded-lg overflow-hidden shadow-2xl ring-2 ${typeColors.bg} bg-gray-900`}>
        <div className="relative aspect-video">
          {clip.frameUrl ? (
            <img
              src={clip.frameUrl}
              alt={`${clip.clipType} clip`}
              className="w-full h-full object-cover"
              draggable={false}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gray-800 text-gray-600">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
          )}

          {/* Type badge */}
          <div className={`absolute top-1 left-1 px-1.5 py-0.5 text-[10px] font-medium text-white rounded ${typeColors.badge}`}>
            {clip.clipType}
          </div>

          {/* Duration badge */}
          <div className="absolute bottom-1 left-1 bg-black/70 px-1.5 py-0.5 text-[10px] text-white rounded font-mono">
            {formatDuration(clip.duration)}
          </div>

          {/* Reorder indicator */}
          <div className="absolute inset-0 bg-purple-500/20 flex items-center justify-center">
            <div className="bg-purple-500 rounded-full p-2">
              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}

export default AbstractDragOverlay;
