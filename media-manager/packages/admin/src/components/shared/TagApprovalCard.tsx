import { useState } from 'react';

export interface TagCategory {
  id: number;
  name: string;
}

export interface Tag {
  id: number;
  categoryId: number;
  name: string;
}

export interface FrameContext {
  frameIndex: number;
  frameUrl: string;
  timestamp: number;
}

export interface SuggestedTag {
  id: number;
  digestId: number;
  videoId: number;
  suggestedCategory: string;
  suggestedValue: string;
  confidence: number;
  status: 'pending' | 'approved' | 'rejected' | 'mapped';
  frameContexts?: FrameContext[];
}

interface TagApprovalCardProps {
  tag: SuggestedTag;
  categories: TagCategory[];
  existingTags: Tag[];
  onApprove: (id: number) => void;
  onReject: (id: number) => void;
  onMap: (id: number, tagId: number) => void;
  compact?: boolean;
  showFrameContext?: boolean;
  authToken?: string;
}

export function TagApprovalCard({
  tag,
  categories,
  existingTags,
  onApprove,
  onReject,
  onMap,
  compact = false,
  showFrameContext = true,
  authToken,
}: TagApprovalCardProps) {
  const [showMapModal, setShowMapModal] = useState(false);
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);
  const [showFrames, setShowFrames] = useState(false);

  // Find potential matches
  const potentialMatches = existingTags.filter(t =>
    t.name.toLowerCase().includes(tag.suggestedValue.toLowerCase()) ||
    tag.suggestedValue.toLowerCase().includes(t.name.toLowerCase())
  );

  const frameContexts = tag.frameContexts || [];
  const hasFrameContext = frameContexts.length > 0;

  // Build frame URL with auth token if provided
  const getFrameUrl = (url: string) => {
    if (authToken) {
      return `${url}?token=${authToken}`;
    }
    return url;
  };

  if (compact) {
    return (
      <div className="flex items-center gap-2 bg-gray-800 rounded px-2 py-1 border border-gray-700">
        <span className="text-xs px-1.5 py-0.5 bg-blue-500/20 text-blue-400 rounded">
          {tag.suggestedCategory}
        </span>
        <span className="text-sm text-white">{tag.suggestedValue}</span>
        <span className="text-xs text-gray-500">{tag.confidence}%</span>
        <div className="flex items-center gap-1 ml-auto">
          <button
            onClick={() => onApprove(tag.id)}
            className="p-1 rounded bg-green-500/20 text-green-400 hover:bg-green-500/30 transition-colors"
            title="Approve"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </button>
          <button
            onClick={() => setShowMapModal(true)}
            className="p-1 rounded bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition-colors"
            title="Map to existing"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
          </button>
          <button
            onClick={() => onReject(tag.id)}
            className="p-1 rounded bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
            title="Reject"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-900 rounded-lg p-4 border border-gray-700">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs px-2 py-0.5 bg-blue-500/20 text-blue-400 rounded">
              {tag.suggestedCategory}
            </span>
            <span className="font-medium text-white">{tag.suggestedValue}</span>
          </div>
          <div className="flex items-center gap-3 text-sm text-gray-400">
            <span>Confidence: {tag.confidence}%</span>
            {potentialMatches.length > 0 && (
              <span className="text-yellow-400">
                {potentialMatches.length} potential match{potentialMatches.length > 1 ? 'es' : ''}
              </span>
            )}
            {showFrameContext && hasFrameContext && (
              <button
                onClick={() => setShowFrames(!showFrames)}
                className="text-purple-400 hover:text-purple-300 transition-colors flex items-center gap-1"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                {frameContexts.length} frame{frameContexts.length > 1 ? 's' : ''}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onApprove(tag.id)}
            className="p-2 rounded bg-green-500/20 text-green-400 hover:bg-green-500/30 transition-colors"
            title="Approve (create new tag)"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </button>
          <button
            onClick={() => setShowMapModal(true)}
            className="p-2 rounded bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition-colors"
            title="Map to existing tag"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
          </button>
          <button
            onClick={() => onReject(tag.id)}
            className="p-2 rounded bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
            title="Reject"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Frame Context Preview */}
      {showFrameContext && showFrames && hasFrameContext && (
        <div className="mt-3 pt-3 border-t border-gray-700">
          <p className="text-xs text-gray-400 mb-2">Detected in frames:</p>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {frameContexts.map((frame, idx) => (
              <div key={idx} className="flex-shrink-0 relative group">
                <img
                  src={getFrameUrl(frame.frameUrl)}
                  alt={`Frame at ${formatTime(frame.timestamp)}`}
                  className="w-20 h-14 object-cover rounded border border-gray-600"
                />
                <span className="absolute bottom-0 left-0 right-0 bg-black/70 text-xs text-center text-white py-0.5 rounded-b">
                  {formatTime(frame.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Map Modal */}
      {showMapModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md mx-4 border border-gray-700">
            <h3 className="text-lg font-bold text-white mb-4">
              Map "{tag.suggestedValue}" to existing tag
            </h3>

            {potentialMatches.length > 0 && (
              <div className="mb-4">
                <p className="text-sm text-gray-400 mb-2">Suggested matches:</p>
                <div className="flex flex-wrap gap-2">
                  {potentialMatches.map(t => (
                    <button
                      key={t.id}
                      onClick={() => setSelectedTagId(t.id)}
                      className={`px-3 py-1 rounded text-sm ${
                        selectedTagId === t.id
                          ? 'bg-purple-600 text-white'
                          : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      }`}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-4">
              <label className="block text-sm text-gray-400 mb-1">Or select from all tags:</label>
              <select
                value={selectedTagId || ''}
                onChange={(e) => setSelectedTagId(parseInt(e.target.value))}
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
              >
                <option value="">Select a tag</option>
                {categories.map(cat => (
                  <optgroup key={cat.id} label={cat.name}>
                    {existingTags
                      .filter(t => t.categoryId === cat.id)
                      .map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowMapModal(false)}
                className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (selectedTagId) {
                    onMap(tag.id, selectedTagId);
                    setShowMapModal(false);
                  }
                }}
                disabled={!selectedTagId}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50"
              >
                Map Tag
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default TagApprovalCard;
