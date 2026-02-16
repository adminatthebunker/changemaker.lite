import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Typography, Space, Tooltip } from 'antd';
import {
  HomeOutlined,
  ThunderboltOutlined,
  VideoCameraOutlined,
  AppstoreOutlined,
  StarOutlined,
  PlayCircleOutlined,
  TeamOutlined,
  UserOutlined,
  SettingOutlined,
  LoginOutlined,
  LogoutOutlined,
  BarChartOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  DownOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { useAuthStore } from '@/stores/auth.store';

const { Text } = Typography;

interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  path: string;
}

interface SectionState {
  content: boolean;
  activity: boolean;
  online: boolean;
  account: boolean;
}

export default function MediaSidebar() {
  const navigate = useNavigate();
  const location = useLocation();

  // Only hydrate auth if tokens exist (prevents 401 errors on public pages)
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const hydrate = useAuthStore((state) => state.hydrate);

  useEffect(() => {
    // Check if auth tokens exist before attempting to hydrate
    const accessToken = localStorage.getItem('access_token');
    const refreshToken = localStorage.getItem('refresh_token');

    if (accessToken || refreshToken) {
      hydrate();
    }
  }, [hydrate]);

  // Sidebar collapse state (persisted in localStorage)
  const [collapsed, setCollapsed] = useState(() => {
    const saved = localStorage.getItem('media_sidebar_collapsed');
    return saved ? JSON.parse(saved) : false;
  });

  // Section collapse states (persisted in localStorage)
  const [sections, setSections] = useState<SectionState>(() => {
    const saved = localStorage.getItem('media_sidebar_sections');
    return saved
      ? JSON.parse(saved)
      : { content: true, activity: true, online: true, account: true };
  });

  // Mock data for activity feed (currently empty)
  const recentVideos: any[] = [];

  // Save collapse state to localStorage
  useEffect(() => {
    localStorage.setItem('media_sidebar_collapsed', JSON.stringify(collapsed));
  }, [collapsed]);

  useEffect(() => {
    localStorage.setItem('media_sidebar_sections', JSON.stringify(sections));
  }, [sections]);

  // Navigation items
  const navItems: NavItem[] = [
    { key: 'all', label: 'All', icon: <HomeOutlined />, path: '/gallery' },
    { key: 'shorts', label: 'Shorts', icon: <ThunderboltOutlined />, path: '/gallery/shorts' },
    { key: 'videos', label: 'Videos', icon: <VideoCameraOutlined />, path: '/gallery/videos' },
    {
      key: 'compilations',
      label: 'Compilations',
      icon: <AppstoreOutlined />,
      path: '/gallery/compilations',
    },
    { key: 'curated', label: 'Curated', icon: <StarOutlined />, path: '/gallery/curated' },
    { key: 'playback', label: 'Playback', icon: <PlayCircleOutlined />, path: '/gallery/playback' },
  ];

  // Determine active nav item from current path
  const getActiveKey = () => {
    const path = location.pathname;
    if (path === '/gallery') return 'all';
    const match = navItems.find((item) => path.startsWith(item.path));
    return match ? match.key : 'all';
  };

  const activeKey = getActiveKey();

  // Toggle section collapse
  const toggleSection = (section: keyof SectionState) => {
    setSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  // Handle navigation
  const handleNavigate = (path: string) => {
    navigate(path);
  };

  // Handle logout
  const handleLogout = async () => {
    await logout();
    navigate('/gallery');
  };

  // Sidebar width
  const sidebarWidth = collapsed ? 64 : 256;

  return (
    <div
      style={{
        width: sidebarWidth,
        height: '100vh',
        background: '#18181b', // zinc-900
        borderRight: '1px solid rgba(255,255,255,0.06)',
        display: 'flex',
        flexDirection: 'column',
        transition: 'width 0.3s ease',
        overflow: 'hidden',
        position: 'fixed',
        left: 0,
        top: 0,
        zIndex: 100,
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: collapsed ? '16px 8px' : '16px',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          textAlign: collapsed ? 'center' : 'left',
        }}
      >
        {!collapsed && (
          <Space direction="vertical" size={4} style={{ width: '100%' }}>
            <Text
              strong
              style={{
                fontSize: 18,
                color: '#9333ea',
                letterSpacing: '0.5px',
              }}
            >
              Media Gallery
            </Text>
            <Text
              type="secondary"
              style={{
                fontSize: 12,
                color: 'rgba(255,255,255,0.45)',
              }}
            >
              Video Platform
            </Text>
          </Space>
        )}
        {collapsed && (
          <PlayCircleOutlined
            style={{
              fontSize: 24,
              color: '#9333ea',
            }}
          />
        )}
      </div>

      {/* Scrollable content */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        {/* Content Navigation Section */}
        <div style={{ padding: collapsed ? '12px 0' : '12px' }}>
          {/* Section header */}
          {!collapsed && (
            <div
              onClick={() => toggleSection('content')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <Text
                strong
                style={{
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.45)',
                  letterSpacing: '1px',
                }}
              >
                CONTENT
              </Text>
              {sections.content ? (
                <DownOutlined style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }} />
              ) : (
                <RightOutlined style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }} />
              )}
            </div>
          )}

          {/* Nav items */}
          {sections.content && (
            <div style={{ marginTop: collapsed ? 0 : 8 }}>
              {navItems.map((item) => {
                const isActive = activeKey === item.key;
                return (
                  <Tooltip
                    key={item.key}
                    title={collapsed ? item.label : ''}
                    placement="right"
                  >
                    <div
                      onClick={() => handleNavigate(item.path)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: collapsed ? '12px 0' : '12px 16px',
                        margin: collapsed ? '4px 0' : '2px 0',
                        cursor: 'pointer',
                        background: isActive ? '#9333ea' : 'transparent',
                        borderRadius: collapsed ? 0 : 8,
                        color: isActive
                          ? '#fff'
                          : 'rgba(255,255,255,0.85)',
                        transition: 'all 0.2s ease',
                        justifyContent: collapsed ? 'center' : 'flex-start',
                      }}
                      onMouseEnter={(e) => {
                        if (!isActive) {
                          e.currentTarget.style.background = 'rgba(147, 51, 234, 0.1)';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) {
                          e.currentTarget.style.background = 'transparent';
                        }
                      }}
                    >
                      <span style={{ fontSize: 18 }}>{item.icon}</span>
                      {!collapsed && (
                        <Text
                          style={{
                            fontSize: 14,
                            color: 'inherit',
                            fontWeight: isActive ? 500 : 400,
                          }}
                        >
                          {item.label}
                        </Text>
                      )}
                    </div>
                  </Tooltip>
                );
              })}
            </div>
          )}
        </div>

        {/* Activity Section */}
        {!collapsed && (
          <div style={{ padding: '12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <div
              onClick={() => toggleSection('activity')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <Text
                strong
                style={{
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.45)',
                  letterSpacing: '1px',
                }}
              >
                ACTIVITY
              </Text>
              {sections.activity ? (
                <DownOutlined style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }} />
              ) : (
                <RightOutlined style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }} />
              )}
            </div>

            {sections.activity && (
              <div
                style={{
                  marginTop: 8,
                  maxHeight: 200,
                  overflowY: 'auto',
                }}
              >
                {recentVideos.length === 0 ? (
                  <div style={{ padding: '12px 16px' }}>
                    <Text
                      type="secondary"
                      style={{
                        fontSize: 12,
                        color: 'rgba(255,255,255,0.35)',
                      }}
                    >
                      No recent activity
                    </Text>
                  </div>
                ) : (
                  recentVideos.slice(0, 10).map((video, index) => (
                    <div
                      key={index}
                      style={{
                        padding: '8px 16px',
                        fontSize: 12,
                        color: 'rgba(255,255,255,0.65)',
                        borderBottom: '1px solid rgba(255,255,255,0.03)',
                      }}
                    >
                      <div style={{ marginBottom: 4 }}>{video.title}</div>
                      <Text
                        type="secondary"
                        style={{
                          fontSize: 11,
                          color: 'rgba(255,255,255,0.35)',
                        }}
                      >
                        {video.timestamp}
                      </Text>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Online Section */}
        {!collapsed && (
          <div style={{ padding: '12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <div
              onClick={() => toggleSection('online')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <Text
                strong
                style={{
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.45)',
                  letterSpacing: '1px',
                }}
              >
                ONLINE
              </Text>
              {sections.online ? (
                <DownOutlined style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }} />
              ) : (
                <RightOutlined style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }} />
              )}
            </div>

            {sections.online && (
              <div style={{ padding: '12px 16px' }}>
                <Space>
                  <TeamOutlined style={{ color: '#9333ea' }} />
                  <Text
                    style={{
                      fontSize: 13,
                      color: 'rgba(255,255,255,0.85)',
                    }}
                  >
                    Anonymous viewers
                  </Text>
                </Space>
              </div>
            )}
          </div>
        )}

        {/* Account Section */}
        <div
          style={{
            padding: collapsed ? '12px 0' : '12px',
            borderTop: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          {!collapsed && (
            <div
              onClick={() => toggleSection('account')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <Text
                strong
                style={{
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.45)',
                  letterSpacing: '1px',
                }}
              >
                ACCOUNT
              </Text>
              {sections.account ? (
                <DownOutlined style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }} />
              ) : (
                <RightOutlined style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }} />
              )}
            </div>
          )}

          {sections.account && (
            <div style={{ marginTop: collapsed ? 0 : 8 }}>
              {user ? (
                <>
                  {/* User info */}
                  {!collapsed && (
                    <div
                      style={{
                        padding: '12px 16px',
                        marginBottom: 8,
                        background: 'rgba(147, 51, 234, 0.05)',
                        borderRadius: 8,
                      }}
                    >
                      <Space>
                        <UserOutlined style={{ color: '#9333ea' }} />
                        <Text
                          style={{
                            fontSize: 13,
                            color: 'rgba(255,255,255,0.85)',
                          }}
                        >
                          {user.email}
                        </Text>
                      </Space>
                    </div>
                  )}

                  {/* My Stats */}
                  <Tooltip title={collapsed ? 'My Stats' : ''} placement="right">
                    <div
                      onClick={() => navigate('/app')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: collapsed ? '12px 0' : '12px 16px',
                        margin: collapsed ? '4px 0' : '2px 0',
                        cursor: 'pointer',
                        borderRadius: collapsed ? 0 : 8,
                        color: 'rgba(255,255,255,0.85)',
                        transition: 'all 0.2s ease',
                        justifyContent: collapsed ? 'center' : 'flex-start',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(147, 51, 234, 0.1)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <BarChartOutlined style={{ fontSize: 18 }} />
                      {!collapsed && <Text style={{ fontSize: 14, color: 'inherit' }}>My Stats</Text>}
                    </div>
                  </Tooltip>

                  {/* Settings */}
                  <Tooltip title={collapsed ? 'Settings' : ''} placement="right">
                    <div
                      onClick={() => navigate('/app/settings')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: collapsed ? '12px 0' : '12px 16px',
                        margin: collapsed ? '4px 0' : '2px 0',
                        cursor: 'pointer',
                        borderRadius: collapsed ? 0 : 8,
                        color: 'rgba(255,255,255,0.85)',
                        transition: 'all 0.2s ease',
                        justifyContent: collapsed ? 'center' : 'flex-start',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(147, 51, 234, 0.1)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <SettingOutlined style={{ fontSize: 18 }} />
                      {!collapsed && <Text style={{ fontSize: 14, color: 'inherit' }}>Settings</Text>}
                    </div>
                  </Tooltip>

                  {/* Sign Out */}
                  <Tooltip title={collapsed ? 'Sign Out' : ''} placement="right">
                    <div
                      onClick={handleLogout}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: collapsed ? '12px 0' : '12px 16px',
                        margin: collapsed ? '4px 0' : '2px 0',
                        cursor: 'pointer',
                        borderRadius: collapsed ? 0 : 8,
                        color: 'rgba(255,255,255,0.85)',
                        transition: 'all 0.2s ease',
                        justifyContent: collapsed ? 'center' : 'flex-start',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(147, 51, 234, 0.1)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <LogoutOutlined style={{ fontSize: 18 }} />
                      {!collapsed && <Text style={{ fontSize: 14, color: 'inherit' }}>Sign Out</Text>}
                    </div>
                  </Tooltip>
                </>
              ) : (
                // Sign In button
                <Tooltip title={collapsed ? 'Sign In' : ''} placement="right">
                  <div
                    onClick={() => navigate('/auth/login')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: collapsed ? '12px 0' : '12px 16px',
                      margin: collapsed ? '4px 0' : '2px 0',
                      cursor: 'pointer',
                      borderRadius: collapsed ? 0 : 8,
                      color: '#9333ea',
                      transition: 'all 0.2s ease',
                      justifyContent: collapsed ? 'center' : 'flex-start',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(147, 51, 234, 0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <LoginOutlined style={{ fontSize: 18 }} />
                    {!collapsed && <Text style={{ fontSize: 14, color: 'inherit' }}>Sign In</Text>}
                  </div>
                </Tooltip>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer with collapse toggle */}
      <div
        style={{
          padding: collapsed ? '12px 0' : '12px 16px',
          borderTop: '1px solid rgba(255,255,255,0.06)',
          textAlign: 'center',
        }}
      >
        {!collapsed && (
          <Text
            type="secondary"
            style={{
              fontSize: 11,
              color: 'rgba(255,255,255,0.35)',
              display: 'block',
              marginBottom: 8,
            }}
          >
            v2.0.0
          </Text>
        )}
        <div
          onClick={() => setCollapsed(!collapsed)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '8px',
            cursor: 'pointer',
            borderRadius: 8,
            color: 'rgba(255,255,255,0.65)',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(147, 51, 234, 0.1)';
            e.currentTarget.style.color = '#9333ea';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = 'rgba(255,255,255,0.65)';
          }}
        >
          {collapsed ? (
            <MenuUnfoldOutlined style={{ fontSize: 18 }} />
          ) : (
            <>
              <MenuFoldOutlined style={{ fontSize: 16, marginRight: 8 }} />
              <Text style={{ fontSize: 13, color: 'inherit' }}>Collapse</Text>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
