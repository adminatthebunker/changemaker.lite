import { useState } from 'react';
import { Card, List, Button, Typography, Tag, Space, App } from 'antd';
import {
  VideoCameraOutlined,
  MailOutlined,
  FileTextOutlined,
  CalendarOutlined,
  EnvironmentOutlined,
  TeamOutlined,
  LinkOutlined,
  CheckSquareOutlined,
  CheckCircleFilled,
  RightOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import type { DashboardActionCampaign, DashboardActionStep, ActionStepKind } from './types';

interface ActionStepsListProps {
  campaign: DashboardActionCampaign;
  onRefresh: () => void;
}

const KIND_ICONS: Record<ActionStepKind, React.ReactNode> = {
  WATCH_VIDEO: <VideoCameraOutlined />,
  SUBMIT_INFLUENCE: <MailOutlined />,
  SIGN_PETITION: <FileTextOutlined />,
  RSVP_EVENT: <CalendarOutlined />,
  SIGNUP_SHIFT: <EnvironmentOutlined />,
  JOIN_CHALLENGE: <TeamOutlined />,
  VISIT_LINK: <LinkOutlined />,
  CUSTOM: <CheckSquareOutlined />,
};

const KIND_LABELS: Record<ActionStepKind, string> = {
  WATCH_VIDEO: 'Watch',
  SUBMIT_INFLUENCE: 'Email',
  SIGN_PETITION: 'Sign',
  RSVP_EVENT: 'RSVP',
  SIGNUP_SHIFT: 'Shift',
  JOIN_CHALLENGE: 'Join',
  VISIT_LINK: 'Visit',
  CUSTOM: 'Action',
};

function resolveStepLink(step: DashboardActionStep): { to: string; external: boolean } | null {
  if (step.targetUrl) {
    const external = /^https?:\/\//i.test(step.targetUrl);
    return { to: step.targetUrl, external };
  }
  if (!step.targetId) return null;
  switch (step.kind) {
    case 'WATCH_VIDEO':
      return { to: `/gallery/watch/${step.targetId}`, external: false };
    case 'SUBMIT_INFLUENCE':
      return { to: `/campaign/${step.targetId}`, external: false };
    case 'SIGN_PETITION':
      return { to: `/petition/${step.targetId}`, external: false };
    case 'RSVP_EVENT':
      return { to: `/event/${step.targetId}`, external: false };
    case 'SIGNUP_SHIFT':
      return { to: `/volunteer/shifts?shiftId=${step.targetId}`, external: false };
    case 'JOIN_CHALLENGE':
      return { to: `/volunteer/challenges/${step.targetId}`, external: false };
    default:
      return null;
  }
}

export default function ActionStepsList({ campaign, onRefresh }: ActionStepsListProps) {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [completingStepId, setCompletingStepId] = useState<string | null>(null);

  const handleSelfReport = async (step: DashboardActionStep) => {
    setCompletingStepId(step.id);
    try {
      await api.post(`/action-campaigns/${campaign.slug}/steps/${step.id}/complete`);
      message.success('Step marked as done');
      onRefresh();
    } catch {
      message.error('Failed to mark step as done');
    } finally {
      setCompletingStepId(null);
    }
  };

  const handleNavigate = (step: DashboardActionStep) => {
    const link = resolveStepLink(step);
    if (!link) return;
    if (link.external) {
      window.open(link.to, '_blank', 'noopener,noreferrer');
    } else {
      navigate(link.to);
    }
  };

  const sortedSteps = [...campaign.steps].sort((a, b) => a.order - b.order);

  return (
    <Card
      title={
        <Space>
          <UnorderedListOutlined />
          <span>Actions</span>
        </Space>
      }
      extra={
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {campaign.completedSteps} of {campaign.totalSteps}
        </Typography.Text>
      }
      styles={{ body: { padding: 0 } }}
    >
      <List
        dataSource={sortedSteps}
        renderItem={(step) => {
          const isSelfReport = step.kind === 'CUSTOM' || step.kind === 'VISIT_LINK';
          const canNavigate = resolveStepLink(step) !== null;
          return (
            <List.Item
              style={{ padding: '10px 20px', opacity: step.completed ? 0.65 : 1 }}
              actions={[
                step.completed ? (
                  <Tag color="success" icon={<CheckCircleFilled />}>Completed</Tag>
                ) : isSelfReport ? (
                  <Space size="small">
                    {canNavigate && (
                      <Button size="small" onClick={() => handleNavigate(step)}>Open</Button>
                    )}
                    <Button
                      size="small"
                      type="primary"
                      loading={completingStepId === step.id}
                      onClick={() => handleSelfReport(step)}
                    >
                      Mark done
                    </Button>
                  </Space>
                ) : (
                  <Button
                    size="small"
                    type="primary"
                    icon={<RightOutlined />}
                    onClick={() => handleNavigate(step)}
                    disabled={!canNavigate}
                  >
                    Take Action
                  </Button>
                ),
              ]}
            >
              <List.Item.Meta
                avatar={
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: step.completed ? '#52c41a' : 'rgba(52,152,219,0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 14,
                      color: step.completed ? '#fff' : 'rgba(255,255,255,0.85)',
                    }}
                  >
                    {step.completed ? <CheckCircleFilled /> : KIND_ICONS[step.kind]}
                  </div>
                }
                title={
                  <span style={{ fontSize: 13 }}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {KIND_LABELS[step.kind]}:
                    </Typography.Text>{' '}
                    {step.label}
                  </span>
                }
              />
            </List.Item>
          );
        }}
      />
    </Card>
  );
}
