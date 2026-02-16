import { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useChatBar } from '../../contexts/ChatBarContext';
import { useSidebar } from '../../contexts/SidebarContext';
import { MiniChatWindow } from './MiniChatWindow';

export function ChatBar() {
  const { isApproved } = useAuth();
  const { windows } = useChatBar();
  const { isCollapsed: sidebarCollapsed } = useSidebar();
  const [isMobile, setIsMobile] = useState(false);

  // Detect mobile viewport
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Only show for approved users
  if (!isApproved) {
    return null;
  }

  // Don't render if no windows
  if (windows.length === 0) {
    return null;
  }

  return (
    <div
      className={`fixed left-0 z-40 flex items-end gap-2 p-2 pointer-events-none transition-[margin] duration-300 ${sidebarCollapsed ? 'lg:ml-14' : 'lg:ml-64'}`}
      style={{
        // Mobile: 56px BottomNav + filter bar height
        // Desktop: just filter bar height (no BottomNav)
        bottom: isMobile
          ? 'calc(56px + var(--filter-bar-height, 0px))'
          : 'var(--filter-bar-height, 0px)'
      }}
    >
      {windows.map((window) => (
        <div key={window.id} className="pointer-events-auto">
          <MiniChatWindow window={window} />
        </div>
      ))}
    </div>
  );
}
