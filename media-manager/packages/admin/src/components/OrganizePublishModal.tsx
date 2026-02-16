import { useEffect, useState, useCallback } from 'react';
import { useOrganizePublish } from '../contexts/OrganizePublishContext';

interface ClipPreview {
  id: number;
  clipPath: string;
  duration: number;
  clipType: string;
  filename?: string;
  folderName?: string;
}

interface ScenePreview {
  filename: string;
  path: string;
  duration: number;
  folderName: string;
}

interface PreviewData {
  clips: {
    curated: ClipPreview[];
    quickies: ClipPreview[];
    videos: ClipPreview[];
  };
  scenes: {
    quickies: ScenePreview[];
    videos: ScenePreview[];
  };
  inboxHighlights: Array<{ filename: string; path: string; size: number }>;
  inboxVideos: Array<{ filename: string; path: string; size: number }>;
  totals: {
    clipsToPublish: number;
    scenesToPublish: number;
    inboxHighlightsCount: number;
    videosToPublish: number;
    curatedCount: number;
    quickiesCount: number;
    videosCount: number;
  };
  skipped?: {
    clips: number;
    scenes: number;
    videos: number;
    total: number;
  };
  tooShort?: {
    clips: number;
    scenes: number;
    videos: number;
    total: number;
  };
}

interface OrganizePublishOptions {
  runOrganize: boolean;
  publishClips: boolean;
  publishScenes: boolean;
  publishVideos: boolean;
  runScansAfter: boolean;
  destructive: boolean;
  includePreviouslyPublished: boolean;
  excludeShortVideos: boolean;
  deleteShortVideos: boolean;
}

interface OrganizePublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: () => void;
}

type Phase = 'preview' | 'running' | 'complete';

export function OrganizePublishModal({ isOpen, onClose, onComplete }: OrganizePublishModalProps) {
  // Context for running/complete state (persists across navigation)
  const organizePublish = useOrganizePublish();

  // Local state for preview phase only
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [options, setOptions] = useState<OrganizePublishOptions>({
    runOrganize: true,
    publishClips: true,
    publishScenes: true,
    publishVideos: true,
    runScansAfter: true,
    destructive: false,
    includePreviouslyPublished: false,
    excludeShortVideos: true,
    deleteShortVideos: false,
  });

  // Determine effective phase: use context phase if running/complete, otherwise 'preview'
  const phase: Phase = organizePublish.phase === 'idle' ? 'preview' : organizePublish.phase;
  const currentPhase = organizePublish.currentPhase;
  const phaseMessage = organizePublish.phaseMessage;
  const progress = organizePublish.progress;
  const results = organizePublish.results;
  const fileResults = organizePublish.fileResults;

  const fetchPreview = useCallback(async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const params = new URLSearchParams();
      if (options.includePreviouslyPublished) {
        params.set('includePreviouslyPublished', 'true');
      }
      if (options.excludeShortVideos) {
        params.set('excludeShortVideos', 'true');
      }
      const url = `/api/admin/inbox/organize-publish-preview${params.toString() ? `?${params}` : ''}`;
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      if (!response.ok) {
        throw new Error('Failed to fetch preview');
      }
      const data = await response.json();
      setPreview(data);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setPreviewLoading(false);
    }
  }, [options.includePreviouslyPublished, options.excludeShortVideos]);

  // Fetch preview on open or when includePreviouslyPublished changes
  useEffect(() => {
    if (isOpen && phase === 'preview') {
      fetchPreview();
    }
  }, [isOpen, fetchPreview]);

  // Reset preview state when closed (context state persists for sidebar indicator)
  useEffect(() => {
    if (!isOpen) {
      setPreview(null);
      setPreviewError(null);
    }
  }, [isOpen]);

  const handleStart = useCallback(async () => {
    // Start job via context (handles SSE and state management)
    await organizePublish.startJob(options);
  }, [options, organizePublish]);

  const handleClose = () => {
    if (phase === 'complete') {
      organizePublish.clearState();
      onComplete();
    }
    onClose();
  };

  const handleDismiss = () => {
    // Close modal but keep job running in background
    onClose();
  };

  if (!isOpen) return null;

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-gray-800 p-4 md:p-6 w-full h-full md:h-auto md:rounded-lg md:max-w-2xl md:mx-4 md:max-h-[85vh] flex flex-col overflow-y-auto">
        <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
          <svg className="w-6 h-6 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          Organize & Publish
        </h3>

        {/* Preview Phase */}
        {phase === 'preview' && (
          <>
            {previewLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
                <span className="ml-3 text-gray-400">Loading preview...</span>
              </div>
            ) : previewError ? (
              <div className="text-red-400 py-4">
                Error: {previewError}
                <button
                  onClick={fetchPreview}
                  className="ml-4 text-purple-400 hover:text-purple-300"
                >
                  Retry
                </button>
              </div>
            ) : preview ? (
              <div className="flex-1 overflow-y-auto space-y-4">
                {/* Summary cards */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-purple-500/20 rounded-lg p-3 text-center">
                    <div className="text-2xl font-bold text-purple-400">{preview.totals.curatedCount}</div>
                    <div className="text-xs text-purple-400/80">To Curated</div>
                    <div className="text-xs text-gray-500">Highlights</div>
                  </div>
                  <div className="bg-blue-500/20 rounded-lg p-3 text-center">
                    <div className="text-2xl font-bold text-blue-400">{preview.totals.quickiesCount}</div>
                    <div className="text-xs text-blue-400/80">To Quickies</div>
                    <div className="text-xs text-gray-500">Clips ≤60s</div>
                  </div>
                  <div className="bg-green-500/20 rounded-lg p-3 text-center">
                    <div className="text-2xl font-bold text-green-400">{preview.totals.videosCount}</div>
                    <div className="text-xs text-green-400/80">To Videos</div>
                    <div className="text-xs text-gray-500">Other clips + inbox</div>
                  </div>
                </div>

                {/* Clip files preview */}
                {preview.totals.clipsToPublish > 0 && (
                  <div className="bg-gray-700/50 rounded-lg p-3">
                    <h4 className="font-medium mb-2 flex items-center gap-2">
                      <span className="text-purple-400">Clip Files</span>
                      <span className="text-gray-500 text-sm">({preview.totals.clipsToPublish} total)</span>
                    </h4>
                    <div className="space-y-1 text-sm max-h-32 overflow-y-auto">
                      {preview.clips.curated.slice(0, 5).map((clip, idx) => (
                        <div key={`cc-${idx}`} className="flex items-center gap-2 text-gray-400">
                          <span className="text-purple-400 text-xs">→ curated</span>
                          <span className="truncate">{clip.filename || clip.clipPath?.split('/').pop()}</span>
                          <span className="text-gray-500">[{clip.clipType}]</span>
                        </div>
                      ))}
                      {preview.clips.quickies.slice(0, 5).map((clip, idx) => (
                        <div key={`cq-${idx}`} className="flex items-center gap-2 text-gray-400">
                          <span className="text-blue-400 text-xs">→ quickies</span>
                          <span className="truncate">{clip.filename || clip.clipPath?.split('/').pop()}</span>
                          <span className="text-gray-500">[{Math.round(clip.duration)}s]</span>
                        </div>
                      ))}
                      {preview.clips.videos.slice(0, 5).map((clip, idx) => (
                        <div key={`cv-${idx}`} className="flex items-center gap-2 text-gray-400">
                          <span className="text-green-400 text-xs">→ videos</span>
                          <span className="truncate">{clip.filename || clip.clipPath?.split('/').pop()}</span>
                          <span className="text-gray-500">[{Math.floor(clip.duration / 60)}m{Math.round(clip.duration % 60)}s]</span>
                        </div>
                      ))}
                      {preview.totals.clipsToPublish > 15 && (
                        <div className="text-gray-500 italic">
                          ... and {preview.totals.clipsToPublish - 15} more clips
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Scene files preview */}
                {preview.totals.scenesToPublish > 0 && (
                  <div className="bg-gray-700/50 rounded-lg p-3">
                    <h4 className="font-medium mb-2 flex items-center gap-2">
                      <span className="text-orange-400">Scene Files</span>
                      <span className="text-gray-500 text-sm">({preview.totals.scenesToPublish} total)</span>
                    </h4>
                    <div className="space-y-1 text-sm max-h-32 overflow-y-auto">
                      {preview.scenes.quickies.slice(0, 3).map((scene, idx) => (
                        <div key={`sq-${idx}`} className="flex items-center gap-2 text-gray-400">
                          <span className="text-blue-400 text-xs">→ quickies</span>
                          <span className="truncate">{scene.filename}</span>
                          <span className="text-gray-500">[{Math.round(scene.duration)}s]</span>
                        </div>
                      ))}
                      {preview.scenes.videos.slice(0, 3).map((scene, idx) => (
                        <div key={`sv-${idx}`} className="flex items-center gap-2 text-gray-400">
                          <span className="text-green-400 text-xs">→ videos</span>
                          <span className="truncate">{scene.filename}</span>
                          <span className="text-gray-500">[{Math.floor(scene.duration / 60)}m{Math.round(scene.duration % 60)}s]</span>
                        </div>
                      ))}
                      {preview.totals.scenesToPublish > 6 && (
                        <div className="text-gray-500 italic">
                          ... and {preview.totals.scenesToPublish - 6} more scenes
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Inbox highlights preview - these go to curated */}
                {preview.inboxHighlights && preview.inboxHighlights.length > 0 && (
                  <div className="bg-gray-700/50 rounded-lg p-3">
                    <h4 className="font-medium mb-2 flex items-center gap-2">
                      <span className="text-purple-400">Highlights</span>
                      <span className="text-gray-500 text-sm">({preview.inboxHighlights.length} files)</span>
                    </h4>
                    <div className="space-y-1 text-sm max-h-32 overflow-y-auto">
                      {preview.inboxHighlights.slice(0, 3).map((video, idx) => (
                        <div key={`ih-${idx}`} className="flex items-center gap-2 text-gray-400">
                          <span className="text-purple-400 text-xs">→ curated</span>
                          <span className="truncate flex-1">{video.filename}</span>
                          <span className="text-gray-500">{formatBytes(video.size)}</span>
                        </div>
                      ))}
                      {preview.inboxHighlights.length > 3 && (
                        <div className="text-gray-500 italic">
                          ... and {preview.inboxHighlights.length - 3} more highlights
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Inbox videos preview */}
                {preview.inboxVideos.length > 0 && (
                  <div className="bg-gray-700/50 rounded-lg p-3">
                    <h4 className="font-medium mb-2 flex items-center gap-2">
                      <span className="text-green-400">Original Videos</span>
                      <span className="text-yellow-500 text-xs">(will be locked)</span>
                      <span className="text-gray-500 text-sm">({preview.inboxVideos.length} files)</span>
                    </h4>
                    <div className="space-y-1 text-sm max-h-32 overflow-y-auto">
                      {preview.inboxVideos.slice(0, 5).map((video, idx) => (
                        <div key={`iv-${idx}`} className="flex items-center gap-2 text-gray-400">
                          <span className="text-green-400 text-xs">→ videos</span>
                          <span className="truncate flex-1">{video.filename}</span>
                          <span className="text-gray-500">{formatBytes(video.size)}</span>
                        </div>
                      ))}
                      {preview.inboxVideos.length > 5 && (
                        <div className="text-gray-500 italic">
                          ... and {preview.inboxVideos.length - 5} more files
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Skipped files notice */}
                {preview.skipped && preview.skipped.total > 0 && !options.includePreviouslyPublished && (
                  <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3">
                    <div className="flex items-center gap-2 text-yellow-400">
                      <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      <span className="text-sm font-medium">
                        {preview.skipped.total} files skipped (previously published)
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1 ml-7">
                      {preview.skipped.clips > 0 && `${preview.skipped.clips} clips`}
                      {preview.skipped.clips > 0 && preview.skipped.scenes > 0 && ', '}
                      {preview.skipped.scenes > 0 && `${preview.skipped.scenes} scenes`}
                      {(preview.skipped.clips > 0 || preview.skipped.scenes > 0) && preview.skipped.videos > 0 && ', '}
                      {preview.skipped.videos > 0 && `${preview.skipped.videos} videos`}
                    </p>
                  </div>
                )}

                {/* Too short files notice */}
                {preview.tooShort && preview.tooShort.total > 0 && options.excludeShortVideos && (
                  <div className={`${options.deleteShortVideos ? 'bg-red-500/10 border-red-500/30' : 'bg-orange-500/10 border-orange-500/30'} border rounded-lg p-3`}>
                    <div className={`flex items-center gap-2 ${options.deleteShortVideos ? 'text-red-400' : 'text-orange-400'}`}>
                      <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span className="text-sm font-medium">
                        {preview.tooShort.total} files {options.deleteShortVideos ? 'will be deleted' : 'excluded'} (under 15s)
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1 ml-7">
                      {preview.tooShort.clips > 0 && `${preview.tooShort.clips} clips`}
                      {preview.tooShort.clips > 0 && preview.tooShort.scenes > 0 && ', '}
                      {preview.tooShort.scenes > 0 && `${preview.tooShort.scenes} scenes`}
                      {(preview.tooShort.clips > 0 || preview.tooShort.scenes > 0) && preview.tooShort.videos > 0 && ', '}
                      {preview.tooShort.videos > 0 && `${preview.tooShort.videos} videos`}
                    </p>
                  </div>
                )}

                {/* Options */}
                <div className="bg-gray-700/50 rounded-lg p-3 space-y-2">
                  <h4 className="font-medium mb-2">Options</h4>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.includePreviouslyPublished}
                      onChange={e => setOptions(prev => ({ ...prev, includePreviouslyPublished: e.target.checked }))}
                      className="rounded bg-gray-600 border-gray-500 text-yellow-500 focus:ring-yellow-500"
                    />
                    <div className="flex flex-col">
                      <span className="text-sm">Include previously published files</span>
                      <span className="text-xs text-gray-500">
                        Re-process files that have been published before
                      </span>
                    </div>
                  </label>
                  <div className="border-t border-gray-600 my-2" />
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.runOrganize}
                      onChange={e => setOptions(prev => ({ ...prev, runOrganize: e.target.checked }))}
                      className="rounded bg-gray-600 border-gray-500 text-purple-500 focus:ring-purple-500"
                    />
                    <span className="text-sm">Run organize script first</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.publishClips}
                      onChange={e => setOptions(prev => ({ ...prev, publishClips: e.target.checked }))}
                      className="rounded bg-gray-600 border-gray-500 text-purple-500 focus:ring-purple-500"
                    />
                    <span className="text-sm">Publish digest clips ({preview.totals.clipsToPublish})</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.publishScenes}
                      onChange={e => setOptions(prev => ({ ...prev, publishScenes: e.target.checked }))}
                      className="rounded bg-gray-600 border-gray-500 text-purple-500 focus:ring-purple-500"
                    />
                    <span className="text-sm">Publish scene files ({preview.totals.scenesToPublish})</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.publishVideos}
                      onChange={e => setOptions(prev => ({ ...prev, publishVideos: e.target.checked }))}
                      className="rounded bg-gray-600 border-gray-500 text-purple-500 focus:ring-purple-500"
                    />
                    <span className="text-sm">
                      Publish inbox files ({(preview.inboxHighlights?.length || 0) + preview.inboxVideos.length})
                      {(preview.inboxHighlights?.length || 0) > 0 && (
                        <span className="text-purple-400 ml-1">
                          ({preview.inboxHighlights?.length} highlights → curated)
                        </span>
                      )}
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.runScansAfter}
                      onChange={e => setOptions(prev => ({ ...prev, runScansAfter: e.target.checked }))}
                      className="rounded bg-gray-600 border-gray-500 text-purple-500 focus:ring-purple-500"
                    />
                    <span className="text-sm">Run library & public scans after</span>
                  </label>
                  <div className="border-t border-gray-600 my-2" />
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.destructive}
                      onChange={e => setOptions(prev => ({ ...prev, destructive: e.target.checked }))}
                      className="rounded bg-gray-600 border-gray-500 text-red-500 focus:ring-red-500"
                    />
                    <div className="flex flex-col">
                      <span className="text-sm text-red-400">Delete originals after publish</span>
                      <span className="text-xs text-gray-500">
                        {options.destructive
                          ? 'Files will be moved (removed from inbox)'
                          : 'Files will be copied (originals stay in inbox)'}
                      </span>
                    </div>
                  </label>
                  <div className="border-t border-gray-600 my-2" />
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.excludeShortVideos}
                      onChange={e => setOptions(prev => ({ ...prev, excludeShortVideos: e.target.checked, deleteShortVideos: e.target.checked ? prev.deleteShortVideos : false }))}
                      className="rounded bg-gray-600 border-gray-500 text-yellow-500 focus:ring-yellow-500"
                    />
                    <div className="flex flex-col">
                      <span className="text-sm">Exclude videos under 15 seconds</span>
                      <span className="text-xs text-gray-500">
                        Short clips and scenes will be skipped
                      </span>
                    </div>
                  </label>
                  {options.excludeShortVideos && (
                    <label className="flex items-center gap-2 cursor-pointer ml-6">
                      <input
                        type="checkbox"
                        checked={options.deleteShortVideos}
                        onChange={e => setOptions(prev => ({ ...prev, deleteShortVideos: e.target.checked }))}
                        className="rounded bg-gray-600 border-gray-500 text-red-500 focus:ring-red-500"
                      />
                      <div className="flex flex-col">
                        <span className="text-sm text-red-400">Delete short videos instead of skipping</span>
                        <span className="text-xs text-gray-500">
                          Files under 15s will be permanently deleted
                        </span>
                      </div>
                    </label>
                  )}
                </div>

                {/* Empty state */}
                {preview.totals.clipsToPublish === 0 && preview.totals.scenesToPublish === 0 && (preview.inboxHighlights?.length || 0) === 0 && preview.inboxVideos.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    <svg className="w-12 h-12 mx-auto mb-2 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                    </svg>
                    <p>No content to publish</p>
                    <p className="text-sm mt-1">All clips, scenes, and videos are already published</p>
                  </div>
                )}
              </div>
            ) : null}

            {/* Buttons */}
            <div className="flex gap-3 mt-4">
              <button
                onClick={onClose}
                className="flex-1 px-4 py-2 bg-gray-600 hover:bg-gray-700 rounded-lg font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleStart}
                disabled={previewLoading || !preview || (preview.totals.clipsToPublish === 0 && preview.totals.scenesToPublish === 0 && (preview.inboxHighlights?.length || 0) === 0 && preview.inboxVideos.length === 0 && !options.runOrganize)}
                className="flex-1 px-4 py-2 bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-700 hover:to-blue-700 disabled:from-gray-600 disabled:to-gray-600 disabled:cursor-not-allowed rounded-lg font-medium transition-all"
              >
                Start
              </button>
            </div>
          </>
        )}

        {/* Running Phase */}
        {phase === 'running' && (
          <>
            <div className="space-y-4 flex-1">
              {/* Phase indicator */}
              <div className="flex items-center gap-3 flex-wrap">
                <div className={`w-3 h-3 rounded-full ${currentPhase === 'organize' ? 'bg-yellow-500 animate-pulse' : currentPhase && ['publish_clips', 'publish_scenes', 'publish_videos', 'scans'].indexOf(currentPhase) > -1 ? 'bg-green-500' : 'bg-gray-600'}`} />
                <span className={currentPhase === 'organize' ? 'text-yellow-400' : 'text-gray-400'}>Organize</span>

                <div className={`w-3 h-3 rounded-full ${currentPhase === 'publish_clips' ? 'bg-yellow-500 animate-pulse' : currentPhase && ['publish_scenes', 'publish_videos', 'scans'].indexOf(currentPhase) > -1 ? 'bg-green-500' : 'bg-gray-600'}`} />
                <span className={currentPhase === 'publish_clips' ? 'text-yellow-400' : 'text-gray-400'}>Clips</span>

                <div className={`w-3 h-3 rounded-full ${currentPhase === 'publish_scenes' ? 'bg-yellow-500 animate-pulse' : currentPhase && ['publish_videos', 'scans'].indexOf(currentPhase) > -1 ? 'bg-green-500' : 'bg-gray-600'}`} />
                <span className={currentPhase === 'publish_scenes' ? 'text-yellow-400' : 'text-gray-400'}>Scenes</span>

                <div className={`w-3 h-3 rounded-full ${currentPhase === 'publish_videos' ? 'bg-yellow-500 animate-pulse' : currentPhase === 'scans' ? 'bg-green-500' : 'bg-gray-600'}`} />
                <span className={currentPhase === 'publish_videos' ? 'text-yellow-400' : 'text-gray-400'}>Videos</span>

                <div className={`w-3 h-3 rounded-full ${currentPhase === 'scans' ? 'bg-yellow-500 animate-pulse' : 'bg-gray-600'}`} />
                <span className={currentPhase === 'scans' ? 'text-yellow-400' : 'text-gray-400'}>Scans</span>
              </div>

              {/* Current phase message */}
              <div className="text-center py-4">
                <p className="text-lg font-medium">{phaseMessage || 'Starting...'}</p>
              </div>

              {/* Progress bar */}
              {progress.total > 0 && (
                <div>
                  <div className="flex justify-between text-sm text-gray-400 mb-2">
                    <span>{progress.current} of {progress.total}</span>
                    <span>{Math.round((progress.current / progress.total) * 100)}%</span>
                  </div>
                  <div className="h-3 bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-purple-500 transition-all duration-300"
                      style={{ width: `${(progress.current / progress.total) * 100}%` }}
                    />
                  </div>
                  {progress.file && (
                    <p className="text-sm text-gray-400 mt-2 truncate">
                      Processing: {progress.file}
                    </p>
                  )}
                </div>
              )}

              {/* Recent results */}
              {fileResults.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {fileResults.slice(-5).map((result, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center gap-2 p-2 rounded text-sm ${result.success ? 'bg-green-500/10' : 'bg-red-500/10'}`}
                    >
                      {result.success ? (
                        <svg className="w-4 h-4 text-green-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4 text-red-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      )}
                      <span className="truncate flex-1">{result.filename}</span>
                      {result.category && (
                        <span className="text-xs text-gray-500">→ {result.category}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-3 mt-4">
              <button
                onClick={handleDismiss}
                className="flex-1 px-4 py-2 bg-gray-600 hover:bg-gray-700 rounded-lg font-medium transition-colors"
              >
                Dismiss
              </button>
              <div className="flex-1 px-4 py-2 bg-purple-600/50 rounded-lg font-medium text-center flex items-center justify-center gap-2">
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Processing...
              </div>
            </div>
            <p className="text-xs text-gray-500 text-center mt-2">
              Click Dismiss to continue working. Progress will show in the sidebar.
            </p>
          </>
        )}

        {/* Complete Phase */}
        {phase === 'complete' && results && (
          <>
            <div className="space-y-4 flex-1 overflow-y-auto">
              {/* Summary cards */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-purple-500/20 rounded-lg p-3">
                  <div className="text-lg font-bold text-purple-400">
                    {results.clips.curated}
                  </div>
                  <div className="text-sm text-purple-400/80">Clips → Curated</div>
                </div>
                <div className="bg-blue-500/20 rounded-lg p-3">
                  <div className="text-lg font-bold text-blue-400">
                    {results.clips.quickies + (results.scenes?.quickies || 0)}
                  </div>
                  <div className="text-sm text-blue-400/80">To Quickies</div>
                </div>
                <div className="bg-orange-500/20 rounded-lg p-3">
                  <div className="text-lg font-bold text-orange-400">
                    {(results.scenes?.quickies || 0) + (results.scenes?.videos || 0)}
                  </div>
                  <div className="text-sm text-orange-400/80">Scenes Published</div>
                </div>
                <div className="bg-green-500/20 rounded-lg p-3">
                  <div className="text-lg font-bold text-green-400">
                    {results.clips.videos + (results.scenes?.videos || 0) + results.videos.published}
                  </div>
                  <div className="text-sm text-green-400/80">To Videos</div>
                </div>
                <div className="bg-yellow-500/20 rounded-lg p-3">
                  <div className="text-lg font-bold text-yellow-400">
                    {results.videos.published}
                  </div>
                  <div className="text-sm text-yellow-400/80">Originals (Locked)</div>
                </div>
                <div className="bg-red-500/20 rounded-lg p-3">
                  <div className="text-lg font-bold text-red-400">
                    {results.clips.failed + (results.scenes?.failed || 0) + results.videos.failed}
                  </div>
                  <div className="text-sm text-red-400/80">Failed</div>
                </div>
              </div>

              {/* Organize result */}
              {options.runOrganize && (
                <div className={`p-3 rounded-lg ${results.organize.success ? 'bg-green-500/10' : 'bg-red-500/10'}`}>
                  <div className="flex items-center gap-2">
                    {results.organize.success ? (
                      <svg className="w-5 h-5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    )}
                    <span>Organize: {results.organize.success ? 'Completed' : results.organize.error || 'Failed'}</span>
                  </div>
                </div>
              )}

              {/* Scans result */}
              {options.runScansAfter && (
                <div className="p-3 rounded-lg bg-blue-500/10">
                  <div className="flex items-center gap-2 text-blue-400">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    <span>
                      Scans triggered:
                      {results.scans.library && ' Library'}
                      {results.scans.library && results.scans.public && ' &'}
                      {results.scans.public && ' Public'}
                    </span>
                  </div>
                </div>
              )}

              {/* File results */}
              {fileResults.length > 0 && (
                <div className="max-h-48 overflow-y-auto space-y-1">
                  <h4 className="text-sm font-medium text-gray-400 mb-2">Details</h4>
                  {fileResults.map((result, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center gap-2 p-2 rounded text-sm ${result.success ? 'bg-green-500/10' : 'bg-red-500/10'}`}
                    >
                      {result.success ? (
                        <svg className="w-4 h-4 text-green-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4 text-red-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      )}
                      <span className="truncate flex-1">{result.filename}</span>
                      {result.category && (
                        <span className="text-xs text-gray-500">→ {result.category}</span>
                      )}
                      {result.error && (
                        <span className="text-xs text-red-400 truncate max-w-32" title={result.error}>
                          {result.error}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={handleClose}
              className="w-full px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg font-medium transition-colors mt-4"
            >
              Close
            </button>
          </>
        )}
      </div>
    </div>
  );
}
