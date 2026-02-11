import { useNavigate, useLocation } from 'react-router-dom';
import { theme } from 'antd';
import {
  EnvironmentOutlined,
  CalendarOutlined,
  HistoryOutlined,
  NodeIndexOutlined,
} from '@ant-design/icons';

const NAV_ITEMS = [
  { key: '/volunteer', icon: EnvironmentOutlined, label: 'Map' },
  { key: '/volunteer/shifts', icon: CalendarOutlined, label: 'Shifts' },
  { key: '/volunteer/activity', icon: HistoryOutlined, label: 'Activity' },
  { key: '/volunteer/routes', icon: NodeIndexOutlined, label: 'Routes' },
];

interface VolunteerFooterNavProps {
  style?: React.CSSProperties;
}

export default function VolunteerFooterNav({ style }: VolunteerFooterNavProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { token } = theme.useToken();

  const activeKey = (() => {
    const path = location.pathname;
    if (path === '/volunteer') return '/volunteer';
    for (const item of NAV_ITEMS) {
      if (item.key !== '/volunteer' && path.startsWith(item.key)) return item.key;
    }
    return '/volunteer';
  })();

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-around',
        minHeight: 56,
        background: 'rgba(13, 27, 42, 0.95)',
        borderTop: '1px solid rgba(255,255,255,0.1)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        ...style,
      }}
    >
      {NAV_ITEMS.map(({ key, icon: Icon, label }) => {
        const isActive = activeKey === key;
        return (
          <div
            key={key}
            onClick={() => navigate(key)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 1,
              cursor: 'pointer',
              padding: '6px 0',
              color: isActive ? token.colorPrimary : 'rgba(255,255,255,0.5)',
              transition: 'color 0.2s',
            }}
          >
            <Icon style={{ fontSize: 22, marginBottom: 2 }} />
            <span style={{ fontSize: 12, lineHeight: '16px', fontWeight: isActive ? 600 : 400 }}>
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
