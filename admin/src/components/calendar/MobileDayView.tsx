import { useMemo } from 'react';
import { Button, Typography, Empty, theme } from 'antd';
import {
  LeftOutlined,
  RightOutlined,
  PlusOutlined,
  BellOutlined,
  EnvironmentOutlined,
  LockOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import type { PersonalCalendarItem, CalendarLayer } from '@/types/api';

const { Text } = Typography;
const { useToken } = theme;

interface MobileDayViewProps {
  items: PersonalCalendarItem[];
  layers?: CalendarLayer[];
  currentMonth: Dayjs;
  selectedDate: string | null;
  onDateSelect: (date: string) => void;
  onMonthChange: (month: Dayjs) => void;
  onItemClick: (item: PersonalCalendarItem) => void;
  onAddItem: (date: string) => void;
}

// Time slots from 6am to 10pm
const START_HOUR = 6;
const END_HOUR = 22;
const SLOT_HEIGHT = 60; // px per hour

export default function MobileDayView({
  items,
  selectedDate,
  onDateSelect,
  onItemClick,
  onAddItem,
}: MobileDayViewProps) {
  const { token } = useToken();

  const currentDate = selectedDate ? dayjs(selectedDate) : dayjs();
  const dateKey = currentDate.format('YYYY-MM-DD');
  const isToday = dateKey === dayjs().format('YYYY-MM-DD');

  // Filter items for the selected date
  const dayItems = useMemo(() => {
    return items
      .filter((item) => item.date === dateKey)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [items, dateKey]);

  const allDayItems = dayItems.filter((item) => item.isAllDay);
  const timedItems = dayItems.filter((item) => !item.isAllDay);

  // Calculate position and height of timed items
  const positionedItems = useMemo(() => {
    return timedItems.map((item) => {
      const parts = item.startTime.split(':');
      const sh = parseInt(parts[0] ?? '0', 10);
      const sm = parseInt(parts[1] ?? '0', 10);
      const endParts = item.endTime.split(':');
      const eh = parseInt(endParts[0] ?? '0', 10);
      const em = parseInt(endParts[1] ?? '0', 10);
      const startMinutes = sh * 60 + sm;
      const endMinutes = eh * 60 + em;
      const topMinutes = startMinutes - START_HOUR * 60;
      const durationMinutes = Math.max(endMinutes - startMinutes, 15); // min 15min display

      return {
        item,
        top: Math.max(0, (topMinutes / 60) * SLOT_HEIGHT),
        height: Math.max(20, (durationMinutes / 60) * SLOT_HEIGHT),
      };
    });
  }, [timedItems]);

  const totalHeight = (END_HOUR - START_HOUR) * SLOT_HEIGHT;

  // Current time indicator position
  const nowIndicatorTop = useMemo(() => {
    if (!isToday) return null;
    const now = dayjs();
    const minutes = now.hour() * 60 + now.minute();
    const top = ((minutes - START_HOUR * 60) / 60) * SLOT_HEIGHT;
    if (top < 0 || top > totalHeight) return null;
    return top;
  }, [isToday, totalHeight]);

  const handlePrev = () => {
    onDateSelect(currentDate.subtract(1, 'day').format('YYYY-MM-DD'));
  };

  const handleNext = () => {
    onDateSelect(currentDate.add(1, 'day').format('YYYY-MM-DD'));
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'rgba(255,255,255,0.02)',
        borderRadius: 8,
        border: '1px solid rgba(255,255,255,0.08)',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Date header with navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          background: 'rgba(255,255,255,0.03)',
        }}
      >
        <Button
          type="text"
          icon={<LeftOutlined />}
          onClick={handlePrev}
          style={{ color: 'rgba(255,255,255,0.65)' }}
        />
        <div style={{ textAlign: 'center' }}>
          <Text
            strong
            style={{
              color: isToday ? token.colorPrimary : 'rgba(255,255,255,0.85)',
              fontSize: 16,
              display: 'block',
            }}
          >
            {currentDate.format('dddd')}
          </Text>
          <Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 13 }}>
            {currentDate.format('MMMM D, YYYY')}
          </Text>
        </div>
        <Button
          type="text"
          icon={<RightOutlined />}
          onClick={handleNext}
          style={{ color: 'rgba(255,255,255,0.65)' }}
        />
      </div>

      {/* Today button */}
      {!isToday && (
        <div style={{ textAlign: 'center', padding: '6px 0' }}>
          <Button
            type="link"
            size="small"
            onClick={() => onDateSelect(dayjs().format('YYYY-MM-DD'))}
            style={{ fontSize: 12 }}
          >
            Go to today
          </Button>
        </div>
      )}

      {/* All-day items section */}
      {allDayItems.length > 0 && (
        <div
          style={{
            padding: '8px 16px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 }}>
            All Day
          </Text>
          {allDayItems.map((item) => (
            <ItemPill
              key={item.id}
              item={item}
              onClick={() => onItemClick(item)}
            />
          ))}
        </div>
      )}

      {/* Scrollable time grid */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
          position: 'relative',
        }}
      >
        {dayItems.length === 0 && (
          <div style={{ padding: '60px 20px', textAlign: 'center' }}>
            <Empty
              description="Nothing scheduled"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          </div>
        )}

        {(timedItems.length > 0 || allDayItems.length > 0) && (
          <div style={{ position: 'relative', height: totalHeight, margin: '0 16px' }}>
            {/* Hour lines */}
            {Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => {
              const hour = START_HOUR + i;
              const top = i * SLOT_HEIGHT;
              return (
                <div
                  key={hour}
                  style={{
                    position: 'absolute',
                    top,
                    left: 0,
                    right: 0,
                    display: 'flex',
                    alignItems: 'flex-start',
                  }}
                >
                  <Text
                    style={{
                      width: 44,
                      fontSize: 11,
                      color: 'rgba(255,255,255,0.3)',
                      textAlign: 'right',
                      paddingRight: 8,
                      marginTop: -7,
                      flexShrink: 0,
                    }}
                  >
                    {hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`}
                  </Text>
                  <div
                    style={{
                      flex: 1,
                      borderTop: '1px solid rgba(255,255,255,0.06)',
                      height: 0,
                    }}
                  />
                </div>
              );
            })}

            {/* Current time indicator */}
            {nowIndicatorTop !== null && (
              <div
                style={{
                  position: 'absolute',
                  top: nowIndicatorTop,
                  left: 44,
                  right: 0,
                  height: 2,
                  background: token.colorError,
                  zIndex: 5,
                  borderRadius: 1,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: -4,
                    top: -3,
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: token.colorError,
                  }}
                />
              </div>
            )}

            {/* Positioned items */}
            {positionedItems.map(({ item, top, height }) => {
              const isTimeBlock = item.itemType === 'TIME_BLOCK';
              const isReminder = item.itemType === 'REMINDER';
              const color = item.color || token.colorPrimary;
              const isBusyHidden = isTimeBlock && item.showDetailsTo === 'NOBODY';

              return (
                <div
                  key={item.id}
                  onClick={() => onItemClick(item)}
                  style={{
                    position: 'absolute',
                    top: top + 1,
                    left: 50,
                    right: 4,
                    height: height - 2,
                    background: isTimeBlock
                      ? hexToRgba(color, 0.1)
                      : hexToRgba(color, 0.2),
                    border: isTimeBlock
                      ? `1px dashed ${hexToRgba(color, 0.35)}`
                      : `1px solid ${hexToRgba(color, 0.4)}`,
                    borderLeft: `3px solid ${color}`,
                    borderRadius: 6,
                    padding: '4px 8px',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    zIndex: 2,
                    transition: 'background 0.15s',
                  }}
                >
                  {isBusyHidden ? (
                    <Text style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>
                      <LockOutlined style={{ marginRight: 4, fontSize: 10 }} />
                      Busy
                    </Text>
                  ) : (
                    <>
                      <Text
                        strong
                        style={{
                          fontSize: 12,
                          color: 'rgba(255,255,255,0.85)',
                          display: 'block',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isReminder && <BellOutlined style={{ marginRight: 4, fontSize: 10 }} />}
                        {item.title}
                      </Text>
                      <Text style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                        {item.startTime} - {item.endTime}
                      </Text>
                      {item.location && height > 45 && (
                        <Text
                          style={{
                            fontSize: 10,
                            color: 'rgba(255,255,255,0.4)',
                            display: 'block',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <EnvironmentOutlined style={{ marginRight: 3 }} />
                          {item.location}
                        </Text>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating add button */}
      <Button
        type="primary"
        shape="circle"
        icon={<PlusOutlined />}
        size="large"
        onClick={() => onAddItem(dateKey)}
        style={{
          position: 'absolute',
          bottom: 20,
          right: 20,
          width: 48,
          height: 48,
          boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
          zIndex: 10,
        }}
      />
    </div>
  );
}

/** Compact item pill for all-day items */
function ItemPill({
  item,
  onClick,
}: {
  item: PersonalCalendarItem;
  onClick: () => void;
}) {
  const isTimeBlock = item.itemType === 'TIME_BLOCK';
  const isReminder = item.itemType === 'REMINDER';
  const color = item.color;

  return (
    <div
      onClick={onClick}
      style={{
        background: hexToRgba(color, isTimeBlock ? 0.1 : 0.2),
        border: isTimeBlock
          ? `1px dashed ${hexToRgba(color, 0.35)}`
          : `1px solid ${hexToRgba(color, 0.4)}`,
        borderLeft: `3px solid ${color}`,
        borderRadius: 6,
        padding: '6px 10px',
        cursor: 'pointer',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
        fontSize: 13,
        color: 'rgba(255,255,255,0.85)',
      }}
    >
      {isReminder && <BellOutlined style={{ marginRight: 4, fontSize: 11 }} />}
      {item.title}
    </div>
  );
}

/** Convert a hex color to rgba string */
function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return `rgba(24, 144, 255, ${alpha})`;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
