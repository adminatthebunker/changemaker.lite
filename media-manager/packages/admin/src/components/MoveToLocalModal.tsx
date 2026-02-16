import { useState, useEffect } from 'react';

interface LocalDirectory {
  type: string;
  label: string;
  path: string;
  subdirectories: Array<{ name: string; path: string }>;
}

interface MoveToLocalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (destinationType: string, subdirectory?: string) => void;
  itemCount: number;
  loading?: boolean;
}

export function MoveToLocalModal({
  isOpen,
  onClose,
  onConfirm,
  itemCount,
  loading,
}: MoveToLocalModalProps) {
  const [directories, setDirectories] = useState<LocalDirectory[]>([]);
  const [destinationType, setDestinationType] = useState('');
  const [subdirectory, setSubdirectory] = useState('');
  const [fetchingDirs, setFetchingDirs] = useState(false);

  useEffect(() => {
    if (isOpen) {
      fetchDirectories();
    } else {
      setDestinationType('');
      setSubdirectory('');
    }
  }, [isOpen]);

  const fetchDirectories = async () => {
    setFetchingDirs(true);
    try {
      const token = localStorage.getItem('accessToken');
      const response = await fetch('/api/admin/local-directories', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setDirectories(data.directories || []);
      if (data.directories?.length > 0) {
        setDestinationType(data.directories[0].type);
      }
    } catch (err) {
      console.error('Failed to fetch directories:', err);
    } finally {
      setFetchingDirs(false);
    }
  };

  const selectedDir = directories.find(d => d.type === destinationType);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-blue-500/20 rounded-full">
            <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
            </svg>
          </div>
          <h3 className="text-xl font-bold text-blue-400">Move to Local Library</h3>
        </div>

        <p className="text-gray-300 mb-4">
          Move {itemCount} video{itemCount !== 1 ? 's' : ''} from public gallery back to local library.
        </p>

        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3 mb-4">
          <p className="text-yellow-400 text-sm font-medium">
            Engagement data (views, upvotes, comments) will be preserved as historical stats on the video record.
          </p>
        </div>

        {fetchingDirs ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
          </div>
        ) : directories.length === 0 ? (
          <div className="text-center text-red-400 py-4">
            No local directories available. Check server configuration.
          </div>
        ) : (
          <>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-400 mb-2">
                Destination Directory
              </label>
              <select
                value={destinationType}
                onChange={(e) => {
                  setDestinationType(e.target.value);
                  setSubdirectory('');
                }}
                className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg
                  focus:outline-none focus:ring-2 focus:ring-blue-500"
                disabled={loading}
              >
                {directories.map((dir) => (
                  <option key={dir.type} value={dir.type}>
                    {dir.label}
                  </option>
                ))}
              </select>
            </div>

            {selectedDir && selectedDir.subdirectories.length > 0 && (
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-400 mb-2">
                  Subdirectory (Optional)
                </label>
                <select
                  value={subdirectory}
                  onChange={(e) => setSubdirectory(e.target.value)}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg
                    focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={loading}
                >
                  <option value="">Root directory</option>
                  {selectedDir.subdirectories.map((sub) => (
                    <option key={sub.path} value={sub.name}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="text-sm text-gray-500 mb-4">
              Destination: {selectedDir?.path}{subdirectory ? `/${subdirectory}` : ''}
            </div>
          </>
        )}

        <div className="flex justify-end gap-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg transition-colors"
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(destinationType, subdirectory || undefined)}
            disabled={!destinationType || loading || directories.length === 0}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600
              disabled:cursor-not-allowed rounded-lg transition-colors font-medium"
          >
            {loading ? 'Moving...' : `Move ${itemCount} Video${itemCount !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}
