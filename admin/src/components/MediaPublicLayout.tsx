import { useEffect, useState } from 'react';
import { ConfigProvider, Layout, theme, Grid } from 'antd';
import { Outlet } from 'react-router-dom';
import MediaSidebar from '@/components/media/MediaSidebar';
import MediaBottomNav from '@/components/media/MediaBottomNav';

const { useBreakpoint } = Grid;

export default function MediaPublicLayout() {
  // Purple theme tokens matching media-manager aesthetic
  const colorPrimary = '#9333ea'; // purple-600
  const colorBgBase = '#0d0d12'; // nearly black
  const colorBgContainer = '#18181b'; // zinc-900
  const colorBgElevated = '#27272a'; // zinc-800

  const screens = useBreakpoint();
  const isMobile = !screens.md; // < 768px

  // Get sidebar collapse state from localStorage
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    const saved = localStorage.getItem('media_sidebar_collapsed');
    return saved ? JSON.parse(saved) : false;
  });

  // Listen for sidebar collapse state changes
  useEffect(() => {
    const handleStorage = () => {
      const saved = localStorage.getItem('media_sidebar_collapsed');
      if (saved) {
        setSidebarCollapsed(JSON.parse(saved));
      }
    };

    window.addEventListener('storage', handleStorage);
    // Also poll localStorage every 100ms to catch same-window changes
    const interval = setInterval(handleStorage, 100);

    return () => {
      window.removeEventListener('storage', handleStorage);
      clearInterval(interval);
    };
  }, []);

  // Set document title for media pages
  useEffect(() => {
    document.title = 'Media Gallery | Changemaker Lite';
  }, []);

  // Calculate main content left margin based on sidebar state and screen size
  const mainContentMarginLeft = isMobile ? 0 : sidebarCollapsed ? 64 : 256;

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary,
          colorBgBase,
          colorBgContainer,
          colorBgElevated,
          colorBorder: 'rgba(147, 51, 234, 0.2)', // purple border
          colorBorderSecondary: 'rgba(255,255,255,0.06)',
          borderRadius: 12,
          colorLink: '#a855f7', // purple-500
          colorLinkHover: '#c084fc', // purple-400
          colorText: 'rgba(255, 255, 255, 0.85)',
          colorTextSecondary: 'rgba(255, 255, 255, 0.65)',
          colorTextTertiary: 'rgba(255, 255, 255, 0.45)',
        },
      }}
    >
      <Layout style={{ minHeight: '100vh', background: colorBgBase }}>
        {/* Desktop: Show sidebar, Mobile: Hide */}
        {!isMobile && <MediaSidebar />}

        {/* Main content area */}
        <main
          style={{
            marginLeft: mainContentMarginLeft,
            minHeight: '100vh',
            overflowY: 'auto',
            paddingBottom: isMobile ? 56 : 0, // Space for mobile bottom nav
            transition: 'margin-left 0.3s ease',
            background: colorBgBase,
          }}
        >
          <div
            style={{
              width: '100%',
              margin: '0 auto',
              padding: isMobile ? '16px 12px' : '24px 32px',
              maxWidth: 1400, // Wider for video grid
            }}
          >
            <Outlet />
          </div>
        </main>

        {/* Mobile: Show bottom nav, Desktop: Hide */}
        <MediaBottomNav />
      </Layout>
    </ConfigProvider>
  );
}
