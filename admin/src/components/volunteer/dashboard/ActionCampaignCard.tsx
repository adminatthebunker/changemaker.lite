import { Card, Progress, Typography, Space, Tag, Alert } from 'antd';
import { TrophyOutlined } from '@ant-design/icons';
import type { DashboardActionCampaign } from './types';

interface ActionCampaignCardProps {
  campaign: DashboardActionCampaign;
}

export default function ActionCampaignCard({ campaign }: ActionCampaignCardProps) {
  const percent = campaign.totalSteps > 0
    ? Math.round((campaign.completedSteps / campaign.totalSteps) * 100)
    : 0;

  const nextStep = [...campaign.steps]
    .sort((a, b) => a.order - b.order)
    .find((s) => !s.completed);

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

        {!campaign.rewardEarned && campaign.rewardText && (
          <Typography.Paragraph style={{ marginBottom: 0, fontSize: 13 }}>
            <TrophyOutlined /> <strong>Reward:</strong> {campaign.rewardText}
          </Typography.Paragraph>
        )}

        {nextStep && !campaign.rewardEarned && (
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            <strong>Next:</strong> {nextStep.label}
          </Typography.Text>
        )}
      </Space>
    </Card>
  );
}
