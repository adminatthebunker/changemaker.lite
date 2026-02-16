import { useState } from 'react';
import type { DigestFrame, DetectedFace } from './FilmstripViewer';

interface ExtractedTag {
  category: string;
  value: string;
  confidence: number;
  source?: string;
}

interface FrameDetailPanelProps {
  frame: DigestFrame | null;
  frameIndex: number | null;
  digestId?: number;
  onQuickApprove?: (tag: ExtractedTag) => Promise<void>;
  onQuickReject?: (tag: ExtractedTag) => Promise<void>;
}

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatPerformerCount(
  count: number,
  breakdown?: { women: number; men: number }
): string {
  if (!breakdown) {
    return `${count} performer${count !== 1 ? 's' : ''}`;
  }

  const parts: string[] = [];
  if (breakdown.women > 0) {
    parts.push(`${breakdown.women} Female`);
  }
  if (breakdown.men > 0) {
    parts.push(`${breakdown.men} Male`);
  }

  // Calculate unknown as difference between total and identified
  const unknown = count - breakdown.women - breakdown.men;
  if (unknown > 0) {
    parts.push(`${unknown} Unknown`);
  }

  return parts.length > 0 ? parts.join(', ') : `${count} performer${count !== 1 ? 's' : ''}`;
}

export function FrameDetailPanel({
  frame,
  frameIndex,
  digestId,
  onQuickApprove,
  onQuickReject,
}: FrameDetailPanelProps) {
  const [processingTags, setProcessingTags] = useState<Set<string>>(new Set());
  const [approvedTags, setApprovedTags] = useState<Set<string>>(new Set());
  const [rejectedTags, setRejectedTags] = useState<Set<string>>(new Set());

  const getTagKey = (tag: ExtractedTag) => `${tag.category}:${tag.value}`;

  const handleApprove = async (tag: ExtractedTag) => {
    if (!onQuickApprove) return;
    const key = getTagKey(tag);
    setProcessingTags(prev => new Set(prev).add(key));
    try {
      await onQuickApprove(tag);
      setApprovedTags(prev => new Set(prev).add(key));
    } catch (err) {
      console.error('Failed to approve tag:', err);
    } finally {
      setProcessingTags(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const handleReject = async (tag: ExtractedTag) => {
    if (!onQuickReject) return;
    const key = getTagKey(tag);
    setProcessingTags(prev => new Set(prev).add(key));
    try {
      await onQuickReject(tag);
      setRejectedTags(prev => new Set(prev).add(key));
    } catch (err) {
      console.error('Failed to reject tag:', err);
    } finally {
      setProcessingTags(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  if (!frame || frameIndex === null) {
    return (
      <div className="bg-gray-800 rounded-lg p-4 text-gray-400 text-center">
        Select a frame to view details
      </div>
    );
  }

  const analysis = frame.analysis;

  if (!analysis) {
    return (
      <div className="bg-gray-800 rounded-lg p-4">
        <div className="text-gray-400 text-center">
          Frame {frameIndex + 1} - No analysis data
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-lg p-4 space-y-4 overflow-y-auto max-h-[500px]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-700 pb-2">
        <h3 className="font-medium text-white">Frame {frameIndex + 1}</h3>
        <span className="text-gray-400 text-sm font-mono">
          {formatTimestamp(analysis.timestamp)}
        </span>
      </div>

      {/* Score */}
      <div className="flex items-center gap-2">
        <span className="text-gray-400">Score:</span>
        <div className="flex items-center gap-1">
          <span className={`
            text-lg font-bold
            ${analysis.visualInterestScore >= 8 ? 'text-green-400' : ''}
            ${analysis.visualInterestScore >= 5 && analysis.visualInterestScore < 8 ? 'text-yellow-400' : ''}
            ${analysis.visualInterestScore < 5 ? 'text-red-400' : ''}
          `}>
            {analysis.visualInterestScore}
          </span>
          <span className="text-gray-500">/10</span>
        </div>
      </div>

      {/* Intensity */}
      <div className="flex items-center gap-2">
        <span className="text-gray-400">Intensity:</span>
        <span className={`
          px-2 py-0.5 rounded text-sm
          ${analysis.intensity === 'intense' ? 'bg-red-600/30 text-red-300' : ''}
          ${analysis.intensity === 'moderate' ? 'bg-yellow-600/30 text-yellow-300' : ''}
          ${analysis.intensity === 'soft' ? 'bg-green-600/30 text-green-300' : ''}
        `}>
          {analysis.intensity}
        </span>
      </div>

      {/* Position & Setting */}
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <span className="text-gray-500 block">Position</span>
          <span className="text-white">{analysis.position || 'unknown'}</span>
        </div>
        <div>
          <span className="text-gray-500 block">Setting</span>
          <span className="text-white">{analysis.setting || 'unknown'}</span>
        </div>
      </div>

      {/* Performers */}
      <div className="text-sm">
        <span className="text-gray-500 block">Performers</span>
        <span className="text-white">
          {formatPerformerCount(analysis.performerCount || 0, analysis.performerBreakdown)}
        </span>

        {/* Detected faces from face database */}
        {analysis.detectedFaces && analysis.detectedFaces.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {analysis.detectedFaces.map((face: DetectedFace, idx: number) => (
              <div
                key={face.faceId || idx}
                className={`flex items-center gap-1.5 rounded px-2 py-1 ${
                  face.performerName ? 'bg-purple-700/30 border border-purple-600/30' : 'bg-gray-700'
                }`}
                title={`Detection: ${face.detectionScore ? (face.detectionScore * 100).toFixed(0) : '?'}%`}
              >
                {face.faceCropPath && (
                  <img
                    src={face.faceCropPath}
                    alt={face.performerName || 'Unknown'}
                    className="w-6 h-6 rounded-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
                {face.performerName ? (
                  <>
                    <span className="text-purple-300 text-xs">{face.performerName}</span>
                    {face.confidence && (
                      <span className="text-gray-500 text-xs">
                        {(face.confidence * 100).toFixed(0)}%
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="text-gray-400 italic text-xs">Unknown</span>
                    <span className="text-gray-500 text-xs">
                      {face.gender === 0 ? 'F' : face.gender === 1 ? 'M' : '?'}
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Key Moment */}
      {analysis.isKeyMoment && (
        <div className="bg-gray-700/50 rounded p-2">
          <div className="flex items-center gap-2 mb-1">
            <span className={`
              px-2 py-0.5 rounded text-xs font-medium
              ${analysis.keyMomentType === 'climax' ? 'bg-pink-500' : ''}
              ${analysis.keyMomentType === 'action_peak' ? 'bg-orange-500' : ''}
              ${analysis.keyMomentType === 'intro' ? 'bg-green-500' : ''}
              ${analysis.keyMomentType === 'transition' ? 'bg-cyan-500' : ''}
              ${analysis.keyMomentType === 'outro' ? 'bg-purple-500' : ''}
            `}>
              Key Moment: {analysis.keyMomentType}
            </span>
          </div>
          {analysis.keyMomentReason && (
            <p className="text-xs text-gray-300 italic">
              "{analysis.keyMomentReason}"
            </p>
          )}
        </div>
      )}

      {/* Tags with Source Badges */}
      {analysis.extractedTags && analysis.extractedTags.length > 0 && (
        <div>
          <span className="text-gray-500 text-sm block mb-1">Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {analysis.extractedTags.slice(0, 10).map((tag, idx) => {
              const tagKey = getTagKey(tag);
              const isProcessing = processingTags.has(tagKey);
              const isApproved = approvedTags.has(tagKey);
              const isRejected = rejectedTags.has(tagKey);
              const showActions = digestId && onQuickApprove && onQuickReject && !isApproved && !isRejected;

              // Determine source-based styling
              const sourceStyles = {
                vlm: 'border-l-2 border-l-blue-500',
                joytag: 'border-l-2 border-l-green-500',
                merged: 'border-l-2 border-l-purple-500',
              };
              const sourceStyle = tag.source ? sourceStyles[tag.source as keyof typeof sourceStyles] || '' : '';

              return (
                <div
                  key={idx}
                  className={`
                    inline-flex items-center gap-1 rounded text-xs
                    ${isApproved ? 'bg-green-600/30 text-green-300' : ''}
                    ${isRejected ? 'bg-red-600/30 text-red-300 line-through opacity-60' : ''}
                    ${!isApproved && !isRejected ? 'bg-gray-700 text-gray-300' : ''}
                    ${isProcessing ? 'opacity-50' : ''}
                    ${sourceStyle}
                  `}
                  title={`${tag.category}: ${tag.value} (${(tag.confidence * 100).toFixed(0)}%)${tag.source ? ` [${tag.source}]` : ''}`}
                >
                  <span className="px-2 py-0.5">
                    {tag.value}
                    <span className="text-gray-500 ml-1">
                      {(tag.confidence * 100).toFixed(0)}%
                    </span>
                  </span>
                  {showActions && (
                    <span className="flex items-center border-l border-gray-600">
                      <button
                        onClick={() => handleApprove(tag)}
                        disabled={isProcessing}
                        className="p-1 hover:bg-green-500/30 text-green-400 hover:text-green-300 transition-colors"
                        title="Quick approve"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleReject(tag)}
                        disabled={isProcessing}
                        className="p-1 hover:bg-red-500/30 text-red-400 hover:text-red-300 transition-colors"
                        title="Quick reject"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </span>
                  )}
                  {isApproved && (
                    <span className="px-1 text-green-400" title="Approved">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    </span>
                  )}
                </div>
              );
            })}
            {analysis.extractedTags.length > 10 && (
              <span className="text-gray-500 text-xs self-center">
                +{analysis.extractedTags.length - 10} more
              </span>
            )}
          </div>
          {/* Source Legend */}
          <div className="flex gap-3 mt-2 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-blue-500 rounded-sm"></span> VLM
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-sm"></span> JoyTag
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-purple-500 rounded-sm"></span> Merged
            </span>
          </div>
        </div>
      )}

      {/* JoyTag Direct Tags */}
      {analysis.joytagTags && analysis.joytagTags.length > 0 && (
        <div>
          <span className="text-gray-500 text-sm block mb-1">
            JoyTag Visual Tags
            <span className="text-green-400 ml-2">{analysis.joytagTags.length} detected</span>
          </span>
          <div className="flex flex-wrap gap-1">
            {analysis.joytagTags.slice(0, 15).map((jt, idx) => (
              <span
                key={idx}
                className={`px-1.5 py-0.5 rounded text-xs ${
                  jt.mappedValue
                    ? 'bg-green-700/30 text-green-300 border border-green-600/30'
                    : 'bg-gray-700/50 text-gray-400'
                }`}
                title={`Danbooru: ${jt.tag} (${(jt.confidence * 100).toFixed(0)}%)${jt.category ? ` → ${jt.category}:${jt.mappedValue}` : ' (unmapped)'}`}
              >
                {jt.mappedValue || jt.tag}
                <span className="text-gray-500 ml-1">
                  {(jt.confidence * 100).toFixed(0)}%
                </span>
              </span>
            ))}
            {analysis.joytagTags.length > 15 && (
              <span className="text-gray-500 text-xs self-center">
                +{analysis.joytagTags.length - 15} more
              </span>
            )}
          </div>
        </div>
      )}

      {/* Description */}
      <div>
        <span className="text-gray-500 text-sm block mb-1">Description</span>
        <p className="text-gray-300 text-sm leading-relaxed">
          {analysis.fullDescription || analysis.description || 'No description'}
        </p>
      </div>
    </div>
  );
}

export default FrameDetailPanel;
