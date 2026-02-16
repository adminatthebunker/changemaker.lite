interface GroupFaceThumbnailProps {
  face: {
    id: number;
    faceCropPath: string | null;
    gender: number | null;
    age: number | null;
    detectionScore: number | null;
    similarityToCentroid: number;
    isOutlier: boolean;
  };
  isSelected: boolean;
  onClick: (e: React.MouseEvent) => void;
  showSimilarity?: boolean;
  size?: 'small' | 'medium' | 'large';
}

export function GroupFaceThumbnail({
  face,
  isSelected,
  onClick,
  showSimilarity = true,
  size = 'medium',
}: GroupFaceThumbnailProps) {
  const sizeClasses = {
    small: 'w-12 h-12',
    medium: 'w-16 h-16',
    large: 'w-20 h-20',
  };

  const imageUrl = face.faceCropPath
    ? `/api/faces/crops${face.faceCropPath.replace(/^.*\/face_crops/, '')}`
    : null;

  const similarityPercent = Math.round(face.similarityToCentroid * 100);

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        onClick={onClick}
        className={`relative ${sizeClasses[size]} rounded-full overflow-hidden transition-all ${
          isSelected
            ? 'ring-2 ring-purple-500 ring-offset-2 ring-offset-gray-800'
            : face.isOutlier
            ? 'ring-2 ring-orange-500/70'
            : 'hover:ring-2 hover:ring-gray-500'
        }`}
        title={`Similarity: ${similarityPercent}%${face.isOutlier ? ' (outlier)' : ''}`}
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="Face"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gray-700 flex items-center justify-center text-gray-400 text-xs">
            ?
          </div>
        )}

        {/* Selection overlay */}
        {isSelected && (
          <div className="absolute inset-0 bg-purple-500/30 flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
          </div>
        )}

        {/* Outlier warning indicator */}
        {face.isOutlier && !isSelected && (
          <div className="absolute top-0 right-0 w-4 h-4 bg-orange-500 rounded-full flex items-center justify-center text-white text-xs font-bold">
            !
          </div>
        )}
      </button>

      {/* Similarity score */}
      {showSimilarity && (
        <span
          className={`text-xs ${
            face.isOutlier
              ? 'text-orange-400'
              : similarityPercent >= 80
              ? 'text-green-400'
              : similarityPercent >= 60
              ? 'text-gray-400'
              : 'text-yellow-400'
          }`}
        >
          {similarityPercent}%
        </span>
      )}
    </div>
  );
}
