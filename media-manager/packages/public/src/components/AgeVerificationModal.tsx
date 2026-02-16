import { useAgeVerification } from '../contexts/AgeVerificationContext';
import { useAuth } from '../contexts/AuthContext';

interface AgeVerificationModalProps {
  onOpenLogin: () => void;
  onOpenRegister: () => void;
}

export function AgeVerificationModal({ onOpenLogin, onOpenRegister }: AgeVerificationModalProps) {
  const { mode, showVerificationModal, acceptChallenge } = useAgeVerification();
  const { user } = useAuth();

  if (!showVerificationModal) return null;

  const handleExit = () => {
    window.location.href = 'https://google.com';
  };

  // Challenge mode: Simple "I am 18+" button
  if (mode === 'challenge') {
    return (
      <div className="fixed inset-0 bg-black/95 flex items-center justify-center z-[100] p-4">
        <div className="bg-gray-900 rounded-xl w-full max-w-md overflow-hidden text-center border border-gray-700">
          <div className="p-8">
            {/* Warning Icon */}
            <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>

            <h2 className="text-2xl font-bold text-white mb-4">Age Verification Required</h2>
            <p className="text-gray-400 mb-6">
              This website contains adult content. You must be at least 18 years old to enter.
            </p>

            <div className="space-y-3">
              <button
                onClick={acceptChallenge}
                className="w-full px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium transition-colors"
              >
                I am 18 or older - Enter
              </button>
              <button
                onClick={handleExit}
                className="w-full px-6 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-medium transition-colors"
              >
                I am under 18 - Exit
              </button>
            </div>

            <p className="text-xs text-gray-500 mt-6">
              By entering, you confirm you are of legal age in your jurisdiction.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Verified mode: Require account login
  if (mode === 'verified') {
    return (
      <div className="fixed inset-0 bg-black/95 flex items-center justify-center z-[100] p-4">
        <div className="bg-gray-900 rounded-xl w-full max-w-md overflow-hidden text-center border border-gray-700">
          <div className="p-8">
            {/* Lock Icon */}
            <div className="w-20 h-20 bg-purple-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>

            <h2 className="text-2xl font-bold text-white mb-4">Account Required</h2>

            {user ? (
              // User is logged in but not approved
              <>
                <p className="text-gray-400 mb-6">
                  Your account is pending approval. You'll be able to access content once an administrator approves your account.
                </p>
                <div className="bg-yellow-500/20 border border-yellow-500/50 rounded-lg p-4 mb-6">
                  <p className="text-yellow-400 text-sm">
                    Logged in as <span className="font-medium">{user.username}</span>
                  </p>
                  <p className="text-yellow-400/70 text-xs mt-1">Status: Pending Approval</p>
                </div>
                <button
                  onClick={handleExit}
                  className="text-gray-500 hover:text-gray-400 text-sm transition-colors"
                >
                  Exit Site
                </button>
              </>
            ) : (
              // User is not logged in
              <>
                <p className="text-gray-400 mb-6">
                  This content is only available to verified members. Please sign in or create an account to continue.
                </p>
                <div className="space-y-3">
                  <button
                    onClick={onOpenLogin}
                    className="w-full px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium transition-colors"
                  >
                    Sign In
                  </button>
                  <button
                    onClick={onOpenRegister}
                    className="w-full px-6 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-medium transition-colors"
                  >
                    Create Account
                  </button>
                </div>
                <button
                  onClick={handleExit}
                  className="mt-4 text-gray-500 hover:text-gray-400 text-sm transition-colors"
                >
                  Exit Site
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
