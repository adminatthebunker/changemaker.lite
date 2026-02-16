import { useState } from 'react';
import { Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SFWProvider } from './contexts/SFWContext';
import { ToastProvider } from './contexts/ToastContext';
import { OrganizePublishProvider } from './contexts/OrganizePublishContext';
import Dashboard from './pages/Dashboard';
import Library from './pages/Library';
import PublicMedia from './pages/PublicMedia';
import Jobs from './pages/Jobs';
import Fractal from './pages/Fractal';
import Login from './pages/Login';
import Users from './pages/Users';
import TrustAndSafety from './pages/TrustAndSafety';
import FeaturedPlaylists from './pages/FeaturedPlaylists';
import Ads from './pages/Ads';
import Payments from './pages/Payments';
import Tags from './pages/Tags';
import Inbox from './pages/Inbox';
import Fetch from './pages/Fetch';
// DigestReview functionality moved to Fractal page (Abstract section)
// GanAnime functionality moved to Fractal page (GAN Anime tab)
import { Sidebar } from './components/Sidebar';
import { MobileTopBar } from './components/MobileTopBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileSidebarDrawer } from './components/MobileSidebarDrawer';
import { MobileNavProvider } from './contexts/MobileNavContext';

const BANNER_DISMISSED_KEY = 'dev-banner-dismissed';

function DevelopmentBanner() {
  const [isDismissed, setIsDismissed] = useState(() => {
    return localStorage.getItem(BANNER_DISMISSED_KEY) === 'true';
  });

  if (isDismissed) return null;

  const handleDismiss = () => {
    setIsDismissed(true);
    localStorage.setItem(BANNER_DISMISSED_KEY, 'true');
  };

  return (
    <div className="bg-amber-600 text-white px-4 py-2 flex items-center justify-between">
      <div className="flex items-center gap-2 flex-1 justify-center">
        <svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
        </svg>
        <span className="font-medium">
          Horny Curator is under heavy development - all systems are subject to change without warning. Luckily it's not SaaS, so if you like this version, just don't update 😏
        </span>
      </div>
      <button
        onClick={handleDismiss}
        className="ml-4 p-1 hover:bg-amber-700 rounded transition-colors"
        aria-label="Dismiss banner"
      >
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Require admin role for admin panel
  if (user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="bg-gray-800 rounded-lg p-8 text-center">
          <h1 className="text-xl font-bold text-red-400 mb-2">Access Denied</h1>
          <p className="text-gray-400">You need admin privileges to access this panel.</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function AppContent() {
  const location = useLocation();

  // Show login page without sidebar if on login route
  if (location.pathname === '/login') {
    return <Login />;
  }

  return (
    <div className="flex h-screen bg-gray-900 text-gray-100">
      {/* Desktop sidebar — hidden on mobile */}
      <div className="hidden md:block">
        <Sidebar />
      </div>
      <div className="flex-1 flex flex-col overflow-hidden">
        <MobileTopBar />
        <DevelopmentBanner />
        <main className="flex-1 overflow-auto p-4 md:p-8 pb-20 md:pb-8">
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/library"
            element={
              <ProtectedRoute>
                <Library />
              </ProtectedRoute>
            }
          />
          <Route
            path="/public-media"
            element={
              <ProtectedRoute>
                <PublicMedia />
              </ProtectedRoute>
            }
          />
          <Route
            path="/jobs"
            element={
              <ProtectedRoute>
                <Jobs />
              </ProtectedRoute>
            }
          />
          <Route
            path="/fractal"
            element={
              <ProtectedRoute>
                <Fractal />
              </ProtectedRoute>
            }
          />
          {/* Redirect old routes to fractal */}
          <Route
            path="/compilations"
            element={<Navigate to="/fractal" replace />}
          />
          <Route
            path="/users"
            element={
              <ProtectedRoute>
                <Users />
              </ProtectedRoute>
            }
          />
          <Route
            path="/trust-safety"
            element={
              <ProtectedRoute>
                <TrustAndSafety />
              </ProtectedRoute>
            }
          />
          {/* Redirect old trust & safety routes */}
          <Route
            path="/sessions"
            element={<Navigate to="/trust-safety" replace />}
          />
          <Route
            path="/moderation"
            element={<Navigate to="/trust-safety" replace />}
          />
          <Route
            path="/featured-playlists"
            element={
              <ProtectedRoute>
                <FeaturedPlaylists />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ads"
            element={
              <ProtectedRoute>
                <Ads />
              </ProtectedRoute>
            }
          />
          <Route
            path="/payments"
            element={
              <ProtectedRoute>
                <Payments />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tags"
            element={
              <ProtectedRoute>
                <Tags />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inbox"
            element={
              <ProtectedRoute>
                <Inbox />
              </ProtectedRoute>
            }
          />
          <Route
            path="/fetch"
            element={
              <ProtectedRoute>
                <Fetch />
              </ProtectedRoute>
            }
          />
          <Route
            path="/geo-blocking"
            element={<Navigate to="/trust-safety" replace />}
          />
          {/* Redirect old digest-review route to fractal */}
          <Route
            path="/digest-review"
            element={<Navigate to="/fractal" replace />}
          />
        </Routes>
        </main>
        <MobileBottomNav />
      </div>
      <MobileSidebarDrawer />
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <SFWProvider>
        <MobileNavProvider>
          <ToastProvider>
            <OrganizePublishProvider>
              <AppContent />
            </OrganizePublishProvider>
          </ToastProvider>
        </MobileNavProvider>
      </SFWProvider>
    </AuthProvider>
  );
}

export default App;
