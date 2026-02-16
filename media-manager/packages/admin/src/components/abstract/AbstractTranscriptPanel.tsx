import { useState, useRef, useEffect } from 'react';

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface SelectedClip {
  id: number;
  clipType: 'hook' | 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  isIncluded: number;
  isHook?: number;
}

interface AbstractTranscriptPanelProps {
  transcript: TranscriptSegment[];
  clips: SelectedClip[];
  editedSegments: Map<number, string>;
  onEditSegment: (index: number, text: string) => void;
  onJumpToTime: (timestamp: number) => void;
  currentTime?: number;
}

const CLIP_TYPE_COLORS: Record<string, string> = {
  hook: 'bg-yellow-500/20 border-l-yellow-500',
  intro: 'bg-blue-500/20 border-l-blue-500',
  action: 'bg-orange-500/20 border-l-orange-500',
  climax: 'bg-red-500/20 border-l-red-500',
  highlight: 'bg-purple-500/20 border-l-purple-500',
};

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function AbstractTranscriptPanel({
  transcript,
  clips,
  editedSegments,
  onEditSegment,
  onJumpToTime,
  currentTime,
}: AbstractTranscriptPanelProps) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const currentSegmentRef = useRef<HTMLDivElement>(null);

  // Find which clip a segment belongs to
  const getSegmentClip = (segment: TranscriptSegment): SelectedClip | null => {
    return clips.find(
      (clip) =>
        clip.isIncluded === 1 &&
        segment.end > clip.startTime &&
        segment.start < clip.endTime
    ) || null;
  };

  // Get display text (edited or original)
  const getDisplayText = (segment: TranscriptSegment, index: number): string => {
    return editedSegments.get(index) ?? segment.text;
  };

  // Check if segment is edited
  const isEdited = (index: number): boolean => {
    return editedSegments.has(index);
  };

  // Filter transcript by search query
  const filteredTranscript = searchQuery
    ? transcript.filter((seg, i) =>
        getDisplayText(seg, i).toLowerCase().includes(searchQuery.toLowerCase())
      )
    : transcript;

  // Start editing a segment
  const startEditing = (index: number, currentText: string) => {
    setEditingIndex(index);
    setEditText(currentText);
  };

  // Save edit
  const saveEdit = () => {
    if (editingIndex !== null) {
      const originalText = transcript[editingIndex]?.text || '';
      if (editText !== originalText) {
        onEditSegment(editingIndex, editText);
      }
      setEditingIndex(null);
      setEditText('');
    }
  };

  // Cancel edit
  const cancelEdit = () => {
    setEditingIndex(null);
    setEditText('');
  };

  // Handle key press in edit mode
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      saveEdit();
    } else if (e.key === 'Escape') {
      cancelEdit();
    }
  };

  // Auto-scroll to current time segment
  useEffect(() => {
    if (currentTime !== undefined && currentSegmentRef.current) {
      currentSegmentRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [currentTime]);

  if (transcript.length === 0) {
    return (
      <div className="bg-gray-800 rounded-lg p-4 text-center text-gray-400">
        No transcript available for this digest
      </div>
    );
  }

  const editedCount = editedSegments.size;

  return (
    <div className="bg-gray-800 rounded-lg flex flex-col h-full">
      {/* Header */}
      <div className="p-3 border-b border-gray-700">
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-medium text-white">Transcript</h4>
          <div className="text-xs text-gray-400">
            {editedCount > 0 && (
              <span className="text-yellow-400 mr-2">
                {editedCount} edited
              </span>
            )}
            {transcript.length} segments
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            placeholder="Search transcript..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-3 py-1.5 pl-8 bg-gray-700 border border-gray-600 rounded text-sm text-white placeholder-gray-400 focus:outline-none focus:border-purple-500"
          />
          <svg
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>

        <p className="text-xs text-gray-500 mt-1">
          Double-click to edit captions before burning
        </p>
      </div>

      {/* Transcript segments */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-gray-800"
      >
        {filteredTranscript.map((segment, originalIndex) => {
          // Find original index if filtered
          const index = searchQuery
            ? transcript.findIndex((s) => s === segment)
            : originalIndex;

          const clip = getSegmentClip(segment);
          const displayText = getDisplayText(segment, index);
          const edited = isEdited(index);
          const isCurrent = currentTime !== undefined &&
            currentTime >= segment.start &&
            currentTime < segment.end;
          const isCurrentEditing = editingIndex === index;

          return (
            <div
              key={`${segment.start}-${index}`}
              ref={isCurrent ? currentSegmentRef : null}
              className={`
                p-2 rounded border-l-2 transition-colors cursor-pointer
                ${clip ? CLIP_TYPE_COLORS[clip.clipType] : 'bg-gray-700/30 border-l-transparent'}
                ${isCurrent ? 'ring-1 ring-white/50' : ''}
                ${edited ? 'border-r-2 border-r-yellow-500' : ''}
              `}
              onClick={() => onJumpToTime(segment.start)}
              onDoubleClick={() => startEditing(index, displayText)}
            >
              {/* Time and clip type */}
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-mono text-gray-400">
                  {formatTime(segment.start)}
                </span>
                {clip && (
                  <span className={`text-[10px] px-1 rounded ${
                    clip.clipType === 'intro' ? 'bg-blue-500/30 text-blue-300' :
                    clip.clipType === 'action' ? 'bg-orange-500/30 text-orange-300' :
                    clip.clipType === 'climax' ? 'bg-red-500/30 text-red-300' :
                    'bg-purple-500/30 text-purple-300'
                  }`}>
                    {clip.clipType}
                  </span>
                )}
                {edited && (
                  <span className="text-[10px] px-1 rounded bg-yellow-500/30 text-yellow-300">
                    edited
                  </span>
                )}
              </div>

              {/* Text content */}
              {isCurrentEditing ? (
                <div className="space-y-1">
                  <textarea
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    autoFocus
                    className="w-full px-2 py-1 bg-gray-900 border border-purple-500 rounded text-sm text-white resize-none focus:outline-none"
                    rows={3}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                  />
                  <div className="flex gap-1 justify-end">
                    <button
                      onClick={(e) => { e.stopPropagation(); cancelEdit(); }}
                      className="px-2 py-0.5 text-xs bg-gray-600 text-gray-300 rounded hover:bg-gray-500"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); saveEdit(); }}
                      className="px-2 py-0.5 text-xs bg-purple-600 text-white rounded hover:bg-purple-500"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-gray-200">
                  {displayText}
                </p>
              )}
            </div>
          );
        })}

        {filteredTranscript.length === 0 && searchQuery && (
          <div className="text-center text-gray-500 py-4">
            No results for "{searchQuery}"
          </div>
        )}
      </div>
    </div>
  );
}

export default AbstractTranscriptPanel;
