import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOrganizePublish } from '../contexts/OrganizePublishContext';

interface Job {
  id: number;
  type: string;
  status: 'pending' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  createdAt: string;
  queuePosition?: number | null;
  waitingReason?: string | null;
  resourceCategory?: 'gpu_ai' | 'gpu_encode' | 'cpu' | null;
}

interface FetchProgress {
  item: number;
  totalItems: number;
  percent: number;
  speed: string | null;
}

function formatJobType(type: string): string {
  const typeMap: Record<string, string> = {
    scan: 'Scan Library',
    public_scan: 'Scan Public',
    organize_studio: 'Organize Files',
    reencode_streaming: 'Re-encode',
    compile_random: 'Random Compilation',
    compile_quad: 'Quad Compilation',
    compile_quad_horizontal: 'Quad Horizontal',
    compile_triple_vertical: 'Triple Vertical',
    compile_mega: 'Mega Compilation',
    compile_gif: 'GIF Compilation',
    generate_gif: 'Generate GIF',
    fetch: 'Fetch',
    digest: 'Digest',
    digest_generate: 'Generate Digest',
    clip_generate: 'Generate Clips',
    clip_extract_only: 'Extract Clips',
    scene_extract: 'Extract Scenes',
    quickie_generate: 'Generate Quickie',
    tag_generation: 'Generate Tags',
  };
  return typeMap[type] || type.replace(/_/g, ' ');
}

function getStatusIcon(status: string): string {
  switch (status) {
    case 'running': return '🔄';
    case 'queued': return '📋';
    case 'pending': return '⏳';
    case 'completed': return '✓';
    case 'failed': return '✗';
    case 'cancelled': return '⊘';
    default: return '•';
  }
}

function getStatusIconClass(status: string): string {
  switch (status) {
    case 'completed': return 'text-green-400';
    case 'failed': return 'text-red-400';
    case 'cancelled': return 'text-gray-500';
    case 'queued': return 'text-yellow-400';
    default: return '';
  }
}

function getJobButtonClass(status: string): string {
  switch (status) {
    case 'completed':
      return 'bg-green-900/20 hover:bg-green-800/30';
    case 'failed':
      return 'bg-red-900/20 hover:bg-red-800/30';
    case 'cancelled':
      return 'bg-gray-800/30 hover:bg-gray-700/30 opacity-60';
    default:
      return 'bg-gray-800/50 hover:bg-gray-700/50';
  }
}

const PHASE_LABELS: Record<string, string> = {
  organize: 'Organize',
  publish_clips: 'Clips',
  publish_scenes: 'Scenes',
  publish_videos: 'Videos',
  scans: 'Scans',
};

export function RunningJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [fetchProgress, setFetchProgress] = useState<Record<number, FetchProgress>>({});
  const navigate = useNavigate();
  const eventSourcesRef = useRef<Map<number, EventSource>>(new Map());
  const organizePublish = useOrganizePublish();

  useEffect(() => {
    const fetchJobs = () => {
      fetch('/api/jobs', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      })
        .then((res) => res.json())
        .then((data) => {
          const allJobs = (data.data || []) as Job[];

          // Sort by priority: running > queued > pending > completed/failed > cancelled
          const statusPriority: Record<string, number> = {
            running: 0,
            queued: 1,
            pending: 2,
            completed: 3,
            failed: 2,
            cancelled: 3,
          };

          const sortedJobs = [...allJobs].sort((a, b) => {
            const priorityDiff = statusPriority[a.status] - statusPriority[b.status];
            if (priorityDiff !== 0) return priorityDiff;
            // Within same priority, sort by most recent
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
          }).slice(0, 5);

          setJobs(sortedJobs);
        })
        .catch(console.error);
    };

    fetchJobs();
    const interval = setInterval(fetchJobs, 5000);
    return () => clearInterval(interval);
  }, []);

  // Subscribe to SSE for running fetch jobs
  useEffect(() => {
    const runningFetchJobs = jobs.filter(
      (job) => job.type === 'fetch' && job.status === 'running'
    );

    // Clean up SSE connections for jobs that are no longer running
    eventSourcesRef.current.forEach((es, jobId) => {
      const stillRunning = runningFetchJobs.some((j) => j.id === jobId);
      if (!stillRunning) {
        es.close();
        eventSourcesRef.current.delete(jobId);
      }
    });

    // Create SSE connections for new running fetch jobs
    runningFetchJobs.forEach((job) => {
      if (!eventSourcesRef.current.has(job.id)) {
        const token = localStorage.getItem('accessToken');
        const es = new EventSource(`/api/jobs/${job.id}/stream?token=${token}`);

        es.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            if (message.type === 'log' || message.type === 'existing_log') {
              const logData = message.type === 'existing_log' ? message.log : message.data;

              // Parse for "[download] Downloading item X of Y" pattern
              const itemMatch = logData.match(/\[download\] Downloading item (\d+) of (\d+)/);
              if (itemMatch) {
                setFetchProgress((prev) => ({
                  ...prev,
                  [job.id]: {
                    ...prev[job.id],
                    item: parseInt(itemMatch[1]),
                    totalItems: parseInt(itemMatch[2]),
                    percent: 0,
                    speed: null,
                  },
                }));
              }

              // Parse for "[download]  XX.X% of   XX.XXMiB at   XX.XXMiB/s" pattern
              const downloadMatch = logData.match(/\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+[\d.]+\w+\s+at\s+([\d.]+\w+\/s)/);
              if (downloadMatch) {
                setFetchProgress((prev) => ({
                  ...prev,
                  [job.id]: {
                    ...prev[job.id],
                    item: prev[job.id]?.item || 1,
                    totalItems: prev[job.id]?.totalItems || 1,
                    percent: parseFloat(downloadMatch[1]),
                    speed: downloadMatch[2],
                  },
                }));
              }

              // Also handle "Processing URL [X/Y]" for single URL batches
              const urlMatch = logData.match(/Processing URL \[(\d+)\/(\d+)\]/);
              if (urlMatch) {
                setFetchProgress((prev) => ({
                  ...prev,
                  [job.id]: {
                    ...prev[job.id],
                    item: parseInt(urlMatch[1]),
                    totalItems: parseInt(urlMatch[2]),
                    percent: prev[job.id]?.percent || 0,
                    speed: prev[job.id]?.speed || null,
                  },
                }));
              }
            }
          } catch {
            // Ignore parse errors
          }
        };

        es.onerror = () => {
          es.close();
          eventSourcesRef.current.delete(job.id);
        };

        eventSourcesRef.current.set(job.id, es);
      }
    });

    return () => {
      // Cleanup all SSE connections on unmount
      eventSourcesRef.current.forEach((es) => es.close());
      eventSourcesRef.current.clear();
    };
  }, [jobs]);

  const handleJobClick = (jobId: number) => {
    navigate(`/jobs?job=${jobId}`);
  };

  const hasActiveJobs = jobs.some((job) => job.status === 'running' || job.status === 'pending' || job.status === 'queued');
  const hasOrganizePublish = organizePublish.phase === 'running' || organizePublish.phase === 'complete';

  const handleOrganizePublishClick = () => {
    navigate('/inbox?showOrganizePublish=true');
  };

  // Check if a job is a running fetch job with progress
  const isFetchWithProgress = (job: Job) =>
    job.type === 'fetch' && job.status === 'running' && fetchProgress[job.id];

  return (
    <div className="border-t border-gray-800 pt-2 px-3">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">
          Jobs {jobs.length > 0 && `(${jobs.length})`}
        </h3>
        {(hasActiveJobs || organizePublish.phase === 'running') && (
          <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" title="Jobs active" />
        )}
      </div>

      <div className="space-y-1 max-h-36 overflow-y-auto">
        {/* Organize & Publish entry */}
        {hasOrganizePublish && (
          <button
            onClick={handleOrganizePublishClick}
            className={`w-full text-left px-2 py-1.5 rounded transition-colors group ${
              organizePublish.phase === 'running'
                ? 'bg-gradient-to-r from-green-900/30 to-blue-900/30 hover:from-green-800/40 hover:to-blue-800/40'
                : organizePublish.error
                  ? 'bg-red-900/20 hover:bg-red-800/30'
                  : 'bg-green-900/20 hover:bg-green-800/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px]">
                  {organizePublish.phase === 'running' ? '🔄' : organizePublish.error ? '✗' : '✓'}
                </span>
                <span className="text-[10px] text-gray-300 group-hover:text-white transition-colors">
                  Organize & Publish
                </span>
              </div>
              {organizePublish.phase === 'running' && organizePublish.progress.total > 0 && (
                <span className="text-[10px] text-green-400">
                  {organizePublish.progress.current}/{organizePublish.progress.total}
                </span>
              )}
              {organizePublish.phase === 'complete' && !organizePublish.error && (
                <span className="text-[10px] text-green-400">Done</span>
              )}
            </div>

            {/* Phase indicators */}
            {organizePublish.phase === 'running' && (
              <div className="flex items-center gap-1 mt-1">
                {(['organize', 'publish_clips', 'publish_scenes', 'publish_videos', 'scans'] as const).map((phase) => {
                  const phases = ['organize', 'publish_clips', 'publish_scenes', 'publish_videos', 'scans'];
                  const currentIdx = organizePublish.currentPhase ? phases.indexOf(organizePublish.currentPhase) : -1;
                  const phaseIdx = phases.indexOf(phase);
                  const isComplete = phaseIdx < currentIdx;
                  const isCurrent = phase === organizePublish.currentPhase;

                  return (
                    <div
                      key={phase}
                      className={`w-1.5 h-1.5 rounded-full ${
                        isCurrent
                          ? 'bg-yellow-500 animate-pulse'
                          : isComplete
                            ? 'bg-green-500'
                            : 'bg-gray-600'
                      }`}
                      title={PHASE_LABELS[phase]}
                    />
                  );
                })}
                {organizePublish.currentPhase && (
                  <span className="text-[9px] text-gray-400 ml-1">
                    {PHASE_LABELS[organizePublish.currentPhase]}
                  </span>
                )}
              </div>
            )}

            {/* Progress bar for running state */}
            {organizePublish.phase === 'running' && organizePublish.progress.total > 0 && (
              <div className="h-0.5 bg-gray-700 rounded-full overflow-hidden mt-1">
                <div
                  className="h-full bg-gradient-to-r from-green-500 to-blue-500 transition-all duration-300"
                  style={{ width: `${(organizePublish.progress.current / organizePublish.progress.total) * 100}%` }}
                />
              </div>
            )}
          </button>
        )}

        {jobs.length === 0 && !hasOrganizePublish ? (
          <p className="text-gray-600 text-[10px] text-center py-1">No recent jobs</p>
        ) : jobs.length > 0 ? (
          jobs.map((job) => (
            <button
              key={job.id}
              onClick={() => handleJobClick(job.id)}
              className={`w-full text-left px-2 py-1 rounded transition-colors group ${getJobButtonClass(job.status)}`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className={`text-[10px] ${getStatusIconClass(job.status)}`}>
                    {getStatusIcon(job.status)}
                  </span>
                  <span className="text-[10px] text-gray-300 group-hover:text-white transition-colors truncate">
                    {formatJobType(job.type)}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {/* Show fetch progress for running fetch jobs */}
                  {isFetchWithProgress(job) && (
                    <span className="text-[10px] text-blue-400">
                      {fetchProgress[job.id].item}/{fetchProgress[job.id].totalItems}
                    </span>
                  )}
                  {/* Show percentage for running non-fetch jobs */}
                  {job.status === 'running' && !isFetchWithProgress(job) && (
                    <span className="text-[10px] text-purple-400">{job.progress}%</span>
                  )}
                </div>
              </div>

              {/* Fetch job: show download progress bar and speed */}
              {isFetchWithProgress(job) && (
                <div className="mt-0.5">
                  <div className="h-0.5 bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-300"
                      style={{ width: `${fetchProgress[job.id].percent}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Non-fetch running jobs: show generic progress bar */}
              {job.status === 'running' && !isFetchWithProgress(job) && (
                <div className="h-0.5 bg-gray-700 rounded-full overflow-hidden mt-0.5">
                  <div
                    className="h-full bg-purple-500 transition-all duration-300"
                    style={{ width: `${job.progress}%` }}
                  />
                </div>
              )}

              {/* Queued jobs: show queue position and waiting reason */}
              {job.status === 'queued' && (
                <div className="text-[9px] text-yellow-500 mt-0.5">
                  {job.queuePosition && <span>#{job.queuePosition} in queue</span>}
                  {job.waitingReason && (
                    <span className="text-gray-500 ml-1">- {job.waitingReason}</span>
                  )}
                </div>
              )}
            </button>
          ))
        ) : null}
      </div>
    </div>
  );
}
