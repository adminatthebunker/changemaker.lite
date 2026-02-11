import { Row, Col, Card, Statistic, Alert, Typography } from 'antd';
import {
  TeamOutlined,
  SendOutlined,
  EnvironmentOutlined,
  MailOutlined,
} from '@ant-design/icons';
import { useAuthStore } from '@/stores/auth.store';

const { Title } = Typography;

export default function DashboardPage() {
  const { user } = useAuthStore();

  return (
    <>
      <Title level={4}>Welcome{user?.name ? `, ${user.name}` : ''}</Title>

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Total Users"
              value="--"
              prefix={<TeamOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Active Campaigns"
              value="--"
              prefix={<SendOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Map Locations"
              value="--"
              prefix={<EnvironmentOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Emails Sent"
              value="--"
              prefix={<MailOutlined />}
            />
          </Card>
        </Col>
      </Row>

      <Alert
        message="Dashboard analytics coming soon"
        description="Statistics and charts will be populated as additional modules are implemented."
        type="info"
        showIcon
      />
    </>
  );
}
