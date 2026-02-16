import { useState, useEffect, useMemo } from 'react';

interface ComprehensiveLogModalProps {
  digestId: number;
  isOpen: boolean;
  onClose: () => void;
  authHeaders?: Record<string, string>;
}

type FilterType = 'all' | 'operations' | 'frames' | 'segments' | 'metadata';

export function ComprehensiveLogModal({
  digestId,
  isOpen,
  onClose,
  authHeaders = {},
}: ComprehensiveLogModalProps) {
  const [log, setLog] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('all');

  useEffect(() => {
    if (!isOpen) {
      setLog('');
      setError(null);
      setSearchQuery('');
      setFilterType('all');
      return;
    }

    async function fetchLog() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/digests/${digestId}/comprehensive-log`, {
          headers: authHeaders,
        });
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || `Failed to fetch log: ${response.status}`);
        }
        const data = await response.json();
        setLog(data.log || '');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load log');
      } finally {
        setLoading(false);
      }
    }

    fetchLog();
  }, [digestId, isOpen, authHeaders]);

  // Filter and search log content
  const filteredLog = useMemo(() => {
    if (!log) return '';

    let result = log;

    // Apply filter
    if (filterType !== 'all') {
      const lines = log.split('\n');
      const filtered: string[] = [];
      let sectionType: FilterType = 'all';

      for (const line of lines) {
        // Detect section headers
        if (line.includes('TAG TIMELINE') || line.includes('FRAME ANALYSIS') || line.includes('Frame ') || line.includes('--- FRAME')) {
          sectionType = 'frames';
        } else if (line.includes('PIPELINE EXECUTION') || line.includes('CONTAINER OPERATIONS') || line.includes('GPU MEMORY') || line.includes('Containers Used') || line.includes('VRAM:')) {
          sectionType = 'operations';
        } else if (line.includes('SEGMENTS') || line.includes('AUTO-GENERATED SEQUENCE') || line.includes('Tags:') || line.includes('Clips:')) {
          sectionType = 'segments';
        } else if (line.includes('METADATA') || line.includes('CONFIGURATION') || line.startsWith('Digest ID:') || line.startsWith('Video ID:')) {
          sectionType = 'metadata';
        }

        if (filterType === sectionType || line.startsWith('═') || line.startsWith('─')) {
          filtered.push(line);
        }
      }

      result = filtered.join('\n');
    }

    // Apply search
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      const lines = result.split('\n');
      const matchingLines: string[] = [];

      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(query)) {
          // Include context: 2 lines before and after
          const start = Math.max(0, i - 2);
          const end = Math.min(lines.length, i + 3);
          for (let j = start; j < end; j++) {
            if (!matchingLines.includes(lines[j])) {
              matchingLines.push(lines[j]);
            }
          }
          // Add separator
          matchingLines.push('...');
        }
      }

      result = matchingLines.join('\n');
    }

    return result;
  }, [log, filterType, searchQuery]);

  // Highlight search matches
  const highlightedLog = useMemo(() => {
    if (!searchQuery.trim() || !filteredLog) return filteredLog;

    const query = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return filteredLog.replace(
      new RegExp(`(${query})`, 'gi'),
      '<mark class="bg-yellow-500/50 text-yellow-200">$1</mark>'
    );
  }, [filteredLog, searchQuery]);

  // Count stats
  const stats = useMemo(() => {
    if (!log) return null;
    const lines = log.split('\n');
    const frameMatches = log.match(/Frame \d+|--- FRAME \d+/gi) || [];
    const containerMatches = log.match(/started → ready|container.*ready/gi) || [];
    const searchMatches = searchQuery.trim()
      ? (log.toLowerCase().match(new RegExp(searchQuery.toLowerCase(), 'g')) || [])
      : [];

    // Extract segment count from log
    const segmentCountMatch = log.match(/Total segments: (\d+)/i);
    const segmentCount = segmentCountMatch ? parseInt(segmentCountMatch[1], 10) : 0;

    return {
      lines: lines.length,
      containers: containerMatches.length,
      frames: new Set(frameMatches.map(m => m.toLowerCase())).size,
      segments: segmentCount,
      size: (new Blob([log]).size / 1024).toFixed(1),
      searchMatches: searchMatches.length,
    };
  }, [log, searchQuery]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(filteredLog);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const textArea = document.createElement('textarea');
      textArea.value = filteredLog;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    // Direct download via URL
    const url = `/api/digests/${digestId}/comprehensive-log?download=true`;
    window.open(url, '_blank');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg w-full max-w-6xl h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-500/20 rounded-full">
              <svg className="w-5 h-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <h3 className="text-lg font-bold text-white">Comprehensive Digest Log</h3>
            <span className="text-gray-400 text-sm">Digest #{digestId}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              disabled={loading || !log}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 disabled:bg-gray-700/50 disabled:text-gray-500 rounded transition-colors"
            >
              {copied ? (
                <>
                  <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="text-green-400">Copied!</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  Copy
                </>
              )}
            </button>
            <button
              onClick={handleDownload}
              disabled={loading || !log}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 disabled:bg-blue-600/50 disabled:text-gray-400 rounded transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download
            </button>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-700 rounded transition-colors"
            >
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Search and Filter Bar */}
        <div className="px-6 py-3 border-b border-gray-700 flex flex-wrap items-center gap-4">
          {/* Search */}
          <div className="flex-1 min-w-[200px] relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search log content..."
              className="w-full px-3 py-1.5 pl-8 bg-gray-700 border border-gray-600 rounded text-sm text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
            />
            <svg className="w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            {searchQuery && stats && (
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">
                {stats.searchMatches} matches
              </span>
            )}
          </div>

          {/* Filter buttons */}
          <div className="flex bg-gray-700 rounded-lg p-0.5">
            {(['all', 'frames', 'operations', 'segments', 'metadata'] as FilterType[]).map(type => (
              <button
                key={type}
                onClick={() => setFilterType(type)}
                className={`px-3 py-1 text-xs rounded capitalize transition-colors ${
                  filterType === type
                    ? 'bg-gray-600 text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          {/* Quick Stats */}
          {stats && (
            <div className="flex gap-4 text-xs text-gray-400">
              <span>{stats.frames} frames</span>
              <span>{stats.containers} containers</span>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <div className="flex items-center gap-3 text-gray-400">
                <svg className="w-6 h-6 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                <span>Loading comprehensive log...</span>
              </div>
            </div>
          ) : error ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="text-red-400 mb-2">
                  <svg className="w-12 h-12 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <p className="text-red-400 font-medium">{error}</p>
                <button
                  onClick={() => window.location.reload()}
                  className="mt-4 px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded transition-colors text-sm"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : !log ? (
            <div className="flex items-center justify-center h-full text-gray-400">
              No log data available
            </div>
          ) : (
            <pre
              className="text-xs text-gray-300 font-mono whitespace-pre-wrap bg-gray-900 p-4 rounded-lg min-h-full"
              dangerouslySetInnerHTML={{ __html: highlightedLog }}
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-gray-700 flex items-center justify-between text-sm text-gray-400">
          <span>
            {filteredLog ? `${filteredLog.split('\n').length.toLocaleString()} lines` : ''}
            {filterType !== 'all' && ` (filtered from ${stats?.lines.toLocaleString() || 0})`}
          </span>
          <span>
            {stats ? `${stats.size} KB` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
