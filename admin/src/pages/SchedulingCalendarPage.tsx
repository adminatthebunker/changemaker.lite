import { useRef } from 'react';
import { Typography, Space } from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import UnifiedCalendar from '@/components/calendar/UnifiedCalendar';
import type { UnifiedCalendarItem } from '@/types/api';
import { useNavigate } from 'react-router-dom';

const { Title, Text } = Typography;

export default function SchedulingCalendarPage() {
  const navigate = useNavigate();
  const addEventRef = useRef<(() => void) | null>(null);

  const handleShiftClick = (item: UnifiedCalendarItem) => {
    if (item.shiftId) {
      navigate('/app/map/shifts');
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <Title level={3} style={{ margin: 0 }}>
          <CalendarOutlined style={{ marginRight: 8 }} />
          Scheduling Calendar
        </Title>

        {/* Legend */}
        <Space size={12} wrap>
          <Space size={4}>
            <div style={{ width: 12, height: 12, borderRadius: 2, background: '#1890ff' }} />
            <Text type="secondary" style={{ fontSize: 13 }}>Shifts</Text>
          </Space>
          <Space size={4}>
            <div style={{ width: 12, height: 12, borderRadius: 2, background: '#fa8c16' }} />
            <Text type="secondary" style={{ fontSize: 13 }}>Polls</Text>
          </Space>
          <Space size={4}>
            <div style={{ width: 12, height: 12, borderRadius: 2, background: '#722ed1' }} />
            <Text type="secondary" style={{ fontSize: 13 }}>Ticketed Events</Text>
          </Space>
          <Space size={4}>
            <div style={{ width: 12, height: 12, borderRadius: 2, background: '#52c41a' }} />
            <Text type="secondary" style={{ fontSize: 13 }}>Community Events</Text>
          </Space>
        </Space>
      </div>

      <UnifiedCalendar
        onShiftSignup={handleShiftClick}
        onAddEvent={addEventRef}
      />
    </div>
  );
}
