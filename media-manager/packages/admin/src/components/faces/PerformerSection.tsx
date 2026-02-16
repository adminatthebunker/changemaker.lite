import { useState, DragEvent } from 'react';
import { FaceThumbnail } from './FaceThumbnail';

interface Face {
  id: number;
  performerId: number | null;
  gender: number | null;
  age: number | null;
  faceCropPath: string | null;
  isVerified: boolean;
}

interface Performer {
  id: number;
  name: string;
  slug: string;
  gender: number | null;
  faceCount: number;
  videoCount: number;
  isPublic: boolean;
  primaryFaceId: number | null;
  faces: Face[];
}

interface PerformerSectionProps {
  title: string;
  performers: Performer[];
  selectedFaces: Set<number>;
  onFaceClick: (faceId: number, shiftKey: boolean) => void;
  onDropFaces?: (faceIds: number[], performerId: number, performerName: string) => void;
  onAutoMatch?: (performerId: number, performerName: string) => void;
  onTogglePublic?: (performerId: number, isPublic: boolean) => void;
  autoMatchingPerformerId?: number | null;
}

export function PerformerSection({
  title,
  performers,
  selectedFaces,
  onFaceClick,
  onDropFaces,
  onAutoMatch,
  onTogglePublic,
  autoMatchingPerformerId,
}: PerformerSectionProps) {
  const [dragOverPerformerId, setDragOverPerformerId] = useState<number | null>(null);

  const handleDragOver = (e: DragEvent<HTMLDivElement>, performerId: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverPerformerId(performerId);
  };

  const handleDragLeave = () => {
    setDragOverPerformerId(null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, performer: Performer) => {
    e.preventDefault();
    setDragOverPerformerId(null);

    try {
      const data = JSON.parse(e.dataTransfer.getData('application/json'));
      // Support both single faceId (legacy) and faceIds array (multi-select)
      const faceIds: number[] = data.faceIds || (data.faceId ? [data.faceId] : []);
      if (faceIds.length > 0 && onDropFaces) {
        onDropFaces(faceIds, performer.id, performer.name);
      }
    } catch (err) {
      console.error('Failed to parse drop data:', err);
    }
  };

  return (
    <div>
      <h3 className="text-sm font-medium text-gray-400 mb-3">
        {title} ({performers.length})
      </h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {performers.map(performer => {
          // Find the primary face or the first face
          const primaryFace = performer.faces.find(f => f.id === performer.primaryFaceId)
            || performer.faces[0];

          const faceCount = performer.faceCount || performer.faces.length;
          const hasSelectedFaces = performer.faces.some(f => selectedFaces.has(f.id));
          const isDragOver = dragOverPerformerId === performer.id;

          return (
            <div
              key={performer.id}
              onDragOver={(e) => handleDragOver(e, performer.id)}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, performer)}
              className={`
                bg-gray-800 rounded-lg p-3 hover:bg-gray-750 transition-all
                ${hasSelectedFaces ? 'ring-1 ring-purple-500' : ''}
                ${isDragOver ? 'ring-2 ring-green-500 bg-green-900/20 scale-105' : ''}
              `}
            >
              {/* Performer thumbnail */}
              <div className="flex justify-center mb-2">
                {primaryFace ? (
                  <FaceThumbnail
                    face={primaryFace}
                    isSelected={selectedFaces.has(primaryFace.id)}
                    onClick={(e) => onFaceClick(primaryFace.id, e.shiftKey)}
                    size="large"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-gray-700 flex items-center justify-center">
                    <span className="text-gray-400 text-xl">?</span>
                  </div>
                )}
              </div>

              {/* Performer name */}
              <div className="text-center">
                <p className="text-white font-medium text-sm truncate" title={performer.name}>
                  {performer.name}
                </p>
                <p className="text-gray-400 text-xs">
                  {faceCount} face{faceCount !== 1 ? 's' : ''}
                  {onTogglePublic ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePublic(performer.id, !performer.isPublic);
                      }}
                      className={`ml-1.5 inline-flex items-center ${performer.isPublic ? 'text-green-400 hover:text-green-300' : 'text-gray-600 hover:text-gray-400'}`}
                      title={performer.isPublic ? 'Visible in public gallery (click to hide)' : 'Hidden from public gallery (click to show)'}
                    >
                      {performer.isPublic ? '👁' : '👁‍🗨'}
                    </button>
                  ) : performer.isPublic ? (
                    <span className="ml-1 text-green-400" title="Public">*</span>
                  ) : null}
                </p>
                {/* Auto-match button */}
                {onAutoMatch && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAutoMatch(performer.id, performer.name);
                    }}
                    disabled={autoMatchingPerformerId === performer.id}
                    className="mt-1.5 px-2 py-0.5 text-xs bg-blue-600/30 hover:bg-blue-600/50 text-blue-400 rounded border border-blue-600/30 disabled:opacity-50 disabled:cursor-wait"
                    title="Find and assign matching faces from unknown faces"
                  >
                    {autoMatchingPerformerId === performer.id ? (
                      <span className="flex items-center gap-1">
                        <span className="animate-spin">⟳</span> Finding...
                      </span>
                    ) : (
                      '🔍 Find Matches'
                    )}
                  </button>
                )}
              </div>

              {/* Additional faces (collapsed) */}
              {performer.faces.length > 1 && (
                <div className="mt-2 flex justify-center gap-1 flex-wrap">
                  {performer.faces.slice(0, 5).map(face => {
                    if (face.id === primaryFace?.id) return null;
                    return (
                      <FaceThumbnail
                        key={face.id}
                        face={face}
                        isSelected={selectedFaces.has(face.id)}
                        onClick={(e) => onFaceClick(face.id, e.shiftKey)}
                        size="small"
                      />
                    );
                  })}
                  {performer.faces.length > 5 && (
                    <div className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center text-xs text-gray-400">
                      +{performer.faces.length - 5}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
