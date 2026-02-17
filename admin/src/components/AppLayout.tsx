import { useState } from 'react';
import { useNavigate, useLocation, Outlet } from 'react-router-dom';
import { Layout, Menu, Dropdown, Button, Typography, Drawer, Grid, theme } from 'antd';
import {
  DashboardOutlined,
  SendOutlined,
  IdcardOutlined,
  MailOutlined,
  MessageOutlined,
  EnvironmentOutlined,
  TeamOutlined,
  SettingOutlined,
  LogoutOutlined,
  UserOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MenuOutlined,
  ScissorOutlined,
  CalendarOutlined,
  FileTextOutlined,
  NotificationOutlined,
  BookOutlined,
  GlobalOutlined,
  CodeOutlined,
  DatabaseOutlined,
  ApiOutlined,
  BranchesOutlined,
  CloudServerOutlined,
  QrcodeOutlined,
  VideoCameraOutlined,
  FolderOutlined,
  HistoryOutlined,
  LineChartOutlined,
  BarChartOutlined,
  SoundOutlined,
  EditOutlined,
  OrderedListOutlined,
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import { useAuthStore } from '@/stores/auth.store';
import { useSettingsStore } from '@/stores/settings.store';
import type { PageHeaderConfig, AppOutletContext } from '@/types/api';

// Re-export for backward compatibility
export type { PageHeaderConfig, AppOutletContext };

const { Header, Sider, Content } = Layout;
const { Text } = Typography;
const { useBreakpoint } = Grid;

function buildMenuItems(settings: import('@/types/api').SiteSettings | null): MenuProps['items'] {
  const items: MenuProps['items'] = [
    {
      key: '/app',
      icon: <DashboardOutlined />,
      label: 'Dashboard',
    },
  ];

  if (settings?.enableInfluence !== false) {
    items.push({
      key: 'influence-submenu',
      icon: <SendOutlined />,
      label: 'Influence',
      children: [
        { key: '/app/campaigns', icon: <SendOutlined />, label: 'Campaigns' },
        { key: '/app/campaign-moderation', icon: <FileTextOutlined />, label: 'Campaign Review' },
        { key: '/app/representatives', icon: <IdcardOutlined />, label: 'Representatives' },
        { key: '/app/email-queue', icon: <MailOutlined />, label: 'Email Queue' },
        { key: '/app/responses', icon: <MessageOutlined />, label: 'Responses' },
      ],
    });
  }

  if (settings?.enableNewsletter !== false) {
    items.push({
      key: 'broadcast-submenu',
      icon: <NotificationOutlined />,
      label: 'Broadcast',
      children: [
        { key: '/app/listmonk', icon: <MailOutlined />, label: 'Listmonk' },
        { key: '/app/email-templates', icon: <FileTextOutlined />, label: 'Email Templates' },
      ],
    });
  }

  // Web submenu — conditionally include Landing Pages
  const webChildren: MenuProps['items'] = [];
  if (settings?.enableLandingPages !== false) {
    webChildren.push({ key: '/app/pages', icon: <FileTextOutlined />, label: 'Landing Pages' });
  }
  webChildren.push({ key: '/app/docs', icon: <BookOutlined />, label: 'Documentation' });
  webChildren.push({ key: '/app/docs/settings', icon: <SettingOutlined />, label: 'Docs Settings' });
  webChildren.push({ key: '/app/code', icon: <CodeOutlined />, label: 'Code Editor' });
  items.push({
    key: 'web-submenu',
    icon: <GlobalOutlined />,
    label: 'Web',
    children: webChildren,
  });

  if (settings?.enableMap !== false) {
    items.push({
      key: 'map-submenu',
      icon: <EnvironmentOutlined />,
      label: 'Map',
      children: [
        { key: '/app/map', icon: <EnvironmentOutlined />, label: 'Locations' },
        { key: '/app/map/data-quality', icon: <BarChartOutlined />, label: 'Data Quality' },
        { key: '/app/map/shifts', icon: <CalendarOutlined />, label: 'Shifts' },
        { key: '/app/map/cuts', icon: <ScissorOutlined />, label: 'Cuts' },
        { key: '/app/map/canvass', icon: <TeamOutlined />, label: 'Canvassing' },
        { key: '/app/map/settings', icon: <SettingOutlined />, label: 'Settings' },
      ],
    });
  }

  if (settings?.enableMediaFeatures !== false) {
    items.push({
      key: 'media-submenu',
      icon: <VideoCameraOutlined />,
      label: 'Media Library',
      children: [
        { key: '/app/media/library', icon: <FolderOutlined />, label: 'Videos' },
        { key: '/app/media/curated', icon: <OrderedListOutlined />, label: 'Curated' },
        { key: '/app/media/moderation', icon: <MessageOutlined />, label: 'Moderation' },
        { key: '/app/media/jobs', icon: <HistoryOutlined />, label: 'Processing Jobs' },
      ],
    });
  }

  items.push({
    key: 'services-submenu',
    icon: <CloudServerOutlined />,
    label: 'Services',
    children: [
      { key: '/app/services/nocodb', icon: <DatabaseOutlined />, label: 'Database' },
      { key: '/app/services/n8n', icon: <ApiOutlined />, label: 'Workflows' },
      { key: '/app/services/gitea', icon: <BranchesOutlined />, label: 'Git' },
      { key: '/app/services/mailhog', icon: <MailOutlined />, label: 'MailHog' },
      { key: '/app/services/miniqr', icon: <QrcodeOutlined />, label: 'QR Codes' },
      { key: '/app/services/excalidraw', icon: <EditOutlined />, label: 'Whiteboard' },
      { key: '/app/tunnel', icon: <CloudServerOutlined />, label: 'Tunnel' },
      { key: '/app/observability', icon: <LineChartOutlined />, label: 'Observability' },
    ],
  });

  items.push(
    {
      key: '/app/users',
      icon: <TeamOutlined />,
      label: 'Users',
    },
    {
      key: '/app/settings',
      icon: <SettingOutlined />,
      label: 'Settings',
    },
  );

  return items;
}

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pageHeader, setPageHeader] = useState<PageHeaderConfig | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuthStore();
  const { settings } = useSettingsStore();
  const { token } = theme.useToken();
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const menuItems = buildMenuItems(settings);

  const handleMenuClick: MenuProps['onClick'] = ({ key }) => {
    navigate(key);
    if (isMobile) setDrawerOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const userMenuItems: MenuProps['items'] = [
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: 'Logout',
      onClick: handleLogout,
    },
  ];

  // Match the current path to a menu key (supports submenus)
  const selectedKey = (() => {
    const path = location.pathname;
    // Exact match first
    if (path === '/app') return '/app';
    // Check all items including children — longest match wins
    let best = '';
    for (const item of menuItems || []) {
      if (!item || !('key' in item)) continue;
      if ('children' in item && item.children) {
        for (const child of item.children) {
          if (!child || !('key' in child)) continue;
          const k = child.key as string;
          if (path === k || path.startsWith(k + '/')) {
            if (k.length > best.length) best = k;
          }
        }
      }
      const k = item.key?.toString() || '';
      if (k.startsWith('/') && k !== '/app' && (path === k || path.startsWith(k + '/'))) {
        if (k.length > best.length) best = k;
      }
    }
    return best || '/app';
  })();

  const fullBleed = pageHeader?.fullBleed === true;

  const logoUrl = settings?.organizationLogoUrl;
  const showLogo = logoUrl && !(collapsed && !isMobile);

  const sidebarMenu = (
    <>
      <div
        style={{
          height: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          fontWeight: 600,
          fontSize: collapsed && !isMobile ? 14 : 16,
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          padding: '0 8px',
          gap: 8,
        }}
      >
        {showLogo ? (
          <img
            src={logoUrl}
            alt={settings?.organizationName ?? 'Logo'}
            style={{ maxHeight: 36, maxWidth: collapsed && !isMobile ? 48 : 160, objectFit: 'contain' }}
          />
        ) : (
          collapsed && !isMobile
            ? (settings?.organizationShortName ?? 'CML')
            : (settings?.organizationName ?? 'Changemaker Lite')
        )}
      </div>
      <Menu
        theme="dark"
        mode="inline"
        selectedKeys={[selectedKey]}
        items={menuItems}
        onClick={handleMenuClick}
      />
    </>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {isMobile ? (
        <Drawer
          placement="left"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          width={256}
          styles={{ body: { padding: 0, background: '#001529' }, header: { display: 'none' } }}
        >
          {sidebarMenu}
        </Drawer>
      ) : (
        <Sider
          trigger={null}
          collapsible
          collapsed={collapsed}
          style={{ overflow: 'auto', height: '100vh', position: 'sticky', top: 0, left: 0 }}
        >
          {sidebarMenu}
        </Sider>
      )}
      <Layout>
        <Header
          style={{
            padding: '0 24px',
            background: 'transparent',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
          }}
        >
          <Button
            type="text"
            icon={
              isMobile
                ? <MenuOutlined />
                : collapsed
                  ? <MenuUnfoldOutlined />
                  : <MenuFoldOutlined />
            }
            onClick={() => (isMobile ? setDrawerOpen(true) : setCollapsed(!collapsed))}
          />
          {pageHeader?.title && (
            <Text strong style={{ fontSize: 16, whiteSpace: 'nowrap' }}>
              {pageHeader.title}
            </Text>
          )}
          <div style={{ flex: 1 }} />
          {pageHeader?.actions}
          <Button
            type="text"
            icon={<GlobalOutlined />}
            onClick={() => window.open(`//${window.location.hostname}:4004`, '_blank')}
            title="Open Static Site"
          >
            {!isMobile && 'Open Site'}
          </Button>
          <Button
            type="text"
            icon={<EnvironmentOutlined />}
            onClick={() => navigate('/volunteer')}
            title="Switch to Volunteer Portal"
          >
            {!isMobile && 'Canvass'}
          </Button>
          <Button
            type="text"
            icon={<VideoCameraOutlined />}
            onClick={() => navigate('/gallery')}
            title="Open Video Gallery"
          >
            {!isMobile && 'Video'}
          </Button>
          <Button
            type="text"
            icon={<SoundOutlined />}
            onClick={() => navigate('/campaigns')}
            title="View Public Campaigns"
          >
            {!isMobile && 'Campaigns'}
          </Button>
          <Dropdown menu={{ items: userMenuItems }} placement="bottomRight">
            <Button type="text" icon={<UserOutlined />}>
              {!isMobile && (
                <Text style={{ marginLeft: 8 }}>
                  {user?.name || user?.email || 'User'}
                </Text>
              )}
            </Button>
          </Dropdown>
        </Header>
        <Content
          style={{
            margin: fullBleed ? 0 : (isMobile ? 12 : 24),
            padding: fullBleed ? 0 : (isMobile ? 16 : 24),
            background: 'transparent',
            borderRadius: fullBleed ? 0 : token.borderRadiusLG,
            minHeight: 280,
            overflow: fullBleed ? 'hidden' : undefined,
          }}
        >
          <Outlet context={{ setPageHeader } satisfies AppOutletContext} />
        </Content>
      </Layout>
    </Layout>
  );
}
