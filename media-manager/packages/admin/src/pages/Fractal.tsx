import { useEffect, useState, useCallback } from 'react';
import { ScriptModal, ScriptConfig } from '../components/ScriptModal';
import { SCRIPT_CONFIGS, COMPILATION_SCRIPTS } from '../config/scriptConfigs';
import { DigestDetailView, ClipPanel } from '../components/digest';
import { AbstractView } from '../components/abstract';
import { FacesView } from '../components/faces';
import { PerformerDiscrepancies } from '../components/PerformerDiscrepancies';
import { OllamaModels } from '../components/OllamaModels';
import { InboxVideoSelector, InboxFile } from '../components/InboxVideoSelector';
import { LibraryVideoSelector, LibraryVideo } from '../components/LibraryVideoSelector';
import { CompilationTagFilter } from '../components/CompilationTagFilter';
import { loadFractalTab, saveFractalTab, type FractalTab } from '../hooks/useTabStatePersistence';

interface Compilation {
  id: number;
  filename: string;
  path: string | null;
  durationSeconds: number | null;
  videoIds: number[] | null;
  settings: Record<string, unknown> | null;
  createdAt: string;
}

interface OverlaySource {
  name: string;
  type: 'gif' | 'studio';
  count: number;
}

interface Creator {
  name: string;
  horizontalCount: number;
  verticalCount: number;
}

interface ExclusionOption {
  name: string;
  type: 'studio' | 'creator';
  videoCount: number;
}

interface LocalVideo {
  path: string;
  filename: string;
  directory: string;
  directoryType: string;
  durationSeconds?: number;
  quality?: string;
  orientation?: string;
}

interface Video {
  id: number;
  filename: string;
  path: string;
  studio: string | null;
  performer: string | null;
  durationSeconds: number | null;
  quality: string | null;
  orientation: string | null;
}

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

interface Digest {
  id: number;
  videoId: number;
  status: string;
  progress: number | null;
  tags: DigestTag[] | null;
  suggestedClips: ClipSuggestion[] | null;
  transcript: TranscriptSegment[] | null;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
}

interface DigestTag {
  category: string;
  value: string;
  confidence: number;
}

interface ClipSuggestion {
  startTime: number;
  endTime: number;
  reason: string;
  type: 'visual' | 'audio' | 'both';
  interestScore: number;
  tags: string[];
}

interface PreviewClip {
  id: number;
  filename: string;
  studio: string | null;
  performer: string | null;
  startTime: number;
  duration: number;
}

interface TagStats {
  totalVideosWithTags: number;
  uniqueTagsUsed: number;
  topTags: Array<{ id: number; name: string; count: number }>;
}

interface PreviewResult {
  clips: PreviewClip[];
  totalDuration: number;
  totalDurationFormatted: string;
  estimatedOutputSize: number;
  estimatedOutputSizeFormatted: string;
  clipCount: number;
  tagStats?: TagStats;
}

interface Tag {
  id: number;
  name: string;
  displayOrder: number;
}

interface TagCategory {
  id: number;
  name: string;
  displayOrder: number;
  tags: Tag[];
}

const DURATION_OPTIONS = [
  { label: '15 minutes', value: 15 * 60 },
  { label: '30 minutes', value: 30 * 60 },
  { label: '45 minutes', value: 45 * 60 },
  { label: '1 hour', value: 60 * 60 },
  { label: '1.5 hours', value: 90 * 60 },
  { label: '2 hours', value: 120 * 60 },
  { label: '3 hours', value: 180 * 60 },
];

const ORIENTATION_OPTIONS = [
  { label: 'Vertical (9:16)', value: 'V' },
  { label: 'Horizontal (16:9)', value: 'H' },
];

export default function Fractal() {
  const [compilations, setCompilations] = useState<Compilation[]>([]);
  const [sources, setSources] = useState<OverlaySource[]>([]);
  const [loading, setLoading] = useState(true);

  // Script modal state
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  // Dynamic options for script forms
  const [creators, setCreators] = useState<Creator[]>([]);
  const [overlaySources, setOverlaySources] = useState<OverlaySource[]>([]);
  const [exclusionOptions, setExclusionOptions] = useState<ExclusionOption[]>([]);
  const [localVideos, setLocalVideos] = useState<LocalVideo[]>([]);

  // Form state
  const [targetDuration, setTargetDuration] = useState(60 * 60);
  const [orientation, setOrientation] = useState<'V' | 'H'>('V');
  const [middleSource, setMiddleSource] = useState('');
  const [minClipDuration, setMinClipDuration] = useState(15);
  const [maxClipDuration, setMaxClipDuration] = useState(120);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Tag filter state
  const [tagCategories, setTagCategories] = useState<TagCategory[]>([]);
  const [includeTags, setIncludeTags] = useState<number[]>([]);
  const [includeTagsMode, setIncludeTagsMode] = useState<'any' | 'all'>('any');
  const [excludeTags, setExcludeTags] = useState<number[]>([]);

  // Preview state
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Creation state
  const [creating, setCreating] = useState(false);

  // Digest state
  const [videos, setVideos] = useState<Video[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<number | null>(null);
  const [digests, setDigests] = useState<Digest[]>([]);
  const [digestFrameInterval, setDigestFrameInterval] = useState(3); // New pipeline uses 3s intervals for JoyTag
  const [digestTranscribe, setDigestTranscribe] = useState(true);
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestError, setDigestError] = useState<string | null>(null);
  const [expandedDigestId, setExpandedDigestId] = useState<number | null>(null);
  const [digestListSidebarCollapsed, setDigestListSidebarCollapsed] = useState(false);
  const [selectedDigestDetail, setSelectedDigestDetail] = useState<Digest | null>(null);
  const [digestFormCollapsed, setDigestFormCollapsed] = useState(false);

  // PornDB lookup state
  const [porndbLoading, setPorndbLoading] = useState(false);
  const [porndbResult, setPorndbResult] = useState<{ matched: boolean; siteName?: string; performers?: string[]; confidence?: number; logs?: string[] } | null>(null);

  // Video source selection (Library vs Inbox) - Inbox is primary for digest processing
  const [videoSource, setVideoSource] = useState<'library' | 'inbox'>('inbox');
  const [selectedInboxFile, setSelectedInboxFile] = useState<InboxFile | null>(null);
  const [selectedLibraryVideo, setSelectedLibraryVideo] = useState<LibraryVideo | null>(null);
  const [prepareLoading, setPrepareLoading] = useState(false); // Loading state for file preparation (copy/import)

  // Abstract section state
  const [completedDigests, setCompletedDigests] = useState<Digest[]>([]);
  const [selectedAbstractDigest, setSelectedAbstractDigest] = useState<Digest | null>(null);
  const [generating, setGenerating] = useState(false);
  const [digestSidebarCollapsed, setDigestSidebarCollapsed] = useState(false);

  // Clips section state (independent from Abstract)
  const [selectedClipsDigest, setSelectedClipsDigest] = useState<Digest | null>(null);
  const [clipsSidebarCollapsed, setClipsSidebarCollapsed] = useState(false);

  // Faces section sub-tab state
  const [facesSubTab, setFacesSubTab] = useState<'faces' | 'discrepancies'>('faces');

  // Main page tabs - persisted to localStorage
  const [mainTab, setMainTab] = useState<FractalTab>(() => loadFractalTab());

  // Persist main tab selection
  useEffect(() => {
    saveFractalTab(mainTab);
  }, [mainTab]);

  // Auto-collapse digest form when a digest is selected
  useEffect(() => {
    if (selectedDigestDetail) {
      setDigestFormCollapsed(true);
    }
  }, [selectedDigestDetail]);

  // Note: Custom prompts removed in v2 segment pipeline - uses JoyTag batch analysis instead of LLM prompts

  const authHeaders = {
    Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
  };

  useEffect(() => {
    Promise.all([
      fetch('/api/compilations').then((res) => res.json()),
      fetch('/api/compilations/sources').then((res) => res.json()),
      fetch('/api/scripts/creators').then((res) => res.json()).catch(() => []),
      fetch('/api/scripts/overlay-sources').then((res) => res.json()).catch(() => []),
      fetch('/api/scripts/exclusion-options').then((res) => res.json()).catch(() => []),
      fetch('/api/scripts/local-videos?limit=500').then((res) => res.json()).catch(() => ({ data: [] })),
      fetch('/api/videos?limit=100', { headers: authHeaders }).then((res) => res.json()).catch(() => ({ data: [] })),
      fetch('/api/digests?limit=10', { headers: authHeaders }).then((res) => res.json()).catch(() => ({ data: [] })),
      // Abstract section data
      fetch('/api/digests?status=completed&limit=50', { headers: authHeaders }).then((res) => res.json()).catch(() => ({ data: [] })),
      // Tag categories for compilation filtering
      fetch('/api/tags').then((res) => res.json()).catch(() => ({ categories: [] })),
    ])
      .then(([compilationsData, sourcesData, creatorsData, overlayData, exclusionData, localVideosData, videosData, digestsData, completedDigestsData, tagsData]) => {
        setCompilations(compilationsData.data);
        setSources(Array.isArray(sourcesData) ? sourcesData : []);
        setCreators(Array.isArray(creatorsData) ? creatorsData : []);
        setOverlaySources(Array.isArray(overlayData) ? overlayData : []);
        setExclusionOptions(Array.isArray(exclusionData) ? exclusionData : []);
        setLocalVideos(localVideosData.data || []);
        setVideos(videosData.data || []);
        setDigests(digestsData.data || []);
        // Abstract section
        setCompletedDigests(completedDigestsData.data || []);
        // Auto-select first completed digest if available
        if (completedDigestsData.data?.length > 0) {
          setSelectedAbstractDigest(completedDigestsData.data[0]);
          setSelectedClipsDigest(completedDigestsData.data[0]);
        }
        // Tag categories
        setTagCategories(tagsData.categories || []);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setLoading(false);
      });
  }, []);

  // Fetch specific video data when needed (if not in initial batch)
  const fetchVideoIfMissing = useCallback(async (videoId: number) => {
    // Check if already loaded
    if (videos.find(v => v.id === videoId)) return;

    try {
      const res = await fetch(`/api/videos/${videoId}`, { headers: authHeaders });
      if (res.ok) {
        const videoData = await res.json();
        setVideos(prev => [...prev, videoData]);
      }
    } catch (err) {
      console.error('Failed to fetch video:', err);
    }
  }, [videos, authHeaders]);

  // Fetch full digest detail (includes transcript) when a digest is selected
  const fetchDigestDetail = useCallback(async (digestId: number) => {
    try {
      const res = await fetch(`/api/digests/${digestId}`, { headers: authHeaders });
      if (res.ok) {
        const digestData = await res.json();
        setSelectedDigestDetail(digestData);
        setPorndbResult(null); // Clear previous PornDB result when switching digests
      }
    } catch (err) {
      console.error('Failed to fetch digest detail:', err);
    }
  }, [authHeaders]);

  // When digest is selected, ensure its video is loaded
  useEffect(() => {
    if (selectedAbstractDigest?.videoId) {
      fetchVideoIfMissing(selectedAbstractDigest.videoId);
    }
  }, [selectedAbstractDigest?.videoId, fetchVideoIfMissing]);

  // Start a script-based job
  const startJob = async (jobType: string, params: Record<string, unknown> = {}) => {
    setModalLoading(true);
    try {
      const response = await fetch('/api/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ type: jobType, params }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to start job');
      }

      window.location.href = `/jobs?job=${data.id}`;
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to start job');
    } finally {
      setModalLoading(false);
      setActiveModal(null);
    }
  };

  // Get script config with dynamic options populated
  const getConfigWithOptions = (scriptId: string): ScriptConfig => {
    const config = { ...SCRIPT_CONFIGS[scriptId] };
    config.fields = config.fields.map(field => {
      // Populate creator options
      if (field.name === 'creator') {
        return {
          ...field,
          options: [
            { label: 'All Creators', value: 'all' },
            ...creators.map(c => ({
              label: `${c.name} (${c.horizontalCount}H / ${c.verticalCount}V)`,
              value: c.name,
            })),
          ],
        };
      }
      // Populate overlay source options
      if (field.name === 'overlaySource') {
        return {
          ...field,
          options: overlaySources.map(s => ({
            label: `${s.name} (${s.count} videos)`,
            value: s.name,
          })),
        };
      }
      // Populate exclusion options
      if (field.name === 'excludedDirs') {
        // For GIF compilations, only show GIF creators (not studios)
        const filteredOptions = scriptId === 'compile_gif'
          ? exclusionOptions.filter(opt => opt.type === 'creator')
          : exclusionOptions;
        return {
          ...field,
          options: filteredOptions.map(opt => ({
            label: `${opt.name} (${opt.type}${opt.videoCount > 0 ? `, ${opt.videoCount} videos` : ''})`,
            value: opt.name,
          })),
        };
      }
      // Populate video path options for GIF generation
      if (field.name === 'videoPath') {
        return {
          ...field,
          options: localVideos.map(v => {
            // Format duration as M:SS or H:MM:SS
            let durationStr = '';
            if (v.durationSeconds) {
              const hours = Math.floor(v.durationSeconds / 3600);
              const minutes = Math.floor((v.durationSeconds % 3600) / 60);
              const seconds = v.durationSeconds % 60;
              if (hours > 0) {
                durationStr = ` [${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}]`;
              } else {
                durationStr = ` [${minutes}:${String(seconds).padStart(2, '0')}]`;
              }
            }
            const quality = v.quality ? ` [${v.quality}]` : '';
            const orientation = v.orientation ? ` [${v.orientation}]` : '';
            return {
              label: `${v.directory} / ${v.filename}${durationStr}${quality}${orientation}`,
              value: v.path,
            };
          }),
        };
      }
      return field;
    });
    return config;
  };

  const loadPreview = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    setPreview(null);

    try {
      const response = await fetch('/api/compilations/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetDuration,
          orientation,
          middleOverlaySource: middleSource || undefined,
          minClipDuration,
          maxClipDuration,
          includeTags: includeTags.length > 0 ? includeTags : undefined,
          includeTagsMode: includeTags.length > 0 ? includeTagsMode : undefined,
          excludeTags: excludeTags.length > 0 ? excludeTags : undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate preview');
      }

      setPreview(data);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setPreviewLoading(false);
    }
  };

  const createCompilation = async () => {
    setCreating(true);
    try {
      const response = await fetch('/api/compilations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetDuration,
          orientation,
          middleOverlaySource: middleSource || undefined,
          minClipDuration,
          maxClipDuration,
          includeTags: includeTags.length > 0 ? includeTags : undefined,
          includeTagsMode: includeTags.length > 0 ? includeTagsMode : undefined,
          excludeTags: excludeTags.length > 0 ? excludeTags : undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create compilation');
      }

      // Redirect to jobs page to watch progress
      window.location.href = `/jobs?job=${data.jobId}`;
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Failed to create compilation');
    } finally {
      setCreating(false);
    }
  };

  // Start digest analysis
  const startDigest = async () => {
    // Determine which video to digest
    let videoIdToUse = selectedVideoId;

    // Handle video preparation based on source
    if (videoSource === 'inbox') {
      // Inbox source: Register the inbox file in the videos table
      if (!selectedInboxFile) {
        setDigestError('Please select a video from the inbox');
        return;
      }

      setPrepareLoading(true);
      setDigestError(null);
      try {
        const importRes = await fetch('/api/admin/inbox/import-to-library', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({
            filename: selectedInboxFile.filename,
            subfolder: selectedInboxFile.subfolder,
          }),
        });
        const importData = await importRes.json();
        if (!importRes.ok) {
          throw new Error(importData.error || 'Failed to register inbox file');
        }
        videoIdToUse = importData.videoId;
        setSelectedVideoId(videoIdToUse);

        // Refresh videos list to include the newly registered video
        const videosRes = await fetch('/api/videos?limit=100', { headers: authHeaders });
        const videosData = await videosRes.json();
        setVideos(videosData.data || []);
      } catch (err) {
        setDigestError(err instanceof Error ? err.message : 'Failed to prepare inbox file');
        setPrepareLoading(false);
        return;
      } finally {
        setPrepareLoading(false);
      }
    } else if (videoSource === 'library') {
      // Library source: Copy the file to inbox first, then digest
      if (!selectedLibraryVideo) {
        setDigestError('Please select a video from the library');
        return;
      }

      setPrepareLoading(true);
      setDigestError(null);
      try {
        const copyRes = await fetch('/api/admin/library/copy-to-inbox', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({ videoId: selectedLibraryVideo.id }),
        });
        const copyData = await copyRes.json();
        if (!copyRes.ok) {
          throw new Error(copyData.error || 'Failed to copy to inbox');
        }
        // Use the new video ID (the inbox copy)
        videoIdToUse = copyData.videoId;

        // Refresh videos list
        const videosRes = await fetch('/api/videos?limit=100', { headers: authHeaders });
        const videosData = await videosRes.json();
        setVideos(videosData.data || []);
      } catch (err) {
        setDigestError(err instanceof Error ? err.message : 'Failed to copy library file to inbox');
        setPrepareLoading(false);
        return;
      } finally {
        setPrepareLoading(false);
      }
    } else {
      setDigestError('Please select a video');
      return;
    }

    setDigestLoading(true);
    setDigestError(null);
    try {
      // Build config for segment pipeline v2
      const config: Record<string, unknown> = {
        frameInterval: digestFrameInterval,
        transcribe: digestTranscribe,
      };

      const response = await fetch(`/api/videos/${videoIdToUse}/digest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ config }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to start digest');
      }

      // Refresh digests list and expand the new digest to show real-time progress
      const digestsRes = await fetch(`/api/digests?videoId=${videoIdToUse}&limit=10`, { headers: authHeaders });
      const digestsData = await digestsRes.json();
      const refreshedDigests = digestsData.data || [];
      setDigests(refreshedDigests);

      // Auto-expand the new digest to show real-time analysis
      if (data.digestId) {
        setExpandedDigestId(data.digestId);
        // Find and select the new digest to open the extraction panel
        // This will auto-collapse the form via the useEffect
        const newDigest = refreshedDigests.find((d: Digest) => d.id === data.digestId);
        if (newDigest) {
          setSelectedDigestDetail(newDigest);
        }
      }
    } catch (err) {
      setDigestError(err instanceof Error ? err.message : 'Failed to start digest');
    } finally {
      setDigestLoading(false);
    }
  };

  // Reset stale digest for selected video
  const resetDigest = async () => {
    if (!selectedVideoId) return;
    setDigestLoading(true);
    setDigestError(null);
    try {
      const response = await fetch(`/api/videos/${selectedVideoId}/digest/reset`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to reset digest');
      }
      // Show success and refresh digests
      setDigestError(null);
      // Reload digests for this video
      if (selectedVideoId) {
        const digestsRes = await fetch(`/api/videos/${selectedVideoId}/digests`, { headers: authHeaders });
        const digestsData = await digestsRes.json();
        setDigests(digestsData.data || []);
      }
    } catch (err) {
      setDigestError(err instanceof Error ? err.message : 'Failed to reset digest');
    } finally {
      setDigestLoading(false);
    }
  };

  // Cancel a running digest
  const cancelDigest = async (digestId: number) => {
    const response = await fetch(`/api/digests/${digestId}/cancel`, {
      method: 'POST',
      headers: authHeaders,
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Failed to cancel digest');
    }
    // Refresh digests list
    if (selectedVideoId) {
      const digestsRes = await fetch(`/api/digests?videoId=${selectedVideoId}&limit=10`, { headers: authHeaders });
      const digestsData = await digestsRes.json();
      setDigests(digestsData.data || []);
    }
  };

  // PornDB lookup for a video
  const porndbLookup = async (videoId: number) => {
    setPorndbLoading(true);
    setPorndbResult(null);
    try {
      const res = await fetch(`/api/porndb/lookup/${videoId}`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        setPorndbResult({ matched: false, logs: [data.error || 'Lookup failed'] });
      } else {
        setPorndbResult(data);
      }
    } catch (err) {
      setPorndbResult({ matched: false, logs: [err instanceof Error ? err.message : 'Network error'] });
    } finally {
      setPorndbLoading(false);
    }
  };

  // Delete a digest
  const deleteDigest = async (digestId: number) => {
    // Collapse the digest first to prevent the detail view from fetching deleted data
    if (expandedDigestId === digestId) {
      setExpandedDigestId(null);
    }

    const response = await fetch(`/api/digests/${digestId}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Failed to delete digest');
    }
    // Optimistically remove from list immediately for smooth UX
    setDigests((prev: Digest[]) => prev.filter((d: Digest) => d.id !== digestId));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Header with inline tabs */}
      <div className="flex items-center gap-4 border-b border-gray-700 pb-2">
        <h2 className="hidden md:block text-lg font-bold text-gray-300">Fractal</h2>
        <div className="flex gap-1 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible">
          <button
            onClick={() => setMainTab('digest')}
            className={`px-3 py-1.5 text-sm rounded font-medium transition-colors whitespace-nowrap ${
              mainTab === 'digest'
                ? 'bg-purple-600 text-white'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            Digest
          </button>
          <button
            onClick={() => setMainTab('faces')}
            className={`px-3 py-1.5 text-sm rounded font-medium transition-colors whitespace-nowrap ${
              mainTab === 'faces'
                ? 'bg-purple-600 text-white'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            Faces
          </button>
          <button
            onClick={() => setMainTab('clip')}
            className={`px-3 py-1.5 text-sm rounded font-medium transition-colors whitespace-nowrap ${
              mainTab === 'clip'
                ? 'bg-purple-600 text-white'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            Clips
          </button>
          <button
            onClick={() => setMainTab('abstract')}
            className={`px-3 py-1.5 text-sm rounded font-medium transition-colors whitespace-nowrap ${
              mainTab === 'abstract'
                ? 'bg-purple-600 text-white'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            Abstract
          </button>
          <button
            onClick={() => setMainTab('create')}
            className={`px-3 py-1.5 text-sm rounded font-medium transition-colors whitespace-nowrap ${
              mainTab === 'create'
                ? 'bg-purple-600 text-white'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            Create
          </button>
          <button
            onClick={() => setMainTab('ai')}
            className={`px-3 py-1.5 text-sm rounded font-medium transition-colors whitespace-nowrap ${
              mainTab === 'ai'
                ? 'bg-purple-600 text-white'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            AI
          </button>
        </div>
      </div>

      {/* Create Tab Content */}
      {mainTab === 'create' && (
        <div className="space-y-8">
          {/* Quick Create Compilations */}
      <div className="bg-gray-800 rounded-lg p-6">
        <h3 className="text-lg font-semibold mb-2">Quick Create</h3>
        <p className="text-gray-400 text-sm mb-4">
          Choose a compilation type to start. Each type uses different layouts and video sources.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {COMPILATION_SCRIPTS.map(scriptId => {
            const config = SCRIPT_CONFIGS[scriptId];
            return (
              <button
                key={scriptId}
                onClick={() => setActiveModal(scriptId)}
                className="px-4 py-3 bg-gray-700 hover:bg-gray-600 rounded-lg font-medium transition-colors text-sm text-center"
              >
                {config.title.replace(' Compilation', '').replace('Compile ', '')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Create new compilation */}
      <div className="bg-gray-800 rounded-lg p-6">
        <h3 className="text-lg font-semibold mb-4">Create New Compilation</h3>

        {/* Basic options */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-2">
              Target Duration
            </label>
            <select
              value={targetDuration}
              onChange={(e) => setTargetDuration(parseInt(e.target.value))}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-purple-500"
            >
              {DURATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-400 mb-2">
              Orientation
            </label>
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as 'V' | 'H')}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-purple-500"
            >
              {ORIENTATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-400 mb-2">
              Middle Overlay Source <span className="text-gray-500">(optional)</span>
            </label>
            <select
              value={middleSource}
              onChange={(e) => setMiddleSource(e.target.value)}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-purple-500"
            >
              <option value="">None</option>
              {sources.map((source) => (
                <option key={source.name} value={source.name}>
                  {source.name} ({source.count} videos, {source.type})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tag Filters */}
        {tagCategories.length > 0 && (
          <div className="border-t border-gray-700 mt-4 pt-4">
            <CompilationTagFilter
              tagCategories={tagCategories}
              includeTags={includeTags}
              onIncludeTagsChange={setIncludeTags}
              includeTagsMode={includeTagsMode}
              onIncludeTagsModeChange={setIncludeTagsMode}
              excludeTags={excludeTags}
              onExcludeTagsChange={setExcludeTags}
            />
          </div>
        )}

        {/* Advanced options toggle */}
        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="text-sm text-purple-400 hover:text-purple-300 mb-4 mt-4"
        >
          {showAdvanced ? 'Hide' : 'Show'} Advanced Options
        </button>

        {/* Advanced options */}
        {showAdvanced && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 p-4 bg-gray-700/50 rounded-lg">
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-2">
                Min Clip Duration (seconds)
              </label>
              <input
                type="number"
                value={minClipDuration}
                onChange={(e) => setMinClipDuration(parseInt(e.target.value) || 15)}
                min={5}
                max={300}
                className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-2">
                Max Clip Duration (seconds)
              </label>
              <input
                type="number"
                value={maxClipDuration}
                onChange={(e) => setMaxClipDuration(parseInt(e.target.value) || 120)}
                min={15}
                max={600}
                className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-col md:flex-row gap-2 md:gap-4">
          <button
            onClick={loadPreview}
            disabled={previewLoading}
            className="px-4 py-2 bg-gray-600 hover:bg-gray-500 disabled:bg-gray-700 rounded-lg font-medium transition-colors text-sm md:text-base"
          >
            {previewLoading ? 'Loading...' : 'Preview Selection'}
          </button>

          <button
            onClick={createCompilation}
            disabled={creating}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 rounded-lg font-medium transition-colors text-sm md:text-base"
          >
            {creating ? 'Creating...' : 'Create Compilation'}
          </button>
        </div>

        {/* Preview error */}
        {previewError && (
          <div className="mt-4 p-4 bg-red-900/30 border border-red-700 rounded-lg text-red-300">
            {previewError}
          </div>
        )}

        {/* Preview results */}
        {preview && (
          <div className="mt-6 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold">Preview: {preview.clipCount} clips selected</h4>
              <div className="text-sm text-gray-400">
                <span className="mr-4">Duration: {preview.totalDurationFormatted}</span>
                <span>Est. Size: {preview.estimatedOutputSizeFormatted}</span>
              </div>
            </div>

            {/* Tag Statistics */}
            {preview.tagStats && (
              <div className="p-3 bg-purple-900/20 border border-purple-500/30 rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <svg className="w-4 h-4 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                  </svg>
                  <span className="text-sm font-medium text-purple-300">Tag Statistics</span>
                </div>
                <div className="text-xs text-gray-400 mb-2">
                  {preview.tagStats.totalVideosWithTags} of {preview.clipCount} videos have tags
                  {preview.tagStats.uniqueTagsUsed > 0 && ` ({preview.tagStats.uniqueTagsUsed} unique tags)`}
                </div>
                {preview.tagStats.topTags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {preview.tagStats.topTags.map(tag => (
                      <span
                        key={tag.id}
                        className="px-2 py-0.5 bg-purple-600/30 text-purple-300 text-xs rounded-full"
                      >
                        {tag.name} ({tag.count})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="max-h-64 overflow-y-auto space-y-2">
              {preview.clips.map((clip, index) => (
                <div
                  key={`${clip.id}-${index}`}
                  className="p-3 bg-gray-700/50 rounded-lg flex items-center justify-between text-sm"
                >
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-medium">{clip.filename}</p>
                    <p className="text-gray-400 text-xs">
                      {clip.studio} {clip.performer && `- ${clip.performer}`}
                    </p>
                  </div>
                  <div className="text-gray-400 text-xs ml-4 text-right">
                    <p>Start: {formatTime(clip.startTime)}</p>
                    <p>Duration: {clip.duration}s</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Recent compilations */}
      <div className="bg-gray-800 rounded-lg p-6">
        <h3 className="text-lg font-semibold mb-4">Recent Compilations</h3>
        {compilations.length === 0 ? (
          <p className="text-gray-400 text-center py-8">No compilations yet</p>
        ) : (
          <div className="space-y-2">
            {compilations.map((comp) => (
              <CompilationRow key={comp.id} compilation={comp} />
            ))}
          </div>
        )}
      </div>
        </div>
      )}

      {/* Digest Tab Content */}
      {mainTab === 'digest' && (
        <div className="flex flex-col md:flex-row gap-2">
          {/* Mobile Digest Selector */}
          <div className="md:hidden">
            <select
              value={selectedDigestDetail?.id || ''}
              onChange={(e) => {
                const id = parseInt(e.target.value);
                if (id) fetchDigestDetail(id);
              }}
              className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm focus:outline-none focus:border-purple-500"
            >
              <option value="">Select a digest ({digests.length})</option>
              {digests.map(d => {
                const v = videos.find(vid => vid.id === d.videoId);
                return (
                  <option key={d.id} value={d.id}>
                    {v?.filename || `Video #${d.videoId}`} ({d.status})
                  </option>
                );
              })}
            </select>
          </div>
          {/* Left Sidebar - Digest List (desktop only) */}
          <div className={`hidden md:block bg-gray-800 rounded-lg border border-gray-700 overflow-hidden transition-all flex-shrink-0 ${
            digestListSidebarCollapsed ? 'w-12' : 'w-64'
          }`}>
            {/* Sidebar Header */}
            <button
              onClick={() => setDigestListSidebarCollapsed(!digestListSidebarCollapsed)}
              className="w-full p-2 border-b border-gray-700 flex items-center gap-2 hover:bg-gray-700/50 transition-colors"
            >
              <svg
                className={`w-4 h-4 text-gray-400 transition-transform flex-shrink-0 ${digestListSidebarCollapsed ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
              {!digestListSidebarCollapsed && (
                <span className="text-xs font-medium text-gray-300">
                  Digests ({digests.length})
                </span>
              )}
            </button>

            {/* Sidebar Content */}
            {digestListSidebarCollapsed ? (
              <div className="p-2 flex flex-col items-center gap-1">
                <span className="text-xs text-purple-400 font-bold">{digests.length}</span>
                {selectedDigestDetail && (
                  <div className="w-2 h-2 bg-purple-500 rounded-full" title="Digest selected" />
                )}
              </div>
            ) : (
              <div className="max-h-[500px] overflow-y-auto">
                {digests.map(digest => {
                  const video = videos.find(v => v.id === digest.videoId);
                  const statusColors: Record<string, string> = {
                    pending: 'bg-gray-500',
                    extracting: 'bg-yellow-500',
                    analyzing: 'bg-yellow-500',
                    transcribing: 'bg-yellow-500',
                    synthesizing: 'bg-yellow-500',
                    completed: 'bg-green-500',
                    error: 'bg-red-500',
                  };
                  return (
                    <button
                      key={digest.id}
                      onClick={() => fetchDigestDetail(digest.id)}
                      className={`w-full p-2 text-left border-b border-gray-700 last:border-0 transition-colors ${
                        selectedDigestDetail?.id === digest.id
                          ? 'bg-purple-600/20 border-l-2 border-l-purple-500'
                          : 'hover:bg-gray-700/50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${statusColors[digest.status] || 'bg-gray-500'}`} />
                        <p className="text-xs text-white truncate flex-1">{video?.filename || `Video #${digest.videoId}`}</p>
                      </div>
                      <p className="text-[10px] text-gray-500 mt-0.5 ml-4">
                        {new Date(digest.completedAt || digest.createdAt).toLocaleDateString()}
                        {digest.status !== 'completed' && ` · ${digest.status}`}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Main Content */}
          <div className="flex-1 min-w-0 space-y-4">
            {/* Collapsible Video Digest Form */}
            <div className={`bg-gray-800 rounded-lg overflow-hidden transition-all duration-300 ease-in-out ${
              digestFormCollapsed
                ? 'max-h-14 border border-gray-600 hover:border-purple-500/50'
                : 'max-h-[2500px] border border-transparent'
            }`}>
              {/* Header Bar */}
              <div className="px-6 py-4 flex items-center justify-between">
                <button
                  onClick={() => setDigestFormCollapsed(!digestFormCollapsed)}
                  className="flex items-center gap-3 hover:bg-gray-700/50 rounded-lg px-2 py-1 -ml-2 transition-colors"
                >
                  <svg
                    className={`w-5 h-5 text-gray-400 transition-transform duration-300 flex-shrink-0 ${
                      digestFormCollapsed ? '' : 'rotate-180'
                    }`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                  <h3 className="text-lg font-semibold text-white">Video Digest</h3>
                  {digestFormCollapsed && (
                    <span className="text-sm text-gray-400 truncate max-w-[300px]">
                      {videoSource === 'inbox' && selectedInboxFile
                        ? `Inbox: ${selectedInboxFile.filename}`
                        : videoSource === 'library' && selectedLibraryVideo
                        ? `Library: ${selectedLibraryVideo.filename}`
                        : 'No video selected'}
                    </span>
                  )}
                </button>
                <button
                  onClick={startDigest}
                  disabled={digestLoading || prepareLoading || (videoSource === 'library' ? !selectedLibraryVideo : !selectedInboxFile)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg font-medium transition-colors"
                >
                  {prepareLoading ? 'Preparing...' : digestLoading ? 'Starting...' : 'Start Digest'}
                </button>
              </div>

              {/* Form Content - hidden via max-height when collapsed */}
              <div className={`px-6 pb-6 transition-opacity duration-200 ${
                digestFormCollapsed ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}>
                <p className="text-gray-400 text-sm mb-4">
                  Analyze a video using AI to extract tags, suggested clips, and generate promotional ad specs.
                </p>

                {/* Video Source Toggle */}
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-400 mb-2">
                  Video Source
                </label>
                <div className="flex gap-2 items-center">
                  <button
                    onClick={() => {
                      setVideoSource('inbox');
                      setSelectedVideoId(null);
                      setSelectedLibraryVideo(null);
                    }}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                      videoSource === 'inbox'
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    Inbox
                  </button>
                  <button
                    onClick={() => {
                      setVideoSource('library');
                      setSelectedInboxFile(null);
                    }}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                      videoSource === 'library'
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    Library
                  </button>
                  <span className="text-xs text-gray-500 ml-2">
                    {videoSource === 'library' ? '(will copy to inbox for processing)' : '(primary processing location)'}
                  </span>
                </div>
              </div>

              {/* Library Source - Visual Thumbnail Selector */}
              {videoSource === 'library' && (
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-400 mb-2">
                    Select from Library
                  </label>
                  <LibraryVideoSelector
                    onSelect={(video) => {
                      setSelectedLibraryVideo(video);
                      setSelectedVideoId(video.id);
                    }}
                    selectedVideoId={selectedLibraryVideo?.id}
                  />
                  {/* Selected library video info */}
                  {selectedLibraryVideo && (
                    <div className="mt-4 p-3 bg-blue-900/30 border border-blue-500/50 rounded-lg">
                      <div className="flex items-center gap-2">
                        <svg className="w-5 h-5 text-blue-400" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                        <p className="font-medium text-white">{selectedLibraryVideo.filename}</p>
                      </div>
                      <p className="text-sm text-gray-400 mt-1">
                        {selectedLibraryVideo.studio && `${selectedLibraryVideo.studio} · `}
                        {selectedLibraryVideo.performer && `${selectedLibraryVideo.performer} · `}
                        {selectedLibraryVideo.durationSeconds ? `${formatDuration(selectedLibraryVideo.durationSeconds)} · ` : ''}
                        {selectedLibraryVideo.quality || 'Unknown quality'}
                        {selectedLibraryVideo.orientation && ` · ${selectedLibraryVideo.orientation === 'V' ? 'Vertical' : 'Horizontal'}`}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        Will be copied to inbox for processing
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Inbox Source - Visual Thumbnail Selector */}
              {videoSource === 'inbox' && (
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-400 mb-2">
                    Select from Inbox
                  </label>
                  <InboxVideoSelector
                    onSelect={(file) => setSelectedInboxFile(file)}
                    selectedFilename={selectedInboxFile?.filename}
                  />
                  {/* Selected inbox file info */}
                  {selectedInboxFile && (
                    <div className="mt-4 p-3 bg-purple-900/30 border border-purple-500/50 rounded-lg">
                      <div className="flex items-center gap-2">
                        <svg className="w-5 h-5 text-purple-400" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                        <p className="font-medium text-white">{selectedInboxFile.filename}</p>
                      </div>
                      <p className="text-sm text-gray-400 mt-1">
                        {formatDuration(selectedInboxFile.duration)} · {selectedInboxFile.quality} · {selectedInboxFile.orientation === 'V' ? 'Vertical' : 'Horizontal'}
                        {selectedInboxFile.subfolder && <span className="text-purple-400"> · from {selectedInboxFile.subfolder}</span>}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        Ready for digest processing
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Configuration */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-2">
                    Tag Interval (seconds)
                  </label>
                  <input
                    type="number"
                    value={digestFrameInterval}
                    onChange={(e) => setDigestFrameInterval(parseInt(e.target.value) || 3)}
                    min={1}
                    max={30}
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-purple-500"
                  />
                  <p className="text-xs text-gray-500 mt-1">JoyTag analysis interval (3s recommended for accuracy)</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-400 mb-2">
                    Audio Transcription
                  </label>
                  <button
                    onClick={() => setDigestTranscribe(!digestTranscribe)}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                      digestTranscribe
                        ? 'bg-green-600 hover:bg-green-700'
                        : 'bg-gray-600 hover:bg-gray-500'
                    }`}
                  >
                    {digestTranscribe ? 'Enabled' : 'Disabled'}
                  </button>
                  <p className="text-xs text-gray-500 mt-1">Use Whisper to transcribe audio for dialogue analysis</p>
                </div>
              </div>

              {/* Pipeline Info */}
              <div className="mb-4 p-4 bg-gray-700/50 rounded-lg border border-gray-600">
                <div className="flex items-center gap-3 mb-2">
                  <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <span className="font-medium text-white">Segment Pipeline v2</span>
                </div>
                <div className="text-xs text-gray-400 space-y-1">
                  <p><span className="text-blue-400">1. Scene Detection</span> — TransNetV2 detects scene boundaries</p>
                  <p><span className="text-blue-400">2. JoyTag Analysis</span> — Visual tagging every 3 seconds</p>
                  <p><span className="text-blue-400">3. Face Detection</span> — Performer tracking with InsightFace</p>
                  <p><span className="text-blue-400">4. Whisper Transcription</span> — Audio transcription for vocal moments</p>
                  <p><span className="text-blue-400">5. Segment Generation</span> — Creates scenes, tag changes, vocal moments</p>
                  <p><span className="text-blue-400">6. Auto-Sequence</span> — Builds clip sequence with smart scoring</p>
                </div>
              </div>

        {/* Advanced Settings (collapsed by default) */}
        <details className="mb-4">
          <summary className="flex items-center gap-2 text-sm text-purple-400 hover:text-purple-300 transition-colors cursor-pointer">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Advanced Settings
          </summary>
          <div className="mt-3 p-3 bg-gray-700/50 rounded-lg space-y-3 text-xs">
            <p className="text-gray-400">
              The segment pipeline uses optimized settings. Advanced configuration coming soon.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-gray-400">Min Segment Duration</label>
                <div className="text-white font-medium">5 seconds</div>
              </div>
              <div>
                <label className="text-gray-400">Target Compilation</label>
                <div className="text-white font-medium">3 minutes</div>
              </div>
              <div>
                <label className="text-gray-400">Scoring Weights</label>
                <div className="text-gray-300">Eye contact +35, Climax +50, Position change +30</div>
              </div>
            </div>
          </div>
        </details>

        {/* Error display */}
        {digestError && (
          <div className="mb-4 p-4 bg-red-900/30 border border-red-700 rounded-lg text-red-300">
            <div className="flex items-center justify-between">
              <span>{digestError}</span>
              {digestError.toLowerCase().includes('already in progress') && (
                <button
                  onClick={resetDigest}
                  disabled={digestLoading}
                  className="ml-4 px-3 py-1 bg-yellow-600 hover:bg-yellow-700 disabled:bg-gray-600 rounded text-sm font-medium text-white transition-colors"
                >
                  Reset Stale Digest
                </button>
              )}
            </div>
          </div>
        )}

              </div>
            </div>

            {/* Selected Digest Detail View */}
            {selectedDigestDetail ? (
              <div className="bg-gray-800 rounded-lg p-4">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h4 className="font-semibold text-white">
                      {videos.find(v => v.id === selectedDigestDetail.videoId)?.filename || `Video #${selectedDigestDetail.videoId}`}
                    </h4>
                    <p className="text-xs text-gray-400">
                      Status: <span className={`font-medium ${selectedDigestDetail.status === 'completed' ? 'text-green-400' : selectedDigestDetail.status === 'error' ? 'text-red-400' : 'text-yellow-400'}`}>{selectedDigestDetail.status}</span>
                      {' · '}Created: {new Date(selectedDigestDetail.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => porndbLookup(selectedDigestDetail.videoId)}
                      disabled={porndbLoading}
                      className="px-3 py-1 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 rounded text-sm font-medium transition-colors"
                    >
                      {porndbLoading ? 'Looking up...' : 'PornDB Lookup'}
                    </button>
                    {['pending', 'scene_detection', 'extracting', 'analyzing', 'face_detection', 'transcribing', 'segmenting', 'synthesizing'].includes(selectedDigestDetail.status) && (
                      <button
                        onClick={() => cancelDigest(selectedDigestDetail.id)}
                        className="px-3 py-1 bg-yellow-600 hover:bg-yellow-700 rounded text-sm font-medium transition-colors"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      onClick={() => {
                        deleteDigest(selectedDigestDetail.id);
                        setSelectedDigestDetail(null);
                      }}
                      className="px-3 py-1 bg-red-600 hover:bg-red-700 rounded text-sm font-medium transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* PornDB Lookup Result */}
                {porndbResult && (
                  <div className={`mb-4 p-3 rounded-lg text-sm ${porndbResult.matched ? 'bg-purple-900/30 border border-purple-700' : 'bg-gray-700/50 border border-gray-600'}`}>
                    {porndbResult.matched ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-purple-400 font-medium">PornDB Match</span>
                          <span className="text-gray-400">({Math.round((porndbResult.confidence || 0) * 100)}% confidence)</span>
                        </div>
                        {porndbResult.siteName && (
                          <p className="text-gray-300">Studio: <span className="text-white">{porndbResult.siteName}</span></p>
                        )}
                        {porndbResult.performers && porndbResult.performers.length > 0 && (
                          <p className="text-gray-300">Performers: <span className="text-white">{porndbResult.performers.join(', ')}</span></p>
                        )}
                      </div>
                    ) : (
                      <p className="text-gray-400">No PornDB match found</p>
                    )}
                    {porndbResult.logs && porndbResult.logs.length > 0 && (
                      <details className="mt-2">
                        <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-400">Lookup logs</summary>
                        <pre className="mt-1 text-xs text-gray-500 whitespace-pre-wrap">{porndbResult.logs.join('\n')}</pre>
                      </details>
                    )}
                  </div>
                )}

                <DigestDetailView
                  digestId={selectedDigestDetail.id}
                  videoId={selectedDigestDetail.videoId}
                  videoDuration={videos.find(v => v.id === selectedDigestDetail.videoId)?.durationSeconds || 0}
                  status={selectedDigestDetail.status}
                  transcript={selectedDigestDetail.transcript}
                  authHeaders={authHeaders}
                />
              </div>
            ) : (
              <div className="bg-gray-800 rounded-lg p-8 text-center text-gray-500">
                <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                </svg>
                <p className="text-sm">Select a digest from the sidebar to view details</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Abstract Tab Content */}
      {mainTab === 'abstract' && (
        <div>
          {completedDigests.length === 0 ? (
            <div className="bg-gray-800 rounded-lg p-8 text-center text-gray-400">
              <p>No completed digests yet. Run a digest analysis on the Digest tab first.</p>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row gap-2">
              {/* Mobile Digest Selector */}
              <div className="md:hidden">
                <select
                  value={selectedAbstractDigest?.id || ''}
                  onChange={(e) => {
                    const id = parseInt(e.target.value);
                    const d = completedDigests.find(dig => dig.id === id);
                    if (d) setSelectedAbstractDigest(d);
                  }}
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                >
                  <option value="">Select a digest ({completedDigests.length})</option>
                  {completedDigests.map(d => {
                    const v = videos.find(vid => vid.id === d.videoId);
                    return (
                      <option key={d.id} value={d.id}>
                        {v?.filename || `Video #${d.videoId}`}
                      </option>
                    );
                  })}
                </select>
              </div>
              {/* Collapsible Digest List Sidebar (desktop only) */}
              <div className={`hidden md:block bg-gray-800 rounded-lg border border-gray-700 overflow-hidden transition-all flex-shrink-0 ${
                digestSidebarCollapsed ? 'w-12' : 'w-64'
              }`}>
                {/* Sidebar Header */}
                <button
                  onClick={() => setDigestSidebarCollapsed(!digestSidebarCollapsed)}
                  className="w-full p-2 border-b border-gray-700 flex items-center gap-2 hover:bg-gray-700/50 transition-colors"
                >
                  <svg
                    className={`w-4 h-4 text-gray-400 transition-transform flex-shrink-0 ${digestSidebarCollapsed ? 'rotate-180' : ''}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                  </svg>
                  {!digestSidebarCollapsed && (
                    <span className="text-xs font-medium text-gray-300">
                      Digests ({completedDigests.length})
                    </span>
                  )}
                </button>

                {/* Sidebar Content */}
                {digestSidebarCollapsed ? (
                  <div className="p-2 flex flex-col items-center gap-1">
                    <span className="text-xs text-purple-400 font-bold">{completedDigests.length}</span>
                    {selectedAbstractDigest && (
                      <div className="w-2 h-2 bg-purple-500 rounded-full" title="Digest selected" />
                    )}
                  </div>
                ) : (
                  <div className="max-h-[500px] overflow-y-auto">
                    {completedDigests.map(digest => {
                      const video = videos.find(v => v.id === digest.videoId);
                      return (
                        <button
                          key={digest.id}
                          onClick={() => setSelectedAbstractDigest(digest)}
                          className={`w-full p-2 text-left border-b border-gray-700 last:border-0 transition-colors ${
                            selectedAbstractDigest?.id === digest.id
                              ? 'bg-purple-600/20 border-l-2 border-l-purple-500'
                              : 'hover:bg-gray-700/50'
                          }`}
                        >
                          <p className="text-xs text-white truncate">{video?.filename || `Video #${digest.videoId}`}</p>
                          <p className="text-[10px] text-gray-500 mt-0.5">
                            {new Date(digest.completedAt || digest.createdAt).toLocaleDateString()}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Main Content - AbstractView */}
              <div className="flex-1 min-w-0">
                {selectedAbstractDigest ? (
                  <AbstractView
                    digest={selectedAbstractDigest}
                    video={(() => {
                      const found = videos.find(v => v.id === selectedAbstractDigest.videoId);
                      if (found) {
                        return { ...found, durationSeconds: found.durationSeconds ?? undefined };
                      }
                      return { id: selectedAbstractDigest.videoId, filename: `Video #${selectedAbstractDigest.videoId}`, path: '' };
                    })()}
                    authHeaders={authHeaders}
                    onGenerate={() => setGenerating(true)}
                    generating={generating}
                  />
                ) : (
                  <div className="bg-gray-800 rounded-lg p-8 text-center text-gray-500">
                    <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                    </svg>
                    <p className="text-sm">Select a digest from the sidebar</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Clip Tab Content */}
      {mainTab === 'clip' && (
        <div>
          {completedDigests.length === 0 ? (
            <div className="bg-gray-800 rounded-lg p-8 text-center text-gray-400">
              <p>No completed digests yet. Run a digest analysis on the Digest tab first.</p>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row gap-2">
              {/* Mobile Digest Selector */}
              <div className="md:hidden">
                <select
                  value={selectedClipsDigest?.id || ''}
                  onChange={(e) => {
                    const id = parseInt(e.target.value);
                    const d = completedDigests.find(dig => dig.id === id);
                    if (d) setSelectedClipsDigest(d);
                  }}
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                >
                  <option value="">Select a digest ({completedDigests.length})</option>
                  {completedDigests.map(d => {
                    const v = videos.find(vid => vid.id === d.videoId);
                    return (
                      <option key={d.id} value={d.id}>
                        {v?.filename || `Video #${d.videoId}`}
                      </option>
                    );
                  })}
                </select>
              </div>
              {/* Collapsible Digest List Sidebar (desktop only) */}
              <div className={`hidden md:block bg-gray-800 rounded-lg border border-gray-700 overflow-hidden transition-all flex-shrink-0 ${
                clipsSidebarCollapsed ? 'w-12' : 'w-64'
              }`}>
                {/* Sidebar Header */}
                <button
                  onClick={() => setClipsSidebarCollapsed(!clipsSidebarCollapsed)}
                  className="w-full p-2 border-b border-gray-700 flex items-center gap-2 hover:bg-gray-700/50 transition-colors"
                >
                  <svg
                    className={`w-4 h-4 text-gray-400 transition-transform flex-shrink-0 ${clipsSidebarCollapsed ? 'rotate-180' : ''}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                  </svg>
                  {!clipsSidebarCollapsed && (
                    <span className="text-xs font-medium text-gray-300">
                      Digests ({completedDigests.length})
                    </span>
                  )}
                </button>

                {/* Sidebar Content */}
                {clipsSidebarCollapsed ? (
                  <div className="p-2 flex flex-col items-center gap-1">
                    <span className="text-xs text-cyan-400 font-bold">{completedDigests.length}</span>
                    {selectedClipsDigest && (
                      <div className="w-2 h-2 bg-cyan-500 rounded-full" title="Digest selected" />
                    )}
                  </div>
                ) : (
                  <div className="max-h-[500px] overflow-y-auto">
                    {completedDigests.map(digest => {
                      const video = videos.find(v => v.id === digest.videoId);
                      return (
                        <button
                          key={digest.id}
                          onClick={() => setSelectedClipsDigest(digest)}
                          className={`w-full p-2 text-left border-b border-gray-700 last:border-0 transition-colors ${
                            selectedClipsDigest?.id === digest.id
                              ? 'bg-cyan-600/20 border-l-2 border-l-cyan-500'
                              : 'hover:bg-gray-700/50'
                          }`}
                        >
                          <p className="text-xs text-white truncate">{video?.filename || `Video #${digest.videoId}`}</p>
                          <p className="text-[10px] text-gray-500 mt-0.5">
                            {new Date(digest.completedAt || digest.createdAt).toLocaleDateString()}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Main Content - ClipPanel */}
              <div className="flex-1 min-w-0">
                {selectedClipsDigest ? (
                  <ClipPanel
                    digestId={selectedClipsDigest.id}
                    videoId={selectedClipsDigest.videoId}
                    video={(() => {
                      const found = videos.find(v => v.id === selectedClipsDigest.videoId);
                      if (found) {
                        return { id: found.id, filename: found.filename, path: found.path, studio: found.studio, performer: found.performer };
                      }
                      return { id: selectedClipsDigest.videoId, filename: `Video #${selectedClipsDigest.videoId}`, path: '' };
                    })()}
                    authHeaders={authHeaders}
                  />
                ) : (
                  <div className="bg-gray-800 rounded-lg p-8 text-center text-gray-500">
                    <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    <p className="text-sm">Select a digest from the sidebar</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Faces Tab Content */}
      {mainTab === 'faces' && (
        <div className="space-y-4">
          {/* Sub-tabs for Faces section */}
          <div className="flex gap-2 border-b border-gray-700 pb-2 overflow-x-auto scrollbar-hide">
            <button
              onClick={() => setFacesSubTab('faces')}
              className={`px-3 py-1.5 text-sm rounded-t font-medium transition-colors ${
                facesSubTab === 'faces'
                  ? 'bg-gray-700 text-white border-b-2 border-purple-500'
                  : 'text-gray-400 hover:text-white hover:bg-gray-800'
              }`}
            >
              Face Management
            </button>
            <button
              onClick={() => setFacesSubTab('discrepancies')}
              className={`px-3 py-1.5 text-sm rounded-t font-medium transition-colors ${
                facesSubTab === 'discrepancies'
                  ? 'bg-gray-700 text-white border-b-2 border-amber-500'
                  : 'text-gray-400 hover:text-white hover:bg-gray-800'
              }`}
            >
              Discrepancies
            </button>
          </div>

          {/* Sub-tab content */}
          {facesSubTab === 'faces' && <FacesView authHeaders={authHeaders} />}
          {facesSubTab === 'discrepancies' && <PerformerDiscrepancies authHeaders={authHeaders} />}
        </div>
      )}

      {/* AI Tab Content */}
      {mainTab === 'ai' && (
        <OllamaModels authHeaders={authHeaders} />
      )}

      {/* Script Modal */}
      {activeModal && (
        <ScriptModal
          config={getConfigWithOptions(activeModal)}
          isOpen={true}
          onClose={() => setActiveModal(null)}
          onSubmit={startJob}
          loading={modalLoading}
        />
      )}
    </div>
  );
}

function CompilationRow({ compilation }: { compilation: Compilation }) {
  const date = new Date(compilation.createdAt).toLocaleString();
  const duration = compilation.durationSeconds
    ? formatDuration(compilation.durationSeconds)
    : '--';

  const clipCount = compilation.videoIds?.length || 0;
  const settings = compilation.settings as { orientation?: string } | null;

  return (
    <div className="p-3 md:p-4 bg-gray-700/50 rounded-lg hover:bg-gray-700 transition-colors">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-sm md:text-base truncate">{compilation.filename}</p>
          <p className="text-xs md:text-sm text-gray-400">
            {date} · {duration} · {clipCount} clips
            {settings?.orientation && ` · ${settings.orientation === 'V' ? 'Vertical' : 'Horizontal'}`}
          </p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          {compilation.path && (
            <a
              href={`/videos${compilation.path.replace('/media/bunker-admin/Internal/plex/xxx', '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1 bg-purple-600/20 text-purple-400 rounded text-sm hover:bg-purple-600/30"
            >
              Watch
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}h ${m}m`;
  }
  return `${m}m ${s}s`;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// Legacy DigestRow component removed - functionality moved to DigestDetailView
