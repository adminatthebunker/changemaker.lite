import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Modal, Typography, Grid, Spin, theme, type GlobalToken } from 'antd';
import {
  SearchOutlined,
  DashboardOutlined,
  SendOutlined,
  IdcardOutlined,
  MailOutlined,
  MessageOutlined,
  EnvironmentOutlined,
  TeamOutlined,
  SettingOutlined,
  CalendarOutlined,
  ScheduleOutlined,
  FileTextOutlined,
  BookOutlined,
  GlobalOutlined,
  CodeOutlined,
  DatabaseOutlined,
  ApiOutlined,
  BranchesOutlined,
  CloudServerOutlined,
  QrcodeOutlined,
  PlaySquareOutlined,
  FolderOutlined,
  HistoryOutlined,
  LineChartOutlined,
  BarChartOutlined,
  EditOutlined,
  OrderedListOutlined,
  DollarOutlined,
  ShoppingOutlined,
  HeartOutlined,
  CrownOutlined,
  PictureOutlined,
  LockOutlined,
  PhoneOutlined,
  TagOutlined,
  ThunderboltOutlined,
  UserOutlined,
  FileMarkdownOutlined,
  ContactsOutlined,
  ScissorOutlined,
} from '@ant-design/icons';
import { useCommandPaletteStore } from '@/stores/command-palette.store';
import { useAuthStore } from '@/stores/auth.store';
import { useCommandIndex } from './useCommandIndex';
import { useEntitySearch } from './useEntitySearch';
import type { CommandItem, EntityResult, CommandCategory } from './types';

const { Text } = Typography;
const { useBreakpoint } = Grid;

/** Map icon string IDs to Ant Design components */
const ICON_MAP: Record<string, React.ReactNode> = {
  DashboardOutlined: <DashboardOutlined />,
  SendOutlined: <SendOutlined />,
  IdcardOutlined: <IdcardOutlined />,
  MailOutlined: <MailOutlined />,
  MessageOutlined: <MessageOutlined />,
  EnvironmentOutlined: <EnvironmentOutlined />,
  TeamOutlined: <TeamOutlined />,
  SettingOutlined: <SettingOutlined />,
  CalendarOutlined: <CalendarOutlined />,
  ScheduleOutlined: <ScheduleOutlined />,
  FileTextOutlined: <FileTextOutlined />,
  BookOutlined: <BookOutlined />,
  GlobalOutlined: <GlobalOutlined />,
  CodeOutlined: <CodeOutlined />,
  DatabaseOutlined: <DatabaseOutlined />,
  ApiOutlined: <ApiOutlined />,
  BranchesOutlined: <BranchesOutlined />,
  CloudServerOutlined: <CloudServerOutlined />,
  QrcodeOutlined: <QrcodeOutlined />,
  PlaySquareOutlined: <PlaySquareOutlined />,
  FolderOutlined: <FolderOutlined />,
  HistoryOutlined: <HistoryOutlined />,
  LineChartOutlined: <LineChartOutlined />,
  BarChartOutlined: <BarChartOutlined />,
  EditOutlined: <EditOutlined />,
  OrderedListOutlined: <OrderedListOutlined />,
  DollarOutlined: <DollarOutlined />,
  ShoppingOutlined: <ShoppingOutlined />,
  HeartOutlined: <HeartOutlined />,
  CrownOutlined: <CrownOutlined />,
  PictureOutlined: <PictureOutlined />,
  LockOutlined: <LockOutlined />,
  PhoneOutlined: <PhoneOutlined />,
  TagOutlined: <TagOutlined />,
  FileMarkdownOutlined: <FileMarkdownOutlined />,
  UserOutlined: <UserOutlined />,
  ContactsOutlined: <ContactsOutlined />,
  ScissorOutlined: <ScissorOutlined />,
};

const CATEGORY_LABELS: Record<CommandCategory, string> = {
  navigation: 'Pages',
  settings: 'Settings',
  action: 'Actions',
};

/** A unified item type for the flattened result list */
type FlatItem =
  | { type: 'command'; item: CommandItem }
  | { type: 'entity'; item: EntityResult };

export default function CommandPalette() {
  const { isOpen, close, recentItems, addRecent } = useCommandPaletteStore();
  const { isAuthenticated } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const { token } = theme.useToken();
  const screens = useBreakpoint();
  const isMobile = !screens.md;

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const { search, allItems } = useCommandIndex();
  const { results: entityResults, loading: entityLoading } = useEntitySearch(query);

  // Only render inside admin panel
  const isAdminRoute = location.pathname.startsWith('/app');
  const shouldRender = isAuthenticated && isAdminRoute;

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    if (!shouldRender) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        useCommandPaletteStore.getState().toggle();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [shouldRender]);

  // Reset state when opening
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [isOpen]);

  // Focus input after modal open animation completes
  const handleAfterOpenChange = useCallback((open: boolean) => {
    if (open) {
      inputRef.current?.focus();
    }
  }, []);

  // Build command results from search
  const commandResults = useMemo(() => {
    if (!query) return [];
    return search(query);
  }, [query, search]);

  // Build recent items list (when no query)
  const recentCommandItems = useMemo(() => {
    if (query) return [];
    return recentItems
      .map((id) => allItems.find((item) => item.id === id))
      .filter((item): item is CommandItem => !!item);
  }, [query, recentItems, allItems]);

  // Flatten all results into a single list for keyboard navigation
  const flatList = useMemo((): FlatItem[] => {
    const items: FlatItem[] = [];
    if (!query) {
      // Show recents
      for (const item of recentCommandItems) {
        items.push({ type: 'command', item });
      }
    } else {
      // Show search results
      for (const item of commandResults) {
        items.push({ type: 'command', item });
      }
      for (const item of entityResults) {
        items.push({ type: 'entity', item });
      }
    }
    return items;
  }, [query, recentCommandItems, commandResults, entityResults]);

  // Clamp selected index
  useEffect(() => {
    setSelectedIndex((prev) => Math.min(prev, Math.max(0, flatList.length - 1)));
  }, [flatList.length]);

  // Scroll selected item into view
  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-index="${selectedIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const handleSelect = useCallback(
    (flatItem: FlatItem) => {
      if (flatItem.type === 'command') {
        const cmd = flatItem.item;
        addRecent(cmd.id);
        navigate(cmd.path, { state: cmd.navigationState });
      } else {
        navigate(flatItem.item.path, { state: flatItem.item.navigationState });
      }
      close();
    },
    [navigate, close, addRecent],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, flatList.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (flatList[selectedIndex]) {
          handleSelect(flatList[selectedIndex]);
        }
      }
    },
    [flatList, selectedIndex, handleSelect],
  );

  // Group commands by category for display
  // NOTE: These hooks must stay above the early return to satisfy Rules of Hooks
  const groupedCommands = useMemo(() => {
    const items = query ? commandResults : recentCommandItems;
    const groups = new Map<string, CommandItem[]>();
    for (const item of items) {
      const key = query ? item.category : 'recent';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    return groups;
  }, [query, commandResults, recentCommandItems]);

  // Group entities by type
  const groupedEntities = useMemo(() => {
    const groups = new Map<string, EntityResult[]>();
    for (const item of entityResults) {
      if (!groups.has(item.entityType)) groups.set(item.entityType, []);
      groups.get(item.entityType)!.push(item);
    }
    return groups;
  }, [entityResults]);

  if (!shouldRender) return null;

  // Get flat index for a given item
  let flatIndex = 0;

  const isMac = navigator.platform?.toLowerCase().includes('mac');

  return (
    <Modal
      open={isOpen}
      onCancel={close}
      afterOpenChange={handleAfterOpenChange}
      footer={null}
      closable={false}
      width={isMobile ? '100%' : 560}
      centered
      destroyOnClose
      styles={{
        content: {
          padding: 0,
          overflow: 'hidden',
          background: token.colorBgElevated,
          borderRadius: token.borderRadiusLG,
        },
        mask: { backdropFilter: 'blur(4px)' },
      }}
    >
      <div onKeyDown={handleKeyDown}>
        {/* Search input */}
        <div
          style={{
            padding: '12px 16px',
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <SearchOutlined style={{ color: token.colorTextSecondary, fontSize: 16 }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search pages, settings, data..."
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: token.colorText,
              fontSize: 15,
            }}
            autoFocus
          />
          {entityLoading && <Spin size="small" />}
        </div>

        {/* Results list — fixed height keeps search bar anchored */}
        <div
          ref={listRef}
          style={{
            height: 400,
            overflowY: 'auto',
            padding: '4px 0',
          }}
        >
          {/* Command groups */}
          {Array.from(groupedCommands.entries()).map(([groupKey, items]) => (
            <div key={groupKey}>
              <div
                style={{
                  padding: '8px 16px 4px',
                  fontSize: 11,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: token.colorTextSecondary,
                }}
              >
                {groupKey === 'recent'
                  ? 'Recent'
                  : CATEGORY_LABELS[groupKey as CommandCategory] ?? groupKey}
                <Text
                  type="secondary"
                  style={{ float: 'right', fontSize: 11, fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}
                >
                  {items.length} {items.length === 1 ? 'result' : 'results'}
                </Text>
              </div>
              {items.map((item) => {
                const idx = flatIndex++;
                return (
                  <ResultRow
                    key={item.id}
                    index={idx}
                    selected={idx === selectedIndex}
                    icon={ICON_MAP[item.icon ?? ''] ?? <SearchOutlined />}
                    title={item.title}
                    badge={item.category === 'action' ? <ThunderboltOutlined style={{ fontSize: 10, color: token.colorWarning }} /> : null}
                    subtitle={item.group}
                    token={token}
                    onSelect={() => handleSelect({ type: 'command', item })}
                    onHover={() => setSelectedIndex(idx)}
                  />
                );
              })}
            </div>
          ))}

          {/* Entity groups */}
          {query &&
            Array.from(groupedEntities.entries()).map(([entityType, items]) => (
              <div key={entityType}>
                <div
                  style={{
                    padding: '8px 16px 4px',
                    fontSize: 11,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: token.colorTextSecondary,
                  }}
                >
                  {entityType}s
                  <Text
                    type="secondary"
                    style={{ float: 'right', fontSize: 11, fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}
                  >
                    {items.length} {items.length === 1 ? 'result' : 'results'}
                  </Text>
                </div>
                {items.map((item) => {
                  const idx = flatIndex++;
                  return (
                    <ResultRow
                      key={item.id}
                      index={idx}
                      selected={idx === selectedIndex}
                      icon={ICON_MAP[item.icon ?? ''] ?? <SearchOutlined />}
                      title={item.title}
                      subtitle={item.subtitle || item.entityType}
                      token={token}
                      onSelect={() => handleSelect({ type: 'entity', item })}
                      onHover={() => setSelectedIndex(idx)}
                    />
                  );
                })}
              </div>
            ))}

          {/* Empty state */}
          {flatList.length === 0 && !entityLoading && query && (
            <div style={{ padding: '24px 16px', textAlign: 'center' }}>
              <Text type="secondary">No results for "{query}"</Text>
            </div>
          )}

          {/* No query, no recents */}
          {flatList.length === 0 && !query && (
            <div style={{ padding: '24px 16px', textAlign: 'center' }}>
              <Text type="secondary">Type to search pages, settings, and data</Text>
            </div>
          )}
        </div>

        {/* Footer hints */}
        <div
          style={{
            padding: '6px 16px',
            borderTop: `1px solid ${token.colorBorderSecondary}`,
            display: 'flex',
            gap: 16,
            fontSize: 12,
            color: token.colorTextTertiary,
          }}
        >
          <span><kbd style={kbdStyle(token)}>↑↓</kbd> navigate</span>
          <span><kbd style={kbdStyle(token)}>↵</kbd> open</span>
          <span><kbd style={kbdStyle(token)}>esc</kbd> close</span>
          <span style={{ marginLeft: 'auto' }}>
            <kbd style={kbdStyle(token)}>{isMac ? '⌘' : 'Ctrl'}</kbd>+<kbd style={kbdStyle(token)}>K</kbd>
          </span>
        </div>
      </div>
    </Modal>
  );
}

function kbdStyle(token: GlobalToken): React.CSSProperties {
  return {
    display: 'inline-block',
    padding: '0 4px',
    fontSize: 11,
    lineHeight: '18px',
    borderRadius: 3,
    border: `1px solid ${token.colorBorderSecondary}`,
    background: token.colorBgContainer,
  };
}

/** Single result row */
function ResultRow({
  index,
  selected,
  icon,
  title,
  subtitle,
  badge,
  token,
  onSelect,
  onHover,
}: {
  index: number;
  selected: boolean;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  token: GlobalToken;
  onSelect: () => void;
  onHover: () => void;
}) {
  return (
    <div
      data-index={index}
      onClick={onSelect}
      onMouseEnter={onHover}
      style={{
        padding: '8px 16px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        cursor: 'pointer',
        background: selected ? token.colorPrimaryBg : 'transparent',
        borderRadius: 4,
        margin: '0 4px',
        transition: 'background 0.1s',
      }}
    >
      <span style={{ fontSize: 16, color: token.colorTextSecondary, flexShrink: 0, width: 20, textAlign: 'center' }}>
        {icon}
      </span>
      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: token.colorText, fontSize: 14 }}>
        {title}
      </span>
      {badge}
      {subtitle && (
        <Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
          {subtitle}
        </Text>
      )}
    </div>
  );
}
