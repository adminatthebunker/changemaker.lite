// React import not needed for modern JSX transform

export interface FaceData {
  id: number;
  cropUrl: string | null;
  gender: 'F' | 'M' | null;
  performerId: number | null;
  performerName: string | null;
}

interface FaceThumbnailRowProps {
  faces: FaceData[];
  maxVisible?: number;
  size?: 'sm' | 'md';
}

export function FaceThumbnailRow({ faces, maxVisible = 4, size = 'sm' }: FaceThumbnailRowProps) {
  if (faces.length === 0) return null;

  const visibleFaces = faces.slice(0, maxVisible);
  const overflowCount = faces.length - maxVisible;
  const sizeClass = size === 'sm' ? 'w-6 h-6' : 'w-8 h-8';
  const fontSize = size === 'sm' ? 'text-[8px]' : 'text-[10px]';

  return (
    <div className="flex items-center gap-0.5">
      {visibleFaces.map((face) => (
        <div
          key={face.id}
          className={`relative ${sizeClass} rounded-full overflow-hidden border-2 ${
            face.gender === 'F' ? 'border-pink-400' : face.gender === 'M' ? 'border-blue-400' : 'border-gray-400'
          }`}
          title={face.performerName || `Unknown ${face.gender || '?'}`}
        >
          {face.cropUrl ? (
            <img
              src={face.cropUrl}
              alt={face.performerName || 'Face'}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full bg-gray-700 flex items-center justify-center">
              <span className={`${fontSize} text-gray-400 font-medium`}>
                {face.gender || '?'}
              </span>
            </div>
          )}
        </div>
      ))}
      {overflowCount > 0 && (
        <div
          className={`${sizeClass} rounded-full bg-gray-700 border-2 border-gray-500 flex items-center justify-center`}
          title={`${overflowCount} more`}
        >
          <span className={`${fontSize} text-gray-300 font-medium`}>+{overflowCount}</span>
        </div>
      )}
    </div>
  );
}
