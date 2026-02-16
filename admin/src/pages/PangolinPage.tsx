import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Card, Button, Form, Input, Space, Table, Tag, Typography, Spin, Alert, Descriptions, Popconfirm, App,
  Modal, Checkbox, Select,
} from 'antd';
import {
  CloudServerOutlined, SyncOutlined, DeleteOutlined, CheckCircleOutlined, CloseCircleOutlined,
  RocketOutlined, CopyOutlined, EyeOutlined, EyeInvisibleOutlined,
} from '@ant-design/icons';
import { api } from '@/lib/api';
import type { AppOutletContext } from '@/components/AppLayout';
import type { PangolinStatus, PangolinConfig, PangolinResource, PangolinNewtStatus, PangolinSite, PangolinExitNode } from '@/types/api';

const { Text, Paragraph } = Typography;

// Simple text sanitizer for external API data (defense-in-depth)
const sanitizeText = (text: string | undefined): string => {
  if (!text) return '';
  return text.replace(/[<>'"&]/g, (char) => {
    const escapeMap: Record<string, string> = {
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
      '&': '&amp;',
    };
    return escapeMap[char] || char;
  });
};

// Helper to calculate next available subnet from existing sites
const suggestNextSubnet = (sites: PangolinSite[]): string => {
  if (!sites || sites.length === 0) {
    return '100.90.128.0/24'; // Default first subnet
  }

  // Extract subnet or address field from existing sites (e.g., "100.90.128.2/24")
  const subnets = sites
    .map(s => s.address || s.subnet)
    .filter(Boolean)
    .sort();

  if (subnets.length === 0) {
    return '100.90.128.0/24';
  }

  // Parse the last subnet to get the network octet
  const lastSubnet = subnets[subnets.length - 1];
  if (!lastSubnet) {
    return '100.90.128.3/24';
  }

  const match = lastSubnet.match(/^100\.90\.128\.(\d+)\/24$/);

  if (match && match[1]) {
    const lastOctet = parseInt(match[1], 10);
    const nextOctet = lastOctet + 1;

    if (nextOctet <= 255) {
      return `100.90.128.${nextOctet}/24`;
    }
  }

  // Fallback if parsing fails
  return '100.90.128.3/24';
};

export default function PangolinPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { message } = App.useApp();

  const [status, setStatus] = useState<PangolinStatus | null>(null);
  const [config, setConfig] = useState<PangolinConfig | null>(null);
  const [resources, setResources] = useState<PangolinResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [setupResult, setSetupResult] = useState<Record<string, unknown> | null>(null);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editingResource, setEditingResource] = useState<PangolinResource | null>(null);
  const [editForm] = Form.useForm();
  const [newtStatus, setNewtStatus] = useState<PangolinNewtStatus | null>(null);
  const [newtLoading, setNewtLoading] = useState(false);
  const [restartLoading, setRestartLoading] = useState(false);
  const [suggestedSubnet, setSuggestedSubnet] = useState<string>('100.90.128.3/24');
  const [setupForm] = Form.useForm();
  const [exitNodes, setExitNodes] = useState<PangolinExitNode[]>([]);
  const [exitNodesLoading, setExitNodesLoading] = useState(false);
  const [showCredentials, setShowCredentials] = useState(false);
  const [resourceDefinitions, setResourceDefinitions] = useState<Array<{
    name: string;
    subdomain: string;
    fullDomain: string;
    port: number;
    container: string;
    required: boolean;
  }>>([]);

  useEffect(() => {
    setPageHeader({ title: 'Tunnel Management' });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, configRes, resourceDefsRes] = await Promise.all([
        api.get<PangolinStatus>('/pangolin/status'),
        api.get<PangolinConfig>('/pangolin/config'),
        api.get<{ domain: string; resources: Array<{ name: string; subdomain: string; fullDomain: string; port: number; container: string; required: boolean }> }>('/pangolin/resource-definitions'),
      ]);
      setStatus(statusRes.data);
      setConfig(configRes.data);
      setResourceDefinitions(resourceDefsRes.data.resources);

      if (statusRes.data.configured) {
        try {
          const resourcesRes = await api.get<{ resources: PangolinResource[] }>('/pangolin/resources');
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

  const fetchNewtStatus = useCallback(async () => {
    if (!status?.newtConfigured) return; // Don't check if not configured

    setNewtLoading(true);
    try {
      const res = await api.get<PangolinNewtStatus>('/pangolin/newt-status');
      setNewtStatus(res.data);
    } catch {
      // Silently fail - status card will show "unknown"
    } finally {
      setNewtLoading(false);
    }
  }, [status?.newtConfigured]);

  // Fetch newt status after main data loads
  useEffect(() => {
    if (status?.newtConfigured) {
      fetchNewtStatus();
    }
  }, [status?.newtConfigured, fetchNewtStatus]);

  // Fetch existing sites and auto-suggest next subnet
  useEffect(() => {
    if (status?.configured && !config?.siteId) {
      api.get<{ sites: PangolinSite[] }>('/pangolin/sites')
        .then(res => {
          const suggested = suggestNextSubnet(res.data.sites);
          setSuggestedSubnet(suggested);
          setupForm.setFieldsValue({ subnet: suggested });
        })
        .catch(() => {
          // Ignore errors, use default suggestion
          setupForm.setFieldsValue({ subnet: '100.90.128.3/24' });
        });
    }
  }, [status?.configured, config?.siteId, setupForm]);

  // Fetch available exit nodes for site creation
  useEffect(() => {
    if (status?.configured && !config?.siteId) {
      setExitNodesLoading(true);
      api.get<{ exitNodes: PangolinExitNode[] }>('/pangolin/exit-nodes')
        .then(res => {
          setExitNodes(res.data.exitNodes);

          // Auto-select if only one ONLINE exit node available
          const onlineNodes = res.data.exitNodes.filter(n => n.online);
          if (onlineNodes.length === 1 && onlineNodes[0]) {
            setupForm.setFieldsValue({ exitNodeId: onlineNodes[0].exitNodeId });
          } else if (onlineNodes.length > 1 && onlineNodes.length < res.data.exitNodes.length) {
            // Some nodes are offline, but others are available
            message.info('Some exit nodes are offline. Select from available nodes.');
          }
        })
        .catch(() => {
          // Exit nodes not available - this is OK for self-hosted setups
          // Don't show error messages, just leave the list empty
        })
        .finally(() => setExitNodesLoading(false));
    }
  }, [status?.configured, config?.siteId, setupForm, message]);

  const handleSetup = async (values: { siteName?: string; subnet?: string; exitNodeId?: string }) => {
    setActionLoading(true);
    try {
      const res = await api.post('/pangolin/setup', {
        siteName: values.siteName,
        subnet: values.subnet,
        exitNodeId: values.exitNodeId,
      });
      setSetupResult(res.data ?? {});
      message.success('Setup complete! See credentials below.');
      fetchData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? 'Setup failed';
      message.error(msg);
    } finally {
      setActionLoading(false);
    }
  };


  const handleSync = async () => {
    setActionLoading(true);
    try {
      const res = await api.post<{
        created: number;
        updated: number;
        skipped: number;
        warnings: number;
        errors: number;
        details?: {
          created: string[];
          updated: string[];
          skipped: string[];
          warnings: string[];
          errors: string[];
        };
      }>('/pangolin/sync');

      // Enhanced success message with all details
      const parts: string[] = [];
      if (res.data.created > 0) parts.push(`${res.data.created} created`);
      if (res.data.updated > 0) parts.push(`${res.data.updated} updated`);
      if (res.data.skipped > 0) parts.push(`${res.data.skipped} skipped`);
      if (res.data.warnings > 0) parts.push(`${res.data.warnings} warnings`);
      if (res.data.errors > 0) parts.push(`${res.data.errors} errors`);

      const summary = parts.join(', ') || 'No changes';
      message.success(`Sync complete: ${summary}`);

      // Show detailed warnings if any
      if (res.data.details?.warnings && res.data.details.warnings.length > 0) {
        Modal.info({
          title: 'Sync Warnings',
          content: (
            <div>
              <p>Some resources were skipped:</p>
              <ul>
                {res.data.details.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          ),
          width: 600,
        });
      }

      // Show detailed errors if any
      if (res.data.details?.errors && res.data.details.errors.length > 0) {
        Modal.error({
          title: 'Sync Errors',
          content: (
            <div>
              <p>Some resources failed to sync:</p>
              <ul>
                {res.data.details.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          ),
          width: 600,
        });
      }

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
      await api.delete(`/pangolin/resource/${resourceId}`);
      message.success('Resource deleted');
      fetchData();
    } catch {
      message.error('Failed to delete resource');
    }
  };

  const handleEditResource = (resource: PangolinResource) => {
    setEditingResource(resource);
    editForm.setFieldsValue({
      name: resource.name,
      ssl: resource.ssl ?? true,
      active: resource.active ?? true,
      blockAccess: resource.blockAccess ?? false,
      proxyPort: resource.proxyPort ?? 80,
      protocol: resource.protocol ?? 'http',
    });
    setEditModalVisible(true);
  };

  const handleUpdateResource = async (values: Record<string, unknown>) => {
    if (!editingResource) return;

    setActionLoading(true);
    try {
      await api.put(`/pangolin/resource/${editingResource.resourceId}`, values);
      message.success('Resource updated');
      setEditModalVisible(false);
      setEditingResource(null);
      editForm.resetFields();
      fetchData();
    } catch {
      message.error('Failed to update resource');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRestartNewt = async () => {
    setRestartLoading(true);
    try {
      await api.post('/pangolin/newt-restart');
      message.success('Newt container restarted successfully. Checking status...');

      // Poll status after restart (container takes a few seconds to start)
      setTimeout(() => {
        fetchNewtStatus();
      }, 3000);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || 'Failed to restart container';
      message.error(msg);
    } finally {
      setRestartLoading(false);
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
          <Descriptions.Item label="Newt Container">
            {newtLoading ? (
              <Spin size="small" />
            ) : newtStatus?.ready ? (
              <Tag icon={<CheckCircleOutlined />} color="success">Ready</Tag>
            ) : newtStatus?.containerRunning ? (
              <Tag color="warning">Running (Not configured)</Tag>
            ) : status?.newtConfigured ? (
              <Tag color="error">Stopped</Tag>
            ) : (
              <Tag color="default">Not configured</Tag>
            )}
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
        <Card title={<><RocketOutlined /> Setup Instructions</>}>
          {!isConfigured ? (
            <Alert
              type="info"
              showIcon
              message="Step 1: Configure Pangolin Credentials"
              description={
                <div>
                  <Paragraph>Add the following variables to your <Text code>.env</Text> file:</Paragraph>
                  <pre style={{ background: 'rgba(0,0,0,0.1)', padding: 12, borderRadius: 6, fontSize: 12 }}>
                    PANGOLIN_API_URL=https://api.bnkserve.org/v1{'\n'}
                    PANGOLIN_API_KEY=your_api_key_here{'\n'}
                    PANGOLIN_ORG_ID=your_org_id
                  </pre>
                  <Paragraph>Then restart the API container:</Paragraph>
                  <pre style={{ background: 'rgba(0,0,0,0.1)', padding: 12, borderRadius: 6, fontSize: 12 }}>
                    docker compose restart api
                  </pre>
                </div>
              }
              style={{ marginBottom: 16 }}
            />
          ) : (
            <>
              <Alert
                type="info"
                showIcon
                message="Manual Setup Instructions"
                description={
                  <div>
                    <Paragraph><strong>Follow these steps to set up your Pangolin tunnel:</strong></Paragraph>

                    <Paragraph strong style={{ marginTop: 16 }}>Step 1: Create a Site in Pangolin</Paragraph>
                    <ol style={{ marginLeft: 20 }}>
                      <li>Log in to your Pangolin dashboard at <Text code>{config?.pangolinApiUrl?.replace('/v1', '') || 'https://api.bnkserve.org'}</Text></li>
                      <li>Navigate to <strong>Sites</strong> → <strong>Create New Site</strong></li>
                      <li>Choose site type: <strong>Newt</strong></li>
                      <li>Enter a site name (e.g., <Text code>changemaker-{config?.domain || 'cmlite.org'}</Text>)</li>
                      <li>Choose a subnet (suggested: <Text code>{suggestedSubnet}</Text>)</li>
                      <li>Select an exit node (if using multi-node setup)</li>
                      <li>Click <strong>Create Site</strong></li>
                      <li>Copy the generated <strong>Newt ID</strong> and <strong>Newt Secret</strong> credentials</li>
                    </ol>

                    <Paragraph strong style={{ marginTop: 16 }}>Step 2: Update Your .env File</Paragraph>
                    <Paragraph>Add these variables to your <Text code>.env</Text> file with the credentials from Step 1:</Paragraph>
                    <pre style={{ background: 'rgba(0,0,0,0.1)', padding: 12, borderRadius: 6, fontSize: 12 }}>
                      PANGOLIN_SITE_ID=your_site_id_here{'\n'}
                      PANGOLIN_NEWT_ID=your_newt_id_here{'\n'}
                      PANGOLIN_NEWT_SECRET=your_newt_secret_here{'\n'}
                      PANGOLIN_ENDPOINT={config?.pangolinEndpoint || 'https://api.bnkserve.org'}
                    </pre>

                    <Paragraph strong style={{ marginTop: 16 }}>Step 3: Start the Newt Container</Paragraph>
                    <pre style={{ background: 'rgba(0,0,0,0.1)', padding: 12, borderRadius: 6, fontSize: 12 }}>
                      docker compose up -d newt
                    </pre>

                    <Paragraph strong style={{ marginTop: 16 }}>Step 4: Create Public HTTP Resources</Paragraph>
                    <Paragraph>
                      In your Pangolin dashboard, navigate to <strong>Resources</strong> → <strong>Public</strong> → <strong>Add Resource</strong>.
                      Create an HTTP resource for each service below:
                    </Paragraph>

                    <Table
                      dataSource={resourceDefinitions}
                      rowKey="fullDomain"
                      size="small"
                      pagination={false}
                      style={{ marginTop: 12, marginBottom: 12 }}
                      columns={[
                        {
                          title: 'Service Name',
                          dataIndex: 'name',
                          key: 'name',
                          render: (name: string, record) => (
                            <Space>
                              <Text strong>{name}</Text>
                              {record.required && <Tag color="red">Required</Tag>}
                            </Space>
                          ),
                        },
                        {
                          title: 'Domain',
                          dataIndex: 'fullDomain',
                          key: 'fullDomain',
                          render: (domain: string) => <Text code copyable>{domain}</Text>,
                        },
                        {
                          title: 'Target',
                          key: 'target',
                          render: () => <Text code>nginx:80</Text>,
                        },
                        {
                          title: 'Container',
                          dataIndex: 'container',
                          key: 'container',
                          render: (container: string) => <Text type="secondary" style={{ fontSize: 12 }}>{container}</Text>,
                        },
                      ]}
                    />

                    <Alert
                      type="info"
                      showIcon
                      message="Resource Configuration"
                      description={
                        <div>
                          <p><strong>For each resource:</strong></p>
                          <ul style={{ marginBottom: 0, paddingLeft: 20 }}>
                            <li><strong>Protocol:</strong> HTTPS (SSL enabled)</li>
                            <li><strong>Target:</strong> nginx (all services route through nginx on port 80)</li>
                            <li><strong>Authentication:</strong> None (set as "Not Protected" for public access)</li>
                          </ul>
                        </div>
                      }
                      style={{ marginTop: 12 }}
                    />
                  </div>
                }
                style={{ marginBottom: 16 }}
              />
            </>
          )}

          {isConfigured && (
            <Alert
              type="success"
              showIcon
              message="Alternative: API-Based Setup"
              description={
                <div>
                  <Paragraph>
                    You can also use the form below to create a site and resources via the API.
                    This still requires manually updating your <Text code>.env</Text> file with the credentials.
                  </Paragraph>
                  <div style={{ maxWidth: 600, marginTop: 16 }}>
                    <Form form={setupForm} layout="vertical" onFinish={handleSetup}>
                      <Form.Item name="siteName" label="Site Name">
                        <Input placeholder={`changemaker-${config?.domain || 'cmlite.org'}`} />
                      </Form.Item>
                      <Form.Item
                        name="subnet"
                        label="Subnet (CIDR notation)"
                        tooltip="Network subnet for this site. Auto-suggested based on existing allocations. You can override if needed."
                        initialValue={suggestedSubnet}
                      >
                        <Input placeholder="100.90.128.3/24" />
                      </Form.Item>
                      {/* Only show exit node field if exit nodes are available */}
                      {exitNodes.length > 0 && (
                        <Form.Item
                          name="exitNodeId"
                          label="Exit Node (optional)"
                          tooltip="Network exit point for tunneled traffic. Only needed for multi-node Pangolin setups."
                        >
                          <Select
                            placeholder="Select an exit node (optional)"
                            allowClear
                            loading={exitNodesLoading}
                            disabled={exitNodesLoading}
                            showSearch
                            optionFilterProp="children"
                          >
                            {exitNodes.map(node => (
                              <Select.Option
                                key={node.exitNodeId}
                                value={node.exitNodeId}
                                disabled={!node.online}
                              >
                                {sanitizeText(node.name)}
                                {node.location && ` (${sanitizeText(node.location)})`}
                                {!node.online && ' [OFFLINE]'}
                              </Select.Option>
                            ))}
                          </Select>
                        </Form.Item>
                      )}

                      {/* Show help text if no exit nodes available */}
                      {exitNodes.length === 0 && (
                        <Alert
                          message="Exit Nodes Not Required"
                          description="Your self-hosted Pangolin setup doesn't use separate exit nodes. You can proceed with site creation without selecting one."
                          type="info"
                          showIcon
                          style={{ marginBottom: 16 }}
                        />
                      )}
                      <Form.Item>
                        <Button
                          type="primary"
                          htmlType="submit"
                          loading={actionLoading}
                          icon={<RocketOutlined />}
                        >
                          Create Site + Resources
                        </Button>
                      </Form.Item>
                    </Form>
                  </div>
                </div>
              }
              style={{ marginTop: 16 }}
            />
          )}

          {setupResult && (
            <Alert
              type="success"
              showIcon
              closable
              onClose={() => {
                setSetupResult(null);
                setShowCredentials(false);
              }}
              message="Setup Complete"
              description={
                <div>
                  <Paragraph>
                    <strong>Step 1:</strong> Add these to your <Text code>.env</Text> file:
                  </Paragraph>
                  <Space style={{ marginBottom: 12 }}>
                    <Button
                      size="small"
                      icon={showCredentials ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                      onClick={() => setShowCredentials(!showCredentials)}
                    >
                      {showCredentials ? 'Hide' : 'Show'} Credentials
                    </Button>
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      onClick={() => {
                        const text = ((setupResult as Record<string, unknown>).instructions as string[] || []).slice(1, -1).join('\n');
                        navigator.clipboard.writeText(text);
                        message.success('Copied to clipboard');
                      }}
                    >
                      Copy to Clipboard
                    </Button>
                    <Button
                      size="small"
                      danger
                      onClick={() => {
                        setSetupResult(null);
                        setShowCredentials(false);
                      }}
                    >
                      Clear Credentials
                    </Button>
                  </Space>

                  {showCredentials && (
                    <pre style={{ background: 'rgba(0,0,0,0.2)', padding: 12, borderRadius: 6, fontSize: 12, overflow: 'auto' }}>
                      {((setupResult as Record<string, unknown>).instructions as string[] || []).slice(1, -1).join('\n')}
                    </pre>
                  )}

                  <Paragraph style={{ marginTop: 16 }}>
                    <strong>Step 2:</strong> After updating .env, restart the Newt container:
                  </Paragraph>
                  <Button
                    type="primary"
                    icon={<SyncOutlined />}
                    loading={restartLoading}
                    onClick={handleRestartNewt}
                  >
                    Restart Newt Container
                  </Button>
                  {newtStatus?.ready && (
                    <Alert
                      type="success"
                      message="Tunnel Ready!"
                      description="The Newt container is running and connected to Pangolin."
                      style={{ marginTop: 12 }}
                      showIcon
                    />
                  )}
                </div>
              }
              style={{ marginTop: 16 }}
            />
          )}
        </Card>
      )}

      {/* Tunnel Management — shown when configured */}
      {isConfigured && config?.siteId && (
        <Card
          title="Tunnel Management"
          extra={
            <Button
              icon={<SyncOutlined />}
              loading={restartLoading}
              onClick={handleRestartNewt}
              title="Restart Newt Container"
            >
              Restart Newt Container
            </Button>
          }
        >
          <Alert
            type="success"
            showIcon
            message="Tunnel Active"
            description={
              <div>
                <Paragraph>
                  Your Pangolin tunnel is configured and running. Create public HTTP resources for your services in the Pangolin dashboard.
                </Paragraph>
                <Paragraph style={{ marginTop: 12, marginBottom: 0 }}>
                  <a href={`${config?.pangolinApiUrl?.replace('/v1', '') || 'https://api.bnkserve.org'}/the-bunker-operations/settings/resources/proxy`} target="_blank" rel="noopener noreferrer">
                    Open Pangolin Dashboard →
                  </a>
                </Paragraph>
              </div>
            }
            style={{ marginBottom: 16 }}
          />

          <Paragraph strong style={{ marginTop: 16 }}>Resources to Create</Paragraph>
          <Paragraph type="secondary">
            Create these public HTTP resources in the Pangolin dashboard (Resources → Public → Add Resource):
          </Paragraph>

          <Table
            dataSource={resourceDefinitions}
            rowKey="fullDomain"
            size="small"
            pagination={false}
            style={{ marginTop: 12 }}
            columns={[
              {
                title: 'Service Name',
                dataIndex: 'name',
                key: 'name',
                render: (name: string, record) => (
                  <Space>
                    <Text strong>{name}</Text>
                    {record.required && <Tag color="red">Required</Tag>}
                  </Space>
                ),
              },
              {
                title: 'Domain',
                dataIndex: 'fullDomain',
                key: 'fullDomain',
                render: (domain: string) => <Text code copyable>{domain}</Text>,
              },
              {
                title: 'Target',
                key: 'target',
                render: () => <Text code>nginx:80</Text>,
              },
              {
                title: 'Container',
                dataIndex: 'container',
                key: 'container',
                render: (container: string) => <Text type="secondary" style={{ fontSize: 12 }}>{container}</Text>,
              },
            ]}
          />

          <Alert
            type="info"
            showIcon
            message="Configuration Details"
            description={
              <div>
                <p><strong>For each resource:</strong></p>
                <ul style={{ marginBottom: 0, paddingLeft: 20 }}>
                  <li><strong>Protocol:</strong> HTTPS (SSL enabled)</li>
                  <li><strong>Target:</strong> nginx (all services route through nginx on port 80)</li>
                  <li><strong>Authentication:</strong> None (set as "Not Protected" for public access)</li>
                </ul>
              </div>
            }
            style={{ marginTop: 16 }}
          />
        </Card>
      )}

      {/* Edit Resource Modal */}
      <Modal
        title="Edit Resource"
        open={editModalVisible}
        onCancel={() => {
          setEditModalVisible(false);
          setEditingResource(null);
          editForm.resetFields();
        }}
        footer={null}
        width={600}
      >
        <Form form={editForm} layout="vertical" onFinish={handleUpdateResource}>
          <Form.Item label="Name" name="name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Protocol" name="protocol">
            <Input placeholder="http" />
          </Form.Item>
          <Form.Item label="Proxy Port" name="proxyPort">
            <Input type="number" placeholder="80" />
          </Form.Item>
          <Form.Item name="ssl" valuePropName="checked">
            <Checkbox>Enable SSL</Checkbox>
          </Form.Item>
          <Form.Item name="active" valuePropName="checked">
            <Checkbox>Active</Checkbox>
          </Form.Item>
          <Form.Item name="blockAccess" valuePropName="checked">
            <Checkbox>Block Access</Checkbox>
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit" loading={actionLoading}>
                Update
              </Button>
              <Button onClick={() => setEditModalVisible(false)}>Cancel</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
