import { useState, useEffect, useCallback } from 'react';
import {
  Typography,
  Button,
  Grid,
  Skeleton,
  Empty,
  List,
  Tag,
  Space,
  message,
  theme,
  Modal,
  Segmented,
  Drawer,
  Divider,
} from 'antd';
import {
  CalendarOutlined,
  PlusOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  DeleteOutlined,
  EditOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import FeatureGate from '@/components/FeatureGate';
import CalendarLayerPanel from '@/components/calendar/CalendarLayerPanel';
import PersonalCalendarView from '@/components/calendar/PersonalCalendarView';
import MobileDayView from '@/components/calendar/MobileDayView';
import CalendarItemModal, { type CalendarItemFormData } from '@/components/calendar/CalendarItemModal';
import CalendarFeedsPanel from '@/components/calendar/CalendarFeedsPanel';
import CalendarExportPanel from '@/components/calendar/CalendarExportPanel';
import type {
  CalendarLayer,
  PersonalCalendarItem,
  PersonalCalendarResponse,
  SeriesEditScope,
} from '@/types/api';

const { Text } = Typography;

export default function MyCalendarPage() {
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const { token } = theme.useToken();

  // Data state
  const [layers, setLayers] = useState<CalendarLayer[]>([]);
  const [items, setItems] = useState<PersonalCalendarItem[]>([]);
  const [loading, setLoading] = useState(true);

  // View state
  const [currentMonth, setCurrentMonth] = useState<Dayjs>(dayjs());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PersonalCalendarItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Derived: enabled layer IDs for filtering
  const enabledLayerIds = new Set(layers.filter((l) => l.isEnabled).map((l) => l.id));

  // Filtered items based on enabled layers
  const filteredItems = items.filter((item) => enabledLayerIds.has(item.layerId));

  // Items for the selected date
  const selectedDateItems = selectedDate
    ? filteredItems.filter((item) => item.date === selectedDate)
    : [];

  // Fetch layers
  const fetchLayers = useCallback(async () => {
    try {
      const { data } = await api.get<{ layers: CalendarLayer[] }>('/calendar/layers');
      setLayers(data.layers);
    } catch {
      // Layers may not exist yet
    }
  }, []);

  // Fetch items for the current visible range
  const fetchItems = useCallback(async () => {
    const startDate = currentMonth.startOf('month').subtract(7, 'day').format('YYYY-MM-DD');
    const endDate = currentMonth.endOf('month').add(7, 'day').format('YYYY-MM-DD');
    try {
      const { data } = await api.get<PersonalCalendarResponse>('/calendar/my', {
        params: { startDate, endDate },
      });
      // Flatten the dates map into a flat item array
      const allItems: PersonalCalendarItem[] = [];
      for (const dateGroup of Object.values(data.dates)) {
        allItems.push(...dateGroup.items);
      }
      setItems(allItems);
    } catch {
      // Empty calendar
    }
  }, [currentMonth]);

  // Initial load
  useEffect(() => {
    const load = async () => {
      setLoading(true);
      await Promise.all([fetchLayers(), fetchItems()]);
      setLoading(false);
    };
    load();
  }, [fetchLayers, fetchItems]);

  // Layer CRUD
  const handleCreateLayer = async (name: string, color: string) => {
    try {
      await api.post('/calendar/layers', { name, color });
      await fetchLayers();
      message.success('Layer created');
    } catch {
      message.error('Failed to create layer');
    }
  };

  const handleUpdateLayer = async (id: string, updates: Partial<CalendarLayer>) => {
    try {
      await api.patch(`/calendar/layers/${id}`, updates);
      // Optimistic update for toggle
      setLayers((prev) =>
        prev.map((l) => (l.id === id ? { ...l, ...updates } : l)),
      );
    } catch {
      message.error('Failed to update layer');
      await fetchLayers();
    }
  };

  const handleDeleteLayer = async (id: string) => {
    try {
      await api.delete(`/calendar/layers/${id}`);
      setLayers((prev) => prev.filter((l) => l.id !== id));
      message.success('Layer deleted');
    } catch {
      message.error('Failed to delete layer');
    }
  };

  // Item CRUD
  const handleSaveItem = async (values: CalendarItemFormData, scope?: SeriesEditScope) => {
    try {
      if (editingItem?.calendarItemId) {
        await api.patch(
          `/calendar/items/${editingItem.calendarItemId}`,
          values,
          { params: scope ? { scope } : undefined },
        );
        message.success('Event updated');
      } else {
        await api.post('/calendar/items', values);
        message.success('Event created');
      }
      setItemModalOpen(false);
      setEditingItem(null);
      await fetchItems();
    } catch {
      message.error('Failed to save event');
    }
  };

  const handleDeleteItem = async (item: PersonalCalendarItem, scope?: SeriesEditScope) => {
    if (!item.calendarItemId) return;
    try {
      await api.delete(`/calendar/items/${item.calendarItemId}`, {
        params: scope ? { scope } : undefined,
      });
      message.success('Event deleted');
      await fetchItems();
    } catch {
      message.error('Failed to delete event');
    }
  };

  const confirmDeleteItem = (item: PersonalCalendarItem) => {
    if (item.isRecurring && item.seriesId) {
      Modal.confirm({
        title: 'Delete recurring event',
        content: 'How would you like to delete this recurring event?',
        okText: 'This event only',
        cancelText: 'Cancel',
        onOk: () => handleDeleteItem(item, 'THIS_ONLY'),
        footer: (_, { OkBtn, CancelBtn }) => (
          <Space>
            <CancelBtn />
            <OkBtn />
            <Button danger onClick={() => { handleDeleteItem(item, 'ALL'); Modal.destroyAll(); }}>
              All in series
            </Button>
          </Space>
        ),
      });
    } else {
      Modal.confirm({
        title: 'Delete event?',
        content: `Are you sure you want to delete "${item.title}"?`,
        okText: 'Delete',
        okType: 'danger',
        onOk: () => handleDeleteItem(item),
      });
    }
  };

  // Open modal for new item on a date
  const handleAddItem = (date?: string) => {
    setEditingItem(null);
    if (date) {
      setSelectedDate(date);
    }
    setItemModalOpen(true);
  };

  // Open modal for editing an existing item
  const handleEditItem = (item: PersonalCalendarItem) => {
    if (item.type !== 'personal') return; // Only personal items are editable
    setEditingItem(item);
    setItemModalOpen(true);
  };

  // Date click handler
  const handleDateSelect = (date: string) => {
    setSelectedDate(date);
  };

  // Month change handler
  const handleMonthChange = (month: Dayjs) => {
    setCurrentMonth(month);
  };

  if (loading) {
    return (
      <div style={{ padding: '12px 0' }}>
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  // Date detail panel (right side on desktop, or inline on mobile)
  const dateDetailPanel = selectedDate && (
    <div
      style={{
        width: isMobile ? '100%' : 280,
        flexShrink: 0,
        padding: isMobile ? '12px 0' : '0 0 0 16px',
        borderLeft: isMobile ? undefined : `1px solid ${token.colorBorderSecondary}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <Text strong style={{ fontSize: 15 }}>
          {dayjs(selectedDate).format('ddd, MMM D')}
        </Text>
        <Button
          type="primary"
          size="small"
          icon={<PlusOutlined />}
          onClick={() => handleAddItem(selectedDate)}
        >
          Add
        </Button>
      </div>

      {selectedDateItems.length === 0 ? (
        <Empty description="No events" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : (
        <List
          size="small"
          dataSource={selectedDateItems}
          renderItem={(item) => (
            <List.Item
              style={{ padding: '8px 0', cursor: item.type === 'personal' ? 'pointer' : 'default' }}
              onClick={() => handleEditItem(item)}
              actions={
                item.type === 'personal'
                  ? [
                      <Button
                        key="edit"
                        type="text"
                        size="small"
                        icon={<EditOutlined />}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEditItem(item);
                        }}
                      />,
                      <Button
                        key="delete"
                        type="text"
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={(e) => {
                          e.stopPropagation();
                          confirmDeleteItem(item);
                        }}
                      />,
                    ]
                  : undefined
              }
            >
              <List.Item.Meta
                avatar={
                  <div
                    style={{
                      width: 4,
                      height: 32,
                      borderRadius: 2,
                      background: item.color,
                      flexShrink: 0,
                    }}
                  />
                }
                title={
                  <Text style={{ fontSize: 13 }} ellipsis>
                    {item.title}
                  </Text>
                }
                description={
                  <Space size={4} wrap style={{ fontSize: 11 }}>
                    {!item.isAllDay && (
                      <Tag
                        icon={<ClockCircleOutlined />}
                        style={{ fontSize: 11, margin: 0 }}
                      >
                        {item.startTime?.slice(0, 5)} - {item.endTime?.slice(0, 5)}
                      </Tag>
                    )}
                    {item.isAllDay && <Tag style={{ fontSize: 11, margin: 0 }}>All day</Tag>}
                    {item.location && (
                      <Tag
                        icon={<EnvironmentOutlined />}
                        style={{ fontSize: 11, margin: 0 }}
                      >
                        {item.location}
                      </Tag>
                    )}
                    {item.type !== 'personal' && (
                      <Tag color="blue" style={{ fontSize: 10, margin: 0 }}>
                        {item.type}
                      </Tag>
                    )}
                  </Space>
                }
              />
            </List.Item>
          )}
        />
      )}
    </div>
  );

  return (
    <FeatureGate feature="enableSocialCalendar">
      <div style={{ padding: '12px 0' }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <Space>
            <CalendarOutlined style={{ fontSize: 20 }} />
            <Segmented
              options={['My Calendar', 'Shared']}
              value="My Calendar"
              onChange={(val) => {
                if (val === 'Shared') navigate('/volunteer/calendar/shared');
              }}
            />
          </Space>
          <Space>
            <Button
              icon={<SettingOutlined />}
              onClick={() => setSettingsOpen(true)}
            />
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => handleAddItem(selectedDate ?? dayjs().format('YYYY-MM-DD'))}
            >
              {!isMobile && 'Add Event'}
            </Button>
          </Space>
        </div>

        {isMobile ? (
          /* Mobile layout: MobileDayView with layer toggles at top */
          <div>
            <CalendarLayerPanel
              layers={layers}
              compact
              onToggle={(id, enabled) => handleUpdateLayer(id, { isEnabled: enabled })}
              onCreate={handleCreateLayer}
              onUpdate={handleUpdateLayer}
              onDelete={handleDeleteLayer}
            />
            <MobileDayView
              items={filteredItems}
              currentMonth={currentMonth}
              selectedDate={selectedDate}
              onDateSelect={handleDateSelect}
              onMonthChange={handleMonthChange}
              onItemClick={handleEditItem}
              onAddItem={handleAddItem}
            />
            {dateDetailPanel}
          </div>
        ) : (
          /* Desktop layout: layer panel | calendar | date detail */
          <div style={{ display: 'flex', gap: 0 }}>
            <div style={{ width: 240, flexShrink: 0, paddingRight: 16 }}>
              <CalendarLayerPanel
                layers={layers}
                onToggle={(id, enabled) => handleUpdateLayer(id, { isEnabled: enabled })}
                onCreate={handleCreateLayer}
                onUpdate={handleUpdateLayer}
                onDelete={handleDeleteLayer}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <PersonalCalendarView
                items={filteredItems}
                currentMonth={currentMonth}
                selectedDate={selectedDate}
                onDateSelect={handleDateSelect}
                onMonthChange={handleMonthChange}
                onItemClick={handleEditItem}
              />
            </div>
            {dateDetailPanel}
          </div>
        )}

        {/* Settings drawer */}
        <Drawer
          title="Calendar Settings"
          open={settingsOpen}
          onClose={() => {
            setSettingsOpen(false);
            fetchItems();
          }}
          width={400}
        >
          <CalendarFeedsPanel />
          <Divider />
          <CalendarExportPanel layers={layers} />
        </Drawer>

        {/* Item create/edit modal */}
        <CalendarItemModal
          open={itemModalOpen}
          item={editingItem}
          layers={layers.filter((l) => l.layerType === 'USER')}
          defaultDate={selectedDate ?? dayjs().format('YYYY-MM-DD')}
          onSave={handleSaveItem}
          onDelete={editingItem ? () => confirmDeleteItem(editingItem) : undefined}
          onCancel={() => {
            setItemModalOpen(false);
            setEditingItem(null);
          }}
        />
      </div>
    </FeatureGate>
  );
}
