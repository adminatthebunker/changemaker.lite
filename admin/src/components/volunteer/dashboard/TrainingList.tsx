import { useState } from 'react';
import { Card, List, Button, Typography, Tag, Space, Empty, App } from 'antd';
import { ReadOutlined, CalendarOutlined, ClockCircleOutlined, EnvironmentOutlined, CheckOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '@/lib/api';
import type { DashboardTraining } from './types';

interface TrainingListProps {
  trainings: DashboardTraining[];
  onRefresh: () => void;
}

export default function TrainingList({ trainings, onRefresh }: TrainingListProps) {
  const { message } = App.useApp();
  const [signingUpId, setSigningUpId] = useState<string | null>(null);

  const handleSignup = async (training: DashboardTraining) => {
    setSigningUpId(training.id);
    try {
      await api.post(`/map/shifts/volunteer/${training.id}/signup`);
      message.success('You are signed up');
      onRefresh();
    } catch {
      message.error('Failed to sign up for training');
    } finally {
      setSigningUpId(null);
    }
  };

  return (
    <Card
      title={
        <Space>
          <ReadOutlined />
          <span>Upcoming Trainings</span>
        </Space>
      }
      styles={{ body: { padding: 0 } }}
    >
      {trainings.length === 0 ? (
        <div style={{ padding: 24 }}>
          <Empty description="No upcoming trainings" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        </div>
      ) : (
        <List
          dataSource={trainings}
          renderItem={(training) => {
            const full = training.maxVolunteers > 0 && training.currentVolunteers >= training.maxVolunteers;
            return (
              <List.Item
                style={{ padding: '12px 20px' }}
                actions={[
                  training.isSignedUp ? (
                    <Tag color="success" icon={<CheckOutlined />}>Signed up</Tag>
                  ) : (
                    <Button
                      size="small"
                      type="primary"
                      loading={signingUpId === training.id}
                      disabled={full}
                      onClick={() => handleSignup(training)}
                    >
                      {full ? 'Full' : 'RSVP'}
                    </Button>
                  ),
                ]}
              >
                <List.Item.Meta
                  title={training.title}
                  description={
                    <Space direction="vertical" size={2}>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        <CalendarOutlined /> {dayjs(training.date).format('MMM D, YYYY')}
                      </Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        <ClockCircleOutlined /> {training.startTime} – {training.endTime}
                      </Typography.Text>
                      {training.location && (
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          <EnvironmentOutlined /> {training.location}
                        </Typography.Text>
                      )}
                    </Space>
                  }
                />
              </List.Item>
            );
          }}
        />
      )}
    </Card>
  );
}
