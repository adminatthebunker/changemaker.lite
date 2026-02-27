import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Input,
  Switch,
  Button,
  Alert,
  Space,
  Tag,
  Modal,
  Tooltip,
  message,
  Spin,
  Form,
} from 'antd';
import {
  SaveOutlined,
  HomeOutlined,
  EnvironmentOutlined,
  CalendarOutlined,
  ScheduleOutlined,
  PlayCircleOutlined,
  HeartOutlined,
  DollarOutlined,
  ShoppingOutlined,
  LinkOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  DeleteOutlined,
  PlusOutlined,
  GlobalOutlined,
  BookOutlined,
  SendOutlined,
} from '@ant-design/icons';
import { useSettingsStore } from '@/stores/settings.store';
import type { AppOutletContext } from '@/components/AppLayout';
import type { NavItem } from '@/types/api';

const NAV_ICON_MAP: Record<string, React.ReactNode> = {
  HomeOutlined: <HomeOutlined />,
  SendOutlined: <SendOutlined />,
  EnvironmentOutlined: <EnvironmentOutlined />,
  CalendarOutlined: <CalendarOutlined />,
  ScheduleOutlined: <ScheduleOutlined />,
  PlayCircleOutlined: <PlayCircleOutlined />,
  HeartOutlined: <HeartOutlined />,
  DollarOutlined: <DollarOutlined />,
  ShoppingOutlined: <ShoppingOutlined />,
  LinkOutlined: <LinkOutlined />,
  GlobalOutlined: <GlobalOutlined />,
  BookOutlined: <BookOutlined />,
};

const DEFAULT_NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', path: '/', icon: 'HomeOutlined', enabled: true, order: 0, type: 'builtin', external: true },
  { id: 'campaigns', label: 'Campaigns', path: '/campaigns', icon: 'SendOutlined', enabled: true, order: 1, type: 'builtin', featureFlag: 'enableInfluence' },
  { id: 'map', label: 'Map', path: '/map', icon: 'EnvironmentOutlined', enabled: true, order: 2, type: 'builtin', featureFlag: 'enableMap' },
  { id: 'shifts', label: 'Shifts', path: '/shifts', icon: 'ScheduleOutlined', enabled: true, order: 3, type: 'builtin', featureFlag: 'enableMap' },
  { id: 'events', label: 'Events', path: '/events', icon: 'CalendarOutlined', enabled: true, order: 4, type: 'builtin', featureFlag: 'enableEvents', external: true },
  { id: 'gallery', label: 'Gallery', path: '/gallery', icon: 'PlayCircleOutlined', enabled: true, order: 5, type: 'builtin', featureFlag: 'enableMediaFeatures' },
  { id: 'pricing', label: 'Pricing', path: '/pricing', icon: 'DollarOutlined', enabled: true, order: 6, type: 'builtin', featureFlag: 'enablePayments' },
  { id: 'shop', label: 'Shop', path: '/shop', icon: 'ShoppingOutlined', enabled: true, order: 7, type: 'builtin', featureFlag: 'enablePayments' },
  { id: 'donate', label: 'Donate', path: '/donate', icon: 'HeartOutlined', enabled: true, order: 8, type: 'builtin', featureFlag: 'enablePayments' },
  { id: 'landing', label: 'Website', path: '$landing', icon: 'GlobalOutlined', enabled: false, order: 9, type: 'builtin', external: true },
  { id: 'docs', label: 'Docs', path: '$docs', icon: 'BookOutlined', enabled: false, order: 10, type: 'builtin', external: true },
];

export default function NavigationSettingsPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { settings, loading, fetchAdminSettings, updateSettings } = useSettingsStore();

  const [navItems, setNavItems] = useState<NavItem[]>(DEFAULT_NAV_ITEMS);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [customLinkModalOpen, setCustomLinkModalOpen] = useState(false);
  const [customLinkLabel, setCustomLinkLabel] = useState('');
  const [customLinkPath, setCustomLinkPath] = useState('');

  useEffect(() => {
    setPageHeader({ title: 'Navigation' });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  useEffect(() => {
    fetchAdminSettings();
  }, [fetchAdminSettings]);

  useEffect(() => {
    if (settings?.navConfig?.items) {
      // Merge missing builtin defaults and sync icons so code-level changes propagate
      const stored = settings.navConfig.items;
      const defaultMap = new Map(DEFAULT_NAV_ITEMS.filter(d => d.type === 'builtin').map(d => [d.id, d]));
      const synced = stored.map((item: NavItem) => {
        const def = defaultMap.get(item.id);
        return (def && item.type === 'builtin') ? { ...item, icon: def.icon } : item;
      });
      const ids = new Set(synced.map((i: NavItem) => i.id));
      const missing = DEFAULT_NAV_ITEMS.filter(d => d.type === 'builtin' && !ids.has(d.id));
      setNavItems(missing.length > 0 ? [...synced, ...missing] : synced);
    }
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateSettings({ navConfig: { items: navItems } });
      setDirty(false);
      message.success('Navigation saved');
    } catch {
      message.error('Failed to save navigation');
    } finally {
      setSaving(false);
    }
  };

  const toggleNavItem = (itemId: string, enabled: boolean) => {
    setNavItems(prev => prev.map(item => item.id === itemId ? { ...item, enabled } : item));
    setDirty(true);
  };

  const moveNavItem = (itemId: string, direction: 'up' | 'down') => {
    setNavItems(prev => {
      const items = [...prev].sort((a, b) => a.order - b.order);
      const idx = items.findIndex(i => i.id === itemId);
      if (idx < 0) return prev;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= items.length) return prev;
      const tempOrder = items[idx]!.order;
      items[idx] = { ...items[idx]!, order: items[swapIdx]!.order };
      items[swapIdx] = { ...items[swapIdx]!, order: tempOrder };
      items.sort((a, b) => a.order - b.order);
      return items;
    });
    setDirty(true);
  };

  const updateNavItemField = (itemId: string, field: 'label' | 'path', value: string) => {
    setNavItems(prev => prev.map(item => item.id === itemId ? { ...item, [field]: value } : item));
    setDirty(true);
  };

  const deleteNavItem = (itemId: string) => {
    setNavItems(prev => prev.filter(item => item.id !== itemId));
    setDirty(true);
  };

  const addCustomNavLink = () => {
    if (!customLinkLabel.trim() || !customLinkPath.trim()) return;
    const maxOrder = navItems.reduce((max, item) => Math.max(max, item.order), -1);
    setNavItems(prev => [...prev, {
      id: `custom-${Date.now()}`,
      label: customLinkLabel.trim(),
      path: customLinkPath.trim(),
      icon: 'LinkOutlined',
      enabled: true,
      order: maxOrder + 1,
      type: 'custom',
      external: customLinkPath.trim().startsWith('http'),
    }]);
    setCustomLinkLabel('');
    setCustomLinkPath('');
    setCustomLinkModalOpen(false);
    setDirty(true);
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 700 }}>
      <Alert
        type="info"
        message="Configure the navigation bar shown on all public pages, the admin header, Gancio events page, and MkDocs site."
        showIcon
        style={{ marginBottom: 24 }}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
        {[...navItems].sort((a, b) => a.order - b.order).map((item, idx) => {
          const sorted = [...navItems].sort((a, b) => a.order - b.order);
          return (
            <div
              key={item.id}
              style={{
                display: 'grid',
                gridTemplateColumns: '40px 32px 1fr 1.5fr auto 90px',
                gap: 8,
                alignItems: 'center',
                padding: '8px 12px',
                background: item.enabled ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.01)',
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.08)',
                opacity: item.enabled ? 1 : 0.5,
              }}
            >
              <Switch
                size="small"
                checked={item.enabled}
                onChange={(checked) => toggleNavItem(item.id, checked)}
              />
              <span style={{ fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {NAV_ICON_MAP[item.icon] || <LinkOutlined />}
              </span>
              <Input
                size="small"
                value={item.label}
                onChange={(e) => updateNavItemField(item.id, 'label', e.target.value)}
              />
              <Tooltip title={item.path.startsWith('$') ? 'Auto-resolved based on environment' : undefined}>
                <Input
                  size="small"
                  value={item.path}
                  onChange={(e) => updateNavItemField(item.id, 'path', e.target.value)}
                  disabled={item.path.startsWith('$')}
                  style={{ fontFamily: 'monospace', fontSize: 12 }}
                />
              </Tooltip>
              <Space size={2}>
                <Tooltip title="Move up">
                  <Button
                    type="text"
                    size="small"
                    icon={<ArrowUpOutlined />}
                    onClick={() => moveNavItem(item.id, 'up')}
                    disabled={idx === 0}
                    style={{ width: 24, height: 24 }}
                  />
                </Tooltip>
                <Tooltip title="Move down">
                  <Button
                    type="text"
                    size="small"
                    icon={<ArrowDownOutlined />}
                    onClick={() => moveNavItem(item.id, 'down')}
                    disabled={idx === sorted.length - 1}
                    style={{ width: 24, height: 24 }}
                  />
                </Tooltip>
                {item.type === 'custom' && (
                  <Tooltip title="Delete">
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => deleteNavItem(item.id)}
                      style={{ width: 24, height: 24 }}
                    />
                  </Tooltip>
                )}
              </Space>
              <div style={{ textAlign: 'right' }}>
                {item.featureFlag ? (
                  <Tooltip title={`Controlled by ${item.featureFlag}`}>
                    <Tag color="cyan" style={{ margin: 0, fontSize: 10 }}>
                      {item.featureFlag.replace('enable', '')}
                    </Tag>
                  </Tooltip>
                ) : (
                  <Tag color={item.type === 'builtin' ? 'blue' : 'purple'} style={{ margin: 0, fontSize: 10 }}>
                    {item.type}
                  </Tag>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Space>
        <Button
          icon={<PlusOutlined />}
          onClick={() => setCustomLinkModalOpen(true)}
        >
          Add Custom Link
        </Button>
      </Space>

      <div style={{ marginTop: 24 }}>
        <Button type="primary" icon={<SaveOutlined />} size="large" onClick={handleSave} loading={saving} disabled={!dirty}>
          Save Navigation
        </Button>
      </div>

      <Modal
        title="Add Custom Link"
        open={customLinkModalOpen}
        onOk={addCustomNavLink}
        onCancel={() => setCustomLinkModalOpen(false)}
        okText="Add"
        okButtonProps={{ disabled: !customLinkLabel.trim() || !customLinkPath.trim() }}
        destroyOnHidden
      >
        <Form layout="vertical" size="small">
          <Form.Item label="Label" required>
            <Input
              value={customLinkLabel}
              onChange={(e) => setCustomLinkLabel(e.target.value)}
              placeholder="e.g. Blog"
              autoFocus
            />
          </Form.Item>
          <Form.Item label="Path or URL" required>
            <Input
              value={customLinkPath}
              onChange={(e) => setCustomLinkPath(e.target.value)}
              placeholder="e.g. /blog or https://example.com"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
