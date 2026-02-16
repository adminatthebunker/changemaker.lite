import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { LandscapeNavBar } from './LandscapeDrawer';
import { ChatBar } from './chatbar/ChatBar';
import { AgeVerificationModal } from './AgeVerificationModal';
import { LoginModal } from './LoginModal';
import { RegisterModal } from './RegisterModal';
import { useDeviceId } from '../hooks/useDeviceId';
import { useHeartbeat } from '../hooks/useHeartbeat';

export function Layout() {
  const [showLogin, setShowLogin] = useState(false);
  const [showRegister, setShowRegister] = useState(false);

  // Initialize session heartbeat for active session tracking
  const { deviceId } = useDeviceId();
  useHeartbeat(deviceId);

  return (
    <div className="flex h-screen bg-[#0d0d12]">
      <div className="hidden md:block mobile-landscape:hidden h-full">
        <Sidebar />
      </div>
      <LandscapeNavBar />
      <main className="flex-1 overflow-auto pb-14 md:pb-0 mobile-landscape:pl-12 bg-[#0d0d12] min-h-screen">
        <Outlet />
      </main>
      <BottomNav />
      <ChatBar />

      {/* Age Verification Modal */}
      <AgeVerificationModal
        onOpenLogin={() => setShowLogin(true)}
        onOpenRegister={() => setShowRegister(true)}
      />

      {/* Login/Register Modals for age verification */}
      <LoginModal
        isOpen={showLogin}
        onClose={() => setShowLogin(false)}
        onSwitchToRegister={() => {
          setShowLogin(false);
          setShowRegister(true);
        }}
      />
      <RegisterModal
        isOpen={showRegister}
        onClose={() => setShowRegister(false)}
        onSwitchToLogin={() => {
          setShowRegister(false);
          setShowLogin(true);
        }}
      />
    </div>
  );
}
