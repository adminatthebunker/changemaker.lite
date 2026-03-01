import { useEffect, useState } from 'react';
import { useOutletContext, useLocation } from 'react-router-dom';
import {
  Typography,
  Tabs,
  Form,
  Input,
  InputNumber,
  Switch,
  Button,
  ColorPicker,
  Alert,
  Divider,
  Space,
  Segmented,
  Tag,
  Descriptions,
  Card,
  Collapse,
  Row,
  Col,
  message,
  Spin,
} from 'antd';
import {
  SettingOutlined,
  SaveOutlined,
  ThunderboltOutlined,
  SendOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  InfoCircleOutlined,
  AppstoreOutlined,
  PlaySquareOutlined,
  MessageOutlined,
  TeamOutlined,
  DollarOutlined,
  AlertOutlined,
  MailOutlined,
  RetweetOutlined,
  PhoneOutlined,
} from '@ant-design/icons';
import { useSettingsStore } from '@/stores/settings.store';
import { api } from '@/lib/api';
import type { AppOutletContext } from '@/components/AppLayout';
import type { SmtpTestResult, SmtpSendTestResult } from '@/types/api';

const { Text } = Typography;

export default function SettingsPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const locationState = useLocation().state as { activeTab?: string } | null;
  const { settings, loading, fetchAdminSettings, updateSettings } = useSettingsStore();
  const [form] = Form.useForm();

  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState<SmtpTestResult | null>(null);
  const [sendingTest, setSendingTest] = useState(false);
  const [sendResult, setSendResult] = useState<SmtpSendTestResult | null>(null);

  useEffect(() => {
    setPageHeader({ title: 'Settings' });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  useEffect(() => {
    fetchAdminSettings();
  }, [fetchAdminSettings]);

  useEffect(() => {
    if (settings) {
      form.setFieldsValue(settings);
    }
  }, [settings, form]);

  const handleSave = async () => {
    try {
      const values = form.getFieldsValue();

      // Convert ColorPicker values to hex strings
      const colorFields = [
        'adminColorPrimary',
        'adminColorBgBase',
        'publicColorPrimary',
        'publicColorBgBase',
        'publicColorBgContainer',
      ] as const;

      for (const field of colorFields) {
        const val = values[field];
        if (val && typeof val === 'object' && 'toHexString' in val) {
          values[field] = val.toHexString();
        }
      }

      await updateSettings(values);
      setConnectionResult(null);
      setSendResult(null);
      message.success('Settings saved successfully');
    } catch {
      message.error('Failed to save settings');
    }
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionResult(null);
    try {
      const { data } = await api.post<SmtpTestResult>('/settings/email/test-connection');
      setConnectionResult(data);
    } catch {
      setConnectionResult({ success: false, message: 'Request failed' });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSendTest = async () => {
    setSendingTest(true);
    setSendResult(null);
    try {
      const to = form.getFieldValue('testEmailRecipient');
      const { data } = await api.post<SmtpSendTestResult>('/settings/email/test-send', { to });
      setSendResult(data);
    } catch {
      setSendResult({ success: false, testMode: false, recipient: '' });
    } finally {
      setSendingTest(false);
    }
  };

  const handleProviderToggle = async (value: string | number) => {
    const provider = value as 'mailhog' | 'production';
    try {
      await updateSettings({ smtpActiveProvider: provider });
      form.setFieldsValue({ smtpActiveProvider: provider });
      message.success(`Switched to ${provider === 'mailhog' ? 'MailHog' : 'Production'} SMTP`);
      setConnectionResult(null);
      setSendResult(null);
    } catch {
      message.error('Failed to switch SMTP provider');
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  const items = [
    {
      key: 'organization',
      label: 'Organization',
      icon: <SettingOutlined />,
      children: (
        <div style={{ maxWidth: 600 }}>
          <Form.Item label="Organization Name" name="organizationName">
            <Input placeholder="Changemaker Lite" />
          </Form.Item>
          <Form.Item label="Short Name" name="organizationShortName" extra="Shown when sidebar is collapsed (max 10 chars)">
            <Input placeholder="CML" maxLength={10} />
          </Form.Item>
          <Form.Item label="Logo URL" name="organizationLogoUrl">
            <Input placeholder="https://example.com/logo.png" />
          </Form.Item>
          <Form.Item label="Favicon URL" name="organizationFaviconUrl">
            <Input placeholder="https://example.com/favicon.ico" />
          </Form.Item>
          <Form.Item label="Footer Text" name="footerText">
            <Input placeholder="Powered by Changemaker Lite" />
          </Form.Item>
          <Form.Item label="Login Subtitle" name="loginSubtitle" extra="Shown below the organization name on the login page">
            <Input placeholder="Admin" />
          </Form.Item>
        </div>
      ),
    },
    {
      key: 'theme',
      label: 'Theme Colors',
      children: (
        <div style={{ maxWidth: 600 }}>
          <Text strong style={{ fontSize: 15 }}>Admin Theme</Text>
          <Divider style={{ margin: '12px 0' }} />
          <Form.Item label="Primary Color" name="adminColorPrimary">
            <ColorPicker format="hex" showText />
          </Form.Item>
          <Form.Item label="Background Color" name="adminColorBgBase">
            <ColorPicker format="hex" showText />
          </Form.Item>

          <div style={{ marginTop: 24 }}>
            <Text strong style={{ fontSize: 15 }}>Public Theme</Text>
            <Divider style={{ margin: '12px 0' }} />
            <Form.Item label="Primary Color" name="publicColorPrimary">
              <ColorPicker format="hex" showText />
            </Form.Item>
            <Form.Item label="Background Color" name="publicColorBgBase">
              <ColorPicker format="hex" showText />
            </Form.Item>
            <Form.Item label="Container Color" name="publicColorBgContainer">
              <ColorPicker format="hex" showText />
            </Form.Item>
            <Form.Item label="Header Gradient" name="publicHeaderGradient" extra="CSS gradient string, e.g. linear-gradient(135deg, #005a9c 0%, #007acc 100%)">
              <Input placeholder="linear-gradient(135deg, #005a9c 0%, #007acc 100%)" />
            </Form.Item>
          </div>

          {settings && (
            <div style={{ marginTop: 24 }}>
              <Text strong style={{ fontSize: 15 }}>Preview</Text>
              <Divider style={{ margin: '12px 0' }} />
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <Swatch label="Admin Primary" color={settings.adminColorPrimary} />
                <Swatch label="Admin BG" color={settings.adminColorBgBase} />
                <Swatch label="Public Primary" color={settings.publicColorPrimary} />
                <Swatch label="Public BG" color={settings.publicColorBgBase} />
                <Swatch label="Public Container" color={settings.publicColorBgContainer} />
              </div>
              <div
                style={{
                  marginTop: 12,
                  padding: '12px 24px',
                  background: settings.publicHeaderGradient,
                  borderRadius: 8,
                  color: '#fff',
                  fontWeight: 600,
                }}
              >
                Header Gradient Preview
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'email',
      label: 'Email',
      children: (() => {
        const eff = settings?._effective;
        const isMailhog = (settings?.smtpActiveProvider || 'mailhog') === 'mailhog';

        return (
          <div style={{ maxWidth: 600 }}>
            {/* Current Configuration Summary */}
            {eff && (
              <Card size="small" style={{ marginBottom: 24 }}>
                <Descriptions
                  title={
                    <Space>
                      <InfoCircleOutlined />
                      <span>Current Email Configuration</span>
                    </Space>
                  }
                  column={1}
                  size="small"
                >
                  <Descriptions.Item label="Provider">
                    <Tag color={eff.provider === 'mailhog' ? 'orange' : 'green'}>
                      {eff.provider === 'mailhog' ? 'MailHog' : 'Production'}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Server">
                    <Text code>{eff.host}:{eff.port}</Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="From">
                    <Text>{`"${eff.fromName}" <${eff.fromAddress}>`}</Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Authentication">
                    {eff.user ? (
                      <Text><CheckCircleOutlined style={{ color: '#52c41a', marginRight: 4 }} />{eff.user}</Text>
                    ) : (
                      <Text type="secondary">None</Text>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Test Mode">
                    {eff.testMode ? (
                      <Text><Tag color="orange">ON</Tag> redirecting to {eff.testRecipient}</Text>
                    ) : (
                      <Tag color="green">OFF</Tag>
                    )}
                  </Descriptions.Item>
                </Descriptions>
              </Card>
            )}

            {/* Sender */}
            <Text strong style={{ fontSize: 15 }}>Sender</Text>
            <Divider style={{ margin: '12px 0' }} />
            <Form.Item label="From Name" name="emailFromName" extra="The sender name used in outgoing emails">
              <Input placeholder="Changemaker Lite" />
            </Form.Item>
            <Form.Item label="From Address" name="smtpFromAddress" extra="The sender email address">
              <Input placeholder="noreply@cmlite.org" />
            </Form.Item>

            {/* Active SMTP Provider */}
            <div style={{ marginTop: 24 }}>
              <Text strong style={{ fontSize: 15 }}>Active SMTP Provider</Text>
              <Divider style={{ margin: '12px 0' }} />
              <div style={{ marginBottom: 16 }}>
                <Segmented
                  value={settings?.smtpActiveProvider || 'mailhog'}
                  options={[
                    { label: 'MailHog', value: 'mailhog' },
                    { label: 'Production', value: 'production' },
                  ]}
                  onChange={handleProviderToggle}
                  size="large"
                />
                <Tag
                  color="green"
                  style={{ marginLeft: 12, verticalAlign: 'middle' }}
                >
                  {isMailhog ? 'MailHog Active' : 'Production Active'}
                </Tag>
              </div>
            </div>

            {/* MailHog Info */}
            {isMailhog && (
              <div style={{ marginTop: 24 }}>
                <Text strong style={{ fontSize: 15 }}>MailHog (Testing)</Text>
                <Divider style={{ margin: '12px 0' }} />
                <div style={{ padding: '12px 16px', background: 'rgba(255,255,255,0.04)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div><Text type="secondary">Host:</Text> <Text code>mailhog-changemaker</Text></div>
                  <div style={{ marginTop: 4 }}><Text type="secondary">Port:</Text> <Text code>1025</Text></div>
                  <div style={{ marginTop: 4 }}><Text type="secondary">Auth:</Text> <Text type="secondary">None required</Text></div>
                  <div style={{ marginTop: 4 }}><Text type="secondary">Web UI:</Text> <Text code>http://localhost:8025</Text></div>
                </div>
              </div>
            )}

            {/* Production SMTP */}
            <div style={{ marginTop: 24, opacity: isMailhog ? 0.45 : 1, pointerEvents: isMailhog ? 'none' : 'auto' }}>
              <Collapse
                defaultActiveKey={!isMailhog ? ['smtp'] : []}
                items={[{
                  key: 'smtp',
                  label: (
                    <Space>
                      <Text strong>Production SMTP Credentials</Text>
                      {isMailhog && <Tag>Not active</Tag>}
                    </Space>
                  ),
                  children: (
                    <div>
                      <Form.Item label="SMTP Host" name="smtpHost" extra="Production mail server hostname">
                        <Input placeholder="smtp.protonmail.ch" />
                      </Form.Item>
                      <Form.Item label="SMTP Port" name="smtpPort" extra="Common ports: 587 (STARTTLS), 465 (SSL)">
                        <InputNumber min={0} max={65535} style={{ width: '100%' }} placeholder="587" />
                      </Form.Item>
                      <Form.Item label="SMTP User" name="smtpUser">
                        <Input placeholder="user@example.com" />
                      </Form.Item>
                      <Form.Item label="SMTP Password" name="smtpPass">
                        <Input.Password placeholder="SMTP password or app-specific password" />
                      </Form.Item>
                    </div>
                  ),
                }]}
              />
            </div>

            {/* Test Mode */}
            <div style={{ marginTop: 24 }}>
              <Text strong style={{ fontSize: 15 }}>Test Mode</Text>
              <Divider style={{ margin: '12px 0' }} />
              <Form.Item
                label="Enable Test Mode"
                name="emailTestMode"
                valuePropName="checked"
                extra="When enabled, all emails are redirected to the test recipient"
              >
                <Switch />
              </Form.Item>
              <Form.Item label="Test Recipient" name="testEmailRecipient" extra="All emails will be sent to this address when test mode is on">
                <Input placeholder="admin@cmlite.org" />
              </Form.Item>
            </div>

            {/* Test Actions */}
            <div style={{ marginTop: 24 }}>
              <Text strong style={{ fontSize: 15 }}>Test Actions</Text>
              <Divider style={{ margin: '12px 0' }} />
              <Alert
                type="info"
                message={eff
                  ? `Testing against ${eff.provider === 'mailhog' ? 'MailHog' : 'Production'} (${eff.host}:${eff.port})`
                  : 'Tests run against the active provider. Save production credentials before switching.'
                }
                showIcon
                style={{ marginBottom: 16 }}
              />
              <Space>
                <Button
                  icon={<ThunderboltOutlined />}
                  loading={testingConnection}
                  onClick={handleTestConnection}
                >
                  Test Connection
                </Button>
                <Button
                  icon={<SendOutlined />}
                  loading={sendingTest}
                  onClick={handleSendTest}
                >
                  Send Test Email
                </Button>
              </Space>

              {connectionResult && (
                <Alert
                  type={connectionResult.success ? 'success' : 'error'}
                  message={connectionResult.message}
                  icon={connectionResult.success ? <CheckCircleOutlined /> : <CloseCircleOutlined />}
                  showIcon
                  style={{ marginTop: 12 }}
                />
              )}

              {sendResult && (
                <Alert
                  type={sendResult.success ? 'success' : 'error'}
                  message={
                    sendResult.success
                      ? `Test email sent to ${sendResult.recipient}${sendResult.testMode ? ' (test mode)' : ''}`
                      : 'Failed to send test email'
                  }
                  description={sendResult.messageId ? `Message ID: ${sendResult.messageId}` : undefined}
                  showIcon
                  style={{ marginTop: 12 }}
                />
              )}
            </div>
          </div>
        );
      })(),
    },
    {
      key: 'features',
      label: 'Feature Toggles',
      children: (
        <div>
          <Alert
            type="info"
            message="Disabling a module hides it from navigation but does not delete data."
            showIcon
            style={{ marginBottom: 24 }}
          />
          <Row gutter={[16, 16]}>
            {/* Core Platform */}
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={<Space><AppstoreOutlined /> Core Platform</Space>}
              >
                <Form.Item label="Advocacy Campaigns" name="enableInfluence" valuePropName="checked" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Map & Canvassing" name="enableMap" valuePropName="checked" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Newsletter (Listmonk)" name="enableNewsletter" valuePropName="checked" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Landing Pages" name="enableLandingPages" valuePropName="checked" style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
              </Card>
            </Col>

            {/* Media & Content */}
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={<Space><PlaySquareOutlined /> Media & Content</Space>}
              >
                <Form.Item label="Media Library" name="enableMediaFeatures" valuePropName="checked" extra="Video library, public gallery, analytics, and scheduled publishing" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Gallery Ads" name="enableGalleryAds" valuePropName="checked" extra="Promotional cards inserted into the public video gallery" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Events (Gancio)" name="enableEvents" valuePropName="checked" extra="Event calendar integration (requires gancio container)" style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
              </Card>
            </Col>

            {/* Communication */}
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={<Space><MessageOutlined /> Communication</Space>}
              >
                <Form.Item label="Team Chat (Rocket.Chat)" name="enableChat" valuePropName="checked" extra="Team coordination chat (requires rocketchat container)" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Video Meetings (Jitsi)" name="enableMeet" valuePropName="checked" extra="Self-hosted video calls — integrates with Rocket.Chat channels" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="SMS Campaigns" name="enableSms" valuePropName="checked" extra="Termux Android SMS for campaign texting and conversations" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Meeting Planner" name="enableMeetingPlanner" valuePropName="checked" extra="Scheduling polls for finding the best meeting time" style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
              </Card>
            </Col>

            {/* People & Engagement */}
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={<Space><TeamOutlined /> People & Engagement</Space>}
              >
                <Form.Item label="People CRM" name="enablePeople" valuePropName="checked" extra="Unified contacts, connections, and engagement tracking" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Social Connections" name="enableSocial" valuePropName="checked" extra="Volunteer friend connections, activity feeds, and discovery" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Auto-sync People to Map" name="autoSyncPeopleToMap" valuePropName="checked" extra="Adding a contact address auto-creates a map location with geocoding" style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
              </Card>
            </Col>

            {/* Commerce */}
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={<Space><DollarOutlined /> Commerce</Space>}
              >
                <Form.Item label="Payments (Stripe)" name="enablePayments" valuePropName="checked" extra="Subscriptions, products, and donations" style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
              </Card>
            </Col>
          </Row>
        </div>
      ),
    },
    {
      key: 'notifications',
      label: 'Notifications',
      children: (
        <div>
          <Alert
            type="info"
            message="Control which automated email notifications are sent. Disabling a notification stops future emails but does not affect existing queued jobs."
            showIcon
            style={{ marginBottom: 24 }}
          />
          <Row gutter={[16, 16]}>
            {/* Admin Alerts */}
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={<Space><AlertOutlined /> Admin Alerts</Space>}
              >
                <Form.Item label="New Shift Signup" name="notifyAdminShiftSignup" valuePropName="checked" extra="When a volunteer signs up for a shift" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Response Wall Submission" name="notifyAdminResponseSubmitted" valuePropName="checked" extra="When a new response is submitted for moderation" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Sign Request" name="notifyAdminSignRequested" valuePropName="checked" extra="When a resident requests a yard sign during canvassing" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Shift Cancellation" name="notifyAdminShiftCancellation" valuePropName="checked" extra="When a volunteer cancels their shift signup" style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
              </Card>
            </Col>

            {/* Volunteer Emails */}
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={<Space><MailOutlined /> Volunteer Emails</Space>}
              >
                <Form.Item label="Canvass Session Summary" name="notifyVolunteerSessionSummary" valuePropName="checked" extra="Summary email after completing a canvassing session" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Signup Cancellation" name="notifyVolunteerCancellation" valuePropName="checked" extra="Confirmation when their shift signup is cancelled" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="24h Pre-Shift Reminder" name="notifyVolunteerShiftReminder" valuePropName="checked" extra="Reminder email 24 hours before their shift" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Post-Shift Thank You" name="notifyVolunteerShiftThankYou" valuePropName="checked" extra="Thank-you email 2 hours after their shift ends" style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
              </Card>
            </Col>

            {/* Re-Engagement */}
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={<Space><RetweetOutlined /> Volunteer Re-Engagement</Space>}
              >
                <Form.Item label="Re-Engagement Emails" name="notifyVolunteerReengagement" valuePropName="checked" extra="Automatically email inactive volunteers" style={{ marginBottom: 12 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="Inactive After (days)" name="reengagementInactiveDays" extra="Days without activity before considered inactive" style={{ marginBottom: 12 }}>
                  <InputNumber min={1} max={365} />
                </Form.Item>
                <Form.Item label="Cooldown Period (days)" name="reengagementCooldownDays" extra="Minimum days between re-engagement emails" style={{ marginBottom: 0 }}>
                  <InputNumber min={1} max={365} />
                </Form.Item>
              </Card>
            </Col>

            {/* SMS Notifications — only show when enableSms is on */}
            <Form.Item noStyle shouldUpdate={(prev: Record<string, unknown>, cur: Record<string, unknown>) => prev.enableSms !== cur.enableSms}>
              {({ getFieldValue }: { getFieldValue: (name: string) => unknown }) =>
                getFieldValue('enableSms') ? (
                  <Col xs={24} lg={12}>
                    <Card
                      size="small"
                      title={<Space><PhoneOutlined /> SMS Notifications</Space>}
                    >
                      <Form.Item label="Shift Reminders" name="smsShiftReminders" valuePropName="checked" extra="SMS reminder before a volunteer's shift. Variables: {name}, {shiftTitle}, {shiftTime}, {shiftLocation}" style={{ marginBottom: 12 }}>
                        <Switch />
                      </Form.Item>
                      <Form.Item label="Reminder Hours Before" name="smsShiftReminderHours" extra="Hours before shift to send the SMS reminder (1-72)" style={{ marginBottom: 12 }}>
                        <InputNumber min={1} max={72} />
                      </Form.Item>
                      <Form.Item label="Signup Confirmations" name="smsShiftSignupConfirm" valuePropName="checked" extra="SMS confirmation when a volunteer signs up. Variables: {name}, {shiftTitle}, {shiftDate}, {shiftTime}" style={{ marginBottom: 12 }}>
                        <Switch />
                      </Form.Item>
                      <Form.Item label="Volunteer Welcome" name="smsVolunteerWelcome" valuePropName="checked" extra="Welcome SMS when a new volunteer account is created. Variables: {name}" style={{ marginBottom: 12 }}>
                        <Switch />
                      </Form.Item>
                      <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
                        All SMS notifications respect opt-outs. Requires an active phone connection.
                      </Text>
                    </Card>
                  </Col>
                ) : null
              }
            </Form.Item>
          </Row>
        </div>
      ),
    },
  ];

  return (
    <Form form={form} layout="vertical">
      <Tabs items={items} defaultActiveKey={locationState?.activeTab || 'organization'} />
      <div style={{ marginTop: 24 }}>
        <Button type="primary" icon={<SaveOutlined />} size="large" onClick={handleSave}>
          Save Settings
        </Button>
      </div>
    </Form>
  );
}

function Swatch({ label, color }: { label: string; color: string }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 8,
          background: color,
          border: '2px solid rgba(255,255,255,0.2)',
          marginBottom: 4,
        }}
      />
      <Text style={{ fontSize: 11 }}>{label}</Text>
    </div>
  );
}
