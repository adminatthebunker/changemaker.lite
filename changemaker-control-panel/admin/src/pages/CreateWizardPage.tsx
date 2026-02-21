import { useState, useEffect, useCallback } from 'react';
import {
  Typography,
  Steps,
  Form,
  Input,
  Switch,
  Button,
  Card,
  Space,
  Descriptions,
  Tag,
  Alert,
  InputNumber,
  Result,
  Progress,
} from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import type { Instance } from '@/types/api';

interface WizardData {
  name: string;
  slug: string;
  domain: string;
  adminEmail: string;
  enableMedia: boolean;
  enableChat: boolean;
  enableGancio: boolean;
  enableListmonk: boolean;
  enableMonitoring: boolean;
  enableDevTools: boolean;
  enablePayments: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpFrom: string;
  emailTestMode: boolean;
  enablePangolin: boolean;
  notes: string;
}

const defaultData: WizardData = {
  name: '',
  slug: '',
  domain: '',
  adminEmail: '',
  enableMedia: false,
  enableChat: false,
  enableGancio: false,
  enableListmonk: false,
  enableMonitoring: false,
  enableDevTools: false,
  enablePayments: false,
  smtpHost: '',
  smtpPort: 587,
  smtpUser: '',
  smtpFrom: '',
  emailTestMode: true,
  enablePangolin: false,
  notes: '',
};

/** Parse provisioning step from statusMessage like "Step 5/13: Rendering configuration files" */
function parseProvisioningStep(msg: string | null | undefined): { current: number; total: number; description: string } | null {
  if (!msg) return null;
  const match = msg.match(/Step (\d+)\/(\d+): (.+)/);
  if (match) {
    return { current: parseInt(match[1], 10), total: parseInt(match[2], 10), description: match[3] };
  }
  return null;
}

export default function CreateWizardPage() {
  const navigate = useNavigate();
  const [current, setCurrent] = useState(0);
  const [data, setData] = useState<WizardData>(defaultData);
  const [creating, setCreating] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form] = Form.useForm();

  // Provisioning tracking
  const [provisioningInstance, setProvisioningInstance] = useState<Instance | null>(null);

  const update = (fields: Partial<WizardData>) => setData((prev) => ({ ...prev, ...fields }));

  const autoSlug = (name: string) => {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  };

  const handleCreate = async () => {
    setCreating(true);
    setError(null);
    try {
      const { data: result } = await api.post('/instances', data);
      setCreatedId(result.data.id);
      setProvisioningInstance(result.data);
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { error?: { message?: string } } } })?.response
        ?.data?.error;
      setError(resp?.message || 'Failed to create instance');
    } finally {
      setCreating(false);
    }
  };

  // Poll for provisioning progress
  const pollStatus = useCallback(async () => {
    if (!createdId) return;
    try {
      const { data: result } = await api.get(`/instances/${createdId}`);
      setProvisioningInstance(result.data);
    } catch {
      // Silently fail — will retry on next poll
    }
  }, [createdId]);

  useEffect(() => {
    if (!createdId) return;
    if (provisioningInstance?.status === 'RUNNING' || provisioningInstance?.status === 'STOPPED') return;
    // Don't poll if error (user needs to decide what to do)
    if (provisioningInstance?.status === 'ERROR') return;

    const interval = setInterval(pollStatus, 3_000);
    return () => clearInterval(interval);
  }, [createdId, provisioningInstance?.status, pollStatus]);

  const handleRetryProvision = async () => {
    if (!createdId) return;
    try {
      await api.post(`/instances/${createdId}/provision`);
      setProvisioningInstance((prev) =>
        prev ? { ...prev, status: 'PROVISIONING', statusMessage: 'Retrying provisioning...' } : prev
      );
    } catch {
      setError('Failed to retry provisioning');
    }
  };

  const steps = [
    {
      title: 'Basic Info',
      content: (
        <Form layout="vertical" form={form}>
          <Form.Item label="Campaign Name" required>
            <Input
              value={data.name}
              onChange={(e) => {
                update({ name: e.target.value, slug: autoSlug(e.target.value) });
              }}
              placeholder="Better Edmonton"
            />
          </Form.Item>
          <Form.Item label="Slug" required help="URL-safe identifier (auto-generated)">
            <Input
              value={data.slug}
              onChange={(e) => update({ slug: e.target.value })}
              placeholder="better-edmonton"
            />
          </Form.Item>
          <Form.Item label="Domain" required>
            <Input
              value={data.domain}
              onChange={(e) => update({ domain: e.target.value })}
              placeholder="betteredmonton.org"
            />
          </Form.Item>
          <Form.Item label="Admin Email" required>
            <Input
              value={data.adminEmail}
              onChange={(e) => update({ adminEmail: e.target.value })}
              placeholder="admin@betteredmonton.org"
              type="email"
            />
          </Form.Item>
          <Form.Item label="Notes">
            <Input.TextArea
              value={data.notes}
              onChange={(e) => update({ notes: e.target.value })}
              rows={3}
              placeholder="Optional notes about this instance..."
            />
          </Form.Item>
        </Form>
      ),
    },
    {
      title: 'Features',
      content: (
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          <Card size="small" title="Media Manager">
            <Space>
              <Switch checked={data.enableMedia} onChange={(v) => update({ enableMedia: v })} />
              <span>Video library, uploads, gallery, analytics</span>
            </Space>
          </Card>
          <Card size="small" title="Newsletter (Listmonk)">
            <Space>
              <Switch checked={data.enableListmonk} onChange={(v) => update({ enableListmonk: v })} />
              <span>Email newsletters, subscriber management</span>
            </Space>
          </Card>
          <Card size="small" title="Events (Gancio)">
            <Space>
              <Switch checked={data.enableGancio} onChange={(v) => update({ enableGancio: v })} />
              <span>Community events calendar, shift sync</span>
            </Space>
          </Card>
          <Card size="small" title="Chat (Rocket.Chat)">
            <Space>
              <Switch checked={data.enableChat} onChange={(v) => update({ enableChat: v })} />
              <span>Team communication, channels</span>
            </Space>
          </Card>
          <Card size="small" title="Monitoring">
            <Space>
              <Switch checked={data.enableMonitoring} onChange={(v) => update({ enableMonitoring: v })} />
              <span>Prometheus, Grafana, alerts</span>
            </Space>
          </Card>
          <Card size="small" title="Dev Tools">
            <Space>
              <Switch checked={data.enableDevTools} onChange={(v) => update({ enableDevTools: v })} />
              <span>Code Server, Gitea, n8n, Homepage, Excalidraw</span>
            </Space>
          </Card>
          <Card size="small" title="Payments">
            <Space>
              <Switch checked={data.enablePayments} onChange={(v) => update({ enablePayments: v })} />
              <span>Vaultwarden (secrets vault, future)</span>
            </Space>
          </Card>
        </Space>
      ),
    },
    {
      title: 'Email',
      content: (
        <Form layout="vertical">
          <Form.Item label="Email Mode">
            <Space>
              <Switch
                checked={data.emailTestMode}
                onChange={(v) => update({ emailTestMode: v })}
                checkedChildren="Test Mode (MailHog)"
                unCheckedChildren="Real SMTP"
              />
            </Space>
          </Form.Item>
          {!data.emailTestMode && (
            <>
              <Form.Item label="SMTP Host">
                <Input
                  value={data.smtpHost}
                  onChange={(e) => update({ smtpHost: e.target.value })}
                  placeholder="smtp.sendgrid.net"
                />
              </Form.Item>
              <Form.Item label="SMTP Port">
                <InputNumber
                  value={data.smtpPort}
                  onChange={(v) => update({ smtpPort: v || 587 })}
                  style={{ width: 120 }}
                />
              </Form.Item>
              <Form.Item label="SMTP User">
                <Input
                  value={data.smtpUser}
                  onChange={(e) => update({ smtpUser: e.target.value })}
                  placeholder="apikey"
                />
              </Form.Item>
              <Form.Item label="From Address">
                <Input
                  value={data.smtpFrom}
                  onChange={(e) => update({ smtpFrom: e.target.value })}
                  placeholder="noreply@betteredmonton.org"
                />
              </Form.Item>
            </>
          )}
        </Form>
      ),
    },
    {
      title: 'Tunnel',
      content: (
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          <Alert
            message="Pangolin Tunnel"
            description="Enable to automatically create a Pangolin tunnel for external access. Requires Pangolin API credentials in CCP settings."
            type="info"
            showIcon
          />
          <Card size="small" title="Enable Pangolin Tunnel">
            <Space>
              <Switch checked={data.enablePangolin} onChange={(v) => update({ enablePangolin: v })} />
              <span>Auto-create site and resources on Pangolin</span>
            </Space>
          </Card>
          {data.enablePangolin && (
            <Alert
              message="Subdomains will be created"
              description={
                <ul style={{ margin: 0, paddingLeft: 16 }}>
                  <li>app.{data.domain || '...'} — Admin + Public</li>
                  <li>api.{data.domain || '...'} — API</li>
                  <li>docs.{data.domain || '...'} — Documentation</li>
                  {data.enableMedia && <li>media.{data.domain || '...'} — Media API</li>}
                  {data.enableListmonk && <li>listmonk.{data.domain || '...'} — Newsletters</li>}
                  {data.enableGancio && <li>events.{data.domain || '...'} — Events</li>}
                </ul>
              }
              type="info"
            />
          )}
        </Space>
      ),
    },
    {
      title: 'Review',
      content: (
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          {error && <Alert message={error} type="error" showIcon closable onClose={() => setError(null)} />}
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Name">{data.name}</Descriptions.Item>
            <Descriptions.Item label="Slug">{data.slug}</Descriptions.Item>
            <Descriptions.Item label="Domain">{data.domain}</Descriptions.Item>
            <Descriptions.Item label="Admin Email">{data.adminEmail}</Descriptions.Item>
            <Descriptions.Item label="Email Mode">
              {data.emailTestMode ? 'Test (MailHog)' : `SMTP: ${data.smtpHost}:${data.smtpPort}`}
            </Descriptions.Item>
            <Descriptions.Item label="Features">
              <Space wrap>
                {data.enableMedia && <Tag color="blue">Media</Tag>}
                {data.enableListmonk && <Tag color="green">Newsletter</Tag>}
                {data.enableGancio && <Tag color="purple">Events</Tag>}
                {data.enableChat && <Tag color="orange">Chat</Tag>}
                {data.enableMonitoring && <Tag color="cyan">Monitoring</Tag>}
                {data.enableDevTools && <Tag color="geekblue">Dev Tools</Tag>}
                {data.enablePayments && <Tag color="gold">Payments</Tag>}
                {!data.enableMedia && !data.enableListmonk && !data.enableGancio && !data.enableChat && !data.enableMonitoring && !data.enableDevTools && !data.enablePayments && (
                  <Typography.Text type="secondary">Core only</Typography.Text>
                )}
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Pangolin Tunnel">
              {data.enablePangolin ? 'Enabled' : 'Disabled'}
            </Descriptions.Item>
          </Descriptions>
          <Alert
            message="Secrets will be auto-generated"
            description="Database passwords, JWT secrets, and encryption keys will be generated automatically and stored encrypted in the CCP database."
            type="info"
            showIcon
          />
        </Space>
      ),
    },
  ];

  // ─── Provisioning Progress View ──────────────────────────────────
  if (createdId && provisioningInstance) {
    const inst = provisioningInstance;
    const stepInfo = parseProvisioningStep(inst.statusMessage);
    const isDone = inst.status === 'RUNNING';
    const isError = inst.status === 'ERROR';

    if (isDone) {
      return (
        <Result
          status="success"
          title="Instance Ready!"
          subTitle={`${data.name} (${data.domain}) is running and ready to use.`}
          extra={[
            <Button key="view" type="primary" onClick={() => navigate(`/app/instances/${createdId}`)}>
              View Instance
            </Button>,
            <Button
              key="open"
              onClick={() => window.open(`https://app.${data.domain}`, '_blank')}
            >
              Open Site
            </Button>,
            <Button key="list" onClick={() => navigate('/app/instances')}>
              Back to List
            </Button>,
          ]}
        />
      );
    }

    if (isError) {
      return (
        <Result
          status="error"
          title="Provisioning Failed"
          subTitle={inst.statusMessage || 'An error occurred during provisioning.'}
          extra={[
            <Button key="retry" type="primary" onClick={handleRetryProvision}>
              Retry Provisioning
            </Button>,
            <Button key="view" onClick={() => navigate(`/app/instances/${createdId}`)}>
              View Instance Details
            </Button>,
            <Button key="list" onClick={() => navigate('/app/instances')}>
              Back to List
            </Button>,
          ]}
        />
      );
    }

    // Provisioning in progress
    const percent = stepInfo ? Math.round((stepInfo.current / stepInfo.total) * 100) : 0;
    return (
      <div style={{ maxWidth: 600, margin: '0 auto', textAlign: 'center', paddingTop: 40 }}>
        <SyncOutlined spin style={{ fontSize: 48, color: '#1890ff', marginBottom: 24 }} />
        <Typography.Title level={3}>Provisioning {data.name}...</Typography.Title>
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 24 }}>
          This may take several minutes. Please do not close this page.
        </Typography.Text>

        <Progress
          percent={percent}
          status="active"
          style={{ marginBottom: 16, maxWidth: 400, margin: '0 auto 16px' }}
        />

        {stepInfo && (
          <Card size="small" style={{ textAlign: 'left', maxWidth: 400, margin: '0 auto' }}>
            <Typography.Text strong>
              Step {stepInfo.current} of {stepInfo.total}
            </Typography.Text>
            <br />
            <Typography.Text type="secondary">{stepInfo.description}</Typography.Text>
          </Card>
        )}

        {!stepInfo && inst.statusMessage && (
          <Typography.Text type="secondary">{inst.statusMessage}</Typography.Text>
        )}

        <div style={{ marginTop: 24 }}>
          <Button onClick={() => navigate(`/app/instances/${createdId}`)}>
            View Instance Details
          </Button>
        </div>
      </div>
    );
  }

  const canProceed = () => {
    if (current === 0) {
      return data.name && data.slug && data.domain && data.adminEmail;
    }
    return true;
  };

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      <Typography.Title level={3}>Create New Instance</Typography.Title>

      <Steps current={current} items={steps.map((s) => ({ title: s.title }))} style={{ marginBottom: 32 }} />

      <Card>{steps[current].content}</Card>

      <div style={{ marginTop: 24, display: 'flex', justifyContent: 'space-between' }}>
        <Button disabled={current === 0} onClick={() => setCurrent(current - 1)}>
          Previous
        </Button>
        {current < steps.length - 1 ? (
          <Button type="primary" disabled={!canProceed()} onClick={() => setCurrent(current + 1)}>
            Next
          </Button>
        ) : (
          <Button type="primary" loading={creating} disabled={!canProceed()} onClick={handleCreate}>
            Create Instance
          </Button>
        )}
      </div>
    </div>
  );
}
