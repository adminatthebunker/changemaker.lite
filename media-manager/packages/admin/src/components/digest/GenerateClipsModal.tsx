import { useState, useEffect } from 'react';

interface GenerateClipsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerate: (options: { generateScenes: boolean; generateClips: boolean }) => Promise<void>;
  sceneCount: number;
  clipCount: number;
  isStarting?: boolean;
}

export function GenerateClipsModal({
  isOpen,
  onClose,
  onGenerate,
  sceneCount,
  clipCount,
  isStarting = false,
}: GenerateClipsModalProps) {
  const [generateScenes, setGenerateScenes] = useState(true);
  const [generateClips, setGenerateClips] = useState(true);

  // Reset state when modal opens - initialize based on available data
  useEffect(() => {
    if (isOpen) {
      setGenerateScenes(sceneCount > 0);
      setGenerateClips(clipCount > 0);
    }
  }, [isOpen, sceneCount, clipCount]);

  const handleGenerate = async () => {
    await onGenerate({ generateScenes, generateClips });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70"
        onClick={isStarting ? undefined : onClose}
      />

      {/* Modal */}
      <div className="relative bg-gray-800 rounded-lg shadow-xl max-w-md w-full mx-4 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-700">
          <h3 className="text-lg font-semibold text-white">Generate Clips</h3>
        </div>

        {/* Content */}
        <div className="px-6 py-4">
          <div className="space-y-4">
            <p className="text-sm text-gray-300">
              Select which clips to generate:
            </p>

            {/* Scenes option */}
            <label className="flex items-start gap-3 p-3 bg-gray-700/50 rounded-lg cursor-pointer hover:bg-gray-700 transition-colors">
              <input
                type="checkbox"
                checked={generateScenes}
                onChange={(e) => setGenerateScenes(e.target.checked)}
                disabled={sceneCount === 0 || isStarting}
                className="mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-600 text-cyan-500 focus:ring-cyan-500"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-white font-medium">Extract Scenes</span>
                  <span className="text-sm text-gray-400">{sceneCount} scenes</span>
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  Creates a folder with each detected scene as a separate video file
                </p>
                {sceneCount === 0 && (
                  <p className="text-xs text-red-400 mt-1">No scene detection data available</p>
                )}
              </div>
            </label>

            {/* Clips option */}
            <label className="flex items-start gap-3 p-3 bg-gray-700/50 rounded-lg cursor-pointer hover:bg-gray-700 transition-colors">
              <input
                type="checkbox"
                checked={generateClips}
                onChange={(e) => setGenerateClips(e.target.checked)}
                disabled={clipCount === 0 || isStarting}
                className="mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-600 text-cyan-500 focus:ring-cyan-500"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-white font-medium">Extract Selected Clips</span>
                  <span className="text-sm text-gray-400">{clipCount} clips</span>
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  Creates a folder with your selected clips as separate video files
                </p>
                {clipCount === 0 && (
                  <p className="text-xs text-red-400 mt-1">No clips selected</p>
                )}
              </div>
            </label>

            {/* Output info */}
            <div className="p-3 bg-gray-900/50 rounded-lg text-xs text-gray-400">
              <p className="font-medium text-gray-300 mb-1">Output folders:</p>
              {generateScenes && sceneCount > 0 && (
                <p className="ml-2">• <span className="text-cyan-400">Scenes - [VideoName] - [Date]</span></p>
              )}
              {generateClips && clipCount > 0 && (
                <p className="ml-2">• <span className="text-cyan-400">Clips - [VideoName] - [Date]</span></p>
              )}
            </div>

            {/* Info about background processing */}
            <div className="p-3 bg-cyan-900/20 border border-cyan-800/30 rounded-lg text-xs text-cyan-300">
              <p>Generation will run in the background. You can navigate away and track progress in the Jobs sidebar.</p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-700 flex justify-end gap-3">
          <button
            onClick={onClose}
            disabled={isStarting}
            className="px-4 py-2 text-sm text-gray-300 hover:text-white transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleGenerate}
            disabled={
              isStarting ||
              (!generateScenes && !generateClips) ||
              (generateScenes && sceneCount === 0) ||
              (generateClips && clipCount === 0)
            }
            className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
          >
            {isStarting ? (
              <>
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Starting...
              </>
            ) : (
              'Generate'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
