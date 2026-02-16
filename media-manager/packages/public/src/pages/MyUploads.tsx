import { useState, useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { Navigate } from 'react-router-dom';

interface Upload {
  id: number;
  filename: string;
  originalFilename: string | null;
  durationSeconds: number | null;
  quality: string | null;
  orientation: 'H' | 'V' | null;
  fileSize: number | null;
  thumbnailPath: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewNotes: string | null;
  publicMediaId: number | null;
  createdAt: string;
  reviewedAt: string | null;
}

interface UploadsResponse {
  data: Upload[];
}

export default function MyUploads() {
  const { user } = useAuth();
  const { get, del } = useApi();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteLoading, setDeleteLoading] = useState<number | null>(null);

  // Redirect non-trusted users
  if (!user?.isTrusted) {
    return <Navigate to="/" replace />;
  }

  useEffect(() => {
    loadUploads();
  }, []);

  const loadUploads = async () => {
    try {
      const response = await get<UploadsResponse>('/api/uploads/my');
      setUploads(response.data);
    } catch (err) {
      console.error('Failed to load uploads:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (uploadId: number) => {
    const upload = uploads.find(u => u.id === uploadId);
    if (!upload) return;

    // Different confirmation messages based on status
    let confirmMessage: string;
    if (upload.status === 'approved') {
      confirmMessage = 'This video has been approved and is live on the site. Deleting it will:\n\n' +
        '• Remove the video from the public gallery\n' +
        '• Remove it from any playlists it\'s been added to\n' +
        '• Delete all associated comments and reactions\n\n' +
        'This action cannot be undone. Are you sure?';
    } else if (upload.status === 'rejected') {
      confirmMessage = 'Delete this rejected upload from your history?';
    } else {
      confirmMessage = 'Are you sure you want to delete this pending upload?';
    }

    if (!confirm(confirmMessage)) return;

    setDeleteLoading(uploadId);
    try {
      await del(`/api/uploads/${uploadId}`);
      setUploads(uploads.filter(u => u.id !== uploadId));
    } catch (err) {
      console.error('Failed to delete upload:', err);
      alert('Failed to delete upload. Please try again.');
    } finally {
      setDeleteLoading(null);
    }
  };

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return '-';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatFileSize = (bytes: number | null) => {
    if (!bytes) return '-';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString();
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-1 bg-yellow-600/20 text-yellow-400 rounded text-xs">
            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" />
            </svg>
            Pending Review
          </span>
        );
      case 'approved':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-1 bg-green-600/20 text-green-400 rounded text-xs">
            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
            Approved
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-1 bg-red-600/20 text-red-400 rounded text-xs">
            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
            </svg>
            Rejected
          </span>
        );
      default:
        return <span className="px-2 py-1 bg-gray-600/20 text-gray-400 rounded text-xs">{status}</span>;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-cyan-500" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-cyan-600 rounded-lg flex items-center justify-center">
          <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
        </div>
        <div>
          <h1 className="text-2xl font-bold text-white">My Uploads</h1>
          <p className="text-gray-400 text-sm">Track and manage your uploaded videos</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-gray-800 rounded-lg p-4">
          <p className="text-sm text-gray-400">Pending</p>
          <p className="text-2xl font-bold text-yellow-400">
            {uploads.filter(u => u.status === 'pending').length}
          </p>
        </div>
        <div className="bg-gray-800 rounded-lg p-4">
          <p className="text-sm text-gray-400">Approved</p>
          <p className="text-2xl font-bold text-green-400">
            {uploads.filter(u => u.status === 'approved').length}
          </p>
        </div>
        <div className="bg-gray-800 rounded-lg p-4">
          <p className="text-sm text-gray-400">Rejected</p>
          <p className="text-2xl font-bold text-red-400">
            {uploads.filter(u => u.status === 'rejected').length}
          </p>
        </div>
      </div>

      {/* Uploads List */}
      {uploads.length === 0 ? (
        <div className="bg-gray-800 rounded-lg p-8 text-center">
          <svg className="w-16 h-16 text-gray-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <h3 className="text-lg font-medium text-white mb-2">No uploads yet</h3>
          <p className="text-gray-400">
            Use the Upload button in the sidebar to submit your first video.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {uploads.map((upload) => (
            <div key={upload.id} className="bg-gray-800 rounded-lg overflow-hidden">
              {/* Thumbnail */}
              <div className="aspect-video bg-gray-900 relative">
                {upload.thumbnailPath ? (
                  <img
                    src={`/api${upload.thumbnailPath}`}
                    alt={upload.originalFilename || upload.filename}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-600">
                    <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                  </div>
                )}
                {/* Duration badge */}
                {upload.durationSeconds && (
                  <div className="absolute bottom-2 right-2 bg-black/80 text-white text-xs px-2 py-1 rounded">
                    {formatDuration(upload.durationSeconds)}
                  </div>
                )}
                {/* Orientation badge */}
                {upload.orientation && (
                  <div className="absolute top-2 left-2 bg-black/80 text-white text-xs px-2 py-1 rounded">
                    {upload.orientation === 'H' ? 'Horizontal' : 'Vertical'}
                  </div>
                )}
              </div>

              {/* Info */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  {getStatusBadge(upload.status)}
                  <span className="text-gray-500 text-xs">
                    {upload.quality} • {formatFileSize(upload.fileSize)}
                  </span>
                </div>

                <p className="text-sm text-white truncate" title={upload.originalFilename || upload.filename}>
                  {upload.originalFilename || upload.filename}
                </p>

                <p className="text-xs text-gray-500">
                  Uploaded {formatDate(upload.createdAt)}
                </p>

                {upload.reviewNotes && (
                  <div className={`text-xs p-2 rounded ${
                    upload.status === 'rejected'
                      ? 'bg-red-900/20 text-red-400'
                      : 'bg-gray-700 text-gray-300'
                  }`}>
                    <span className="font-medium">Note:</span> {upload.reviewNotes}
                  </div>
                )}

                {/* Actions */}
                <button
                  onClick={() => handleDelete(upload.id)}
                  disabled={deleteLoading === upload.id}
                  className={`w-full px-3 py-2 text-white rounded text-sm disabled:opacity-50 transition-colors ${
                    upload.status === 'approved'
                      ? 'bg-red-700 hover:bg-red-600'
                      : 'bg-gray-700 hover:bg-gray-600'
                  }`}
                >
                  {deleteLoading === upload.id
                    ? 'Deleting...'
                    : upload.status === 'approved'
                      ? 'Delete from Site'
                      : 'Delete'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
