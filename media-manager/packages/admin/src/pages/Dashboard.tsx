import { useEffect, useState, useRef } from 'react';
import { ScriptModal, ScriptConfig } from '../components/ScriptModal';
import { SCRIPT_CONFIGS } from '../config/scriptConfigs';

interface Stats {
  totalVideos: number;
  totalDuration: number;
  byStudio: Record<string, number>;
  byOrientation: { H: number; V: number };
  byQuality: Record<string, number>;
}

interface Creator {
  name: string;
  horizontalCount: number;
  verticalCount: number;
}

interface OverlaySource {
  name: string;
  count: number;
}

interface Directory {
  name: string;
  path: string;
}

interface DirectoryHealth {
  exists: boolean;
  readable: boolean;
  fileCount: number;
  permissionIssue: boolean;
  error?: string;
}

interface HealthStatus {
  status: 'ok' | 'warning';
  directories: Record<string, DirectoryHealth>;
}

interface AdminStats {
  users: { total: number; pending: number };
  sessions: { total: number; banned: number };
  comments: { total: number; pending: number };
  engagement: { views: number; upvotes: number };
}

interface OnlineStats {
  onlineCount: number;
}

interface ActivityEvent {
  type: 'view' | 'upvote' | 'comment' | 'finish';
  username?: string;
  mediaTitle?: string;
  timestamp: string;
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

type AgeVerificationMode = 'none' | 'challenge' | 'verified';

// Mini bar chart component for streaming activity
function ActivityChart({ data }: { data: number[] }) {
  const max = Math.max(...data, 1);
  return (
    <div className="flex items-end gap-0.5 h-8 md:h-12">
      {data.map((value, i) => (
        <div
          key={i}
          className="flex-1 bg-purple-500/60 rounded-t transition-all duration-300"
          style={{ height: `${(value / max) * 100}%`, minHeight: value > 0 ? '2px' : '0' }}
        />
      ))}
    </div>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Script modal state
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  // Dynamic options for script forms
  const [creators, setCreators] = useState<Creator[]>([]);
  const [overlaySources, setOverlaySources] = useState<OverlaySource[]>([]);
  const [directories, setDirectories] = useState<Directory[]>([]);

  // Site settings state
  const [ageVerificationMode, setAgeVerificationMode] = useState<AgeVerificationMode>('none');
  const [ageVerificationLoading, setAgeVerificationLoading] = useState(false);

  // Health check state
  const [healthStatus, setHealthStatus] = useState<HealthStatus | null>(null);

  // Admin stats
  const [adminStats, setAdminStats] = useState<AdminStats | null>(null);
  const [onlineStats, setOnlineStats] = useState<OnlineStats>({ onlineCount: 0 });

  // Streaming activity state
  const [activityData, setActivityData] = useState<number[]>(new Array(20).fill(0));
  const [recentActivity, setRecentActivity] = useState<ActivityEvent[]>([]);
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    // Fetch all data in parallel
    Promise.all([
      fetch('/api/videos/stats').then(res => res.json()),
      fetch('/api/scripts/creators').then(res => res.json()).catch(() => []),
      fetch('/api/scripts/overlay-sources').then(res => res.json()).catch(() => []),
      fetch('/api/scripts/directories').then(res => res.json()).catch(() => []),
      fetch('/api/admin/settings/age-verification', { headers: authHeaders }).then(res => res.json()).catch(() => ({ mode: 'none' })),
      fetch('/api/admin/health/directories', { headers: authHeaders }).then(res => res.json()).catch(() => null),
      fetch('/api/admin/stats', { headers: authHeaders }).then(res => res.json()).catch(() => null),
      fetch('/api/admin/sessions/online-count', { headers: authHeaders }).then(res => res.json()).catch(() => ({ onlineCount: 0 })),
    ])
      .then(([statsData, creatorsData, sourcesData, directoriesData, ageVerificationData, healthData, adminStatsData, onlineData]) => {
        setStats(statsData);
        setCreators(Array.isArray(creatorsData) ? creatorsData : []);
        setOverlaySources(Array.isArray(sourcesData) ? sourcesData : []);
        setDirectories(Array.isArray(directoriesData) ? directoriesData : []);
        setAgeVerificationMode(ageVerificationData.mode || 'none');
        setHealthStatus(healthData);
        setAdminStats(adminStatsData);
        setOnlineStats(onlineData);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });

    // Periodic refresh for online count
    const onlineRefreshInterval = setInterval(async () => {
      try {
        const res = await fetch('/api/admin/sessions/online-count', { headers: authHeaders });
        const data = await res.json();
        setOnlineStats(data);
      } catch {
        // Ignore errors on refresh
      }
    }, 30000); // Refresh every 30 seconds

    // Connect to activity stream
    const eventSource = new EventSource('/api/public/activity/stream');
    eventSourceRef.current = eventSource;

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (Array.isArray(data)) {
          // Initial batch
          setRecentActivity(data.slice(0, 5));
        } else {
          // Single event
          setRecentActivity(prev => [data, ...prev].slice(0, 5));
          // Update activity chart
          setActivityData(prev => {
            const newData = [...prev.slice(1), prev[prev.length - 1] + 1];
            return newData;
          });
        }
      } catch {
        // Ignore parse errors
      }
    };

    // Decay activity chart over time
    const decayInterval = setInterval(() => {
      setActivityData(prev => [...prev.slice(1), 0]);
    }, 3000);

    return () => {
      eventSource.close();
      clearInterval(decayInterval);
      clearInterval(onlineRefreshInterval);
    };
  }, []);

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

      // Navigate to jobs page with the new job selected
      window.location.href = `/jobs?job=${data.id}`;
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to start job');
    } finally {
      setModalLoading(false);
      setActiveModal(null);
    }
  };

  const handleAgeVerificationChange = async (mode: AgeVerificationMode) => {
    setAgeVerificationLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const response = await fetch('/api/admin/settings/age-verification', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode }),
      });
      const data = await response.json();
      if (data.success) {
        setAgeVerificationMode(data.mode);
      } else {
        throw new Error(data.error || 'Failed to update setting');
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update age verification mode');
    } finally {
      setAgeVerificationLoading(false);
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
      // Populate directory options
      if (field.name === 'targetDir') {
        return {
          ...field,
          options: [
            { label: 'All directories', value: '' },
            ...directories.map(d => ({
              label: d.name,
              value: d.path,
            })),
          ],
        };
      }
      return field;
    });
    return config;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-900/20 border border-red-700 rounded-lg p-4">
        <p className="text-red-400">Error loading stats: {error}</p>
      </div>
    );
  }

  if (!stats) return null;

  const topStudios = Object.entries(stats.byStudio)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'view': return '👁';
      case 'upvote': return '👍';
      case 'comment': return '💬';
      case 'finish': return '🏁';
      default: return '•';
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Dashboard</h2>

      {/* Directory Permission Warning Banner */}
      {healthStatus?.status === 'warning' && (
        <div className="p-3 bg-amber-900/50 border border-amber-600 rounded-lg text-sm">
          <div className="flex items-start gap-2">
            <svg className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div className="flex-1">
              <span className="font-semibold text-amber-400">Permission Issues: </span>
              <span className="text-amber-200/80">
                {Object.entries(healthStatus.directories)
                  .filter(([, d]) => d.permissionIssue || !d.readable)
                  .map(([name]) => name)
                  .join(', ')}
              </span>
              <span className="text-amber-200/60 ml-2">
                Fix: <code className="bg-amber-900/50 px-1 rounded text-xs">chmod -R o+r /path/to/media</code>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Top Row: Actions + Settings + Streaming */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Primary & Other Actions */}
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-semibold mb-3 text-gray-400 uppercase tracking-wide">Actions</h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => startJob('organize_studio')}
              className="min-h-[44px] md:min-h-0 px-3 py-2 bg-green-600 hover:bg-green-700 rounded text-sm font-medium transition-colors flex items-center justify-center md:justify-start gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
              </svg>
              Organize
            </button>

            <button
              onClick={() => setActiveModal('reencode_streaming')}
              className="min-h-[44px] md:min-h-0 px-3 py-2 bg-orange-600 hover:bg-orange-700 rounded text-sm font-medium transition-colors flex items-center justify-center md:justify-start gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Reencode
            </button>

            <button
              onClick={() => startJob('scan')}
              title="Scan local library"
              className="min-h-[44px] md:min-h-0 px-3 py-2 bg-purple-600 hover:bg-purple-700 rounded text-sm font-medium transition-colors flex items-center justify-center md:justify-start gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              Scan Local
            </button>

            <button
              onClick={() => startJob('public_scan')}
              title="Scan public directories"
              className="min-h-[44px] md:min-h-0 px-3 py-2 bg-cyan-600 hover:bg-cyan-700 rounded text-sm font-medium transition-colors flex items-center justify-center md:justify-start gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              Scan Public
            </button>

            <button
              onClick={() => (window.location.href = '/compilations')}
              className="min-h-[44px] md:min-h-0 px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded text-sm font-medium transition-colors"
            >
              Compilations
            </button>

            <button
              onClick={() => (window.location.href = '/jobs')}
              className="min-h-[44px] md:min-h-0 px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded text-sm font-medium transition-colors"
            >
              View Jobs
            </button>
          </div>
        </div>

        {/* Site Settings */}
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-semibold mb-3 text-gray-400 uppercase tracking-wide">Settings</h3>
          <div className="space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-1 md:gap-0">
              <span className="text-sm text-gray-300">Age Verification</span>
              <select
                value={ageVerificationMode}
                onChange={(e) => handleAgeVerificationChange(e.target.value as AgeVerificationMode)}
                disabled={ageVerificationLoading}
                className="min-h-[44px] md:min-h-0 bg-gray-700 text-white text-sm rounded px-2 py-1 border border-gray-600 focus:outline-none focus:border-purple-500 disabled:opacity-50"
              >
                <option value="none">None</option>
                <option value="challenge">Challenge</option>
                <option value="verified">Verified</option>
              </select>
            </div>
            {adminStats && (
              <>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-400">Pending Users</span>
                  <span className={adminStats.users.pending > 0 ? 'text-yellow-400' : 'text-gray-500'}>
                    {adminStats.users.pending}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-400">Pending Comments</span>
                  <span className={adminStats.comments.pending > 0 ? 'text-yellow-400' : 'text-gray-500'}>
                    {adminStats.comments.pending}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Streaming Activity */}
        <div className="bg-gray-800 rounded-lg p-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wide">Live Activity</h3>
            <div className="flex items-center gap-3">
              {/* Online Now Badge */}
              <div className="flex items-center gap-1.5 bg-green-900/30 border border-green-700/50 rounded-full px-2.5 py-0.5">
                <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                <span className="text-sm font-semibold text-green-400">{onlineStats.onlineCount}</span>
                <span className="text-xs text-green-500/70">online</span>
              </div>
              <span className="text-xs text-gray-500">
                {adminStats ? `${adminStats.sessions.total} total` : ''}
              </span>
            </div>
          </div>
          <ActivityChart data={activityData} />
          <div className="mt-2 space-y-1">
            {recentActivity.length > 0 ? (
              recentActivity.slice(0, 3).map((event, i) => (
                <div key={i} className="text-xs text-gray-400 truncate flex items-center gap-1.5">
                  <span>{getActivityIcon(event.type)}</span>
                  <span className="text-gray-300">{event.username || 'Anonymous'}</span>
                  <span className="text-gray-500">{event.type}ed</span>
                </div>
              ))
            ) : (
              <div className="text-xs text-gray-500 text-center py-2">Waiting for activity...</div>
            )}
          </div>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <MiniStatCard label="Videos" value={stats.totalVideos.toLocaleString()} />
        <MiniStatCard label="Duration" value={formatDuration(stats.totalDuration)} />
        <MiniStatCard label="Horizontal" value={stats.byOrientation.H.toLocaleString()} />
        <MiniStatCard label="Vertical" value={stats.byOrientation.V.toLocaleString()} />
        {adminStats && (
          <>
            <MiniStatCard label="Views" value={adminStats.engagement.views.toLocaleString()} />
            <MiniStatCard label="Upvotes" value={adminStats.engagement.upvotes.toLocaleString()} />
          </>
        )}
      </div>

      {/* Bottom Row: Quality + Studios */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Quality Distribution */}
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-semibold mb-3 text-gray-400 uppercase tracking-wide">Quality</h3>
          <div className="flex flex-wrap gap-3">
            {Object.entries(stats.byQuality).map(([quality, count]) => (
              <div key={quality} className="text-center px-3 py-1 bg-gray-700/50 rounded">
                <div className="text-lg font-bold text-purple-400">{count}</div>
                <div className="text-xs text-gray-500">{quality}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Studios */}
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-semibold mb-3 text-gray-400 uppercase tracking-wide">Top Studios</h3>
          <div className="space-y-1.5">
            {topStudios.map(([studio, count]) => (
              <div key={studio} className="flex items-center gap-2">
                <div className="flex-1">
                  <div className="h-1.5 bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-purple-500"
                      style={{ width: `${(count / topStudios[0][1]) * 100}%` }}
                    />
                  </div>
                </div>
                <span className="text-xs text-gray-400 w-20 truncate">{studio}</span>
                <span className="text-xs text-gray-500 w-8 text-right">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Script Modals */}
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

function MiniStatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-gray-800 rounded-lg px-3 py-2">
      <div className="text-lg font-bold">{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );
}
