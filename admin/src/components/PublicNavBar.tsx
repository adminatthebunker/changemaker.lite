import { useState, useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Typography, Space, Grid, Drawer, Button, Tooltip, message } from 'antd';
import {
  HomeOutlined,
  SendOutlined,
  EnvironmentOutlined,
  CalendarOutlined,
  ScheduleOutlined,
  PlayCircleOutlined,
  HeartOutlined,
  DollarOutlined,
  ShoppingOutlined,
  MenuOutlined,
  CloseOutlined,
  LoginOutlined,
  LogoutOutlined,
  AppstoreOutlined,
  TeamOutlined,
  LinkOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SearchOutlined,
  UserOutlined,
  GlobalOutlined,
  BookOutlined,
} from '@ant-design/icons';
import { useSettingsStore } from '@/stores/settings.store';
import { useAuthStore } from '@/stores/auth.store';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import PublicSearchModal from '@/components/PublicSearchModal';
import { api } from '@/lib/api';
import { resolveNavUrl } from '@/lib/service-url';
import type { NavItem } from '@/types/api';

// Map icon string IDs to Ant Design icon components
const ICON_MAP: Record<string, React.ReactNode> = {
  HomeOutlined: <HomeOutlined />,
  SendOutlined: <SendOutlined />,
  EnvironmentOutlined: <EnvironmentOutlined />,
  CalendarOutlined: <CalendarOutlined />,
  ScheduleOutlined: <ScheduleOutlined />,
  PlayCircleOutlined: <PlayCircleOutlined />,
  HeartOutlined: <HeartOutlined />,
  DollarOutlined: <DollarOutlined />,
  ShoppingOutlined: <ShoppingOutlined />,
  LinkOutlined: <LinkOutlined />,
  GlobalOutlined: <GlobalOutlined />,
  BookOutlined: <BookOutlined />,
};

/** Default nav items used when navConfig is null (matches plan's builtin items) */
const DEFAULT_NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', path: '/home', icon: 'HomeOutlined', enabled: true, order: 0, type: 'builtin' },
  { id: 'campaigns', label: 'Campaigns', path: '/campaigns', icon: 'SendOutlined', enabled: true, order: 1, type: 'builtin', featureFlag: 'enableInfluence' },
  { id: 'map', label: 'Map', path: '/map', icon: 'EnvironmentOutlined', enabled: true, order: 2, type: 'builtin', featureFlag: 'enableMap' },
  { id: 'shifts', label: 'Shifts', path: '/shifts', icon: 'ScheduleOutlined', enabled: true, order: 3, type: 'builtin', featureFlag: 'enableMap' },
  { id: 'events', label: 'Calendar', path: '/events', icon: 'CalendarOutlined', enabled: true, order: 4, type: 'builtin', featureFlag: 'enableEvents' },
  { id: 'gallery', label: 'Gallery', path: '/gallery', icon: 'PlayCircleOutlined', enabled: true, order: 5, type: 'builtin', featureFlag: 'enableMediaFeatures' },
  { id: 'pricing', label: 'Pricing', path: '/pricing', icon: 'DollarOutlined', enabled: true, order: 6, type: 'builtin', featureFlag: 'enablePayments' },
  { id: 'shop', label: 'Shop', path: '/shop', icon: 'ShoppingOutlined', enabled: true, order: 7, type: 'builtin', featureFlag: 'enablePayments' },
  { id: 'donate', label: 'Donate', path: '/donate', icon: 'HeartOutlined', enabled: true, order: 8, type: 'builtin', featureFlag: 'enablePayments' },
  { id: 'landing', label: 'Website', path: '$landing', icon: 'GlobalOutlined', enabled: false, order: 9, type: 'builtin', external: true },
  { id: 'docs', label: 'Docs', path: '$docs', icon: 'BookOutlined', enabled: false, order: 10, type: 'builtin', external: true },
];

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

/** Resolve external URLs for builtin items (including $token paths) */
function resolveItemUrl(item: NavItem): string {
  if (item.path.startsWith('$')) return resolveNavUrl(item.path);
  if (item.external && item.path.startsWith('http')) return item.path;
  return item.path;
}

/** Merge missing builtin defaults into stored navConfig items and sync icons */
function mergeNavDefaults(stored: NavItem[]): NavItem[] {
  const defaultMap = new Map(DEFAULT_NAV_ITEMS.filter(d => d.type === 'builtin').map(d => [d.id, d]));
  // Sync icon for existing builtin items so code-level icon changes propagate
  const synced = stored.map(item => {
    const def = defaultMap.get(item.id);
    return (def && item.type === 'builtin') ? { ...item, icon: def.icon } : item;
  });
  const ids = new Set(synced.map(i => i.id));
  const missing = DEFAULT_NAV_ITEMS.filter(d => d.type === 'builtin' && !ids.has(d.id));
  return missing.length > 0 ? [...synced, ...missing] : synced;
}

interface PublicNavBarProps {
  activePath?: string;
  showAuth?: boolean;
  onSignInClick?: () => void;
}

export default function PublicNavBar({ activePath, showAuth = true, onSignInClick }: PublicNavBarProps) {
  const { settings } = useSettingsStore();
  const { isAuthenticated, logout, user } = useAuthStore();
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'INFLUENCE_ADMIN' || user?.role === 'MAP_ADMIN';
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useLocalStorage('public_nav_collapsed', false);
  const [profileLoading, setProfileLoading] = useState(false);
  const handleSignIn = onSignInClick ?? (() => navigate('/login'));

  const handleMyProfile = async () => {
    if (profileLoading) return;
    setProfileLoading(true);
    try {
      const { data } = await api.get<{ token: string }>('/auth/me/profile-token');
      navigate(`/profile/${data.token}`);
    } catch {
      message.error('Unable to load profile');
    } finally {
      setProfileLoading(false);
    }
  };
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  // Global Ctrl+K / Cmd+K to open search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  /** Animated label that collapses to zero-width when navCollapsed is true */
  const NavLabel = ({ label }: { label: string }) => (
    <span style={{
      display: 'inline-block',
      maxWidth: navCollapsed ? 0 : 200,
      opacity: navCollapsed ? 0 : 1,
      overflow: 'hidden',
      transition: 'max-width 0.25s ease, opacity 0.2s ease',
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  );

  const headerGradient = settings?.publicHeaderGradient ?? 'linear-gradient(135deg, #005a9c 0%, #007acc 100%)';
  const orgName = settings?.organizationName ?? 'Changemaker Lite';
  const logoUrl = settings?.organizationLogoUrl;
  const colorBgBase = settings?.publicColorBgBase ?? '#0d1b2a';
  const colorBgContainer = settings?.publicColorBgContainer ?? '#1b2838';

  // Determine active route for nav highlight
  const currentActive = activePath ?? (() => {
    const p = location.pathname;
    if (p === '/home') return '/home';
    if (p.startsWith('/campaign')) return '/campaigns';
    if (p.startsWith('/map')) return '/map';
    if (p.startsWith('/shifts') || p.startsWith('/volunteer')) return '/shifts';
    if (p.startsWith('/events')) return '/events';
    if (p.startsWith('/gallery')) return '/gallery';
    if (p.startsWith('/donate')) return '/donate';
    if (p.startsWith('/pricing')) return '/pricing';
    if (p.startsWith('/shop')) return '/shop';
    return '';
  })();

  // Feature flag map for filtering
  const featureFlags: Record<string, boolean | undefined> = useMemo(() => ({
    enableInfluence: settings?.enableInfluence,
    enableMap: settings?.enableMap,
    enableMediaFeatures: settings?.enableMediaFeatures,
    enablePayments: settings?.enablePayments,
    enableEvents: settings?.enableEvents,
  }), [settings]);

  // Get filtered, sorted nav items
  const navItems = useMemo(() => {
    const items = mergeNavDefaults(settings?.navConfig?.items ?? DEFAULT_NAV_ITEMS);
    return items
      .filter(item => item.enabled)
      .filter(item => {
        if (!item.featureFlag) return true;
        // For payments flag, enablePayments defaults to false (opt-in)
        if (item.featureFlag === 'enablePayments') return featureFlags[item.featureFlag] === true;
        // Other flags default to true
        return featureFlags[item.featureFlag] !== false;
      })
      .sort((a, b) => a.order - b.order);
  }, [settings?.navConfig, featureFlags]);

  const renderDesktopLink = (item: NavItem) => {
    const isActive = currentActive === item.path;
    const icon = ICON_MAP[item.icon] ?? null;
    const linkStyle: React.CSSProperties = {
      ...navItemStyle,
      gap: navCollapsed ? 0 : 6,
      color: isActive ? '#fff' : 'rgba(255, 255, 255, 0.85)',
      fontWeight: isActive ? 600 : undefined,
      borderBottom: isActive ? '2px solid #fff' : '2px solid transparent',
      paddingBottom: 2,
    };

    if (item.external) {
      return (
        <Tooltip key={item.id} title={navCollapsed ? item.label : ''}>
          <a
            href={resolveItemUrl(item)}
            target="_blank"
            rel="noopener noreferrer"
            style={linkStyle}
            onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
            onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
          >
            {icon}
            <NavLabel label={item.label} />
          </a>
        </Tooltip>
      );
    }

    return (
      <Tooltip key={item.id} title={navCollapsed ? item.label : ''}>
        <Link
          to={item.path}
          style={linkStyle}
          onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
          onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
        >
          {icon}
          <NavLabel label={item.label} />
        </Link>
      </Tooltip>
    );
  };

  const renderMobileLink = (item: NavItem) => {
    const isActive = currentActive === item.path;
    const icon = ICON_MAP[item.icon] ?? null;
    const style: React.CSSProperties = {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '12px 24px',
      color: isActive ? '#fff' : 'rgba(255,255,255,0.85)',
      textDecoration: 'none',
      fontSize: 15,
      fontWeight: isActive ? 600 : 400,
      background: isActive ? 'rgba(255,255,255,0.1)' : 'transparent',
      borderRadius: 4,
    };

    if (item.external) {
      return (
        <a
          key={item.id}
          href={resolveItemUrl(item)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setDrawerOpen(false)}
          style={style}
        >
          {icon}
          <span>{item.label}</span>
        </a>
      );
    }

    return (
      <Link
        key={item.id}
        to={item.path}
        onClick={() => setDrawerOpen(false)}
        style={style}
      >
        {icon}
        <span>{item.label}</span>
      </Link>
    );
  };

  return (
    <>
      <div
        style={{
          background: headerGradient,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 24px',
          height: 56,
          flexShrink: 0,
        }}
      >
        {/* Left: Logo + Brand */}
        <Link to="/home" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 10 }}>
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
          <Space size={navCollapsed ? 8 : 16}>
            {navItems.map(renderDesktopLink)}

            {/* Search button */}
            <Tooltip title={navCollapsed ? 'Search (Ctrl+K)' : 'Search'}>
              <span
                role="button"
                tabIndex={0}
                onClick={() => setSearchOpen(true)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSearchOpen(true); } }}
                style={{ ...navItemStyle, gap: navCollapsed ? 0 : 6 }}
                onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
              >
                <SearchOutlined />
                <NavLabel label="Search" />
              </span>
            </Tooltip>

            {/* Collapse toggle */}
            <Tooltip title={navCollapsed ? 'Expand navigation' : 'Collapse navigation'}>
              <span
                role="button"
                tabIndex={0}
                onClick={() => setNavCollapsed(!navCollapsed)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setNavCollapsed(!navCollapsed); } }}
                style={{
                  ...navItemStyle,
                  color: 'rgba(255, 255, 255, 0.5)',
                  borderLeft: '1px solid rgba(255, 255, 255, 0.2)',
                  paddingLeft: 12,
                  marginLeft: 4,
                }}
                onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.5)'; }}
              >
                {navCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              </span>
            </Tooltip>

            {/* Auth buttons: always show Admin/Logout when logged in; show Sign In when not */}
            {isAuthenticated ? (
              <>
                <Tooltip title={navCollapsed ? 'My Profile' : ''}>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={handleMyProfile}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleMyProfile(); } }}
                    style={{ ...navItemStyle, gap: navCollapsed ? 0 : 6, opacity: profileLoading ? 0.5 : 1 }}
                    onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
                  >
                    <UserOutlined /><NavLabel label="My Profile" />
                  </span>
                </Tooltip>
                {isAdmin ? (
                  <Tooltip title={navCollapsed ? 'Admin' : ''}>
                    <Link to="/app" style={{ ...navItemStyle, gap: navCollapsed ? 0 : 6 }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
                    >
                      <AppstoreOutlined /><NavLabel label="Admin" />
                    </Link>
                  </Tooltip>
                ) : (
                  <Tooltip title={navCollapsed ? 'Volunteer Portal' : ''}>
                    <Link to="/volunteer" style={{ ...navItemStyle, gap: navCollapsed ? 0 : 6 }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
                    >
                      <TeamOutlined /><NavLabel label="Volunteer Portal" />
                    </Link>
                  </Tooltip>
                )}
                <Tooltip title={navCollapsed ? 'Logout' : ''}>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={() => logout()}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); logout(); } }}
                    style={{ ...navItemStyle, gap: navCollapsed ? 0 : 6 }}
                    onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
                  >
                    <LogoutOutlined /><NavLabel label="Logout" />
                  </span>
                </Tooltip>
              </>
            ) : showAuth && (
              <Tooltip title={navCollapsed ? 'Sign In' : ''}>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={handleSignIn}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSignIn(); } }}
                  style={{ ...navItemStyle, gap: navCollapsed ? 0 : 6 }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255, 255, 255, 0.85)'; }}
                >
                  <LoginOutlined /><NavLabel label="Sign In" />
                </span>
              </Tooltip>
            )}
          </Space>
        )}
      </div>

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
          {navItems.map(renderMobileLink)}
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', margin: '8px 24px' }} />
          {/* Auth buttons: always show Admin/Logout when logged in; show Sign In when not */}
          {isAuthenticated ? (
            <>
              <span
                role="button"
                tabIndex={0}
                onClick={() => { handleMyProfile(); setDrawerOpen(false); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { handleMyProfile(); setDrawerOpen(false); } }}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 24px', color: 'rgba(255,255,255,0.85)', cursor: 'pointer', fontSize: 15, background: 'none', border: 'none', font: 'inherit', opacity: profileLoading ? 0.5 : 1 }}
              >
                <UserOutlined /> <span>My Profile</span>
              </span>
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
          ) : showAuth && (
            <span
              role="button"
              tabIndex={0}
              onClick={() => { handleSignIn(); setDrawerOpen(false); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { handleSignIn(); setDrawerOpen(false); } }}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 24px', color: 'rgba(255,255,255,0.85)', cursor: 'pointer', fontSize: 15, background: 'none', border: 'none', font: 'inherit' }}
            >
              <LoginOutlined /> <span>Sign In</span>
            </span>
          )}
        </div>
      </Drawer>

      <PublicSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
