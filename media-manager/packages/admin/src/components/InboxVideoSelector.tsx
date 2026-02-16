import { useEffect, useState } from 'react';
import { useSFWMode } from '../contexts/SFWContext';

// Types
interface InboxFile {
  filename: string;
  path: string;
  size: number;
  duration: number;
  quality: string;
  orientation: 'H' | 'V';
  codec: string;
  resolution: { width: number; height: number };
  dateAdded: string;
  thumbnailUrl: string;
  subfolder?: string;
}

interface InboxFolder {
  name: string;
  path: string;
  fileCount: number;
  totalSize: number;
  createdAt: string;
  digestId?: number;
  source?: string;
}

interface InboxVideoSelectorProps {
  onSelect: (file: InboxFile) => void;
  selectedFilename?: string;
}

export function InboxVideoSelector({ onSelect, selectedFilename }: InboxVideoSelectorProps) {
  const { sfwMode } = useSFWMode();
  const [files, setFiles] = useState<InboxFile[]>([]);
  const [folders, setFolders] = useState<InboxFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoverPreview, setHoverPreview] = useState<string | null>(null);

  // Filters
  const [orientationFilter, setOrientationFilter] = useState<'all' | 'H' | 'V'>('all');
  const [qualityFilter, setQualityFilter] = useState<string>('all');
  const [lengthFilter, setLengthFilter] = useState<'all' | 'short' | 'medium' | 'long' | 'verylong'>('all');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'size' | 'duration'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Folder modal state
  const [selectedFolder, setSelectedFolder] = useState<InboxFolder | null>(null);
  const [folderFiles, setFolderFiles] = useState<InboxFile[]>([]);
  const [folderLoading, setFolderLoading] = useState(false);

  // Auth helpers
  const getMediaToken = () => localStorage.getItem('accessToken') || '';

  const getThumbnailUrl = (filename: string, subfolder?: string) => {
    if (subfolder) {
      return `/api/admin/inbox/folders/${encodeURIComponent(subfolder)}/thumbnail/${encodeURIComponent(filename)}?token=${encodeURIComponent(getMediaToken())}`;
    }
    return `/api/admin/inbox/thumbnail/${encodeURIComponent(filename)}?token=${encodeURIComponent(getMediaToken())}`;
  };

  const getVideoUrl = (filename: string, subfolder?: string) => {
    if (subfolder) {
      return `/api/admin/inbox/folders/${encodeURIComponent(subfolder)}/video/${encodeURIComponent(filename)}?token=${encodeURIComponent(getMediaToken())}`;
    }
    return `/api/admin/inbox/video/${encodeURIComponent(filename)}?token=${encodeURIComponent(getMediaToken())}`;
  };

  // Fetch files
  const fetchFiles = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (orientationFilter !== 'all') params.append('orientation', orientationFilter);
      if (qualityFilter !== 'all') params.append('quality', qualityFilter);
      if (lengthFilter !== 'all') params.append('duration', lengthFilter);
      params.append('sort', sortBy);
      params.append('order', sortOrder);

      const response = await fetch(`/api/admin/inbox/files?${params}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setFiles(data.files || []);
      setFolders(data.folders || []);
    } catch (err) {
      console.error('Failed to fetch inbox files:', err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch folder contents
  const fetchFolderFiles = async (folderName: string) => {
    try {
      setFolderLoading(true);
      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folderName)}/files`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setFolderFiles(data.files || []);
    } catch (err) {
      console.error('Failed to fetch folder files:', err);
    } finally {
      setFolderLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles();
  }, [orientationFilter, qualityFilter, lengthFilter, sortBy, sortOrder]);

  useEffect(() => {
    if (selectedFolder) {
      fetchFolderFiles(selectedFolder.name);
    }
  }, [selectedFolder]);

  // Format helpers
  const formatDuration = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  // Handle file selection
  const handleFileClick = (file: InboxFile) => {
    onSelect(file);
  };

  // Render file card
  const renderFileCard = (file: InboxFile, inFolder = false) => {
    const isSelected = selectedFilename === file.filename;
    const subfolder = inFolder ? selectedFolder?.name : undefined;

    return (
      <div
        key={file.filename}
        onClick={() => handleFileClick({ ...file, subfolder })}
        className={`bg-gray-800 rounded-lg overflow-hidden border-2 cursor-pointer transition-all ${
          isSelected
            ? 'border-purple-500 ring-2 ring-purple-500/50'
            : 'border-transparent hover:border-gray-600'
        }`}
      >
        {/* Thumbnail / Video Preview */}
        <div
          className="aspect-video bg-gray-900 relative"
          onMouseEnter={() => !sfwMode && setHoverPreview(file.filename)}
          onMouseLeave={() => setHoverPreview(null)}
        >
          {sfwMode ? (
            <div className="w-full h-full bg-purple-900 flex flex-col items-center justify-center">
              <svg className="w-6 h-6 text-purple-400 mb-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              <span className="text-purple-300 text-[9px] font-medium">SFW Mode</span>
            </div>
          ) : hoverPreview === file.filename ? (
            <video
              src={getVideoUrl(file.filename, subfolder)}
              className="w-full h-full object-cover"
              autoPlay
              muted
              loop
            />
          ) : (
            <img
              src={getThumbnailUrl(file.filename, subfolder)}
              alt={file.filename}
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          )}

          {/* Selection indicator */}
          {isSelected && (
            <div className="absolute top-1 left-1 bg-purple-600 text-white p-0.5 rounded-full">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
            </div>
          )}

          {/* Duration badge */}
          <div className="absolute bottom-1 right-1 bg-black/80 text-white text-[10px] px-1.5 py-0.5 rounded">
            {formatDuration(file.duration)}
          </div>

          {/* Quality and orientation badges */}
          <div className="absolute top-1 right-1 flex gap-0.5">
            <span className="bg-black/80 text-white text-[10px] px-1.5 py-0.5 rounded">{file.quality}</span>
            <span className="bg-black/80 text-white text-[10px] px-1.5 py-0.5 rounded">
              {file.orientation === 'H' ? 'H' : 'V'}
            </span>
          </div>

          {/* Play icon overlay */}
          <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity pointer-events-none">
            <div className="w-8 h-8 bg-black/50 rounded-full flex items-center justify-center">
              <svg className="w-4 h-4 text-white ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            </div>
          </div>
        </div>

        {/* Info */}
        <div className="p-2 space-y-0.5">
          <p className="text-xs text-white truncate" title={file.filename}>
            {file.filename}
          </p>
          <div className="flex items-center justify-between text-[10px] text-gray-400">
            <span>{formatFileSize(file.size)}</span>
            <span>{file.resolution.width}x{file.resolution.height}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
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

        {/* Length Filter */}
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">Length:</span>
          <select
            value={lengthFilter}
            onChange={(e) => setLengthFilter(e.target.value as typeof lengthFilter)}
            className="px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm focus:outline-none focus:border-purple-500"
          >
            <option value="all">All</option>
            <option value="short">&lt; 5 min</option>
            <option value="medium">5-15 min</option>
            <option value="long">15-30 min</option>
            <option value="verylong">30+ min</option>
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
          onClick={fetchFiles}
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
          {files.length} files{folders.length > 0 && `, ${folders.length} folders`}
        </span>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
        </div>
      ) : files.length === 0 && folders.length === 0 ? (
        <div className="bg-gray-800/50 rounded-lg p-8 text-center">
          <p className="text-gray-400">No files in inbox</p>
          <p className="text-gray-500 text-sm mt-2">
            Add files to <code className="bg-gray-700 px-2 py-1 rounded">media/local/inbox</code> to see them here
          </p>
        </div>
      ) : (
        <>
          {/* Files Grid */}
          <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 max-h-[500px] overflow-y-auto pr-2">
            {/* Folders first */}
            {folders.map((folder) => (
              <div
                key={`folder-${folder.name}`}
                className="bg-gray-800 rounded-lg overflow-hidden border-2 border-transparent hover:border-purple-500 transition-colors cursor-pointer"
                onClick={() => setSelectedFolder(folder)}
              >
                {/* Folder Icon */}
                <div className="aspect-video bg-gradient-to-br from-purple-900/50 to-gray-900 relative flex items-center justify-center">
                  <svg className="w-10 h-10 text-purple-400" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.89 2 1.99 2H20c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
                  </svg>
                  <div className="absolute bottom-1 right-1 bg-purple-600 text-white text-[10px] px-1.5 py-0.5 rounded-full font-medium">
                    {folder.fileCount} files
                  </div>
                  {folder.source && (
                    <div className="absolute top-1 right-1 bg-black/80 text-purple-400 text-[10px] px-1.5 py-0.5 rounded">
                      {folder.source}
                    </div>
                  )}
                </div>
                <div className="p-2">
                  <p className="text-xs text-white truncate font-medium" title={folder.name}>
                    {folder.name}
                  </p>
                  <div className="flex items-center justify-between text-[10px] text-gray-400 mt-0.5">
                    <span>{formatFileSize(folder.totalSize)}</span>
                  </div>
                </div>
              </div>
            ))}

            {/* Then files */}
            {files.map((file) => renderFileCard(file))}
          </div>
        </>
      )}

      {/* Folder Modal */}
      {selectedFolder && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
          onClick={() => setSelectedFolder(null)}
        >
          <div
            className="bg-gray-900 rounded-lg w-full max-w-4xl max-h-[80vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 border-b border-gray-700 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">{selectedFolder.name}</h3>
                <p className="text-sm text-gray-400">
                  {selectedFolder.fileCount} files - {formatFileSize(selectedFolder.totalSize)}
                </p>
              </div>
              <button
                onClick={() => setSelectedFolder(null)}
                className="p-2 text-gray-400 hover:text-white transition-colors"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-4 overflow-y-auto flex-1">
              {folderLoading ? (
                <div className="flex items-center justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
                </div>
              ) : folderFiles.length === 0 ? (
                <div className="text-center text-gray-400 py-8">No video files in this folder</div>
              ) : (
                <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2">
                  {folderFiles.map((file) => renderFileCard(file, true))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export type { InboxFile };
