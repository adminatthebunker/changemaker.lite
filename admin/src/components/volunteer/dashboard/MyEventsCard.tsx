import { Card, List, Button, Typography, Space, Empty, Tag } from 'antd';
import { CalendarOutlined, TagOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import type { DashboardMyEvent } from './types';

interface MyEventsCardProps {
  events: DashboardMyEvent[];
}

export default function MyEventsCard({ events }: MyEventsCardProps) {
  const navigate = useNavigate();

  return (
    <Card
      title={
        <Space>
          <CalendarOutlined />
          <span>My Events</span>
        </Space>
      }
      styles={{ body: { padding: 0 } }}
    >
      {events.length === 0 ? (
        <div style={{ padding: 24 }}>
          <Empty
            description="You haven't RSVPed to any events yet."
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        </div>
      ) : (
        <List
          dataSource={events}
          renderItem={(event) => (
            <List.Item
              style={{ padding: '12px 20px' }}
              actions={[
                <Button
                  size="small"
                  type="link"
                  onClick={() => navigate(`/event/${event.eventSlug}`)}
                >
                  Details
                </Button>,
              ]}
            >
              <List.Item.Meta
                title={event.eventTitle}
                description={
                  <Space size={8} wrap>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {dayjs(event.eventDate).format('MMM D, YYYY')}
                    </Typography.Text>
                    {event.tierName && (
                      <Tag icon={<TagOutlined />} color="blue">
                        {event.tierName}
                      </Tag>
                    )}
                  </Space>
                }
              />
            </List.Item>
          )}
        />
      )}
    </Card>
  );
}
