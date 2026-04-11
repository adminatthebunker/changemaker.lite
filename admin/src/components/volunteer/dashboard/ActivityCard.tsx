import { Card, Row, Col, Statistic, Space } from 'antd';
import { TrophyOutlined, StarFilled } from '@ant-design/icons';
import type { DashboardPoints } from './types';

interface ActivityCardProps {
  points: DashboardPoints;
}

export default function ActivityCard({ points }: ActivityCardProps) {
  return (
    <Card
      title={
        <Space>
          <TrophyOutlined />
          <span>My Activity</span>
        </Space>
      }
      styles={{ body: { padding: 20 } }}
    >
      <Row gutter={[16, 16]}>
        <Col xs={12}>
          <Statistic
            title="Total Points"
            value={points.total}
            prefix={<TrophyOutlined style={{ color: '#faad14' }} />}
            valueStyle={{ fontSize: 32, fontWeight: 600 }}
          />
        </Col>
        <Col xs={12}>
          <Statistic
            title="Achievements"
            value={points.achievementCount}
            prefix={<StarFilled style={{ color: '#f5222d' }} />}
            valueStyle={{ fontSize: 32, fontWeight: 600 }}
          />
        </Col>
      </Row>
    </Card>
  );
}
