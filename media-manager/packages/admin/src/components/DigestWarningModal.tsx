interface VideoInDigest {
  id: number;
  filename: string;
  digestStatus: string;
}

interface DigestWarningModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  videosInDigest: VideoInDigest[];
  loading?: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  extracting: 'Extracting Frames',
  analyzing: 'Analyzing',
  transcribing: 'Transcribing',
  synthesizing: 'Synthesizing',
  completed: 'Completed',
};

export function DigestWarningModal({
  isOpen,
  onClose,
  onConfirm,
  videosInDigest,
  loading,
}: DigestWarningModalProps) {
  if (!isOpen) return null;

  const inProgressCount = videosInDigest.filter(v =>
    ['pending', 'scene_detection', 'extracting', 'analyzing', 'face_detection', 'transcribing', 'segmenting', 'synthesizing'].includes(v.digestStatus)
  ).length;
  const completedCount = videosInDigest.filter(v => v.digestStatus === 'completed').length;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg p-6 max-w-lg w-full mx-4">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-amber-500/20 rounded-full">
            <svg className="w-6 h-6 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h3 className="text-xl font-bold text-amber-400">Videos in Digest System</h3>
        </div>

        <p className="text-gray-300 mb-4">
          {videosInDigest.length === 1
            ? 'This video is part of the digest system.'
            : `${videosInDigest.length} videos are part of the digest system.`}
        </p>

        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 mb-4">
          <p className="text-amber-400 text-sm font-medium mb-2">Moving these videos may:</p>
          <ul className="text-amber-300 text-sm list-disc list-inside space-y-1">
            {inProgressCount > 0 && (
              <li>Interrupt {inProgressCount} digest{inProgressCount !== 1 ? 's' : ''} currently being processed</li>
            )}
            {completedCount > 0 && (
              <li>Break generated clips that reference the original video path</li>
            )}
            <li>Orphan any digest compilations using clips from these videos</li>
          </ul>
        </div>

        <div className="mb-4 max-h-48 overflow-y-auto">
          <p className="text-gray-400 text-sm mb-2">Affected videos:</p>
          <div className="space-y-2">
            {videosInDigest.map(video => (
              <div key={video.id} className="flex items-center justify-between bg-gray-700/50 rounded px-3 py-2">
                <span className="text-gray-300 text-sm truncate flex-1 mr-2" title={video.filename}>
                  {video.filename}
                </span>
                <span className={`text-xs px-2 py-0.5 rounded ${
                  video.digestStatus === 'completed'
                    ? 'bg-green-600/30 text-green-400'
                    : 'bg-cyan-600/30 text-cyan-400'
                }`}>
                  {STATUS_LABELS[video.digestStatus] || video.digestStatus}
                </span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-gray-400 text-sm mb-4">
          It is recommended to finish processing or remove these videos from the digest system before moving them.
        </p>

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
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:bg-gray-600
              disabled:cursor-not-allowed rounded-lg transition-colors font-medium"
          >
            {loading ? 'Processing...' : 'Move Anyway'}
          </button>
        </div>
      </div>
    </div>
  );
}
