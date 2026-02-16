import { useState, useEffect, useCallback } from 'react';
import { FrameCard } from './FrameCard';
import { ClipTimeline } from './ClipTimeline';

interface FrameAnalysis {
  timestamp: number;
  position: string;
  setting: string;
  intensity: 'soft' | 'moderate' | 'intense';
  performerCount: number;
  genders: string[];
  cameraAngle: string;
  notableElements: string[];
  visualInterestScore: number;
  description: string;
}

interface Frame {
  filename: string;
  url: string;
  analysis: FrameAnalysis | null;
}

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

interface ManualClip {
  id?: number;
  clipType: 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  frameIndex?: number;
}

interface ManualClipSelectorProps {
  digestId: number;
  videoId: number;
  videoDuration: number;
  videoFilename: string;
  isOpen: boolean;
  onClose: () => void;
  onSave: (clips: ManualClip[], replaceExisting: boolean) => Promise<void>;
}

const CLIP_DURATION = 60; // 60 second clips

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function ManualClipSelector({
  digestId,
  videoDuration,
  videoFilename,
  isOpen,
  onClose,
  onSave,
}: ManualClipSelectorProps) {
  const [frames, setFrames] = useState<Frame[]>([]);
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
  const [selectedClips, setSelectedClips] = useState<ManualClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoveredTime, setHoveredTime] = useState<number | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(false);

  const getAuthHeaders = useCallback(() => {
    const token = localStorage.getItem('accessToken');
    return { Authorization: `Bearer ${token}` };
  }, []);

  // Load frames and transcript
  useEffect(() => {
    if (!isOpen) return;

    const loadData = async () => {
      setLoading(true);
      setError(null);

      try {
        // Load frames
        const framesRes = await fetch(`/api/digests/${digestId}/frames`, {
          headers: getAuthHeaders(),
        });
        if (!framesRes.ok) throw new Error('Failed to load frames');
        const framesData = await framesRes.json();
        // Add auth token to frame URLs for img src requests (can't send headers)
        const token = localStorage.getItem('accessToken');
        const framesWithAuth = (framesData.frames || []).map((frame: Frame) => ({
          ...frame,
          url: token ? `${frame.url}?token=${encodeURIComponent(token)}` : frame.url,
        }));
        setFrames(framesWithAuth);

        // Load digest for transcript
        const digestRes = await fetch(`/api/digests/${digestId}`, {
          headers: getAuthHeaders(),
        });
        if (digestRes.ok) {
          const digestData = await digestRes.json();
          setTranscript(digestData.transcript || []);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load data');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [isOpen, digestId, getAuthHeaders]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  // Calculate clip times centered on a timestamp
  const calculateClipTimes = (centerTime: number) => {
    let startTime = centerTime - CLIP_DURATION / 2;
    let endTime = centerTime + CLIP_DURATION / 2;

    // Clamp to video bounds
    if (startTime < 0) {
      startTime = 0;
      endTime = Math.min(CLIP_DURATION, videoDuration);
    }
    if (endTime > videoDuration) {
      endTime = videoDuration;
      startTime = Math.max(0, videoDuration - CLIP_DURATION);
    }

    return { startTime: Math.floor(startTime), endTime: Math.floor(endTime) };
  };

  // Handle frame click
  const handleFrameClick = (frame: Frame, index: number) => {
    const timestamp = frame.analysis?.timestamp ?? index * 30;
    const { startTime, endTime } = calculateClipTimes(timestamp);

    // Check for overlap with existing clips
    const overlaps = selectedClips.some(
      (clip) =>
        (startTime >= clip.startTime && startTime < clip.endTime) ||
        (endTime > clip.startTime && endTime <= clip.endTime) ||
        (startTime <= clip.startTime && endTime >= clip.endTime)
    );

    if (overlaps) {
      // Remove the overlapping clip instead
      setSelectedClips((prev) =>
        prev.filter(
          (clip) =>
            !(
              (startTime >= clip.startTime && startTime < clip.endTime) ||
              (endTime > clip.startTime && endTime <= clip.endTime) ||
              (startTime <= clip.startTime && endTime >= clip.endTime)
            )
        )
      );
      return;
    }

    // Add new clip
    const newClip: ManualClip = {
      clipType: 'action', // Default type
      startTime,
      endTime,
      frameIndex: index,
    };

    setSelectedClips((prev) => [...prev, newClip].sort((a, b) => a.startTime - b.startTime));
  };

  // Check if frame is in any selected clip range
  const isFrameInSelectedRange = (frame: Frame, index: number) => {
    const timestamp = frame.analysis?.timestamp ?? index * 30;
    return selectedClips.some((clip) => timestamp >= clip.startTime && timestamp < clip.endTime);
  };

  // Check if frame is the center of a selected clip
  const isFrameSelected = (frame: Frame, index: number) => {
    const timestamp = frame.analysis?.timestamp ?? index * 30;
    return selectedClips.some((clip) => clip.frameIndex === index ||
      (timestamp >= clip.startTime + 25 && timestamp <= clip.startTime + 35)
    );
  };

  // Update clip type
  const updateClipType = (index: number, clipType: ManualClip['clipType']) => {
    setSelectedClips((prev) =>
      prev.map((clip, i) => (i === index ? { ...clip, clipType } : clip))
    );
  };

  // Remove clip
  const removeClip = (index: number) => {
    setSelectedClips((prev) => prev.filter((_, i) => i !== index));
  };

  // Get transcript for time range
  const getTranscriptForRange = (start: number, end: number) => {
    return transcript.filter(
      (seg) =>
        (seg.start >= start && seg.start < end) ||
        (seg.end > start && seg.end <= end) ||
        (seg.start <= start && seg.end >= end)
    );
  };

  // Handle save
  const handleSave = async () => {
    if (selectedClips.length === 0) return;

    setSaving(true);
    try {
      await onSave(selectedClips, replaceExisting);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save clips');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/90 flex flex-col z-50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-700 bg-gray-900">
        <div>
          <h2 className="text-xl font-bold text-white">Manual Clip Selection</h2>
          <p className="text-sm text-gray-400 mt-1">{videoFilename}</p>
        </div>
        <button
          onClick={onClose}
          className="p-2 hover:bg-gray-700 rounded-lg transition-colors"
          title="Close (Esc)"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Timeline */}
      <div className="p-4 bg-gray-900 border-b border-gray-700">
        <ClipTimeline
          duration={videoDuration}
          clips={selectedClips}
          currentTime={hoveredTime ?? undefined}
        />
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500" />
          </div>
        ) : error ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-red-400 text-center">
              <p className="text-lg font-medium">Error loading frames</p>
              <p className="text-sm mt-1">{error}</p>
            </div>
          </div>
        ) : (
          <>
            {/* Frame grid */}
            <div className="flex-1 overflow-y-auto p-4">
              <p className="text-sm text-gray-400 mb-4">
                Click on a frame to create a 60-second clip centered on that moment.
                Click again to remove.
              </p>
              <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2">
                {frames.map((frame, index) => (
                  <FrameCard
                    key={frame.filename}
                    frame={frame}
                    isSelected={isFrameSelected(frame, index)}
                    isInSelectedRange={isFrameInSelectedRange(frame, index)}
                    onClick={() => handleFrameClick(frame, index)}
                    onHover={() => setHoveredTime(frame.analysis?.timestamp ?? index * 30)}
                  />
                ))}
              </div>
            </div>

            {/* Transcript panel */}
            {hoveredTime !== null && (
              <div className="p-4 bg-gray-800 border-t border-gray-700">
                <p className="text-xs text-gray-500 mb-1">
                  Transcript around {formatTime(hoveredTime)}:
                </p>
                <div className="text-sm text-gray-300 max-h-20 overflow-y-auto">
                  {getTranscriptForRange(hoveredTime - 30, hoveredTime + 30).map((seg, i) => (
                    <span key={i} className="mr-1">
                      {seg.text}
                    </span>
                  ))}
                  {getTranscriptForRange(hoveredTime - 30, hoveredTime + 30).length === 0 && (
                    <span className="text-gray-500 italic">No transcript available</span>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Selected clips panel */}
      <div className="p-4 bg-gray-900 border-t border-gray-700">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-medium text-white">
            Selected Clips ({selectedClips.length})
          </h3>
          <label className="flex items-center gap-2 text-sm text-gray-400">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
              className="rounded bg-gray-700 border-gray-600 text-purple-600 focus:ring-purple-500"
            />
            Replace existing clips
          </label>
        </div>

        {selectedClips.length === 0 ? (
          <p className="text-gray-500 text-sm">No clips selected. Click on frames above to add clips.</p>
        ) : (
          <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
            {selectedClips.map((clip, index) => (
              <div
                key={index}
                className="flex items-center gap-2 bg-gray-800 rounded-lg px-3 py-2 border border-gray-700"
              >
                <select
                  value={clip.clipType}
                  onChange={(e) => updateClipType(index, e.target.value as ManualClip['clipType'])}
                  className="bg-gray-700 border-0 rounded text-sm text-white focus:ring-2 focus:ring-purple-500"
                >
                  <option value="intro">Intro</option>
                  <option value="action">Action</option>
                  <option value="climax">Climax</option>
                  <option value="highlight">Highlight</option>
                </select>
                <span className="text-sm text-gray-300">
                  {formatTime(clip.startTime)} - {formatTime(clip.endTime)}
                </span>
                <span className="text-xs text-gray-500">
                  ({clip.endTime - clip.startTime}s)
                </span>
                <button
                  onClick={() => removeClip(index)}
                  className="p-1 hover:bg-gray-600 rounded transition-colors text-gray-400 hover:text-red-400"
                  title="Remove clip"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-3 p-4 border-t border-gray-700 bg-gray-900">
        <button
          onClick={onClose}
          className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={selectedClips.length === 0 || saving}
          className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {saving ? (
            <>
              <span className="animate-spin">&#9696;</span>
              Saving...
            </>
          ) : (
            <>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Save {selectedClips.length} Clip{selectedClips.length !== 1 ? 's' : ''}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
