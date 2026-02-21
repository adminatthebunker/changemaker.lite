import { useState, useEffect, useCallback, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Table,
  Button,
  Input,
  Select,
  Tag,
  Space,
  Drawer,
  Form,
  InputNumber,
  Popconfirm,
  message,
  Row,
  Col,
  DatePicker,
  Modal,
  Badge,
  Grid,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  SearchOutlined,
  CheckOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import dayjs from 'dayjs';
import { api } from '@/lib/api';
import { getUserRoles } from '@/utils/roles';
import type {
  User,
  UserRole,
  UserStatus,
  UsersListResponse,
  UsersListParams,
  CreateUserPayload,
  UpdateUserPayload,
  AppOutletContext,
} from '@/types/api';


const roleColors: Record<UserRole, string> = {
  SUPER_ADMIN: 'red',
  INFLUENCE_ADMIN: 'volcano',
  MAP_ADMIN: 'orange',
  USER: 'blue',
  TEMP: 'default',
};

const statusColors: Record<UserStatus, string> = {
  ACTIVE: 'green',
  INACTIVE: 'default',
  SUSPENDED: 'red',
  EXPIRED: 'orange',
  PENDING_VERIFICATION: 'purple',
  PENDING_APPROVAL: 'gold',
};

const roleOptions: { value: UserRole; label: string }[] = [
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
  { value: 'INFLUENCE_ADMIN', label: 'Influence Admin' },
  { value: 'MAP_ADMIN', label: 'Map Admin' },
  { value: 'USER', label: 'User' },
  { value: 'TEMP', label: 'Temp' },
];

const statusOptions: { value: UserStatus; label: string }[] = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'PENDING_VERIFICATION', label: 'Pending Verification' },
  { value: 'PENDING_APPROVAL', label: 'Pending Approval' },
];

export default function UsersPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const [users, setUsers] = useState<User[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [roleFilter, setRoleFilter] = useState<UserRole | undefined>();
  const [statusFilter, setStatusFilter] = useState<UserStatus | undefined>();
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [createForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectingUser, setRejectingUser] = useState<User | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  useEffect(() => {
    setPageHeader({ title: 'Users' });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  const getActiveDrawerWidth = () => {
    if (createDrawerOpen) return 520;
    if (editDrawerOpen) return 520;
    return 0;
  };

  const activeDrawerWidth = getActiveDrawerWidth();

  const handleSearchChange = (value: string) => {
    setSearch(value);
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
  };

  useEffect(() => {
    return () => clearTimeout(searchTimerRef.current);
  }, []);

  const fetchUsers = useCallback(async (params?: UsersListParams) => {
    setLoading(true);
    try {
      const { data } = await api.get<UsersListResponse>('/users', {
        params: {
          page: params?.page ?? pagination.page,
          limit: params?.limit ?? pagination.limit,
          search: params?.search ?? (debouncedSearch || undefined),
          role: params?.role ?? roleFilter,
          status: params?.status ?? statusFilter,
        },
      });
      setUsers(data.users);
      setPagination(data.pagination);
    } catch {
      message.error('Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.limit, debouncedSearch, roleFilter, statusFilter]);

  useEffect(() => {
    fetchUsers({ page: 1 });
  }, [debouncedSearch, roleFilter, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTableChange = (pag: TablePaginationConfig) => {
    fetchUsers({ page: pag.current ?? 1, limit: pag.pageSize ?? 20 });
  };

  const handleCreate = async (values: CreateUserPayload & { expiresAtDate?: dayjs.Dayjs }) => {
    try {
      const payload: CreateUserPayload = { ...values };
      if (values.expiresAtDate) {
        payload.expiresAt = values.expiresAtDate.toISOString();
      }
      delete (payload as unknown as Record<string, unknown>).expiresAtDate;
      await api.post('/users', payload);
      message.success('User created');
      setCreateDrawerOpen(false);
      createForm.resetFields();
      fetchUsers({ page: 1 });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Failed to create user';
      message.error(msg);
    }
  };

  const handleEdit = async (values: UpdateUserPayload & { expiresAtDate?: dayjs.Dayjs | null }) => {
    if (!editingUser) return;
    try {
      const payload: UpdateUserPayload = { ...values };
      if (values.expiresAtDate) {
        payload.expiresAt = values.expiresAtDate.toISOString();
      } else if (values.expiresAtDate === null) {
        payload.expiresAt = null;
      }
      delete (payload as unknown as Record<string, unknown>).expiresAtDate;
      // Remove empty password
      if (!payload.password) delete payload.password;
      await api.put(`/users/${editingUser.id}`, payload);
      message.success('User updated');
      setEditDrawerOpen(false);
      setEditingUser(null);
      editForm.resetFields();
      fetchUsers();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || 'Failed to update user';
      message.error(msg);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/users/${id}`);
      message.success('User deleted');
      fetchUsers();
    } catch {
      message.error('Failed to delete user');
    }
  };

  const handleApprove = async (user: User) => {
    try {
      await api.post(`/users/${user.id}/approve`);
      message.success(`${user.name || user.email} approved`);
      fetchUsers();
    } catch {
      message.error('Failed to approve user');
    }
  };

  const handleReject = async () => {
    if (!rejectingUser) return;
    try {
      await api.post(`/users/${rejectingUser.id}/reject`, {
        reason: rejectReason || undefined,
      });
      message.success(`${rejectingUser.name || rejectingUser.email} rejected`);
      setRejectModalOpen(false);
      setRejectingUser(null);
      setRejectReason('');
      fetchUsers();
    } catch {
      message.error('Failed to reject user');
    }
  };

  const openEdit = (user: User) => {
    setEditingUser(user);
    const roles = getUserRoles(user);
    editForm.setFieldsValue({
      email: user.email,
      name: user.name,
      phone: user.phone,
      role: user.role,
      roles,
      status: user.status,
      expireDays: user.expireDays,
      expiresAtDate: user.expiresAt ? dayjs(user.expiresAt) : null,
    });
    setEditDrawerOpen(true);
  };

  // Count pending approval users
  const pendingCount = users.filter(u => u.status === 'PENDING_APPROVAL').length;

  const columns: ColumnsType<User> = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (name: string | null) => name || '--',
    },
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
    },
    {
      title: 'Roles',
      key: 'roles',
      responsive: ['md'] as any,
      render: (_: unknown, record: User) => {
        const roles = getUserRoles(record);
        return (
          <Space size={2} wrap>
            {roles.map((r) => (
              <Tag key={r} color={roleColors[r]}>{r.replace(/_/g, ' ')}</Tag>
            ))}
          </Space>
        );
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: UserStatus) => (
        <Tag color={statusColors[status]}>{status.replace(/_/g, ' ')}</Tag>
      ),
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (date: string) => dayjs(date).format('YYYY-MM-DD'),
      responsive: ['md'],
    },
    {
      title: 'Last Login',
      dataIndex: 'lastLoginAt',
      key: 'lastLoginAt',
      render: (date: string | null) =>
        date ? dayjs(date).format('YYYY-MM-DD HH:mm') : '--',
      responsive: ['lg'],
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: unknown, record: User) => (
        <Space>
          {record.status === 'PENDING_APPROVAL' && (
            <>
              <Popconfirm
                title="Approve this user?"
                description="They will be able to log in."
                onConfirm={() => handleApprove(record)}
              >
                <Button type="link" size="small" icon={<CheckOutlined />} style={{ color: '#52c41a' }} />
              </Popconfirm>
              <Button
                type="link"
                size="small"
                danger
                icon={<CloseOutlined />}
                onClick={() => {
                  setRejectingUser(record);
                  setRejectReason('');
                  setRejectModalOpen(true);
                }}
              />
            </>
          )}
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEdit(record)}
          />
          <Popconfirm
            title="Delete this user?"
            onConfirm={() => handleDelete(record.id)}
          >
            <Button type="link" size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const createRoleValue = Form.useWatch('role', createForm);
  const editRoleValue = Form.useWatch('role', editForm);

  return (
    <>
      {/* Main Content Container - shifts when drawer opens */}
      <div
        style={{
          marginRight: isMobile ? 0 : activeDrawerWidth,
          transition: 'margin-right 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      >
        <Row justify="space-between" align="middle" style={{ marginBottom: 16 }}>
          <Col>
            {pendingCount > 0 && (
              <Badge count={pendingCount} style={{ backgroundColor: '#faad14' }} />
            )}
          </Col>
          <Col>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setCreateDrawerOpen(true)}
            >
              Create User
            </Button>
          </Col>
        </Row>

        <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
          <Col xs={24} sm={10} md={8}>
            <Input
              placeholder="Search by name or email"
              prefix={<SearchOutlined />}
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              allowClear
            />
          </Col>
          <Col xs={12} sm={7} md={4}>
            <Select
              placeholder="Role"
              options={roleOptions}
              value={roleFilter}
              onChange={setRoleFilter}
              allowClear
              style={{ width: '100%' }}
            />
          </Col>
          <Col xs={12} sm={7} md={4}>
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

        <Table<User>
          columns={columns}
          dataSource={users}
          rowKey="id"
          loading={loading}
          pagination={{
            current: pagination.page,
            pageSize: pagination.limit,
            total: pagination.total,
            showSizeChanger: true,
            showTotal: (total) => `${total} users`,
          }}
          onChange={handleTableChange}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No users found' }}
        />
      </div>

      {/* Create Drawer */}
      <Drawer
        title="Create User"
        open={createDrawerOpen}
        placement="right"
        width={isMobile ? '100%' : 520}
        mask={isMobile}
        destroyOnClose
        {...(!isMobile && { rootStyle: { top: 64, height: 'calc(100vh - 64px)' } })}
        onClose={() => {
          setCreateDrawerOpen(false);
          createForm.resetFields();
        }}
        footer={
          <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button onClick={() => {
              setCreateDrawerOpen(false);
              createForm.resetFields();
            }}>
              Cancel
            </Button>
            <Button type="primary" onClick={() => createForm.submit()}>
              Create User
            </Button>
          </Space>
        }
      >
        <Form form={createForm} onFinish={handleCreate} layout="vertical">
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true, message: 'Email is required' },
              { type: 'email', message: 'Invalid email' },
            ]}
          >
            <Input placeholder="jane@example.com" />
          </Form.Item>
          <Form.Item
            name="password"
            label="Password"
            rules={[
              { required: true, message: 'Password is required' },
              { min: 8, message: 'Minimum 8 characters' },
            ]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item name="name" label="Name">
            <Input placeholder="Full Name" />
          </Form.Item>
          <Form.Item name="phone" label="Phone">
            <Input placeholder="+1 555 000 0000" />
          </Form.Item>
          <Form.Item name="roles" label="Roles" initialValue={['USER']}>
            <Select
              mode="multiple"
              options={roleOptions}
              placeholder="Select roles"
            />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="role" label="Primary Role" initialValue="USER">
                <Select options={roleOptions} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="status" label="Status" initialValue="ACTIVE">
                <Select options={statusOptions} />
              </Form.Item>
            </Col>
          </Row>
          {createRoleValue === 'TEMP' && (
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="expiresAtDate" label="Expires At">
                  <DatePicker style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="expireDays" label="Expire Days">
                  <InputNumber min={1} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>
          )}
        </Form>
      </Drawer>

      {/* Edit Drawer */}
      <Drawer
        title="Edit User"
        open={editDrawerOpen}
        placement="right"
        width={isMobile ? '100%' : 520}
        mask={isMobile}
        destroyOnClose
        {...(!isMobile && { rootStyle: { top: 64, height: 'calc(100vh - 64px)' } })}
        onClose={() => {
          setEditDrawerOpen(false);
          setEditingUser(null);
          editForm.resetFields();
        }}
        footer={
          <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button onClick={() => {
              setEditDrawerOpen(false);
              setEditingUser(null);
              editForm.resetFields();
            }}>
              Cancel
            </Button>
            <Button type="primary" onClick={() => editForm.submit()}>
              Save Changes
            </Button>
          </Space>
        }
      >
        <Form form={editForm} onFinish={handleEdit} layout="vertical">
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true, message: 'Email is required' },
              { type: 'email', message: 'Invalid email' },
            ]}
          >
            <Input placeholder="jane@example.com" />
          </Form.Item>
          <Form.Item
            name="password"
            label="Password"
            help="Leave blank to keep current password"
          >
            <Input.Password />
          </Form.Item>
          <Form.Item name="name" label="Name">
            <Input placeholder="Full Name" />
          </Form.Item>
          <Form.Item name="phone" label="Phone">
            <Input placeholder="+1 555 000 0000" />
          </Form.Item>
          <Form.Item name="roles" label="Roles">
            <Select
              mode="multiple"
              options={roleOptions}
              placeholder="Select roles"
            />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="role" label="Primary Role">
                <Select options={roleOptions} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="status" label="Status">
                <Select options={statusOptions} />
              </Form.Item>
            </Col>
          </Row>
          {editRoleValue === 'TEMP' && (
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="expiresAtDate" label="Expires At">
                  <DatePicker style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="expireDays" label="Expire Days">
                  <InputNumber min={1} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>
          )}
        </Form>
      </Drawer>

      {/* Reject Modal */}
      <Modal
        title={`Reject ${rejectingUser?.name || rejectingUser?.email || 'User'}?`}
        open={rejectModalOpen}
        onCancel={() => {
          setRejectModalOpen(false);
          setRejectingUser(null);
          setRejectReason('');
        }}
        onOk={handleReject}
        okText="Reject"
        okButtonProps={{ danger: true }}
      >
        <Input.TextArea
          placeholder="Optional reason for rejection"
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          rows={3}
        />
      </Modal>
    </>
  );
}
