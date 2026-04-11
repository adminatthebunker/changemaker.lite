import { useState } from 'react';
import { Card, Progress, List, Button, Typography, Space, Tag, Alert, App } from 'antd';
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
  TrophyOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import type { DashboardActionCampaign, DashboardActionStep, ActionStepKind } from './types';

interface ActionCampaignCardProps {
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

export default function ActionCampaignCard({ campaign, onRefresh }: ActionCampaignCardProps) {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [completingStepId, setCompletingStepId] = useState<string | null>(null);

  const percent = campaign.totalSteps > 0
    ? Math.round((campaign.completedSteps / campaign.totalSteps) * 100)
    : 0;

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
    if (!link) {
      message.info('No link configured for this step');
      return;
    }
    if (link.external) {
      window.open(link.to, '_blank', 'noopener,noreferrer');
    } else {
      navigate(link.to);
    }
  };

  return (
    <Card
      title={
        <Space>
          <TrophyOutlined />
          <span>Your Goal</span>
        </Space>
      }
      styles={{ body: { padding: 20 } }}
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            {campaign.title}
          </Typography.Title>
          {campaign.description && (
            <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0, fontSize: 13 }}>
              {campaign.description}
            </Typography.Paragraph>
          )}
          {campaign.rewardText && !campaign.rewardEarned && (
            <Typography.Paragraph style={{ marginTop: 8, marginBottom: 0, fontSize: 13 }}>
              <TrophyOutlined /> <strong>Reward:</strong> {campaign.rewardText}
            </Typography.Paragraph>
          )}
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <Typography.Text style={{ fontSize: 13 }}>
              Progress: {campaign.completedSteps} of {campaign.totalSteps} complete
            </Typography.Text>
            {campaign.rewardEarned && <Tag color="gold">Reward Earned!</Tag>}
          </div>
          <Progress
            percent={percent}
            status={campaign.rewardEarned ? 'success' : 'active'}
            showInfo={false}
          />
        </div>

        {campaign.rewardEarned && campaign.rewardText && (
          <Alert
            type="success"
            showIcon
            message="You've earned your reward!"
            description={campaign.rewardText}
          />
        )}

        <List
          dataSource={[...campaign.steps].sort((a, b) => a.order - b.order)}
          renderItem={(step) => {
            const isSelfReport = step.kind === 'CUSTOM' || step.kind === 'VISIT_LINK';
            const canNavigate = resolveStepLink(step) !== null;
            return (
              <List.Item
                style={{
                  opacity: step.completed ? 0.7 : 1,
                  padding: '12px 0',
                }}
                actions={[
                  step.completed ? (
                    <Tag color="success" icon={<CheckCircleFilled />}>
                      Completed
                    </Tag>
                  ) : isSelfReport ? (
                    <Space size="small">
                      {canNavigate && (
                        <Button
                          size="small"
                          icon={<RightOutlined />}
                          onClick={() => handleNavigate(step)}
                        >
                          Open
                        </Button>
                      )}
                      <Button
                        size="small"
                        type="primary"
                        loading={completingStepId === step.id}
                        onClick={() => handleSelfReport(step)}
                      >
                        Mark as done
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
                      Take action
                    </Button>
                  ),
                ]}
              >
                <List.Item.Meta
                  avatar={
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        background: step.completed ? '#52c41a' : 'rgba(52,152,219,0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 16,
                        color: step.completed ? '#fff' : 'rgba(255,255,255,0.85)',
                      }}
                    >
                      {step.completed ? <CheckCircleFilled /> : KIND_ICONS[step.kind]}
                    </div>
                  }
                  title={
                    <span style={{ textDecoration: step.completed ? 'line-through' : 'none' }}>
                      {step.label}
                    </span>
                  }
                  description={step.description}
                />
              </List.Item>
            );
          }}
        />
      </Space>
    </Card>
  );
}
