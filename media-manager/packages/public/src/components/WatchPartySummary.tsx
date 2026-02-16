import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from '../hooks/useApi';

interface ParticipantDetail {
  userId: number;
  username: string;
  watchTimeSeconds: number;
  chatMessageCount: number;
  reactionCount: number;
}

interface SummaryStats {
  totalWatchTimeSeconds: number;
  peakParticipantCount: number;
  totalParticipants: number;
  chatMessageCount: number;
  reactionCount: number;
  mostActiveChatter?: { userId: number; username: string; messageCount: number };
  mostUsedReaction?: { emoji: string; reactionType: string; count: number };
  participantDetails: ParticipantDetail[];
}

interface SummaryResponse {
  partyId: number;
  media: {
    id: number;
    filename: string;
    thumbnailPath: string | null;
    durationSeconds: number | null;
  } | null;
  host: {
    id: number;
    username: string;
  } | null;
  startedAt: string | null;
  endedAt: string | null;
  summary: SummaryStats | null;
}

export function WatchPartySummary() {
  const { partyId } = useParams<{ partyId: string }>();
  const { user } = useAuth();
  const { get } = useApi();

  const [data, setData] = useState<SummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!partyId) return;

    const fetchSummary = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await get<SummaryResponse>(`/api/watch-party/${partyId}/summary`);
        setData(response);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load summary');
      } finally {
        setIsLoading(false);
      }
    };

    fetchSummary();
  }, [partyId, get]);

  const formatDuration = (seconds: number): string => {
    if (seconds < 60) return `${seconds}s`;
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}h ${mins}m`;
    }
    return `${mins}m`;
  };

  const formatDateTime = (dateString: string | null): string => {
    if (!dateString) return 'Unknown';
    return new Date(dateString).toLocaleString();
  };

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-900">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-gray-400 mt-4">Loading summary...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-900">
        <div className="text-center max-w-md">
          <svg className="w-16 h-16 mx-auto text-red-500 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <h2 className="text-xl font-bold text-white mb-2">Unable to Load Summary</h2>
          <p className="text-gray-400 mb-6">{error || 'Summary not found'}</p>
          <Link to="/watch-party/history" className="text-purple-400 hover:text-purple-300">
            Back to History
          </Link>
        </div>
      </div>
    );
  }

  const { summary, media, host } = data;

  return (
    <div className="min-h-screen bg-gray-900 py-8 px-4">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Link
            to="/watch-party/history"
            className="text-gray-400 hover:text-white transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </Link>
          <h1 className="text-2xl font-bold text-white">Party Summary</h1>
        </div>

        {/* Media card */}
        <div className="bg-gray-800 rounded-xl p-6 mb-6">
          <div className="flex gap-4">
            {/* Thumbnail */}
            <div className="w-40 h-24 bg-gray-700 rounded-lg overflow-hidden flex-shrink-0">
              {media?.thumbnailPath ? (
                <img
                  src={`/api/public/media/${media.id}/thumbnail`}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <svg className="w-10 h-10 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                </div>
              )}
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-semibold text-white truncate">
                {media?.filename || 'Unknown video'}
              </h2>
              <p className="text-sm text-gray-400 mt-1">
                Hosted by {host?.username || 'Unknown'}
                {user?.id === host?.id && <span className="text-purple-400"> (You)</span>}
              </p>
              <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                <span>Started: {formatDateTime(data.startedAt)}</span>
                <span>Ended: {formatDateTime(data.endedAt)}</span>
              </div>
            </div>
          </div>
        </div>

        {summary ? (
          <>
            {/* Stats grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-gray-800 rounded-xl p-4 text-center">
                <div className="text-3xl font-bold text-white mb-1">
                  {summary.totalParticipants}
                </div>
                <div className="text-sm text-gray-400">Participants</div>
              </div>
              <div className="bg-gray-800 rounded-xl p-4 text-center">
                <div className="text-3xl font-bold text-white mb-1">
                  {formatDuration(summary.totalWatchTimeSeconds)}
                </div>
                <div className="text-sm text-gray-400">Duration</div>
              </div>
              <div className="bg-gray-800 rounded-xl p-4 text-center">
                <div className="text-3xl font-bold text-white mb-1">
                  {summary.chatMessageCount}
                </div>
                <div className="text-sm text-gray-400">Messages</div>
              </div>
              <div className="bg-gray-800 rounded-xl p-4 text-center">
                <div className="text-3xl font-bold text-white mb-1">
                  {summary.reactionCount}
                </div>
                <div className="text-sm text-gray-400">Reactions</div>
              </div>
            </div>

            {/* Highlights */}
            {(summary.mostActiveChatter || summary.mostUsedReaction) && (
              <div className="bg-gray-800 rounded-xl p-6 mb-6">
                <h3 className="text-lg font-semibold text-white mb-4">Highlights</h3>
                <div className="space-y-3">
                  {summary.mostActiveChatter && (
                    <div className="flex items-center justify-between bg-gray-700/50 rounded-lg px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="text-2xl">💬</span>
                        <div>
                          <div className="text-sm font-medium text-white">Most Active Chatter</div>
                          <div className="text-xs text-gray-400">
                            {summary.mostActiveChatter.messageCount} messages
                          </div>
                        </div>
                      </div>
                      <div className="text-sm font-medium text-purple-400">
                        {summary.mostActiveChatter.username}
                      </div>
                    </div>
                  )}
                  {summary.mostUsedReaction && (
                    <div className="flex items-center justify-between bg-gray-700/50 rounded-lg px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="text-2xl">{summary.mostUsedReaction.emoji}</span>
                        <div>
                          <div className="text-sm font-medium text-white">Most Popular Reaction</div>
                          <div className="text-xs text-gray-400">
                            Used {summary.mostUsedReaction.count} times
                          </div>
                        </div>
                      </div>
                      <div className="text-sm font-medium text-purple-400">
                        {summary.mostUsedReaction.emoji}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Participant breakdown */}
            <div className="bg-gray-800 rounded-xl p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Participant Activity</h3>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-xs text-gray-400 border-b border-gray-700">
                      <th className="text-left py-2 px-3">User</th>
                      <th className="text-center py-2 px-3">Watch Time</th>
                      <th className="text-center py-2 px-3">Messages</th>
                      <th className="text-center py-2 px-3">Reactions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.participantDetails.map((p) => (
                      <tr key={p.userId} className="border-b border-gray-700/50">
                        <td className="py-3 px-3">
                          <span className="text-sm text-white">
                            {p.username}
                            {p.userId === user?.id && (
                              <span className="text-purple-400 ml-1">(You)</span>
                            )}
                            {p.userId === host?.id && (
                              <span className="text-xs text-yellow-400 ml-1">Host</span>
                            )}
                          </span>
                        </td>
                        <td className="text-center py-3 px-3 text-sm text-gray-300">
                          {formatDuration(p.watchTimeSeconds)}
                        </td>
                        <td className="text-center py-3 px-3 text-sm text-gray-300">
                          {p.chatMessageCount}
                        </td>
                        <td className="text-center py-3 px-3 text-sm text-gray-300">
                          {p.reactionCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="bg-gray-800 rounded-xl p-6 text-center">
            <svg className="w-12 h-12 mx-auto text-gray-600 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-gray-400">No summary data available for this party.</p>
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-center gap-4 mt-8">
          <Link
            to="/watch-party"
            className="px-6 py-2 text-sm bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
          >
            Start New Party
          </Link>
          <Link
            to="/watch-party/history"
            className="px-6 py-2 text-sm bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
          >
            View History
          </Link>
        </div>
      </div>
    </div>
  );
}
