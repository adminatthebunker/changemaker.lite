import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Drawer, Typography, Button, Select, Statistic, Space, Divider, List } from 'antd';
import {
  HistoryOutlined,
  LogoutOutlined,
  PlayCircleOutlined,
  AimOutlined,
} from '@ant-design/icons';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import type { MyAssignment, MyCanvassStats } from '@/types/canvass';
import type { PublicCut } from '@/types/api';

interface VolunteerMapDrawerProps {
  open: boolean;
  onClose: () => void;
  cuts: PublicCut[];
  onStartSession: (cutId: string, shiftId?: string) => void;
}

export default function VolunteerMapDrawer({
  open,
  onClose,
  cuts,
  onStartSession,
}: VolunteerMapDrawerProps) {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const [stats, setStats] = useState<MyCanvassStats | null>(null);
  const [assignments, setAssignments] = useState<MyAssignment[]>([]);
  const [freeCutId, setFreeCutId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // Load stats and assignments when drawer opens
    api.get('/map/canvass/my/stats').then(({ data }) => setStats(data)).catch(() => {});
    api.get('/map/canvass/my/assignments').then(({ data }) => setAssignments(data)).catch(() => {});
  }, [open]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <Drawer
      placement="left"
      open={open}
      onClose={onClose}
      width={300}
      styles={{
        body: { padding: '16px', display: 'flex', flexDirection: 'column' },
        header: { display: 'none' },
      }}
    >
      <Typography.Text strong style={{ fontSize: 16, display: 'block', marginBottom: 4 }}>
        {user?.name || user?.email || 'Volunteer'}
      </Typography.Text>
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 16 }}>
        {user?.email}
      </Typography.Text>

      {/* Mini stats */}
      {stats && (
        <Space size="large" style={{ marginBottom: 16 }}>
          <Statistic title="Today" value={stats.todayVisits} valueStyle={{ fontSize: 20 }} />
          <Statistic title="Total" value={stats.totalVisits} valueStyle={{ fontSize: 20 }} />
        </Space>
      )}

      <Divider style={{ margin: '8px 0' }} />

      {/* Assignments */}
      {assignments.length > 0 && (
        <>
          <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13 }}>
            My Assignments
          </Typography.Text>
          <List
            size="small"
            dataSource={assignments}
            style={{ marginBottom: 12, maxHeight: 200, overflowY: 'auto' }}
            renderItem={(a) => (
              <List.Item
                style={{ padding: '6px 0' }}
                actions={[
                  <Button
                    key="start"
                    type="primary"
                    size="small"
                    icon={<PlayCircleOutlined />}
                    onClick={() => { onStartSession(a.cutId, a.shiftId); onClose(); }}
                  >
                    Start
                  </Button>,
                ]}
              >
                <List.Item.Meta
                  title={<span style={{ fontSize: 13 }}>{a.cutName}</span>}
                  description={
                    <span style={{ fontSize: 11 }}>
                      {a.shiftTitle} &middot; {Math.round(a.completionPercentage)}%
                    </span>
                  }
                />
              </List.Item>
            )}
          />
          <Divider style={{ margin: '8px 0' }} />
        </>
      )}

      {/* Free session — pick a cut */}
      <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13 }}>
        Start Session (Any Cut)
      </Typography.Text>
      <Space.Compact style={{ width: '100%', marginBottom: 16 }}>
        <Select
          placeholder="Select a cut..."
          style={{ flex: 1 }}
          value={freeCutId}
          onChange={setFreeCutId}
          options={cuts.map((c) => ({ label: c.name, value: c.id }))}
          allowClear
        />
        <Button
          type="primary"
          icon={<AimOutlined />}
          disabled={!freeCutId}
          onClick={() => { if (freeCutId) { onStartSession(freeCutId); onClose(); } }}
        >
          Go
        </Button>
      </Space.Compact>

      {/* Navigation links */}
      <Button
        type="text"
        icon={<HistoryOutlined />}
        block
        style={{ textAlign: 'left', marginBottom: 4 }}
        onClick={() => { navigate('/volunteer/activity'); onClose(); }}
      >
        My Activity
      </Button>

      <div style={{ flex: 1 }} />

      <Divider style={{ margin: '8px 0' }} />
      <Button
        type="text"
        danger
        icon={<LogoutOutlined />}
        block
        style={{ textAlign: 'left' }}
        onClick={handleLogout}
      >
        Logout
      </Button>
    </Drawer>
  );
}
