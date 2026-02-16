import { useEffect, useState, useRef, useCallback, lazy, Suspense } from 'react';

const WorldHeatMap = lazy(() => import('../WorldHeatMap'));

interface Session {
  id: string;
  createdAt: string;
  lastSeenAt: string | null;
  firstSeenAt: string | null;
  upvoteCount: number;
  commentCount: number;
  viewCount: number;
  isBanned: boolean;
  banReason: string | null;
  isOnline: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  deviceType: string | null;
  browser: string | null;
  os: string | null;
  country: string | null;
  countryName: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  userId: number | null;
  username: string | null;
  visitCount: number | null;
  durationSeconds: number | null;
}

interface SessionMeta {
  total: number;
  onlineCount: number;
}

interface SessionAnalytics {
  totalSessions: number;
  onlineNow: number;
  returnVisitors: number;
  returnVisitorRate: string;
  sessionsWithGeo: number;
  linkedToUsers: number;
  countryDistribution: Array<{
    country: string;
    countryName: string;
    count: number;
  }>;
  peakHours: Array<{ hour: number; count: number }>;
  avgDurationSeconds: number;
  uniqueCountries: number;
}

interface ActivityItem {
  type: 'view' | 'upvote' | 'comment';
  id: number;
  mediaId: number;
  mediaTitle: string | null;
  createdAt: string;
  content?: string;
}

type FilterTab = 'all' | 'active' | 'banned';

interface SessionsTabProps {
  isActive: boolean;
  onOnlineCountChange?: (count: number) => void;
}

function countryCodeToFlag(countryCode: string): string {
  if (!countryCode || countryCode.length !== 2) return '';
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map(char => 0x1F1E6 + char.charCodeAt(0) - 65);
  return String.fromCodePoint(...codePoints);
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds === 0) return '-';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${mins}m`;
}

export function SessionsTab({ isActive, onOnlineCountChange }: SessionsTabProps) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [meta, setMeta] = useState<SessionMeta>({ total: 0, onlineCount: 0 });
  const [analytics, setAnalytics] = useState<SessionAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [banModal, setBanModal] = useState<{ id: string; open: boolean }>({ id: '', open: false });
  const [banReason, setBanReason] = useState('');
  const [banDuration, setBanDuration] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [selectedSessions, setSelectedSessions] = useState<Set<string>>(new Set());
  const [bulkBanModal, setBulkBanModal] = useState(false);
  const [expandedSession, setExpandedSession] = useState<string | null>(null);
  const [activityData, setActivityData] = useState<Record<string, ActivityItem[]>>({});
  const [activityLoading, setActivityLoading] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [countryFilter, setCountryFilter] = useState<string>('');
  const [showMap, setShowMap] = useState(true);
  const eventSourceRef = useRef<EventSource | null>(null);

  const fetchSessions = useCallback(async () => {
    try {
      const params = new URLSearchParams({ filter: activeTab });
      if (countryFilter) params.append('country', countryFilter);

      const response = await fetch(`/api/admin/sessions?${params}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setSessions(data.data || []);
      setMeta(data.meta || { total: 0, onlineCount: 0 });
      onOnlineCountChange?.(data.meta?.onlineCount || 0);
    } catch (err) {
      console.error('Failed to fetch sessions:', err);
    } finally {
      setLoading(false);
    }
  }, [activeTab, countryFilter, onOnlineCountChange]);

  const fetchAnalytics = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/sessions/analytics', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setAnalytics(data);
    } catch (err) {
      console.error('Failed to fetch analytics:', err);
    }
  }, []);

  useEffect(() => {
    if (isActive) {
      setLoading(true);
      fetchSessions();
      fetchAnalytics();
    }
  }, [isActive, fetchSessions, fetchAnalytics]);

  // SSE for real-time updates - only when tab is active
  useEffect(() => {
    if (!isActive || !autoRefresh) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      return;
    }

    const token = localStorage.getItem('accessToken');
    const eventSource = new EventSource(`/api/admin/sessions/stream?token=${token}`);
    eventSourceRef.current = eventSource;

    eventSource.onmessage = (event) => {
      try {
        const update = JSON.parse(event.data);
        if (update.type === 'sessions') {
          setSessions(prev => prev.map(session => {
            const updated = update.data.find((s: { id: string; isOnline: boolean }) => s.id === session.id);
            if (updated) {
              return { ...session, isOnline: updated.isOnline, lastSeenAt: updated.lastSeenAt };
            }
            return session;
          }));
          setMeta(prev => ({ ...prev, onlineCount: update.onlineCount }));
          onOnlineCountChange?.(update.onlineCount);
        }
      } catch (err) {
        console.error('SSE parse error:', err);
      }
    };

    eventSource.onerror = () => {
      console.error('SSE connection error');
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, [isActive, autoRefresh, onOnlineCountChange]);

  const fetchActivity = async (sessionId: string) => {
    if (activityData[sessionId]) return;

    setActivityLoading(sessionId);
    try {
      const response = await fetch(`/api/admin/sessions/${sessionId}/activity`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setActivityData(prev => ({ ...prev, [sessionId]: data.data || [] }));
    } catch (err) {
      console.error('Failed to fetch activity:', err);
    } finally {
      setActivityLoading(null);
    }
  };

  const handleRowClick = (sessionId: string) => {
    if (expandedSession === sessionId) {
      setExpandedSession(null);
    } else {
      setExpandedSession(sessionId);
      fetchActivity(sessionId);
    }
  };

  const handleBan = async () => {
    setActionLoading(banModal.id);
    try {
      await fetch(`/api/admin/sessions/${banModal.id}/ban`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          reason: banReason || undefined,
          durationDays: banDuration || undefined,
        }),
      });
      setBanModal({ id: '', open: false });
      setBanReason('');
      setBanDuration(null);
      await fetchSessions();
    } catch (err) {
      console.error('Failed to ban session:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleUnban = async (sessionId: string) => {
    setActionLoading(sessionId);
    try {
      await fetch(`/api/admin/sessions/${sessionId}/unban`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchSessions();
    } catch (err) {
      console.error('Failed to unban session:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleBulkBan = async () => {
    setActionLoading('bulk');
    try {
      await fetch('/api/admin/sessions/bulk-ban', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionIds: Array.from(selectedSessions),
          reason: banReason || undefined,
          durationDays: banDuration || undefined,
        }),
      });
      setBulkBanModal(false);
      setBanReason('');
      setBanDuration(null);
      setSelectedSessions(new Set());
      await fetchSessions();
    } catch (err) {
      console.error('Failed to bulk ban:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const toggleSelectAll = () => {
    if (selectedSessions.size === sessions.length) {
      setSelectedSessions(new Set());
    } else {
      setSelectedSessions(new Set(sessions.map(s => s.id)));
    }
  };

  const toggleSelectSession = (sessionId: string) => {
    const newSelected = new Set(selectedSessions);
    if (newSelected.has(sessionId)) {
      newSelected.delete(sessionId);
    } else {
      newSelected.add(sessionId);
    }
    setSelectedSessions(newSelected);
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString();
  };

  const formatLastSeen = (dateStr: string | null, isOnline: boolean) => {
    if (!dateStr) return '-';
    if (isOnline) {
      const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
      if (seconds < 60) return `${seconds}s ago`;
      return `${Math.floor(seconds / 60)}m ago`;
    }
    return new Date(dateStr).toLocaleString();
  };

  const truncateId = (id: string) => {
    return `${id.substring(0, 8)}...${id.substring(id.length - 4)}`;
  };

  const getDeviceIcon = (deviceType: string | null) => {
    switch (deviceType) {
      case 'mobile':
        return (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
        );
      case 'tablet':
        return (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
        );
      default:
        return (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
        );
    }
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'view':
        return <span className="text-blue-400">👁</span>;
      case 'upvote':
        return <span className="text-green-400">👍</span>;
      case 'comment':
        return <span className="text-yellow-400">💬</span>;
      default:
        return null;
    }
  };

  const formatLocation = (session: Session) => {
    if (!session.country) return '-';
    const flag = countryCodeToFlag(session.country);
    const location = [session.city, session.region].filter(Boolean).join(', ');
    return `${flag} ${location || session.countryName || session.country}`;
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
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-gray-400">
            Manage anonymous sessions. {meta.total} total, {meta.onlineCount} online now.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-gray-800 rounded-lg px-4 py-2">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            <span className="text-green-400 font-semibold">{meta.onlineCount}</span>
            <span className="text-gray-400 text-sm">online</span>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="w-4 h-4 rounded bg-gray-700 border-gray-600"
            />
            <span className="text-sm text-gray-400">Live updates</span>
          </label>
        </div>
      </div>

      {/* Analytics Summary Cards */}
      {analytics && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Total Sessions</p>
            <p className="text-2xl font-bold">{analytics.totalSessions.toLocaleString()}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Return Visitors</p>
            <p className="text-2xl font-bold">{analytics.returnVisitorRate}%</p>
            <p className="text-xs text-gray-500">{analytics.returnVisitors.toLocaleString()} sessions</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Unique Countries</p>
            <p className="text-2xl font-bold">{analytics.uniqueCountries}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Avg Duration</p>
            <p className="text-2xl font-bold">{formatDuration(analytics.avgDurationSeconds)}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Linked Users</p>
            <p className="text-2xl font-bold">{analytics.linkedToUsers.toLocaleString()}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Peak Hour (UTC)</p>
            <p className="text-2xl font-bold">
              {analytics.peakHours.length > 0 ? `${analytics.peakHours[0].hour}:00` : '-'}
            </p>
            {analytics.peakHours.length > 0 && (
              <p className="text-xs text-gray-500">{analytics.peakHours[0].count} active</p>
            )}
          </div>
        </div>
      )}

      {/* World Heat Map */}
      {analytics && analytics.countryDistribution.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-gray-400">Geographic Distribution</h3>
            <button
              onClick={() => setShowMap(!showMap)}
              className="text-xs text-gray-500 hover:text-gray-300"
            >
              {showMap ? 'Hide map' : 'Show map'}
            </button>
          </div>
          {showMap && (
            <Suspense fallback={
              <div className="bg-gray-800 rounded-lg h-[400px] flex items-center justify-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
              </div>
            }>
              <WorldHeatMap
                data={analytics.countryDistribution}
                onCountryClick={(code) => setCountryFilter(countryFilter === code ? '' : code)}
                selectedCountry={countryFilter}
                height={400}
              />
            </Suspense>
          )}
        </div>
      )}

      {/* Top Countries */}
      {analytics && analytics.countryDistribution.length > 0 && (
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-medium text-gray-400 mb-3">Top Countries</h3>
          <div className="flex flex-wrap gap-2">
            {analytics.countryDistribution.map((c) => (
              <button
                key={c.country}
                onClick={() => setCountryFilter(countryFilter === c.country ? '' : c.country)}
                className={`px-3 py-1 rounded-full text-sm transition-colors ${
                  countryFilter === c.country
                    ? 'bg-purple-600 text-white'
                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                }`}
              >
                {countryCodeToFlag(c.country)} {c.countryName || c.country} ({c.count})
              </button>
            ))}
            {countryFilter && (
              <button
                onClick={() => setCountryFilter('')}
                className="px-3 py-1 rounded-full text-sm bg-red-600/20 text-red-400 hover:bg-red-600/30"
              >
                Clear filter
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex gap-2 border-b border-gray-700 pb-2">
        <button
          onClick={() => { setActiveTab('all'); setSelectedSessions(new Set()); }}
          className={`px-4 py-2 rounded-t-lg transition-colors ${
            activeTab === 'all'
              ? 'bg-gray-800 text-white border-b-2 border-purple-500'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          All Sessions
        </button>
        <button
          onClick={() => { setActiveTab('active'); setSelectedSessions(new Set()); }}
          className={`px-4 py-2 rounded-t-lg transition-colors flex items-center gap-2 ${
            activeTab === 'active'
              ? 'bg-gray-800 text-white border-b-2 border-green-500'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          <span className="w-2 h-2 bg-green-500 rounded-full" />
          Online Now ({meta.onlineCount})
        </button>
        <button
          onClick={() => { setActiveTab('banned'); setSelectedSessions(new Set()); }}
          className={`px-4 py-2 rounded-t-lg transition-colors ${
            activeTab === 'banned'
              ? 'bg-gray-800 text-white border-b-2 border-red-500'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          Banned
        </button>
      </div>

      {/* Bulk Actions */}
      {selectedSessions.size > 0 && (
        <div className="flex items-center gap-4 bg-gray-800 rounded-lg p-4">
          <span className="text-gray-300">
            {selectedSessions.size} session{selectedSessions.size !== 1 ? 's' : ''} selected
          </span>
          <button
            onClick={() => setBulkBanModal(true)}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm"
          >
            Ban Selected
          </button>
          <button
            onClick={() => setSelectedSessions(new Set())}
            className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-sm"
          >
            Clear Selection
          </button>
        </div>
      )}

      {sessions.length === 0 ? (
        <div className="bg-gray-800 rounded-lg p-8 text-center">
          <p className="text-gray-400">No sessions found</p>
        </div>
      ) : (
        <div className="bg-gray-800 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-700">
                  <th className="px-4 py-3 text-left">
                    <input
                      type="checkbox"
                      checked={selectedSessions.size === sessions.length && sessions.length > 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded bg-gray-700 border-gray-600"
                    />
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Session ID</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">User</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Status</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Location</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Device</th>
                  <th className="px-4 py-3 text-center text-sm font-medium text-gray-400">Visits</th>
                  <th className="px-4 py-3 text-center text-sm font-medium text-gray-400">Duration</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Last Seen</th>
                  <th className="px-4 py-3 text-right text-sm font-medium text-gray-400">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((session) => (
                  <>
                    <tr
                      key={session.id}
                      className={`border-b border-gray-700/50 hover:bg-gray-700/30 cursor-pointer ${
                        expandedSession === session.id ? 'bg-gray-700/30' : ''
                      }`}
                      onClick={() => handleRowClick(session.id)}
                    >
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedSessions.has(session.id)}
                          onChange={() => toggleSelectSession(session.id)}
                          className="w-4 h-4 rounded bg-gray-700 border-gray-600"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <code className="text-sm bg-gray-700 px-2 py-1 rounded" title={session.id}>
                          {truncateId(session.id)}
                        </code>
                      </td>
                      <td className="px-4 py-3">
                        {session.username ? (
                          <span className="text-purple-400 font-medium">{session.username}</span>
                        ) : (
                          <span className="text-gray-500">Anonymous</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {session.isBanned ? (
                          <div>
                            <span className="px-2 py-1 bg-red-600/20 text-red-400 rounded text-xs flex items-center gap-1 w-fit">
                              <span className="w-2 h-2 bg-red-500 rounded-full" />
                              Banned
                            </span>
                            {session.banReason && (
                              <p className="text-xs text-gray-500 mt-1">{session.banReason}</p>
                            )}
                          </div>
                        ) : session.isOnline ? (
                          <span className="px-2 py-1 bg-green-600/20 text-green-400 rounded text-xs flex items-center gap-1 w-fit">
                            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                            Online
                          </span>
                        ) : (
                          <span className="px-2 py-1 bg-gray-600/20 text-gray-400 rounded text-xs flex items-center gap-1 w-fit">
                            <span className="w-2 h-2 bg-gray-500 rounded-full" />
                            Offline
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm" title={session.timezone || undefined}>
                          {formatLocation(session)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div
                          className="flex items-center gap-2 text-gray-400"
                          title={`${session.browser || 'Unknown'} on ${session.os || 'Unknown'}\n${session.ipAddress || 'No IP'}`}
                        >
                          {getDeviceIcon(session.deviceType)}
                          <span className="text-xs">
                            {session.browser || '-'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {session.visitCount ?? 1}
                      </td>
                      <td className="px-4 py-3 text-center text-sm text-gray-400">
                        {formatDuration(session.durationSeconds)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-400">
                        {formatLastSeen(session.lastSeenAt, session.isOnline)}
                      </td>
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-2">
                          {session.isBanned ? (
                            <button
                              onClick={() => handleUnban(session.id)}
                              disabled={actionLoading === session.id}
                              className="px-3 py-1 bg-yellow-600 hover:bg-yellow-700 text-white rounded text-sm disabled:opacity-50"
                            >
                              Unban
                            </button>
                          ) : (
                            <button
                              onClick={() => setBanModal({ id: session.id, open: true })}
                              disabled={actionLoading === session.id}
                              className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-sm disabled:opacity-50"
                            >
                              Ban
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {expandedSession === session.id && (
                      <tr key={`${session.id}-activity`}>
                        <td colSpan={10} className="bg-gray-900 px-4 py-4">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <h4 className="text-sm font-medium text-gray-300">Recent Activity</h4>
                              <div className="flex items-center gap-4 text-xs text-gray-500">
                                {session.ipAddress && (
                                  <span>IP: {session.ipAddress}</span>
                                )}
                                {session.timezone && (
                                  <span>TZ: {session.timezone}</span>
                                )}
                                {session.firstSeenAt && (
                                  <span>First seen: {formatDate(session.firstSeenAt)}</span>
                                )}
                              </div>
                            </div>
                            {activityLoading === session.id ? (
                              <div className="flex items-center gap-2 text-gray-400">
                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-purple-500"></div>
                                Loading activity...
                              </div>
                            ) : activityData[session.id]?.length ? (
                              <div className="space-y-2 max-h-48 overflow-y-auto">
                                {activityData[session.id].map((item, idx) => (
                                  <div
                                    key={`${item.type}-${item.id}-${idx}`}
                                    className="flex items-center gap-3 text-sm bg-gray-800 rounded px-3 py-2"
                                  >
                                    {getActivityIcon(item.type)}
                                    <span className="text-gray-300 capitalize">{item.type}</span>
                                    <span className="text-gray-500">-</span>
                                    <span className="text-gray-400 truncate flex-1">
                                      {item.mediaTitle || `Media #${item.mediaId}`}
                                    </span>
                                    {item.type === 'comment' && item.content && (
                                      <span className="text-gray-500 truncate max-w-xs">
                                        "{item.content.substring(0, 50)}..."
                                      </span>
                                    )}
                                    <span className="text-gray-500 text-xs">
                                      {formatDate(item.createdAt)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-gray-500 text-sm">No activity recorded</p>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Single Ban Modal */}
      {banModal.open && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold mb-4">Ban Session</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Reason (optional)
                </label>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  placeholder="e.g., Spam, abuse, etc."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Duration
                </label>
                <select
                  value={banDuration || ''}
                  onChange={(e) => setBanDuration(e.target.value ? parseInt(e.target.value) : null)}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">Permanent</option>
                  <option value="1">1 day</option>
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setBanModal({ id: '', open: false });
                  setBanReason('');
                  setBanDuration(null);
                }}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleBan}
                disabled={actionLoading === banModal.id}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50"
              >
                Ban Session
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Ban Modal */}
      {bulkBanModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold mb-4">
              Ban {selectedSessions.size} Session{selectedSessions.size !== 1 ? 's' : ''}
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Reason (optional)
                </label>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  placeholder="e.g., Spam, abuse, etc."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  Duration
                </label>
                <select
                  value={banDuration || ''}
                  onChange={(e) => setBanDuration(e.target.value ? parseInt(e.target.value) : null)}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">Permanent</option>
                  <option value="1">1 day</option>
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setBulkBanModal(false);
                  setBanReason('');
                  setBanDuration(null);
                }}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleBulkBan}
                disabled={actionLoading === 'bulk'}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50"
              >
                Ban {selectedSessions.size} Session{selectedSessions.size !== 1 ? 's' : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
