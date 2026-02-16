import { useState, useEffect } from 'react';

interface Face {
  id: number;
  performerId: number | null;
  performerName: string | null;
  gender: number | null;
  age: number | null;
  detectionScore: number | null;
  faceCropPath: string | null;
  sourceFrame: string | null;
  sourceVideo: string | null;
  sourceDigestId: number | null;
  frameTimestamp: number | null;
  isVerified: boolean;
}

interface Performer {
  id: number;
  name: string;
}

interface Suggestion {
  performerId: number;
  performerName: string;
  matchingFaces: number;
  avgSimilarity: number;
  highestSimilarity: number;
  representativeFaceCropPath: string | null;
}

interface FaceDetailPanelProps {
  faceId: number;
  authHeaders: Record<string, string>;
  onAssign: (faceId: number, performerName: string) => Promise<void>;
  onDelete: (faceId: number) => Promise<void>;
  onClose: () => void;
}

export function FaceDetailPanel({
  faceId,
  authHeaders,
  onAssign,
  onDelete,
  onClose,
}: FaceDetailPanelProps) {
  const [face, setFace] = useState<Face | null>(null);
  const [performer, setPerformer] = useState<Performer | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Fetch face details
  useEffect(() => {
    async function fetchFaceDetails() {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch(`/api/admin/faces/${faceId}`, {
          headers: authHeaders,
        });

        if (!response.ok) {
          throw new Error('Failed to fetch face details');
        }

        const data = await response.json();
        setFace(data.face);
        setPerformer(data.performer);
        setSuggestions(data.suggestions || []);
        setNewName(data.performer?.name || '');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setIsLoading(false);
      }
    }

    fetchFaceDetails();
  }, [faceId, authHeaders]);

  const handleSave = async () => {
    if (!newName.trim()) return;

    setIsSaving(true);
    try {
      await onAssign(faceId, newName.trim());
    } finally {
      setIsSaving(false);
    }
  };

  const handleSuggestionClick = (suggestion: Suggestion) => {
    setNewName(suggestion.performerName);
  };

  const imageUrl = face?.faceCropPath
    ? `/api/faces/crops${face.faceCropPath.replace(/^.*\/face_crops/, '')}`
    : null;

  const genderLabel = face?.gender === 0 ? 'Female' : face?.gender === 1 ? 'Male' : 'Unknown';

  if (isLoading) {
    return (
      <div className="bg-gray-800 rounded-lg p-4 h-full">
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-500"></div>
        </div>
      </div>
    );
  }

  if (error || !face) {
    return (
      <div className="bg-gray-800 rounded-lg p-4 h-full">
        <p className="text-red-400 text-sm">{error || 'Face not found'}</p>
        <button onClick={onClose} className="mt-2 text-gray-400 hover:text-white text-sm">
          Close
        </button>
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-lg p-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-white">Face Details</h3>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-white"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Face image */}
      <div className="flex justify-center mb-4">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="Face"
            className="w-32 h-32 rounded-full object-cover border-2 border-gray-600"
          />
        ) : (
          <div className="w-32 h-32 rounded-full bg-gray-700 flex items-center justify-center">
            <span className="text-gray-400">No image</span>
          </div>
        )}
      </div>

      {/* Face info */}
      <div className="space-y-2 mb-4 text-sm">
        <div className="flex justify-between">
          <span className="text-gray-400">Gender:</span>
          <span className="text-white">{genderLabel}</span>
        </div>
        {face.age && (
          <div className="flex justify-between">
            <span className="text-gray-400">Age:</span>
            <span className="text-white">~{face.age}</span>
          </div>
        )}
        {face.detectionScore && (
          <div className="flex justify-between">
            <span className="text-gray-400">Confidence:</span>
            <span className="text-white">{(face.detectionScore * 100).toFixed(1)}%</span>
          </div>
        )}
        {face.isVerified && (
          <div className="flex justify-between">
            <span className="text-gray-400">Status:</span>
            <span className="text-green-400">Verified</span>
          </div>
        )}
      </div>

      {/* Current performer */}
      {performer && (
        <div className="mb-4 p-2 bg-gray-700 rounded">
          <span className="text-xs text-gray-400">Current:</span>
          <p className="text-white font-medium">{performer.name}</p>
        </div>
      )}

      {/* Name input */}
      <div className="mb-4">
        <label className="block text-sm text-gray-400 mb-1">
          {performer ? 'Rename' : 'Assign name'}
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="Enter performer name..."
            className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white placeholder-gray-400 focus:outline-none focus:border-purple-500 text-sm"
          />
          <button
            onClick={handleSave}
            disabled={!newName.trim() || isSaving}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:bg-gray-600 disabled:cursor-not-allowed rounded text-white text-sm"
          >
            {isSaving ? '...' : 'Save'}
          </button>
        </div>
      </div>

      {/* Suggestions */}
      {suggestions.length > 0 && (
        <div className="mb-4">
          <h4 className="text-sm text-gray-400 mb-2">Suggestions</h4>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {suggestions.map(suggestion => (
              <button
                key={suggestion.performerId}
                onClick={() => handleSuggestionClick(suggestion)}
                className="w-full flex items-center gap-2 p-2 bg-gray-700 hover:bg-gray-600 rounded text-left"
              >
                {suggestion.representativeFaceCropPath && (
                  <img
                    src={`/api/faces/crops${suggestion.representativeFaceCropPath.replace(/^.*\/face_crops/, '')}`}
                    alt=""
                    className="w-8 h-8 rounded-full object-cover"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm truncate">{suggestion.performerName}</p>
                  <p className="text-xs text-gray-400">
                    {(suggestion.highestSimilarity * 100).toFixed(0)}% match
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Source info */}
      {face.sourceDigestId && (
        <div className="text-xs text-gray-500 mb-4">
          From digest #{face.sourceDigestId}
          {face.frameTimestamp !== null && ` at ${face.frameTimestamp}s`}
        </div>
      )}

      {/* Actions */}
      <div className="mt-auto pt-4 border-t border-gray-700">
        <button
          onClick={() => onDelete(faceId)}
          className="w-full px-4 py-2 bg-red-600/20 hover:bg-red-600/40 text-red-400 rounded text-sm"
        >
          Delete Face
        </button>
      </div>
    </div>
  );
}
