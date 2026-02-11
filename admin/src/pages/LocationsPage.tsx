import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Table,
  Button,
  Input,
  Select,
  Tag,
  Space,
  Modal,
  Form,
  Switch,
  Popconfirm,
  message,
  Typography,
  Row,
  Col,
  Card,
  Statistic,
  Progress,
  Radio,
  Upload,
  Drawer,
  InputNumber,
  Tabs,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  SearchOutlined,
  DownloadOutlined,
  UploadOutlined,
  AimOutlined,
  EnvironmentOutlined,
  CheckOutlined,
  SettingOutlined,
  TableOutlined,
} from '@ant-design/icons';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import type { UploadFile } from 'antd/es/upload';
import dayjs from 'dayjs';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { api } from '@/lib/api';
import type { AppOutletContext } from '@/components/AppLayout';
import type {
  Location,
  SupportLevel,
  LocationsListResponse,
  LocationsListParams,
  LocationStats,
  GeocodeResult,
  ReverseGeocodeResult,
  BulkImportResult,
  Cut,
  NarDataset,
  NarDatasetsResponse,
  NarServerImportResult,
  NarImportProgress,
} from '@/types/api';
import { SUPPORT_LEVEL_LABELS, SUPPORT_LEVEL_COLORS } from '@/types/api';
import AdminMapView from '@/components/map/AdminMapView';

const { Text } = Typography;
const { TextArea } = Input;

const supportLevelOptions = [
  { value: 'LEVEL_1', label: 'Level 1 - Strong Support' },
  { value: 'LEVEL_2', label: 'Level 2 - Likely Support' },
  { value: 'LEVEL_3', label: 'Level 3 - Unsure' },
  { value: 'LEVEL_4', label: 'Level 4 - Opposition' },
];

const signSizeOptions = [
  { value: 'Regular', label: 'Regular' },
  { value: 'Large', label: 'Large' },
  { value: 'Unsure', label: 'Unsure' },
];

function formatNarSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export default function LocationsPage() {
  const navigate = useNavigate();
  const [locations, setLocations] = useState<Location[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<LocationStats | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [supportFilter, setSupportFilter] = useState<SupportLevel | undefined>();
  const [signFilter, setSignFilter] = useState<boolean | undefined>();

  // Modals/Drawers
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [geocodingMissing, setGeocodingMissing] = useState(false);
  const [importFormat, setImportFormat] = useState<'standard' | 'nar' | 'server'>('standard');
  const [importFilterType, setImportFilterType] = useState<'none' | 'cut' | 'mapArea' | 'city' | 'province'>('none');
  const [importCutId, setImportCutId] = useState<string | undefined>();
  const [importCity, setImportCity] = useState('');
  const [importProvince, setImportProvince] = useState<string | undefined>();
  const [importResidentialOnly, setImportResidentialOnly] = useState(true);
  const [bulkImportResult, setBulkImportResult] = useState<BulkImportResult | null>(null);
  const [cuts, setCuts] = useState<Cut[]>([]);

  // NAR Server Import state
  const [narDatasets, setNarDatasets] = useState<NarDataset[]>([]);
  const [narDatasetsLoading, setNarDatasetsLoading] = useState(false);
  const [narDir, setNarDir] = useState<string | null>(null);
  const [narSelectedProvince, setNarSelectedProvince] = useState<string | undefined>();
  const [narFilterType, setNarFilterType] = useState<'none' | 'city' | 'postalPrefix' | 'cut'>('none');
  const [narFilterCity, setNarFilterCity] = useState('');
  const [narFilterPostalPrefix, setNarFilterPostalPrefix] = useState('');
  const [narFilterCutId, setNarFilterCutId] = useState<string | undefined>();
  const [narResidentialOnly, setNarResidentialOnly] = useState(true);
  const [narImportResult, setNarImportResult] = useState<NarServerImportResult | null>(null);
  const [narProgress, setNarProgress] = useState<NarImportProgress | null>(null);
  const narPollRef = useRef<ReturnType<typeof setInterval>>(undefined);

  // Tabs + map
  const [activeTab, setActiveTab] = useState('table');
  const [allLocations, setAllLocations] = useState<Location[]>([]);
  const [mapLoading, setMapLoading] = useState(false);
  const fetchTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const abortControllerRef = useRef<AbortController | null>(null);

  // Selection for bulk ops
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);

  const [createForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [geocoding, setGeocoding] = useState(false);

  const handleSearchChange = (value: string) => {
    setSearch(value);
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
  };

  const stopNarPolling = useCallback(() => {
    if (narPollRef.current) {
      clearInterval(narPollRef.current);
      narPollRef.current = undefined;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(searchTimerRef.current);
      stopNarPolling();
    };
  }, [stopNarPolling]);

  const fetchLocations = useCallback(async (params?: LocationsListParams) => {
    setLoading(true);
    try {
      const { data } = await api.get<LocationsListResponse>('/map/locations', {
        params: {
          page: params?.page ?? pagination.page,
          limit: params?.limit ?? pagination.limit,
          search: params?.search ?? (debouncedSearch || undefined),
          supportLevel: params?.supportLevel ?? supportFilter,
          hasSign: params?.hasSign ?? signFilter,
        },
      });
      setLocations(data.locations);
      setPagination(data.pagination);
    } catch {
      message.error('Failed to load locations');
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.limit, debouncedSearch, supportFilter, signFilter]);

  const fetchStats = useCallback(async () => {
    try {
      const { data } = await api.get<LocationStats>('/map/locations/stats');
      setStats(data);
    } catch {
      // silent
    }
  }, []);

  const fetchAllLocations = useCallback(async (bounds?: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }, isBackgroundFetch = false) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Only show loading spinner for initial load, not for viewport changes
    if (!isBackgroundFetch) {
      setMapLoading(true);
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let url = '/map/locations/all';
      if (bounds) {
        const params = new URLSearchParams({
          minLat: bounds.minLat.toString(),
          maxLat: bounds.maxLat.toString(),
          minLng: bounds.minLng.toString(),
          maxLng: bounds.maxLng.toString(),
        });
        url += `?${params}`;
      }
      const { data } = await api.get<Location[]>(url, {
        signal: controller.signal,
      });

      // Check if we hit the safety limit
      if (data.length === 5000) {
        message.warning('Too many locations in view. Zoom in for more detail.', 3);
      }

      setAllLocations(data);
    } catch (err: any) {
      if (err.name !== 'CanceledError' && err.name !== 'AbortError') {
        message.error('Failed to load map locations');
      }
    } finally {
      if (!isBackgroundFetch) {
        setMapLoading(false);
      }
      abortControllerRef.current = null;
    }
  }, []);

  const handleMapMove = useCallback((map: any) => {
    // Skip if map is animating (prevents disrupting zoom transitions)
    if (map._animatingZoom || map._moving) {
      return;
    }

    const b = map.getBounds();
    const newBounds = {
      minLat: b.getSouth(),
      maxLat: b.getNorth(),
      minLng: b.getWest(),
      maxLng: b.getEast(),
    };

    clearTimeout(fetchTimerRef.current);
    fetchTimerRef.current = setTimeout(() => {
      // Mark as background fetch to prevent loading state during viewport changes
      fetchAllLocations(newBounds, true);
    }, 800); // Increased debounce to 800ms to allow zoom animations to complete
  }, [fetchAllLocations]);

  const fetchCuts = useCallback(async () => {
    try {
      const { data } = await api.get('/map/cuts', { params: { limit: 100 } });
      setCuts(data.cuts ?? data);
    } catch {
      // silent — cuts dropdown is optional
    }
  }, []);

  useEffect(() => {
    fetchLocations({ page: 1 });
    fetchStats();
    fetchCuts();
  }, [debouncedSearch, supportFilter, signFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch all locations when switching to map tab
  useEffect(() => {
    if (activeTab === 'map') {
      fetchAllLocations();
    }
  }, [activeTab, fetchAllLocations]);

  const handleTableChange = (pag: TablePaginationConfig) => {
    fetchLocations({ page: pag.current ?? 1, limit: pag.pageSize ?? 20 });
  };

  const handleGeocode = async (form: ReturnType<typeof Form.useForm>[0]) => {
    const address = form.getFieldValue('address');
    if (!address) {
      message.warning('Enter an address first');
      return;
    }
    setGeocoding(true);
    try {
      const { data } = await api.post<GeocodeResult>('/map/locations/geocode', { address });
      form.setFieldsValue({ latitude: data.latitude, longitude: data.longitude });
      message.success(`Geocoded (${data.provider}, ${data.confidence}% confidence)`);
    } catch {
      message.error('Could not geocode address');
    } finally {
      setGeocoding(false);
    }
  };

  const handleCreate = async (values: Record<string, unknown>) => {
    try {
      // Clean up empty strings
      const cleaned = Object.fromEntries(
        Object.entries(values).filter(([, v]) => v !== '' && v !== undefined)
      );
      await api.post('/map/locations', cleaned);
      message.success('Location created');
      setCreateModalOpen(false);
      createForm.resetFields();
      fetchLocations({ page: 1 });
      fetchStats();
      if (activeTab === 'map') fetchAllLocations();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Failed to create location';
      message.error(msg);
    }
  };

  const handleEdit = async (values: Record<string, unknown>) => {
    if (!editingLocation) return;
    try {
      await api.put(`/map/locations/${editingLocation.id}`, values);
      message.success('Location updated');
      setEditDrawerOpen(false);
      setEditingLocation(null);
      editForm.resetFields();
      fetchLocations();
      fetchStats();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Failed to update location';
      message.error(msg);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/map/locations/${id}`);
      message.success('Location deleted');
      fetchLocations();
      fetchStats();
    } catch {
      message.error('Failed to delete location');
    }
  };

  const handleBulkDelete = async () => {
    if (!selectedRowKeys.length) return;
    try {
      await api.post('/map/locations/bulk-delete', { ids: selectedRowKeys });
      message.success(`Deleted ${selectedRowKeys.length} locations`);
      setSelectedRowKeys([]);
      fetchLocations();
      fetchStats();
    } catch {
      message.error('Failed to delete locations');
    }
  };

  const handleGeocodeMissing = useCallback(async () => {
    setGeocodingMissing(true);
    try {
      const { data } = await api.post<{ total: number; geocoded: number; failed: number }>('/map/locations/geocode-missing');
      message.success(`Geocoded ${data.geocoded} of ${data.total} locations (${data.failed} failed)`);
      fetchLocations();
      fetchStats();
    } catch {
      message.error('Failed to geocode locations');
    } finally {
      setGeocodingMissing(false);
    }
  }, [fetchLocations, fetchStats]);

  const handleExportCsv = useCallback(async () => {
    try {
      const { data } = await api.get('/map/locations/export-csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([data as BlobPart]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `locations-${dayjs().format('YYYY-MM-DD')}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      message.error('Failed to export CSV');
    }
  }, []);

  const handleImportCsv = async (file: UploadFile) => {
    if (!file.originFileObj) return;
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append('file', file.originFileObj);
      const { data } = await api.post<{ total: number; success: number; warnings: number; failed: number; errors: string[] }>(
        '/map/locations/import-csv',
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      message.success(`Imported ${data.success} of ${data.total} locations (${data.warnings} warnings, ${data.failed} failed)`);
      if (data.errors.length > 0) {
        Modal.warning({
          title: 'Import Warnings',
          content: (
            <div style={{ maxHeight: 300, overflow: 'auto' }}>
              {data.errors.map((e, i) => (
                <div key={i} style={{ fontSize: 12, marginBottom: 4 }}>{e}</div>
              ))}
            </div>
          ),
        });
      }
      setImportModalOpen(false);
      fetchLocations({ page: 1 });
      fetchStats();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Failed to import CSV';
      message.error(msg);
    } finally {
      setImporting(false);
    }
  };

  const handleBulkImport = async (file: UploadFile) => {
    if (!file.originFileObj) return;
    setImporting(true);
    setBulkImportResult(null);
    try {
      const formData = new FormData();
      formData.append('file', file.originFileObj);
      formData.append('format', importFormat);
      formData.append('filterType', importFilterType);
      if (importFilterType === 'cut' && importCutId) formData.append('cutId', importCutId);
      if (importFilterType === 'city' && importCity) formData.append('filterCity', importCity);
      if (importFilterType === 'province' && importProvince) formData.append('filterProvince', importProvince);
      formData.append('residentialOnly', String(importResidentialOnly));
      formData.append('deduplicateRadius', '5');
      formData.append('skipGeocoding', 'true');
      formData.append('batchSize', '1000');
      const { data } = await api.post<BulkImportResult>(
        '/map/locations/import-bulk',
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 300000, // 5 minutes
        }
      );
      setBulkImportResult(data);
      message.success(`Created ${data.created} of ${data.total} locations`);
      fetchLocations({ page: 1 });
      fetchStats();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Bulk import failed';
      message.error(msg);
    } finally {
      setImporting(false);
    }
  };

  const fetchNarDatasets = async () => {
    setNarDatasetsLoading(true);
    try {
      const { data } = await api.get<NarDatasetsResponse>('/map/nar-import/datasets');
      setNarDatasets(data.datasets);
      setNarDir(data.narDir);
    } catch {
      message.error('Failed to scan NAR data directory');
    } finally {
      setNarDatasetsLoading(false);
    }
  };

  const handleNarServerImport = async () => {
    if (!narSelectedProvince) {
      message.warning('Select a province to import');
      return;
    }
    setImporting(true);
    setNarImportResult(null);
    setNarProgress(null);
    stopNarPolling();

    try {
      const body: Record<string, unknown> = {
        provinceCode: narSelectedProvince,
        filterType: narFilterType,
        residentialOnly: narResidentialOnly,
        deduplicateRadius: 5,
        batchSize: 1000,
      };
      if (narFilterType === 'city' && narFilterCity) body.filterCity = narFilterCity;
      if (narFilterType === 'postalPrefix' && narFilterPostalPrefix) body.filterPostalPrefix = narFilterPostalPrefix;
      if (narFilterType === 'cut' && narFilterCutId) body.cutId = narFilterCutId;

      const { data } = await api.post<{ importId: string }>('/map/nar-import', body);
      const importId = data.importId;

      // Start polling
      narPollRef.current = setInterval(async () => {
        try {
          const { data: progress } = await api.get<NarImportProgress>(`/map/nar-import/status/${importId}`);
          setNarProgress(progress);

          if (progress.status === 'complete') {
            stopNarPolling();
            setImporting(false);
            if (progress.result) {
              setNarImportResult(progress.result);
              message.success(
                `Imported ${progress.result.created} locations from ${progress.result.provinceName} in ${(progress.result.durationMs / 1000).toFixed(1)}s`
              );
            }
            fetchLocations({ page: 1 });
            fetchStats();
          } else if (progress.status === 'failed') {
            stopNarPolling();
            setImporting(false);
            message.error(progress.error || 'NAR import failed');
          }
        } catch {
          // Polling error — don't stop, might be transient
        }
      }, 2000);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'NAR import failed';
      message.error(msg);
      setImporting(false);
    }
  };

  const handleAddFromMap = async (lat: number, lng: number) => {
    // Reverse geocode to get address, then pre-fill create form
    try {
      const { data } = await api.post<ReverseGeocodeResult>('/map/locations/reverse-geocode', {
        latitude: lat,
        longitude: lng,
      });
      createForm.setFieldsValue({
        latitude: Math.round(lat * 100000) / 100000,
        longitude: Math.round(lng * 100000) / 100000,
        address: data.address,
      });
    } catch {
      // Still open modal with just coordinates
      createForm.setFieldsValue({
        latitude: Math.round(lat * 100000) / 100000,
        longitude: Math.round(lng * 100000) / 100000,
      });
    }
    setCreateModalOpen(true);
  };

  const handleMoveLocation = async (id: string, lat: number, lng: number) => {
    try {
      await api.put(`/map/locations/${id}`, {
        latitude: Math.round(lat * 100000) / 100000,
        longitude: Math.round(lng * 100000) / 100000,
      });
      message.success('Location moved');
      fetchAllLocations();
      fetchLocations();
    } catch {
      message.error('Failed to move location');
    }
  };

  const openEdit = (location: Location) => {
    setEditingLocation(location);
    editForm.setFieldsValue({
      address: location.address,
      firstName: location.firstName,
      lastName: location.lastName,
      email: location.email,
      phone: location.phone,
      unitNumber: location.unitNumber,
      supportLevel: location.supportLevel,
      sign: location.sign,
      signSize: location.signSize,
      notes: location.notes,
      latitude: location.latitude ? parseFloat(location.latitude) : undefined,
      longitude: location.longitude ? parseFloat(location.longitude) : undefined,
    });
    setEditDrawerOpen(true);
  };

  const columns: ColumnsType<Location> = [
    {
      title: 'Address',
      dataIndex: 'address',
      key: 'address',
      render: (addr: string, record: Location) => (
        <div>
          <span style={{ fontWeight: 500 }}>{addr || '--'}</span>
          {record.unitNumber && (
            <span style={{ color: 'rgba(255,255,255,0.45)', marginLeft: 4 }}>
              Unit {record.unitNumber}
            </span>
          )}
        </div>
      ),
    },
    {
      title: 'Name',
      key: 'name',
      render: (_: unknown, record: Location) => {
        const name = [record.firstName, record.lastName].filter(Boolean).join(' ');
        return name || '--';
      },
      responsive: ['md'],
    },
    {
      title: 'Support',
      dataIndex: 'supportLevel',
      key: 'supportLevel',
      render: (level: SupportLevel | null) =>
        level ? (
          <Tag color={SUPPORT_LEVEL_COLORS[level]}>{SUPPORT_LEVEL_LABELS[level]}</Tag>
        ) : (
          <Tag>None</Tag>
        ),
    },
    {
      title: 'Sign',
      key: 'sign',
      render: (_: unknown, record: Location) =>
        record.sign ? (
          <Space size={4}>
            <CheckOutlined style={{ color: '#52c41a' }} />
            {record.signSize && <Text type="secondary" style={{ fontSize: 12 }}>{record.signSize}</Text>}
          </Space>
        ) : '--',
      responsive: ['lg'],
    },
    {
      title: 'Geocode',
      key: 'geocode',
      render: (_: unknown, record: Location) =>
        record.geocodeConfidence != null ? (
          <Progress
            percent={record.geocodeConfidence}
            size="small"
            strokeColor={record.geocodeConfidence >= 85 ? '#52c41a' : record.geocodeConfidence >= 60 ? '#faad14' : '#ff4d4f'}
            style={{ width: 80 }}
          />
        ) : record.latitude ? (
          <Tag color="blue">Manual</Tag>
        ) : (
          <Tag>None</Tag>
        ),
      responsive: ['lg'],
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (date: string) => dayjs(date).format('YYYY-MM-DD'),
      responsive: ['xl'],
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 120,
      render: (_: unknown, record: Location) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEdit(record)}
            title="Edit"
          />
          <Popconfirm
            title="Delete this location?"
            onConfirm={() => handleDelete(record.id)}
          >
            <Button type="link" size="small" danger icon={<DeleteOutlined />} title="Delete" />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const locationFormFields = (form: ReturnType<typeof Form.useForm>[0]) => (
    <>
      <Form.Item
        name="address"
        label="Address"
        rules={[{ required: true, message: 'Address is required' }]}
      >
        <Input
          addonAfter={
            <Button
              type="link"
              size="small"
              icon={<AimOutlined />}
              loading={geocoding}
              onClick={() => handleGeocode(form)}
              style={{ padding: 0, height: 'auto' }}
            >
              Geocode
            </Button>
          }
        />
      </Form.Item>
      <Row gutter={12}>
        <Col span={12}>
          <Form.Item name="latitude" label="Latitude">
            <InputNumber style={{ width: '100%' }} step={0.0001} />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item name="longitude" label="Longitude">
            <InputNumber style={{ width: '100%' }} step={0.0001} />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={12}>
        <Col span={12}>
          <Form.Item name="firstName" label="First Name">
            <Input />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item name="lastName" label="Last Name">
            <Input />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={12}>
        <Col span={12}>
          <Form.Item name="email" label="Email">
            <Input type="email" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item name="phone" label="Phone">
            <Input />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item name="unitNumber" label="Unit Number">
        <Input />
      </Form.Item>
      <Form.Item name="supportLevel" label="Support Level">
        <Radio.Group>
          {supportLevelOptions.map((opt) => (
            <Radio.Button
              key={opt.value}
              value={opt.value}
              style={{
                borderColor: SUPPORT_LEVEL_COLORS[opt.value as SupportLevel],
                color: SUPPORT_LEVEL_COLORS[opt.value as SupportLevel],
              }}
            >
              {opt.label}
            </Radio.Button>
          ))}
        </Radio.Group>
      </Form.Item>
      <Row gutter={12}>
        <Col span={8}>
          <Form.Item name="sign" label="Has Sign" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Col>
        <Col span={16}>
          <Form.Item name="signSize" label="Sign Size">
            <Select options={signSizeOptions} allowClear placeholder="Select size" />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item name="notes" label="Notes">
        <TextArea rows={2} />
      </Form.Item>
    </>
  );

  const { setPageHeader } = useOutletContext<AppOutletContext>();

  const headerActions = useMemo(() => (
    <Space wrap>
      <Button icon={<SettingOutlined />} onClick={() => navigate('/app/map/settings')}>
        Settings
      </Button>
      <Button icon={<DownloadOutlined />} onClick={handleExportCsv}>
        Export CSV
      </Button>
      <Button icon={<UploadOutlined />} onClick={() => setImportModalOpen(true)}>
        Import CSV
      </Button>
      <Button
        icon={<AimOutlined />}
        onClick={handleGeocodeMissing}
        loading={geocodingMissing}
      >
        Geocode Missing
      </Button>
      <Button
        type="primary"
        icon={<PlusOutlined />}
        onClick={() => setCreateModalOpen(true)}
      >
        Add Location
      </Button>
    </Space>
  ), [navigate, handleExportCsv, handleGeocodeMissing, geocodingMissing]);

  useEffect(() => {
    setPageHeader({ title: 'Map Locations', actions: headerActions });
    return () => setPageHeader(null);
  }, [setPageHeader, headerActions]);

  return (
    <>
      {/* Stats cards */}
      {stats && (
        <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
          <Col xs={12} sm={8} md={4}>
            <Card size="small">
              <Statistic title="Total" value={stats.total} />
            </Card>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Card size="small">
              <Statistic
                title="Strong Support"
                value={stats.supportLevels.LEVEL_1}
                valueStyle={{ color: SUPPORT_LEVEL_COLORS.LEVEL_1 }}
              />
            </Card>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Card size="small">
              <Statistic
                title="Likely Support"
                value={stats.supportLevels.LEVEL_2}
                valueStyle={{ color: SUPPORT_LEVEL_COLORS.LEVEL_2 }}
              />
            </Card>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Card size="small">
              <Statistic
                title="Unsure"
                value={stats.supportLevels.LEVEL_3}
                valueStyle={{ color: SUPPORT_LEVEL_COLORS.LEVEL_3 }}
              />
            </Card>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Card size="small">
              <Statistic
                title="Opposition"
                value={stats.supportLevels.LEVEL_4}
                valueStyle={{ color: SUPPORT_LEVEL_COLORS.LEVEL_4 }}
              />
            </Card>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Card size="small">
              <Statistic
                title="Geocoded"
                value={stats.total > 0 ? Math.round((stats.geocoded / stats.total) * 100) : 0}
                suffix="%"
                valueStyle={{ color: '#52c41a' }}
              />
            </Card>
          </Col>
        </Row>
      )}

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'table',
            label: <span><TableOutlined /> Table</span>,
            children: (
              <>
                {/* Filters */}
                <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
                  <Col xs={24} sm={10} md={8}>
                    <Input
                      placeholder="Search address, name, email"
                      prefix={<SearchOutlined />}
                      value={search}
                      onChange={(e) => handleSearchChange(e.target.value)}
                      allowClear
                    />
                  </Col>
                  <Col xs={12} sm={7} md={4}>
                    <Select
                      placeholder="Support Level"
                      options={supportLevelOptions}
                      value={supportFilter}
                      onChange={setSupportFilter}
                      allowClear
                      style={{ width: '100%' }}
                    />
                  </Col>
                  <Col xs={12} sm={7} md={4}>
                    <Select
                      placeholder="Has Sign"
                      options={[
                        { value: 'true', label: 'Has Sign' },
                        { value: 'false', label: 'No Sign' },
                      ]}
                      value={signFilter !== undefined ? String(signFilter) : undefined}
                      onChange={(v) => setSignFilter(v !== undefined ? v === 'true' : undefined)}
                      allowClear
                      style={{ width: '100%' }}
                    />
                  </Col>
                  {selectedRowKeys.length > 0 && (
                    <Col>
                      <Popconfirm
                        title={`Delete ${selectedRowKeys.length} locations?`}
                        onConfirm={handleBulkDelete}
                      >
                        <Button danger>
                          Delete Selected ({selectedRowKeys.length})
                        </Button>
                      </Popconfirm>
                    </Col>
                  )}
                </Row>

                <Table<Location>
                  columns={columns}
                  dataSource={locations}
                  rowKey="id"
                  loading={loading}
                  rowSelection={{
                    selectedRowKeys,
                    onChange: (keys) => setSelectedRowKeys(keys as string[]),
                  }}
                  pagination={{
                    current: pagination.page,
                    pageSize: pagination.limit,
                    total: pagination.total,
                    showSizeChanger: true,
                    showTotal: (total) => `${total} locations`,
                  }}
                  onChange={handleTableChange}
                  onRow={(record) => ({
                    onClick: () => openEdit(record),
                    style: { cursor: 'pointer' },
                  })}
                />
              </>
            ),
          },
          {
            key: 'map',
            label: <span><EnvironmentOutlined /> Map</span>,
            children: (
              <AdminMapView
                locations={allLocations}
                loading={mapLoading}
                onEditLocation={openEdit}
                onAddLocationAtPoint={handleAddFromMap}
                onMoveLocation={handleMoveLocation}
                onRefresh={() => fetchAllLocations()}
                onMapMove={handleMapMove}
                visible={activeTab === 'map'}
              />
            ),
          },
        ]}
      />

      {/* Create Modal */}
      <Modal
        title="Add Location"
        open={createModalOpen}
        destroyOnHidden
        width={600}
        onCancel={() => {
          setCreateModalOpen(false);
          createForm.resetFields();
        }}
        onOk={() => createForm.submit()}
        okText="Create"
      >
        <Form form={createForm} onFinish={handleCreate} layout="vertical">
          {locationFormFields(createForm)}
        </Form>
      </Modal>

      {/* Edit Drawer */}
      <Drawer
        title="Edit Location"
        open={editDrawerOpen}
        width={520}
        onClose={() => {
          setEditDrawerOpen(false);
          setEditingLocation(null);
          editForm.resetFields();
        }}
        extra={
          <Button type="primary" onClick={() => editForm.submit()}>
            Save
          </Button>
        }
      >
        <Form form={editForm} onFinish={handleEdit} layout="vertical">
          {locationFormFields(editForm)}
        </Form>
      </Drawer>

      {/* Import CSV / Bulk Import Modal */}
      <Modal
        title="Import Locations"
        open={importModalOpen}
        destroyOnHidden
        width={620}
        onCancel={() => {
          setImportModalOpen(false);
          setBulkImportResult(null);
          setNarImportResult(null);
          setNarProgress(null);
          stopNarPolling();
          setImporting(false);
          setImportFormat('standard');
          setImportFilterType('none');
          setImportCutId(undefined);
          setImportCity('');
          setImportProvince(undefined);
          setNarSelectedProvince(undefined);
          setNarFilterType('none');
          setNarFilterCity('');
          setNarFilterPostalPrefix('');
          setNarFilterCutId(undefined);
        }}
        footer={null}
      >
        <Radio.Group
          value={importFormat}
          onChange={(e) => {
            setImportFormat(e.target.value);
            setBulkImportResult(null);
            setNarImportResult(null);
            if (e.target.value === 'server' && narDatasets.length === 0) {
              fetchNarDatasets();
            }
          }}
          style={{ marginBottom: 16 }}
          optionType="button"
          buttonStyle="solid"
        >
          <Radio.Button value="standard">Standard CSV</Radio.Button>
          <Radio.Button value="nar">NAR Upload</Radio.Button>
          <Radio.Button value="server">NAR Server</Radio.Button>
        </Radio.Group>

        {importFormat === 'standard' && (
          <>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
              Columns: address, first name, last name, email, phone, unit number,
              support level (1-4), sign (yes/no), sign size, notes, latitude, longitude.
              Column names are matched flexibly.
            </Typography.Paragraph>
            <Upload.Dragger
              accept=".csv"
              maxCount={1}
              showUploadList={false}
              customRequest={() => {}}
              onChange={(info) => {
                if (info.file.status !== 'uploading' && info.file) {
                  handleImportCsv(info.file);
                }
              }}
              disabled={importing}
            >
              <p className="ant-upload-drag-icon">
                <UploadOutlined style={{ fontSize: 32, color: '#9d4edd' }} />
              </p>
              <p className="ant-upload-text">
                {importing ? 'Importing...' : 'Click or drag CSV file to upload'}
              </p>
            </Upload.Dragger>
          </>
        )}

        {importFormat === 'nar' && (
          <>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
              Statistics Canada NAR Address CSV. Supports both 2025 format (CIVIC_NO,
              OFFICIAL_STREET_NAME, BG_X/BG_Y) and legacy format (STR_NBR, STR_NME, LAT/LNG).
              Columns detected automatically.
            </Typography.Paragraph>

            <div style={{ marginBottom: 12 }}>
              <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
                Geographic Filter
              </Text>
              <Select
                value={importFilterType}
                onChange={(val) => {
                  setImportFilterType(val);
                  setImportCutId(undefined);
                  setImportCity('');
                  setImportProvince(undefined);
                }}
                style={{ width: '100%', marginBottom: 8 }}
                options={[
                  { value: 'none', label: 'No filter — import all rows' },
                  { value: 'mapArea', label: 'Map settings area (configured center + zoom)' },
                  { value: 'city', label: 'City name' },
                  { value: 'province', label: 'Province / Territory' },
                  { value: 'cut', label: 'Cut boundary' },
                ]}
              />

              {importFilterType === 'cut' && (
                <Select
                  placeholder="Select a cut..."
                  allowClear
                  value={importCutId}
                  onChange={setImportCutId}
                  style={{ width: '100%' }}
                  options={cuts.map((c) => ({ value: c.id, label: c.name }))}
                />
              )}

              {importFilterType === 'city' && (
                <Input
                  placeholder="Enter city name (e.g. Ottawa, Edmonton)"
                  value={importCity}
                  onChange={(e) => setImportCity(e.target.value)}
                />
              )}

              {importFilterType === 'province' && (
                <Select
                  placeholder="Select province..."
                  allowClear
                  value={importProvince}
                  onChange={setImportProvince}
                  style={{ width: '100%' }}
                  options={[
                    { value: 'AB', label: 'AB — Alberta' },
                    { value: 'BC', label: 'BC — British Columbia' },
                    { value: 'MB', label: 'MB — Manitoba' },
                    { value: 'NB', label: 'NB — New Brunswick' },
                    { value: 'NL', label: 'NL — Newfoundland and Labrador' },
                    { value: 'NS', label: 'NS — Nova Scotia' },
                    { value: 'NT', label: 'NT — Northwest Territories' },
                    { value: 'NU', label: 'NU — Nunavut' },
                    { value: 'ON', label: 'ON — Ontario' },
                    { value: 'PE', label: 'PE — Prince Edward Island' },
                    { value: 'QC', label: 'QC — Quebec' },
                    { value: 'SK', label: 'SK — Saskatchewan' },
                    { value: 'YT', label: 'YT — Yukon' },
                  ]}
                />
              )}

              {importFilterType === 'mapArea' && (
                <Text type="secondary" style={{ fontSize: 11 }}>
                  Filters to the approximate visible area from your Map Settings (center point + zoom level).
                </Text>
              )}
            </div>

            <div style={{ marginBottom: 12 }}>
              <Switch
                size="small"
                checked={importResidentialOnly}
                onChange={setImportResidentialOnly}
              />{' '}
              <Text type="secondary" style={{ fontSize: 11 }}>
                Residential only (skip commercial/industrial addresses)
              </Text>
            </div>

            <Upload.Dragger
              accept=".csv"
              maxCount={1}
              showUploadList={false}
              customRequest={() => {}}
              onChange={(info) => {
                if (info.file.status !== 'uploading' && info.file) {
                  handleBulkImport(info.file);
                }
              }}
              disabled={importing}
            >
              <p className="ant-upload-drag-icon">
                <UploadOutlined style={{ fontSize: 32, color: '#9d4edd' }} />
              </p>
              <p className="ant-upload-text">
                {importing ? 'Importing...' : 'Click or drag CSV file to upload'}
              </p>
              <p className="ant-upload-hint" style={{ fontSize: 11 }}>
                Max 100MB per file. For larger datasets use NAR Server mode.
              </p>
            </Upload.Dragger>

            {bulkImportResult && (
              <div style={{ marginTop: 16 }}>
                <Row gutter={[8, 8]}>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Total Rows" value={bulkImportResult.total} valueStyle={{ fontSize: 18 }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Created" value={bulkImportResult.created} valueStyle={{ fontSize: 18, color: '#52c41a' }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Duplicates" value={bulkImportResult.skippedDuplicate} valueStyle={{ fontSize: 18, color: '#faad14' }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Out of Bounds" value={bulkImportResult.skippedOutOfBounds} valueStyle={{ fontSize: 18, color: '#ff4d4f' }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Invalid" value={bulkImportResult.skippedInvalid} valueStyle={{ fontSize: 18, color: '#ff4d4f' }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Errors" value={bulkImportResult.errors.length} valueStyle={{ fontSize: 18, color: '#ff4d4f' }} />
                    </Card>
                  </Col>
                </Row>
                {bulkImportResult.errors.length > 0 && (
                  <div style={{ marginTop: 8, maxHeight: 150, overflow: 'auto', background: '#fafafa', borderRadius: 4, padding: 8 }}>
                    {bulkImportResult.errors.map((e, i) => (
                      <div key={i} style={{ fontSize: 11, color: '#ff4d4f', marginBottom: 2 }}>{e}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {importFormat === 'server' && (
          <>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
              Import from NAR data files on the server. Download the NAR package from{' '}
              <a href="https://www150.statcan.gc.ca/n1/pub/46-26-0002/462600022022001-eng.htm" target="_blank" rel="noopener noreferrer">
                Statistics Canada
              </a>, extract to the server data directory, then select a province below.
            </Typography.Paragraph>

            {!narDir && !narDatasetsLoading && (
              <div style={{ textAlign: 'center', padding: 24 }}>
                <Button onClick={fetchNarDatasets} loading={narDatasetsLoading}>
                  Scan Server Directory
                </Button>
              </div>
            )}

            {narDatasetsLoading && (
              <div style={{ textAlign: 'center', padding: 24 }}>
                <Text type="secondary">Scanning data directory...</Text>
              </div>
            )}

            {narDir && narDatasets.length === 0 && !narDatasetsLoading && (
              <div style={{ textAlign: 'center', padding: 24 }}>
                <Text type="warning">No NAR datasets found in {narDir}. Extract the NAR zip and ensure Addresses/ and Locations/ directories exist.</Text>
              </div>
            )}

            {narDatasets.length > 0 && (
              <>
                <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>
                  {narDatasets.length} provinces available in {narDir}
                </Text>

                <Select
                  placeholder="Select province to import..."
                  value={narSelectedProvince}
                  onChange={setNarSelectedProvince}
                  style={{ width: '100%', marginBottom: 12 }}
                  options={narDatasets.map((d) => ({
                    value: d.provinceCode,
                    label: `${d.provinceAbbr} — ${d.provinceName} (${d.addressFiles.length} files, ${formatNarSize(d.totalAddressSize)})`,
                  }))}
                />

                <div style={{ marginBottom: 12 }}>
                  <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
                    Geographic Filter
                  </Text>
                  <Select
                    value={narFilterType}
                    onChange={(val) => {
                      setNarFilterType(val);
                      setNarFilterCity('');
                      setNarFilterPostalPrefix('');
                      setNarFilterCutId(undefined);
                    }}
                    style={{ width: '100%', marginBottom: 8 }}
                    options={[
                      { value: 'none', label: 'No filter — import all addresses' },
                      { value: 'city', label: 'City name' },
                      { value: 'postalPrefix', label: 'Postal code prefix (FSA, e.g. K1A)' },
                      { value: 'cut', label: 'Cut boundary' },
                    ]}
                  />

                  {narFilterType === 'city' && (
                    <Input
                      placeholder="City name (e.g. Fredericton, Ottawa)"
                      value={narFilterCity}
                      onChange={(e) => setNarFilterCity(e.target.value)}
                    />
                  )}

                  {narFilterType === 'postalPrefix' && (
                    <Input
                      placeholder="Postal prefix, 3 chars (e.g. K1A, E3B)"
                      value={narFilterPostalPrefix}
                      onChange={(e) => setNarFilterPostalPrefix(e.target.value.toUpperCase().slice(0, 3))}
                      maxLength={3}
                    />
                  )}

                  {narFilterType === 'cut' && (
                    <Select
                      placeholder="Select a cut..."
                      allowClear
                      value={narFilterCutId}
                      onChange={setNarFilterCutId}
                      style={{ width: '100%' }}
                      options={cuts.map((c) => ({ value: c.id, label: c.name }))}
                    />
                  )}
                </div>

                <div style={{ marginBottom: 16 }}>
                  <Switch
                    size="small"
                    checked={narResidentialOnly}
                    onChange={setNarResidentialOnly}
                  />{' '}
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    Residential only (skip non-residential addresses)
                  </Text>
                </div>

                <Button
                  type="primary"
                  onClick={handleNarServerImport}
                  loading={importing && !narProgress}
                  disabled={!narSelectedProvince || importing}
                  block
                >
                  {importing
                    ? 'Importing...'
                    : `Import ${narSelectedProvince ? narDatasets.find((d) => d.provinceCode === narSelectedProvince)?.provinceAbbr : ''} Addresses`}
                </Button>

                {/* Live progress display */}
                {importing && narProgress && (
                  <div style={{ marginTop: 16 }}>
                    <Progress
                      status="active"
                      showInfo={false}
                      strokeColor={{ from: '#108ee9', to: '#87d068' }}
                      percent={99.9}
                      style={{ marginBottom: 8 }}
                    />
                    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                      {narProgress.status === 'loading-locations'
                        ? 'Loading location coordinates...'
                        : narProgress.currentFile
                          ? `Processing ${narProgress.currentFile}...`
                          : 'Processing...'}
                    </Text>
                    <Row gutter={[8, 8]}>
                      <Col span={8}>
                        <Statistic
                          title="Rows Processed"
                          value={narProgress.totalRows.toLocaleString()}
                          valueStyle={{ fontSize: 16 }}
                        />
                      </Col>
                      <Col span={8}>
                        <Statistic
                          title="Created"
                          value={narProgress.created.toLocaleString()}
                          valueStyle={{ fontSize: 16, color: '#52c41a' }}
                        />
                      </Col>
                      <Col span={8}>
                        <Statistic
                          title="Skipped"
                          value={(narProgress.skippedDuplicate + narProgress.skippedOutOfBounds + narProgress.skippedNonResidential + narProgress.skippedInvalid).toLocaleString()}
                          valueStyle={{ fontSize: 16, color: '#faad14' }}
                        />
                      </Col>
                    </Row>
                  </div>
                )}
              </>
            )}

            {narImportResult && (
              <div style={{ marginTop: 16 }}>
                <Text strong style={{ display: 'block', marginBottom: 8 }}>
                  {narImportResult.provinceName} — {(narImportResult.durationMs / 1000).toFixed(1)}s
                </Text>
                <Row gutter={[8, 8]}>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Total Rows" value={narImportResult.totalRows} valueStyle={{ fontSize: 18 }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Created" value={narImportResult.created} valueStyle={{ fontSize: 18, color: '#52c41a' }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Duplicates" value={narImportResult.skippedDuplicate} valueStyle={{ fontSize: 18, color: '#faad14' }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Out of Bounds" value={narImportResult.skippedOutOfBounds} valueStyle={{ fontSize: 18, color: '#ff4d4f' }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Non-Residential" value={narImportResult.skippedNonResidential} valueStyle={{ fontSize: 18, color: '#faad14' }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card size="small">
                      <Statistic title="Invalid" value={narImportResult.skippedInvalid} valueStyle={{ fontSize: 18, color: '#ff4d4f' }} />
                    </Card>
                  </Col>
                </Row>
                {narImportResult.errors.length > 0 && (
                  <div style={{ marginTop: 8, maxHeight: 150, overflow: 'auto', background: '#fafafa', borderRadius: 4, padding: 8 }}>
                    {narImportResult.errors.map((e, i) => (
                      <div key={i} style={{ fontSize: 11, color: '#ff4d4f', marginBottom: 2 }}>{e}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
