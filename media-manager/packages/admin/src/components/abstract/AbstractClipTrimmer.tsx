import { useState, useCallback, useRef, useEffect } from 'react';

interface ClipData {
  id: number;
  clipType: 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  duration: number;
  position?: string | null;
  tags?: string[] | null;
}

interface FrameData {
  timestamp: number;
  url: string;
}

interface AbstractClipTrimmerProps {
  clip: ClipData;
  frames: FrameData[];
  videoDuration: number;
  onSave: (clipId: number, startTime: number, endTime: number, clipType: ClipData['clipType']) => Promise<void>;
  onClose: () => void;
}

const CLIP_TYPES: Array<{ value: ClipData['clipType']; label: string; color: string }> = [
  { value: 'intro', label: 'Intro', color: 'bg-blue-500' },
  { value: 'action', label: 'Action', color: 'bg-orange-500' },
  { value: 'climax', label: 'Climax', color: 'bg-red-500' },
  { value: 'highlight', label: 'Highlight', color: 'bg-purple-500' },
];

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function AbstractClipTrimmer({
  clip,
  frames,
  videoDuration,
  onSave,
  onClose,
}: AbstractClipTrimmerProps) {
  const [startTime, setStartTime] = useState(clip.startTime);
  const [endTime, setEndTime] = useState(clip.endTime);
  const [clipType, setClipType] = useState(clip.clipType);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState<'start' | 'end' | null>(null);

  const timelineRef = useRef<HTMLDivElement>(null);

  const duration = endTime - startTime;
  const isValid = duration >= 5 && duration <= 120 && startTime >= 0 && endTime <= videoDuration;

  // Get frames within the visible range (±30s around clip)
  const visibleFrames = frames.filter((f) => {
    const rangeStart = Math.max(0, startTime - 30);
    const rangeEnd = Math.min(videoDuration, endTime + 30);
    return f.timestamp >= rangeStart && f.timestamp <= rangeEnd;
  });

  // Handle mouse move for dragging
  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!dragging || !timelineRef.current) return;

    const rect = timelineRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, x / rect.width));
    const newTime = Math.round(percent * videoDuration);

    if (dragging === 'start') {
      setStartTime(Math.min(newTime, endTime - 5));
    } else {
      setEndTime(Math.max(newTime, startTime + 5));
    }
  }, [dragging, videoDuration, startTime, endTime]);

  const handleMouseUp = useCallback(() => {
    setDragging(null);
  }, []);

  useEffect(() => {
    if (dragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [dragging, handleMouseMove, handleMouseUp]);

  // Handle keyboard adjustments
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        setStartTime((t) => Math.max(0, t - step));
      } else {
        setEndTime((t) => Math.max(startTime + 5, t - step));
      }
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        setStartTime((t) => Math.min(endTime - 5, t + step));
      } else {
        setEndTime((t) => Math.min(videoDuration, t + step));
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  }, [startTime, endTime, videoDuration, onClose]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Handle save
  const handleSave = async () => {
    if (!isValid) return;

    setSaving(true);
    try {
      await onSave(clip.id, startTime, endTime, clipType);
      onClose();
    } catch (err) {
      console.error('Failed to save clip:', err);
      alert(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  // Find the frame closest to a timestamp
  const getFrameAtTime = (time: number): FrameData | undefined => {
    if (frames.length === 0) return undefined;
    return frames.reduce((prev, curr) =>
      Math.abs(curr.timestamp - time) < Math.abs(prev.timestamp - time) ? curr : prev
    );
  };

  const startFrame = getFrameAtTime(startTime);
  const endFrame = getFrameAtTime(endTime);
  const midFrame = getFrameAtTime(startTime + duration / 2);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
      <div className="bg-gray-900 rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <div>
            <h2 className="text-lg font-semibold text-white">Edit Clip Boundaries</h2>
            <p className="text-sm text-gray-400">
              {clip.position && `${clip.position} | `}
              Duration: {formatTime(duration)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-white transition-colors"
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Preview frames */}
          <div className="grid grid-cols-3 gap-4">
            {/* Start frame */}
            <div className="space-y-2">
              <label className="text-xs text-gray-500 uppercase">Start</label>
              <div className="relative aspect-video bg-gray-800 rounded-lg overflow-hidden ring-2 ring-green-500">
                {startFrame ? (
                  <img src={startFrame.url} alt="Start frame" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-600">No frame</div>
                )}
                <div className="absolute bottom-2 left-2 bg-black/70 px-2 py-1 rounded text-sm text-white font-mono">
                  {formatTime(startTime)}
                </div>
              </div>
            </div>

            {/* Mid frame */}
            <div className="space-y-2">
              <label className="text-xs text-gray-500 uppercase">Preview</label>
              <div className="relative aspect-video bg-gray-800 rounded-lg overflow-hidden">
                {midFrame ? (
                  <img src={midFrame.url} alt="Preview frame" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-600">No frame</div>
                )}
                <div className="absolute bottom-2 left-2 bg-black/70 px-2 py-1 rounded text-sm text-white font-mono">
                  {formatTime(startTime + duration / 2)}
                </div>
              </div>
            </div>

            {/* End frame */}
            <div className="space-y-2">
              <label className="text-xs text-gray-500 uppercase">End</label>
              <div className="relative aspect-video bg-gray-800 rounded-lg overflow-hidden ring-2 ring-red-500">
                {endFrame ? (
                  <img src={endFrame.url} alt="End frame" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-600">No frame</div>
                )}
                <div className="absolute bottom-2 left-2 bg-black/70 px-2 py-1 rounded text-sm text-white font-mono">
                  {formatTime(endTime)}
                </div>
              </div>
            </div>
          </div>

          {/* Timeline with draggable handles */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-gray-500">
              <span>0:00</span>
              <span>{formatTime(videoDuration)}</span>
            </div>

            <div
              ref={timelineRef}
              className="relative h-16 bg-gray-800 rounded-lg overflow-hidden cursor-crosshair"
            >
              {/* Frame thumbnails */}
              <div className="absolute inset-0 flex">
                {visibleFrames.map((frame) => {
                  const left = (frame.timestamp / videoDuration) * 100;
                  return (
                    <div
                      key={frame.timestamp}
                      className="absolute h-full"
                      style={{ left: `${left}%`, width: '2%' }}
                    >
                      <img
                        src={frame.url}
                        alt=""
                        className="w-full h-full object-cover opacity-50"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Selection area */}
              <div
                className="absolute top-0 bottom-0 bg-purple-500/30 border-l-2 border-r-2 border-purple-500"
                style={{
                  left: `${(startTime / videoDuration) * 100}%`,
                  width: `${(duration / videoDuration) * 100}%`,
                }}
              />

              {/* Start handle */}
              <div
                className="absolute top-0 bottom-0 w-4 bg-green-500 cursor-ew-resize hover:bg-green-400 transition-colors flex items-center justify-center"
                style={{ left: `calc(${(startTime / videoDuration) * 100}% - 8px)` }}
                onMouseDown={() => setDragging('start')}
              >
                <div className="w-1 h-8 bg-white/50 rounded" />
              </div>

              {/* End handle */}
              <div
                className="absolute top-0 bottom-0 w-4 bg-red-500 cursor-ew-resize hover:bg-red-400 transition-colors flex items-center justify-center"
                style={{ left: `calc(${(endTime / videoDuration) * 100}% - 8px)` }}
                onMouseDown={() => setDragging('end')}
              >
                <div className="w-1 h-8 bg-white/50 rounded" />
              </div>
            </div>

            <p className="text-xs text-gray-500 text-center">
              Drag handles to adjust | Arrow keys for fine control | Shift+Arrow for 5s steps
            </p>
          </div>

          {/* Time inputs and clip type */}
          <div className="grid grid-cols-3 gap-4">
            {/* Start time input */}
            <div className="space-y-1">
              <label className="text-xs text-gray-500 uppercase">Start Time (sec)</label>
              <input
                type="number"
                min={0}
                max={endTime - 5}
                value={startTime}
                onChange={(e) => setStartTime(Math.max(0, Math.min(endTime - 5, parseInt(e.target.value) || 0)))}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              />
            </div>

            {/* End time input */}
            <div className="space-y-1">
              <label className="text-xs text-gray-500 uppercase">End Time (sec)</label>
              <input
                type="number"
                min={startTime + 5}
                max={videoDuration}
                value={endTime}
                onChange={(e) => setEndTime(Math.min(videoDuration, Math.max(startTime + 5, parseInt(e.target.value) || 0)))}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              />
            </div>

            {/* Clip type selector */}
            <div className="space-y-1">
              <label className="text-xs text-gray-500 uppercase">Clip Type</label>
              <div className="flex gap-1">
                {CLIP_TYPES.map(({ value, label, color }) => (
                  <button
                    key={value}
                    onClick={() => setClipType(value)}
                    className={`flex-1 px-2 py-2 rounded-lg text-xs font-medium transition-all ${
                      clipType === value
                        ? `${color} text-white`
                        : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Validation message */}
          {!isValid && (
            <div className="bg-red-500/10 border border-red-500/50 rounded-lg px-4 py-2 text-sm text-red-400">
              {duration < 5 && 'Minimum clip duration is 5 seconds. '}
              {duration > 120 && 'Maximum clip duration is 120 seconds. '}
              {startTime < 0 && 'Start time cannot be negative. '}
              {endTime > videoDuration && 'End time cannot exceed video duration. '}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-800">
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !isValid}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Saving...
              </>
            ) : (
              'Save Changes'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default AbstractClipTrimmer;
