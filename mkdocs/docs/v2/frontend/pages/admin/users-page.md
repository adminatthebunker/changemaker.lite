# UsersPage

## Overview

The UsersPage provides comprehensive user management with full CRUD operations, pagination, search, filtering, and role-based access control. It serves as the primary interface for managing all system users including admins, volunteers, and temporary users.

**Route:** `/app/users`
**Component:** `admin/src/pages/UsersPage.tsx` (400+ lines)
**Auth Required:** Yes (SUPER_ADMIN, INFLUENCE_ADMIN, MAP_ADMIN)
**Layout:** AppLayout

## Screenshot

[Screenshot: Users table with columns for Email, Name, Role (color-coded tags), Status (green/red/orange tags), Created At, and Actions. Top bar has search input, role filter dropdown, status filter dropdown, and "Create User" button. Each row has Edit and Delete icons. Pagination controls at bottom showing "20 per page" and navigation.]

## Features

- **Full CRUD operations** — Create, Read, Update, Delete users
- **Advanced search** — Debounced search by email/name (300ms delay)
- **Dual filtering** — Filter by role AND status simultaneously
- **Pagination** — Configurable page size (20 per page default)
- **Color-coded roles** — Visual role identification with Ant Design tags
  - SUPER_ADMIN: red
  - INFLUENCE_ADMIN: volcano (orange-red)
  - MAP_ADMIN: orange
  - USER: blue
  - TEMP: default (gray)
- **Status indicators** — Color-coded status tags
  - ACTIVE: green
  - INACTIVE: gray
  - SUSPENDED: red
  - EXPIRED: orange
- **Temp user management** — Create temporary users with expiration dates
- **DatePicker for expiration** — Visual calendar for setting expiry
- **Optimistic UI** — Immediate feedback on actions
- **Responsive table** — Mobile-friendly with scroll overflow

## User Workflow

### Creating a User

1. Click **"Create User"** button (top right)
2. Modal opens with form fields:
   - Email (required)
   - Name (optional)
   - Phone (optional)
   - Password (required, auto-generated option available)
   - Role (dropdown: Super Admin, Influence Admin, Map Admin, User, Temp)
   - Status (dropdown: Active, Inactive, Suspended, Expired)
   - Expiration Date (optional, for TEMP users)
3. Fill out form fields
4. Click **"Create"**
5. Success message: "User created"
6. Modal closes, table refreshes to page 1

### Editing a User

1. Click **Edit icon** in Actions column
2. Modal opens with pre-populated form
3. Modify fields (password optional, leave blank to keep existing)
4. Click **"Save"**
5. Success message: "User updated"
6. Modal closes, table data refreshes

### Deleting a User

1. Click **Delete icon** in Actions column
2. Popconfirm appears: "Are you sure you want to delete this user?"
3. Click **"Yes"**
4. Success message: "User deleted"
5. Table data refreshes

### Searching Users

1. Type in search input (top left)
2. Wait 300ms (debounce delay)
3. Table automatically filters results
4. Search matches email OR name (case-insensitive)
5. Resets to page 1 automatically

### Filtering by Role/Status

1. Select role from **Role Filter** dropdown
2. OR/AND select status from **Status Filter** dropdown
3. Table automatically filters results
4. Filters combine with search (all must match)
5. Resets to page 1 automatically

## Component Breakdown

### Ant Design Components Used

- **Table** — Main data table with columns, pagination, sorting
- **Button** — Create User, modal actions (Create, Save, Cancel)
- **Input** — Search input, text fields (email, name, phone, password)
- **Select** — Role and status dropdowns
- **Tag** — Color-coded role and status indicators
- **Space** — Action button grouping
- **Modal** — Create and edit user forms
- **Form** — Form validation and submission
- **InputNumber** — Expire days input
- **DatePicker** — Expiration date picker
- **Popconfirm** — Delete confirmation
- **message** — Toast notifications (success, error)
- **Typography.Title** — Page heading
- **Row, Col** — Responsive form layout

### Table Columns

| Column | Key | Render | Sortable |
|--------|-----|--------|----------|
| Email | `email` | Plain text | No |
| Name | `name` | Plain text | No |
| Role | `role` | Color-coded Tag | No |
| Status | `status` | Color-coded Tag | No |
| Created At | `createdAt` | Formatted date (MMM DD, YYYY) | No |
| Actions | - | Edit + Delete icons | No |

**Column Configuration:**

```typescript
const columns: ColumnsType<User> = [
  {
    title: 'Email',
    dataIndex: 'email',
    key: 'email',
  },
  {
    title: 'Name',
    dataIndex: 'name',
    key: 'name',
    render: (text: string) => text || '—',
  },
  {
    title: 'Role',
    dataIndex: 'role',
    key: 'role',
    render: (role: UserRole) => (
      <Tag color={roleColors[role]}>{role.replace('_', ' ')}</Tag>
    ),
  },
  {
    title: 'Status',
    dataIndex: 'status',
    key: 'status',
    render: (status: UserStatus) => (
      <Tag color={statusColors[status]}>{status}</Tag>
    ),
  },
  {
    title: 'Created At',
    dataIndex: 'createdAt',
    key: 'createdAt',
    render: (date: string) => dayjs(date).format('MMM DD, YYYY'),
  },
  {
    title: 'Actions',
    key: 'actions',
    render: (_, record: User) => (
      <Space>
        <Button
          type="link"
          icon={<EditOutlined />}
          onClick={() => handleEditClick(record)}
        />
        <Popconfirm
          title="Are you sure you want to delete this user?"
          onConfirm={() => handleDelete(record.id)}
        >
          <Button type="link" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>
    ),
  },
];
```

## State Management

### Local State

```typescript
const [users, setUsers] = useState<User[]>([]);
const [pagination, setPagination] = useState({
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0
});
const [loading, setLoading] = useState(false);
const [search, setSearch] = useState('');
const [debouncedSearch, setDebouncedSearch] = useState('');
const [roleFilter, setRoleFilter] = useState<UserRole | undefined>();
const [statusFilter, setStatusFilter] = useState<UserStatus | undefined>();
const [createModalOpen, setCreateModalOpen] = useState(false);
const [editModalOpen, setEditModalOpen] = useState(false);
const [editingUser, setEditingUser] = useState<User | null>(null);
const [createForm] = Form.useForm();
const [editForm] = Form.useForm();
const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
```

### Zustand Stores Used

- **auth.store** — Not directly used, but auth context ensures only admins access page

### Search Debouncing

```typescript
const handleSearchChange = (value: string) => {
  setSearch(value);
  clearTimeout(searchTimerRef.current);
  searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
};

useEffect(() => {
  return () => clearTimeout(searchTimerRef.current);
}, []);
```

**Why 300ms?**

- **Fast enough** — Users perceive instant response
- **Reduces API calls** — Prevents API spam during typing
- **Balances UX** — Not too slow (500ms+ feels laggy)

## API Integration

### Endpoints Used

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/users` | List users with pagination/filters |
| POST | `/api/users` | Create new user |
| PUT | `/api/users/:id` | Update user |
| DELETE | `/api/users/:id` | Delete user |

### Fetch Users (with Filters)

```typescript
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
```

**Response Format:**

```json
{
  "users": [
    {
      "id": "clx1234567890",
      "email": "admin@example.com",
      "name": "Admin User",
      "phone": "+1234567890",
      "role": "SUPER_ADMIN",
      "status": "ACTIVE",
      "createdAt": "2026-01-15T12:00:00.000Z",
      "updatedAt": "2026-02-11T15:30:00.000Z",
      "expiresAt": null,
      "lastLoginAt": "2026-02-11T10:00:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "totalPages": 3
  }
}
```

### Create User

```typescript
const handleCreate = async (values: CreateUserPayload & { expiresAtDate?: dayjs.Dayjs }) => {
  try {
    const payload: CreateUserPayload = { ...values };
    if (values.expiresAtDate) {
      payload.expiresAt = values.expiresAtDate.toISOString();
    }
    delete (payload as unknown as Record<string, unknown>).expiresAtDate;
    await api.post('/users', payload);
    message.success('User created');
    setCreateModalOpen(false);
    createForm.resetFields();
    fetchUsers({ page: 1 });
  } catch (err: unknown) {
    const msg =
      (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message || 'Failed to create user';
    message.error(msg);
  }
};
```

**Request Payload:**

```json
{
  "email": "newuser@example.com",
  "name": "New User",
  "phone": "+1234567890",
  "password": "SecurePassword123!",
  "role": "USER",
  "status": "ACTIVE",
  "expiresAt": "2026-03-15T23:59:59.000Z"
}
```

### Update User

```typescript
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
    await api.put(`/users/${editingUser.id}`, payload);
    message.success('User updated');
    setEditModalOpen(false);
    editForm.resetFields();
    fetchUsers();
  } catch (err: unknown) {
    const msg =
      (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message || 'Failed to update user';
    message.error(msg);
  }
};
```

**Update Payload (Partial):**

```json
{
  "name": "Updated Name",
  "role": "MAP_ADMIN",
  "status": "ACTIVE"
}
```

**Note:** Password is optional in updates. Leave blank to keep existing password.

### Delete User

```typescript
const handleDelete = async (id: string) => {
  try {
    await api.delete(`/users/${id}`);
    message.success('User deleted');
    fetchUsers();
  } catch {
    message.error('Failed to delete user');
  }
};
```

## Form Validation

### Create User Form Rules

```typescript
<Form.Item
  name="email"
  label="Email"
  rules={[
    { required: true, message: 'Email is required' },
    { type: 'email', message: 'Invalid email address' },
  ]}
>
  <Input placeholder="user@example.com" />
</Form.Item>

<Form.Item
  name="password"
  label="Password"
  rules={[
    { required: true, message: 'Password is required' },
    { min: 12, message: 'Password must be at least 12 characters' },
    {
      pattern: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      message: 'Password must contain uppercase, lowercase, and digit'
    },
  ]}
>
  <Input.Password placeholder="Min 12 chars, uppercase, lowercase, digit" />
</Form.Item>

<Form.Item
  name="role"
  label="Role"
  rules={[{ required: true, message: 'Role is required' }]}
>
  <Select options={roleOptions} />
</Form.Item>
```

**Password Policy:**

- Minimum 12 characters
- At least one uppercase letter
- At least one lowercase letter
- At least one digit

### Edit User Form Rules

Same as create form, but password is optional:

```typescript
<Form.Item
  name="password"
  label="Password"
  extra="Leave blank to keep existing password"
  rules={[
    { min: 12, message: 'Password must be at least 12 characters' },
    {
      pattern: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      message: 'Password must contain uppercase, lowercase, and digit'
    },
  ]}
>
  <Input.Password placeholder="Min 12 chars (leave blank to keep existing)" />
</Form.Item>
```

## Performance Considerations

### Debounced Search

Prevents excessive API calls during typing:

```typescript
const handleSearchChange = (value: string) => {
  setSearch(value);
  clearTimeout(searchTimerRef.current);
  searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
};
```

**Performance Impact:**

- **Without debounce:** 10 keystrokes = 10 API calls
- **With 300ms debounce:** 10 keystrokes = 1-2 API calls (significant reduction)

### useCallback for fetchUsers

Prevents unnecessary re-creation of fetch function:

```typescript
const fetchUsers = useCallback(async (params?: UsersListParams) => {
  // ... fetch logic
}, [pagination.page, pagination.limit, debouncedSearch, roleFilter, statusFilter]);
```

**Why useCallback?**

- **Memoization** — Function reference stays stable unless dependencies change
- **Prevents re-renders** — Child components can use `React.memo` effectively
- **useEffect optimization** — Avoids infinite loops in useEffect

### Pagination

Server-side pagination reduces memory usage:

- **Client-side (bad):** Fetch all 10,000 users → Paginate in browser → High memory usage
- **Server-side (good):** Fetch 20 users per page → Low memory usage

## Responsive Design

### Table Scroll

Table uses horizontal scroll on mobile:

```typescript
<Table
  columns={columns}
  dataSource={users}
  scroll={{ x: 'max-content' }}
  loading={loading}
  pagination={{
    current: pagination.page,
    pageSize: pagination.limit,
    total: pagination.total,
    showSizeChanger: true,
    showTotal: (total) => `Total ${total} users`,
  }}
  onChange={handleTableChange}
/>
```

### Modal Forms

Forms use responsive columns:

```typescript
<Row gutter={16}>
  <Col xs={24} sm={12}>
    <Form.Item label="Email" name="email">
      <Input />
    </Form.Item>
  </Col>
  <Col xs={24} sm={12}>
    <Form.Item label="Name" name="name">
      <Input />
    </Form.Item>
  </Col>
</Row>
```

**Mobile:** Fields stack vertically (xs={24})
**Tablet+:** Fields display side-by-side (sm={12})

## Troubleshooting

### Search Not Working

**Problem:** Typing in search input doesn't filter results.

**Diagnosis:**

1. Check `debouncedSearch` value in React DevTools
2. Verify `fetchUsers` is called after 300ms delay
3. Check network tab for API call with `search` param

**Solution:**

```typescript
useEffect(() => {
  fetchUsers({ page: 1 });
}, [debouncedSearch, roleFilter, statusFilter]);
```

Ensure `debouncedSearch` is in dependency array, not `search`.

---

### "Failed to load users" Error

**Problem:** Table shows error message.

**Diagnosis:**

Check API response:

```bash
curl -H "Authorization: Bearer <token>" \
  "http://api.cmlite.org/api/users?page=1&limit=20"
```

**Common Issues:**

1. **401 Unauthorized** — Token expired
2. **403 Forbidden** — User lacks admin role
3. **500 Internal Server Error** — Database connection issue

---

### Delete Confirmation Not Appearing

**Problem:** Click delete icon but nothing happens.

**Diagnosis:**

Check Popconfirm component:

```tsx
<Popconfirm
  title="Are you sure you want to delete this user?"
  onConfirm={() => handleDelete(record.id)}
  okText="Yes"
  cancelText="No"
>
  <Button type="link" danger icon={<DeleteOutlined />} />
</Popconfirm>
```

**Solution:**

Ensure Popconfirm wraps the button, not the other way around.

---

### Modal Form Not Resetting

**Problem:** Open create modal, enter data, close modal, reopen → old data still there.

**Solution:**

Reset form on modal close:

```typescript
<Modal
  title="Create User"
  open={createModalOpen}
  onCancel={() => {
    setCreateModalOpen(false);
    createForm.resetFields();  // Reset form on close
  }}
  onOk={() => createForm.submit()}
>
  <Form form={createForm} onFinish={handleCreate}>
    {/* form fields */}
  </Form>
</Modal>
```

## Related Documentation

- [Users Module](/v2/backend/modules/users.md) — Backend API reference
- [Auth Module](/v2/backend/modules/auth.md) — Authentication system
- [AppLayout Component](/v2/frontend/components/app-layout.md) — Layout wrapper
- [Auth Store](/v2/frontend/stores/auth-store.md) — Authentication state
- [API Client](/v2/frontend/lib/api.md) — Axios instance with interceptors
- [User Guide: User Management](/v2/user-guides/user-management-guide.md) — Admin guide
