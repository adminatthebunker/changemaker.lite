import { useState, useEffect, useCallback, useRef } from 'react';
import { Row, Col, List, Card, Input, Button, Tag, Badge, Space, Typography, Empty, Spin, App } from 'antd';
import { SendOutlined, CheckOutlined } from '@ant-design/icons';
import { api } from '@/lib/api';
import type { SmsConversation, SmsPaginatedResponse } from '@/types/sms';
import type { AppOutletContext } from '@/types/api';
import { useOutletContext } from 'react-router-dom';

const { Text, Paragraph } = Typography;
const { Search } = Input;

const RESPONSE_TYPE_COLORS: Record<string, string> = {
  POSITIVE: 'success',
  NEGATIVE: 'error',
  QUESTION: 'processing',
  OPT_OUT: 'volcano',
  NEUTRAL: 'default',
};

export default function SmsConversationsPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { message } = App.useApp();

  const [conversations, setConversations] = useState<SmsConversation[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SmsConversation | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPageHeader({ title: 'SMS Conversations', subtitle: 'View and reply to SMS threads' });
  }, [setPageHeader]);

  const fetchConversations = useCallback(async (s?: string) => {
    setLoading(true);
    try {
      const { data } = await api.get<SmsPaginatedResponse<SmsConversation>>('/sms/conversations', {
        params: { limit: 100, search: s || search || undefined },
      });
      setConversations(data.items);
      setTotal(data.total);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => { fetchConversations(); }, [fetchConversations]);

  // Auto-refresh
  useEffect(() => {
    const interval = setInterval(() => fetchConversations(), 10000);
    return () => clearInterval(interval);
  }, [fetchConversations]);

  const selectConversation = async (conv: SmsConversation) => {
    setDetailLoading(true);
    try {
      const { data } = await api.get<SmsConversation>(`/sms/conversations/${conv.id}`);
      setSelected(data);
      // Mark as read
      if (conv.unreadCount > 0) {
        api.post(`/sms/conversations/${conv.id}/read`).catch(() => {});
        fetchConversations();
      }
    } finally {
      setDetailLoading(false);
    }
    // Scroll to bottom
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  const handleReply = async () => {
    if (!selected || !replyText.trim()) return;
    setSending(true);
    try {
      await api.post(`/sms/conversations/${selected.id}/reply`, { message: replyText.trim() });
      message.success('Reply queued');
      setReplyText('');
      // Refresh conversation
      selectConversation(selected);
    } catch {
      message.error('Failed to send reply');
    } finally {
      setSending(false);
    }
  };

  return (
    <Row gutter={16} style={{ height: 'calc(100vh - 200px)', minHeight: 400 }}>
      {/* Conversation List (left panel) */}
      <Col xs={24} md={8} style={{ height: '100%', overflowY: 'auto' }}>
        <Search
          placeholder="Search by phone or name..."
          onSearch={(v) => { setSearch(v); fetchConversations(v); }}
          allowClear
          style={{ marginBottom: 12 }}
        />
        <List
          loading={loading}
          dataSource={conversations}
          locale={{ emptyText: <Empty description="No conversations yet" /> }}
          renderItem={(conv) => (
            <List.Item
              onClick={() => selectConversation(conv)}
              style={{
                cursor: 'pointer',
                background: selected?.id === conv.id ? 'rgba(255,255,255,0.06)' : undefined,
                padding: '8px 12px',
                borderRadius: 6,
              }}
            >
              <List.Item.Meta
                title={
                  <Space>
                    <Badge count={conv.unreadCount} size="small">
                      <Text strong>{conv.contactName || conv.phone}</Text>
                    </Badge>
                    {conv.status === 'OPTED_OUT' && <Tag color="volcano" style={{ fontSize: 10 }}>OPT OUT</Tag>}
                  </Space>
                }
                description={
                  <Space direction="vertical" size={0}>
                    {conv.contactName && <Text type="secondary" style={{ fontSize: 12 }}>{conv.phone}</Text>}
                    {conv.campaign && <Text type="secondary" style={{ fontSize: 11 }}>{conv.campaign.name}</Text>}
                    {conv.lastMessageAt && (
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        {new Date(conv.lastMessageAt).toLocaleString()}
                      </Text>
                    )}
                  </Space>
                }
              />
            </List.Item>
          )}
        />
        <Text type="secondary" style={{ display: 'block', textAlign: 'center', marginTop: 8 }}>
          {total} conversation{total !== 1 ? 's' : ''}
        </Text>
      </Col>

      {/* Message Thread (right panel) */}
      <Col xs={24} md={16} style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        {!selected ? (
          <Card style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Empty description="Select a conversation" />
          </Card>
        ) : (
          <Card
            title={
              <Space>
                <Text strong>{selected.contactName || selected.phone}</Text>
                {selected.campaign && <Tag>{selected.campaign.name}</Tag>}
                <Tag color={selected.status === 'ACTIVE' ? 'success' : selected.status === 'OPTED_OUT' ? 'volcano' : 'default'}>
                  {selected.status}
                </Tag>
              </Space>
            }
            style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
            styles={{ body: { flex: 1, overflowY: 'auto', padding: '12px 16px' } }}
          >
            {detailLoading ? (
              <Spin style={{ display: 'block', margin: '40px auto' }} />
            ) : (
              <>
                <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 12 }}>
                  {(selected.messages || []).map((msg) => (
                    <div
                      key={msg.id}
                      style={{
                        display: 'flex',
                        justifyContent: msg.direction === 'OUTBOUND' ? 'flex-end' : 'flex-start',
                        marginBottom: 8,
                      }}
                    >
                      <div
                        style={{
                          maxWidth: '70%',
                          padding: '8px 12px',
                          borderRadius: 12,
                          background: msg.direction === 'OUTBOUND'
                            ? 'rgba(157, 78, 221, 0.2)'
                            : 'rgba(255, 255, 255, 0.08)',
                        }}
                      >
                        <Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{msg.message}</Paragraph>
                        <Space size={4} style={{ marginTop: 2 }}>
                          <Text type="secondary" style={{ fontSize: 10 }}>
                            {new Date(msg.sentAt).toLocaleTimeString()}
                          </Text>
                          {msg.direction === 'OUTBOUND' && (
                            <Text type="secondary" style={{ fontSize: 10 }}>
                              {msg.status === 'SENT' ? <CheckOutlined style={{ color: '#52c41a' }} /> : msg.status}
                            </Text>
                          )}
                          {msg.direction === 'INBOUND' && msg.responseType && (
                            <Tag color={RESPONSE_TYPE_COLORS[msg.responseType]} style={{ fontSize: 10, lineHeight: '16px' }}>
                              {msg.responseType}
                            </Tag>
                          )}
                        </Space>
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>

                {/* Reply composer */}
                {selected.status !== 'OPTED_OUT' && (
                  <div style={{ display: 'flex', gap: 8, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                    <Input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Type a reply..."
                      onPressEnter={handleReply}
                      disabled={sending}
                    />
                    <Button
                      type="primary"
                      icon={<SendOutlined />}
                      onClick={handleReply}
                      loading={sending}
                      disabled={!replyText.trim()}
                    />
                  </div>
                )}
                {selected.status === 'OPTED_OUT' && (
                  <Text type="warning" style={{ textAlign: 'center', padding: 12 }}>
                    This contact has opted out. Replies are disabled.
                  </Text>
                )}
              </>
            )}
          </Card>
        )}
      </Col>
    </Row>
  );
}
