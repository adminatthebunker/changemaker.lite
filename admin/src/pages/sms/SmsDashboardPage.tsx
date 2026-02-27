import { useState, useEffect, useCallback } from 'react';
import { Card, Row, Col, Statistic, Tag, Typography, Space, Button, Descriptions, Spin, App } from 'antd';
import {
  PhoneOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  MessageOutlined,
  ThunderboltOutlined,
  SyncOutlined,
  MobileOutlined,
} from '@ant-design/icons';
import { api } from '@/lib/api';
import type { SmsDeviceStatus, SmsCampaign, SmsPaginatedResponse } from '@/types/sms';
import type { AppOutletContext } from '@/types/api';
import { useOutletContext } from 'react-router-dom';

const { Title, Text } = Typography;

export default function SmsDashboardPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { message } = App.useApp();

  const [deviceStatus, setDeviceStatus] = useState<SmsDeviceStatus | null>(null);
  const [campaigns, setCampaigns] = useState<SmsCampaign[]>([]);
  const [conversationStats, setConversationStats] = useState<{ total: number; active: number; optedOut: number; unread: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setPageHeader({ title: 'SMS Dashboard', subtitle: 'Termux Android SMS integration' });
  }, [setPageHeader]);

  const fetchData = useCallback(async () => {
    try {
      const [deviceRes, campaignsRes, statsRes] = await Promise.all([
        api.get('/sms/device').catch(() => ({ data: null })),
        api.get<SmsPaginatedResponse<SmsCampaign>>('/sms/campaigns', { params: { limit: 5 } }).catch(() => ({ data: { items: [] } })),
        api.get('/sms/conversations/stats').catch(() => ({ data: null })),
      ]);
      setDeviceStatus(deviceRes.data);
      setCampaigns(campaignsRes.data.items || []);
      setConversationStats(statsRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const handleSync = async () => {
    try {
      await api.post('/sms/device/sync');
      message.success('Response sync triggered');
      fetchData();
    } catch {
      message.error('Sync failed');
    }
  };

  if (loading) return <Spin size="large" style={{ display: 'block', margin: '100px auto' }} />;

  const activeCampaigns = campaigns.filter((c) => c.status === 'RUNNING');

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      {/* Device Status */}
      <Card
        title={<><MobileOutlined /> Device Status</>}
        extra={<Button icon={<SyncOutlined />} onClick={handleSync} size="small">Sync Now</Button>}
      >
        {deviceStatus ? (
          <Descriptions column={{ xs: 1, sm: 2, md: 4 }}>
            <Descriptions.Item label="Connection">
              {deviceStatus.isConnected
                ? <Tag color="success" icon={<CheckCircleOutlined />}>Connected</Tag>
                : <Tag color="error" icon={<CloseCircleOutlined />}>Disconnected</Tag>
              }
            </Descriptions.Item>
            <Descriptions.Item label="Battery">
              {deviceStatus.batteryLevel !== null
                ? <Text>{deviceStatus.batteryLevel}% ({deviceStatus.batteryStatus})</Text>
                : <Text type="secondary">Unknown</Text>
              }
            </Descriptions.Item>
            <Descriptions.Item label="Total Sent">
              {deviceStatus.totalSent}
            </Descriptions.Item>
            <Descriptions.Item label="Last Check">
              {deviceStatus.lastCheckedAt
                ? new Date(deviceStatus.lastCheckedAt).toLocaleString()
                : 'Never'
              }
            </Descriptions.Item>
          </Descriptions>
        ) : (
          <Text type="secondary">No device status available. Is SMS enabled?</Text>
        )}
      </Card>

      {/* Quick Stats */}
      <Row gutter={[16, 16]}>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="Active Campaigns"
              value={activeCampaigns.length}
              prefix={<ThunderboltOutlined />}
              valueStyle={{ color: activeCampaigns.length > 0 ? '#52c41a' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="Conversations"
              value={conversationStats?.total ?? 0}
              prefix={<MessageOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="Unread"
              value={conversationStats?.unread ?? 0}
              prefix={<PhoneOutlined />}
              valueStyle={{ color: (conversationStats?.unread ?? 0) > 0 ? '#faad14' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="Opted Out"
              value={conversationStats?.optedOut ?? 0}
              prefix={<CloseCircleOutlined />}
            />
          </Card>
        </Col>
      </Row>

      {/* Recent Campaigns */}
      <Card title="Recent Campaigns">
        {campaigns.length === 0 ? (
          <Text type="secondary">No campaigns yet. Create one from the Campaigns page.</Text>
        ) : (
          <Space direction="vertical" style={{ width: '100%' }}>
            {campaigns.map((c) => (
              <Card key={c.id} size="small" type="inner">
                <Row justify="space-between" align="middle">
                  <Col>
                    <Title level={5} style={{ margin: 0 }}>{c.name}</Title>
                    <Text type="secondary">{c.contactList?.name}</Text>
                  </Col>
                  <Col>
                    <Space>
                      <Tag color={
                        c.status === 'RUNNING' ? 'processing' :
                        c.status === 'COMPLETED' ? 'success' :
                        c.status === 'PAUSED' ? 'warning' :
                        c.status === 'FAILED' ? 'error' : 'default'
                      }>{c.status}</Tag>
                      <Text>{c.totalSent}/{c.totalRecipients} sent</Text>
                      {c.totalFailed > 0 && <Text type="danger">{c.totalFailed} failed</Text>}
                      {c.totalResponded > 0 && <Text type="success">{c.totalResponded} responded</Text>}
                    </Space>
                  </Col>
                </Row>
              </Card>
            ))}
          </Space>
        )}
      </Card>
    </Space>
  );
}
