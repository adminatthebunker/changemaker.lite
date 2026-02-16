import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { AgeVerificationProvider } from './contexts/AgeVerificationContext';
import { ChatBarProvider } from './contexts/ChatBarContext';
import { SidebarProvider } from './contexts/SidebarContext';
import { SFWProvider } from './contexts/SFWContext';
import { KeyboardNavigationProvider } from './contexts/KeyboardNavigationContext';
import { WatchPartyInviteProvider } from './contexts/WatchPartyInviteContext';
import { VideoPlaybackProvider } from './contexts/VideoPlaybackContext';
import { Layout } from './components/Layout';
import { LoadingFallback } from './components/LoadingFallback';

// Frequently accessed pages - keep static imports for instant navigation
import { Home } from './pages/Home';
import { Compilations } from './pages/Compilations';
import { Curated } from './pages/Curated';
import { Playback } from './pages/Playback';
import { Videos } from './pages/Videos';
import { Quickies } from './pages/Quickies';
import { VerifyEmail } from './pages/VerifyEmail';

// Lazy-loaded pages - reduces initial bundle size by ~25-30%
// These pages have heavier dependencies (WebRTC, achievement system, friend management, etc.)
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const MyPlaylists = lazy(() => import('./pages/MyPlaylists').then(m => ({ default: m.MyPlaylists })));
const Friends = lazy(() => import('./pages/Friends').then(m => ({ default: m.Friends })));
const FriendDashboard = lazy(() => import('./pages/FriendDashboard').then(m => ({ default: m.FriendDashboard })));
const MyUploads = lazy(() => import('./pages/MyUploads'));
const WatchPartyLobby = lazy(() => import('./pages/WatchPartyLobby').then(m => ({ default: m.WatchPartyLobby })));
const WatchPartyRoom = lazy(() => import('./pages/WatchPartyRoom').then(m => ({ default: m.WatchPartyRoom })));
const WatchPartyJoin = lazy(() => import('./pages/WatchPartyJoin').then(m => ({ default: m.WatchPartyJoin })));
const WatchPartyHistory = lazy(() => import('./pages/WatchPartyHistory').then(m => ({ default: m.WatchPartyHistory })));
const WatchPartySummary = lazy(() => import('./components/WatchPartySummary').then(m => ({ default: m.WatchPartySummary })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));

function App() {
  return (
    <AuthProvider>
      <AgeVerificationProvider>
        <ChatBarProvider>
          <SidebarProvider>
            <SFWProvider>
              <KeyboardNavigationProvider>
                <VideoPlaybackProvider>
                  <BrowserRouter>
                    <WatchPartyInviteProvider>
                      <Routes>
                        <Route path="/verify-email" element={<VerifyEmail />} />
                        <Route path="/" element={<Layout />}>
                          {/* Static imports - frequently accessed pages */}
                          <Route index element={<Home />} />
                          <Route path="compilations" element={<Compilations />} />
                          <Route path="curated" element={<Curated />} />
                          <Route path="playback" element={<Playback />} />
                          <Route path="videos" element={<Videos />} />
                          <Route path="quickies" element={<Quickies />} />

                          {/* Lazy-loaded pages - wrapped in Suspense */}
                          <Route path="dashboard" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <Dashboard />
                            </Suspense>
                          } />
                          <Route path="my-playlists" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <MyPlaylists />
                            </Suspense>
                          } />
                          <Route path="friends" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <Friends />
                            </Suspense>
                          } />
                          <Route path="friend/:friendId" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <FriendDashboard />
                            </Suspense>
                          } />
                          <Route path="my-uploads" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <MyUploads />
                            </Suspense>
                          } />
                          <Route path="watch-party" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <WatchPartyLobby />
                            </Suspense>
                          } />
                          <Route path="watch-party/:partyId" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <WatchPartyRoom />
                            </Suspense>
                          } />
                          <Route path="watch-party/join/:inviteCode" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <WatchPartyJoin />
                            </Suspense>
                          } />
                          <Route path="watch-party/history" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <WatchPartyHistory />
                            </Suspense>
                          } />
                          <Route path="watch-party/:partyId/summary" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <WatchPartySummary />
                            </Suspense>
                          } />
                          <Route path="settings" element={
                            <Suspense fallback={<LoadingFallback />}>
                              <Settings />
                            </Suspense>
                          } />
                        </Route>
                      </Routes>
                    </WatchPartyInviteProvider>
                  </BrowserRouter>
                </VideoPlaybackProvider>
              </KeyboardNavigationProvider>
            </SFWProvider>
          </SidebarProvider>
        </ChatBarProvider>
      </AgeVerificationProvider>
    </AuthProvider>
  );
}

export default App;
