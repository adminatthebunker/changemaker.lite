import { useState, useEffect } from 'react';

interface Face {
  id: number;
  faceCropPath: string | null;
  gender: number | null;
  age: number | null;
}

interface Performer {
  id: number;
  name: string;
}

interface MergeFacesModalProps {
  faceIds: number[];
  authHeaders: Record<string, string>;
  onComplete: () => Promise<void>;
  onClose: () => void;
}

export function MergeFacesModal({
  faceIds,
  authHeaders,
  onComplete,
  onClose,
}: MergeFacesModalProps) {
  const [faces, setFaces] = useState<Face[]>([]);
  const [performers, setPerformers] = useState<Performer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [performerName, setPerformerName] = useState('');
  const [primaryFaceId, setPrimaryFaceId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Fetch face details and existing performers for autocomplete
  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);
      try {
        // Fetch face details
        const facePromises = faceIds.map(id =>
          fetch(`/api/admin/faces/${id}`, { headers: authHeaders })
            .then(res => res.json())
            .then(data => data.face)
        );
        const faceData = await Promise.all(facePromises);
        setFaces(faceData.filter(Boolean));
        setPrimaryFaceId(faceIds[0]);

        // Fetch performers for autocomplete
        const performersRes = await fetch('/api/admin/performers?limit=100', {
          headers: authHeaders,
        });
        if (performersRes.ok) {
          const data = await performersRes.json();
          setPerformers(data.performers || []);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load data');
      } finally {
        setIsLoading(false);
      }
    }

    fetchData();
  }, [faceIds, authHeaders]);

  const handleMerge = async () => {
    if (!performerName.trim()) {
      setError('Please enter a performer name');
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/faces/merge', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          faceIds,
          performerName: performerName.trim(),
          primaryFaceId,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to merge faces');
      }

      await onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge faces');
    } finally {
      setIsSaving(false);
    }
  };

  // Filter performers by search
  const filteredPerformers = performerName
    ? performers.filter(p =>
        p.name.toLowerCase().includes(performerName.toLowerCase())
      )
    : performers.slice(0, 10);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold text-white">
            {faceIds.length === 1 ? 'Name Face' : `Merge ${faceIds.length} Faces`}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white"
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center h-32">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
          </div>
        ) : (
          <>
            {/* Selected faces */}
            <div className="mb-4">
              <label className="block text-sm text-gray-400 mb-2">Selected Faces</label>
              <div className="flex flex-wrap gap-2">
                {faces.map(face => {
                  const imageUrl = face.faceCropPath
                    ? `/api/faces/crops${face.faceCropPath.replace(/^.*\/face_crops/, '')}`
                    : null;

                  return (
                    <button
                      key={face.id}
                      onClick={() => setPrimaryFaceId(face.id)}
                      className={`relative rounded-full overflow-hidden transition-all ${
                        primaryFaceId === face.id
                          ? 'ring-2 ring-purple-500 ring-offset-2 ring-offset-gray-800'
                          : 'opacity-60 hover:opacity-100'
                      }`}
                    >
                      {imageUrl ? (
                        <img
                          src={imageUrl}
                          alt="Face"
                          className="w-14 h-14 object-cover"
                        />
                      ) : (
                        <div className="w-14 h-14 bg-gray-700 flex items-center justify-center">
                          <span className="text-gray-400 text-xs">?</span>
                        </div>
                      )}
                      {primaryFaceId === face.id && (
                        <div className="absolute bottom-0 left-0 right-0 bg-purple-600 text-white text-[10px] text-center py-0.5">
                          Primary
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                Click to set primary face (used as performer thumbnail)
              </p>
            </div>

            {/* Performer name input */}
            <div className="mb-4">
              <label className="block text-sm text-gray-400 mb-2">Performer Name</label>
              <input
                type="text"
                value={performerName}
                onChange={e => setPerformerName(e.target.value)}
                placeholder="Enter or search performer name..."
                className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded text-white placeholder-gray-400 focus:outline-none focus:border-purple-500"
                autoFocus
              />
            </div>

            {/* Existing performers autocomplete */}
            {filteredPerformers.length > 0 && performerName && (
              <div className="mb-4">
                <label className="block text-xs text-gray-500 mb-1">Existing performers:</label>
                <div className="flex flex-wrap gap-1">
                  {filteredPerformers.slice(0, 8).map(p => (
                    <button
                      key={p.id}
                      onClick={() => setPerformerName(p.name)}
                      className={`px-2 py-1 text-xs rounded transition-colors ${
                        performerName === p.name
                          ? 'bg-purple-600 text-white'
                          : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Error message */}
            {error && (
              <div className="mb-4 p-3 bg-red-900/50 border border-red-500 rounded text-red-300 text-sm">
                {error}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={onClose}
                className="flex-1 px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleMerge}
                disabled={!performerName.trim() || isSaving}
                className="flex-1 px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:bg-gray-600 disabled:cursor-not-allowed rounded text-white"
              >
                {isSaving ? 'Saving...' : faceIds.length === 1 ? 'Save' : 'Merge'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
