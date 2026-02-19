import { useState, useEffect, useCallback } from 'react';
import { Card, Typography, Spin, Tag, Flex, Button, Tooltip } from 'antd';
import {
  MessageOutlined,
  ReloadOutlined,
  RobotOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { api } from '@/lib/api';
import type { ChatSummaryResult, ChatMessage } from '@/types/api';

dayjs.extend(relativeTime);

const { Text } = Typography;

const CHANNEL_COLORS: Record<string, string> = {
  general: 'default',
  shifts: 'magenta',
  canvassing: 'green',
  campaigns: 'purple',
};

function ChatRow({ message }: { message: ChatMessage }) {
  const cleanText = message.text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1');

  return (
    <Tooltip title={dayjs(message.timestamp).format('MMM D, h:mm A')} placement="left">
      <Flex
        align="center"
        gap={6}
        style={{
          padding: '5px 0',
          borderBottom: '1px solid rgba(255,255,255,0.04)',
          lineHeight: 1.4,
        }}
      >
        {message.isBot
          ? <RobotOutlined style={{ fontSize: 13, color: '#1890ff', flexShrink: 0 }} />
          : <UserOutlined style={{ fontSize: 13, color: '#666', flexShrink: 0 }} />
        }
        <Text strong style={{ fontSize: 13, flexShrink: 0 }}>{message.username}</Text>
        <Tag
          color={CHANNEL_COLORS[message.channel] || 'default'}
          style={{ fontSize: 11, margin: 0, padding: '0 4px', lineHeight: '18px', flexShrink: 0 }}
        >
          #{message.channel}
        </Tag>
        <Text
          type="secondary"
          style={{
            fontSize: 13,
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {cleanText}
        </Text>
        <Text type="secondary" style={{ fontSize: 11, flexShrink: 0, whiteSpace: 'nowrap' }}>
          {dayjs(message.timestamp).fromNow(true)}
        </Text>
      </Flex>
    </Tooltip>
  );
}

export default function ChatNotifierCard() {
  const [result, setResult] = useState<ChatSummaryResult | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchChat = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<ChatSummaryResult>('/dashboard/chat-summary');
      setResult(res.data);
    } catch {
      // non-critical widget
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchChat();
    const interval = setInterval(fetchChat, 2 * 60_000);
    return () => clearInterval(interval);
  }, [fetchChat]);

  if (result && !result.enabled) return null;

  return (
    <Card
      title={<span style={{ fontSize: 14 }}><MessageOutlined style={{ marginRight: 6, fontSize: 15 }} />Team Chat</span>}
      size="small"
      extra={
        <Button type="text" size="small" icon={<ReloadOutlined spin={loading} style={{ fontSize: 13 }} />} onClick={fetchChat} />
      }
      styles={{ body: { padding: '6px 14px 8px' } }}
    >
      {loading && !result ? (
        <div style={{ textAlign: 'center', padding: 12 }}><Spin size="small" /></div>
      ) : result && result.messages.length > 0 ? (
        <div>
          {result.messages.map(msg => (
            <ChatRow key={msg.id} message={msg} />
          ))}
        </div>
      ) : (
        <Text type="secondary" style={{ fontSize: 13, display: 'block', padding: '8px 0' }}>No recent messages</Text>
      )}
    </Card>
  );
}
