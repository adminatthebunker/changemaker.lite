import { useEffect, useState } from 'react';

interface ContentReport {
  id: number;
  mediaId: number;
  sessionId: string | null;
  userId: number | null;
  reportType: 'inappropriate' | 'spam' | 'copyright' | 'illegal' | 'false_info' | 'other';
  description: string | null;
  status: 'pending' | 'reviewed' | 'actioned' | 'dismissed';
  resolvedBy: number | null;
  resolvedAt: string | null;
  resolutionNotes: string | null;
  createdAt: string;
  mediaFilename: string | null;
  mediaCategory: string | null;
  mediaThumbnailPath: string | null;
  reporterUsername: string | null;
}

interface ReportStats {
  pending: number;
  reviewed: number;
  actioned: number;
  dismissed: number;
  total: number;
  byType: Record<string, number>;
}

interface ReportsTabProps {
  onPendingCountChange?: (count: number) => void;
}

const REPORT_TYPE_LABELS: Record<string, string> = {
  inappropriate: 'Inappropriate',
  spam: 'Spam',
  copyright: 'Copyright',
  illegal: 'Illegal',
  false_info: 'False Info',
  other: 'Other',
};

const REPORT_STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-600/20 text-yellow-400 border-yellow-600/50',
  reviewed: 'bg-blue-600/20 text-blue-400 border-blue-600/50',
  actioned: 'bg-green-600/20 text-green-400 border-green-600/50',
  dismissed: 'bg-gray-600/20 text-gray-400 border-gray-600/50',
};

export function ReportsTab({ onPendingCountChange }: ReportsTabProps) {
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [reportStats, setReportStats] = useState<ReportStats | null>(null);
  const [reportFilter, setReportFilter] = useState<'pending' | 'reviewed' | 'actioned' | 'dismissed' | 'all'>('pending');
  const [reportActionLoading, setReportActionLoading] = useState<number | null>(null);
  const [showBanModal, setShowBanModal] = useState<number | null>(null);
  const [banReason, setBanReason] = useState('');
  const [showActionModal, setShowActionModal] = useState<number | null>(null);
  const [actionNotes, setActionNotes] = useState('');
  const [lockMediaOnAction, setLockMediaOnAction] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchReports = async () => {
    try {
      const endpoint = `/api/admin/reports?status=${reportFilter}`;
      const response = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setReports(data.data || []);
    } catch (err) {
      console.error('Failed to fetch reports:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchReportStats = async () => {
    try {
      const response = await fetch('/api/admin/reports/stats', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setReportStats(data);
      onPendingCountChange?.(data.pending || 0);
    } catch (err) {
      console.error('Failed to fetch report stats:', err);
    }
  };

  const handleReportAction = async (reportId: number, action: 'review' | 'action' | 'dismiss', options?: { notes?: string; lockMedia?: boolean }) => {
    setReportActionLoading(reportId);
    try {
      await fetch(`/api/admin/reports/${reportId}/${action}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(options || {}),
      });
      await fetchReports();
      await fetchReportStats();
      setShowActionModal(null);
      setActionNotes('');
      setLockMediaOnAction(false);
    } catch (err) {
      console.error(`Failed to ${action} report:`, err);
    } finally {
      setReportActionLoading(null);
    }
  };

  const handleBanReporter = async (reportId: number) => {
    setReportActionLoading(reportId);
    try {
      await fetch(`/api/admin/reports/${reportId}/ban-reporter`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: banReason || 'Malicious report' }),
      });
      await fetchReports();
      await fetchReportStats();
      setShowBanModal(null);
      setBanReason('');
    } catch (err) {
      console.error('Failed to ban reporter:', err);
    } finally {
      setReportActionLoading(null);
    }
  };

  useEffect(() => {
    fetchReports();
    fetchReportStats();
  }, [reportFilter]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex items-center justify-end">
        <select
          value={reportFilter}
          onChange={(e) => setReportFilter(e.target.value as typeof reportFilter)}
          className="bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
        >
          <option value="pending">Pending</option>
          <option value="reviewed">Under Review</option>
          <option value="actioned">Actioned</option>
          <option value="dismissed">Dismissed</option>
          <option value="all">All Reports</option>
        </select>
      </div>

      {/* Report Stats */}
      {reportStats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-gray-800 rounded-lg p-4 border-l-4 border-yellow-500">
            <p className="text-sm text-gray-400">Pending</p>
            <p className="text-2xl font-bold text-yellow-400">{reportStats.pending}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border-l-4 border-blue-500">
            <p className="text-sm text-gray-400">Under Review</p>
            <p className="text-2xl font-bold text-blue-400">{reportStats.reviewed}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border-l-4 border-green-500">
            <p className="text-sm text-gray-400">Actioned</p>
            <p className="text-2xl font-bold text-green-400">{reportStats.actioned}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border-l-4 border-gray-500">
            <p className="text-sm text-gray-400">Dismissed</p>
            <p className="text-2xl font-bold text-gray-400">{reportStats.dismissed}</p>
          </div>
        </div>
      )}

      {/* Reports List */}
      {reports.length === 0 ? (
        <div className="bg-gray-800 rounded-lg p-8 text-center">
          <p className="text-gray-400">
            {reportFilter === 'pending'
              ? 'No pending reports'
              : reportFilter === 'reviewed'
              ? 'No reports under review'
              : reportFilter === 'actioned'
              ? 'No actioned reports'
              : reportFilter === 'dismissed'
              ? 'No dismissed reports'
              : 'No reports found'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => (
            <div key={report.id} className="bg-gray-800 rounded-lg p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <span className={`px-2 py-1 rounded text-xs border ${REPORT_STATUS_COLORS[report.status]}`}>
                      {report.status.charAt(0).toUpperCase() + report.status.slice(1)}
                    </span>
                    <span className="px-2 py-1 bg-purple-600/20 text-purple-400 rounded text-xs border border-purple-600/50">
                      {REPORT_TYPE_LABELS[report.reportType]}
                    </span>
                    {report.reporterUsername ? (
                      <span className="text-sm text-purple-400">@{report.reporterUsername}</span>
                    ) : report.sessionId ? (
                      <span className="text-sm text-gray-400">
                        Session: <code className="bg-gray-700 px-1 rounded">{report.sessionId.slice(0, 8)}...</code>
                      </span>
                    ) : (
                      <span className="text-sm text-gray-400">Anonymous</span>
                    )}
                    <span className="text-sm text-gray-500">{new Date(report.createdAt).toLocaleString()}</span>
                  </div>

                  {report.mediaFilename && (
                    <p className="text-sm text-purple-400 mb-2">
                      Video: {report.mediaFilename}
                      <span className="text-gray-500 ml-2">({report.mediaCategory})</span>
                    </p>
                  )}

                  {report.description && (
                    <p className="text-white bg-gray-700/50 rounded-lg p-3 mb-2">{report.description}</p>
                  )}

                  {report.resolutionNotes && (
                    <p className="text-sm text-gray-400 mt-2">
                      <span className="font-medium">Resolution:</span> {report.resolutionNotes}
                    </p>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex flex-col gap-2">
                  {report.status === 'pending' && (
                    <>
                      <button
                        onClick={() => handleReportAction(report.id, 'review')}
                        disabled={reportActionLoading === report.id}
                        className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm disabled:opacity-50"
                      >
                        Review
                      </button>
                      <button
                        onClick={() => setShowActionModal(report.id)}
                        disabled={reportActionLoading === report.id}
                        className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-sm disabled:opacity-50"
                      >
                        Action
                      </button>
                      <button
                        onClick={() => handleReportAction(report.id, 'dismiss')}
                        disabled={reportActionLoading === report.id}
                        className="px-3 py-1 bg-gray-600 hover:bg-gray-500 text-white rounded text-sm disabled:opacity-50"
                      >
                        Dismiss
                      </button>
                      <button
                        onClick={() => setShowBanModal(report.id)}
                        disabled={reportActionLoading === report.id}
                        className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-sm disabled:opacity-50"
                      >
                        Ban Reporter
                      </button>
                    </>
                  )}

                  {report.status === 'reviewed' && (
                    <>
                      <button
                        onClick={() => setShowActionModal(report.id)}
                        disabled={reportActionLoading === report.id}
                        className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-sm disabled:opacity-50"
                      >
                        Action
                      </button>
                      <button
                        onClick={() => handleReportAction(report.id, 'dismiss')}
                        disabled={reportActionLoading === report.id}
                        className="px-3 py-1 bg-gray-600 hover:bg-gray-500 text-white rounded text-sm disabled:opacity-50"
                      >
                        Dismiss
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Action Modal */}
      {showActionModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-gray-800">
              <h3 className="text-lg font-semibold text-white">Action Report</h3>
              <button
                onClick={() => { setShowActionModal(null); setActionNotes(''); setLockMediaOnAction(false); }}
                className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-2">Resolution Notes (optional)</label>
                <textarea
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  className="w-full bg-gray-800 text-white rounded-lg px-3 py-2 border border-gray-700 focus:outline-none focus:border-purple-500 resize-none"
                  rows={3}
                  placeholder="Add notes about the action taken..."
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={lockMediaOnAction}
                  onChange={(e) => setLockMediaOnAction(e.target.checked)}
                  className="w-4 h-4 rounded bg-gray-700 border-gray-600 text-purple-600 focus:ring-purple-500"
                />
                <span className="text-gray-300">Lock the reported video (prevent public access)</span>
              </label>
              <div className="flex gap-3">
                <button
                  onClick={() => { setShowActionModal(null); setActionNotes(''); setLockMediaOnAction(false); }}
                  className="flex-1 px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleReportAction(showActionModal, 'action', { notes: actionNotes, lockMedia: lockMediaOnAction })}
                  disabled={reportActionLoading === showActionModal}
                  className="flex-1 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg disabled:opacity-50"
                >
                  Confirm Action
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ban Reporter Modal */}
      {showBanModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-gray-800">
              <h3 className="text-lg font-semibold text-white">Ban Reporter</h3>
              <button
                onClick={() => { setShowBanModal(null); setBanReason(''); }}
                className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-4 space-y-4">
              <p className="text-sm text-gray-400">
                This will ban the reporter for submitting a malicious or false report.
              </p>
              <div>
                <label className="block text-sm text-gray-400 mb-2">Ban Reason</label>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  className="w-full bg-gray-800 text-white rounded-lg px-3 py-2 border border-gray-700 focus:outline-none focus:border-purple-500"
                  placeholder="Malicious report"
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => { setShowBanModal(null); setBanReason(''); }}
                  className="flex-1 px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleBanReporter(showBanModal)}
                  disabled={reportActionLoading === showBanModal}
                  className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50"
                >
                  Ban Reporter
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
