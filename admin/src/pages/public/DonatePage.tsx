import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, Button, Input, InputNumber, Typography, Form, Checkbox, Space, Spin, App } from 'antd';
import { HeartOutlined } from '@ant-design/icons';
import axios from 'axios';
import { useSettingsStore } from '@/stores/settings.store';

const { Title, Paragraph, Text } = Typography;

interface PaymentConfig {
  enableDonations: boolean;
  donationSuggestedAmounts: number[];
  donationMinimum: number;
  donationPageTitle: string;
  donationPageDescription: string | null;
}

export default function DonatePage() {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState<number | null>(null);
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const { settings: siteSettings } = useSettingsStore();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    document.title = `Donate | ${siteSettings?.organizationName || 'Changemaker'}`;
  }, [siteSettings?.organizationName]);

  useEffect(() => {
    axios.get('/api/payments/config')
      .then(({ data }) => {
        setConfig(data);
        // Check for ?amount= query param (from set-amount links in docs/landing pages)
        const amountParam = searchParams.get('amount');
        if (amountParam) {
          const parsed = parseInt(amountParam, 10);
          if (!isNaN(parsed) && parsed > 0) {
            // If the amount matches a suggested amount, select it; otherwise use custom
            const amounts = data.donationSuggestedAmounts || [];
            if (amounts.includes(parsed)) {
              setSelectedAmount(parsed);
            } else {
              setSelectedAmount(null);
              setCustomAmount(parsed / 100);
            }
            return;
          }
        }
        const amounts = data.donationSuggestedAmounts || [];
        if (amounts.length > 0) setSelectedAmount(amounts[0]);
      })
      .catch(() => message.error('Failed to load donation settings'))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDonate = async () => {
    const values = await form.validateFields();
    const amountCents = selectedAmount || (customAmount ? Math.round(customAmount * 100) : 0);
    if (!amountCents || amountCents < (config?.donationMinimum || 500)) {
      message.error(`Minimum donation is $${((config?.donationMinimum || 500) / 100).toFixed(2)}`);
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await axios.post('/api/payments/donate', {
        amountCents,
        email: values.email,
        name: values.name || undefined,
        message: values.message || undefined,
        isAnonymous: values.isAnonymous || false,
      });
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || 'Failed to start donation';
      message.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spin size="large" style={{ display: 'block', margin: '80px auto' }} />;
  if (!config?.enableDonations) {
    return (
      <Card style={{ textAlign: 'center', padding: 40 }}>
        <Title level={3}>Donations are currently disabled</Title>
      </Card>
    );
  }

  const suggestedAmounts = config.donationSuggestedAmounts || [];

  return (
    <div style={{ maxWidth: 500, margin: '0 auto' }}>
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <HeartOutlined style={{ fontSize: 48, color: '#eb2f96', marginBottom: 16 }} />
        <Title level={2}>{config.donationPageTitle}</Title>
        {config.donationPageDescription && (
          <Paragraph style={{ fontSize: 16, opacity: 0.8 }}>{config.donationPageDescription}</Paragraph>
        )}
      </div>

      <Card>
        <div style={{ marginBottom: 24 }}>
          <Text strong style={{ display: 'block', marginBottom: 8 }}>Select an amount</Text>
          <Space wrap>
            {suggestedAmounts.map((amt) => (
              <Button
                key={amt}
                type={selectedAmount === amt ? 'primary' : 'default'}
                size="large"
                onClick={() => { setSelectedAmount(amt); setCustomAmount(null); }}
              >
                ${(amt / 100).toFixed(0)}
              </Button>
            ))}
            <Button
              type={!selectedAmount ? 'primary' : 'default'}
              size="large"
              onClick={() => setSelectedAmount(null)}
            >
              Custom
            </Button>
          </Space>
        </div>

        {!selectedAmount && (
          <div style={{ marginBottom: 24 }}>
            <InputNumber
              size="large"
              prefix="$"
              min={(config.donationMinimum || 500) / 100}
              step={1}
              value={customAmount}
              onChange={(v) => setCustomAmount(v)}
              style={{ width: '100%' }}
              placeholder={`Minimum $${((config.donationMinimum || 500) / 100).toFixed(2)}`}
            />
          </div>
        )}

        <Form form={form} layout="vertical">
          <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email' }]}>
            <Input size="large" placeholder="your@email.com" />
          </Form.Item>
          <Form.Item name="name" label="Name (optional)">
            <Input size="large" />
          </Form.Item>
          <Form.Item name="message" label="Message (optional)">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="isAnonymous" valuePropName="checked">
            <Checkbox>Make my donation anonymous</Checkbox>
          </Form.Item>
        </Form>

        <Button
          type="primary"
          size="large"
          block
          icon={<HeartOutlined />}
          onClick={handleDonate}
          loading={submitting}
        >
          Donate {selectedAmount ? `$${(selectedAmount / 100).toFixed(0)}` : customAmount ? `$${customAmount.toFixed(2)}` : ''}
        </Button>
      </Card>
    </div>
  );
}
