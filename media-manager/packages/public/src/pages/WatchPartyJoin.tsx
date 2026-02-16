import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useApi } from '../hooks/useApi';
import { LoginModal } from '../components/LoginModal';
import { RegisterModal } from '../components/RegisterModal';

export function WatchPartyJoin() {
  const { inviteCode } = useParams<{ inviteCode: string }>();
  const navigate = useNavigate();
  const { user, isApproved, isLoading: authLoading } = useAuth();
  const { get } = useApi();

  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);

  // Join party when authenticated
  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      // Not logged in - show login prompt
      return;
    }

    if (!isApproved) {
      // Not approved
      setError('Your account is pending approval. Please wait for approval to join watch parties.');
      return;
    }

    if (!inviteCode) {
      setError('Invalid invite link');
      return;
    }

    // Attempt to join
    const joinParty = async () => {
      setIsJoining(true);
      setError(null);

      try {
        const response = await get<{ partyId: number; success: boolean }>(
          `/api/watch-party/join/${inviteCode}`
        );

        if (response.success && response.partyId) {
          navigate(`/watch-party/${response.partyId}`, { replace: true });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to join party');
      } finally {
        setIsJoining(false);
      }
    };

    joinParty();
  }, [user, isApproved, authLoading, inviteCode, get, navigate]);

  // Loading state
  if (authLoading || isJoining) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-gray-400 mt-4">
            {authLoading ? 'Loading...' : 'Joining party...'}
          </p>
        </div>
      </div>
    );
  }

  // Not logged in
  if (!user) {
    return (
      <div className="p-6">
        <div className="max-w-md mx-auto text-center py-16">
          <svg className="w-16 h-16 mx-auto text-purple-500 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
          </svg>
          <h1 className="text-2xl font-bold text-white mb-2">Join Watch Party</h1>
          <p className="text-gray-400 mb-6">
            Sign in to join this watch party and watch together with friends.
          </p>
          <div className="bg-gray-800 rounded-lg px-4 py-3 mb-6">
            <p className="text-xs text-gray-500">Invite Code</p>
            <p className="text-lg font-mono text-purple-400">{inviteCode}</p>
          </div>
          <div className="flex flex-col items-center gap-3">
            <button
              onClick={() => setShowLoginModal(true)}
              className="w-full max-w-xs px-6 py-2 text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 rounded-lg transition-colors"
            >
              Sign In
            </button>
            <button
              onClick={() => setShowRegisterModal(true)}
              className="text-sm text-gray-400 hover:text-white transition-colors"
            >
              Don't have an account? Register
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

  // Error state
  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center max-w-md">
          <svg className="w-16 h-16 mx-auto text-red-500 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <h2 className="text-xl font-bold text-white mb-2">Unable to Join</h2>
          <p className="text-gray-400 mb-6">{error}</p>
          <div className="flex flex-col items-center gap-3">
            <button
              onClick={() => window.location.reload()}
              className="text-purple-400 hover:text-purple-300"
            >
              Try Again
            </button>
            <button
              onClick={() => navigate('/watch-party')}
              className="text-gray-400 hover:text-white"
            >
              Back to Lobby
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Default loading
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-gray-400 mt-4">Joining party...</p>
      </div>
    </div>
  );
}
