import { useNavigate, useLocation } from 'react-router-dom';
import { Typography } from 'antd';
import {
  HomeOutlined,
  ThunderboltOutlined,
  VideoCameraOutlined,
  AppstoreOutlined,
  StarOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  path: string;
}

export default function MediaBottomNav() {
  const navigate = useNavigate();
  const location = useLocation();

  // Navigation items (shortened labels for mobile)
  const navItems: NavItem[] = [
    { key: 'all', label: 'All', icon: <HomeOutlined />, path: '/gallery' },
    { key: 'shorts', label: 'Shorts', icon: <ThunderboltOutlined />, path: '/gallery/shorts' },
    { key: 'videos', label: 'Vids', icon: <VideoCameraOutlined />, path: '/gallery/videos' },
    {
      key: 'compilations',
      label: 'Comps',
      icon: <AppstoreOutlined />,
      path: '/gallery/compilations',
    },
    { key: 'curated', label: 'Curated', icon: <StarOutlined />, path: '/gallery/curated' },
    { key: 'playback', label: 'Play', icon: <PlayCircleOutlined />, path: '/gallery/playback' },
  ];

  // Determine active nav item from current path
  const getActiveKey = () => {
    const path = location.pathname;
    if (path === '/gallery') return 'all';
    const match = navItems.find((item) => path.startsWith(item.path));
    return match ? match.key : 'all';
  };

  const activeKey = getActiveKey();

  const handleNavigate = (path: string) => {
    navigate(path);
  };

  return (
    <div
      className="md:hidden" // Hide on desktop (>= 768px), show on mobile (< 768px)
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        height: 56,
        background: '#18181b', // zinc-900
        borderTop: '1px solid rgba(255,255,255,0.06)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-around',
        padding: '0 4px',
        zIndex: 1000,
      }}
    >
      {navItems.map((item) => {
        const isActive = activeKey === item.key;
        return (
          <div
            key={item.key}
            onClick={() => handleNavigate(item.path)}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              padding: '6px 4px',
              cursor: 'pointer',
              color: isActive ? '#9333ea' : 'rgba(255,255,255,0.65)',
              transition: 'color 0.2s ease',
            }}
          >
            <span style={{ fontSize: 20 }}>{item.icon}</span>
            <Text
              style={{
                fontSize: 10,
                color: 'inherit',
                fontWeight: isActive ? 500 : 400,
                textAlign: 'center',
                lineHeight: 1.2,
              }}
            >
              {item.label}
            </Text>
          </div>
        );
      })}
    </div>
  );
}
