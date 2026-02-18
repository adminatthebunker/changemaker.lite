import { useState, useEffect, useCallback } from 'react';
import { Tabs, Card, Form, Input, InputNumber, Button, Switch, Space, Typography, App, Table, Tag, Popconfirm, Modal } from 'antd';
import { SyncOutlined, PlusOutlined, DeleteOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { useOutletContext } from 'react-router-dom';
import { api } from '@/lib/api';
import type { PaymentSettings, SubscriptionPlan, AppOutletContext } from '@/types/api';

const { Text } = Typography;

function StripeSettingsTab() {
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [form] = Form.useForm();
  const { message } = App.useApp();

  useEffect(() => {
    api.get('/payments/admin/settings')
      .then(({ data }) => { setSettings(data); form.setFieldsValue(data); })
      .catch(() => message.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    setSaving(true);
    try {
      const values = await form.validateFields();
      // Only send changed keys
      const toSend: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(values)) {
        if (v !== undefined && v !== '') toSend[k] = v;
      }
      const { data } = await api.put('/payments/admin/settings', toSend);
      setSettings(data);
      message.success('Settings saved');
    } catch {
      message.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const { data } = await api.post('/payments/admin/settings/test-connection');
      if (data.success) {
        message.success('Stripe connection verified!');
      } else {
        message.error(`Connection failed: ${data.message}`);
      }
    } catch {
      message.error('Failed to test connection');
    } finally {
      setTesting(false);
    }
  };

  if (loading) return null;

  return (
    <Form form={form} layout="vertical" style={{ maxWidth: 600 }}>
      <Form.Item name="stripeSecretKey" label="Secret Key">
        <Input.Password placeholder={settings?.stripeSecretKey || 'sk_test_...'} />
      </Form.Item>
      <Form.Item name="stripePublishableKey" label="Publishable Key">
        <Input placeholder="pk_test_..." />
      </Form.Item>
      <Form.Item name="stripeWebhookSecret" label="Webhook Secret">
        <Input.Password placeholder={settings?.stripeWebhookSecret || 'whsec_...'} />
      </Form.Item>
      <Form.Item name="defaultCurrency" label="Default Currency">
        <Input placeholder="cad" style={{ width: 100 }} />
      </Form.Item>
      <Space>
        <Button type="primary" onClick={handleSave} loading={saving}>Save Settings</Button>
        <Button icon={<CheckCircleOutlined />} onClick={handleTest} loading={testing}>Test Connection</Button>
      </Space>
    </Form>
  );
}

function PlansTab() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [form] = Form.useForm();
  const { message } = App.useApp();

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/payments/admin/plans');
      setPlans(data);
    } catch {
      message.error('Failed to load plans');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { fetchPlans(); }, [fetchPlans]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      values.priceCAD = Math.round(values.priceCAD * 100);
      if (values.yearlyPriceCAD) values.yearlyPriceCAD = Math.round(values.yearlyPriceCAD * 100);
      if (editingPlan) {
        await api.put(`/payments/admin/plans/${editingPlan.id}`, values);
        message.success('Plan updated');
      } else {
        await api.post('/payments/admin/plans', values);
        message.success('Plan created');
      }
      setModalOpen(false);
      form.resetFields();
      setEditingPlan(null);
      fetchPlans();
    } catch {
      message.error('Failed to save plan');
    }
  };

  const handleSync = async (id: number) => {
    try {
      await api.post(`/payments/admin/plans/${id}/sync-stripe`);
      message.success('Plan synced to Stripe');
      fetchPlans();
    } catch {
      message.error('Failed to sync to Stripe');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/payments/admin/plans/${id}`);
      message.success('Plan deleted');
      fetchPlans();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || 'Failed to delete plan';
      message.error(msg);
    }
  };

  const columns = [
    { title: 'Name', dataIndex: 'name', key: 'name' },
    { title: 'Monthly', dataIndex: 'priceCAD', key: 'price', render: (v: number) => `$${(v / 100).toFixed(2)}/mo` },
    { title: 'Yearly', dataIndex: 'yearlyPriceCAD', key: 'yearly', render: (v: number | null) => v ? `$${(v / 100).toFixed(2)}/yr` : '-' },
    { title: 'Tier', dataIndex: 'tier', key: 'tier' },
    { title: 'Order', dataIndex: 'displayOrder', key: 'order' },
    {
      title: 'Stripe',
      key: 'stripe',
      render: (_: unknown, r: SubscriptionPlan) => r.stripeProductId ? <Tag color="green">Synced</Tag> : <Tag>Not synced</Tag>,
    },
    {
      title: 'Active',
      dataIndex: 'isActive',
      key: 'active',
      render: (v: boolean) => <Tag color={v ? 'green' : 'red'}>{v ? 'Yes' : 'No'}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: unknown, r: SubscriptionPlan) => (
        <Space>
          <Button size="small" onClick={() => {
            setEditingPlan(r);
            form.setFieldsValue({ ...r, priceCAD: r.priceCAD / 100, yearlyPriceCAD: r.yearlyPriceCAD ? r.yearlyPriceCAD / 100 : null });
            setModalOpen(true);
          }}>
            Edit
          </Button>
          <Button size="small" icon={<SyncOutlined />} onClick={() => handleSync(r.id)} title="Sync to Stripe" />
          <Popconfirm title="Delete this plan?" onConfirm={() => handleDelete(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Text type="secondary">Create subscription plans and sync them to Stripe</Text>
        <Button icon={<PlusOutlined />} onClick={() => { setEditingPlan(null); form.resetFields(); setModalOpen(true); }}>
          Add Plan
        </Button>
      </div>
      <Table dataSource={plans} columns={columns} rowKey="id" loading={loading} pagination={false} />

      <Modal
        title={editingPlan ? 'Edit Plan' : 'Create Plan'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => { setModalOpen(false); setEditingPlan(null); form.resetFields(); }}
      >
        <Form form={form} layout="vertical" initialValues={{ durationDays: 30, tier: 0, displayOrder: 0, isActive: true }}>
          <Form.Item name="name" label="Plan Name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="priceCAD" label="Monthly Price (CAD)" rules={[{ required: true }]}>
            <InputNumber min={0} step={0.01} prefix="$" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="yearlyPriceCAD" label="Yearly Price (CAD, optional)">
            <InputNumber min={0} step={0.01} prefix="$" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="durationDays" label="Duration (days)" rules={[{ required: true }]}>
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="tier" label="Tier (0=free, 1=basic, 2=premium...)">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="displayOrder" label="Display Order">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="isActive" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

function DonationSettingsTab() {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { message } = App.useApp();

  useEffect(() => {
    api.get('/payments/admin/settings')
      .then(({ data }) => {
        form.setFieldsValue({
          ...data,
          donationMinimum: data.donationMinimum / 100,
          donationSuggestedAmountsStr: (data.donationSuggestedAmounts || []).map((v: number) => (v / 100).toFixed(2)).join(', '),
        });
      })
      .catch(() => message.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    setSaving(true);
    try {
      const values = await form.validateFields();
      const toSend: Record<string, unknown> = {};
      if (values.enableDonations !== undefined) toSend.enableDonations = values.enableDonations;
      if (values.donationMinimum) toSend.donationMinimum = Math.round(values.donationMinimum * 100);
      if (values.donationPageTitle) toSend.donationPageTitle = values.donationPageTitle;
      if (values.donationPageDescription !== undefined) toSend.donationPageDescription = values.donationPageDescription;
      if (values.thankYouMessage) toSend.thankYouMessage = values.thankYouMessage;
      if (values.donationSuggestedAmountsStr) {
        toSend.donationSuggestedAmounts = values.donationSuggestedAmountsStr
          .split(',')
          .map((s: string) => Math.round(parseFloat(s.trim()) * 100))
          .filter((n: number) => !isNaN(n) && n > 0);
      }
      await api.put('/payments/admin/settings', toSend);
      message.success('Donation settings saved');
    } catch {
      message.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;

  return (
    <Form form={form} layout="vertical" style={{ maxWidth: 600 }}>
      <Form.Item name="enableDonations" label="Enable Donations" valuePropName="checked">
        <Switch />
      </Form.Item>
      <Form.Item name="donationMinimum" label="Minimum Donation (CAD)">
        <InputNumber min={1} step={0.5} prefix="$" style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item name="donationSuggestedAmountsStr" label="Suggested Amounts (comma-separated, in dollars)">
        <Input placeholder="10.00, 25.00, 50.00, 100.00" />
      </Form.Item>
      <Form.Item name="donationPageTitle" label="Donation Page Title">
        <Input />
      </Form.Item>
      <Form.Item name="donationPageDescription" label="Donation Page Description">
        <Input.TextArea rows={3} />
      </Form.Item>
      <Form.Item name="thankYouMessage" label="Thank You Message">
        <Input.TextArea rows={3} />
      </Form.Item>
      <Button type="primary" onClick={handleSave} loading={saving}>Save Donation Settings</Button>
    </Form>
  );
}

export default function PaymentSettingsPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();

  useEffect(() => {
    setPageHeader({ title: 'Payment Settings' });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  return (
    <div>
      <Card>
        <Tabs
          items={[
            { key: 'stripe', label: 'Stripe', children: <StripeSettingsTab /> },
            { key: 'plans', label: 'Plans', children: <PlansTab /> },
            { key: 'donations', label: 'Donations', children: <DonationSettingsTab /> },
          ]}
        />
      </Card>
    </div>
  );
}
