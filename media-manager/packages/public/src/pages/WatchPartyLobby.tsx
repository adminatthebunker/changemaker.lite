import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from '../hooks/useApi';
import { CreateWatchPartyModal } from '../components/CreateWatchPartyModal';
import { LoginModal } from '../components/LoginModal';
import { RegisterModal } from '../components/RegisterModal';
import type { WatchPartiesResponse, WatchPartyListItem } from '../types';

export function WatchPartyLobby() {
  const { user, isApproved } = useAuth();
  const { get, del } = useApi();
  const navigate = useNavigate();

  const [parties, setParties] = useState<WatchPartiesResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [isCleaningUp, setIsCleaningUp] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState<string | null>(null);

  // Fetch user's parties
  useEffect(() => {
    if (!user || !isApproved) {
      setIsLoading(false);
      return;
    }

    const fetchParties = async () => {
      setIsLoading(true);
      try {
        const response = await get<WatchPartiesResponse>('/api/watch-party');
        setParties(response);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load parties');
      } finally {
        setIsLoading(false);
      }
    };

    fetchParties();
  }, [user, isApproved, get]);

  const handlePartyCreated = (partyId: number) => {
    navigate(`/watch-party/${partyId}`);
  };

  const handleCleanup = async () => {
    setIsCleaningUp(true);
    setCleanupMessage(null);
    try {
      const response = await del<{ success: boolean; deleted: number; message: string }>(
        '/api/watch-party/cleanup?daysOld=0'
      );
      setCleanupMessage(response.message);
      // Refresh the parties list
      if (response.deleted > 0) {
        const refreshed = await get<WatchPartiesResponse>('/api/watch-party');
        setParties(refreshed);
      }
    } catch (err) {
      setCleanupMessage(err instanceof Error ? err.message : 'Failed to clean up parties');
    } finally {
      setIsCleaningUp(false);
      // Clear message after 5 seconds
      setTimeout(() => setCleanupMessage(null), 5000);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'waiting':
        return <span className="px-2 py-0.5 text-xs rounded-full bg-yellow-500/20 text-yellow-400">Waiting</span>;
      case 'active':
        return <span className="px-2 py-0.5 text-xs rounded-full bg-green-500/20 text-green-400">Playing</span>;
      case 'paused':
        return <span className="px-2 py-0.5 text-xs rounded-full bg-blue-500/20 text-blue-400">Paused</span>;
      case 'ended':
        return <span className="px-2 py-0.5 text-xs rounded-full bg-gray-500/20 text-gray-400">Ended</span>;
      default:
        return null;
    }
  };

  const renderPartyCard = (party: WatchPartyListItem) => (
    <button
      key={party.id}
      onClick={() => navigate(`/watch-party/${party.id}`)}
      disabled={party.status === 'ended'}
      className="w-full bg-gray-800 rounded-lg p-4 hover:bg-gray-750 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <div className="flex gap-4">
        {/* Thumbnail */}
        <div className="w-32 h-20 bg-gray-700 rounded overflow-hidden flex-shrink-0">
          {party.media?.thumbnailPath ? (
            <img
              src={`/api/public/media/${party.media.id}/thumbnail`}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <svg className="w-8 h-8 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-medium text-white truncate">
              {party.media?.filename || 'Unknown video'}
            </h3>
            {getStatusBadge(party.status)}
          </div>

          <p className="text-xs text-gray-400 mt-1">
            Host: {party.host?.username || 'Unknown'}
            {party.isHost && <span className="text-purple-400"> (You)</span>}
          </p>

          <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
              {party.participantCount}/{party.maxParticipants}
            </span>
            <span>Code: {party.inviteCode}</span>
          </div>
        </div>
      </div>
    </button>
  );

  // Not logged in
  if (!user) {
    return (
      <div className="p-6">
        <div className="max-w-2xl mx-auto text-center py-16">
          <svg className="w-16 h-16 mx-auto text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
          </svg>
          <h1 className="text-2xl font-bold text-white mb-2">Watch Party</h1>
          <p className="text-gray-400 mb-6">
            Watch videos together with friends in real-time. Sign in to create or join a watch party.
          </p>
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={() => setShowLoginModal(true)}
              className="px-6 py-2 text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 rounded-lg transition-colors"
            >
              Sign In
            </button>
            <button
              onClick={() => setShowRegisterModal(true)}
              className="px-6 py-2 text-sm font-medium text-gray-300 hover:text-white transition-colors"
            >
              Create Account
            </button>
          </div>
        </div>

        <LoginModal
          isOpen={showLoginModal}
          onClose={() => setShowLoginModal(false)}
          onSwitchToRegister={() => {
            setShowLoginModal(false);
            setShowRegisterModal(true);
          }}
        />
        <RegisterModal
          isOpen={showRegisterModal}
          onClose={() => setShowRegisterModal(false)}
          onSwitchToLogin={() => {
            setShowRegisterModal(false);
            setShowLoginModal(true);
          }}
        />
      </div>
    );
  }

  // Not approved
  if (!isApproved) {
    return (
      <div className="p-6">
        <div className="max-w-2xl mx-auto text-center py-16">
          <svg className="w-16 h-16 mx-auto text-yellow-500 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <h1 className="text-2xl font-bold text-white mb-2">Account Pending</h1>
          <p className="text-gray-400">
            Your account is pending approval. Watch Party features will be available once approved.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white">Watch Party</h1>
            <p className="text-sm text-gray-400 mt-1">Watch videos together with friends</p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/watch-party/history"
              className="flex items-center gap-2 text-gray-400 hover:text-white px-3 py-2 rounded-lg transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              History
            </Link>
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-lg transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Create Party
            </button>
          </div>
        </div>

        {/* Loading */}
        {isLoading && (
          <div className="text-center py-12">
            <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-gray-400 mt-4">Loading parties...</p>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="bg-red-500/20 border border-red-500/50 rounded-lg px-4 py-3 mb-6">
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        {/* Parties list */}
        {!isLoading && parties && (
          <div className="space-y-8">
            {/* Hosted parties */}
            {parties.hosted.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold text-white">Your Parties</h2>
                  {parties.hosted.some(p => p.status === 'ended') && (
                    <button
                      onClick={handleCleanup}
                      disabled={isCleaningUp}
                      className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-300 disabled:opacity-50 transition-colors"
                      title="Remove all ended parties"
                    >
                      {isCleaningUp ? (
                        <>
                          <div className="w-3 h-3 border border-gray-400 border-t-transparent rounded-full animate-spin" />
                          Cleaning...
                        </>
                      ) : (
                        <>
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          Clear old parties
                        </>
                      )}
                    </button>
                  )}
                </div>
                {cleanupMessage && (
                  <div className="mb-3 px-3 py-2 text-xs text-gray-300 bg-gray-800 rounded-lg">
                    {cleanupMessage}
                  </div>
                )}
                <div className="space-y-3">
                  {parties.hosted.map(renderPartyCard)}
                </div>
              </section>
            )}

            {/* Joined parties */}
            {parties.joined.length > 0 && (
              <section>
                <h2 className="text-lg font-semibold text-white mb-4">Joined Parties</h2>
                <div className="space-y-3">
                  {parties.joined.map(renderPartyCard)}
                </div>
              </section>
            )}

            {/* Empty state */}
            {parties.hosted.length === 0 && parties.joined.length === 0 && (
              <div className="text-center py-12">
                <svg className="w-16 h-16 mx-auto text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                <p className="text-gray-400 mb-4">No active watch parties</p>
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="text-purple-400 hover:text-purple-300 text-sm"
                >
                  Create your first party
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create modal */}
      <CreateWatchPartyModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreated={handlePartyCreated}
      />
    </div>
  );
}
