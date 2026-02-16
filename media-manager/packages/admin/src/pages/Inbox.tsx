import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Fetch from './Fetch';
import { DigestWarningModal } from '../components/DigestWarningModal';
import { OrganizePublishModal } from '../components/OrganizePublishModal';
import { useSFWMode } from '../contexts/SFWContext';
import { useOrganizePublish } from '../contexts/OrganizePublishContext';
import { useSetting } from '../hooks/useSetting';
import { LoadingSpinnerSVG } from '../components/shared/LoadingSpinner';

// ==========================================
// Types
// ==========================================

interface Tag {
  id: number;
  categoryId: number;
  name: string;
  displayOrder: number;
}

interface TagCategory {
  id: number;
  name: string;
  displayOrder: number;
  tags: Tag[];
}

interface SuggestedTag {
  tagId: number;
  tagName: string;
  categoryName: string;
}

interface Upload {
  id: number;
  userId: number;
  username: string;
  filename: string;
  originalFilename: string | null;
  durationSeconds: number | null;
  quality: string | null;
  orientation: 'H' | 'V' | null;
  fileSize: number | null;
  thumbnailPath: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy: number | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  createdAt: string;
  suggestedTags?: SuggestedTag[];
}

interface InboxStats {
  pending: number;
  approved: number;
  rejected: number;
  trustedUsers: number;
}

interface ApproveModal {
  upload: Upload;
  selectedTagIds: number[];
}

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
  // Client-side blob URLs for authenticated media
  thumbnailBlobUrl?: string;
  videoBlobUrl?: string;
  // For files within folders
  subfolder?: string;
  // Digest info (if file has a matching video in library with a digest)
  digestId?: number | null;
  digestStatus?: string | null;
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

// Basic file info returned initially (without heavy metadata)
interface BasicFolderFile {
  filename: string;
  path: string;
  size: number;
  dateAdded: string;
  thumbnailUrl: string;
  subfolder?: string;
  // Metadata fields (lazy loaded)
  duration?: number;
  quality?: string;
  orientation?: 'H' | 'V';
  resolution?: { width: number; height: number };
  metadataLoaded?: boolean;
  metadataError?: string;
}

interface LocalDirectory {
  type: string;
  label: string;
  path: string;
  subdirectories: Array<{ name: string; path: string }>;
}


// ==========================================
// Main Component
// ==========================================

export default function Inbox() {
  const [activeTab, setActiveTab] = useState<'files' | 'uploads' | 'fetch' | 'upload'>('files');
  const [uploadStats, setUploadStats] = useState<InboxStats | null>(null);
  const [scanInProgress, setScanInProgress] = useState<'library' | 'public' | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Use the shared useSetting hook for auto-toggle settings
  const autoDigest = useSetting('/api/admin/settings/auto-digest');
  const autoClip = useSetting('/api/admin/settings/auto-clip');
  const autoAbstract = useSetting('/api/admin/settings/auto-abstract');
  const autoOrganize = useSetting('/api/admin/settings/auto-organize');

  // Fetch stats for badge
  useEffect(() => {
    const fetchStats = async () => {
      try {
        const response = await fetch('/api/admin/uploads/stats', {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
        });
        const data = await response.json();
        setUploadStats(data);
      } catch (err) {
        console.error('Failed to fetch upload stats:', err);
      }
    };
    fetchStats();
  }, []);

  // Handle scan job creation
  const handleScan = async (type: 'scan' | 'public_scan') => {
    setScanInProgress(type === 'scan' ? 'library' : 'public');
    try {
      const response = await fetch('/api/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ type }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      // Navigate to jobs page to see progress
      window.location.href = `/jobs?job=${data.id}`;
    } catch (err) {
      console.error('Failed to start scan:', err);
      alert(err instanceof Error ? err.message : 'Failed to start scan');
      setScanInProgress(null);
    }
  };

  // Handle refresh
  const handleRefresh = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  return (
    <div className="space-y-6">
      {/* Tab Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2 md:gap-4 flex-wrap">
          <button
            onClick={() => setActiveTab('files')}
            className={`text-lg md:text-2xl font-bold transition-colors ${
              activeTab === 'files' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            File Inbox
          </button>
          <span className="text-gray-600">|</span>
          <button
            onClick={() => setActiveTab('uploads')}
            className={`text-lg md:text-2xl font-bold transition-colors flex items-center gap-2 ${
              activeTab === 'uploads' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            User Uploads
            {uploadStats && uploadStats.pending > 0 && (
              <span className="px-2 py-0.5 bg-yellow-600 text-white text-sm rounded-full">
                {uploadStats.pending}
              </span>
            )}
          </button>
          <span className="text-gray-600">|</span>
          <button
            onClick={() => setActiveTab('fetch')}
            className={`text-lg md:text-2xl font-bold transition-colors ${
              activeTab === 'fetch' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            Fetch
          </button>
          <span className="text-gray-600">|</span>
          <button
            onClick={() => setActiveTab('upload')}
            className={`text-lg md:text-2xl font-bold transition-colors ${
              activeTab === 'upload' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            Upload
          </button>
        </div>

        {/* Scan Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Auto-Digest Toggle */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-800 rounded-lg">
            <span className="text-sm text-gray-400">Auto-Digest:</span>
            <button
              onClick={autoDigest.toggle}
              disabled={autoDigest.loading}
              className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                autoDigest.enabled
                  ? 'bg-purple-600 text-white'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title="Automatically start digest analysis for new inbox files after library scan"
            >
              {autoDigest.loading ? (
                <LoadingSpinnerSVG size="sm" />
              ) : autoDigest.enabled ? (
                'On'
              ) : (
                'Off'
              )}
            </button>
          </div>
          {/* Auto-Clip Toggle */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-800 rounded-lg">
            <span className="text-sm text-gray-400">Auto-Clip:</span>
            <button
              onClick={autoClip.toggle}
              disabled={autoClip.loading}
              className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                autoClip.enabled
                  ? 'bg-green-600 text-white'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title="Automatically extract clips after digest completes"
            >
              {autoClip.loading ? (
                <LoadingSpinnerSVG size="sm" />
              ) : autoClip.enabled ? (
                'On'
              ) : (
                'Off'
              )}
            </button>
          </div>
          {/* Auto-Abstract Toggle */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-800 rounded-lg">
            <span className="text-sm text-gray-400">Auto-Abstract:</span>
            <button
              onClick={autoAbstract.toggle}
              disabled={autoAbstract.loading}
              className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                autoAbstract.enabled
                  ? 'bg-orange-600 text-white'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title="Automatically generate clip sequence after digest completes"
            >
              {autoAbstract.loading ? (
                <LoadingSpinnerSVG size="sm" />
              ) : autoAbstract.enabled ? (
                'On'
              ) : (
                'Off'
              )}
            </button>
          </div>
          {/* Auto-Organize Toggle */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-800 rounded-lg">
            <span className="text-sm text-gray-400">Auto-Organize:</span>
            <button
              onClick={autoOrganize.toggle}
              disabled={autoOrganize.loading}
              className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                autoOrganize.enabled
                  ? 'bg-pink-600 text-white'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title="Automatically organize & publish after auto-clip/auto-abstract complete"
            >
              {autoOrganize.loading ? (
                <LoadingSpinnerSVG size="sm" />
              ) : autoOrganize.enabled ? (
                'On'
              ) : (
                'Off'
              )}
            </button>
          </div>
          <button
            onClick={handleRefresh}
            className="px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
            title="Refresh inbox"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh
          </button>
          <button
            onClick={() => handleScan('scan')}
            disabled={scanInProgress !== null}
            className="px-3 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
          >
            {scanInProgress === 'library' ? (
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            )}
            {scanInProgress === 'library' ? 'Scanning...' : 'Scan Library'}
          </button>
          <button
            onClick={() => handleScan('public_scan')}
            disabled={scanInProgress !== null}
            className="px-3 py-2 bg-cyan-600 hover:bg-cyan-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
          >
            {scanInProgress === 'public' ? (
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            )}
            {scanInProgress === 'public' ? 'Scanning...' : 'Scan Public'}
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'files' && <FileInboxTab refreshTrigger={refreshTrigger} />}
      {activeTab === 'uploads' && <UserUploadsTab onStatsChange={setUploadStats} />}
      {activeTab === 'fetch' && <Fetch />}
      {activeTab === 'upload' && <UploadManagementTab />}
    </div>
  );
}

// ==========================================
// Upload Management Tab
// ==========================================

interface UploadInvite {
  id: number;
  code: string;
  label: string | null;
  createdBy: number;
  status: string;
  maxUploads: number | null;
  uploadCount: number;
  expiresAt: string | null;
  createdAt: string;
}

interface InviteUpload {
  id: number;
  userId: number;
  username: string | null;
  filename: string;
  originalFilename: string | null;
  fileSize: number | null;
  status: string;
  createdAt: string;
}

function UploadManagementTab() {
  // Admin direct upload state
  const [dragOver, setDragOver] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<Array<{ name: string; progress: number; status: 'uploading' | 'done' | 'error'; error?: string }>>([]);

  // Invite management state
  const [invites, setInvites] = useState<UploadInvite[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(true);
  const [newLabel, setNewLabel] = useState('');
  const [newMaxUploads, setNewMaxUploads] = useState('');
  const [newExpiresAt, setNewExpiresAt] = useState('');
  const [creating, setCreating] = useState(false);
  const [expandedInvite, setExpandedInvite] = useState<number | null>(null);
  const [inviteUploads, setInviteUploads] = useState<Record<number, InviteUpload[]>>({});
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Upload size limit setting
  const [sizeLimitMB, setSizeLimitMB] = useState(5120);
  const [sizeLimitInput, setSizeLimitInput] = useState('');
  const [sizeLimitSaving, setSizeLimitSaving] = useState(false);

  const token = localStorage.getItem('accessToken');
  const headers = { Authorization: `Bearer ${token}` };

  // Fetch invites and size limit
  useEffect(() => {
    fetchInvites();
    fetchSizeLimit();
  }, []);

  const fetchInvites = async () => {
    try {
      const res = await fetch('/api/upload-portal/invites', { headers });
      const data = await res.json();
      setInvites(data.data || []);
    } catch (err) {
      console.error('Failed to fetch invites:', err);
    } finally {
      setInvitesLoading(false);
    }
  };

  const fetchSizeLimit = async () => {
    try {
      const res = await fetch('/api/admin/settings/upload-size-limit', { headers });
      const data = await res.json();
      setSizeLimitMB(data.limitMB);
      setSizeLimitInput(String(data.limitMB));
    } catch (err) {
      console.error('Failed to fetch size limit:', err);
    }
  };

  const saveSizeLimit = async () => {
    const val = parseInt(sizeLimitInput);
    if (isNaN(val) || val < 100 || val > 10240) return;
    setSizeLimitSaving(true);
    try {
      await fetch('/api/admin/settings/upload-size-limit', {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ limitMB: val }),
      });
      setSizeLimitMB(val);
    } catch (err) {
      console.error('Failed to save size limit:', err);
    } finally {
      setSizeLimitSaving(false);
    }
  };

  // Admin direct upload
  const handleAdminUpload = async (files: FileList) => {
    for (const file of Array.from(files)) {
      const fileEntry = { name: file.name, progress: 0, status: 'uploading' as const };
      setUploadingFiles(prev => [...prev, fileEntry]);

      const formData = new FormData();
      formData.append('file', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/upload-portal/admin-upload');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100);
          setUploadingFiles(prev => prev.map(f =>
            f.name === file.name && f.status === 'uploading' ? { ...f, progress: pct } : f
          ));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status === 200 && data.success) {
            setUploadingFiles(prev => prev.map(f =>
              f.name === file.name && f.status === 'uploading' ? { ...f, status: 'done', progress: 100 } : f
            ));
          } else {
            setUploadingFiles(prev => prev.map(f =>
              f.name === file.name && f.status === 'uploading' ? { ...f, status: 'error', error: data.error || 'Upload failed' } : f
            ));
          }
        } catch {
          setUploadingFiles(prev => prev.map(f =>
            f.name === file.name && f.status === 'uploading' ? { ...f, status: 'error', error: 'Upload failed' } : f
          ));
        }
      };

      xhr.onerror = () => {
        setUploadingFiles(prev => prev.map(f =>
          f.name === file.name && f.status === 'uploading' ? { ...f, status: 'error', error: 'Network error' } : f
        ));
      };

      xhr.send(formData);
    }
  };

  // Create invite
  const handleCreateInvite = async () => {
    setCreating(true);
    try {
      const body: Record<string, unknown> = {};
      if (newLabel.trim()) body.label = newLabel.trim();
      if (newMaxUploads) body.maxUploads = parseInt(newMaxUploads);
      if (newExpiresAt) body.expiresAt = new Date(newExpiresAt).toISOString();

      const res = await fetch('/api/upload-portal/invites', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        setNewLabel('');
        setNewMaxUploads('');
        setNewExpiresAt('');
        await fetchInvites();
      }
    } catch (err) {
      console.error('Failed to create invite:', err);
    } finally {
      setCreating(false);
    }
  };

  // Toggle invite status
  const toggleInviteStatus = async (invite: UploadInvite) => {
    const newStatus = invite.status === 'active' ? 'inactive' : 'active';
    try {
      await fetch(`/api/upload-portal/invites/${invite.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      await fetchInvites();
    } catch (err) {
      console.error('Failed to toggle invite:', err);
    }
  };

  // Delete invite
  const deleteInvite = async (id: number) => {
    if (!confirm('Delete this invite link?')) return;
    try {
      await fetch(`/api/upload-portal/invites/${id}`, {
        method: 'DELETE',
        headers,
      });
      await fetchInvites();
    } catch (err) {
      console.error('Failed to delete invite:', err);
    }
  };

  // Copy invite URL
  const copyInviteUrl = (invite: UploadInvite) => {
    const url = `${window.location.origin}/api/upload-portal/page/${invite.code}`;
    navigator.clipboard.writeText(url);
    setCopiedId(invite.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Expand invite to see uploads
  const toggleExpandInvite = async (inviteId: number) => {
    if (expandedInvite === inviteId) {
      setExpandedInvite(null);
      return;
    }
    setExpandedInvite(inviteId);
    if (!inviteUploads[inviteId]) {
      try {
        const res = await fetch(`/api/upload-portal/invites/${inviteId}`, { headers });
        const data = await res.json();
        setInviteUploads(prev => ({ ...prev, [inviteId]: data.uploads || [] }));
      } catch (err) {
        console.error('Failed to fetch invite uploads:', err);
      }
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const formatSize = (bytes: number | null) => {
    if (!bytes) return '-';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  return (
    <div className="space-y-6">
      {/* Section A: Admin Direct Upload */}
      <div className="bg-gray-800 rounded-lg p-4 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-4 gap-3">
          <h3 className="text-lg font-semibold text-white">Direct Upload to File Inbox</h3>
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-400">Max file size:</span>
            <input
              type="number"
              value={sizeLimitInput}
              onChange={(e) => setSizeLimitInput(e.target.value)}
              min={100}
              max={10240}
              className="w-24 px-2 py-1 bg-gray-900 border border-gray-700 rounded text-sm text-gray-200 focus:outline-none focus:border-purple-500"
            />
            <span className="text-sm text-gray-500">MB</span>
            {parseInt(sizeLimitInput) !== sizeLimitMB && (
              <button
                onClick={saveSizeLimit}
                disabled={sizeLimitSaving}
                className="px-2 py-1 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 rounded text-xs font-medium transition-colors"
              >
                {sizeLimitSaving ? '...' : 'Save'}
              </button>
            )}
            <span className="text-xs text-gray-600">
              ({sizeLimitMB >= 1024 ? `${(sizeLimitMB / 1024).toFixed(sizeLimitMB % 1024 === 0 ? 0 : 1)} GB` : `${sizeLimitMB} MB`})
            </span>
          </div>
        </div>

        <div
          className={`border-2 border-dashed rounded-xl p-8 md:p-12 text-center cursor-pointer transition-colors ${
            dragOver ? 'border-purple-500 bg-purple-500/5' : 'border-gray-600 hover:border-purple-500'
          }`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files.length > 0) handleAdminUpload(e.dataTransfer.files);
          }}
          onClick={() => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov';
            input.multiple = true;
            input.onchange = () => {
              if (input.files && input.files.length > 0) handleAdminUpload(input.files);
            };
            input.click();
          }}
        >
          <svg className="w-10 h-10 mx-auto mb-3 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <p className="text-gray-300 font-medium">Drag & drop video files here, or click to browse</p>
          <p className="text-gray-500 text-sm mt-1">
            Files will appear in the File Inbox tab - Max {sizeLimitMB >= 1024 ? `${(sizeLimitMB / 1024).toFixed(sizeLimitMB % 1024 === 0 ? 0 : 1)} GB` : `${sizeLimitMB} MB`}
          </p>
        </div>

        {/* Upload progress list */}
        {uploadingFiles.length > 0 && (
          <div className="mt-4 space-y-2">
            {uploadingFiles.map((f, i) => (
              <div key={i} className="flex items-center gap-3 bg-gray-900 rounded-lg p-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-300 truncate">{f.name}</p>
                  {f.status === 'uploading' && (
                    <div className="w-full h-1.5 bg-gray-700 rounded-full mt-1">
                      <div className="h-full bg-purple-500 rounded-full transition-all" style={{ width: `${f.progress}%` }} />
                    </div>
                  )}
                </div>
                <span className={`text-xs px-2 py-1 rounded ${
                  f.status === 'done' ? 'bg-green-900 text-green-300' :
                  f.status === 'error' ? 'bg-red-900 text-red-300' :
                  'bg-gray-700 text-gray-300'
                }`}>
                  {f.status === 'done' ? 'Done' : f.status === 'error' ? f.error || 'Error' : `${f.progress}%`}
                </span>
              </div>
            ))}
            <button
              onClick={() => setUploadingFiles([])}
              className="text-xs text-gray-500 hover:text-gray-300"
            >
              Clear list
            </button>
          </div>
        )}
      </div>

      {/* Section B: Invite Link Manager */}
      <div className="bg-gray-800 rounded-lg p-4 md:p-6">
        <h3 className="text-lg font-semibold text-white mb-4">Invite Links</h3>

        {/* Create new invite form */}
        <div className="flex flex-col md:flex-row gap-3 mb-6">
          <input
            type="text"
            placeholder="Label (e.g. For John)"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            className="flex-1 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500"
          />
          <input
            type="number"
            placeholder="Max uploads"
            value={newMaxUploads}
            onChange={(e) => setNewMaxUploads(e.target.value)}
            min="1"
            className="w-full md:w-32 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500"
          />
          <input
            type="datetime-local"
            value={newExpiresAt}
            onChange={(e) => setNewExpiresAt(e.target.value)}
            className="w-full md:w-auto px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-sm text-gray-200 focus:outline-none focus:border-purple-500"
          />
          <button
            onClick={handleCreateInvite}
            disabled={creating}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 rounded-lg text-sm font-medium transition-colors whitespace-nowrap"
          >
            {creating ? 'Creating...' : 'Generate Link'}
          </button>
        </div>

        {/* Invites table */}
        {invitesLoading ? (
          <div className="flex items-center justify-center py-8">
            <LoadingSpinnerSVG size="md" />
          </div>
        ) : invites.length === 0 ? (
          <p className="text-gray-500 text-center py-8">No invite links yet. Create one above.</p>
        ) : (
          <div className="space-y-2">
            {/* Desktop header */}
            <div className="hidden md:grid md:grid-cols-[1fr_auto_auto_auto_auto_auto] gap-4 px-4 py-2 text-xs font-medium text-gray-500 uppercase tracking-wider">
              <span>Label / Code</span>
              <span>Status</span>
              <span>Uploads</span>
              <span>Expires</span>
              <span></span>
              <span></span>
            </div>

            {invites.map((invite) => (
              <div key={invite.id}>
                {/* Invite row */}
                <div
                  className="bg-gray-900 rounded-lg p-3 md:p-4 cursor-pointer hover:bg-gray-900/80 transition-colors"
                  onClick={() => toggleExpandInvite(invite.id)}
                >
                  <div className="flex flex-col md:grid md:grid-cols-[1fr_auto_auto_auto_auto_auto] md:items-center gap-2 md:gap-4">
                    {/* Label + Code */}
                    <div className="min-w-0">
                      <p className="text-sm text-gray-200 font-medium truncate">
                        {invite.label || 'Untitled'}
                      </p>
                      <p className="text-xs text-gray-500 font-mono">{invite.code}</p>
                    </div>

                    {/* Status badge */}
                    <span className={`inline-flex self-start md:self-auto px-2 py-0.5 rounded text-xs font-medium ${
                      invite.status === 'active' ? 'bg-green-900 text-green-300' :
                      invite.status === 'expired' ? 'bg-red-900 text-red-300' :
                      'bg-gray-700 text-gray-400'
                    }`}>
                      {invite.status}
                    </span>

                    {/* Upload count */}
                    <span className="text-sm text-gray-400">
                      {invite.uploadCount}{invite.maxUploads ? ` / ${invite.maxUploads}` : ''}
                    </span>

                    {/* Expires */}
                    <span className="text-sm text-gray-500">
                      {invite.expiresAt ? formatDate(invite.expiresAt) : 'Never'}
                    </span>

                    {/* Actions */}
                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => copyInviteUrl(invite)}
                        className="px-2 py-1 bg-gray-700 hover:bg-gray-600 rounded text-xs transition-colors"
                        title="Copy invite URL"
                      >
                        {copiedId === invite.id ? 'Copied!' : 'Copy URL'}
                      </button>
                      <button
                        onClick={() => toggleInviteStatus(invite)}
                        className={`px-2 py-1 rounded text-xs transition-colors ${
                          invite.status === 'active'
                            ? 'bg-yellow-900 hover:bg-yellow-800 text-yellow-300'
                            : 'bg-green-900 hover:bg-green-800 text-green-300'
                        }`}
                        title={invite.status === 'active' ? 'Deactivate' : 'Activate'}
                      >
                        {invite.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        onClick={() => deleteInvite(invite.id)}
                        className="px-2 py-1 bg-red-900 hover:bg-red-800 rounded text-xs text-red-300 transition-colors"
                        title="Delete invite"
                      >
                        Delete
                      </button>
                    </div>

                    {/* Expand indicator */}
                    <svg
                      className={`w-4 h-4 text-gray-500 transition-transform hidden md:block ${expandedInvite === invite.id ? 'rotate-180' : ''}`}
                      fill="none" stroke="currentColor" viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>

                {/* Expanded uploads */}
                {expandedInvite === invite.id && (
                  <div className="ml-0 md:ml-4 mt-1 bg-gray-900/50 rounded-lg p-3">
                    {!inviteUploads[invite.id] ? (
                      <div className="flex justify-center py-4">
                        <LoadingSpinnerSVG size="sm" />
                      </div>
                    ) : inviteUploads[invite.id].length === 0 ? (
                      <p className="text-gray-500 text-sm text-center py-4">No uploads received yet.</p>
                    ) : (
                      <div className="space-y-1">
                        {inviteUploads[invite.id].map((upload) => (
                          <div key={upload.id} className="flex flex-col md:flex-row md:items-center gap-1 md:gap-4 px-3 py-2 bg-gray-800 rounded text-sm">
                            <span className="text-gray-300 font-medium">{upload.username || `User #${upload.userId}`}</span>
                            <span className="text-gray-500 truncate flex-1">{upload.originalFilename || upload.filename}</span>
                            <span className="text-gray-500 text-xs">{formatSize(upload.fileSize)}</span>
                            <span className={`text-xs px-2 py-0.5 rounded ${
                              upload.status === 'approved' ? 'bg-green-900 text-green-300' :
                              upload.status === 'rejected' ? 'bg-red-900 text-red-300' :
                              'bg-yellow-900 text-yellow-300'
                            }`}>{upload.status}</span>
                            <span className="text-gray-600 text-xs">{formatDate(upload.createdAt)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ==========================================
// File Inbox Tab
// ==========================================

function FileInboxTab({ refreshTrigger }: { refreshTrigger?: number }) {
  const { sfwMode } = useSFWMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const organizePublish = useOrganizePublish();
  const [files, setFiles] = useState<InboxFile[]>([]);
  const [folders, setFolders] = useState<InboxFolder[]>([]);
  const [showOrganizePublishModal, setShowOrganizePublishModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [selectedFolders, setSelectedFolders] = useState<Set<string>>(new Set());
  const [selectedFolder, setSelectedFolder] = useState<InboxFolder | null>(null);
  const [orientationFilter, setOrientationFilter] = useState<'all' | 'H' | 'V'>('all');
  const [qualityFilter, setQualityFilter] = useState<string>('all');
  const [lengthFilter, setLengthFilter] = useState<'all' | 'short' | 'medium' | 'long' | 'verylong'>('all');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'size' | 'duration'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [previewFile, setPreviewFile] = useState<InboxFile | null>(null);
  const [moveModal, setMoveModal] = useState<boolean>(false);
  const [copyLocalModal, setCopyLocalModal] = useState<boolean>(false);
  const [copyLocalSingleFile, setCopyLocalSingleFile] = useState<string | null>(null);
  const [directories, setDirectories] = useState<LocalDirectory[]>([]);
  const [actionLoading, setActionLoading] = useState(false);
  const [renameModal, setRenameModal] = useState<{ file: InboxFile; newName: string } | null>(null);
  const [renameFolderModal, setRenameFolderModal] = useState<{ folder: InboxFolder; newName: string } | null>(null);
  const [copyLocalFolder, setCopyLocalFolder] = useState<InboxFolder | null>(null);
  const [hoverPreview, setHoverPreview] = useState<string | null>(null);
  const [copyProgress, setCopyProgress] = useState<{
    total: number;
    completed: number;
    currentFile: string;
    results: Array<{ filename: string; success: boolean; error?: string }>;
    isComplete: boolean;
  } | null>(null);

  // Digest warning modal state
  const [showDigestWarning, setShowDigestWarning] = useState(false);
  const [digestWarningFiles, setDigestWarningFiles] = useState<Array<{ id: number; filename: string; digestStatus: string }>>([]);
  const [pendingMoveAction, setPendingMoveAction] = useState<'move' | 'copy' | 'copy-single' | null>(null);

  // Tag selection state
  const [tagCategories, setTagCategories] = useState<TagCategory[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<Set<number>>(new Set());
  const [showTagModal, setShowTagModal] = useState(false);
  const [tagSearchTerm, setTagSearchTerm] = useState('');
  const [expandedTagCategories, setExpandedTagCategories] = useState<Set<number>>(new Set());

  // View mode state (grid or compact)
  const [viewMode, setViewMode] = useState<'grid' | 'compact'>(() => {
    const saved = localStorage.getItem('inbox-view-mode');
    return saved === 'compact' ? 'compact' : 'grid';
  });
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Persist view mode preference
  useEffect(() => {
    localStorage.setItem('inbox-view-mode', viewMode);
  }, [viewMode]);

  // Auto-open modal from sidebar click or if job is running/complete
  useEffect(() => {
    const shouldOpen = searchParams.get('showOrganizePublish') === 'true';
    if (shouldOpen) {
      setShowOrganizePublishModal(true);
      // Clear the query param
      setSearchParams(prev => {
        prev.delete('showOrganizePublish');
        return prev;
      }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Auto-open modal when returning to page if job is in progress
  useEffect(() => {
    if (organizePublish.phase === 'running' || organizePublish.phase === 'complete') {
      setShowOrganizePublishModal(true);
    }
  }, []);

  // Get access token for media URLs
  const getMediaToken = () => localStorage.getItem('accessToken') || '';

  // Build authenticated media URL with token query param
  const getThumbnailUrl = (filename: string) =>
    `/api/admin/inbox/thumbnail/${encodeURIComponent(filename)}?token=${encodeURIComponent(getMediaToken())}`;

  const getVideoUrl = (filename: string) =>
    `/api/admin/inbox/video/${encodeURIComponent(filename)}?token=${encodeURIComponent(getMediaToken())}`;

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

  const fetchDirectories = async () => {
    try {
      const response = await fetch('/api/admin/local-directories', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setDirectories(data.directories || []);
    } catch (err) {
      console.error('Failed to fetch directories:', err);
    }
  };

  const fetchTags = async () => {
    try {
      const response = await fetch('/api/tags', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      if (response.ok) {
        const data = await response.json();
        setTagCategories(data.categories || []);
        // Expand all categories by default
        setExpandedTagCategories(new Set(data.categories?.map((c: TagCategory) => c.id) || []));
      }
    } catch (err) {
      console.error('Failed to fetch tags:', err);
    }
  };

  useEffect(() => {
    fetchFiles();
    fetchDirectories();
    fetchTags();
  }, [orientationFilter, qualityFilter, lengthFilter, sortBy, sortOrder, refreshTrigger]);

  const toggleSelectFile = (filename: string) => {
    setSelectedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(filename)) {
        next.delete(filename);
      } else {
        next.add(filename);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedFiles.size === files.length) {
      setSelectedFiles(new Set());
    } else {
      setSelectedFiles(new Set(files.map((f) => f.filename)));
    }
  };

  // Tag selection helpers
  const toggleTagSelection = (tagId: number) => {
    setSelectedTagIds(prev => {
      const next = new Set(prev);
      if (next.has(tagId)) {
        next.delete(tagId);
      } else {
        next.add(tagId);
      }
      return next;
    });
  };

  const toggleTagCategoryExpanded = (categoryId: number) => {
    setExpandedTagCategories(prev => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  };

  const selectAllTagsInCategory = (categoryId: number) => {
    const category = tagCategories.find(c => c.id === categoryId);
    if (!category) return;
    setSelectedTagIds(prev => {
      const next = new Set(prev);
      category.tags.forEach(t => next.add(t.id));
      return next;
    });
  };

  const clearTagSelection = () => {
    setSelectedTagIds(new Set());
  };

  const getSelectedTagNames = () => {
    const names: string[] = [];
    tagCategories.forEach(category => {
      category.tags.forEach(tag => {
        if (selectedTagIds.has(tag.id)) {
          names.push(tag.name);
        }
      });
    });
    return names;
  };

  const handleDelete = async (filenames: string[]) => {
    if (!confirm(`Are you sure you want to delete ${filenames.length} file(s)?`)) return;

    setActionLoading(true);
    try {
      for (const filename of filenames) {
        await fetch(`/api/admin/inbox/files/${encodeURIComponent(filename)}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
        });
      }
      setSelectedFiles(new Set());
      await fetchFiles();
    } catch (err) {
      console.error('Failed to delete files:', err);
    } finally {
      setActionLoading(false);
    }
  };

  // Folder action handlers
  const toggleFolderSelection = (folderName: string) => {
    setSelectedFolders(prev => {
      const newSet = new Set(prev);
      if (newSet.has(folderName)) {
        newSet.delete(folderName);
      } else {
        newSet.add(folderName);
      }
      return newSet;
    });
  };

  const handleFolderDelete = async (folder: InboxFolder) => {
    if (!confirm(`Are you sure you want to delete the folder "${folder.name}" and all its contents (${folder.fileCount} files)?`)) return;

    setActionLoading(true);
    try {
      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      if (!response.ok) {
        const data = await response.json();
        alert(data.error || 'Failed to delete folder');
        return;
      }
      setSelectedFolders(prev => {
        const newSet = new Set(prev);
        newSet.delete(folder.name);
        return newSet;
      });
      await fetchFiles();
    } catch (err) {
      console.error('Failed to delete folder:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleFolderRename = async () => {
    if (!renameFolderModal) return;

    const { folder, newName } = renameFolderModal;
    if (newName === folder.name) {
      setRenameFolderModal(null);
      return;
    }

    setActionLoading(true);
    try {
      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/rename`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ newName }),
      });

      if (!response.ok) {
        const data = await response.json();
        alert(data.error || 'Failed to rename folder');
        return;
      }

      setRenameFolderModal(null);
      await fetchFiles();
    } catch (err) {
      console.error('Failed to rename folder:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleFolderCopyToPublic = async (folder: InboxFolder, category: string) => {
    if (!category) return;

    setActionLoading(true);
    setCopyProgress({
      total: folder.fileCount,
      completed: 0,
      currentFile: '',
      results: [],
      isComplete: false,
    });

    try {
      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/copy-to-public`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ category }),
      });

      if (!response.ok) {
        throw new Error('Failed to start copy operation');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter((l) => l.startsWith('data: '));

        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6));

            if (data.type === 'start') {
              setCopyProgress((prev) => prev ? { ...prev, total: data.totalFiles } : null);
            } else if (data.type === 'progress') {
              setCopyProgress((prev) =>
                prev
                  ? {
                      ...prev,
                      currentFile: data.currentFile,
                      completed: data.completed,
                    }
                  : null
              );
            } else if (data.type === 'complete') {
              setCopyProgress((prev) =>
                prev
                  ? {
                      ...prev,
                      results: data.results,
                      isComplete: true,
                    }
                  : null
              );
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    } catch (err) {
      console.error('Failed to copy folder to public:', err);
      setCopyProgress(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleFolderGenerateGifs = async (folder: InboxFolder) => {
    if (!confirm(`Generate GIFs for all ${folder.fileCount} video(s) in "${folder.name}"?`)) return;

    setActionLoading(true);
    try {
      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/generate-gifs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        const data = await response.json();
        alert(data.error || 'Failed to create GIF jobs');
        return;
      }

      const data = await response.json();
      alert(`Created ${data.totalFiles} GIF generation job(s). Check the Jobs page for progress.`);
    } catch (err) {
      console.error('Failed to create GIF jobs for folder:', err);
    } finally {
      setActionLoading(false);
    }
  };

  // Bulk delete handler for both files and folders
  const handleBulkDelete = async () => {
    const fileCount = selectedFiles.size;
    const folderCount = selectedFolders.size;

    if (fileCount === 0 && folderCount === 0) return;

    const message = [
      fileCount > 0 ? `${fileCount} file${fileCount !== 1 ? 's' : ''}` : '',
      folderCount > 0 ? `${folderCount} folder${folderCount !== 1 ? 's' : ''} (and all their contents)` : '',
    ].filter(Boolean).join(' and ');

    if (!confirm(`Are you sure you want to delete ${message}?`)) return;

    setActionLoading(true);
    try {
      // Delete files first
      for (const filename of selectedFiles) {
        await fetch(`/api/admin/inbox/files/${encodeURIComponent(filename)}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
        });
      }

      // Then delete folders
      for (const folderName of selectedFolders) {
        await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folderName)}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
        });
      }

      setSelectedFiles(new Set());
      setSelectedFolders(new Set());
      await fetchFiles();
    } catch (err) {
      console.error('Failed to delete:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRename = async () => {
    if (!renameModal) return;

    setActionLoading(true);
    try {
      const response = await fetch(
        `/api/admin/inbox/files/${encodeURIComponent(renameModal.file.filename)}/rename`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
          body: JSON.stringify({ newFilename: renameModal.newName }),
        }
      );

      if (response.ok) {
        setRenameModal(null);
        await fetchFiles();
      } else {
        const data = await response.json();
        alert(data.error || 'Failed to rename file');
      }
    } catch (err) {
      console.error('Failed to rename file:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleGenerateGifs = async (filename: string) => {
    setActionLoading(true);
    try {
      const response = await fetch('/api/admin/inbox/generate-gifs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ filename, segmentDuration: 59 }),
      });

      if (response.ok) {
        const data = await response.json();
        alert(`GIF generation job created (ID: ${data.jobId}). Check the Jobs page for progress.`);
      } else {
        const data = await response.json();
        alert(data.error || 'Failed to create GIF generation job');
      }
    } catch (err) {
      console.error('Failed to create GIF job:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleOrganize = async () => {
    setActionLoading(true);
    try {
      const response = await fetch('/api/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ type: 'organize_studio' }),
      });

      if (response.ok) {
        const data = await response.json();
        alert(`Organize job created (ID: ${data.id}). Check the Jobs page for progress.`);
      }
    } catch (err) {
      console.error('Failed to create organize job:', err);
    } finally {
      setActionLoading(false);
    }
  };

  // Check for digest status before move/copy operations
  const handleMoveToLocal = () => {
    const selectedFilesArray = files.filter(f => selectedFiles.has(f.filename));
    const filesWithDigest = selectedFilesArray.filter(
      f => f.digestStatus && f.digestStatus !== 'failed'
    );

    if (filesWithDigest.length > 0) {
      setDigestWarningFiles(filesWithDigest.map(f => ({
        id: f.digestId || 0,
        filename: f.filename,
        digestStatus: f.digestStatus!,
      })));
      setPendingMoveAction('move');
      setShowDigestWarning(true);
      return;
    }

    setMoveModal(true);
  };

  const handleCopyToLocal = () => {
    const selectedFilesArray = files.filter(f => selectedFiles.has(f.filename));
    const filesWithDigest = selectedFilesArray.filter(
      f => f.digestStatus && f.digestStatus !== 'failed'
    );

    if (filesWithDigest.length > 0) {
      setDigestWarningFiles(filesWithDigest.map(f => ({
        id: f.digestId || 0,
        filename: f.filename,
        digestStatus: f.digestStatus!,
      })));
      setPendingMoveAction('copy');
      setShowDigestWarning(true);
      return;
    }

    setCopyLocalModal(true);
  };

  const confirmMoveWithDigestWarning = () => {
    setShowDigestWarning(false);
    setDigestWarningFiles([]);
    if (pendingMoveAction === 'move') {
      setMoveModal(true);
    } else if (pendingMoveAction === 'copy') {
      setCopyLocalModal(true);
    } else if (pendingMoveAction === 'copy-single') {
      // pendingSingleFile is stored in digestWarningFiles[0].filename
      if (digestWarningFiles.length > 0) {
        setCopyLocalSingleFile(digestWarningFiles[0].filename);
      }
    }
    setPendingMoveAction(null);
  };

  const handleCopyToLocalSingle = (file: InboxFile) => {
    if (file.digestStatus && file.digestStatus !== 'failed') {
      setDigestWarningFiles([{
        id: file.digestId || 0,
        filename: file.filename,
        digestStatus: file.digestStatus,
      }]);
      setPendingMoveAction('copy-single');
      setShowDigestWarning(true);
      return;
    }

    setCopyLocalSingleFile(file.filename);
  };

  const handleCopyToPublic = async (category: 'videos' | 'curated' | 'compilations' | 'playback' | 'quickies') => {
    if (selectedFiles.size === 0) return;

    setActionLoading(true);
    setCopyProgress({
      total: selectedFiles.size,
      completed: 0,
      currentFile: '',
      results: [],
      isComplete: false,
    });

    try {
      const response = await fetch('/api/admin/inbox/copy-to-public', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({
          filenames: Array.from(selectedFiles),
          category,
          tagIds: Array.from(selectedTagIds),
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to start copy operation');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter((l) => l.startsWith('data: '));

        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'progress') {
              setCopyProgress((prev) =>
                prev
                  ? {
                      ...prev,
                      completed: data.completed,
                      currentFile: data.currentFile,
                    }
                  : null
              );
            } else if (data.type === 'complete') {
              setCopyProgress((prev) =>
                prev
                  ? {
                      ...prev,
                      results: data.results,
                      isComplete: true,
                    }
                  : null
              );
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    } catch (err) {
      console.error('Copy failed:', err);
      alert('Failed to copy files');
      setCopyProgress(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCloseCopyProgress = () => {
    if (copyProgress?.isComplete) {
      const successCount = copyProgress.results.filter((r) => r.success).length;
      if (successCount > 0) {
        // Don't clear selection - files are copied, not moved
      }
      setCopyProgress(null);
      fetchFiles();
    }
  };

  const handleSingleFileCopy = async (
    filename: string,
    category: 'videos' | 'curated' | 'compilations' | 'playback'
  ) => {
    setActionLoading(true);
    setCopyProgress({
      total: 1,
      completed: 0,
      currentFile: filename,
      results: [],
      isComplete: false,
    });

    try {
      const response = await fetch('/api/admin/inbox/copy-to-public', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({
          filenames: [filename],
          category,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to start copy operation');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter((l) => l.startsWith('data: '));

        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'complete') {
              setCopyProgress((prev) =>
                prev
                  ? {
                      ...prev,
                      results: data.results,
                      isComplete: true,
                    }
                  : null
              );
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    } catch (err) {
      console.error('Copy failed:', err);
      alert('Failed to copy file');
      setCopyProgress(null);
    } finally {
      setActionLoading(false);
    }
  };

  const formatDuration = (seconds: number | undefined) => {
    if (seconds === undefined || seconds === null) return '...';
    if (seconds === 0) return '0:00';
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

  const qualities = ['4K', '1440p', '1080p', '720p', '480p', 'SD'];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Action Bar with Organize Button */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <span className="text-gray-400 text-sm">{files.length} files in inbox</span>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={handleOrganize}
            disabled={actionLoading}
            className="px-6 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
            Organize Inbox
          </button>
          <button
            onClick={() => setShowOrganizePublishModal(true)}
            disabled={actionLoading}
            className="px-6 py-3 bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-700 hover:to-blue-700 text-white rounded-lg font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            Organize & Publish
          </button>
        </div>
      </div>

      {/* Combined Selection & Filter Bar */}
      <div className="bg-gray-800 rounded-lg p-4 space-y-3">
        {/* Action Row - always visible */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <span className={selectedFiles.size > 0 || selectedFolders.size > 0 ? 'text-purple-300' : 'text-gray-500'}>
            {selectedFiles.size + selectedFolders.size > 0 ? (
              <>
                {selectedFiles.size > 0 && `${selectedFiles.size} file${selectedFiles.size !== 1 ? 's' : ''}`}
                {selectedFiles.size > 0 && selectedFolders.size > 0 && ' and '}
                {selectedFolders.size > 0 && `${selectedFolders.size} folder${selectedFolders.size !== 1 ? 's' : ''}`}
                {' selected'}
              </>
            ) : (
              '0 files selected'
            )}
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Copy to Public buttons */}
            <div className="flex items-center gap-1 mr-2 flex-wrap">
              <span className="text-gray-400 text-xs mr-1">Copy to:</span>
              <button
                onClick={() => handleCopyToPublic('videos')}
                disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
                className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs disabled:opacity-50"
                title="Copy to Videos"
              >
                Videos
              </button>
              <button
                onClick={() => handleCopyToPublic('curated')}
                disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs disabled:opacity-50"
                title="Copy to Curated"
              >
                Curated
              </button>
              <button
                onClick={() => handleCopyToPublic('compilations')}
                disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
                className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs disabled:opacity-50"
                title="Copy to Compilations"
              >
                Compilations
              </button>
              <button
                onClick={() => handleCopyToPublic('playback')}
                disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs disabled:opacity-50"
                title="Copy to Playback"
              >
                Playback
              </button>
              <button
                onClick={() => handleCopyToPublic('quickies')}
                disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
                className="px-3 py-2 bg-yellow-600 hover:bg-yellow-700 text-white rounded-lg text-xs disabled:opacity-50"
                title="Copy to Quickies (must be &lt;60s)"
              >
                Quickies
              </button>
            </div>
            <div className="w-px h-6 bg-gray-600 mx-1" />
            <button
              onClick={handleCopyToLocal}
              disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
              className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm disabled:opacity-50"
            >
              Copy to Local
            </button>
            <button
              onClick={handleMoveToLocal}
              disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
              className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg text-sm disabled:opacity-50"
            >
              Move to Local
            </button>
            <button
              onClick={handleBulkDelete}
              disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm disabled:opacity-50"
            >
              Delete
            </button>
            <button
              onClick={handleOrganize}
              disabled={actionLoading || (selectedFiles.size === 0 && selectedFolders.size === 0)}
              className="px-4 py-2 bg-green-700 hover:bg-green-800 text-white rounded-lg text-sm disabled:opacity-50"
            >
              Auto-Organize
            </button>
            <div className="w-px h-6 bg-gray-600 mx-1" />
            <button
              onClick={() => setShowTagModal(true)}
              disabled={selectedFiles.size === 0 && selectedFolders.size === 0}
              className={`px-4 py-2 text-white rounded-lg text-sm flex items-center gap-2 disabled:opacity-50 ${
                selectedTagIds.size > 0
                  ? 'bg-purple-600 hover:bg-purple-700'
                  : 'bg-gray-600 hover:bg-gray-500'
              }`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
              Tags {selectedTagIds.size > 0 && `(${selectedTagIds.size})`}
            </button>
          </div>
        </div>

        {/* Visual separator */}
        <div className="border-t border-gray-700" />

        {/* Mobile filter toggle + view controls */}
        <div className="md:hidden flex items-center justify-between">
          <button
            onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
            className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
              (orientationFilter !== 'all' || qualityFilter !== 'all' || lengthFilter !== 'all') ? 'bg-purple-600 hover:bg-purple-700' : 'bg-gray-700 hover:bg-gray-600'
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            Filters
            {(orientationFilter !== 'all' || qualityFilter !== 'all' || lengthFilter !== 'all') && (
              <span className="bg-white/20 rounded-full px-1.5 text-xs">
                {(orientationFilter !== 'all' ? 1 : 0) + (qualityFilter !== 'all' ? 1 : 0) + (lengthFilter !== 'all' ? 1 : 0)}
              </span>
            )}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setViewMode(viewMode === 'grid' ? 'compact' : 'grid')}
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                viewMode === 'compact'
                  ? 'bg-purple-600 hover:bg-purple-700'
                  : 'bg-gray-700 hover:bg-gray-600'
              }`}
            >
              {viewMode === 'grid' ? (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              )}
            </button>
            <button
              onClick={toggleSelectAll}
              className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm"
            >
              {selectedFiles.size === files.length && files.length > 0 ? 'Deselect' : 'Select All'}
            </button>
          </div>
        </div>

        {/* Filter Row - collapsible on mobile */}
        <div className={`${mobileFiltersOpen ? 'flex' : 'hidden'} md:flex flex-col gap-3 md:flex-row md:items-center md:justify-between`}>
          <div className="flex items-center gap-2 md:gap-4 flex-wrap">
            <select
              value={orientationFilter}
              onChange={(e) => setOrientationFilter(e.target.value as typeof orientationFilter)}
              className="w-full md:w-auto bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 text-sm"
            >
              <option value="all">All Orientations</option>
              <option value="H">Horizontal</option>
              <option value="V">Vertical</option>
            </select>

            <select
              value={qualityFilter}
              onChange={(e) => setQualityFilter(e.target.value)}
              className="w-full md:w-auto bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 text-sm"
            >
              <option value="all">All Qualities</option>
              {qualities.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>

            <select
              value={lengthFilter}
              onChange={(e) => setLengthFilter(e.target.value as typeof lengthFilter)}
              className="w-full md:w-auto bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 text-sm"
            >
              <option value="all">All Lengths</option>
              <option value="short">&lt; 5 min</option>
              <option value="medium">5-15 min</option>
              <option value="long">15-30 min</option>
              <option value="verylong">30+ min</option>
            </select>

            <div className="flex items-center gap-2 flex-1 md:flex-none">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="flex-1 md:flex-none md:w-auto bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 text-sm"
              >
                <option value="date">Date Added</option>
                <option value="name">Name</option>
                <option value="size">Size</option>
                <option value="duration">Duration</option>
              </select>
              <button
                onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                className="p-2 bg-gray-700 rounded-lg hover:bg-gray-600"
                title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
              >
                {sortOrder === 'asc' ? '↑' : '↓'}
              </button>
            </div>
          </div>

          {/* Desktop-only view controls (mobile has them above) */}
          <div className="hidden md:flex items-center gap-2">
            <button
              onClick={() => setViewMode(viewMode === 'grid' ? 'compact' : 'grid')}
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                viewMode === 'compact'
                  ? 'bg-purple-600 hover:bg-purple-700'
                  : 'bg-gray-700 hover:bg-gray-600'
              }`}
              title={viewMode === 'grid' ? 'Switch to compact view' : 'Switch to grid view'}
            >
              {viewMode === 'grid' ? (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              )}
              {viewMode === 'grid' ? 'Compact' : 'Grid'}
            </button>
            <button
              onClick={toggleSelectAll}
              className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm"
            >
              {selectedFiles.size === files.length && files.length > 0 ? 'Deselect All' : 'Select All'}
            </button>
          </div>
        </div>
      </div>

      {/* Files and Folders Grid */}
      {files.length === 0 && folders.length === 0 ? (
        <div className="bg-gray-800 rounded-lg p-8 text-center">
          <p className="text-gray-400">No files or folders in inbox</p>
          <p className="text-gray-500 text-sm mt-2">
            Add files to <code className="bg-gray-700 px-2 py-1 rounded">media/local/inbox</code> to see them
            here
          </p>
        </div>
      ) : (
        <div className={`grid ${
          viewMode === 'compact'
            ? 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2'
            : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
        }`}>
          {/* Folders first */}
          {folders.map((folder) => (
            <div
              key={`folder-${folder.name}`}
              className={`bg-gray-800 rounded-lg overflow-hidden border-2 transition-colors cursor-pointer ${
                selectedFolders.has(folder.name)
                  ? 'border-purple-500 ring-2 ring-purple-500/30'
                  : 'border-transparent hover:border-purple-500'
              }`}
              onClick={() => setSelectedFolder(folder)}
            >
              {/* Folder Icon */}
              <div className="aspect-video bg-gradient-to-br from-purple-900/50 to-gray-900 relative flex items-center justify-center">
                {/* Selection checkbox */}
                <div
                  className={`absolute ${viewMode === 'compact' ? 'top-1 left-1' : 'top-2 left-2'} z-10`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={selectedFolders.has(folder.name)}
                    onChange={() => toggleFolderSelection(folder.name)}
                    className="w-4 h-4 rounded border-gray-600 bg-gray-700 text-purple-600 focus:ring-purple-500"
                  />
                </div>

                <svg className={`${viewMode === 'compact' ? 'w-12 h-12' : 'w-20 h-20'} text-purple-400`} fill="currentColor" viewBox="0 0 24 24">
                  <path d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.89 2 1.99 2H20c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
                </svg>

                {/* File count badge */}
                <div className={`absolute ${viewMode === 'compact' ? 'bottom-1 right-1 text-[10px] px-1.5 py-0.5' : 'bottom-2 right-2 text-xs px-2 py-1'} bg-purple-600 text-white rounded-full font-medium`}>
                  {folder.fileCount} {folder.fileCount === 1 ? 'file' : 'files'}
                </div>

                {/* Source and Digest badges */}
                <div className={`absolute ${viewMode === 'compact' ? 'top-1 right-1' : 'top-2 right-2'} flex items-center gap-1`}>
                  {folder.digestId && (
                    <span
                      className={`bg-cyan-600 text-white text-[10px] font-bold ${viewMode === 'compact' ? 'w-4 h-4' : 'w-5 h-5'} flex items-center justify-center rounded`}
                      title="Linked to Digest"
                    >
                      D
                    </span>
                  )}
                  {folder.source && (
                    <div className={`bg-black/80 text-purple-400 ${viewMode === 'compact' ? 'text-[10px] px-1 py-0.5' : 'text-xs px-2 py-1'} rounded`}>
                      {folder.source}
                    </div>
                  )}
                </div>
              </div>

              {/* Folder Info */}
              <div className={viewMode === 'compact' ? 'p-2 space-y-1' : 'p-3 space-y-2'}>
                <p className={`${viewMode === 'compact' ? 'text-xs' : 'text-sm'} text-white truncate font-medium`} title={folder.name}>
                  {folder.name}
                </p>
                {viewMode === 'compact' ? (
                  <>
                    <div className="text-[10px] text-gray-400">
                      {formatFileSize(folder.totalSize)}
                    </div>
                    {/* Compact view action buttons (icon only) */}
                    <div className="flex items-center gap-1 pt-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => setRenameFolderModal({ folder, newName: folder.name })}
                        className="p-1.5 bg-gray-700 hover:bg-gray-600 text-white rounded disabled:opacity-50 transition-colors"
                        title="Rename"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleFolderGenerateGifs(folder)}
                        disabled={actionLoading}
                        className="p-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded disabled:opacity-50 transition-colors"
                        title="Generate GIFs"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                      </button>
                      <select
                        onChange={(e) => {
                          handleFolderCopyToPublic(folder, e.target.value);
                          e.target.value = '';
                        }}
                        disabled={actionLoading}
                        className="p-1.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded disabled:opacity-50 transition-colors text-[10px] cursor-pointer"
                        title="Copy to Public"
                      >
                        <option value="">Copy...</option>
                        <option value="videos">Videos</option>
                        <option value="curated">Curated</option>
                        <option value="compilations">Compilations</option>
                        <option value="playback">Playback</option>
                        <option value="quickies">Quickies</option>
                      </select>
                      <button
                        onClick={() => setCopyLocalFolder(folder)}
                        disabled={actionLoading}
                        className="p-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded disabled:opacity-50 transition-colors"
                        title="Copy to Local"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleFolderDelete(folder)}
                        disabled={actionLoading}
                        className="p-1.5 bg-red-600/30 hover:bg-red-600 text-red-400 hover:text-white rounded disabled:opacity-50 transition-colors"
                        title="Delete"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-xs text-gray-400">
                      <span>{formatFileSize(folder.totalSize)}</span>
                      <span>{new Date(folder.createdAt).toLocaleDateString()}</span>
                    </div>
                    {/* Grid view action buttons (with labels) */}
                    <div className="flex items-center gap-1.5 pt-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => setRenameFolderModal({ folder, newName: folder.name })}
                        className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm font-medium transition-colors"
                        title="Rename"
                      >
                        Rename
                      </button>
                      <button
                        onClick={() => handleFolderGenerateGifs(folder)}
                        disabled={actionLoading}
                        className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
                        title="Generate GIFs"
                      >
                        GIFs
                      </button>
                      <select
                        onChange={(e) => {
                          handleFolderCopyToPublic(folder, e.target.value);
                          e.target.value = '';
                        }}
                        disabled={actionLoading}
                        className="px-3 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg text-sm font-medium disabled:opacity-50 transition-colors cursor-pointer appearance-none"
                        title="Copy to Public"
                      >
                        <option value="">Copy...</option>
                        <option value="videos">Videos</option>
                        <option value="curated">Curated</option>
                        <option value="compilations">Compilations</option>
                        <option value="playback">Playback</option>
                        <option value="quickies">Quickies</option>
                      </select>
                      <button
                        onClick={() => setCopyLocalFolder(folder)}
                        disabled={actionLoading}
                        className="px-3 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
                        title="Copy to Local"
                      >
                        Local
                      </button>
                      <button
                        onClick={() => handleFolderDelete(folder)}
                        disabled={actionLoading}
                        className="px-2.5 py-2 bg-red-600/30 hover:bg-red-600 text-red-400 hover:text-white rounded-lg text-sm disabled:opacity-50 transition-colors"
                        title="Delete"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                          />
                        </svg>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}

          {/* Then files */}
          {files.map((file) => (
            <div
              key={file.filename}
              className={`bg-gray-800 rounded-lg overflow-hidden border-2 transition-colors ${
                selectedFiles.has(file.filename)
                  ? 'border-purple-500'
                  : 'border-transparent hover:border-gray-600'
              }`}
            >
              {/* Thumbnail */}
              <div
                className="aspect-video bg-gray-900 relative cursor-pointer"
                onClick={() => setPreviewFile(file)}
                onMouseEnter={() => !sfwMode && setHoverPreview(file.filename)}
                onMouseLeave={() => setHoverPreview(null)}
              >
                {sfwMode ? (
                  <div className="w-full h-full bg-purple-900 flex flex-col items-center justify-center">
                    <svg className="w-8 h-8 text-purple-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    <span className="text-purple-300 text-[10px] font-medium">SFW Mode</span>
                  </div>
                ) : hoverPreview === file.filename ? (
                  <video
                    src={getVideoUrl(file.filename)}
                    className="w-full h-full object-cover"
                    autoPlay
                    muted
                    loop
                  />
                ) : (
                  <img
                    src={getThumbnailUrl(file.filename)}
                    alt={file.filename}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                )}

                {/* Selection checkbox */}
                <label
                  className="absolute top-2 left-2 z-20 p-1 cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selectedFiles.has(file.filename)}
                    onChange={() => toggleSelectFile(file.filename)}
                    className="w-5 h-5 rounded bg-gray-700 border-gray-500 text-purple-600 focus:ring-purple-500 cursor-pointer"
                  />
                </label>

                {/* Duration badge */}
                <div className="absolute bottom-2 right-2 bg-black/80 text-white text-xs px-2 py-1 rounded">
                  {formatDuration(file.duration)}
                </div>

                {/* Quality, orientation, and digest badges */}
                <div className="absolute top-2 right-2 flex gap-1">
                  {file.digestStatus && file.digestStatus !== 'failed' && (
                    <span
                      className={`${
                        file.digestStatus === 'completed' ? 'bg-green-600' : 'bg-cyan-600'
                      } text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded`}
                      title={`Digest: ${file.digestStatus.charAt(0).toUpperCase() + file.digestStatus.slice(1)}`}
                    >
                      D
                    </span>
                  )}
                  <span className="bg-black/80 text-white text-xs px-2 py-1 rounded">{file.quality}</span>
                  <span className="bg-black/80 text-white text-xs px-2 py-1 rounded">
                    {file.orientation === 'H' ? 'H' : 'V'}
                  </span>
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
              <div className={viewMode === 'compact' ? 'p-2 space-y-1' : 'p-3 space-y-2'}>
                <p
                  className={`${viewMode === 'compact' ? 'text-xs' : 'text-sm'} text-white truncate cursor-pointer hover:text-purple-400`}
                  title={file.filename}
                  onClick={() => setRenameModal({ file, newName: file.filename })}
                >
                  {file.filename}
                </p>

                {viewMode === 'compact' ? (
                  <div className="text-[10px] text-gray-400">
                    {formatFileSize(file.size)}
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-xs text-gray-400">
                    <span>{formatFileSize(file.size)}</span>
                    <span>
                      {file.resolution.width}x{file.resolution.height}
                    </span>
                  </div>
                )}

                {/* Quick actions */}
                {viewMode === 'compact' ? (
                  <div className="flex items-center gap-1 pt-1">
                    <button
                      onClick={() => setRenameModal({ file, newName: file.filename })}
                      className="p-1.5 bg-gray-700 hover:bg-gray-600 text-white rounded transition-colors"
                      title="Rename"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button
                      onClick={() => handleGenerateGifs(file.filename)}
                      disabled={actionLoading}
                      className="p-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded disabled:opacity-50 transition-colors"
                      title="Generate GIFs"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </button>
                    <select
                      onChange={(e) => {
                        const category = e.target.value as 'videos' | 'curated' | 'compilations' | 'playback';
                        if (category) {
                          handleSingleFileCopy(file.filename, category);
                          e.target.value = '';
                        }
                      }}
                      disabled={actionLoading}
                      className="p-1.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded text-[10px] disabled:opacity-50 cursor-pointer transition-colors appearance-none pr-4 bg-[url('data:image/svg+xml;charset=UTF-8,%3csvg%20xmlns%3d%22http%3a%2f%2fwww.w3.org%2f2000%2fsvg%22%20viewBox%3d%220%200%2020%2020%22%20fill%3d%22white%22%3e%3cpath%20fill-rule%3d%22evenodd%22%20d%3d%22M5.293%207.293a1%201%200%20011.414%200L10%2010.586l3.293-3.293a1%201%200%20111.414%201.414l-4%204a1%201%200%2001-1.414%200l-4-4a1%201%200%20010-1.414z%22%20clip-rule%3d%22evenodd%22%2f%3e%3c%2fsvg%3e')] bg-[length:0.75rem] bg-[right_0.125rem_center] bg-no-repeat"
                      defaultValue=""
                      title="Copy to Public"
                    >
                      <option value="" disabled>Copy</option>
                      <option value="videos">Videos</option>
                      <option value="curated">Curated</option>
                      <option value="compilations">Compilations</option>
                      <option value="playback">Playback</option>
                    </select>
                    <button
                      onClick={() => handleCopyToLocalSingle(file)}
                      disabled={actionLoading}
                      className="p-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded disabled:opacity-50 transition-colors"
                      title="Copy to Local"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                    </button>
                    <button
                      onClick={() => handleDelete([file.filename])}
                      disabled={actionLoading}
                      className="p-1.5 bg-red-600/30 hover:bg-red-600 text-red-400 hover:text-white rounded disabled:opacity-50 transition-colors"
                      title="Delete"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 pt-2 flex-wrap">
                    <button
                      onClick={() => setRenameModal({ file, newName: file.filename })}
                      className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm font-medium transition-colors"
                      title="Rename"
                    >
                      Rename
                    </button>
                    <button
                      onClick={() => handleGenerateGifs(file.filename)}
                      disabled={actionLoading}
                      className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
                      title="Generate GIFs"
                    >
                      GIFs
                    </button>
                    <select
                      onChange={(e) => {
                        const category = e.target.value as 'videos' | 'curated' | 'compilations' | 'playback';
                        if (category) {
                          handleSingleFileCopy(file.filename, category);
                          e.target.value = '';
                        }
                      }}
                      disabled={actionLoading}
                      className="px-3 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg text-sm font-medium disabled:opacity-50 cursor-pointer transition-colors appearance-none pr-7 bg-[url('data:image/svg+xml;charset=UTF-8,%3csvg%20xmlns%3d%22http%3a%2f%2fwww.w3.org%2f2000%2fsvg%22%20viewBox%3d%220%200%2020%2020%22%20fill%3d%22white%22%3e%3cpath%20fill-rule%3d%22evenodd%22%20d%3d%22M5.293%207.293a1%201%200%20011.414%200L10%2010.586l3.293-3.293a1%201%200%20111.414%201.414l-4%204a1%201%200%2001-1.414%200l-4-4a1%201%200%20010-1.414z%22%20clip-rule%3d%22evenodd%22%2f%3e%3c%2fsvg%3e')] bg-[length:1.25rem] bg-[right_0.25rem_center] bg-no-repeat"
                      defaultValue=""
                      title="Copy to Public"
                    >
                      <option value="" disabled>
                        Copy...
                      </option>
                      <option value="videos">Videos</option>
                      <option value="curated">Curated</option>
                      <option value="compilations">Compilations</option>
                      <option value="playback">Playback</option>
                    </select>
                    <button
                      onClick={() => handleCopyToLocalSingle(file)}
                      disabled={actionLoading}
                      className="px-3 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
                      title="Copy to Local"
                    >
                      Local
                    </button>
                    <button
                      onClick={() => handleDelete([file.filename])}
                      disabled={actionLoading}
                      className="px-2.5 py-2 bg-red-600/30 hover:bg-red-600 text-red-400 hover:text-white rounded-lg text-sm disabled:opacity-50 transition-colors"
                      title="Delete"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                        />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Video Preview Modal */}
      {previewFile && (
        <VideoPreviewModal
          file={previewFile}
          videoUrl={getVideoUrl(previewFile.filename)}
          onClose={() => setPreviewFile(null)}
          onGenerateGifs={() => handleGenerateGifs(previewFile.filename)}
          onCopyToPublic={(category) => handleSingleFileCopy(previewFile.filename, category)}
          onCopyToLocal={() => {
            setPreviewFile(null);
            handleCopyToLocalSingle(previewFile);
          }}
          actionLoading={actionLoading}
          formatDuration={formatDuration}
          formatFileSize={formatFileSize}
        />
      )}

      {/* Folder Contents Modal */}
      {selectedFolder && (
        <FolderContentsModal
          folder={selectedFolder}
          onClose={() => setSelectedFolder(null)}
          onRefresh={fetchFiles}
          formatDuration={formatDuration}
          formatFileSize={formatFileSize}
        />
      )}

      {/* Rename Modal */}
      {renameModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg">
            <h3 className="text-xl font-bold mb-4">Rename File</h3>
            <input
              type="text"
              value={renameModal.newName}
              onChange={(e) => setRenameModal({ ...renameModal, newName: e.target.value })}
              className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500 mb-4"
              autoFocus
            />
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setRenameModal(null)}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleRename}
                disabled={actionLoading || renameModal.newName === renameModal.file.filename}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg disabled:opacity-50"
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Folder Modal */}
      {renameFolderModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg">
            <h3 className="text-xl font-bold mb-4">Rename Folder</h3>
            <input
              type="text"
              value={renameFolderModal.newName}
              onChange={(e) => setRenameFolderModal({ ...renameFolderModal, newName: e.target.value })}
              className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500 mb-4"
              autoFocus
            />
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setRenameFolderModal(null)}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleFolderRename}
                disabled={actionLoading || renameFolderModal.newName === renameFolderModal.folder.name}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg disabled:opacity-50"
              >
                Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Digest Warning Modal */}
      <DigestWarningModal
        isOpen={showDigestWarning}
        onClose={() => {
          setShowDigestWarning(false);
          setDigestWarningFiles([]);
          setPendingMoveAction(null);
        }}
        onConfirm={confirmMoveWithDigestWarning}
        videosInDigest={digestWarningFiles}
      />

      {/* Organize & Publish Modal */}
      <OrganizePublishModal
        isOpen={showOrganizePublishModal}
        onClose={() => setShowOrganizePublishModal(false)}
        onComplete={() => {
          setShowOrganizePublishModal(false);
          fetchFiles();
        }}
      />

      {/* Move Modal */}
      {moveModal && (
        <MoveModal
          filenames={Array.from(selectedFiles)}
          directories={directories}
          onClose={() => setMoveModal(false)}
          onComplete={() => {
            setMoveModal(false);
            setSelectedFiles(new Set());
            fetchFiles();
          }}
        />
      )}

      {/* Copy to Local Modal (batch) */}
      {copyLocalModal && (
        <CopyLocalModal
          filenames={Array.from(selectedFiles)}
          directories={directories}
          onClose={() => setCopyLocalModal(false)}
          onComplete={() => {
            setCopyLocalModal(false);
            fetchFiles();
          }}
        />
      )}

      {/* Copy to Local Modal (single file) */}
      {copyLocalSingleFile && (
        <CopyLocalModal
          filenames={[copyLocalSingleFile]}
          directories={directories}
          onClose={() => setCopyLocalSingleFile(null)}
          onComplete={() => {
            setCopyLocalSingleFile(null);
            fetchFiles();
          }}
        />
      )}

      {/* Copy Folder to Local Modal */}
      {copyLocalFolder && (
        <CopyFolderLocalModal
          folder={copyLocalFolder}
          directories={directories}
          onClose={() => setCopyLocalFolder(null)}
          onComplete={() => {
            setCopyLocalFolder(null);
            fetchFiles();
          }}
        />
      )}

      {/* Copy Progress Modal */}
      {copyProgress && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg">
            <h3 className="text-xl font-bold mb-4">
              {copyProgress.isComplete ? 'Copy Complete' : 'Copying Files...'}
            </h3>

            {!copyProgress.isComplete ? (
              <div className="space-y-4">
                <div className="bg-gray-700 rounded-full h-3 overflow-hidden">
                  <div
                    className="bg-green-600 h-full transition-all"
                    style={{ width: `${(copyProgress.completed / copyProgress.total) * 100}%` }}
                  />
                </div>
                <p className="text-sm text-gray-400 text-center">
                  {copyProgress.completed} / {copyProgress.total}
                  {copyProgress.currentFile && (
                    <span className="block truncate mt-1">{copyProgress.currentFile}</span>
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-center gap-4 text-sm">
                  <span className="text-green-400">
                    {copyProgress.results.filter((r) => r.success).length} copied
                  </span>
                  {copyProgress.results.filter((r) => !r.success).length > 0 && (
                    <span className="text-red-400">
                      {copyProgress.results.filter((r) => !r.success).length} failed
                    </span>
                  )}
                </div>

                {copyProgress.results.some((r) => !r.success) && (
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {copyProgress.results
                      .filter((r) => !r.success)
                      .map((r) => (
                        <div
                          key={r.filename}
                          className="text-xs p-2 bg-red-900/30 text-red-400 rounded"
                        >
                          {r.filename}: {r.error}
                        </div>
                      ))}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    onClick={handleCloseCopyProgress}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tag Selection Modal */}
      {showTagModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="bg-gray-900 rounded-lg p-6 w-full max-w-lg max-h-[80vh] flex flex-col border border-gray-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-white flex items-center gap-2">
                <svg className="w-6 h-6 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                </svg>
                Select Tags for Copy
              </h3>
              <button
                onClick={() => setShowTagModal(false)}
                className="text-gray-400 hover:text-white"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <p className="text-sm text-gray-400 mb-4">
              Selected tags will be applied when files are copied to Public directories.
            </p>

            {/* Tag search */}
            <div className="mb-4">
              <input
                type="text"
                value={tagSearchTerm}
                onChange={(e) => setTagSearchTerm(e.target.value)}
                placeholder="Search tags..."
                className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 border border-gray-600 focus:ring-2 focus:ring-purple-500 text-sm"
              />
            </div>

            {/* Selected tags indicator */}
            {selectedTagIds.size > 0 && (
              <div className="mb-4 flex items-center justify-between">
                <div className="flex flex-wrap gap-1">
                  {getSelectedTagNames().slice(0, 5).map((name, idx) => (
                    <span key={idx} className="px-2 py-1 bg-purple-600/30 text-purple-300 rounded text-xs">
                      {name}
                    </span>
                  ))}
                  {getSelectedTagNames().length > 5 && (
                    <span className="px-2 py-1 bg-gray-700 text-gray-400 rounded text-xs">
                      +{getSelectedTagNames().length - 5} more
                    </span>
                  )}
                </div>
                <button
                  onClick={clearTagSelection}
                  className="text-xs text-gray-400 hover:text-white"
                >
                  Clear all
                </button>
              </div>
            )}

            {/* Category/Tag list */}
            <div className="flex-1 overflow-y-auto space-y-2">
              {tagCategories.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-4">No tags available</p>
              ) : (
                (() => {
                  const searchLower = tagSearchTerm.toLowerCase().trim();
                  const filteredCategories = searchLower
                    ? tagCategories.map(category => ({
                        ...category,
                        tags: category.tags.filter(tag =>
                          tag.name.toLowerCase().includes(searchLower) ||
                          category.name.toLowerCase().includes(searchLower)
                        ),
                      })).filter(category => category.tags.length > 0)
                    : tagCategories;

                  if (filteredCategories.length === 0) {
                    return <p className="text-gray-500 text-sm text-center py-4">No tags match your search</p>;
                  }

                  return filteredCategories.map(category => (
                    <div key={category.id} className="border border-gray-700 rounded-lg overflow-hidden">
                      <button
                        onClick={() => toggleTagCategoryExpanded(category.id)}
                        className="w-full px-3 py-2 bg-gray-700 text-left flex items-center justify-between hover:bg-gray-600 transition-colors"
                      >
                        <span className="text-white font-medium">{category.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400">{category.tags.length} tags</span>
                          <svg
                            className={`w-4 h-4 text-gray-400 transition-transform ${
                              expandedTagCategories.has(category.id) ? 'rotate-180' : ''
                            }`}
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </div>
                      </button>

                      {(expandedTagCategories.has(category.id) || searchLower) && (
                        <div className="p-2 bg-gray-800 space-y-1">
                          {!searchLower && (
                            <button
                              onClick={() => selectAllTagsInCategory(category.id)}
                              className="text-xs text-purple-400 hover:text-purple-300 mb-1"
                            >
                              Select all in category
                            </button>
                          )}
                          <div className="flex flex-wrap gap-1">
                            {category.tags.map(tag => (
                              <button
                                key={tag.id}
                                onClick={() => toggleTagSelection(tag.id)}
                                className={`px-2 py-1 rounded text-sm transition-colors ${
                                  selectedTagIds.has(tag.id)
                                    ? 'bg-purple-600 text-white'
                                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                                }`}
                              >
                                {tag.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ));
                })()
              )}
            </div>

            <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-gray-700">
              <button
                onClick={clearTagSelection}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg"
              >
                Clear Tags
              </button>
              <button
                onClick={() => setShowTagModal(false)}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg"
              >
                Done ({selectedTagIds.size} selected)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// Folder Contents Modal Component
// ==========================================

function FolderContentsModal({
  folder,
  onClose,
  onRefresh,
  formatDuration,
  formatFileSize,
}: {
  folder: InboxFolder;
  onClose: () => void;
  onRefresh: () => void;
  formatDuration: (seconds: number) => string;
  formatFileSize: (bytes: number) => string;
}) {
  const [files, setFiles] = useState<BasicFolderFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [previewFile, setPreviewFile] = useState<BasicFolderFile | null>(null);
  const [copyProgress, setCopyProgress] = useState<{
    total: number;
    completed: number;
    currentFile: string;
    results: Array<{ filename: string; success: boolean; skipped?: boolean; reason?: string; error?: string }>;
    isComplete: boolean;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Pagination state
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [limit] = useState(50);

  const getMediaToken = () => localStorage.getItem('accessToken') || '';

  const getThumbnailUrl = (filename: string, subfolder?: string) => {
    const url = `/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/thumbnail/${encodeURIComponent(filename)}`;
    const params = new URLSearchParams({ token: getMediaToken() });
    if (subfolder) params.append('subfolder', subfolder);
    return `${url}?${params}`;
  };

  const getVideoUrl = (filename: string, subfolder?: string) => {
    const url = `/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/video/${encodeURIComponent(filename)}`;
    const params = new URLSearchParams({ token: getMediaToken() });
    if (subfolder) params.append('subfolder', subfolder);
    return `${url}?${params}`;
  };

  // Fetch folder contents with pagination
  const fetchFolderFiles = async (pageNum: number) => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: pageNum.toString(),
        limit: limit.toString(),
      });
      const response = await fetch(
        `/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/files?${params}`,
        { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } }
      );
      const data = await response.json();
      setFiles(data.files || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
      setPage(data.page || 1);

      // Auto-fetch metadata for the loaded files
      if (data.files && data.files.length > 0) {
        fetchMetadataForFiles(data.files);
      }
    } catch (err) {
      console.error('Failed to fetch folder contents:', err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch metadata for files (lazy loading with parallel processing)
  const fetchMetadataForFiles = async (filesToFetch: BasicFolderFile[]) => {
    // Only fetch for files that don't have metadata yet
    const filesNeedingMetadata = filesToFetch.filter(f => !f.metadataLoaded && !f.metadataError);
    if (filesNeedingMetadata.length === 0) return;

    setMetadataLoading(true);
    try {
      const response = await fetch(
        `/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/files/metadata`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
          body: JSON.stringify({
            files: filesNeedingMetadata.map(f => ({
              filename: f.filename,
              subfolder: f.subfolder,
            })),
          }),
        }
      );
      const data = await response.json();

      if (data.metadata) {
        // Update files with metadata
        setFiles(prevFiles =>
          prevFiles.map(file => {
            const meta = data.metadata.find(
              (m: { filename: string; subfolder?: string }) =>
                m.filename === file.filename && m.subfolder === file.subfolder
            );
            if (meta) {
              if (meta.error) {
                return { ...file, metadataLoaded: true, metadataError: meta.error };
              }
              return {
                ...file,
                duration: meta.duration,
                quality: meta.quality,
                orientation: meta.orientation,
                resolution: meta.resolution,
                metadataLoaded: true,
              };
            }
            return file;
          })
        );
      }
    } catch (err) {
      console.error('Failed to fetch metadata:', err);
    } finally {
      setMetadataLoading(false);
    }
  };

  // Initial fetch
  useEffect(() => {
    fetchFolderFiles(1);
  }, [folder.name]);

  // Handle page change
  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages && newPage !== page) {
      setSelectedFiles(new Set()); // Clear selection on page change
      fetchFolderFiles(newPage);
    }
  };

  // Auto-close copy progress modal after successful copy (no errors)
  useEffect(() => {
    if (copyProgress?.isComplete) {
      const hasErrors = copyProgress.results.some(r => !r.success && !r.skipped);
      if (!hasErrors) {
        // Close immediately on success
        setCopyProgress(null);
      }
    }
  }, [copyProgress?.isComplete, copyProgress?.results]);

  const toggleSelectFile = (filename: string) => {
    setSelectedFiles(prev => {
      const next = new Set(prev);
      if (next.has(filename)) next.delete(filename);
      else next.add(filename);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedFiles.size === files.length) {
      setSelectedFiles(new Set());
    } else {
      setSelectedFiles(new Set(files.map(f => f.filename)));
    }
  };

  // Copy all to quickies
  const handleCopyAllToQuickies = async () => {
    setActionLoading(true);
    setCopyProgress({ total: 0, completed: 0, currentFile: '', results: [], isComplete: false });

    try {
      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/copy-to-quickies`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
      });

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'start') {
              setCopyProgress(prev => prev ? { ...prev, total: data.totalFiles } : null);
            } else if (data.type === 'progress') {
              setCopyProgress(prev => prev ? { ...prev, completed: data.completed, currentFile: data.currentFile } : null);
            } else if (data.type === 'complete') {
              setCopyProgress(prev => prev ? { ...prev, results: data.results, isComplete: true } : null);
            }
          }
        }
      }
    } catch (err) {
      console.error('Failed to copy to quickies:', err);
    } finally {
      setActionLoading(false);
    }
  };

  // Copy selected files to public directory
  const handleCopySelectedToPublic = async (category: 'videos' | 'curated' | 'compilations' | 'playback' | 'quickies') => {
    if (selectedFiles.size === 0) return;

    setActionLoading(true);
    setCopyProgress({ total: selectedFiles.size, completed: 0, currentFile: '', results: [], isComplete: false });

    try {
      const filesToCopy = files
        .filter(f => selectedFiles.has(f.filename))
        .map(f => ({ filename: f.filename, subfolder: f.subfolder }));

      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/files/copy-to-public`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ filenames: filesToCopy, category }),
      });

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'progress') {
              setCopyProgress(prev => prev ? { ...prev, completed: data.completed, currentFile: data.currentFile } : null);
            } else if (data.type === 'complete') {
              setCopyProgress(prev => prev ? { ...prev, results: data.results, isComplete: true } : null);
            }
          }
        }
      }
    } catch (err) {
      console.error('Failed to copy files:', err);
    } finally {
      setActionLoading(false);
    }
  };

  // Delete folder
  const handleDeleteFolder = async () => {
    if (!confirm(`Are you sure you want to delete the folder "${folder.name}" and all its contents?`)) return;

    setActionLoading(true);
    try {
      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
      });

      if (response.ok) {
        onRefresh();
        onClose();
      } else {
        const data = await response.json();
        alert(data.error || 'Failed to delete folder');
      }
    } catch (err) {
      console.error('Failed to delete folder:', err);
    } finally {
      setActionLoading(false);
    }
  };

  // Delete selected files
  const handleDeleteSelected = async () => {
    if (selectedFiles.size === 0) return;
    if (!confirm(`Are you sure you want to delete ${selectedFiles.size} selected file${selectedFiles.size !== 1 ? 's' : ''}?`)) return;

    setActionLoading(true);
    try {
      const filesToDelete = files
        .filter(f => selectedFiles.has(f.filename))
        .map(f => ({ filename: f.filename, subfolder: f.subfolder }));

      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/files`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ filenames: filesToDelete }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        // Clear selection and refresh the file list
        setSelectedFiles(new Set());
        fetchFolderFiles(page);
        onRefresh();

        if (data.failed > 0) {
          alert(`Deleted ${data.deleted} file${data.deleted !== 1 ? 's' : ''}. ${data.failed} file${data.failed !== 1 ? 's' : ''} failed to delete.`);
        }
      } else {
        alert(data.error || 'Failed to delete files');
      }
    } catch (err) {
      console.error('Failed to delete files:', err);
      alert('Failed to delete files');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-gray-900 rounded-lg overflow-hidden w-full h-full max-w-7xl max-h-[90vh] mx-2 md:mx-4 flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <div className="flex items-center gap-4 min-w-0">
            <svg className="w-8 h-8 text-purple-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.89 2 1.99 2H20c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-white">{folder.name}</h2>
                {folder.digestId && (
                  <span
                    className="bg-cyan-600 text-white text-xs font-bold px-2 py-0.5 rounded"
                    title="Linked to Digest"
                  >
                    Digest
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-400">
                {total} files • {formatFileSize(folder.totalSize)}
                {totalPages > 1 && <span className="ml-2">(Page {page}/{totalPages})</span>}
                {metadataLoading && <span className="ml-2 text-purple-400">Loading metadata...</span>}
                {folder.source && <span className="ml-2 text-purple-400">({folder.source})</span>}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white p-2">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Actions bar */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between px-4 py-3 bg-gray-800 border-b border-gray-700">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedFiles.size === files.length && files.length > 0}
                onChange={toggleSelectAll}
                className="w-5 h-5 rounded bg-gray-700 border-gray-500 text-purple-600"
              />
              <span className="text-sm text-gray-400">
                {selectedFiles.size > 0 ? `${selectedFiles.size} selected` : 'Select all'}
              </span>
            </label>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleCopyAllToQuickies}
              disabled={actionLoading}
              className="px-3 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium"
            >
              Copy All to Quickies
            </button>
            {selectedFiles.size > 0 && (
              <select
                onChange={e => {
                  const cat = e.target.value as 'videos' | 'curated' | 'compilations' | 'playback' | 'quickies';
                  if (cat) handleCopySelectedToPublic(cat);
                  e.target.value = '';
                }}
                disabled={actionLoading}
                className="px-3 py-2 bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium cursor-pointer"
                defaultValue=""
              >
                <option value="" disabled>Copy {selectedFiles.size} to...</option>
                <option value="quickies">Quickies</option>
                <option value="videos">Videos</option>
                <option value="curated">Curated</option>
                <option value="compilations">Compilations</option>
                <option value="playback">Playback</option>
              </select>
            )}
            {selectedFiles.size > 0 && (
              <button
                onClick={handleDeleteSelected}
                disabled={actionLoading}
                className="px-3 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium"
              >
                Delete {selectedFiles.size}
              </button>
            )}
            <button
              onClick={handleDeleteFolder}
              disabled={actionLoading}
              className="px-3 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium"
            >
              Delete Folder
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
            </div>
          ) : files.length === 0 ? (
            <div className="flex items-center justify-center h-full text-gray-400">
              No files in this folder
            </div>
          ) : (
            <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 mb-4">
              {files.map(file => (
                <div
                  key={file.filename}
                  className={`bg-gray-800 rounded-lg overflow-hidden border-2 transition-colors ${
                    selectedFiles.has(file.filename) ? 'border-purple-500' : 'border-transparent hover:border-gray-600'
                  }`}
                >
                  {/* Thumbnail */}
                  <div
                    className="aspect-video bg-gray-900 relative cursor-pointer"
                    onClick={() => setPreviewFile(file)}
                  >
                    <img
                      src={getThumbnailUrl(file.filename, file.subfolder)}
                      alt={file.filename}
                      className="w-full h-full object-cover"
                      onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />

                    {/* Selection checkbox */}
                    <label className="absolute top-2 left-2 z-20" onClick={e => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedFiles.has(file.filename)}
                        onChange={() => toggleSelectFile(file.filename)}
                        className="w-5 h-5 rounded bg-gray-700 border-gray-500 text-purple-600 cursor-pointer"
                      />
                    </label>

                    {/* Duration badge */}
                    <div className="absolute bottom-2 right-2 bg-black/80 text-white text-xs px-2 py-1 rounded">
                      {file.duration !== undefined ? formatDuration(file.duration) : '...'}
                    </div>

                    {/* Subfolder badge */}
                    {file.subfolder && (
                      <div className="absolute top-2 right-2 bg-purple-600 text-white text-xs px-2 py-1 rounded">
                        {file.subfolder}
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="p-2">
                    <p className="text-xs text-white truncate" title={file.filename}>{file.filename}</p>
                    <p className="text-xs text-gray-400">{formatFileSize(file.size)}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4 border-t border-gray-700">
                <button
                  onClick={() => handlePageChange(1)}
                  disabled={page === 1}
                  className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded text-sm"
                >
                  First
                </button>
                <button
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page === 1}
                  className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded text-sm"
                >
                  Previous
                </button>
                <span className="text-gray-400 text-sm px-4">
                  Page {page} of {totalPages} ({total} files)
                </span>
                <button
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page === totalPages}
                  className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded text-sm"
                >
                  Next
                </button>
                <button
                  onClick={() => handlePageChange(totalPages)}
                  disabled={page === totalPages}
                  className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded text-sm"
                >
                  Last
                </button>
              </div>
            )}
            </>
          )}
        </div>

        {/* File preview modal */}
        {previewFile && (
          <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[60]" onClick={() => setPreviewFile(null)}>
            <div className="bg-gray-900 rounded-lg overflow-hidden max-w-4xl w-full mx-4" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between p-4 border-b border-gray-700">
                <h3 className="text-lg font-medium text-white truncate">{previewFile.filename}</h3>
                <button onClick={() => setPreviewFile(null)} className="text-gray-400 hover:text-white">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <video
                src={getVideoUrl(previewFile.filename, previewFile.subfolder)}
                className="w-full"
                controls
                autoPlay
              />
              <div className="p-4 flex items-center justify-between text-sm text-gray-400">
                <div className="flex items-center gap-4 flex-wrap">
                  <span>{previewFile.duration !== undefined ? formatDuration(previewFile.duration) : 'Loading...'}</span>
                  <span>{previewFile.quality || '...'}</span>
                  <span>{previewFile.resolution ? `${previewFile.resolution.width}x${previewFile.resolution.height}` : '...'}</span>
                  <span>{formatFileSize(previewFile.size)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Copy progress modal */}
        {copyProgress && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[100]">
            <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg">
              <h3 className="text-xl font-bold mb-4">
                {copyProgress.isComplete ? 'Copy Complete' : 'Copying Files...'}
              </h3>
              {!copyProgress.isComplete ? (
                <div className="space-y-3">
                  <div className="h-2 bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-purple-600 transition-all duration-300"
                      style={{ width: copyProgress.total > 0 ? `${(copyProgress.completed / copyProgress.total) * 100}%` : '0%' }}
                    />
                  </div>
                  <p className="text-gray-400 text-sm">
                    Copying: {copyProgress.currentFile} ({copyProgress.completed}/{copyProgress.total})
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-64 overflow-y-auto">
                  {copyProgress.results.map((r, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      {r.success ? (
                        <span className="text-green-500">✓</span>
                      ) : r.skipped ? (
                        <span className="text-yellow-500">○</span>
                      ) : (
                        <span className="text-red-500">✗</span>
                      )}
                      <span className="text-gray-300 truncate">{r.filename}</span>
                      {r.reason && <span className="text-gray-500 text-xs">({r.reason})</span>}
                      {r.error && <span className="text-red-400 text-xs">({r.error})</span>}
                    </div>
                  ))}
                  <div className="flex justify-end mt-4 pt-4 border-t border-gray-700">
                    <button
                      onClick={() => setCopyProgress(null)}
                      className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ==========================================
// Video Preview Modal Component
// ==========================================

function VideoPreviewModal({
  file,
  videoUrl,
  onClose,
  onGenerateGifs,
  onCopyToPublic,
  onCopyToLocal,
  actionLoading,
  formatDuration,
  formatFileSize,
}: {
  file: InboxFile;
  videoUrl: string;
  onClose: () => void;
  onGenerateGifs: () => void;
  onCopyToPublic: (category: 'videos' | 'curated' | 'compilations' | 'playback') => void;
  onCopyToLocal: () => void;
  actionLoading: boolean;
  formatDuration: (seconds: number) => string;
  formatFileSize: (bytes: number) => string;
}) {
  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-gray-900 rounded-lg overflow-hidden max-w-4xl w-full mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h3 className="text-lg font-medium text-white truncate">{file.filename}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
        <video
          src={videoUrl}
          className="w-full"
          controls
          autoPlay
        />
        <div className="p-4 space-y-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between text-sm text-gray-400">
            <div className="flex items-center gap-4">
              <span>{formatDuration(file.duration)}</span>
              <span>{file.quality}</span>
              <span>
                {file.resolution.width}x{file.resolution.height}
              </span>
              <span>{formatFileSize(file.size)}</span>
            </div>
            <button
              onClick={onGenerateGifs}
              disabled={actionLoading}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm disabled:opacity-50"
            >
              Generate GIFs
            </button>
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-gray-700 flex-wrap">
            <span className="text-gray-400 text-sm">Copy to Public:</span>
            <button
              onClick={() => onCopyToPublic('videos')}
              disabled={actionLoading}
              className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-sm disabled:opacity-50"
            >
              Videos
            </button>
            <button
              onClick={() => onCopyToPublic('curated')}
              disabled={actionLoading}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm disabled:opacity-50"
            >
              Curated
            </button>
            <button
              onClick={() => onCopyToPublic('compilations')}
              disabled={actionLoading}
              className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm disabled:opacity-50"
            >
              Compilations
            </button>
            <button
              onClick={() => onCopyToPublic('playback')}
              disabled={actionLoading}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-sm disabled:opacity-50"
            >
              Playback
            </button>
            <div className="w-px h-6 bg-gray-600 mx-1" />
            <button
              onClick={onCopyToLocal}
              disabled={actionLoading}
              className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded text-sm disabled:opacity-50"
            >
              Copy to Local
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// Move Modal Component
// ==========================================

function MoveModal({
  filenames,
  directories,
  onClose,
  onComplete,
}: {
  filenames: string[];
  directories: LocalDirectory[];
  onClose: () => void;
  onComplete: () => void;
}) {
  const [selectedType, setSelectedType] = useState<string>(directories[0]?.type || '');
  const [selectedSubdir, setSelectedSubdir] = useState<string>('');
  const [progress, setProgress] = useState<{ completed: number; total: number; current?: string } | null>(null);
  const [results, setResults] = useState<Array<{ filename: string; success: boolean; error?: string }>>([]);
  const [isMoving, setIsMoving] = useState(false);

  const selectedDir = directories.find((d) => d.type === selectedType);

  const handleMove = async () => {
    setIsMoving(true);
    setProgress({ completed: 0, total: filenames.length });
    setResults([]);

    try {
      const response = await fetch('/api/admin/inbox/move', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({
          filenames,
          destinationType: selectedType,
          subdirectory: selectedSubdir || undefined,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to start move operation');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter((l) => l.startsWith('data: '));

        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'progress') {
              setProgress({ completed: data.completed, total: data.total, current: data.currentFile });
            } else if (data.type === 'complete') {
              setResults(data.results);
              setProgress(null);
              setTimeout(onComplete, 1500);
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    } catch (err) {
      console.error('Move failed:', err);
      alert('Failed to move files');
      setIsMoving(false);
      setProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg">
        <h3 className="text-xl font-bold mb-4">
          Move {filenames.length} file{filenames.length !== 1 ? 's' : ''}
        </h3>

        {progress ? (
          <div className="space-y-4">
            <div className="bg-gray-700 rounded-full h-3 overflow-hidden">
              <div
                className="bg-purple-600 h-full transition-all"
                style={{ width: `${(progress.completed / progress.total) * 100}%` }}
              />
            </div>
            <p className="text-sm text-gray-400 text-center">
              {progress.completed} / {progress.total}
              {progress.current && <span className="block truncate mt-1">{progress.current}</span>}
            </p>
          </div>
        ) : results.length > 0 ? (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {results.map((r) => (
              <div
                key={r.filename}
                className={`text-sm p-2 rounded ${r.success ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'}`}
              >
                {r.filename}: {r.success ? 'Moved' : r.error}
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Destination Type</label>
                <select
                  value={selectedType}
                  onChange={(e) => {
                    setSelectedType(e.target.value);
                    setSelectedSubdir('');
                  }}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600"
                >
                  {directories.map((d) => (
                    <option key={d.type} value={d.type}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              {selectedDir && selectedDir.subdirectories.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Subdirectory (optional)
                  </label>
                  <select
                    value={selectedSubdir}
                    onChange={(e) => setSelectedSubdir(e.target.value)}
                    className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600"
                  >
                    <option value="">Root directory</option>
                    {selectedDir.subdirectories.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <p className="text-sm text-gray-500">
                Files will be moved to:{' '}
                <code className="bg-gray-700 px-2 py-1 rounded">
                  {selectedDir?.path}
                  {selectedSubdir ? `/${selectedSubdir}` : ''}
                </code>
              </p>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={onClose}
                disabled={isMoving}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleMove}
                disabled={isMoving || !selectedType}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
              >
                Move Files
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ==========================================
// Copy to Local Modal Component
// ==========================================

function CopyLocalModal({
  filenames,
  directories,
  onClose,
  onComplete,
}: {
  filenames: string[];
  directories: LocalDirectory[];
  onClose: () => void;
  onComplete: () => void;
}) {
  const [selectedType, setSelectedType] = useState<string>(directories[0]?.type || '');
  const [selectedSubdir, setSelectedSubdir] = useState<string>('');
  const [progress, setProgress] = useState<{ completed: number; total: number; current?: string } | null>(null);
  const [results, setResults] = useState<Array<{ filename: string; success: boolean; error?: string }>>([]);
  const [isCopying, setIsCopying] = useState(false);

  const selectedDir = directories.find((d) => d.type === selectedType);

  const handleCopy = async () => {
    setIsCopying(true);
    setProgress({ completed: 0, total: filenames.length });
    setResults([]);

    try {
      const response = await fetch('/api/admin/inbox/copy-to-local', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({
          filenames,
          destinationType: selectedType,
          subdirectory: selectedSubdir || undefined,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to start copy operation');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter((l) => l.startsWith('data: '));

        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'progress') {
              setProgress({ completed: data.completed, total: data.total, current: data.currentFile });
            } else if (data.type === 'complete') {
              setResults(data.results);
              setProgress(null);
              setTimeout(onComplete, 1500);
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    } catch (err) {
      console.error('Copy failed:', err);
      alert('Failed to copy files');
      setIsCopying(false);
      setProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg">
        <h3 className="text-xl font-bold mb-4">
          Copy {filenames.length} file{filenames.length !== 1 ? 's' : ''} to Local
        </h3>

        {progress ? (
          <div className="space-y-4">
            <div className="bg-gray-700 rounded-full h-3 overflow-hidden">
              <div
                className="bg-orange-600 h-full transition-all"
                style={{ width: `${(progress.completed / progress.total) * 100}%` }}
              />
            </div>
            <p className="text-sm text-gray-400 text-center">
              {progress.completed} / {progress.total}
              {progress.current && <span className="block truncate mt-1">{progress.current}</span>}
            </p>
          </div>
        ) : results.length > 0 ? (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {results.map((r) => (
              <div
                key={r.filename}
                className={`text-sm p-2 rounded ${r.success ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'}`}
              >
                {r.filename}: {r.success ? 'Copied' : r.error}
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Destination Type</label>
                <select
                  value={selectedType}
                  onChange={(e) => {
                    setSelectedType(e.target.value);
                    setSelectedSubdir('');
                  }}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600"
                >
                  {directories.map((d) => (
                    <option key={d.type} value={d.type}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              {selectedDir && selectedDir.subdirectories.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Subdirectory (optional)
                  </label>
                  <select
                    value={selectedSubdir}
                    onChange={(e) => setSelectedSubdir(e.target.value)}
                    className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600"
                  >
                    <option value="">Root directory</option>
                    {selectedDir.subdirectories.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <p className="text-sm text-gray-500">
                Files will be copied to:{' '}
                <code className="bg-gray-700 px-2 py-1 rounded">
                  {selectedDir?.path}
                  {selectedSubdir ? `/${selectedSubdir}` : ''}
                </code>
              </p>
              <p className="text-xs text-orange-400">
                Original files will remain in the inbox.
              </p>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={onClose}
                disabled={isCopying}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleCopy}
                disabled={isCopying || !selectedType}
                className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg disabled:opacity-50"
              >
                Copy Files
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Copy Folder to Local Modal
function CopyFolderLocalModal({
  folder,
  directories,
  onClose,
  onComplete,
}: {
  folder: InboxFolder;
  directories: LocalDirectory[];
  onClose: () => void;
  onComplete: () => void;
}) {
  const [selectedType, setSelectedType] = useState<string>(directories[0]?.type || '');
  const [selectedSubdir, setSelectedSubdir] = useState<string>('');
  const [progress, setProgress] = useState<{ completed: number; total: number; current?: string } | null>(null);
  const [results, setResults] = useState<Array<{ filename: string; success: boolean; error?: string }>>([]);
  const [isCopying, setIsCopying] = useState(false);

  const selectedDir = directories.find((d) => d.type === selectedType);

  const handleCopy = async () => {
    setIsCopying(true);
    setProgress({ completed: 0, total: folder.fileCount });
    setResults([]);

    try {
      const response = await fetch(`/api/admin/inbox/folders/${encodeURIComponent(folder.name)}/copy-to-local`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({
          destinationType: selectedType,
          subdirectory: selectedSubdir || undefined,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to start copy operation');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter((l) => l.startsWith('data: '));

        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'progress') {
              setProgress({ completed: data.completed, total: data.total, current: data.currentFile });
            } else if (data.type === 'complete') {
              setResults(data.results);
              setProgress(null);
              setTimeout(onComplete, 1500);
            }
          } catch {
            // Ignore parse errors
          }
        }
      }
    } catch (err) {
      console.error('Copy failed:', err);
      alert('Failed to copy folder');
      setIsCopying(false);
      setProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg">
        <h3 className="text-xl font-bold mb-4">
          Copy Folder "{folder.name}" to Local
        </h3>
        <p className="text-sm text-gray-400 mb-4">
          {folder.fileCount} file{folder.fileCount !== 1 ? 's' : ''} will be copied
        </p>

        {progress ? (
          <div className="space-y-4">
            <div className="bg-gray-700 rounded-full h-3 overflow-hidden">
              <div
                className="bg-orange-600 h-full transition-all"
                style={{ width: `${(progress.completed / progress.total) * 100}%` }}
              />
            </div>
            <p className="text-sm text-gray-400 text-center">
              {progress.completed} / {progress.total}
              {progress.current && <span className="block truncate mt-1">{progress.current}</span>}
            </p>
          </div>
        ) : results.length > 0 ? (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {results.map((r) => (
              <div
                key={r.filename}
                className={`text-sm p-2 rounded ${r.success ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'}`}
              >
                {r.filename}: {r.success ? 'Copied' : r.error}
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Destination Type</label>
                <select
                  value={selectedType}
                  onChange={(e) => {
                    setSelectedType(e.target.value);
                    setSelectedSubdir('');
                  }}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600"
                >
                  {directories.map((d) => (
                    <option key={d.type} value={d.type}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              {selectedDir && selectedDir.subdirectories.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Subdirectory (optional)
                  </label>
                  <select
                    value={selectedSubdir}
                    onChange={(e) => setSelectedSubdir(e.target.value)}
                    className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600"
                  >
                    <option value="">Root directory</option>
                    {selectedDir.subdirectories.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <p className="text-sm text-gray-500">
                Files will be copied to:{' '}
                <code className="bg-gray-700 px-2 py-1 rounded">
                  {selectedDir?.path}
                  {selectedSubdir ? `/${selectedSubdir}` : ''}
                </code>
              </p>
              <p className="text-xs text-orange-400">
                Original files will remain in the inbox.
              </p>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={onClose}
                disabled={isCopying}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleCopy}
                disabled={isCopying || !selectedType}
                className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg disabled:opacity-50"
              >
                Copy Folder
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ==========================================
// User Uploads Tab (existing functionality)
// ==========================================

function UserUploadsTab({ onStatsChange }: { onStatsChange: (stats: InboxStats) => void }) {
  const { sfwMode } = useSFWMode();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [stats, setStats] = useState<InboxStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [rejectModal, setRejectModal] = useState<{ id: number; notes: string } | null>(null);
  const [tagCategories, setTagCategories] = useState<TagCategory[]>([]);
  const [approveModal, setApproveModal] = useState<ApproveModal | null>(null);

  const fetchUploads = async () => {
    try {
      const params = filter !== 'all' ? `?status=${filter}` : '';
      const response = await fetch(`/api/admin/uploads/inbox${params}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setUploads(data.data || []);
    } catch (err) {
      console.error('Failed to fetch uploads:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStats = async () => {
    try {
      const response = await fetch('/api/admin/uploads/stats', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setStats(data);
      onStatsChange(data);
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  const fetchTags = async () => {
    try {
      const response = await fetch('/api/tags');
      const data = await response.json();
      setTagCategories(data.categories || []);
    } catch (err) {
      console.error('Failed to fetch tags:', err);
    }
  };

  useEffect(() => {
    fetchTags();
  }, []);

  useEffect(() => {
    fetchUploads();
    fetchStats();
  }, [filter]);

  const openApproveModal = (upload: Upload) => {
    const suggestedIds = upload.suggestedTags?.map((t) => t.tagId) || [];
    setApproveModal({ upload, selectedTagIds: suggestedIds });
  };

  const toggleApproveTag = (tagId: number) => {
    if (!approveModal) return;
    setApproveModal({
      ...approveModal,
      selectedTagIds: approveModal.selectedTagIds.includes(tagId)
        ? approveModal.selectedTagIds.filter((id) => id !== tagId)
        : [...approveModal.selectedTagIds, tagId],
    });
  };

  const handleApprove = async () => {
    if (!approveModal) return;
    const uploadId = approveModal.upload.id;
    setActionLoading(uploadId);
    try {
      const response = await fetch(`/api/admin/uploads/${uploadId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ tagIds: approveModal.selectedTagIds }),
      });
      if (response.ok) {
        setApproveModal(null);
        await fetchUploads();
        await fetchStats();
      }
    } catch (err) {
      console.error('Failed to approve upload:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async () => {
    if (!rejectModal) return;
    setActionLoading(rejectModal.id);
    try {
      const response = await fetch(`/api/admin/uploads/${rejectModal.id}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ notes: rejectModal.notes }),
      });
      if (response.ok) {
        setRejectModal(null);
        await fetchUploads();
        await fetchStats();
      }
    } catch (err) {
      console.error('Failed to reject upload:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (uploadId: number) => {
    if (!confirm('Are you sure you want to permanently delete this upload?')) return;
    setActionLoading(uploadId);
    try {
      const response = await fetch(`/api/admin/uploads/${uploadId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      if (response.ok) {
        await fetchUploads();
        await fetchStats();
      }
    } catch (err) {
      console.error('Failed to delete upload:', err);
    } finally {
      setActionLoading(null);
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
        return <span className="px-2 py-1 bg-yellow-600/20 text-yellow-400 rounded text-xs">Pending</span>;
      case 'approved':
        return <span className="px-2 py-1 bg-green-600/20 text-green-400 rounded text-xs">Approved</span>;
      case 'rejected':
        return <span className="px-2 py-1 bg-red-600/20 text-red-400 rounded text-xs">Rejected</span>;
      default:
        return <span className="px-2 py-1 bg-gray-600/20 text-gray-400 rounded text-xs">{status}</span>;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="w-full md:w-auto bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
        >
          <option value="pending">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All Uploads</option>
        </select>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Pending Review</p>
            <p className="text-2xl font-bold text-yellow-400">{stats.pending}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Approved</p>
            <p className="text-2xl font-bold text-green-400">{stats.approved}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Rejected</p>
            <p className="text-2xl font-bold text-red-400">{stats.rejected}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Trusted Users</p>
            <p className="text-2xl font-bold text-cyan-400">{stats.trustedUsers}</p>
          </div>
        </div>
      )}

      {uploads.length === 0 ? (
        <div className="bg-gray-800 rounded-lg p-8 text-center">
          <p className="text-gray-400">No uploads found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {uploads.map((upload) => (
            <div key={upload.id} className="bg-gray-800 rounded-lg overflow-hidden">
              {/* Thumbnail */}
              <div className="aspect-video bg-gray-900 relative">
                {sfwMode ? (
                  <div className="w-full h-full bg-purple-900 flex flex-col items-center justify-center">
                    <svg className="w-8 h-8 text-purple-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    <span className="text-purple-300 text-[10px] font-medium">SFW Mode</span>
                  </div>
                ) : upload.thumbnailPath ? (
                  <img
                    src={`/api${upload.thumbnailPath}`}
                    alt={upload.originalFilename || upload.filename}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-600">
                    <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                      />
                    </svg>
                  </div>
                )}
                {upload.durationSeconds && (
                  <div className="absolute bottom-2 right-2 bg-black/80 text-white text-xs px-2 py-1 rounded">
                    {formatDuration(upload.durationSeconds)}
                  </div>
                )}
                {upload.orientation && (
                  <div className="absolute top-2 left-2 bg-black/80 text-white text-xs px-2 py-1 rounded">
                    {upload.orientation === 'H' ? 'Horizontal' : 'Vertical'}
                  </div>
                )}
              </div>

              {/* Info */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-cyan-400 font-medium flex items-center gap-1">
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                    {upload.username}
                  </span>
                  {getStatusBadge(upload.status)}
                </div>

                <p
                  className="text-sm text-gray-300 truncate"
                  title={upload.originalFilename || upload.filename}
                >
                  {upload.originalFilename || upload.filename}
                </p>

                <div className="flex items-center gap-4 text-xs text-gray-400">
                  {upload.quality && <span>{upload.quality}</span>}
                  <span>{formatFileSize(upload.fileSize)}</span>
                </div>

                <p className="text-xs text-gray-500">Uploaded {formatDate(upload.createdAt)}</p>

                {upload.reviewNotes && (
                  <p className="text-xs text-orange-400 bg-orange-900/20 p-2 rounded">
                    Note: {upload.reviewNotes}
                  </p>
                )}

                {upload.suggestedTags && upload.suggestedTags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    <span className="text-xs text-gray-500">Suggested:</span>
                    {upload.suggestedTags.map((tag) => (
                      <span
                        key={tag.tagId}
                        className="px-1.5 py-0.5 bg-purple-600/20 text-purple-400 text-xs rounded"
                        title={tag.categoryName}
                      >
                        {tag.tagName}
                      </span>
                    ))}
                  </div>
                )}

                {upload.status === 'pending' && (
                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={() => openApproveModal(upload)}
                      disabled={actionLoading === upload.id}
                      className="flex-1 px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded text-sm disabled:opacity-50"
                    >
                      {actionLoading === upload.id ? 'Processing...' : 'Approve'}
                    </button>
                    <button
                      onClick={() => setRejectModal({ id: upload.id, notes: '' })}
                      disabled={actionLoading === upload.id}
                      className="flex-1 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded text-sm disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}

                {upload.status !== 'pending' && (
                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={() => handleDelete(upload.id)}
                      disabled={actionLoading === upload.id}
                      className="flex-1 px-3 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded text-sm disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reject Modal */}
      {rejectModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md">
            <h3 className="text-xl font-bold mb-4">Reject Upload</h3>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Rejection Reason (Optional)
              </label>
              <textarea
                value={rejectModal.notes}
                onChange={(e) => setRejectModal({ ...rejectModal, notes: e.target.value })}
                placeholder="Enter reason for rejection..."
                className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500 h-24 resize-none"
              />
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setRejectModal(null)}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleReject}
                disabled={actionLoading === rejectModal.id}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50"
              >
                {actionLoading === rejectModal.id ? 'Rejecting...' : 'Reject Upload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approve Modal with Tag Selection */}
      {approveModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg max-h-[80vh] flex flex-col">
            <h3 className="text-xl font-bold mb-4">Approve Upload</h3>

            <div className="bg-gray-700/50 rounded-lg p-3 mb-4">
              <p className="text-sm text-white truncate">
                {approveModal.upload.originalFilename || approveModal.upload.filename}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                by {approveModal.upload.username} • {formatDuration(approveModal.upload.durationSeconds)} •{' '}
                {approveModal.upload.quality}
              </p>
            </div>

            <div className="mb-4 flex-1 overflow-hidden flex flex-col">
              <label className="block text-sm font-medium text-gray-300 mb-2">Assign Tags</label>
              {tagCategories.length > 0 ? (
                <div className="flex-1 overflow-y-auto border border-gray-600 rounded-lg p-3 space-y-3">
                  {tagCategories.map((category) => (
                    <div key={category.id}>
                      <div className="text-xs text-gray-500 uppercase tracking-wider mb-1.5">
                        {category.name}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {category.tags.map((tag) => {
                          const isSelected = approveModal.selectedTagIds.includes(tag.id);
                          const wasSuggested = approveModal.upload.suggestedTags?.some(
                            (st) => st.tagId === tag.id
                          );
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() => toggleApproveTag(tag.id)}
                              className={`px-2 py-1 text-xs rounded transition-colors ${
                                isSelected
                                  ? 'bg-purple-600 text-white'
                                  : wasSuggested
                                    ? 'bg-purple-900/50 text-purple-300 border border-purple-500/50 hover:bg-purple-900'
                                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                              }`}
                            >
                              {tag.name}
                              {wasSuggested && !isSelected && ' *'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-400">
                  No tags available. Create tags in the Tags page first.
                </p>
              )}
              {approveModal.selectedTagIds.length > 0 && (
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-gray-400">
                    {approveModal.selectedTagIds.length} tag
                    {approveModal.selectedTagIds.length !== 1 ? 's' : ''} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setApproveModal({ ...approveModal, selectedTagIds: [] })}
                    className="text-xs text-purple-400 hover:text-purple-300"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setApproveModal(null)}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleApprove}
                disabled={actionLoading === approveModal.upload.id}
                className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg disabled:opacity-50"
              >
                {actionLoading === approveModal.upload.id ? 'Approving...' : 'Approve Upload'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
