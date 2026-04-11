import { Card, Button, Typography, Space } from 'antd';
import { FireOutlined, CalendarOutlined, EnvironmentOutlined, RightOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import type { DashboardFeaturedEvent } from './types';

interface TakeActionCardProps {
  event: DashboardFeaturedEvent;
}

export default function TakeActionCard({ event }: TakeActionCardProps) {
  const navigate = useNavigate();

  const handleClick = () => {
    navigate(`/event/${event.slug}`);
  };

  return (
    <Card
      title={
        <Space>
          <FireOutlined style={{ color: '#ff4d4f' }} />
          <span>Take Action</span>
        </Space>
      }
      styles={{ body: { padding: 0 } }}
      style={{ overflow: 'hidden' }}
    >
      {event.coverImageUrl && (
        <div
          style={{
            height: 140,
            background: `url(${event.coverImageUrl}) center/cover`,
            borderBottom: '1px solid rgba(255,255,255,0.1)',
          }}
        />
      )}
      <div style={{ padding: 20 }}>
        <Typography.Title level={4} style={{ margin: '0 0 8px' }}>
          {event.title}
        </Typography.Title>
        <Space direction="vertical" size="small" style={{ width: '100%', marginBottom: 16 }}>
          <Typography.Text type="secondary">
            <CalendarOutlined /> {dayjs(event.date).format('MMM D, YYYY')} at {event.startTime}
          </Typography.Text>
          {event.venueName && (
            <Typography.Text type="secondary">
              <EnvironmentOutlined /> {event.venueName}
            </Typography.Text>
          )}
        </Space>
        <Button
          type="primary"
          danger
          size="large"
          block
          icon={<RightOutlined />}
          onClick={handleClick}
        >
          Take Action
        </Button>
      </div>
    </Card>
  );
}
