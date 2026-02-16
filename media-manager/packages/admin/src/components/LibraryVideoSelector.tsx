import { useEffect, useState } from 'react';
import { useSFWMode } from '../contexts/SFWContext';

// Types
interface LibraryVideo {
  id: number;
  filename: string;
  path: string;
  studio: string | null;
  performer: string | null;
  title: string | null;
  durationSeconds: number | null;
  quality: string | null;
  orientation: string | null;
  fileSize: number | null;
}

interface LibraryVideoSelectorProps {
  onSelect: (video: LibraryVideo) => void;
  onTestSelect?: (video: LibraryVideo) => void;
  onClose?: () => void;
  selectedVideoId?: number | null;
  title?: string;
  showTestOption?: boolean;
  testLabel?: string;
}

export function LibraryVideoSelector({
  onSelect,
  onTestSelect,
  onClose,
  selectedVideoId,
  title,
  showTestOption,
  testLabel = 'Test',
}: LibraryVideoSelectorProps) {
  const { sfwMode } = useSFWMode();
  const [videos, setVideos] = useState<LibraryVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoverPreview, setHoverPreview] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Filters
  const [orientationFilter, setOrientationFilter] = useState<'all' | 'H' | 'V'>('all');
  const [qualityFilter, setQualityFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'size' | 'duration'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Pagination
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const limit = 24;

  // Auth helpers
  const getMediaToken = () => localStorage.getItem('accessToken') || '';

  const getThumbnailUrl = (videoId: number) =>
    `/api/admin/videos/${videoId}/thumbnail?token=${encodeURIComponent(getMediaToken())}`;

  const getVideoUrl = (videoId: number) =>
    `/api/admin/videos/${videoId}/stream?token=${encodeURIComponent(getMediaToken())}`;

  // Fetch videos with server-side filtering and sorting
  const fetchVideos = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (orientationFilter !== 'all') params.append('orientation', orientationFilter);
      if (qualityFilter !== 'all') params.append('quality', qualityFilter);
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      params.append('sort', sortBy);
      params.append('order', sortOrder);
      params.append('limit', String(limit));
      params.append('offset', String(page * limit));

      const response = await fetch(`/api/videos?${params}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setVideos(data.data || []);
      setTotal(data.total || 0);
    } catch (err) {
      console.error('Failed to fetch library videos:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVideos();
  }, [orientationFilter, qualityFilter, sortBy, sortOrder, page, searchQuery]);

  // Reset page when filters change
  useEffect(() => {
    setPage(0);
  }, [orientationFilter, qualityFilter, sortBy, sortOrder, searchQuery]);

  // Format helpers
  const formatDuration = (seconds: number | null) => {
    if (!seconds) return '--:--';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatFileSize = (bytes: number | null) => {
    if (!bytes) return '--';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  // Handle video selection
  const handleVideoClick = (video: LibraryVideo) => {
    onSelect(video);
  };

  // Handle test selection
  const handleTestClick = (video: LibraryVideo, e: React.MouseEvent) => {
    e.stopPropagation();
    if (onTestSelect) {
      onTestSelect(video);
    }
  };

  const totalPages = Math.ceil(total / limit);

  const content = (
    <div className="space-y-4">
      {/* Search Bar */}
      <div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by filename, title..."
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-purple-500"
        />
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-3 items-center">
        {/* Orientation Filter */}
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">Orientation:</span>
          <select
            value={orientationFilter}
            onChange={(e) => setOrientationFilter(e.target.value as 'all' | 'H' | 'V')}
            className="px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm focus:outline-none focus:border-purple-500"
          >
            <option value="all">All</option>
            <option value="H">Horizontal</option>
            <option value="V">Vertical</option>
          </select>
        </div>

        {/* Quality Filter */}
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">Quality:</span>
          <select
            value={qualityFilter}
            onChange={(e) => setQualityFilter(e.target.value)}
            className="px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm focus:outline-none focus:border-purple-500"
          >
            <option value="all">All</option>
            <option value="4K">4K</option>
            <option value="1440p">1440p</option>
            <option value="1080p">1080p</option>
            <option value="720p">720p</option>
            <option value="480p">480p</option>
            <option value="SD">SD</option>
          </select>
        </div>

        {/* Sort */}
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">Sort:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'date' | 'name' | 'size' | 'duration')}
            className="px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm focus:outline-none focus:border-purple-500"
          >
            <option value="date">Date Added</option>
            <option value="name">Name</option>
            <option value="size">Size</option>
            <option value="duration">Duration</option>
          </select>
          <button
            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            className="p-1.5 bg-gray-700 border border-gray-600 rounded hover:bg-gray-600 transition-colors"
            title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
          >
            <svg
              className={`w-4 h-4 transition-transform ${sortOrder === 'asc' ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>

        {/* Refresh */}
        <button
          onClick={fetchVideos}
          disabled={loading}
          className="p-1.5 bg-gray-700 border border-gray-600 rounded hover:bg-gray-600 transition-colors disabled:opacity-50"
          title="Refresh"
        >
          <svg
            className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>

        {/* Count */}
        <span className="text-sm text-gray-500 ml-auto">
          {total} videos total
        </span>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
        </div>
      ) : videos.length === 0 ? (
        <div className="bg-gray-800/50 rounded-lg p-8 text-center">
          <p className="text-gray-400">No videos found</p>
          <p className="text-gray-500 text-sm mt-2">Try adjusting your filters or search query</p>
        </div>
      ) : (
        <>
          {/* Videos Grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 max-h-[500px] overflow-y-auto pr-2">
            {videos.map((video) => {
              const isSelected = selectedVideoId === video.id;

              return (
                <div
                  key={video.id}
                  onClick={() => handleVideoClick(video)}
                  className={`bg-gray-800 rounded-lg overflow-hidden border-2 cursor-pointer transition-all ${
                    isSelected
                      ? 'border-purple-500 ring-2 ring-purple-500/50'
                      : 'border-transparent hover:border-gray-600'
                  }`}
                >
                  {/* Thumbnail / Video Preview */}
                  <div
                    className="aspect-video bg-gray-900 relative"
                    onMouseEnter={() => !sfwMode && setHoverPreview(video.id)}
                    onMouseLeave={() => setHoverPreview(null)}
                  >
                    {sfwMode ? (
                      <div className="w-full h-full bg-purple-900 flex flex-col items-center justify-center">
                        <svg className="w-8 h-8 text-purple-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                        <span className="text-purple-300 text-[10px] font-medium">SFW Mode</span>
                      </div>
                    ) : hoverPreview === video.id ? (
                      <video
                        src={getVideoUrl(video.id)}
                        className="w-full h-full object-cover"
                        autoPlay
                        muted
                        loop
                      />
                    ) : (
                      <img
                        src={getThumbnailUrl(video.id)}
                        alt={video.filename}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    )}

                    {/* Selection indicator */}
                    {isSelected && (
                      <div className="absolute top-2 left-2 bg-purple-600 text-white p-1 rounded-full">
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                      </div>
                    )}

                    {/* Duration badge */}
                    <div className="absolute bottom-2 right-2 bg-black/80 text-white text-xs px-2 py-1 rounded">
                      {formatDuration(video.durationSeconds)}
                    </div>

                    {/* Quality and orientation badges */}
                    <div className="absolute top-2 right-2 flex gap-1">
                      {video.quality && (
                        <span className="bg-black/80 text-white text-xs px-2 py-1 rounded">{video.quality}</span>
                      )}
                      {video.orientation && (
                        <span className="bg-black/80 text-white text-xs px-2 py-1 rounded">
                          {video.orientation === 'H' ? 'H' : 'V'}
                        </span>
                      )}
                    </div>

                    {/* Play icon overlay */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity pointer-events-none">
                      <div className="w-12 h-12 bg-black/50 rounded-full flex items-center justify-center">
                        <svg className="w-6 h-6 text-white ml-1" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  {/* Info */}
                  <div className="p-3 space-y-1">
                    <p className="text-sm text-white truncate" title={video.filename}>
                      {video.filename}
                    </p>
                    <div className="flex items-center justify-between text-xs text-gray-400">
                      <span>{video.studio || 'Unknown'}</span>
                      <span>{formatFileSize(video.fileSize)}</span>
                    </div>
                    {video.performer && (
                      <p className="text-xs text-gray-500 truncate">{video.performer}</p>
                    )}
                    {/* Test and Generate buttons when showTestOption is enabled */}
                    {showTestOption && onTestSelect && (
                      <div className="flex gap-2 mt-2">
                        <button
                          onClick={(e) => handleTestClick(video, e)}
                          className="flex-1 px-2 py-1 text-xs bg-gray-700 text-gray-300 rounded hover:bg-gray-600 transition-colors"
                        >
                          {testLabel}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect(video);
                          }}
                          className="flex-1 px-2 py-1 text-xs bg-purple-600 text-white rounded hover:bg-purple-500 transition-colors"
                        >
                          Generate
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={() => setPage(Math.max(0, page - 1))}
                disabled={page === 0}
                className="px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <span className="text-sm text-gray-400">
                Page {page + 1} of {totalPages}
              </span>
              <button
                onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
                disabled={page >= totalPages - 1}
                className="px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );

  // If onClose is provided, wrap content in a modal
  if (onClose) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
        <div className="bg-gray-900 rounded-lg w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col border border-gray-700">
          {/* Modal Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
            <h2 className="text-lg font-semibold text-white">
              {title || 'Select Video'}
            </h2>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white transition-colors rounded-lg hover:bg-gray-800"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Modal Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {content}
          </div>

          {/* Modal Footer with Test Option */}
          {showTestOption && onTestSelect && (
            <div className="px-6 py-4 border-t border-gray-700 bg-gray-800/50">
              <p className="text-sm text-gray-400">
                Click a video to start full generation, or use the test button for sample frames only.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return content;
}

export type { LibraryVideo };
