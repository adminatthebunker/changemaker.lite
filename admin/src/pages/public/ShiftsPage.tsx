import { useState, useEffect } from 'react';
import {
  Typography,
  Card,
  Button,
  Row,
  Col,
  Progress,
  Modal,
  Form,
  Input,
  message,
  Spin,
  Result,
  Grid,
  theme,
} from 'antd';
import {
  CalendarOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  TeamOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';
import axios from 'axios';
import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import { useSettingsStore } from '@/stores/settings.store';

const { Title, Text, Paragraph } = Typography;

const apiBase = '/api';

interface PublicShift {
  id: string;
  title: string;
  description: string | null;
  date: string;
  startTime: string;
  endTime: string;
  location: string | null;
  maxVolunteers: number;
  currentVolunteers: number;
  status: 'OPEN' | 'FULL' | 'CANCELLED';
}

export default function PublicShiftsPage() {
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const { token } = theme.useToken();
  const { settings: siteSettings } = useSettingsStore();

  const [shifts, setShifts] = useState<PublicShift[]>([]);
  const [loading, setLoading] = useState(true);
  const [signupModalOpen, setSignupModalOpen] = useState(false);
  const [selectedShift, setSelectedShift] = useState<PublicShift | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successShift, setSuccessShift] = useState<PublicShift | null>(null);
  const [form] = Form.useForm();

  useEffect(() => {
    document.title = `Volunteer Shifts | ${siteSettings?.organizationName || 'Changemaker'}`;
  }, [siteSettings?.organizationName]);

  useEffect(() => {
    fetchShifts();
  }, []);

  const fetchShifts = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get<PublicShift[]>(`${apiBase}/map/shifts/public`);
      setShifts(data);
    } catch {
      message.error('Failed to load volunteer opportunities');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (values: { name: string; email: string; phone?: string }) => {
    if (!selectedShift) return;
    setSubmitting(true);
    try {
      await axios.post(`${apiBase}/map/shifts/public/${selectedShift.id}/signup`, {
        name: values.name,
        email: values.email,
        phone: values.phone || undefined,
      });
      setSuccessShift(selectedShift);
      setSignupModalOpen(false);
      form.resetFields();
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || 'Failed to sign up';
      message.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const openSignup = (shift: PublicShift) => {
    setSelectedShift(shift);
    form.resetFields();
    setSignupModalOpen(true);
  };

  return (
    <div>
      {/* Hero */}
      <div
        style={{
          background: 'linear-gradient(135deg, #3498db, #2c3e50)',
          borderRadius: 12,
          padding: isMobile ? '32px 16px' : '48px 24px',
          textAlign: 'center',
          marginBottom: 32,
        }}
      >
        <Title level={2} style={{ color: '#fff', margin: 0, textShadow: '0 2px 4px rgba(0,0,0,0.2)' }}>
          Volunteer Opportunities
        </Title>
        <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 16 }}>
          Sign up for upcoming shifts and make a difference
        </Text>
      </div>

      {/* Content */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <Spin size="large" />
        </div>
      ) : shifts.length === 0 ? (
        <Result
          status="info"
          title="No Upcoming Shifts"
          subTitle="Check back later for volunteer opportunities."
        />
      ) : (
        <Row gutter={[16, 16]}>
          {shifts.map((shift) => {
            const isCancelled = shift.status === 'CANCELLED';
            const spotsLeft = shift.maxVolunteers - shift.currentVolunteers;
            const isFull = !isCancelled && (shift.status === 'FULL' || spotsLeft <= 0);
            const pct = shift.maxVolunteers > 0
              ? Math.round((shift.currentVolunteers / shift.maxVolunteers) * 100)
              : 0;

            return (
              <Col key={shift.id} xs={24} sm={12} lg={8}>
                <Card
                  hoverable={!isFull && !isCancelled}
                  style={{
                    height: '100%',
                    opacity: isFull || isCancelled ? 0.7 : 1,
                  }}
                  styles={{
                    body: {
                      display: 'flex',
                      flexDirection: 'column',
                      height: '100%',
                    },
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <Title level={5} style={{ margin: '0 0 8px 0' }}>
                      {shift.title}
                    </Title>

                    <div style={{ marginBottom: 12 }}>
                      <div style={{ marginBottom: 4 }}>
                        <CalendarOutlined style={{ marginRight: 8, color: token.colorPrimary }} />
                        <Text>{dayjs(shift.date).format('dddd, MMMM D, YYYY')}</Text>
                      </div>
                      <div style={{ marginBottom: 4 }}>
                        <ClockCircleOutlined style={{ marginRight: 8, color: token.colorPrimary }} />
                        <Text>{shift.startTime} — {shift.endTime}</Text>
                      </div>
                      {shift.location && (
                        <div style={{ marginBottom: 4 }}>
                          <EnvironmentOutlined style={{ marginRight: 8, color: token.colorPrimary }} />
                          <Text>{shift.location}</Text>
                        </div>
                      )}
                    </div>

                    {shift.description && (
                      <Paragraph
                        type="secondary"
                        ellipsis={{ rows: 2 }}
                        style={{ marginBottom: 12 }}
                      >
                        {shift.description}
                      </Paragraph>
                    )}

                    <div style={{ marginBottom: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text type="secondary">
                          <TeamOutlined style={{ marginRight: 4 }} />
                          Volunteers
                        </Text>
                        <Text type="secondary">{shift.currentVolunteers}/{shift.maxVolunteers}</Text>
                      </div>
                      <Progress
                        percent={pct}
                        size="small"
                        status={isFull ? 'exception' : 'active'}
                        showInfo={false}
                      />
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {isFull ? 'No spots available' : `${spotsLeft} spot${spotsLeft !== 1 ? 's' : ''} remaining`}
                      </Text>
                    </div>
                  </div>

                  <Button
                    type="primary"
                    block
                    size="large"
                    disabled={isFull || isCancelled}
                    onClick={() => openSignup(shift)}
                  >
                    {isCancelled ? 'Cancelled' : isFull ? 'Shift Full' : 'Sign Up'}
                  </Button>
                </Card>
              </Col>
            );
          })}
        </Row>
      )}

      {/* Signup Modal */}
      <Modal
        title={
          <span>
            <CalendarOutlined style={{ marginRight: 8 }} />
            Sign Up — {selectedShift?.title}
          </span>
        }
        open={signupModalOpen}
        onCancel={() => setSignupModalOpen(false)}
        footer={null}
        width={isMobile ? '100%' : 440}
        style={{ maxWidth: '95vw' }}
        destroyOnClose
      >
        {selectedShift && (
          <div style={{
            padding: '12px 16px',
            background: 'rgba(255,255,255,0.04)',
            borderRadius: 8,
            marginBottom: 16,
          }}>
            <div>
              <CalendarOutlined style={{ marginRight: 8 }} />
              <Text>{dayjs(selectedShift.date).format('dddd, MMMM D, YYYY')}</Text>
            </div>
            <div>
              <ClockCircleOutlined style={{ marginRight: 8 }} />
              <Text>{selectedShift.startTime} — {selectedShift.endTime}</Text>
            </div>
            {selectedShift.location && (
              <div>
                <EnvironmentOutlined style={{ marginRight: 8 }} />
                <Text>{selectedShift.location}</Text>
              </div>
            )}
          </div>
        )}

        <Form form={form} layout="vertical" onFinish={handleSignup}>
          <Form.Item
            name="name"
            label="Your Name"
            rules={[{ required: true, message: 'Name is required' }]}
          >
            <Input placeholder="Jane Doe" autoFocus />
          </Form.Item>
          <Form.Item
            name="email"
            label="Email Address"
            rules={[
              { required: true, message: 'Email is required' },
              { type: 'email', message: 'Enter a valid email' },
            ]}
          >
            <Input placeholder="jane@example.com" />
          </Form.Item>
          <Form.Item name="phone" label="Phone (optional)">
            <Input placeholder="555-123-4567" />
          </Form.Item>
          <div style={{ textAlign: 'right' }}>
            <Button onClick={() => setSignupModalOpen(false)} style={{ marginRight: 8 }}>
              Cancel
            </Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              Sign Up
            </Button>
          </div>
        </Form>
      </Modal>

      {/* Success Modal */}
      <Modal
        open={!!successShift}
        onCancel={() => setSuccessShift(null)}
        footer={
          <Button type="primary" onClick={() => setSuccessShift(null)}>
            Done
          </Button>
        }
        width={isMobile ? '100%' : 440}
        style={{ maxWidth: '95vw' }}
      >
        {successShift && (
          <Result
            icon={<CheckCircleOutlined style={{ color: '#52c41a' }} />}
            title="You're signed up!"
            subTitle="A confirmation email has been sent with your shift details."
            extra={
              <div style={{
                textAlign: 'left',
                padding: '16px',
                background: 'rgba(255,255,255,0.04)',
                borderRadius: 8,
              }}>
                <div style={{ marginBottom: 4 }}>
                  <Text strong>{successShift.title}</Text>
                </div>
                <div style={{ marginBottom: 4 }}>
                  <CalendarOutlined style={{ marginRight: 8 }} />
                  <Text>{dayjs(successShift.date).format('dddd, MMMM D, YYYY')}</Text>
                </div>
                <div style={{ marginBottom: 4 }}>
                  <ClockCircleOutlined style={{ marginRight: 8 }} />
                  <Text>{successShift.startTime} — {successShift.endTime}</Text>
                </div>
                {successShift.location && (
                  <div>
                    <EnvironmentOutlined style={{ marginRight: 8 }} />
                    <Text>{successShift.location}</Text>
                  </div>
                )}
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    <Link to="/login" style={{ color: 'inherit', textDecoration: 'underline' }}>Create an account</Link> to access GPS-guided canvassing and track your volunteer activity.
                  </Text>
                </div>
              </div>
            }
          />
        )}
      </Modal>
    </div>
  );
}
