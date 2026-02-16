import { MouseEvent, DragEvent } from 'react';

interface Face {
  id: number;
  performerId: number | null;
  gender: number | null;
  age: number | null;
  faceCropPath: string | null;
  isVerified: boolean;
}

interface FaceThumbnailProps {
  face: Face;
  isSelected: boolean;
  onClick: (e: MouseEvent) => void;
  size?: 'small' | 'medium' | 'large';
  showLabel?: boolean;
  label?: string;
  draggable?: boolean;
  onDragStart?: (e: DragEvent, faceId: number) => void;
  selectedCount?: number; // Show badge with count when dragging multiple
}

export function FaceThumbnail({
  face,
  isSelected,
  onClick,
  size = 'medium',
  showLabel = false,
  label,
  draggable = false,
  onDragStart,
  selectedCount,
}: FaceThumbnailProps) {
  const sizeClasses = {
    small: 'w-12 h-12',
    medium: 'w-16 h-16',
    large: 'w-20 h-20',
  };

  const imageUrl = face.faceCropPath
    ? `/api/faces/crops${face.faceCropPath.replace(/^.*\/face_crops/, '')}`
    : null;

  const genderLabel = face.gender === 0 ? 'F' : face.gender === 1 ? 'M' : '?';
  const genderColor = face.gender === 0 ? 'text-pink-400' : face.gender === 1 ? 'text-blue-400' : 'text-gray-400';

  const handleDragStart = (e: DragEvent<HTMLButtonElement>) => {
    if (!draggable) return;

    // If callback provided, let parent handle the data (for multi-select)
    // Otherwise, set single face ID
    if (onDragStart) {
      onDragStart(e, face.id);
    } else {
      e.dataTransfer.setData('application/json', JSON.stringify({ faceIds: [face.id] }));
      e.dataTransfer.effectAllowed = 'move';
    }
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        onClick={onClick}
        draggable={draggable}
        onDragStart={handleDragStart}
        className={`
          relative rounded-full overflow-hidden transition-all
          ${sizeClasses[size]}
          ${isSelected
            ? 'ring-2 ring-purple-500 ring-offset-2 ring-offset-gray-800'
            : 'hover:ring-2 hover:ring-gray-500 hover:ring-offset-1 hover:ring-offset-gray-800'
          }
          ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}
        `}
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="Face"
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full bg-gray-700 flex items-center justify-center">
            <span className="text-gray-400 text-xs">?</span>
          </div>
        )}

        {/* Selection indicator */}
        {isSelected && (
          <div className="absolute inset-0 bg-purple-500/20 flex items-center justify-center">
            <svg className="w-6 h-6 text-purple-400" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
          </div>
        )}

        {/* Verified badge */}
        {face.isVerified && (
          <div className="absolute top-0 right-0 w-4 h-4 bg-green-500 rounded-full flex items-center justify-center">
            <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
          </div>
        )}

        {/* Multi-select count badge */}
        {isSelected && selectedCount && selectedCount > 1 && (
          <div className="absolute top-0 left-0 min-w-5 h-5 px-1 bg-purple-600 rounded-full flex items-center justify-center text-[10px] font-bold text-white shadow-lg">
            {selectedCount}
          </div>
        )}

        {/* Gender indicator */}
        <div className={`absolute bottom-0 left-0 right-0 text-center text-[10px] font-bold ${genderColor} bg-black/50 py-0.5`}>
          {genderLabel}{face.age ? ` ${face.age}` : ''}
        </div>
      </button>

      {/* Label */}
      {showLabel && label && (
        <span className="text-xs text-gray-400 text-center truncate w-full max-w-[80px]">
          {label}
        </span>
      )}
    </div>
  );
}
