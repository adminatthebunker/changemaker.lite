import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  Row, Col, Card, Statistic, Typography, Tag, Badge, Button,
  Progress, Space, Tooltip, Spin, Grid, Flex, Segmented,
} from 'antd';
import {
  TeamOutlined,
  SendOutlined,
  EnvironmentOutlined,
  MailOutlined,
  VideoCameraOutlined,
  CalendarOutlined,
  ReloadOutlined,
  PlusOutlined,
  UploadOutlined,
  FileTextOutlined,
  ScissorOutlined,
  CompassOutlined,
  RocketOutlined,
  CloudServerOutlined,
  DatabaseOutlined,
  BranchesOutlined,
  QrcodeOutlined,
  BarChartOutlined,
  GlobalOutlined,
  CodeOutlined,
  BookOutlined,
  DesktopOutlined,
  HddOutlined,
  DashboardOutlined,
  ContainerOutlined,
  ApiOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  MinusCircleFilled,
  IdcardOutlined,
  HomeOutlined,
} from '@ant-design/icons';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip as RechartsTooltip,
  ResponsiveContainer, Cell,
} from 'recharts';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { useSettingsStore } from '@/stores/settings.store';
import { hasAnyRole } from '@/utils/roles';
import SystemGauges from '@/components/dashboard/SystemGauges';
import MiniDonutChart from '@/components/dashboard/MiniDonutChart';
import RequestTrafficChart from '@/components/dashboard/RequestTrafficChart';
import LatencyBandsChart from '@/components/dashboard/LatencyBandsChart';
import ContainerPopover from '@/components/dashboard/ContainerPopover';
import ContainerMemoryChart from '@/components/dashboard/ContainerMemoryChart';
import { buildServiceUrl } from '@/lib/service-url';
import type {
  DashboardSummary, QueueStats, ServicesStatus, ServicesConfig,
  SystemInfo, ContainerInfo, WeatherData, ApiMetrics,
  TimeSeriesResult, ContainerResource, ContainerResourcesResponse,
  AppOutletContext,
} from '@/types/api';

const { Text, Title } = Typography;

// --- Pulse animation CSS (injected once) ---
const PULSE_STYLE_ID = 'dashboard-pulse-css';
if (typeof document !== 'undefined' && !document.getElementById(PULSE_STYLE_ID)) {
  const style = document.createElement('style');
  style.id = PULSE_STYLE_ID;
  style.textContent = `
    @keyframes dashboard-pulse {
      0% { box-shadow: 0 0 0 0 rgba(82,196,26,0.5); }
      70% { box-shadow: 0 0 0 6px rgba(82,196,26,0); }
      100% { box-shadow: 0 0 0 0 rgba(82,196,26,0); }
    }
    .svc-badge-online .ant-badge-status-dot {
      animation: dashboard-pulse 2s infinite;
    }
  `;
  document.head.appendChild(style);
}

const ROLE_COLORS: Record<string, string> = {
  SUPER_ADMIN: 'red',
  INFLUENCE_ADMIN: 'blue',
  MAP_ADMIN: 'green',
  USER: 'default',
  TEMP: 'orange',
};

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  INFLUENCE_ADMIN: 'Influence',
  MAP_ADMIN: 'Map',
  USER: 'User',
  TEMP: 'Temp',
};

interface HealthStatus {
  status: string;
  checks: { database: string; redis: string };
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function getWeatherIcon(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? '\u2600\uFE0F' : '\uD83C\uDF19';      // sun / moon
  if (code <= 2) return isDay ? '\u26C5' : '\uD83C\uDF19';              // partly cloudy / moon
  if (code === 3) return '\u2601\uFE0F';                                 // overcast
  if (code <= 48) return '\uD83C\uDF2B\uFE0F';                          // fog
  if (code <= 57) return '\uD83C\uDF27\uFE0F';                          // drizzle
  if (code <= 67) return '\uD83C\uDF27\uFE0F';                          // rain
  if (code <= 77) return '\u2744\uFE0F';                                 // snow
  if (code <= 82) return '\uD83C\uDF26\uFE0F';                          // rain showers
  if (code <= 86) return '\uD83C\uDF28\uFE0F';                          // snow showers
  return '\u26C8\uFE0F';                                                 // thunderstorm
}

/** Container tile background gradient based on status */
function containerTileBg(running: boolean, status: string): { bg: string; border: string } {
  if (running) return {
    bg: 'linear-gradient(135deg, rgba(82,196,26,0.08) 0%, rgba(82,196,26,0.02) 100%)',
    border: 'rgba(82,196,26,0.25)',
  };
  if (status === 'not_found') return {
    bg: 'linear-gradient(135deg, rgba(153,153,153,0.08) 0%, rgba(153,153,153,0.02) 100%)',
    border: 'rgba(153,153,153,0.25)',
  };
  return {
    bg: 'linear-gradient(135deg, rgba(255,77,79,0.10) 0%, rgba(255,77,79,0.03) 100%)',
    border: 'rgba(255,77,79,0.3)',
  };
}

/** Status code color for donut and bar charts */
function statusColor(code: string): string {
  if (code.startsWith('2')) return '#52c41a';
  if (code.startsWith('3')) return '#1890ff';
  if (code.startsWith('4')) return '#faad14';
  return '#ff4d4f';
}

const TIME_SERIES_METRICS = 'request_rate_2xx,request_rate_4xx,request_rate_5xx,latency_p50,latency_p95,latency_p99,cpu_usage,memory_usage';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { user } = useAuthStore();
  const { settings } = useSettingsStore();
  const screens = Grid.useBreakpoint();
  const isSuperAdmin = hasAnyRole(user, ['SUPER_ADMIN']);

  useEffect(() => {
    setPageHeader({ title: 'Dashboard' });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [queue, setQueue] = useState<QueueStats | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [services, setServices] = useState<ServicesStatus | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [containers, setContainers] = useState<ContainerInfo[] | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [apiMetrics, setApiMetrics] = useState<ApiMetrics | null>(null);
  const [timeSeries, setTimeSeries] = useState<TimeSeriesResult | null>(null);
  const [containerResources, setContainerResources] = useState<ContainerResource[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [activeView, setActiveView] = useState<'dashboard' | 'homepage'>('dashboard');
  const [homepageUrl, setHomepageUrl] = useState<string | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(() =>
    localStorage.getItem('cml-onboarding-dismissed') === 'true'
  );
  const intervalRef = useRef<ReturnType<typeof setInterval>>(undefined);

  const fetchData = useCallback(async () => {
    const promises: Promise<void>[] = [
      api.get<DashboardSummary>('/dashboard/summary').then(({ data }) => setSummary(data)).catch(() => {}),
      api.get<QueueStats>('/email-queue/stats').then(({ data }) => setQueue(data)).catch(() => {}),
      api.get<HealthStatus>('/health').then(({ data }) => setHealth(data)).catch(() => {}),
      api.get<WeatherData>('/dashboard/weather').then(({ data }) => {
        if ('error' in data) setWeather(null);
        else setWeather(data);
      }).catch(() => {}),
    ];
    if (isSuperAdmin) {
      promises.push(
        api.get<ServicesStatus>('/services/status').then(({ data }) => setServices(data)).catch(() => {}),
        api.get<ServicesConfig>('/services/config').then(({ data }) => {
          setHomepageUrl(buildServiceUrl(data.homepageSubdomain, data.domain, data.homepagePort));
        }).catch(() => {}),
        api.get<SystemInfo>('/dashboard/system').then(({ data }) => setSystemInfo(data)).catch(() => {}),
        api.get<ContainerInfo[]>('/dashboard/containers').then(({ data }) => setContainers(data)).catch(() => {}),
        api.get<ApiMetrics>('/dashboard/api-metrics').then(({ data }) => {
          if ('error' in data) setApiMetrics(null);
          else setApiMetrics(data);
        }).catch(() => {}),
        api.get<TimeSeriesResult>('/dashboard/time-series', {
          params: { metrics: TIME_SERIES_METRICS, range: '1h', step: '5m' },
        }).then(({ data }) => setTimeSeries(data)).catch(() => {}),
        api.get<ContainerResourcesResponse>('/dashboard/container-resources').then(({ data }) => {
          setContainerResources(data.containers || []);
        }).catch(() => {}),
      );
    }
    await Promise.allSettled(promises);
    setLastRefresh(new Date());
    setLoading(false);
  }, [isSuperAdmin]);

  useEffect(() => {
    fetchData();
    intervalRef.current = setInterval(fetchData, 60_000);
    return () => clearInterval(intervalRef.current);
  }, [fetchData]);

  const handleRefresh = () => {
    setLoading(true);
    fetchData();
  };

  const showInfluence = settings?.enableInfluence !== false;
  const showMap = settings?.enableMap !== false;
  const showMedia = settings?.enableMediaFeatures !== false;

  const geocodePct = summary && summary.locations.total > 0
    ? Math.round((summary.locations.geocoded / summary.locations.total) * 100) : 0;

  // Build container resource map for popovers
  const containerResourceMap = useMemo(() => {
    const map = new Map<string, ContainerResource>();
    if (containerResources) {
      for (const cr of containerResources) map.set(cr.name, cr);
    }
    return map;
  }, [containerResources]);

  // Campaign status donut data
  const campaignDonutData = useMemo(() => {
    if (!summary) return [];
    return [
      { name: 'Active', value: summary.campaigns.active, color: '#52c41a' },
      { name: 'Draft', value: summary.campaigns.draft, color: '#1890ff' },
      { name: 'Paused', value: summary.campaigns.paused, color: '#faad14' },
      { name: 'Archived', value: summary.campaigns.archived, color: '#999' },
    ];
  }, [summary]);

  // Status code donut data
  const statusDonutData = useMemo(() => {
    if (!apiMetrics?.statusBreakdown?.length) return [];
    return apiMetrics.statusBreakdown.map(s => ({
      name: s.status,
      value: s.count,
      color: statusColor(s.status),
    }));
  }, [apiMetrics]);

  // Top routes horizontal bar chart data
  const routeBarData = useMemo(() => {
    if (!apiMetrics?.topRoutes?.length) return [];
    return apiMetrics.topRoutes.slice(0, 8).map(r => ({
      name: `${r.method} ${r.route}`.slice(0, 30),
      count: r.count,
    }));
  }, [apiMetrics]);

  if (loading && !summary) {
    return <div style={{ textAlign: 'center', padding: 80 }}><Spin size="large" /></div>;
  }

  return (
    <div>
      {/* === Welcome Banner === */}
      <Card
        style={{ marginBottom: 16, background: 'linear-gradient(135deg, #1890ff 0%, #722ed1 100%)', border: 'none' }}
        styles={{ body: { padding: screens.md ? '20px 24px' : '16px' } }}
      >
        <Flex justify="space-between" align="center" wrap="wrap" gap={12}>
          <Flex align="center" gap={16} wrap="wrap">
            <div>
              <Title level={4} style={{ color: '#fff', margin: 0 }}>
                Welcome{user?.name ? `, ${user.name}` : ''}
              </Title>
              <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>
                {lastRefresh && `Updated ${lastRefresh.toLocaleTimeString()}`}
              </Text>
            </div>
            {isSuperAdmin && homepageUrl && (
              <Segmented
                value={activeView}
                onChange={(val) => setActiveView(val as 'dashboard' | 'homepage')}
                options={[
                  { label: 'Dashboard', value: 'dashboard', icon: <DashboardOutlined /> },
                  { label: 'Homepage', value: 'homepage', icon: <HomeOutlined /> },
                ]}
                style={{ background: 'rgba(255,255,255,0.2)', borderRadius: 6 }}
              />
            )}
          </Flex>
          {activeView === 'dashboard' && (
            <Flex gap={6} wrap="wrap" justify="flex-end">
              {showInfluence && (
                <Button size="small" icon={<PlusOutlined />} onClick={() => navigate('/app/campaigns')}>Campaign</Button>
              )}
              {showMap && (
                <Button size="small" icon={<EnvironmentOutlined />} onClick={() => navigate('/app/map')}>Location</Button>
              )}
              {showMedia && (
                <Button size="small" icon={<UploadOutlined />} onClick={() => navigate('/app/media/library')}>Video</Button>
              )}
              <Button size="small" icon={<FileTextOutlined />} onClick={() => navigate('/app/pages')}>Page</Button>
              {isSuperAdmin && (
                <>
                  <Button size="small" icon={<BarChartOutlined />} onClick={() => navigate('/app/observability')}>Monitoring</Button>
                  <Button size="small" icon={<CloudServerOutlined />} onClick={() => navigate('/app/tunnel')}>Tunnel</Button>
                  <Button size="small" icon={<DatabaseOutlined />} onClick={() => navigate('/app/services/nocodb')}>NocoDB</Button>
                  <Button size="small" icon={<BranchesOutlined />} onClick={() => navigate('/app/services/n8n')}>Workflows</Button>
                  <Button size="small" icon={<GlobalOutlined />} onClick={() => navigate('/app/services/gitea')}>Git</Button>
                  <Button size="small" icon={<CodeOutlined />} onClick={() => navigate('/app/code')}>Code</Button>
                  <Button size="small" icon={<BookOutlined />} onClick={() => navigate('/app/docs')}>Docs</Button>
                  <Button size="small" icon={<QrcodeOutlined />} onClick={() => navigate('/app/services/miniqr')}>QR</Button>
                  <Button size="small" icon={<DashboardOutlined />} onClick={() => navigate('/app/map/data-quality')}>Data Quality</Button>
                </>
              )}
              <Button size="small" icon={<ReloadOutlined spin={loading} />} onClick={handleRefresh}>Refresh</Button>
            </Flex>
          )}
          {activeView === 'homepage' && (
            <Button size="small" icon={<ReloadOutlined spin={loading} />} onClick={handleRefresh}>Refresh</Button>
          )}
        </Flex>
      </Card>

      {/* === Homepage iframe view === */}
      {activeView === 'homepage' && homepageUrl && (
        <iframe
          src={homepageUrl}
          style={{
            width: '100%',
            height: 'calc(100vh - 160px)',
            border: 'none',
            borderRadius: 8,
          }}
          title="Homepage Dashboard"
        />
      )}

      {/* === Dashboard view === */}
      {activeView === 'dashboard' && <>

      {/* === Onboarding Checklist === */}
      {!onboardingDismissed && summary && (() => {
        const items = [
          { label: 'Configure organization settings', path: '/app/settings', done: !!(settings?.organizationName && settings.organizationName !== 'Changemaker Lite'), show: true },
          { label: 'Create your first campaign', path: '/app/campaigns', done: (summary.campaigns.total ?? 0) > 0, show: showInfluence },
          { label: 'Import locations', path: '/app/map', done: (summary.locations.total ?? 0) > 0, show: showMap },
          { label: 'Create a volunteer shift', path: '/app/map/shifts', done: (summary.shifts.upcoming ?? 0) > 0, show: showMap },
          { label: 'Upload a video', path: '/app/media/library', done: (summary.videos?.total ?? 0) > 0, show: showMedia },
        ].filter(i => i.show);
        const doneCount = items.filter(i => i.done).length;
        if (doneCount >= items.length) return null;
        return (
          <Card
            size="small"
            style={{ marginBottom: 16 }}
            title={<><RocketOutlined style={{ marginRight: 6 }} />Getting Started</>}
            extra={
              <Space>
                <Tag color="blue">{doneCount}/{items.length} complete</Tag>
                <Button size="small" type="text" onClick={() => { setOnboardingDismissed(true); localStorage.setItem('cml-onboarding-dismissed', 'true'); }}>Dismiss</Button>
              </Space>
            }
          >
            <Space direction="vertical" style={{ width: '100%' }} size={4}>
              {items.map(item => (
                <div
                  key={item.path}
                  onClick={() => !item.done && navigate(item.path)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '6px 8px', borderRadius: 6,
                    cursor: item.done ? 'default' : 'pointer',
                    opacity: item.done ? 0.6 : 1,
                  }}
                >
                  <CheckCircleFilled style={{ color: item.done ? '#52c41a' : 'rgba(255,255,255,0.15)', fontSize: 16 }} />
                  <Text style={{ textDecoration: item.done ? 'line-through' : 'none' }}>{item.label}</Text>
                </div>
              ))}
            </Space>
          </Card>
        );
      })()}

      {/* === Weather + Key Metrics Row === */}
      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        {weather && (
          <Col xs={12} sm={12} lg={4}>
            <Card size="small" style={{ height: '100%', borderTop: '3px solid #1890ff' }} styles={{ body: { padding: '12px 16px' } }}>
              <div style={{ fontSize: 28, lineHeight: 1 }}>{getWeatherIcon(weather.weatherCode, weather.isDay)}</div>
              <Text strong style={{ fontSize: 22 }}>{Math.round(weather.temperature)}{'°C'}</Text>
              <br />
              <Text type="secondary" style={{ fontSize: 11 }}>
                {weather.weatherDescription}
              </Text>
              <br />
              <Text type="secondary" style={{ fontSize: 11 }}>
                {'Feels ' + Math.round(weather.apparentTemperature) + '° · ' + weather.humidity + '% · ' + Math.round(weather.windSpeed) + ' km/h'}
              </Text>
            </Card>
          </Col>
        )}

        <Col xs={12} sm={12} lg={4}>
          <StatCard title="Users" value={summary?.users.total} subtitle={summary ? `${summary.users.active} active` : ''} icon={<TeamOutlined />} color="#1890ff" onClick={() => navigate('/app/users')} />
        </Col>

        {showInfluence && (
          <Col xs={12} sm={12} lg={4}>
            <StatCard title="Campaigns" value={summary?.campaigns.active} subtitle={summary ? `of ${summary.campaigns.total} total` : ''} icon={<SendOutlined />} color="#52c41a" onClick={() => navigate('/app/campaigns')} />
          </Col>
        )}

        {showMap && (
          <Col xs={12} sm={12} lg={4}>
            <StatCard title="Locations" value={summary?.locations.total} subtitle={summary ? `${geocodePct}% geocoded` : ''} icon={<EnvironmentOutlined />} color="#722ed1" onClick={() => navigate('/app/map')} />
          </Col>
        )}

        {showInfluence && (
          <Col xs={12} sm={12} lg={4}>
            <StatCard title="Emails Sent" value={summary?.emails.sent} subtitle={summary?.emails.failed ? `${summary.emails.failed} failed` : '0 failed'} icon={<MailOutlined />} color="#faad14" onClick={() => navigate('/app/email-queue')} />
          </Col>
        )}

        {showMedia && (
          <Col xs={12} sm={12} lg={4}>
            <StatCard title="Videos" value={summary?.videos.published} subtitle={summary ? `of ${summary.videos.total} total` : ''} icon={<VideoCameraOutlined />} color="#13c2c2" onClick={() => navigate('/app/media/library')} />
          </Col>
        )}

        {showMap && (
          <Col xs={12} sm={12} lg={4}>
            <StatCard title="Shifts" value={summary?.shifts.upcoming} subtitle={summary ? `${summary.shifts.open} open` : ''} icon={<CalendarOutlined />} color="#eb2f96" onClick={() => navigate('/app/map/shifts')} />
          </Col>
        )}
      </Row>

      {/* === Module Overview Row === */}
      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        {showInfluence && (
          <Col xs={24} lg={12}>
            <Card
              title={<><SendOutlined style={{ marginRight: 6 }} />Influence</>}
              size="small"
              extra={<Button type="link" size="small" onClick={() => navigate('/app/campaigns')}>View</Button>}
              style={{ height: '100%' }}
            >
              {summary && (
                <Flex gap={12} align="flex-start">
                  <div style={{ flex: 1 }}>
                    <Space direction="vertical" style={{ width: '100%' }} size={4}>
                      <Flex gap={4} wrap="wrap">
                        <Text strong>Campaigns:</Text>
                        <Tag color="green">{summary.campaigns.active} Active</Tag>
                        <Tag>{summary.campaigns.draft} Draft</Tag>
                        {summary.campaigns.paused > 0 && <Tag color="orange">{summary.campaigns.paused} Paused</Tag>}
                      </Flex>
                      <div>
                        <Text strong>Responses: </Text>
                        <Text>{summary.responses.total} total</Text>
                        {summary.responses.pending > 0 && <Tag color="orange" style={{ marginLeft: 6 }}>{summary.responses.pending} pending</Tag>}
                      </div>
                      <div>
                        <Text strong>Queue: </Text>
                        {queue ? (
                          <>
                            <Text>{queue.waiting} waiting, {queue.active} active</Text>
                            {queue.paused && <Tag color="red" style={{ marginLeft: 6 }}>Paused</Tag>}
                          </>
                        ) : <Text type="secondary">unavailable</Text>}
                      </div>
                      {summary.campaignModeration.pendingReview > 0 && (
                        <div>
                          <Button type="link" size="small" style={{ padding: 0 }} onClick={() => navigate('/app/campaign-moderation')}>
                            <Tag color="orange">{summary.campaignModeration.pendingReview} pending review</Tag>
                          </Button>
                        </div>
                      )}
                    </Space>
                  </div>
                  {/* Campaign status donut */}
                  {summary.campaigns.total > 0 && screens.sm && (
                    <div style={{ width: 100, flexShrink: 0 }}>
                      <MiniDonutChart data={campaignDonutData} height={100} innerRadius={24} outerRadius={42} />
                    </div>
                  )}
                </Flex>
              )}
            </Card>
          </Col>
        )}

        {showMap && (
          <Col xs={24} lg={12}>
            <Card
              title={<><CompassOutlined style={{ marginRight: 6 }} />Map & Canvassing</>}
              size="small"
              extra={<Button type="link" size="small" onClick={() => navigate('/app/map')}>View</Button>}
              style={{ height: '100%' }}
            >
              {summary && (
                <Space direction="vertical" style={{ width: '100%' }} size={4}>
                  <Flex align="center" gap={8}>
                    <Text strong>Geocoding:</Text>
                    <Progress percent={geocodePct} size="small" style={{ flex: 1 }} />
                    <Text type="secondary" style={{ fontSize: 12 }}>{summary.locations.geocoded.toLocaleString()}/{summary.locations.total.toLocaleString()}</Text>
                  </Flex>
                  <div>
                    <Text strong>Addresses: </Text>
                    <Text>{summary.locations.addresses.toLocaleString()}</Text>
                    <Text type="secondary" style={{ marginLeft: 8 }}><ScissorOutlined /> {summary.cuts.total} cuts</Text>
                  </div>
                  <div>
                    <Text strong>Canvassing: </Text>
                    <Text>{summary.canvass.totalVisits} visits</Text>
                    {summary.canvass.activeSessions > 0 && <Tag color="green" style={{ marginLeft: 6 }}>{summary.canvass.activeSessions} active</Tag>}
                  </div>
                </Space>
              )}
            </Card>
          </Col>
        )}

        <Col xs={24} lg={12}>
          <Card
            title={<><FileTextOutlined style={{ marginRight: 6 }} />Content</>}
            size="small"
            extra={<Button type="link" size="small" onClick={() => navigate('/app/pages')}>View</Button>}
            style={{ height: '100%' }}
          >
            {summary && (
              <Flex gap={16} wrap="wrap" align="center">
                <div>
                  <Text strong>Pages: </Text>
                  <Text>{summary.pages.published} published</Text>
                  <Text type="secondary"> / {summary.pages.total}</Text>
                </div>
                <div>
                  <Text strong>Templates: </Text>
                  <Text>{summary.emailTemplates.total}</Text>
                </div>
                {showInfluence && (
                  <div>
                    <Text strong>Rep Cache: </Text>
                    <Text>{summary.representatives.totalCached}</Text>
                  </div>
                )}
                {showMedia && (
                  <div>
                    <Text strong>Videos: </Text>
                    <Text>{summary.videos.published} published / {summary.videos.total}</Text>
                  </div>
                )}
              </Flex>
            )}
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            title={<><IdcardOutlined style={{ marginRight: 6 }} />Users</>}
            size="small"
            extra={<Button type="link" size="small" onClick={() => navigate('/app/users')}>Manage</Button>}
            style={{ height: '100%' }}
          >
            {summary && (
              <Flex gap={4} wrap="wrap">
                {Object.entries(summary.users.byRole)
                  .filter(([, count]) => count > 0)
                  .map(([role, count]) => (
                    <Tag key={role} color={ROLE_COLORS[role] || 'default'}>
                      {ROLE_LABELS[role] || role}: {count}
                    </Tag>
                  ))}
                {summary.users.suspended > 0 && <Tag color="volcano">Suspended: {summary.users.suspended}</Tag>}
              </Flex>
            )}
          </Card>
        </Col>
      </Row>

      {/* === System + Docker Section (SUPER_ADMIN only) === */}
      {isSuperAdmin && (
        <>
          {/* === Time-Series Charts (Traffic + Latency) === */}
          {timeSeries && screens.md && (
            <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
              <Col xs={24} lg={12}>
                <Card
                  title={<><BarChartOutlined style={{ marginRight: 6 }} />Request Traffic (1h)</>}
                  size="small"
                  style={{ height: '100%' }}
                >
                  <RequestTrafficChart data={timeSeries} height={200} />
                </Card>
              </Col>
              <Col xs={24} lg={12}>
                <Card
                  title={<><ApiOutlined style={{ marginRight: 6 }} />Latency Percentiles (1h)</>}
                  size="small"
                  style={{ height: '100%' }}
                >
                  <LatencyBandsChart data={timeSeries} height={200} />
                </Card>
              </Col>
            </Row>
          )}

          {/* System Info + Service Health */}
          <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
            {/* Hardware card with circular gauges + mini system chart */}
            <Col xs={24} lg={8}>
              <Card title={<><DesktopOutlined style={{ marginRight: 6 }} />System</>} size="small" style={{ height: '100%' }}>
                {systemInfo ? (
                  <Space direction="vertical" style={{ width: '100%' }} size={8}>
                    {/* Circular gauges */}
                    <SystemGauges systemInfo={systemInfo} />

                    {/* System load mini area chart */}
                    {timeSeries?.cpu_usage?.timestamps?.length ? (
                      <MiniSystemChart timeSeries={timeSeries} />
                    ) : null}

                    {/* Text details */}
                    <div style={{ borderTop: '1px solid rgba(0,0,0,0.06)', paddingTop: 8 }}>
                      <Flex justify="space-between">
                        <Text type="secondary" style={{ fontSize: 11 }}>Host</Text>
                        <Text style={{ fontSize: 11 }}>{systemInfo.hostname}</Text>
                      </Flex>
                      <Flex justify="space-between">
                        <Text type="secondary" style={{ fontSize: 11 }}>CPU</Text>
                        <Text style={{ fontSize: 11 }}>{systemInfo.cpu.cores} cores &middot; Load {systemInfo.cpu.loadAvg[0]}</Text>
                      </Flex>
                      <Flex justify="space-between">
                        <Text type="secondary" style={{ fontSize: 11 }}>Memory</Text>
                        <Text style={{ fontSize: 11 }}>{Math.round(systemInfo.memory.usedMB / 1024 * 10) / 10}/{Math.round(systemInfo.memory.totalMB / 1024)}GB</Text>
                      </Flex>
                      <Flex justify="space-between">
                        <Text type="secondary" style={{ fontSize: 11 }}>Uptime</Text>
                        <Text style={{ fontSize: 11 }}>{formatUptime(systemInfo.uptime)}</Text>
                      </Flex>
                      <Flex justify="space-between">
                        <Text type="secondary" style={{ fontSize: 11 }}>API Process</Text>
                        <Text style={{ fontSize: 11 }}>{systemInfo.process.rssMB}MB RSS &middot; {formatUptime(systemInfo.process.uptimeSeconds)}</Text>
                      </Flex>
                    </div>
                  </Space>
                ) : <Spin size="small" />}
              </Card>
            </Col>

            {/* Infrastructure: service health + docker containers unified */}
            <Col xs={24} lg={16}>
              <Card
                title={<><ContainerOutlined style={{ marginRight: 6 }} />Infrastructure</>}
                size="small"
                style={{ height: '100%' }}
                extra={
                  <Flex gap={8} align="center">
                    {health && (
                      <Tag color={health.status === 'healthy' ? 'green' : 'red'} style={{ marginRight: 0 }}>
                        {health.status === 'healthy' ? 'Core OK' : 'Degraded'}
                      </Tag>
                    )}
                    {containers && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {containers.filter(c => c.running).length}/{containers.length} running
                      </Text>
                    )}
                  </Flex>
                }
              >
                {/* Core services row */}
                <Flex gap={6} wrap="wrap" style={{ marginBottom: 10 }}>
                  <ServiceBadge name="API" online={!!health} icon={<RocketOutlined />} />
                  <ServiceBadge name="Database" online={health?.checks.database === 'ok'} icon={<DatabaseOutlined />} />
                  <ServiceBadge name="Redis" online={health?.checks.redis === 'ok'} icon={<HddOutlined />} />
                  {services && Object.entries(services).map(([key, svc]) => (
                    <ServiceBadge
                      key={key}
                      name={SERVICE_LABELS[key] || key}
                      online={svc.online}
                      icon={SERVICE_ICONS[key] || <CloudServerOutlined />}
                    />
                  ))}
                </Flex>

                {/* Container tiles */}
                {containers ? (
                  <>
                    <Row gutter={[6, 6]}>
                      {containers.map(c => {
                        const tile = containerTileBg(c.running, c.status);
                        return (
                          <Col xs={12} sm={8} md={6} lg={6} xl={4} key={c.name}>
                            <ContainerPopover resource={containerResourceMap.get(c.name)}>
                              <Tooltip title={`${c.name} \u2014 ${c.status}`}>
                                <div style={{
                                  padding: '5px 6px',
                                  borderRadius: 6,
                                  background: tile.bg,
                                  border: `1px solid ${tile.border}`,
                                  textAlign: 'center',
                                  cursor: containerResourceMap.has(c.name) ? 'pointer' : 'default',
                                  transition: 'transform 0.15s',
                                }}
                                onMouseEnter={e => (e.currentTarget.style.transform = 'scale(1.03)')}
                                onMouseLeave={e => (e.currentTarget.style.transform = 'scale(1)')}
                                >
                                  {c.running
                                    ? <CheckCircleFilled style={{ color: '#52c41a', fontSize: 11, marginRight: 3 }} />
                                    : c.status === 'not_found'
                                      ? <MinusCircleFilled style={{ color: '#999', fontSize: 11, marginRight: 3 }} />
                                      : <CloseCircleFilled style={{ color: '#ff4d4f', fontSize: 11, marginRight: 3 }} />
                                  }
                                  <Text style={{ fontSize: 11 }}>{c.label}</Text>
                                </div>
                              </Tooltip>
                            </ContainerPopover>
                          </Col>
                        );
                      })}
                    </Row>
                    {/* Container Memory Bar Chart */}
                    {containerResources && containerResources.length > 0 && screens.md && (
                      <div style={{ marginTop: 10 }}>
                        <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>Container Memory Usage</Text>
                        <ContainerMemoryChart containers={containerResources} height={Math.min(containerResources.filter(c => c.memoryMB > 0).length * 22 + 36, 280)} />
                      </div>
                    )}
                  </>
                ) : <Spin size="small" />}
              </Card>
            </Col>
          </Row>

          {/* API Performance with status code donut + route bar chart */}
          {apiMetrics && (
            <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
              <Col xs={24} lg={12}>
                <Card
                  title={<><ApiOutlined style={{ marginRight: 6 }} />API Performance</>}
                  size="small"
                  style={{ height: '100%' }}
                  extra={
                    <Flex gap={12}>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {apiMetrics.requestRate.toFixed(1)} req/s
                      </Text>
                      <Text type={apiMetrics.errorRate > 5 ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
                        {apiMetrics.errorRate.toFixed(1)}% errors
                      </Text>
                    </Flex>
                  }
                >
                  <Flex gap={12} align="flex-start">
                    <Space direction="vertical" size={4} style={{ flex: 1 }}>
                      <Flex gap={16} wrap="wrap">
                        <Statistic
                          title={<Text style={{ fontSize: 12 }}>Avg Latency</Text>}
                          value={apiMetrics.avgLatencyMs}
                          suffix="ms"
                          valueStyle={{ fontSize: 18, color: apiMetrics.avgLatencyMs > 500 ? '#ff4d4f' : apiMetrics.avgLatencyMs > 200 ? '#faad14' : '#52c41a' }}
                        />
                        <Statistic
                          title={<Text style={{ fontSize: 12 }}>P95 Latency</Text>}
                          value={apiMetrics.p95LatencyMs}
                          suffix="ms"
                          valueStyle={{ fontSize: 18, color: apiMetrics.p95LatencyMs > 1000 ? '#ff4d4f' : apiMetrics.p95LatencyMs > 500 ? '#faad14' : '#52c41a' }}
                        />
                      </Flex>
                      {/* Slow routes */}
                      {apiMetrics.slowRoutes.length > 0 && (
                        <div style={{ marginTop: 4 }}>
                          <Text type="secondary" style={{ fontSize: 11 }}>Slowest Routes (P95)</Text>
                          {apiMetrics.slowRoutes.slice(0, 3).map((r, i) => (
                            <Flex key={i} justify="space-between" style={{ padding: '2px 0' }}>
                              <Text style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '65%' }}>
                                <Tag style={{ fontSize: 9, padding: '0 3px', marginRight: 3 }}>{r.method}</Tag>
                                {r.route}
                              </Text>
                              <Text type="danger" style={{ fontSize: 11 }}>{r.p95Ms.toFixed(0)}ms</Text>
                            </Flex>
                          ))}
                        </div>
                      )}
                    </Space>
                    {/* Status code donut */}
                    {statusDonutData.length > 0 && screens.sm && (
                      <div style={{ width: 110, flexShrink: 0 }}>
                        <MiniDonutChart data={statusDonutData} height={110} innerRadius={26} outerRadius={46} />
                      </div>
                    )}
                  </Flex>
                </Card>
              </Col>

              <Col xs={24} lg={12}>
                <Card
                  title={<><BarChartOutlined style={{ marginRight: 6 }} />Top Routes</>}
                  size="small"
                  style={{ height: '100%' }}
                >
                  {routeBarData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={Math.max(routeBarData.length * 24 + 20, 120)}>
                      <BarChart data={routeBarData} layout="vertical" margin={{ top: 0, right: 16, left: 4, bottom: 0 }}>
                        <XAxis type="number" tick={{ fontSize: 10 }} />
                        <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={120} />
                        <RechartsTooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                        <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                          {routeBarData.map((_, i) => (
                            <Cell key={i} fill={['#1890ff', '#13c2c2', '#722ed1', '#52c41a', '#faad14', '#eb2f96', '#fa8c16', '#2f54eb'][i % 8]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <Text type="secondary">No route data yet</Text>
                  )}
                </Card>
              </Col>
            </Row>
          )}

        </>
      )}

      </>}
    </div>
  );
}

// --- Mini System Load Chart (CPU + Memory over 1h) ---

import { AreaChart, Area, XAxis as AreaXAxis } from 'recharts';

function MiniSystemChart({ timeSeries }: { timeSeries: TimeSeriesResult }) {
  const cpu = timeSeries.cpu_usage;
  const mem = timeSeries.memory_usage;
  if (!cpu?.timestamps?.length) return null;

  const data = cpu.timestamps.map((ts, i) => ({
    t: new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    cpu: Math.round(cpu.values[i] || 0),
    mem: Math.round(mem?.values[i] || 0),
  }));

  return (
    <ResponsiveContainer width="100%" height={70}>
      <AreaChart data={data} margin={{ top: 2, right: 2, left: 2, bottom: 0 }}>
        <AreaXAxis dataKey="t" hide />
        <RechartsTooltip contentStyle={{ fontSize: 11, borderRadius: 6 }} formatter={(v, n) => [`${v}%`, n === 'cpu' ? 'CPU' : 'Memory']} />
        <Area type="monotone" dataKey="cpu" stroke="#1890ff" fill="#1890ff" fillOpacity={0.2} strokeWidth={1.5} />
        <Area type="monotone" dataKey="mem" stroke="#722ed1" fill="#722ed1" fillOpacity={0.15} strokeWidth={1.5} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// --- Stat Card Component ---

function StatCard({ title, value, subtitle, icon, color, onClick }: {
  title: string;
  value?: number | null;
  subtitle: string;
  icon: React.ReactNode;
  color: string;
  onClick: () => void;
}) {
  return (
    <Card
      hoverable
      onClick={onClick}
      size="small"
      style={{ borderTop: `3px solid ${color}`, cursor: 'pointer', height: '100%' }}
      styles={{ body: { padding: '12px 16px' } }}
    >
      <Statistic
        title={<Text style={{ fontSize: 12 }}>{title}</Text>}
        value={value ?? '--'}
        prefix={icon}
        valueStyle={{ color, fontSize: 22 }}
      />
      <Text type="secondary" style={{ fontSize: 11 }}>{subtitle}</Text>
    </Card>
  );
}

// --- Service Badge Component (with pulse animation) ---

const SERVICE_LABELS: Record<string, string> = {
  nocodb: 'NocoDB',
  n8n: 'n8n',
  gitea: 'Gitea',
  mailhog: 'MailHog',
  miniqr: 'Mini QR',
  excalidraw: 'Excalidraw',
  homepage: 'Homepage',
};

const SERVICE_ICONS: Record<string, React.ReactNode> = {
  nocodb: <DatabaseOutlined />,
  n8n: <BranchesOutlined />,
  gitea: <GlobalOutlined />,
  mailhog: <MailOutlined />,
  miniqr: <QrcodeOutlined />,
  excalidraw: <FileTextOutlined />,
  homepage: <HomeOutlined />,
};

function ServiceBadge({ name, online, icon }: {
  name: string;
  online?: boolean;
  icon: React.ReactNode;
}) {
  return (
    <Tooltip title={online ? 'Online' : online === false ? 'Offline' : 'Unknown'}>
      <div style={{ textAlign: 'center', padding: '4px 0' }} className={online ? 'svc-badge-online' : ''}>
        <Badge
          status={online ? 'success' : online === false ? 'error' : 'default'}
          text={
            <span style={{ fontSize: 11 }}>
              {icon} {name}
            </span>
          }
        />
      </div>
    </Tooltip>
  );
}
