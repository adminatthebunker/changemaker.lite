interface OperationResult {
  id: number;
  filename: string;
  success: boolean;
  error?: string;
}

interface OperationProgressModalProps {
  isOpen: boolean;
  operation: 'copy' | 'delete-public' | 'delete-local' | 'move-to-local' | 'move-to-inbox';
  total: number;
  completed: number;
  currentFile: string;
  results: OperationResult[];
  onClose: () => void;
  isComplete: boolean;
  onRunPublicScan?: () => void;
  scanLoading?: boolean;
}

export function OperationProgressModal({
  isOpen,
  operation,
  total,
  completed,
  currentFile,
  results,
  onClose,
  isComplete,
  onRunPublicScan,
  scanLoading,
}: OperationProgressModalProps) {
  if (!isOpen) return null;

  const operationLabels = {
    'copy': 'Copying to Public',
    'delete-public': 'Deleting from Public',
    'delete-local': 'Deleting from Local',
    'move-to-local': 'Moving to Local Library',
    'move-to-inbox': 'Moving to Inbox',
  };

  const successCount = results.filter(r => r.success).length;
  const failCount = results.filter(r => !r.success).length;
  const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg p-6 max-w-lg w-full mx-4 max-h-[80vh] flex flex-col">
        <h3 className="text-xl font-bold mb-4">
          {operationLabels[operation]}
        </h3>

        {/* Progress bar */}
        <div className="mb-4">
          <div className="flex justify-between text-sm text-gray-400 mb-2">
            <span>{completed} of {total} files</span>
            <span>{progressPercent}%</span>
          </div>
          <div className="h-3 bg-gray-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-purple-500 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Current file */}
        {!isComplete && currentFile && (
          <div className="text-sm text-gray-400 mb-4 truncate">
            <span className="animate-pulse">Processing:</span> {currentFile}
          </div>
        )}

        {/* Results summary */}
        {isComplete && (
          <div className="flex gap-4 mb-4">
            <div className="flex-1 bg-green-500/20 rounded-lg p-3 text-center">
              <div className="text-2xl font-bold text-green-400">{successCount}</div>
              <div className="text-sm text-green-400/80">Successful</div>
            </div>
            <div className="flex-1 bg-red-500/20 rounded-lg p-3 text-center">
              <div className="text-2xl font-bold text-red-400">{failCount}</div>
              <div className="text-sm text-red-400/80">Failed</div>
            </div>
          </div>
        )}

        {/* Scrollable results list */}
        {results.length > 0 && (
          <div className="flex-1 overflow-y-auto min-h-0 mb-4 max-h-64">
            <div className="space-y-2">
              {results.map((result, idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-2 p-2 rounded text-sm ${
                    result.success ? 'bg-green-500/10' : 'bg-red-500/10'
                  }`}
                >
                  {result.success ? (
                    <svg className="w-4 h-4 text-green-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4 text-red-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  )}
                  <span className="truncate flex-1">{result.filename}</span>
                  {result.error && (
                    <span className="text-red-400 text-xs truncate max-w-[150px]" title={result.error}>
                      {result.error}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Public scan prompt - show after delete/move operations */}
        {isComplete && onRunPublicScan && (operation === 'delete-public' || operation === 'move-to-local') && (
          <div className="mb-4 p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg">
            <p className="text-sm text-yellow-400 mb-2">
              Run a Public Scan to update the system with these changes.
            </p>
            <button
              onClick={onRunPublicScan}
              disabled={scanLoading}
              className="w-full px-4 py-2 bg-yellow-600 hover:bg-yellow-700 disabled:bg-gray-600
                disabled:cursor-not-allowed rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
            >
              {scanLoading ? (
                <>
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>
                  Running Scan...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  Run Public Scan
                </>
              )}
            </button>
          </div>
        )}

        {/* Close button - only enabled when complete */}
        <button
          onClick={onClose}
          disabled={!isComplete}
          className="w-full px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600
            disabled:cursor-not-allowed rounded-lg font-medium transition-colors"
        >
          {isComplete ? 'Close' : 'Processing...'}
        </button>
      </div>
    </div>
  );
}
