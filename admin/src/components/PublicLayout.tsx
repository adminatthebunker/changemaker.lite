import { useState, useEffect } from 'react';
import { ConfigProvider, Layout, Typography, theme, Space, Grid, Drawer, Button } from 'antd';
import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { PlayCircleOutlined, LoginOutlined, LogoutOutlined, HeartOutlined, EnvironmentOutlined, CalendarOutlined, MenuOutlined, CloseOutlined, SendOutlined, HomeOutlined, TeamOutlined, AppstoreOutlined } from '@ant-design/icons';
import { useSettingsStore } from '@/stores/settings.store';
import { useAuthStore } from '@/stores/auth.store';
import AuthModal from '@/components/AuthModal';

const { Header, Content, Footer } = Layout;

const navItemStyle: React.CSSProperties = {
  color: 'rgba(255, 255, 255, 0.85)',
  textDecoration: 'none',
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 14,
  transition: 'color 0.2s',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  background: 'none',
  border: 'none',
  padding: 0,
  font: 'inherit',
};

function NavLink({ to, icon, label, active }: { to: string; icon: React.ReactNode; label: string; active?: boolean }) {
  return (
    <Link
      to={to}
      style={{
        ...navItemStyle,
        color: active ? '#fff' : 'rgba(255, 255, 255, 0.85)',
        fontWeight: active ? 600 : undefined,
        borderBottom: active ? '2px solid #fff' : '2px solid transparent',
        paddingBottom: 2,
      }}
      onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
      onMouseLeave={(e) => { if (!active) e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
    >
      {icon}
      <span>{label}</span>
    </Link>
  );
}

function NavExternalLink({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      style={navItemStyle}
      onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
      onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
    >
      {icon}
      <span>{label}</span>
    </a>
  );
}

function NavButton({ onClick, icon, label }: { onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      style={navItemStyle}
      onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
      onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}

export default function PublicLayout() {
  const { settings } = useSettingsStore();
  const { isAuthenticated, logout, user } = useAuthStore();
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'INFLUENCE_ADMIN' || user?.role === 'MAP_ADMIN';
  const navigate = useNavigate();
  const location = useLocation();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalContext, setAuthModalContext] = useState<'generic' | 'campaign'>('generic');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  // Donate/payment pages show minimal nav (Home + Logout only)
  const isDonateSection = location.pathname.startsWith('/donate') || location.pathname.startsWith('/payment');

  // Active route detection for nav highlight
  const activeRoute = (() => {
    const p = location.pathname;
    if (p.startsWith('/campaign')) return '/campaigns';
    if (p.startsWith('/map')) return '/map';
    if (p.startsWith('/shifts') || p.startsWith('/volunteer')) return '/shifts';
    if (p.startsWith('/gallery')) return '/gallery';
    if (p.startsWith('/donate') || p.startsWith('/pricing') || p.startsWith('/shop')) return '/donate';
    return '';
  })();

  const colorPrimary = settings?.publicColorPrimary ?? '#3498db';
  const colorBgBase = settings?.publicColorBgBase ?? '#0d1b2a';
  const colorBgContainer = settings?.publicColorBgContainer ?? '#1b2838';
  const headerGradient = settings?.publicHeaderGradient ?? 'linear-gradient(135deg, #005a9c 0%, #007acc 100%)';
  const orgName = settings?.organizationName ?? 'Changemaker Lite';
  const footerText = settings?.footerText ?? 'Powered by Changemaker Lite';
  const logoUrl = settings?.organizationLogoUrl;

  // Resolve Gancio URL — subdomain in production, direct port in dev
  const gancioUrl = (() => {
    const host = window.location.hostname;
    if (host !== 'localhost' && host.includes('.')) {
      const protocol = window.location.protocol;
      const baseDomain = host.split('.').slice(-2).join('.');
      return `${protocol}//events.${baseDomain}`;
    }
    return `http://localhost:8092`;
  })();

  // Dynamic document title + favicon for public pages
  useEffect(() => {
    if (!settings) return;
    document.title = settings.organizationName || 'Changemaker Lite';
    if (settings.organizationFaviconUrl) {
      let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = settings.organizationFaviconUrl;
    }
  }, [settings]);

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary,
          colorBgBase,
          colorBgContainer,
          colorBgElevated: colorBgContainer,
          colorBorder: 'rgba(255,255,255,0.1)',
          colorBorderSecondary: 'rgba(255,255,255,0.06)',
          borderRadius: 8,
          colorLink: colorPrimary,
        },
      }}
    >
      <Layout style={{ minHeight: '100vh', background: colorBgBase }}>
        <Header
          style={{
            background: headerGradient,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 24px',
            height: 56,
            borderBottom: 'none',
          }}
        >
          {/* Left: Logo */}
          <Link to="/campaigns" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 10 }}>
            {logoUrl && (
              <img
                src={logoUrl}
                alt={orgName}
                style={{ maxHeight: 32, objectFit: 'contain' }}
              />
            )}
            <Typography.Text strong style={{ fontSize: 18, color: '#fff' }}>
              {orgName}
            </Typography.Text>
          </Link>

          {/* Right: Navigation */}
          {isMobile ? (
            <Button
              type="text"
              icon={<MenuOutlined style={{ color: '#fff', fontSize: 20 }} />}
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              style={{ padding: '4px 8px' }}
            />
          ) : (
            <Space size={16}>
              <NavExternalLink href={`//${window.location.hostname}:4004`} icon={<HomeOutlined />} label="Home" />
              {isDonateSection ? (
                <></>
              ) : (
                <>
                  {settings?.enableInfluence !== false && (
                    <NavLink to="/campaigns" icon={<SendOutlined />} label="Campaigns" active={activeRoute === '/campaigns'} />
                  )}
                  {settings?.enableMap !== false && (
                    <>
                      <NavLink to="/map" icon={<EnvironmentOutlined />} label="Map" active={activeRoute === '/map'} />
                      <NavLink to="/shifts" icon={<CalendarOutlined />} label="Shifts" active={activeRoute === '/shifts'} />
                    </>
                  )}
                  {settings?.enableEvents !== false && (
                    <NavExternalLink href={gancioUrl} icon={<CalendarOutlined />} label="Events" />
                  )}
                  {settings?.enableMediaFeatures !== false && (
                    <NavLink to="/gallery" icon={<PlayCircleOutlined />} label="Gallery" active={activeRoute === '/gallery'} />
                  )}
                  {settings?.enablePayments && (
                    <NavLink to="/donate" icon={<HeartOutlined />} label="Donate" active={activeRoute === '/donate'} />
                  )}
                </>
              )}
              {isAuthenticated ? (
                <>
                  {isAdmin ? (
                    <NavLink to="/app" icon={<AppstoreOutlined />} label="Admin" />
                  ) : (
                    <NavLink to="/volunteer" icon={<TeamOutlined />} label="Volunteer Portal" />
                  )}
                  <NavButton onClick={() => logout()} icon={<LogoutOutlined />} label="Logout" />
                </>
              ) : (
                <NavButton onClick={() => { setAuthModalContext('generic'); setAuthModalOpen(true); }} icon={<LoginOutlined />} label="Sign In" />
              )}
            </Space>
          )}
        </Header>
        <Content
          style={{
            maxWidth: 960,
            width: '100%',
            margin: '0 auto',
            padding: '24px 16px',
          }}
        >
          <Outlet />
        </Content>
        <Footer
          style={{
            textAlign: 'center',
            background: 'transparent',
            color: 'rgba(255,255,255,0.35)',
            fontSize: 13,
            borderTop: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div>{footerText}</div>
          <div style={{ marginTop: 8 }}>
            {settings?.enableInfluence !== false && (
              <Link to="/campaigns" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>Campaigns</Link>
            )}
            {settings?.enableMap !== false && (
              <>
                {' • '}
                <Link to="/map" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>Map</Link>
                {' • '}
                <Link to="/shifts" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>Shifts</Link>
              </>
            )}
            {settings?.enableEvents !== false && (
              <>
                {' • '}
                <a href={gancioUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>Events</a>
              </>
            )}
            {settings?.enableMediaFeatures !== false && (
              <>
                {' • '}
                <Link to="/gallery" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>Gallery</Link>
              </>
            )}
            {settings?.enablePayments && (
              <>
                {' • '}
                <Link to="/donate" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>Donate</Link>
              </>
            )}
          </div>
        </Footer>

        {/* Mobile Navigation Drawer */}
        <Drawer
          title={orgName}
          placement="right"
          onClose={() => setDrawerOpen(false)}
          open={drawerOpen}
          width={280}
          closeIcon={<CloseOutlined style={{ color: 'rgba(255,255,255,0.85)' }} />}
          styles={{
            header: { background: colorBgContainer, borderBottom: '1px solid rgba(255,255,255,0.1)' },
            body: { background: colorBgBase, padding: '16px 0' },
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <a
              href={`//${window.location.hostname}:4004`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setDrawerOpen(false)}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '12px 24px',
                color: 'rgba(255,255,255,0.85)',
                textDecoration: 'none', fontSize: 15,
                borderRadius: 4,
              }}
            >
              <HomeOutlined />
              <span>Home</span>
            </a>
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', margin: '4px 24px' }} />
            {[
              { to: '/campaigns', icon: <SendOutlined />, label: 'Campaigns', show: settings?.enableInfluence !== false },
              { to: '/map', icon: <EnvironmentOutlined />, label: 'Map', show: settings?.enableMap !== false },
              { to: '/shifts', icon: <CalendarOutlined />, label: 'Shifts', show: settings?.enableMap !== false },
              { to: '/gallery', icon: <PlayCircleOutlined />, label: 'Gallery', show: settings?.enableMediaFeatures !== false },
              { to: '/donate', icon: <HeartOutlined />, label: 'Donate', show: !!settings?.enablePayments },
            ].filter(item => item.show).map(item => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setDrawerOpen(false)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '12px 24px',
                  color: activeRoute === item.to ? '#fff' : 'rgba(255,255,255,0.85)',
                  textDecoration: 'none', fontSize: 15,
                  fontWeight: activeRoute === item.to ? 600 : 400,
                  background: activeRoute === item.to ? 'rgba(255,255,255,0.1)' : 'transparent',
                  borderRadius: 4,
                }}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            ))}
            {settings?.enableEvents !== false && (
              <a
                href={gancioUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setDrawerOpen(false)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '12px 24px',
                  color: 'rgba(255,255,255,0.85)',
                  textDecoration: 'none', fontSize: 15,
                  borderRadius: 4,
                }}
              >
                <CalendarOutlined />
                <span>Events</span>
              </a>
            )}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', margin: '8px 24px' }} />
            {isAuthenticated ? (
              <>
                <Link
                  to={isAdmin ? '/app' : '/volunteer'}
                  onClick={() => setDrawerOpen(false)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '12px 24px',
                    color: 'rgba(255,255,255,0.85)',
                    textDecoration: 'none', fontSize: 15,
                    borderRadius: 4,
                  }}
                >
                  {isAdmin ? <AppstoreOutlined /> : <TeamOutlined />}
                  <span>{isAdmin ? 'Admin Panel' : 'Volunteer Portal'}</span>
                </Link>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={() => { logout(); setDrawerOpen(false); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { logout(); setDrawerOpen(false); } }}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 24px', color: 'rgba(255,255,255,0.85)', cursor: 'pointer', fontSize: 15, background: 'none', border: 'none', font: 'inherit' }}
                >
                  <LogoutOutlined /> <span>Logout</span>
                </span>
              </>
            ) : (
              <span
                role="button"
                tabIndex={0}
                onClick={() => { setAuthModalContext('generic'); setAuthModalOpen(true); setDrawerOpen(false); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { setAuthModalContext('generic'); setAuthModalOpen(true); setDrawerOpen(false); } }}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 24px', color: 'rgba(255,255,255,0.85)', cursor: 'pointer', fontSize: 15, background: 'none', border: 'none', font: 'inherit' }}
              >
                <LoginOutlined /> <span>Sign In</span>
              </span>
            )}
          </div>
        </Drawer>

        <AuthModal
          open={authModalOpen}
          onCancel={() => setAuthModalOpen(false)}
          onSuccess={() => {
            setAuthModalOpen(false);
            if (authModalContext === 'campaign') {
              navigate('/campaigns/create');
            }
          }}
          title={authModalContext === 'campaign' ? 'Sign in to Create a Campaign' : 'Sign in to your account'}
          subtitle={authModalContext === 'campaign' ? 'Sign in or create an account to submit your own campaign' : 'Sign in or create an account to get involved'}
        />
      </Layout>
    </ConfigProvider>
  );
}
