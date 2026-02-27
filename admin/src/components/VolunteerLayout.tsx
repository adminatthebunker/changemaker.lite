import { useNavigate, Outlet } from 'react-router-dom';
import { ConfigProvider, Layout, Button, Typography, Dropdown, theme } from 'antd';
import { LogoutOutlined, UserOutlined, GlobalOutlined, HomeOutlined } from '@ant-design/icons';
import type { MenuProps } from 'antd';
import { useAuthStore } from '@/stores/auth.store';
import { useSettingsStore } from '@/stores/settings.store';
import VolunteerFooterNav from '@/components/VolunteerFooterNav';
import NotificationBell from '@/components/social/NotificationBell';
import { buildHomeUrl } from '@/lib/service-url';
import { useSSE } from '@/hooks/useSSE';

const { Header, Content, Footer } = Layout;

export default function VolunteerLayout() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { settings } = useSettingsStore();

  // Initialize SSE connection for real-time notifications + online presence
  useSSE();

  const orgName = settings?.organizationName ?? 'Changemaker Lite';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const userMenuItems: MenuProps['items'] = [
    { key: 'home', icon: <HomeOutlined />, label: 'Home', onClick: () => window.open(buildHomeUrl(), '_blank') },
    { key: 'browse', icon: <GlobalOutlined />, label: 'Browse Site', onClick: () => navigate('/campaigns') },
    { type: 'divider' },
    { key: 'logout', icon: <LogoutOutlined />, label: 'Logout', onClick: handleLogout },
  ];

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: settings?.publicColorPrimary ?? '#3498db',
          colorBgBase: settings?.publicColorBgBase ?? '#0d1b2a',
          colorBgContainer: settings?.publicColorBgContainer ?? '#1b2838',
          colorBgElevated: settings?.publicColorBgContainer ?? '#1b2838',
          colorBorder: 'rgba(255,255,255,0.1)',
          colorBorderSecondary: 'rgba(255,255,255,0.06)',
          borderRadius: 8,
        },
      }}
    >
      <Layout style={{ minHeight: '100vh', background: settings?.publicColorBgBase ?? '#0d1b2a' }}>
        <Header
          style={{
            background: settings?.publicHeaderGradient ?? 'linear-gradient(135deg, #005a9c 0%, #007acc 100%)',
            display: 'flex',
            alignItems: 'center',
            padding: '0 16px',
            height: 48,
            gap: 12,
          }}
        >
          <Typography.Text strong style={{ fontSize: 16, color: '#fff', flex: 1 }}>
            {orgName}
          </Typography.Text>
          {settings?.enableSocial && <NotificationBell />}
          <Dropdown menu={{ items: userMenuItems }} placement="bottomRight">
            <Button type="text" size="small" icon={<UserOutlined style={{ color: '#fff' }} />}>
              <Typography.Text style={{ marginLeft: 4, color: '#fff', fontSize: 13 }}>
                {user?.name || user?.email || 'User'}
              </Typography.Text>
            </Button>
          </Dropdown>
        </Header>

        <Content
          style={{
            maxWidth: 800,
            width: '100%',
            margin: '0 auto',
            padding: '16px 12px max(72px, calc(56px + 16px + env(safe-area-inset-bottom))) 12px',
          }}
        >
          <Outlet />
        </Content>

        <Footer
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            padding: 0,
            zIndex: 100,
          }}
        >
          <VolunteerFooterNav />
        </Footer>
      </Layout>
    </ConfigProvider>
  );
}
