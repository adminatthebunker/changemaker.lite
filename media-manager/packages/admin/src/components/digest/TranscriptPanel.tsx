import { useState, useMemo } from 'react';

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  words?: { word: string; start: number; end: number }[];
}

interface SceneDetectionInfo {
  cuts: number[];
  sceneCount: number;
  duration: number;
}

interface TranscriptPanelProps {
  transcript: TranscriptSegment[] | null | undefined;
  onSeekToTime?: (time: number) => void;
  sceneDetection?: SceneDetectionInfo | null;
}

/**
 * Get the scene number for a given timestamp (1-indexed)
 */
function getSceneForTimestamp(timestamp: number, cuts: number[]): number {
  if (cuts.length === 0) return 1;
  let scene = 1;
  for (const cut of cuts) {
    if (timestamp >= cut) {
      scene++;
    } else {
      break;
    }
  }
  return scene;
}

/**
 * Format seconds to MM:SS or HH:MM:SS
 */
function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TranscriptPanel({ transcript, onSeekToTime, sceneDetection }: TranscriptPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSegment, setExpandedSegment] = useState<number | null>(null);

  // Filter segments by search query
  const filteredSegments = useMemo(() => {
    if (!transcript) return [];
    if (!searchQuery.trim()) return transcript;

    const query = searchQuery.toLowerCase();
    return transcript.filter(seg =>
      seg.text.toLowerCase().includes(query)
    );
  }, [transcript, searchQuery]);

  // Calculate stats
  const stats = useMemo(() => {
    if (!transcript || transcript.length === 0) return null;

    const totalDuration = transcript[transcript.length - 1].end - transcript[0].start;
    const totalWords = transcript.reduce((acc, seg) => {
      return acc + seg.text.split(/\s+/).filter(w => w.length > 0).length;
    }, 0);

    return {
      segments: transcript.length,
      duration: totalDuration,
      words: totalWords,
      wordsPerMinute: totalDuration > 0 ? Math.round(totalWords / (totalDuration / 60)) : 0,
    };
  }, [transcript]);

  const handleCopyTranscript = () => {
    if (!transcript) return;
    const text = transcript.map(seg => seg.text).join(' ');
    navigator.clipboard.writeText(text);
  };

  const handleCopyTimestamped = () => {
    if (!transcript) return;
    const text = transcript
      .map(seg => `[${formatTime(seg.start)}] ${seg.text}`)
      .join('\n');
    navigator.clipboard.writeText(text);
  };

  // Transcription didn't run (null/undefined)
  if (!transcript) {
    return (
      <div className="bg-gray-800 rounded-lg p-6">
        <div className="text-center text-gray-400">
          <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
          </svg>
          <p className="text-sm">No transcript available</p>
          <p className="text-xs text-gray-500 mt-1">
            Transcript is generated during digest analysis if audio is present
          </p>
        </div>
      </div>
    );
  }

  // Transcription ran but found no speech (empty array)
  if (transcript.length === 0) {
    return (
      <div className="bg-gray-800 rounded-lg p-6">
        <div className="text-center text-gray-400">
          <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
          </svg>
          <p className="text-sm">No speech detected</p>
          <p className="text-xs text-gray-500 mt-1">
            Audio was analyzed but no speech was found in this video
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-lg overflow-hidden flex flex-col" style={{ maxHeight: '600px' }}>
      {/* Header */}
      <div className="p-3 border-b border-gray-700">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
            </svg>
            <span className="text-sm font-medium text-white">Whisper Transcript</span>
          </div>
          <div className="flex gap-1">
            <button
              onClick={handleCopyTranscript}
              className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
              title="Copy plain text"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </button>
            <button
              onClick={handleCopyTimestamped}
              className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
              title="Copy with timestamps"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </button>
          </div>
        </div>

        {/* Stats */}
        {stats && (
          <div className="flex gap-4 text-xs text-gray-400 mb-2">
            <span>{stats.segments} segments</span>
            <span>{stats.words} words</span>
            <span>{formatTime(stats.duration)}</span>
            <span>~{stats.wordsPerMinute} wpm</span>
          </div>
        )}

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search transcript..."
            className="w-full px-3 py-1.5 pl-8 bg-gray-700 border border-gray-600 rounded text-sm text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500"
          />
          <svg className="w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          {searchQuery && (
            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">
              {filteredSegments.length} results
            </span>
          )}
        </div>
      </div>

      {/* Transcript segments */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filteredSegments.map((segment, index) => {
          const isExpanded = expandedSegment === index;
          const hasWords = segment.words && segment.words.length > 0;

          // Get scene info
          const sceneNumber = sceneDetection?.cuts
            ? getSceneForTimestamp(segment.start, sceneDetection.cuts)
            : null;

          // Check if this is the first segment of a new scene
          const prevSegment = index > 0 ? filteredSegments[index - 1] : null;
          const prevSceneNumber = prevSegment && sceneDetection?.cuts
            ? getSceneForTimestamp(prevSegment.start, sceneDetection.cuts)
            : null;
          const isNewScene = sceneNumber !== null && sceneNumber !== prevSceneNumber;

          return (
            <div key={index}>
              {/* Scene marker */}
              {isNewScene && (
                <div className="flex items-center gap-2 my-2 px-2">
                  <div className="h-px flex-1 bg-orange-500/50" />
                  <span className="text-xs text-orange-400 font-medium">
                    Scene {sceneNumber}
                  </span>
                  <div className="h-px flex-1 bg-orange-500/50" />
                </div>
              )}

              <div
                className={`group rounded transition-colors ${
                  isExpanded ? 'bg-gray-700' : 'hover:bg-gray-700/50'
                }`}
              >
                <div
                  className="flex gap-2 p-2 cursor-pointer"
                  onClick={() => {
                    if (hasWords) {
                      setExpandedSegment(isExpanded ? null : index);
                    }
                    onSeekToTime?.(segment.start);
                  }}
                >
                  {/* Timestamp with scene info */}
                  <div className="flex flex-col items-end min-w-[50px]">
                    <span className="text-xs text-cyan-400 font-mono whitespace-nowrap">
                      {formatTime(segment.start)}
                    </span>
                    {sceneNumber !== null && !isNewScene && (
                      <span className="text-xs text-gray-500 font-mono">
                        S{sceneNumber}
                      </span>
                    )}
                  </div>

                  {/* Text */}
                  <p className="text-sm text-gray-200 flex-1">
                    {searchQuery ? (
                      highlightText(segment.text, searchQuery)
                    ) : (
                      segment.text
                    )}
                  </p>

                  {/* Expand indicator if has word-level timing */}
                  {hasWords && (
                    <svg
                      className={`w-4 h-4 text-gray-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  )}
                </div>

                {/* Word-level timing (expanded) */}
                {isExpanded && hasWords && (
                  <div className="px-2 pb-2 ml-[58px]">
                    <div className="flex flex-wrap gap-1">
                      {segment.words!.map((word, wordIndex) => (
                        <button
                          key={wordIndex}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSeekToTime?.(word.start);
                          }}
                          className="px-1.5 py-0.5 text-xs bg-gray-600 hover:bg-cyan-600 rounded transition-colors"
                          title={`${formatTime(word.start)} - ${formatTime(word.end)}`}
                        >
                          {word.word}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {filteredSegments.length === 0 && searchQuery && (
          <div className="text-center text-gray-400 py-4 text-sm">
            No segments match "{searchQuery}"
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Highlight search query matches in text
 */
function highlightText(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;

  const parts = text.split(new RegExp(`(${escapeRegex(query)})`, 'gi'));

  return parts.map((part, i) =>
    part.toLowerCase() === query.toLowerCase() ? (
      <mark key={i} className="bg-yellow-500/30 text-yellow-200 rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function escapeRegex(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
