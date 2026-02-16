import { useEffect } from 'react';
import { useReactionDetail } from '../../hooks/useMyReactions';
import { useQuickieGeneration } from '../../hooks/useQuickieGeneration';
import { useAuth } from '../../contexts/AuthContext';
import { REACTION_CONFIG } from '../../constants/reactions';
import { formatRelativeTime } from '../../utils/dateFormat';
import type { ReactionType, ReactionDetail, QuickieCooldownResponse, QuickieGenerationProgress } from '../../types';

function truncateTitle(title: string, maxLength: number = 40): string {
  // Clean up filename - remove extension and metadata tags
  const cleaned = title
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.substring(0, maxLength - 3) + '...';
}

interface ReactionItemProps {
  reaction: ReactionDetail;
  config: typeof REACTION_CONFIG[ReactionType];
  onClick: () => void;
  canGenerateQuickie: boolean;
  cooldown: QuickieCooldownResponse | null;
  isGenerating: boolean;
  progress: QuickieGenerationProgress | null;
  onGenerateQuickie: (reactionId: number) => void;
}

function ReactionItem({
  reaction,
  config,
  onClick,
  canGenerateQuickie,
  cooldown,
  isGenerating,
  progress,
  onGenerateQuickie,
}: ReactionItemProps) {
  const canGenerate = canGenerateQuickie && cooldown?.canGenerate && !isGenerating;

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={onClick}
        className="flex-1 flex items-center gap-3 p-3 rounded-lg bg-gray-800 hover:bg-gray-750 transition-all hover:scale-[1.01] text-left"
      >
        {/* Thumbnail */}
        <div className="relative w-20 h-12 flex-shrink-0 rounded-lg overflow-hidden bg-gray-700">
          {reaction.thumbnailPath ? (
            <img
              src={`/api/public/media/${reaction.mediaId}/thumbnail`}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-500">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
          )}

          {/* Timestamp badge on thumbnail */}
          <div className={`absolute bottom-1 right-1 px-1.5 py-0.5 ${config.bgColor} text-white text-xs font-bold rounded`}>
            {reaction.formattedTime}
          </div>
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <h4 className="text-white text-sm font-medium truncate" title={reaction.mediaFilename}>
            {truncateTitle(reaction.mediaFilename)}
          </h4>
          <div className="flex items-center gap-2 text-xs text-gray-400 mt-1">
            <span>{formatRelativeTime(reaction.createdAt)}</span>
            <span className="text-gray-600">at</span>
            <span className={`${config.bgColor} bg-opacity-30 text-${config.color}-300 px-1.5 py-0.5 rounded`}>
              {reaction.formattedTime}
            </span>
          </div>
        </div>

        {/* Arrow indicator */}
        <div className="flex-shrink-0 text-gray-500">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </div>
      </button>

      {/* Generate Quickie button */}
      {canGenerateQuickie && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onGenerateQuickie(reaction.id);
          }}
          disabled={!canGenerate}
          className={`flex-shrink-0 px-3 py-2 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
            canGenerate
              ? 'bg-green-600 hover:bg-green-500 text-white'
              : 'bg-gray-700 text-gray-400 cursor-not-allowed'
          }`}
          title={
            isGenerating
              ? `Generating... ${progress?.percent || 0}%`
              : cooldown?.canGenerate
                ? 'Generate 60s clip centered on this moment'
                : `Cooldown: ${cooldown?.remainingSeconds || 0}s`
          }
        >
          {isGenerating ? (
            <>
              <div className="animate-spin h-3 w-3 border-2 border-white border-t-transparent rounded-full" />
              <span>{progress?.percent || 0}%</span>
            </>
          ) : (
            <>
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 10-4.243 4.243 3 3 0 004.243-4.243zm0-5.758a3 3 0 10-4.243-4.243 3 3 0 004.243 4.243z" />
              </svg>
              <span>Quickie</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}

// Floating progress toast component
function ProgressToast({ progress, onClose }: { progress: QuickieGenerationProgress; onClose: () => void }) {
  const isComplete = progress.stage === 'completed';
  const isFailed = progress.stage === 'failed';

  // Auto-close on completion after 3 seconds
  useEffect(() => {
    if (isComplete) {
      const timer = setTimeout(onClose, 3000);
      return () => clearTimeout(timer);
    }
  }, [isComplete, onClose]);

  return (
    <div className="fixed bottom-4 right-4 bg-gray-800 rounded-lg p-4 shadow-xl z-[60] w-72 border border-gray-700">
      <div className="flex items-center gap-3">
        {isComplete ? (
          <div className="flex-shrink-0 w-5 h-5 bg-green-500 rounded-full flex items-center justify-center">
            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          </div>
        ) : isFailed ? (
          <div className="flex-shrink-0 w-5 h-5 bg-red-500 rounded-full flex items-center justify-center">
            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
        ) : (
          <div className="animate-spin h-5 w-5 border-2 border-purple-500 border-t-transparent rounded-full flex-shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <div className="text-white text-sm font-medium">
            {isComplete ? 'Quickie Created!' : isFailed ? 'Generation Failed' : 'Generating Quickie...'}
          </div>
          <div className="text-gray-400 text-xs truncate">{progress.message}</div>
        </div>
        <button
          onClick={onClose}
          className="flex-shrink-0 p-1 hover:bg-gray-700 rounded transition-colors"
        >
          <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      {!isComplete && !isFailed && (
        <div className="mt-3 h-1.5 bg-gray-700 rounded-full overflow-hidden">
          <div
            className="h-full bg-purple-500 transition-all duration-300 ease-out"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      )}
    </div>
  );
}

interface ReactionDetailModalProps {
  isOpen: boolean;
  reactionType: ReactionType | null;
  onClose: () => void;
  onSelectReaction: (mediaId: number, timestamp: number) => void;
}

export function ReactionDetailModal({ isOpen, reactionType, onClose, onSelectReaction }: ReactionDetailModalProps) {
  const { user } = useAuth();
  const { reactions, total, hasMore, loading, loadingMore, error, loadMore, refresh } = useReactionDetail(reactionType);
  const {
    generateQuickie,
    checkCooldown,
    generating,
    generatingReactionId,
    progress,
    cooldown,
    clearError,
  } = useQuickieGeneration();

  // Check if user can generate quickies (trusted or admin)
  const canGenerateQuickie = Boolean(user && (user.isTrusted || user.role === 'admin'));

  // Fetch cooldown status when modal opens
  useEffect(() => {
    if (isOpen && canGenerateQuickie) {
      checkCooldown();
    }
  }, [isOpen, canGenerateQuickie, checkCooldown]);

  // Close on escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleGenerateQuickie = async (reactionId: number) => {
    await generateQuickie(reactionId);
  };

  if (!isOpen || !reactionType) return null;

  const config = REACTION_CONFIG[reactionType];

  return (
    <>
      <div
        className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="bg-gray-900 rounded-xl w-full max-w-lg max-h-[80vh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-gray-800">
            <div className="flex items-center gap-3">
              <span className="text-2xl">{config.emoji}</span>
              <div>
                <h2 className="text-xl font-semibold text-white">
                  My {config.label} Reactions
                </h2>
                <p className="text-sm text-gray-400">
                  {total} reaction{total !== 1 ? 's' : ''} in the last 30 days
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
            >
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Cooldown indicator */}
          {canGenerateQuickie && cooldown && !cooldown.canGenerate && cooldown.remainingSeconds && (
            <div className="px-4 py-2 bg-gray-800/50 border-b border-gray-800">
              <div className="flex items-center gap-2 text-xs text-gray-400">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>Quickie cooldown: {cooldown.remainingSeconds}s remaining</span>
              </div>
            </div>
          )}

          {/* Content - scrollable */}
          <div className="flex-1 overflow-y-auto p-4">
            {loading ? (
              <div className="flex justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
              </div>
            ) : error ? (
              <div className="text-center py-8">
                <p className="text-red-400 mb-2">{error}</p>
                <button
                  onClick={refresh}
                  className="text-purple-400 hover:text-purple-300"
                >
                  Try again
                </button>
              </div>
            ) : reactions.length === 0 ? (
              <div className="text-center py-8">
                <span className="text-4xl mb-2 block">{config.emoji}</span>
                <p className="text-gray-400">No {config.label.toLowerCase()} reactions yet</p>
              </div>
            ) : (
              <div className="space-y-2">
                {reactions.map(reaction => (
                  <ReactionItem
                    key={reaction.id}
                    reaction={reaction}
                    config={config}
                    onClick={() => onSelectReaction(reaction.mediaId, reaction.videoTimestamp)}
                    canGenerateQuickie={canGenerateQuickie}
                    cooldown={cooldown}
                    isGenerating={generating && generatingReactionId === reaction.id}
                    progress={generatingReactionId === reaction.id ? progress : null}
                    onGenerateQuickie={handleGenerateQuickie}
                  />
                ))}

                {/* Load more button */}
                {hasMore && (
                  <button
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="w-full mt-4 py-3 text-center text-purple-400 hover:text-purple-300 hover:bg-gray-800 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {loadingMore ? (
                      <div className="flex items-center justify-center gap-2">
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-purple-500" />
                        <span>Loading...</span>
                      </div>
                    ) : (
                      `Load more (${total - reactions.length} remaining)`
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-gray-800">
            <button
              onClick={onClose}
              className="w-full px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Progress toast */}
      {progress && (generating || progress.stage === 'completed' || progress.stage === 'failed') && (
        <ProgressToast progress={progress} onClose={clearError} />
      )}
    </>
  );
}
