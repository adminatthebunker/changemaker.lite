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
  Progress,
  DatePicker,
  TimePicker,
  InputNumber,
  Drawer,
  Card,
  Statistic,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  SearchOutlined,
  CalendarOutlined,
  MailOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  StopOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import dayjs from 'dayjs';
import { useOutletContext } from 'react-router-dom';
import { api } from '@/lib/api';
import type { AppOutletContext } from '@/components/AppLayout';
import type {
  Shift,
  ShiftSignup,
  ShiftsListResponse,
  ShiftsListParams,
  ShiftStats,
  ShiftStatus,
  Cut,
} from '@/types/api';
import { SHIFT_STATUS_COLORS, SHIFT_STATUS_LABELS, SIGNUP_SOURCE_COLORS } from '@/types/api';

const { Text } = Typography;

const statusOptions = Object.entries(SHIFT_STATUS_LABELS).map(([value, label]) => ({
  value,
  label,
}));

export default function ShiftsPage() {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [statusFilter, setStatusFilter] = useState<ShiftStatus | undefined>();
  const [stats, setStats] = useState<ShiftStats | null>(null);

  // Create modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createForm] = Form.useForm();

  // Edit drawer
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [editForm] = Form.useForm();

  // Signups drawer
  const [signupsDrawerOpen, setSignupsDrawerOpen] = useState(false);
  const [signupsShift, setSignupsShift] = useState<Shift | null>(null);
  const [signups, setSignups] = useState<ShiftSignup[]>([]);
  const [signupsLoading, setSignupsLoading] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [addName, setAddName] = useState('');

  // Cuts for area dropdown
  const [cuts, setCuts] = useState<Cut[]>([]);

  const handleSearchChange = (value: string) => {
    setSearch(value);
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
  };

  useEffect(() => {
    return () => clearTimeout(searchTimerRef.current);
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const { data } = await api.get<ShiftStats>('/map/shifts/stats');
      setStats(data);
    } catch {
      // Non-critical
    }
  }, []);

  const fetchCuts = useCallback(async () => {
    try {
      const { data } = await api.get('/map/cuts', { params: { limit: 100 } });
      setCuts(data.cuts ?? data);
    } catch {
      // Non-critical
    }
  }, []);

  const fetchShifts = useCallback(async (params?: ShiftsListParams) => {
    setLoading(true);
    try {
      const { data } = await api.get<ShiftsListResponse>('/map/shifts', {
        params: {
          page: params?.page ?? pagination.page,
          limit: params?.limit ?? pagination.limit,
          search: params?.search ?? (debouncedSearch || undefined),
          status: params?.status ?? statusFilter,
        },
      });
      setShifts(data.shifts);
      setPagination(data.pagination);
    } catch {
      message.error('Failed to load shifts');
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.limit, debouncedSearch, statusFilter]);

  useEffect(() => {
    fetchShifts({ page: 1 });
    fetchStats();
    fetchCuts();
  }, [debouncedSearch, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTableChange = (pag: TablePaginationConfig) => {
    fetchShifts({ page: pag.current ?? 1, limit: pag.pageSize ?? 20 });
  };

  const handleCreate = async (values: Record<string, unknown>) => {
    try {
      const payload = {
        title: values.title,
        description: values.description || undefined,
        date: dayjs(values.date as string).format('YYYY-MM-DD'),
        startTime: dayjs(values.startTime as string).format('HH:mm'),
        endTime: dayjs(values.endTime as string).format('HH:mm'),
        location: values.location || undefined,
        maxVolunteers: values.maxVolunteers,
        isPublic: values.isPublic || false,
        cutId: values.cutId || undefined,
      };
      await api.post('/map/shifts', payload);
      message.success('Shift created');
      setCreateModalOpen(false);
      createForm.resetFields();
      fetchShifts({ page: 1 });
      fetchStats();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Failed to create shift';
      message.error(msg);
    }
  };

  const handleEdit = async (values: Record<string, unknown>) => {
    if (!editingShift) return;
    try {
      const payload: Record<string, unknown> = {};
      if (values.title !== undefined) payload.title = values.title;
      if (values.description !== undefined) payload.description = values.description || null;
      if (values.date !== undefined) payload.date = dayjs(values.date as string).format('YYYY-MM-DD');
      if (values.startTime !== undefined) payload.startTime = dayjs(values.startTime as string).format('HH:mm');
      if (values.endTime !== undefined) payload.endTime = dayjs(values.endTime as string).format('HH:mm');
      if (values.location !== undefined) payload.location = values.location || null;
      if (values.maxVolunteers !== undefined) payload.maxVolunteers = values.maxVolunteers;
      if (values.isPublic !== undefined) payload.isPublic = values.isPublic;
      if (values.status !== undefined) payload.status = values.status;
      if (values.cutId !== undefined) payload.cutId = values.cutId || null;

      await api.put(`/map/shifts/${editingShift.id}`, payload);
      message.success('Shift updated');
      setEditDrawerOpen(false);
      setEditingShift(null);
      editForm.resetFields();
      fetchShifts();
      fetchStats();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Failed to update shift';
      message.error(msg);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/map/shifts/${id}`);
      message.success('Shift deleted');
      fetchShifts();
      fetchStats();
    } catch {
      message.error('Failed to delete shift');
    }
  };

  const openEdit = (shift: Shift) => {
    setEditingShift(shift);
    editForm.setFieldsValue({
      title: shift.title,
      description: shift.description,
      date: dayjs(shift.date),
      startTime: dayjs(shift.startTime, 'HH:mm'),
      endTime: dayjs(shift.endTime, 'HH:mm'),
      location: shift.location,
      maxVolunteers: shift.maxVolunteers,
      isPublic: shift.isPublic,
      status: shift.status,
      cutId: shift.cutId,
    });
    setEditDrawerOpen(true);
  };

  const openSignups = async (shift: Shift) => {
    setSignupsShift(shift);
    setSignupsDrawerOpen(true);
    await fetchSignups(shift.id);
  };

  const fetchSignups = async (shiftId: string) => {
    setSignupsLoading(true);
    try {
      const { data } = await api.get<Shift>(`/map/shifts/${shiftId}`);
      setSignups(data.signups || []);
      setSignupsShift(data);
    } catch {
      message.error('Failed to load signups');
    } finally {
      setSignupsLoading(false);
    }
  };

  const handleAddSignup = async () => {
    if (!signupsShift || !addEmail.trim()) return;
    try {
      await api.post(`/map/shifts/${signupsShift.id}/signups`, {
        userEmail: addEmail.trim(),
        userName: addName.trim() || undefined,
      });
      message.success('Volunteer added');
      setAddEmail('');
      setAddName('');
      fetchSignups(signupsShift.id);
      fetchShifts();
      fetchStats();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Failed to add volunteer';
      message.error(msg);
    }
  };

  const handleRemoveSignup = async (signupId: string) => {
    if (!signupsShift) return;
    try {
      await api.delete(`/map/shifts/${signupsShift.id}/signups/${signupId}`);
      message.success('Volunteer removed');
      fetchSignups(signupsShift.id);
      fetchShifts();
      fetchStats();
    } catch {
      message.error('Failed to remove volunteer');
    }
  };

  const handleEmailAll = async () => {
    if (!signupsShift) return;
    try {
      const { data } = await api.post<{ sent: number; failed: number }>(
        `/map/shifts/${signupsShift.id}/email-details`
      );
      message.success(`Emailed ${data.sent} volunteer(s)${data.failed ? `, ${data.failed} failed` : ''}`);
    } catch {
      message.error('Failed to email volunteers');
    }
  };

  const columns: ColumnsType<Shift> = [
    {
      title: 'Title',
      dataIndex: 'title',
      key: 'title',
      render: (title: string) => <span style={{ fontWeight: 500 }}>{title}</span>,
    },
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      render: (date: string) => dayjs(date).format('YYYY-MM-DD'),
    },
    {
      title: 'Time',
      key: 'time',
      render: (_: unknown, record: Shift) => `${record.startTime} — ${record.endTime}`,
      responsive: ['md'],
    },
    {
      title: 'Location',
      dataIndex: 'location',
      key: 'location',
      render: (loc: string | null) => loc || '--',
      responsive: ['lg'],
    },
    {
      title: 'Area',
      key: 'cut',
      render: (_: unknown, record: Shift) => record.cut?.name || '--',
      responsive: ['md'],
    },
    {
      title: 'Volunteers',
      key: 'volunteers',
      width: 140,
      render: (_: unknown, record: Shift) => {
        const confirmed = record._count?.signups ?? record.currentVolunteers;
        const pct = record.maxVolunteers > 0 ? Math.round((confirmed / record.maxVolunteers) * 100) : 0;
        return (
          <div>
            <Progress
              percent={pct}
              size="small"
              status={pct >= 100 ? 'exception' : 'active'}
              format={() => `${confirmed}/${record.maxVolunteers}`}
            />
          </div>
        );
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: ShiftStatus) => (
        <Tag color={SHIFT_STATUS_COLORS[status]}>{SHIFT_STATUS_LABELS[status]}</Tag>
      ),
    },
    {
      title: 'Public',
      dataIndex: 'isPublic',
      key: 'isPublic',
      width: 70,
      render: (isPublic: boolean) =>
        isPublic ? <CheckCircleOutlined style={{ color: '#52c41a' }} /> : null,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 120,
      render: (_: unknown, record: Shift) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={(e) => { e.stopPropagation(); openEdit(record); }}
            title="Edit"
          />
          <Popconfirm
            title="Delete this shift?"
            onConfirm={(e) => { e?.stopPropagation(); handleDelete(record.id); }}
            onCancel={(e) => e?.stopPropagation()}
          >
            <Button
              type="link"
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={(e) => e.stopPropagation()}
              title="Delete"
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const signupColumns: ColumnsType<ShiftSignup> = [
    {
      title: 'Email',
      dataIndex: 'userEmail',
      key: 'userEmail',
    },
    {
      title: 'Name',
      dataIndex: 'userName',
      key: 'userName',
      render: (name: string | null) => name || '--',
    },
    {
      title: 'Phone',
      key: 'phone',
      render: (_: unknown, record: ShiftSignup) =>
        record.userPhone || record.user?.phone || '--',
      responsive: ['md'],
    },
    {
      title: 'Source',
      dataIndex: 'signupSource',
      key: 'signupSource',
      width: 100,
      render: (source: string) => (
        <Tag color={SIGNUP_SOURCE_COLORS[source as keyof typeof SIGNUP_SOURCE_COLORS]}>
          {source}
        </Tag>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'signupDate',
      key: 'signupDate',
      render: (date: string) => dayjs(date).format('YYYY-MM-DD'),
      responsive: ['lg'],
    },
    {
      title: '',
      key: 'remove',
      width: 60,
      render: (_: unknown, record: ShiftSignup) =>
        record.status === 'CONFIRMED' ? (
          <Popconfirm title="Remove this volunteer?" onConfirm={() => handleRemoveSignup(record.id)}>
            <Button type="link" size="small" danger icon={<DeleteOutlined />} title="Remove" />
          </Popconfirm>
        ) : (
          <Tag color="red">Cancelled</Tag>
        ),
    },
  ];

  const cutOptions = cuts.map((c) => ({ value: c.id, label: c.name }));

  const shiftFormFields = (isEdit = false) => (
    <>
      <Form.Item
        name="title"
        label="Title"
        rules={[{ required: true, message: 'Title is required' }]}
      >
        <Input placeholder="e.g. Door Knocking, Phone Banking" />
      </Form.Item>
      <Form.Item name="description" label="Description">
        <Input.TextArea rows={3} placeholder="Shift details and instructions" />
      </Form.Item>
      <Row gutter={12}>
        <Col xs={24} sm={8}>
          <Form.Item
            name="date"
            label="Date"
            rules={[{ required: true, message: 'Date is required' }]}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={12} sm={8}>
          <Form.Item
            name="startTime"
            label="Start Time"
            rules={[{ required: true, message: 'Required' }]}
          >
            <TimePicker format="HH:mm" style={{ width: '100%' }} minuteStep={5} />
          </Form.Item>
        </Col>
        <Col xs={12} sm={8}>
          <Form.Item
            name="endTime"
            label="End Time"
            rules={[{ required: true, message: 'Required' }]}
          >
            <TimePicker format="HH:mm" style={{ width: '100%' }} minuteStep={5} />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item name="location" label="Location">
        <Input placeholder="e.g. Campaign HQ, 123 Main St" />
      </Form.Item>
      <Form.Item name="cutId" label="Area (Cut)">
        <Select
          options={cutOptions}
          placeholder="Assign a canvass area..."
          allowClear
          showSearch
          optionFilterProp="label"
        />
      </Form.Item>
      <Row gutter={12}>
        <Col xs={12} sm={8}>
          <Form.Item
            name="maxVolunteers"
            label="Max Volunteers"
            rules={[{ required: true, message: 'Required' }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={12} sm={8}>
          <Form.Item name="isPublic" label="Public" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Col>
        {isEdit && (
          <Col xs={12} sm={8}>
            <Form.Item name="status" label="Status">
              <Select options={statusOptions} />
            </Form.Item>
          </Col>
        )}
      </Row>
    </>
  );

  const { setPageHeader } = useOutletContext<AppOutletContext>();

  const headerActions = useMemo(() => (
    <Button
      type="primary"
      icon={<PlusOutlined />}
      onClick={() => {
        createForm.resetFields();
        setCreateModalOpen(true);
      }}
    >
      Create Shift
    </Button>
  ), [createForm]);

  useEffect(() => {
    setPageHeader({ title: 'Shifts', actions: headerActions });
    return () => setPageHeader(null);
  }, [setPageHeader, headerActions]);

  return (
    <>
      {/* Stats Row */}
      {stats && (
        <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
          <Col xs={12} sm={4}>
            <Card size="small">
              <Statistic title="Total" value={stats.total} prefix={<CalendarOutlined />} />
            </Card>
          </Col>
          <Col xs={12} sm={4}>
            <Card size="small">
              <Statistic title="Open" value={stats.open} valueStyle={{ color: '#52c41a' }} prefix={<CheckCircleOutlined />} />
            </Card>
          </Col>
          <Col xs={12} sm={4}>
            <Card size="small">
              <Statistic title="Full" value={stats.full} valueStyle={{ color: '#faad14' }} prefix={<StopOutlined />} />
            </Card>
          </Col>
          <Col xs={12} sm={4}>
            <Card size="small">
              <Statistic title="Cancelled" value={stats.cancelled} valueStyle={{ color: '#ff4d4f' }} prefix={<StopOutlined />} />
            </Card>
          </Col>
          <Col xs={12} sm={4}>
            <Card size="small">
              <Statistic title="Upcoming" value={stats.upcoming} prefix={<ClockCircleOutlined />} />
            </Card>
          </Col>
          <Col xs={12} sm={4}>
            <Card size="small">
              <Statistic title="Signups" value={stats.totalSignups} prefix={<TeamOutlined />} />
            </Card>
          </Col>
        </Row>
      )}

      {/* Filters */}
      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12} md={8}>
          <Input
            placeholder="Search title or location"
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            allowClear
          />
        </Col>
        <Col xs={12} sm={6} md={4}>
          <Select
            placeholder="Status"
            options={statusOptions}
            value={statusFilter}
            onChange={setStatusFilter}
            allowClear
            style={{ width: '100%' }}
          />
        </Col>
      </Row>

      {/* Table */}
      <Table<Shift>
        columns={columns}
        dataSource={shifts}
        rowKey="id"
        loading={loading}
        pagination={{
          current: pagination.page,
          pageSize: pagination.limit,
          total: pagination.total,
          showSizeChanger: true,
          showTotal: (total) => `${total} shifts`,
        }}
        onChange={handleTableChange}
        onRow={(record) => ({
          onClick: () => openSignups(record),
          style: { cursor: 'pointer' },
        })}
      />

      {/* Create Modal */}
      <Modal
        title="Create Shift"
        open={createModalOpen}
        destroyOnHidden
        width={560}
        onCancel={() => {
          setCreateModalOpen(false);
          createForm.resetFields();
        }}
        onOk={() => createForm.submit()}
        okText="Create"
      >
        <Form form={createForm} onFinish={handleCreate} layout="vertical">
          {shiftFormFields(false)}
        </Form>
      </Modal>

      {/* Edit Drawer */}
      <Drawer
        title="Edit Shift"
        open={editDrawerOpen}
        width={520}
        onClose={() => {
          setEditDrawerOpen(false);
          setEditingShift(null);
          editForm.resetFields();
        }}
        extra={
          <Button type="primary" onClick={() => editForm.submit()}>
            Save
          </Button>
        }
      >
        <Form form={editForm} onFinish={handleEdit} layout="vertical">
          {shiftFormFields(true)}
        </Form>
      </Drawer>

      {/* Signups Drawer */}
      <Drawer
        title={
          <Space>
            <TeamOutlined />
            <span>Signups — {signupsShift?.title}</span>
          </Space>
        }
        open={signupsDrawerOpen}
        width={640}
        onClose={() => {
          setSignupsDrawerOpen(false);
          setSignupsShift(null);
          setSignups([]);
          setAddEmail('');
          setAddName('');
        }}
        extra={
          <Button
            icon={<MailOutlined />}
            onClick={handleEmailAll}
            disabled={signups.filter((s) => s.status === 'CONFIRMED').length === 0}
          >
            Email All
          </Button>
        }
      >
        {signupsShift && (
          <Card size="small" style={{ marginBottom: 16 }}>
            <Row gutter={12}>
              <Col span={8}>
                <Text type="secondary">Date</Text>
                <br />
                <Text strong>{dayjs(signupsShift.date).format('YYYY-MM-DD')}</Text>
              </Col>
              <Col span={8}>
                <Text type="secondary">Time</Text>
                <br />
                <Text strong>{signupsShift.startTime} — {signupsShift.endTime}</Text>
              </Col>
              <Col span={8}>
                <Text type="secondary">Volunteers</Text>
                <br />
                <Text strong>
                  {signupsShift._count?.signups ?? signupsShift.currentVolunteers} / {signupsShift.maxVolunteers}
                </Text>
              </Col>
            </Row>
          </Card>
        )}

        <Table<ShiftSignup>
          columns={signupColumns}
          dataSource={signups.filter((s) => s.status === 'CONFIRMED')}
          rowKey="id"
          loading={signupsLoading}
          pagination={false}
          size="small"
        />

        <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
          <Input
            placeholder="Email"
            value={addEmail}
            onChange={(e) => setAddEmail(e.target.value)}
            style={{ flex: 2 }}
          />
          <Input
            placeholder="Name (optional)"
            value={addName}
            onChange={(e) => setAddName(e.target.value)}
            style={{ flex: 1 }}
          />
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={handleAddSignup}
            disabled={!addEmail.trim()}
          >
            Add
          </Button>
        </div>
      </Drawer>
    </>
  );
}
