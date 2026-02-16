import { useEffect, useState, useRef } from 'react';

interface Job {
  id: number;
  type: string;
  status: 'pending' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  log: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  queuePosition?: number | null;
  waitingReason?: string | null;
  resourceCategory?: 'gpu_ai' | 'gpu_encode' | 'cpu' | null;
}

export default function Jobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [log, setLog] = useState('');
  const logRef = useRef<HTMLPreElement>(null);

  // Fetch jobs list
  useEffect(() => {
    const fetchJobs = () => {
      fetch('/api/jobs', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      })
        .then((res) => res.json())
        .then((data) => setJobs(data.data || []))
        .catch(console.error);
    };

    fetchJobs();
    const interval = setInterval(fetchJobs, 5000);
    return () => clearInterval(interval);
  }, []);

  // Subscribe to job log stream when a job is selected
  useEffect(() => {
    if (!selectedJob) {
      return;
    }

    // For completed/failed/cancelled jobs, just show the stored log
    if (selectedJob.status === 'completed' || selectedJob.status === 'failed' || selectedJob.status === 'cancelled') {
      if (selectedJob.log) {
        setLog(selectedJob.log);
      }
      return;
    }

    // For pending/queued/running jobs, connect to SSE stream
    setLog(selectedJob.waitingReason ? `Queued: ${selectedJob.waitingReason}\n` : '');
    const token = localStorage.getItem('accessToken');
    const eventSource = new EventSource(`/api/jobs/${selectedJob.id}/stream?token=${token}`);

    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'existing_log') {
        // Replace log with existing accumulated output
        setLog(data.data);
      } else if (data.type === 'log') {
        // Append new log line
        setLog((prev) => prev + data.data + '\n');
      } else if (data.type === 'progress') {
        // Update progress for the selected job
        setSelectedJob((prev) => prev ? { ...prev, progress: data.progress } : null);
        setJobs((prev) =>
          prev.map((j) =>
            j.id === selectedJob?.id ? { ...j, progress: data.progress } : j
          )
        );
      } else if (data.type === 'status') {
        // Refresh jobs list when status changes
        fetch('/api/jobs', {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
        })
          .then((res) => res.json())
          .then((data) => setJobs(data.data || []));
      }
    };

    eventSource.onerror = () => {
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, [selectedJob?.id, selectedJob?.status]);

  // Auto-scroll log
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [log]);

  const cancelJob = async (jobId: number) => {
    const response = await fetch(`/api/jobs/${jobId}/cancel`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (response.ok) {
      // Refresh jobs list
      const jobsResponse = await fetch('/api/jobs', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const jobsData = await jobsResponse.json();
      setJobs(jobsData.data || []);

      // Update selected job if it was cancelled
      if (selectedJob?.id === jobId) {
        const updatedJob = jobsData.data.find((j: Job) => j.id === jobId);
        if (updatedJob) {
          setSelectedJob(updatedJob);
        }
      }
    }
  };

  const deleteJob = async (jobId: number, force: boolean = false) => {
    const url = force ? `/api/jobs/${jobId}?force=true` : `/api/jobs/${jobId}`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (response.ok) {
      // Remove from local state
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      // Clear selection if this job was selected
      if (selectedJob?.id === jobId) {
        setSelectedJob(null);
        setLog('');
      }
    }
  };

  const cleanUpCompletedJobs = async () => {
    const completedCount = jobs.filter((j) => j.status === 'completed').length;
    if (completedCount === 0) {
      return;
    }

    if (!confirm(`Remove ${completedCount} completed job${completedCount === 1 ? '' : 's'} from the list?`)) {
      return;
    }

    const response = await fetch('/api/jobs/completed', {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (response.ok) {
      // Remove completed jobs from local state
      setJobs((prev) => prev.filter((j) => j.status !== 'completed'));
      // Clear selection if selected job was completed
      if (selectedJob?.status === 'completed') {
        setSelectedJob(null);
        setLog('');
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Jobs</h2>
        <div className="flex gap-2">
          <button
            onClick={cleanUpCompletedJobs}
            disabled={!jobs.some((j) => j.status === 'completed')}
            className="min-h-[44px] md:min-h-0 px-4 py-2 bg-gray-600 hover:bg-gray-700 disabled:bg-gray-700 disabled:text-gray-500 disabled:cursor-not-allowed rounded-lg font-medium transition-colors"
          >
            Clean Up
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Jobs list */}
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-lg font-semibold mb-4">Recent Jobs</h3>
          <div className="space-y-2">
            {jobs.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                selected={selectedJob?.id === job.id}
                onClick={() => setSelectedJob(job)}
                onCancel={() => cancelJob(job.id)}
                onDelete={(force) => deleteJob(job.id, force)}
              />
            ))}
            {jobs.length === 0 && (
              <p className="text-gray-400 text-center py-8">No jobs yet</p>
            )}
          </div>
        </div>

        {/* Job details / log */}
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-lg font-semibold mb-4">
            {selectedJob ? `Job #${selectedJob.id} - ${selectedJob.type}` : 'Select a job'}
          </h3>
          {selectedJob ? (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <StatusBadge status={selectedJob.status} />
                {selectedJob.status === 'queued' && (
                  <div className="flex-1 flex items-center gap-2">
                    {selectedJob.queuePosition && (
                      <span className="text-amber-400 text-sm font-medium">
                        #{selectedJob.queuePosition} in queue
                      </span>
                    )}
                    {selectedJob.waitingReason && (
                      <span className="text-gray-400 text-sm">
                        - {selectedJob.waitingReason}
                      </span>
                    )}
                  </div>
                )}
                {(selectedJob.status === 'running' || selectedJob.status === 'pending') && (
                  <>
                    <div className="flex-1">
                      <div className="h-2 bg-gray-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-purple-500 transition-all"
                          style={{ width: `${selectedJob.progress}%` }}
                        />
                      </div>
                    </div>
                    <span className="text-sm text-gray-400 w-12 text-right">
                      {selectedJob.progress}%
                    </span>
                  </>
                )}
                {(selectedJob.status === 'running' || selectedJob.status === 'pending' || selectedJob.status === 'queued') && (
                    <button
                      onClick={() => {
                        if (confirm(`Cancel job #${selectedJob.id}?`)) {
                          cancelJob(selectedJob.id);
                        }
                      }}
                      className="min-h-[44px] md:min-h-0 px-3 py-1 bg-orange-600 hover:bg-orange-700 rounded text-sm font-medium transition-colors"
                    >
                      Cancel
                    </button>
                )}
              </div>
              <pre
                ref={logRef}
                className="bg-gray-900 p-4 rounded-lg text-[11px] md:text-sm font-mono h-64 md:h-96 overflow-auto overflow-x-auto whitespace-pre-wrap"
              >
                {log || 'No output yet...'}
              </pre>
            </div>
          ) : (
            <p className="text-gray-400 text-center py-8">
              Select a job to view details
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function JobRow({
  job,
  selected,
  onClick,
  onCancel,
  onDelete,
}: {
  job: Job;
  selected: boolean;
  onClick: () => void;
  onCancel: () => void;
  onDelete: (force: boolean) => void;
}) {
  const date = new Date(job.createdAt).toLocaleString();
  const canCancel = job.status === 'running' || job.status === 'pending';
  const canDelete = job.status !== 'running';
  const isStuck = job.status === 'running'; // Running jobs might be stuck

  const handleCancel = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (canCancel && confirm(`Cancel job #${job.id}?`)) {
      onCancel();
    }
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isStuck) {
      // For stuck running jobs, offer force delete
      if (confirm(`Job #${job.id} appears to be stuck. Force delete it?\n\nThis will kill any running process.`)) {
        onDelete(true);
      }
    } else if (canDelete && confirm(`Delete job #${job.id}?`)) {
      onDelete(false);
    }
  };

  return (
    <div
      onClick={onClick}
      className={`p-3 rounded-lg cursor-pointer transition-colors ${
        selected
          ? 'bg-purple-600/20 border border-purple-500'
          : 'bg-gray-700/50 hover:bg-gray-700'
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <StatusBadge status={job.status} />
          <span className="font-medium capitalize">{job.type.replace(/_/g, ' ')}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">#{job.id}</span>
          {canCancel && (
            <button
              onClick={handleCancel}
              className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-1 flex items-center justify-center text-gray-400 hover:text-yellow-400 transition-colors"
              title="Cancel job"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          )}
          <button
            onClick={handleDelete}
            className={`min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-1 flex items-center justify-center transition-colors ${
              isStuck
                ? 'text-orange-400 hover:text-orange-300'
                : 'text-gray-400 hover:text-red-400'
            }`}
            title={isStuck ? 'Force delete stuck job' : 'Delete job'}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
              />
            </svg>
          </button>
        </div>
      </div>
      <div className="text-sm text-gray-400 mt-1">{date}</div>
    </div>
  );
}

function StatusBadge({ status }: { status: Job['status'] }) {
  const colors: Record<Job['status'], string> = {
    pending: 'bg-yellow-500/20 text-yellow-400',
    queued: 'bg-amber-500/20 text-amber-400',
    running: 'bg-blue-500/20 text-blue-400',
    completed: 'bg-green-500/20 text-green-400',
    failed: 'bg-red-500/20 text-red-400',
    cancelled: 'bg-orange-500/20 text-orange-400',
  };

  return (
    <span className={`px-2 py-1 rounded text-xs font-medium ${colors[status]}`}>
      {status}
    </span>
  );
}
