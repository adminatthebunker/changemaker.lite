import { useState, useEffect, useCallback } from 'react';

// Types
interface ContentItem {
  id: number;
  filename: string;
  thumbnailPath?: string;
  tagCount: number;
}

interface TagSuggestion {
  tagId?: number;
  categoryName: string;
  tagName: string;
  confidence: number;
  frameIndices: number[];
  isMatched: boolean;
}

interface ContentTagResult {
  contentId: number;
  contentType: 'public' | 'inbox' | 'upload';
  filename: string;
  thumbnailPath?: string;
  existingTags: number[];
  suggestedTags: TagSuggestion[];
  framePaths?: string[];
  digestId?: number;
  processedAt: string;
}

interface TagGenerationJob {
  id: number;
  status: 'pending' | 'extracting' | 'analyzing' | 'completed' | 'failed' | 'cancelled';
  contentType: 'public' | 'inbox' | 'upload';
  progress: number;
  currentItem: number;
  totalItems: number;
  results?: ContentTagResult[];
  error?: string;
  createdAt: string;
  completedAt?: string;
}

type ContentType = 'public' | 'inbox' | 'upload';
type TagFilter = 'all' | 'tagged' | 'untagged';

const API_BASE = '/api';

export default function GenerateTagsTab() {
  // Content selection state
  const [contentType, setContentType] = useState<ContentType>('public');
  const [filter, setFilter] = useState<TagFilter>('untagged');
  const [content, setContent] = useState<ContentItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);

  // Stats
  const [stats, setStats] = useState({ total: 0, taggedCount: 0, untaggedCount: 0 });

  // Job state
  const [currentJob, setCurrentJob] = useState<TagGenerationJob | null>(null);
  const [jobLog, setJobLog] = useState<string>('');
  const [results, setResults] = useState<ContentTagResult[]>([]);

  // Options
  const [autoApplyThreshold, setAutoApplyThreshold] = useState(90);

  // Tag approvals (contentId -> Set of approved tagIds)
  const [approvals, setApprovals] = useState<Map<number, Set<number>>>(new Map());

  // JoyTag status
  const [joytagStatus, setJoytagStatus] = useState<{
    available: boolean;
    status?: string;
    modelLoaded?: boolean;
    gpuAvailable?: boolean;
    tagCount?: number;
    containerRunning?: boolean;
    containerExists?: boolean;
    reason?: string;
    error?: string;
  } | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  // Check JoyTag status on mount and periodically
  const checkJoyTag = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${API_BASE}/tag-generation/joytag-status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setJoytagStatus(await res.json());
      }
    } catch {
      setJoytagStatus({ available: false, reason: 'error' });
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    checkJoyTag();
    // Refresh status every 30 seconds
    const interval = setInterval(checkJoyTag, 30000);
    return () => clearInterval(interval);
  }, [checkJoyTag]);

  // Load content list
  const loadContent = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(
        `${API_BASE}/tag-generation/content?type=${contentType}&filter=${filter}&limit=100`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.ok) {
        const data = await res.json();
        setContent(data.items || []);
        setStats({
          total: data.total || 0,
          taggedCount: data.taggedCount || 0,
          untaggedCount: data.untaggedCount || 0,
        });
      }
    } catch (err) {
      console.error('Failed to load content:', err);
    } finally {
      setLoading(false);
    }
  }, [contentType, filter]);

  useEffect(() => {
    loadContent();
  }, [loadContent]);

  // Selection handlers
  const toggleSelection = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIds(new Set(content.map(c => c.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  // Start tag generation job
  const startGeneration = async () => {
    if (selectedIds.size === 0) return;

    const token = localStorage.getItem('accessToken');
    const res = await fetch(`${API_BASE}/tag-generation/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        contentType,
        contentIds: Array.from(selectedIds),
        options: { reuseDigestTags: true },
      }),
    });

    if (!res.ok) {
      const error = await res.json();
      alert(error.error || 'Failed to start job');
      return;
    }

    const data = await res.json();
    setJobLog('');
    setResults([]);
    setApprovals(new Map());

    // Start SSE connection
    connectToJobStream(data.jobId);
  };

  // Connect to SSE stream for job updates
  const connectToJobStream = (jobId: number) => {
    const token = localStorage.getItem('accessToken');
    const eventSource = new EventSource(`${API_BASE}/tag-generation/${jobId}/stream?token=${token}`);

    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);

      switch (data.type) {
        case 'status':
          setCurrentJob(prev => ({
            ...(prev || { id: jobId, contentType, createdAt: new Date().toISOString() }),
            id: jobId,
            status: data.status,
            progress: data.progress || 0,
            currentItem: data.currentItem || 0,
            totalItems: data.totalItems || 0,
          } as TagGenerationJob));
          break;

        case 'existing_log':
          setJobLog(data.data || '');
          break;

        case 'log':
          setJobLog(prev => prev + data.data + '\n');
          break;

        case 'progress':
          setCurrentJob(prev => prev ? { ...prev, progress: Math.round((data.current / data.total) * 100) } : null);
          break;

        case 'content_complete':
          if (data.result) {
            setResults(prev => [...prev, data.result]);
            // Pre-select high confidence tags
            const highConfTags = data.result.suggestedTags
              .filter((t: TagSuggestion) => t.tagId && t.confidence >= autoApplyThreshold)
              .map((t: TagSuggestion) => t.tagId!);
            if (highConfTags.length > 0) {
              setApprovals(prev => {
                const next = new Map(prev);
                next.set(data.result.contentId, new Set(highConfTags));
                return next;
              });
            }
          }
          break;

        case 'results':
          setResults(data.results || []);
          break;

        case 'complete':
          setCurrentJob(prev => prev ? { ...prev, status: 'completed' } : null);
          eventSource.close();
          break;

        case 'error':
          setCurrentJob(prev => prev ? { ...prev, status: 'failed', error: data.error } : null);
          eventSource.close();
          break;
      }
    };

    eventSource.onerror = () => {
      eventSource.close();
    };
  };

  // Toggle tag approval
  const toggleTagApproval = (contentId: number, tagId: number) => {
    setApprovals(prev => {
      const next = new Map(prev);
      const current = next.get(contentId) || new Set();
      if (current.has(tagId)) {
        current.delete(tagId);
      } else {
        current.add(tagId);
      }
      next.set(contentId, current);
      return next;
    });
  };

  // Approve all high-confidence tags for a result
  const approveHighConfidence = (result: ContentTagResult, threshold: number) => {
    const tagIds = result.suggestedTags
      .filter(t => t.tagId && t.confidence >= threshold)
      .map(t => t.tagId!);

    setApprovals(prev => {
      const next = new Map(prev);
      next.set(result.contentId, new Set(tagIds));
      return next;
    });
  };

  // Apply approved tags
  const applyApprovedTags = async () => {
    const token = localStorage.getItem('accessToken');

    const approvalsArray = Array.from(approvals.entries())
      .map(([contentId, tagIds]) => ({
        contentId,
        tagIds: Array.from(tagIds),
      }))
      .filter(a => a.tagIds.length > 0);

    if (approvalsArray.length === 0) {
      alert('No tags selected for approval');
      return;
    }

    const res = await fetch(`${API_BASE}/tag-generation/${currentJob?.id}/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ approvals: approvalsArray }),
    });

    if (res.ok) {
      const data = await res.json();
      alert(`Applied ${data.applied} tags successfully!`);
      // Refresh content list
      loadContent();
      // Clear job state
      setCurrentJob(null);
      setResults([]);
      setApprovals(new Map());
      setSelectedIds(new Set());
    } else {
      const error = await res.json();
      alert(error.error || 'Failed to apply tags');
    }
  };

  // Clear job and results
  const clearJob = () => {
    setCurrentJob(null);
    setResults([]);
    setApprovals(new Map());
    setJobLog('');
  };

  // Check if job is in progress
  const isJobInProgress = !!(currentJob && ['pending', 'extracting', 'analyzing'].includes(currentJob.status));

  return (
    <div className="space-y-6">
      {/* Header with Stats */}
      <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Generate Tags</h2>
            <p className="text-sm text-gray-400">Use AI to automatically generate tag suggestions</p>
          </div>
          <div className="flex items-center gap-4 text-sm">
            {/* JoyTag Status Indicator */}
            <JoyTagStatusBadge
              status={joytagStatus}
              loading={statusLoading}
              onRefresh={checkJoyTag}
            />
            <span className="text-gray-400">
              <span className="text-green-400 font-medium">{stats.taggedCount}</span> tagged
            </span>
            <span className="text-gray-400">
              <span className="text-yellow-400 font-medium">{stats.untaggedCount}</span> untagged
            </span>
          </div>
        </div>
      </div>

      {/* If job is in progress or has results, show that view */}
      {(currentJob || results.length > 0) ? (
        <div className="space-y-4">
          {/* Job Progress */}
          {currentJob && (
            <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  <StatusBadge status={currentJob.status} />
                  <span className="text-white font-medium">
                    Processing {currentJob.currentItem + 1} of {currentJob.totalItems}
                  </span>
                </div>
                {!isJobInProgress && (
                  <button
                    onClick={clearJob}
                    className="text-sm text-gray-400 hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>

              {isJobInProgress && (
                <div className="w-full bg-gray-700 rounded-full h-2">
                  <div
                    className="bg-purple-500 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${currentJob.progress}%` }}
                  />
                </div>
              )}

              {/* Log output */}
              {jobLog && (
                <div className="mt-3 bg-gray-900 rounded p-3 max-h-32 overflow-y-auto">
                  <pre className="text-xs text-gray-400 whitespace-pre-wrap">{jobLog}</pre>
                </div>
              )}
            </div>
          )}

          {/* Results */}
          {results.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-white">Results ({results.length} items)</h3>
                <div className="flex items-center gap-3">
                  <label className="text-sm text-gray-400">
                    Auto-select tags above:
                    <select
                      value={autoApplyThreshold}
                      onChange={(e) => setAutoApplyThreshold(parseInt(e.target.value))}
                      className="ml-2 bg-gray-700 text-white rounded px-2 py-1"
                    >
                      <option value={70}>70%</option>
                      <option value={80}>80%</option>
                      <option value={90}>90%</option>
                      <option value={100}>None</option>
                    </select>
                  </label>
                  <button
                    onClick={applyApprovedTags}
                    disabled={isJobInProgress}
                    className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Apply Selected Tags
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {results.map(result => (
                  <ResultCard
                    key={result.contentId}
                    result={result}
                    approvedTagIds={approvals.get(result.contentId) || new Set()}
                    onToggleTag={(tagId) => toggleTagApproval(result.contentId, tagId)}
                    onApproveHighConfidence={(threshold) => approveHighConfidence(result, threshold)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Content Selection View */
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex items-center gap-4 flex-wrap">
            <div>
              <label className="text-sm text-gray-400 mr-2">Source:</label>
              <select
                value={contentType}
                onChange={(e) => setContentType(e.target.value as ContentType)}
                className="bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 focus:ring-2 focus:ring-purple-500"
              >
                <option value="public">Public Media</option>
                <option value="upload">User Uploads</option>
                <option value="inbox" disabled>File Inbox (coming soon)</option>
              </select>
            </div>
            <div>
              <label className="text-sm text-gray-400 mr-2">Filter:</label>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value as TagFilter)}
                className="bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 focus:ring-2 focus:ring-purple-500"
              >
                <option value="all">All</option>
                <option value="untagged">Untagged Only</option>
                <option value="tagged">Tagged Only</option>
              </select>
            </div>
            <div className="flex-1" />
            <div className="flex items-center gap-2">
              {selectedIds.size > 0 && (
                <span className="text-sm text-gray-400">
                  {selectedIds.size} selected
                </span>
              )}
              <button
                onClick={selectAll}
                className="px-3 py-2 text-sm bg-gray-700 text-white rounded-lg hover:bg-gray-600"
              >
                Select All
              </button>
              {selectedIds.size > 0 && (
                <button
                  onClick={clearSelection}
                  className="px-3 py-2 text-sm bg-gray-700 text-white rounded-lg hover:bg-gray-600"
                >
                  Clear
                </button>
              )}
              <button
                onClick={startGeneration}
                disabled={selectedIds.size === 0 || loading}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Generate Tags
              </button>
            </div>
          </div>

          {/* Content Grid */}
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
            </div>
          ) : content.length === 0 ? (
            <div className="bg-gray-800 rounded-lg p-8 text-center border border-gray-700">
              <p className="text-gray-400">No content found matching your filters</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {content.map(item => (
                <ContentCard
                  key={item.id}
                  item={item}
                  isSelected={selectedIds.has(item.id)}
                  onToggle={() => toggleSelection(item.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Helper to get thumbnail URL from path
function getThumbnailUrl(thumbnailPath: string | undefined): string | null {
  if (!thumbnailPath) return null;
  // Database stores: /app/data/thumbnails/public_category_name.jpg
  // Nginx serves: /thumbnails/public_category_name.jpg via port 8081
  const filename = thumbnailPath.split('/').pop();
  if (!filename) return null;
  return `http://localhost:8081/thumbnails/${encodeURIComponent(filename)}`;
}

// Content card component
function ContentCard({
  item,
  isSelected,
  onToggle,
}: {
  item: ContentItem;
  isSelected: boolean;
  onToggle: () => void;
}) {
  const [imageError, setImageError] = useState(false);
  const thumbnailUrl = getThumbnailUrl(item.thumbnailPath);

  return (
    <div
      onClick={onToggle}
      className={`relative bg-gray-800 rounded-lg overflow-hidden cursor-pointer transition-all ${
        isSelected ? 'ring-2 ring-purple-500' : 'hover:ring-1 hover:ring-gray-600'
      }`}
    >
      {/* Thumbnail */}
      <div className="aspect-video bg-gray-900 relative">
        {thumbnailUrl && !imageError ? (
          <img
            src={thumbnailUrl}
            alt={item.filename}
            className="w-full h-full object-cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-600">
            <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
        )}

        {/* Selection checkbox */}
        <div className={`absolute top-2 left-2 w-6 h-6 rounded border-2 flex items-center justify-center transition-colors ${
          isSelected ? 'bg-purple-500 border-purple-500' : 'bg-black/50 border-white'
        }`}>
          {isSelected && (
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </div>

        {/* Tag count badge */}
        <div className={`absolute bottom-2 right-2 px-2 py-1 rounded text-xs font-medium ${
          item.tagCount > 0 ? 'bg-green-500/80 text-white' : 'bg-yellow-500/80 text-black'
        }`}>
          {item.tagCount} tags
        </div>
      </div>

      {/* Filename */}
      <div className="p-2">
        <p className="text-sm text-white truncate" title={item.filename}>
          {item.filename}
        </p>
      </div>
    </div>
  );
}

// Result card component
function ResultCard({
  result,
  approvedTagIds,
  onToggleTag,
  onApproveHighConfidence,
}: {
  result: ContentTagResult;
  approvedTagIds: Set<number>;
  onToggleTag: (tagId: number) => void;
  onApproveHighConfidence: (threshold: number) => void;
}) {
  const [imageError, setImageError] = useState(false);
  const thumbnailUrl = getThumbnailUrl(result.thumbnailPath);

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
      <div className="flex gap-4 p-4">
        {/* Thumbnail */}
        <div className="w-40 flex-shrink-0">
          <div className="aspect-video bg-gray-900 rounded overflow-hidden">
            {thumbnailUrl && !imageError ? (
              <img
                src={thumbnailUrl}
                alt={result.filename}
                className="w-full h-full object-cover"
                onError={() => setImageError(true)}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-600">
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </div>
            )}
          </div>
          <p className="text-xs text-gray-400 mt-2 truncate" title={result.filename}>
            {result.filename}
          </p>
          {result.digestId && (
            <p className="text-xs text-blue-400">From Digest #{result.digestId}</p>
          )}
        </div>

        {/* Suggested Tags */}
        <div className="flex-1">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-medium text-white">
              Suggested Tags ({result.suggestedTags.length})
            </h4>
            <button
              onClick={() => onApproveHighConfidence(80)}
              className="text-xs text-purple-400 hover:text-purple-300"
            >
              Select all &gt;80%
            </button>
          </div>

          {result.suggestedTags.length === 0 ? (
            <p className="text-sm text-gray-500">No tags suggested</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {result.suggestedTags.map((tag, idx) => {
                const isApproved = tag.tagId && approvedTagIds.has(tag.tagId);
                const confidenceColor = tag.confidence >= 80
                  ? 'text-green-400'
                  : tag.confidence >= 60
                    ? 'text-yellow-400'
                    : 'text-red-400';

                return (
                  <button
                    key={idx}
                    onClick={() => tag.tagId && onToggleTag(tag.tagId)}
                    disabled={!tag.tagId}
                    className={`px-3 py-1.5 rounded-lg text-sm transition-all flex items-center gap-2 ${
                      isApproved
                        ? 'bg-purple-500/30 border border-purple-500 text-white'
                        : tag.tagId
                          ? 'bg-gray-700 border border-gray-600 text-gray-300 hover:border-gray-500'
                          : 'bg-gray-700/50 border border-gray-700 text-gray-500 cursor-not-allowed'
                    }`}
                  >
                    <span className="text-xs text-gray-500">{tag.categoryName}:</span>
                    <span>{tag.tagName}</span>
                    <span className={`text-xs ${confidenceColor}`}>
                      {tag.confidence}%
                    </span>
                    {isApproved && (
                      <svg className="w-4 h-4 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                    {!tag.tagId && (
                      <span className="text-xs text-orange-400" title="No matching tag in database">new</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Status badge component
function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    pending: 'bg-yellow-500/20 text-yellow-400',
    extracting: 'bg-blue-500/20 text-blue-400',
    analyzing: 'bg-blue-500/20 text-blue-400',
    completed: 'bg-green-500/20 text-green-400',
    failed: 'bg-red-500/20 text-red-400',
    cancelled: 'bg-orange-500/20 text-orange-400',
  };

  return (
    <span className={`px-2 py-1 rounded text-xs font-medium ${colors[status] || 'bg-gray-500/20 text-gray-400'}`}>
      {status}
    </span>
  );
}

// JoyTag status badge with detailed tooltip
function JoyTagStatusBadge({
  status,
  loading,
  onRefresh,
}: {
  status: {
    available: boolean;
    status?: string;
    modelLoaded?: boolean;
    gpuAvailable?: boolean;
    tagCount?: number;
    containerRunning?: boolean;
    containerExists?: boolean;
    reason?: string;
    error?: string;
  } | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const [showTooltip, setShowTooltip] = useState(false);

  if (loading) {
    return (
      <span className="flex items-center gap-1.5 px-2 py-1 rounded bg-gray-500/20 text-gray-400">
        <span className="w-2 h-2 rounded-full bg-gray-400 animate-pulse" />
        Checking...
      </span>
    );
  }

  if (!status) {
    return (
      <button
        onClick={onRefresh}
        className="flex items-center gap-1.5 px-2 py-1 rounded bg-gray-500/20 text-gray-400 hover:bg-gray-500/30"
      >
        <span className="w-2 h-2 rounded-full bg-gray-400" />
        Unknown
      </button>
    );
  }

  // Determine overall status
  let statusColor = 'bg-red-500/20 text-red-400';
  let dotColor = 'bg-red-400';
  let statusText = 'Unavailable';

  if (status.available) {
    statusColor = 'bg-green-500/20 text-green-400';
    dotColor = 'bg-green-400';
    statusText = status.gpuAvailable ? 'JoyTag (GPU)' : 'JoyTag (CPU)';
  } else if (status.containerRunning) {
    statusColor = 'bg-yellow-500/20 text-yellow-400';
    dotColor = 'bg-yellow-400 animate-pulse';
    statusText = 'Starting...';
  } else if (status.containerExists) {
    statusColor = 'bg-orange-500/20 text-orange-400';
    dotColor = 'bg-orange-400';
    statusText = 'Container Stopped';
  } else {
    statusText = 'Not Configured';
  }

  return (
    <div className="relative">
      <button
        onClick={onRefresh}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        className={`flex items-center gap-1.5 px-2 py-1 rounded ${statusColor} hover:opacity-80 transition-opacity`}
      >
        <span className={`w-2 h-2 rounded-full ${dotColor}`} />
        {statusText}
        <svg className="w-3 h-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
      </button>

      {/* Tooltip with detailed status */}
      {showTooltip && (
        <div className="absolute top-full left-0 mt-2 z-50 w-64 bg-gray-900 border border-gray-700 rounded-lg shadow-xl p-3">
          <h4 className="text-sm font-semibold text-white mb-2">JoyTag Server Status</h4>
          <div className="space-y-1.5 text-xs">
            {/* Container Status */}
            <div className="flex justify-between">
              <span className="text-gray-400">Container:</span>
              <span className={
                status.containerRunning
                  ? 'text-green-400'
                  : status.containerExists
                    ? 'text-orange-400'
                    : 'text-red-400'
              }>
                {status.containerRunning
                  ? 'Running'
                  : status.containerExists
                    ? 'Stopped'
                    : 'Not Found'}
              </span>
            </div>

            {/* Service Status */}
            <div className="flex justify-between">
              <span className="text-gray-400">Service:</span>
              <span className={status.status === 'ok' ? 'text-green-400' : 'text-yellow-400'}>
                {status.status || 'Unknown'}
              </span>
            </div>

            {/* Model Status */}
            <div className="flex justify-between">
              <span className="text-gray-400">Model:</span>
              <span className={status.modelLoaded ? 'text-green-400' : 'text-yellow-400'}>
                {status.modelLoaded ? 'Loaded' : 'Not Loaded'}
              </span>
            </div>

            {/* GPU Status */}
            <div className="flex justify-between">
              <span className="text-gray-400">GPU:</span>
              <span className={status.gpuAvailable ? 'text-green-400' : 'text-gray-400'}>
                {status.gpuAvailable ? 'Available' : 'CPU Mode'}
              </span>
            </div>

            {/* Tag Count */}
            {status.tagCount && (
              <div className="flex justify-between">
                <span className="text-gray-400">Tags:</span>
                <span className="text-gray-300">{status.tagCount.toLocaleString()}</span>
              </div>
            )}

            {/* Error/Reason */}
            {(status.error || status.reason) && (
              <div className="mt-2 pt-2 border-t border-gray-700">
                <span className="text-red-400 break-words">
                  {status.error || status.reason}
                </span>
              </div>
            )}

            {/* Auto-start note */}
            {!status.containerRunning && status.containerExists && (
              <div className="mt-2 pt-2 border-t border-gray-700 text-gray-400">
                Container will auto-start when you generate tags.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
