import { useState, useEffect, useCallback } from 'react';
import { Card, Typography, Spin, Tag, Flex, Tooltip, Button } from 'antd';
import {
  CalendarOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '@/lib/api';
import type { TodayEventsResult, TodayEvent } from '@/types/api';

const { Text } = Typography;

function formatTime(iso: string): string {
  return dayjs(iso).format('h:mm A');
}

function EventRow({ event }: { event: TodayEvent }) {
  const start = formatTime(event.startTime);
  const end = event.endTime ? formatTime(event.endTime) : null;
  const timeStr = end ? `${start}-${end}` : start;

  return (
    <Flex
      align="center"
      gap={6}
      style={{
        padding: '3px 0',
        borderBottom: '1px solid rgba(255,255,255,0.04)',
        lineHeight: 1.3,
      }}
    >
      <Text type="secondary" style={{ fontSize: 10, flexShrink: 0, width: 82, whiteSpace: 'nowrap' }}>
        <ClockCircleOutlined style={{ marginRight: 3, fontSize: 9 }} />
        {timeStr}
      </Text>
      <Text strong style={{ fontSize: 11, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {event.title}
      </Text>
      {event.placeName && (
        <Tooltip title={event.placeName}>
          <Text type="secondary" style={{ fontSize: 10, flexShrink: 0, maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <EnvironmentOutlined style={{ marginRight: 2, fontSize: 9 }} />
            {event.placeName}
          </Text>
        </Tooltip>
      )}
      {event.tags.length > 0 && (
        <Tag style={{ fontSize: 9, margin: 0, padding: '0 3px', lineHeight: '16px', flexShrink: 0 }}>
          {event.tags[0]}
        </Tag>
      )}
    </Flex>
  );
}

export default function TodayEventsCard() {
  const [result, setResult] = useState<TodayEventsResult | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<TodayEventsResult>('/dashboard/today-events');
      setResult(res.data);
    } catch {
      // non-critical widget
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
    const interval = setInterval(fetchEvents, 5 * 60_000);
    return () => clearInterval(interval);
  }, [fetchEvents]);

  if (result && !result.enabled) return null;

  return (
    <Card
      title={<span style={{ fontSize: 13 }}><CalendarOutlined style={{ marginRight: 5 }} />Today's Events</span>}
      size="small"
      extra={
        <Flex align="center" gap={6}>
          {result && <Text type="secondary" style={{ fontSize: 10 }}>{result.total} event{result.total !== 1 ? 's' : ''}</Text>}
          <Button type="text" size="small" icon={<ReloadOutlined spin={loading} style={{ fontSize: 11 }} />} onClick={fetchEvents} />
        </Flex>
      }
      styles={{ body: { padding: '4px 12px 6px' } }}
      style={{ height: '100%' }}
    >
      {loading && !result ? (
        <div style={{ textAlign: 'center', padding: 8 }}><Spin size="small" /></div>
      ) : result && result.events.length > 0 ? (
        <>
          {result.events.map(event => (
            <EventRow key={event.id} event={event} />
          ))}
        </>
      ) : (
        <Text type="secondary" style={{ fontSize: 11, display: 'block', padding: '6px 0' }}>No events scheduled today</Text>
      )}
    </Card>
  );
}
