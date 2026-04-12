import { useState } from 'react';
import { Card, Button, Typography, Tag, Space, App } from 'antd';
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
      styles={{
        header: { borderBottom: '1px solid rgba(255,255,255,0.06)', padding: '12px 20px', minHeight: 'auto' },
        body: { padding: 0 },
      }}
      title={
        <Typography.Text style={{ fontSize: 14, fontWeight: 600 }}>
          {campaign.completedSteps} of {campaign.totalSteps} Actions
        </Typography.Text>
      }
    >
      {sortedSteps.map((step, i) => {
        const isSelfReport = step.kind === 'CUSTOM' || step.kind === 'VISIT_LINK';
        const canNavigate = resolveStepLink(step) !== null;

        return (
          <div
            key={step.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 20px',
              borderTop: i > 0 ? '1px solid rgba(255,255,255,0.04)' : undefined,
              opacity: step.completed ? 0.55 : 1,
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: '50%',
                  background: step.completed ? '#52c41a' : 'rgba(52,152,219,0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 13,
                  flexShrink: 0,
                  color: step.completed ? '#fff' : 'rgba(255,255,255,0.7)',
                }}
              >
                {step.completed ? <CheckCircleFilled /> : KIND_ICONS[step.kind]}
              </div>
              <div style={{ minWidth: 0 }}>
                <Typography.Text strong style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', display: 'block' }}>
                  {KIND_LABELS[step.kind]}
                </Typography.Text>
                <Typography.Text
                  style={{
                    fontSize: 13,
                    display: 'block',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    textDecoration: step.completed ? 'line-through' : 'none',
                  }}
                >
                  {step.label}
                </Typography.Text>
              </div>
            </div>

            <div style={{ flexShrink: 0 }}>
              {step.completed ? (
                <Tag color="success" style={{ margin: 0 }}>Done</Tag>
              ) : isSelfReport ? (
                <Space size={4}>
                  {canNavigate && (
                    <Button size="small" type="text" onClick={() => handleNavigate(step)}>Open</Button>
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
                  type="link"
                  onClick={() => handleNavigate(step)}
                  disabled={!canNavigate}
                  style={{ fontWeight: 600 }}
                >
                  Take Action
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </Card>
  );
}
