import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Card, Button, Form, Input, Space, Table, Tag, Typography, Spin, Alert, Descriptions, Popconfirm, App,
} from 'antd';
import {
  CloudServerOutlined, SyncOutlined, DeleteOutlined, CheckCircleOutlined, CloseCircleOutlined,
  RocketOutlined, CopyOutlined,
} from '@ant-design/icons';
import { api } from '@/lib/api';
import type { AppOutletContext } from '@/components/AppLayout';
import type { PangolinStatus, PangolinConfig, PangolinResource } from '@/types/api';

const { Text, Paragraph } = Typography;

export default function PangolinPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { message } = App.useApp();

  const [status, setStatus] = useState<PangolinStatus | null>(null);
  const [config, setConfig] = useState<PangolinConfig | null>(null);
  const [resources, setResources] = useState<PangolinResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [setupResult, setSetupResult] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    setPageHeader({ title: 'Tunnel Management' });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, configRes] = await Promise.all([
        api.get<PangolinStatus>('/api/pangolin/status'),
        api.get<PangolinConfig>('/api/pangolin/config'),
      ]);
      setStatus(statusRes.data);
      setConfig(configRes.data);

      if (statusRes.data.configured) {
        try {
          const resourcesRes = await api.get<{ resources: PangolinResource[] }>('/api/pangolin/resources');
          setResources(resourcesRes.data.resources);
        } catch {
          // Resources may not load if site isn't set up
        }
      }
    } catch {
      message.error('Failed to load Pangolin status');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSetup = async (values: { siteName?: string }) => {
    setActionLoading(true);
    try {
      const res = await api.post('/api/pangolin/setup', { siteName: values.siteName });
      setSetupResult(res.data);
      message.success('Setup complete! See credentials below.');
      fetchData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || 'Setup failed';
      message.error(msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleSync = async () => {
    setActionLoading(true);
    try {
      const res = await api.post<{ created: number; skipped: number; errors: number }>('/api/pangolin/sync');
      message.success(`Sync complete: ${res.data.created} created, ${res.data.skipped} skipped`);
      fetchData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || 'Sync failed';
      message.error(msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteResource = async (resourceId: string) => {
    try {
      await api.delete(`/api/pangolin/resource/${resourceId}`);
      message.success('Resource deleted');
      fetchData();
    } catch {
      message.error('Failed to delete resource');
    }
  };

  if (loading) {
    return <Spin size="large" style={{ display: 'block', margin: '100px auto' }} />;
  }

  const isConfigured = status?.configured;
  const isHealthy = status?.healthy;

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      {/* Status Card */}
      <Card title={<><CloudServerOutlined /> Pangolin Tunnel Status</>}>
        <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
          <Descriptions.Item label="Configured">
            {isConfigured
              ? <Tag icon={<CheckCircleOutlined />} color="success">Yes</Tag>
              : <Tag icon={<CloseCircleOutlined />} color="error">No</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="Server Health">
            {isHealthy
              ? <Tag icon={<CheckCircleOutlined />} color="success">Healthy</Tag>
              : <Tag icon={<CloseCircleOutlined />} color="error">Unreachable</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="API URL">
            <Text copyable>{config?.pangolinApiUrl || 'Not set'}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="Newt">
            {status?.newtConfigured
              ? <Tag color="success">Configured</Tag>
              : <Tag color="warning">Not configured</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="Organization ID">
            <Text code>{config?.orgId || 'Not set'}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="Site ID">
            <Text code>{config?.siteId || 'Not set'}</Text>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {/* Setup Wizard — shown when not configured or no site */}
      {(!isConfigured || !config?.siteId) && (
        <Card title={<><RocketOutlined /> Initial Setup</>}>
          {!isConfigured ? (
            <Alert
              type="info"
              showIcon
              message="Pangolin Not Configured"
              description="Set PANGOLIN_API_URL, PANGOLIN_API_KEY, and PANGOLIN_ORG_ID in your .env file, then restart the API container."
              style={{ marginBottom: 16 }}
            />
          ) : (
            <Form layout="inline" onFinish={handleSetup}>
              <Form.Item name="siteName" label="Site Name">
                <Input placeholder={`changemaker-${config?.domain || 'cmlite.org'}`} style={{ width: 300 }} />
              </Form.Item>
              <Form.Item>
                <Button type="primary" htmlType="submit" loading={actionLoading} icon={<RocketOutlined />}>
                  Create Site + Resources
                </Button>
              </Form.Item>
            </Form>
          )}

          {setupResult && (
            <Alert
              type="success"
              showIcon
              closable
              onClose={() => setSetupResult(null)}
              message="Setup Complete"
              description={
                <div>
                  <Paragraph>Add these to your <Text code>.env</Text> file:</Paragraph>
                  <pre style={{ background: 'rgba(0,0,0,0.2)', padding: 12, borderRadius: 6, fontSize: 12, overflow: 'auto' }}>
                    {((setupResult as Record<string, unknown>).instructions as string[] || []).slice(1).join('\n')}
                  </pre>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => {
                      const text = ((setupResult as Record<string, unknown>).instructions as string[] || []).slice(1).join('\n');
                      navigator.clipboard.writeText(text);
                      message.success('Copied to clipboard');
                    }}
                  >
                    Copy
                  </Button>
                </div>
              }
              style={{ marginTop: 16 }}
            />
          )}
        </Card>
      )}

      {/* Resource Management — shown when configured */}
      {isConfigured && config?.siteId && (
        <Card
          title="Tunnel Resources"
          extra={
            <Button icon={<SyncOutlined />} loading={actionLoading} onClick={handleSync}>
              Sync Resources
            </Button>
          }
        >
          <Table
            dataSource={resources}
            rowKey="resourceId"
            size="small"
            pagination={false}
            columns={[
              {
                title: 'Name',
                dataIndex: 'name',
                key: 'name',
              },
              {
                title: 'Domain',
                key: 'domain',
                render: (_, r: PangolinResource) => (
                  <Text copyable>{r.fullDomain || r.subdomain || '(root)'}</Text>
                ),
              },
              {
                title: 'SSL',
                dataIndex: 'ssl',
                key: 'ssl',
                render: (ssl: boolean) => ssl ? <Tag color="green">Yes</Tag> : <Tag>No</Tag>,
              },
              {
                title: 'Active',
                dataIndex: 'active',
                key: 'active',
                render: (active: boolean) => active !== false
                  ? <Tag color="success">Active</Tag>
                  : <Tag color="error">Inactive</Tag>,
              },
              {
                title: 'Actions',
                key: 'actions',
                render: (_, r: PangolinResource) => (
                  <Popconfirm title="Delete this resource?" onConfirm={() => handleDeleteResource(r.resourceId)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                ),
              },
            ]}
          />
        </Card>
      )}
    </Space>
  );
}
