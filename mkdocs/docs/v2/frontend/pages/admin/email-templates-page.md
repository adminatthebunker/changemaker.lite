# EmailTemplatesPage

## Overview

**File:** `admin/src/pages/EmailTemplatesPage.tsx`
**Route:** `/app/email-templates`
**Role Requirements:** `SUPER_ADMIN`, `INFLUENCE_ADMIN`, `MAP_ADMIN`

EmailTemplatesPage is the email template management interface for the V2 system. It provides CRUD operations for email templates used throughout the platform (campaigns, shifts, notifications), with versioning support, test email functionality, and categorization. The page manages HTML + text content templates with variable substitution for dynamic content.

The page integrates with the email template system to provide:
- Template library with search and filtering
- Category organization (Influence, Map, System)
- Active/inactive status management
- Test email sending with sample data
- Version history with rollback capability
- System template protection (cannot delete)

**Key Components:**
- Ant Design Table for template list with pagination
- Input with 300ms debounced search
- Select filters for category and active status
- TestEmailModal for sending test emails
- VersionHistoryDrawer for viewing and restoring previous versions
- Action buttons (Edit, Test, Versions, Delete)

---

## Screenshot

**[Screenshot: EmailTemplatesPage showing template list with search bar, category/active filters, and table with columns for Name, Category, Subject, Active status, Updated timestamp, and Actions (Edit, Test, Versions, Delete buttons). System templates show SYSTEM tag and no delete button.]**

---

## Features

### Core Features

1. **Template List Management**
   - Paginated table showing all email templates (default 20 per page)
   - Name column shows template name + key, system templates marked with blue SYSTEM tag
   - Category column color-coded (blue=Influence, green=Map, purple=System)
   - Subject line preview (truncated to 50 chars)
   - Active/Inactive badge status
   - Relative timestamp (e.g., "2 hours ago")
   - Four action buttons per row (Edit, Test, Versions, Delete)

2. **Search & Filtering**
   - Real-time search by name or key (300ms debounce)
   - Category filter dropdown (All, Influence, Map, System)
   - Active status filter (All, Active, Inactive)
   - Filters trigger automatic refetch with page reset to 1

3. **Template Actions**
   - **Edit:** Navigate to full-screen Monaco editor (`/app/email-templates/:id/edit`)
   - **Test:** Open modal to send test email with sample data
   - **Versions:** Open drawer showing version history with rollback options
   - **Delete:** Popconfirm with warning (only for non-system templates)

4. **Pagination Controls**
   - Page size options: 10, 20, 50, 100
   - Show total count (e.g., "Total 15 templates")
   - Current page and page size preserved during search/filter operations

5. **System Template Protection**
   - System templates (`isSystem: true`) cannot be deleted
   - Delete button hidden for system templates
   - Blue SYSTEM tag displayed in name column

6. **Test Email Modal**
   - Fill in variable values with form inputs
   - Send test email to specified recipient
   - Uses template's current HTML + text content
   - Success message on send

7. **Version History**
   - Drawer showing all historical versions
   - View previous subject lines, HTML, and text content
   - Rollback to any previous version
   - Refetches template list after rollback

---

## User Workflow

### Viewing Templates

1. **Navigate to page:** Admin sidebar → Email → Templates
2. **Browse templates:** Table shows all templates with pagination
3. **View details:** Click on template name or use filters to narrow list
4. **Check status:** Green "Active" badge = enabled, gray "Inactive" badge = disabled

### Searching Templates

1. **Enter search query:** Type in search bar (name or key)
2. **Debounced search:** 300ms delay prevents excessive API calls
3. **Clear search:** Click X icon or clear input
4. **Results update:** Table refreshes with matching templates, page resets to 1

### Filtering Templates

1. **Select category:** Choose from All, Influence, Map, System dropdown
2. **Select active status:** Choose from All, Active, Inactive dropdown
3. **Combined filters:** Search + category + active status work together
4. **Reset filters:** Change dropdowns back to "All" or clear search

### Editing Template

1. **Click Edit button:** Opens full-screen Monaco editor in new route
2. **Modify content:** Edit subject line, HTML, and text content
3. **Save changes:** Ctrl+S or click Save button (creates new version)
4. **Return to list:** Browser back button or navigate away

### Testing Email

1. **Click Test button:** Opens TestEmailModal
2. **Fill in variables:** Enter sample data for template variables
3. **Enter recipient:** Provide email address for test
4. **Send test:** Click Send button
5. **Check result:** Success message or error message
6. **Verify email:** Check recipient inbox (or MailHog in dev mode)

### Viewing Version History

1. **Click Versions button:** Opens VersionHistoryDrawer on right side
2. **Browse versions:** See all historical versions with timestamps
3. **View version details:** Expand version to see full content
4. **Rollback (if needed):** Click Rollback button to restore previous version
5. **Close drawer:** Click X or click outside drawer

### Deleting Template

1. **Verify not system template:** Check for absence of SYSTEM tag
2. **Click Delete button:** Opens Popconfirm dialog
3. **Read warning:** "This action cannot be undone"
4. **Confirm deletion:** Click OK in popconfirm
5. **Template removed:** Table refreshes, template no longer shown

---

## Component Breakdown

### Table Component

```typescript
<Table
  columns={columns}
  dataSource={templates}
  rowKey="id"
  loading={loading}
  onChange={handleTableChange}
  pagination={{
    current: pagination.page,
    pageSize: pagination.limit,
    total: pagination.total,
    showSizeChanger: true,
    showTotal: (total) => `Total ${total} templates`,
    pageSizeOptions: ['10', '20', '50', '100'],
  }}
  scroll={{ x: 'max-content' }}
/>
```

**Column Configuration:**

| Column | Dataindex | Responsive | Render Logic |
|--------|-----------|------------|--------------|
| Name | name | Always visible | Shows name + key, SYSTEM tag for system templates |
| Category | category | Hidden on mobile (`['md']`) | Color-coded tag (blue/green/purple) |
| Subject | subjectLine | Hidden on small tablets (`['lg']`) | Truncated to 50 chars with ellipsis |
| Active | isActive | Hidden on mobile | Badge (success or default) |
| Updated | updatedAt | Hidden on mobile | Relative time with dayjs fromNow() |
| Actions | - | Fixed right, 280px | Edit, Test, Versions, Delete buttons |

### Search Input

```typescript
<Input
  placeholder="Search by name or key..."
  prefix={<SearchOutlined />}
  value={search}
  onChange={(e) => handleSearchChange(e.target.value)}
  style={{ width: 300 }}
  allowClear
/>
```

**Debounce Logic:**
```typescript
const handleSearchChange = (value: string) => {
  setSearch(value);  // Update input immediately
  clearTimeout(searchTimerRef.current);
  searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
};
```

### Category Filter

```typescript
<Select
  value={categoryFilter}
  onChange={setCategoryFilter}
  options={categoryOptions}
  style={{ width: 180 }}
/>
```

**Options:**
```typescript
const categoryOptions = [
  { value: 'ALL', label: 'All Categories' },
  { value: 'INFLUENCE', label: 'Influence' },
  { value: 'MAP', label: 'Map' },
  { value: 'SYSTEM', label: 'System' },
];
```

### Active Status Filter

```typescript
<Select
  value={activeFilter}
  onChange={setActiveFilter}
  options={activeOptions}
  style={{ width: 150 }}
/>
```

**Options:**
```typescript
const activeOptions = [
  { value: 'ALL', label: 'All Status' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];
```

### Action Buttons

```typescript
<Space wrap>
  <Button
    type="link"
    size="small"
    icon={<EditOutlined />}
    onClick={() => navigate(`/app/email-templates/${record.id}/edit`)}
  >
    Edit
  </Button>
  <Button
    type="link"
    size="small"
    icon={<MailOutlined />}
    onClick={() => openTestEmailModal(record)}
  >
    Test
  </Button>
  <Button
    type="link"
    size="small"
    icon={<HistoryOutlined />}
    onClick={() => openVersionDrawer(record)}
  >
    Versions
  </Button>
  {!record.isSystem && (
    <Popconfirm
      title="Delete template?"
      description="This action cannot be undone."
      onConfirm={() => handleDelete(record.id)}
    >
      <Button type="link" size="small" danger icon={<DeleteOutlined />}>
        Delete
      </Button>
    </Popconfirm>
  )}
</Space>
```

### TestEmailModal

**Props:**
- `open: boolean` - Modal visibility
- `template: EmailTemplate` - Template to test
- `onClose: () => void` - Close callback
- `onSuccess: () => void` - Success callback

**Usage:**
```typescript
<TestEmailModal
  open={testModalOpen}
  template={selectedTemplate}
  onClose={() => {
    setTestModalOpen(false);
    setSelectedTemplate(null);
  }}
  onSuccess={() => {
    message.success('Test email sent successfully');
    setTestModalOpen(false);
    setSelectedTemplate(null);
  }}
/>
```

### VersionHistoryDrawer

**Props:**
- `open: boolean` - Drawer visibility
- `templateId: string` - Template ID
- `templateName: string` - Template name for header
- `onClose: () => void` - Close callback
- `onRollbackSuccess: () => void` - Rollback success callback

**Usage:**
```typescript
<VersionHistoryDrawer
  open={versionDrawerOpen}
  templateId={selectedTemplate.id}
  templateName={selectedTemplate.name}
  onClose={() => {
    setVersionDrawerOpen(false);
    setSelectedTemplate(null);
  }}
  onRollbackSuccess={() => {
    fetchTemplates();  // Refresh list
    setVersionDrawerOpen(false);
    setSelectedTemplate(null);
  }}
/>
```

---

## State Management

### Local State

**Template List State:**
```typescript
const [templates, setTemplates] = useState<EmailTemplate[]>([]);
const [pagination, setPagination] = useState<PaginationMeta>({
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0
});
const [loading, setLoading] = useState(false);
```

**Search & Filter State:**
```typescript
const [search, setSearch] = useState('');  // Input value (immediate)
const [debouncedSearch, setDebouncedSearch] = useState('');  // API query (300ms delay)
const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
const [categoryFilter, setCategoryFilter] = useState<EmailTemplateCategory | 'ALL'>('ALL');
const [activeFilter, setActiveFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
```

**Modal State:**
```typescript
const [testModalOpen, setTestModalOpen] = useState(false);
const [selectedTemplate, setSelectedTemplate] = useState<EmailTemplate | null>(null);
const [versionDrawerOpen, setVersionDrawerOpen] = useState(false);
```

### Data Fetching

**Fetch Templates Function:**
```typescript
const fetchTemplates = useCallback(
  async (params?: EmailTemplatesListParams) => {
    setLoading(true);
    try {
      const { data } = await api.get<EmailTemplatesListResponse>('/email-templates', {
        params: {
          page: params?.page ?? 1,
          limit: params?.limit ?? 20,
          search: params?.search ?? (debouncedSearch || undefined),
          category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
          isActive: activeFilter !== 'ALL' ? activeFilter === 'ACTIVE' : undefined,
        },
      });
      setTemplates(data.templates);
      setPagination(data.pagination);
    } catch {
      message.error('Failed to load templates');
    } finally {
      setLoading(false);
    }
  },
  [debouncedSearch, categoryFilter, activeFilter]
);
```

**Auto-Refetch on Filter Changes:**
```typescript
useEffect(() => {
  fetchTemplates({ page: 1 });
}, [debouncedSearch, categoryFilter, activeFilter]); // Reset to page 1 on filter change
```

**Debounce Cleanup:**
```typescript
useEffect(() => {
  return () => clearTimeout(searchTimerRef.current);
}, []);
```

### Helper Functions

**Category Color Mapping:**
```typescript
const getCategoryColor = (category: EmailTemplateCategory): string => {
  const colors: Record<EmailTemplateCategory, string> = {
    INFLUENCE: 'blue',
    MAP: 'green',
    SYSTEM: 'purple',
  };
  return colors[category];
};
```

**Open Modal/Drawer:**
```typescript
const openTestEmailModal = (template: EmailTemplate) => {
  setSelectedTemplate(template);
  setTestModalOpen(true);
};

const openVersionDrawer = (template: EmailTemplate) => {
  setSelectedTemplate(template);
  setVersionDrawerOpen(true);
};
```

**Delete Handler:**
```typescript
const handleDelete = async (id: string) => {
  try {
    await api.delete(`/email-templates/${id}`);
    message.success('Template deleted');
    fetchTemplates();  // Refresh list
  } catch (err: unknown) {
    const msg =
      (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
      'Failed to delete template';
    message.error(msg);
  }
};
```

---

## API Integration

### Endpoints Used

**GET `/email-templates`** - List templates with filters
```typescript
const { data } = await api.get<EmailTemplatesListResponse>('/email-templates', {
  params: {
    page: 1,
    limit: 20,
    search: 'campaign',
    category: 'INFLUENCE',
    isActive: true,
  },
});
```

**Response:**
```json
{
  "templates": [
    {
      "id": "tmpl_123",
      "key": "campaign_email",
      "name": "Campaign Email",
      "category": "INFLUENCE",
      "subjectLine": "Take action on {{CAMPAIGN_NAME}}",
      "htmlContent": "<html>...</html>",
      "textContent": "Plain text...",
      "isActive": true,
      "isSystem": false,
      "variables": [
        {
          "id": "var_1",
          "key": "CAMPAIGN_NAME",
          "label": "Campaign Name",
          "description": "Name of the campaign",
          "isRequired": true,
          "sampleValue": "Stop Deforestation"
        }
      ],
      "createdAt": "2026-01-15T10:00:00Z",
      "updatedAt": "2026-02-10T14:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 15,
    "totalPages": 1
  }
}
```

**DELETE `/email-templates/:id`** - Delete template
```typescript
await api.delete(`/email-templates/${id}`);
```

**Response:** `204 No Content` on success

---

## Code Examples

### Debounced Search Implementation

```typescript
const [search, setSearch] = useState('');
const [debouncedSearch, setDebouncedSearch] = useState('');
const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

const handleSearchChange = (value: string) => {
  setSearch(value);  // Update input immediately for responsive UI
  clearTimeout(searchTimerRef.current);  // Cancel previous timer
  searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
};

// Cleanup on unmount
useEffect(() => {
  return () => clearTimeout(searchTimerRef.current);
}, []);

// Trigger API fetch when debouncedSearch changes
useEffect(() => {
  fetchTemplates({ page: 1 });
}, [debouncedSearch]);
```

**Why 300ms?** Standard debounce for search inputs balances responsiveness with API efficiency.

### Conditional Delete Button

```typescript
{!record.isSystem && (
  <Popconfirm
    title="Delete template?"
    description="This action cannot be undone."
    onConfirm={() => handleDelete(record.id)}
  >
    <Button type="link" size="small" danger icon={<DeleteOutlined />}>
      Delete
    </Button>
  </Popconfirm>
)}
```

**Pattern:** Hide delete button entirely for system templates rather than showing disabled button (clearer UI).

### Modal Open/Close Pattern

```typescript
// Open modal with selected template
const openTestEmailModal = (template: EmailTemplate) => {
  setSelectedTemplate(template);
  setTestModalOpen(true);
};

// Close modal and clear selection
const closeTestEmailModal = () => {
  setTestModalOpen(false);
  setSelectedTemplate(null);
};

// Render modal (only when template selected)
{selectedTemplate && (
  <TestEmailModal
    open={testModalOpen}
    template={selectedTemplate}
    onClose={closeTestEmailModal}
    onSuccess={() => {
      message.success('Test email sent successfully');
      closeTestEmailModal();
    }}
  />
)}
```

**Pattern:** Conditional rendering with `selectedTemplate &&` prevents rendering modal with null template.

### Category Color Function

```typescript
const getCategoryColor = (category: EmailTemplateCategory): string => {
  const colors: Record<EmailTemplateCategory, string> = {
    INFLUENCE: 'blue',
    MAP: 'green',
    SYSTEM: 'purple',
  };
  return colors[category];
};

// Usage in column render
render: (category: EmailTemplateCategory) => (
  <Tag color={getCategoryColor(category)}>{category}</Tag>
)
```

### Relative Time with dayjs

```typescript
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

// In column render
render: (date: string) => dayjs(date).fromNow()
// Output: "2 hours ago", "3 days ago", "a month ago"
```

---

## Performance Considerations

### Debounced Search

**Problem:** Typing in search input triggers API call on every keystroke (excessive network traffic).

**Solution:** 300ms debounce timer delays API call until user stops typing.

**Implementation:**
```typescript
const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

const handleSearchChange = (value: string) => {
  setSearch(value);  // Immediate UI update
  clearTimeout(searchTimerRef.current);
  searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
};
```

**Benefit:** Reduces API calls by ~80% for typical search behavior.

### useCallback for Fetch Function

```typescript
const fetchTemplates = useCallback(
  async (params?: EmailTemplatesListParams) => { /* ... */ },
  [debouncedSearch, categoryFilter, activeFilter]
);
```

**Why:** Prevents infinite re-render loop when `fetchTemplates` is used in `useEffect` dependency array.

### Table Pagination

**Server-side pagination** (not client-side) means only current page data loaded:
- Page 1: Load 20 templates
- Page 2: Load next 20 templates
- Total: 1000 templates → Only 20 in memory at a time

**Benefit:** Handles large template libraries without performance degradation.

### Component Conditional Rendering

```typescript
{selectedTemplate && (
  <TestEmailModal
    open={testModalOpen}
    template={selectedTemplate}
    onClose={closeTestEmailModal}
  />
)}
```

**Why:** Modal only mounted when needed, saves memory and avoids rendering with null props.

---

## Responsive Design

### Responsive Columns

**Column Configuration:**
```typescript
{
  title: 'Category',
  dataIndex: 'category',
  responsive: ['md'],  // Hide on mobile (< 768px)
},
{
  title: 'Subject',
  dataIndex: 'subjectLine',
  responsive: ['lg'],  // Hide on tablets (< 992px)
},
{
  title: 'Active',
  dataIndex: 'isActive',
  responsive: ['md'],  // Hide on mobile
},
{
  title: 'Updated',
  dataIndex: 'updatedAt',
  responsive: ['md'],  // Hide on mobile
},
```

**Mobile View (< 768px):**
- Visible: Name, Actions
- Hidden: Category, Subject, Active, Updated

**Tablet View (768px - 991px):**
- Visible: Name, Category, Active, Updated, Actions
- Hidden: Subject

**Desktop View (≥ 992px):**
- All columns visible

### Filter Layout

```typescript
<div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
  <Input style={{ width: 300 }} />
  <Select style={{ width: 180 }} />
  <Select style={{ width: 150 }} />
</div>
```

**`flexWrap: 'wrap'`** ensures filters stack vertically on narrow screens.

### Table Scroll

```typescript
<Table
  scroll={{ x: 'max-content' }}
/>
```

**Horizontal scroll** on mobile prevents column squishing.

---

## Accessibility

### Keyboard Navigation

- **Tab:** Navigate through search input, filter selects, action buttons
- **Enter:** Activate focused button (Edit, Test, Versions, Delete)
- **Escape:** Close open modals/drawers
- **Arrow keys:** Navigate table rows (native Ant Design behavior)

### Icon Labels

All icon-only buttons have text labels:
```typescript
<Button icon={<EditOutlined />}>Edit</Button>
<Button icon={<MailOutlined />}>Test</Button>
<Button icon={<HistoryOutlined />}>Versions</Button>
```

**Not icon-only buttons** – clear action labels improve accessibility.

### Search Input

```typescript
<Input
  placeholder="Search by name or key..."
  prefix={<SearchOutlined />}
  allowClear
/>
```

- **Placeholder text:** Describes what to search for
- **Prefix icon:** Visual search indicator
- **allowClear:** X button to clear input (keyboard accessible)

### Popconfirm for Destructive Actions

```typescript
<Popconfirm
  title="Delete template?"
  description="This action cannot be undone."
  onConfirm={() => handleDelete(record.id)}
>
  <Button danger>Delete</Button>
</Popconfirm>
```

**Two-step confirmation** prevents accidental deletion (important for accessibility and safety).

---

## Troubleshooting

### Templates Not Loading

**Symptoms:**
- Empty table
- Loading spinner never stops
- Error message "Failed to load templates"

**Causes:**
1. API server not running (port 4000)
2. Network error
3. Missing authentication token
4. Database connection issue

**Solutions:**
```bash
# Check API server logs
docker compose logs -f api

# Verify API is accessible
curl -H "Authorization: Bearer <token>" http://localhost:4000/email-templates

# Restart API container
docker compose restart api
```

### Search Not Working

**Symptoms:**
- Typing in search input doesn't filter results
- Search triggers on every keystroke (should debounce)

**Causes:**
1. Debounce timer not clearing properly
2. `debouncedSearch` state not updating
3. API not receiving search param

**Debug:**
```typescript
// Add console log to verify debounce
const handleSearchChange = (value: string) => {
  console.log('Input value:', value);
  setSearch(value);
  clearTimeout(searchTimerRef.current);
  searchTimerRef.current = setTimeout(() => {
    console.log('Debounced search:', value);
    setDebouncedSearch(value);
  }, 300);
};
```

### Delete Button Missing

**Symptoms:**
- Delete button not visible for some templates

**Cause:**
- Template is a system template (`isSystem: true`)

**Expected Behavior:**
- System templates cannot be deleted (protected)
- Delete button intentionally hidden for system templates

**Verification:**
```typescript
// Check template data
console.log('Template:', record.isSystem);
// If true, delete button correctly hidden
```

### Modal/Drawer Not Opening

**Symptoms:**
- Clicking Test or Versions button does nothing
- Modal/drawer remains closed

**Causes:**
1. `selectedTemplate` is null
2. State update not triggering
3. Modal/drawer component not rendered

**Debug:**
```typescript
const openTestEmailModal = (template: EmailTemplate) => {
  console.log('Opening test modal for:', template.id);
  setSelectedTemplate(template);
  setTestModalOpen(true);
};

// Check render condition
console.log('Selected template:', selectedTemplate);
console.log('Modal open:', testModalOpen);
```

### Pagination Not Working

**Symptoms:**
- Clicking page numbers doesn't load new data
- Page stays on 1

**Cause:**
- `handleTableChange` not wired correctly
- Pagination params not passed to API

**Debug:**
```typescript
const handleTableChange = (pag: TablePaginationConfig) => {
  console.log('Page change:', pag.current, pag.pageSize);
  fetchTemplates({ page: pag.current ?? 1, limit: pag.pageSize ?? 20 });
};
```

### Subject Line Truncation

**Symptoms:**
- Long subject lines cut off without ellipsis

**Cause:**
- CSS ellipsis not applied

**Fix:**
```typescript
render: (subject: string) => (
  <Text ellipsis style={{ maxWidth: 300 }}>
    {subject.length > 50 ? `${subject.slice(0, 50)}...` : subject}
  </Text>
)
```

**Alternative:** Use Ant Design `Typography.Text` with `ellipsis` prop for automatic truncation.

---

## Related Documentation

### Backend Integration
- [Email Templates Module](../../backend/modules/email-templates.md) - Service, schemas, routes
- [Email Templates API Reference](../../api-reference/email-templates.md) - Full endpoint documentation

### Frontend Components
- [TestEmailModal Component](../../frontend/components/test-email-modal.md) - Test email modal
- [VersionHistoryDrawer Component](../../frontend/components/version-history-drawer.md) - Version history drawer

### Editor Page
- [Email Template Editor Page](./email-template-editor-page.md) - Monaco editor for templates

### Features
- [Email Template System](../../features/email-templates/overview.md) - Feature overview
- [Template Variables](../../features/email-templates/variables.md) - Variable system documentation
- [Template Versioning](../../features/email-templates/versioning.md) - Version control system

### User Guides
- [Admin Guide - Email Templates](../../user-guides/admin-guide.md#email-templates) - Template management workflows
- [Campaign Manager Guide](../../user-guides/campaign-manager-guide.md) - Using templates in campaigns

### Troubleshooting
- [Email Issues](../../troubleshooting/email-issues.md) - Email delivery troubleshooting
- [Common Errors](../../troubleshooting/common-errors.md) - General error resolution

### Related Pages
- [CampaignsPage](./campaigns-page.md) - Campaign management (uses email templates)
- [ShiftsPage](./shifts-page.md) - Shift management (uses email templates)
- [SettingsPage](./settings-page.md) - Global settings including email configuration
