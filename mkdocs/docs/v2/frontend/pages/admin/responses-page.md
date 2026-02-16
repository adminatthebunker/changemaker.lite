# ResponsesPage

## Overview

The ResponsesPage provides moderation and management for public campaign responses submitted through the response wall feature. Administrators can review user submissions, approve or reject responses for public display, resend verification emails, and view detailed response information. Features include advanced filtering by status and campaign, search functionality, and clickable rows for detailed views.

**Route:** `/app/influence/responses`
**Component:** `admin/src/pages/ResponsesPage.tsx` (400 lines)
**Auth Required:** Yes (SUPER_ADMIN, INFLUENCE_ADMIN roles)
**Layout:** AppLayout

## Screenshot

[Screenshot: Responses page with search bar + status dropdown + campaign dropdown at top. Main table shows columns: Representative (name), Level (government level tag), Type (EMAIL/PHONE tag), Campaign (title), Status (PENDING/APPROVED/REJECTED colored tag), Verified (checkmark icon if true), Upvotes (count), Submitted (date), Actions (Approve, Reject, Verify, Delete buttons). Rows clickable to open detail drawer. Page header has "Refresh" button.]

## Features

- **Full response moderation** — Approve, reject, or delete public responses
- **Verification management** — Resend verification emails for unverified responses
- **Advanced filtering** — Filter by status (PENDING/APPROVED/REJECTED) and campaign
- **Search functionality** — 400ms debounced search across response text
- **Government level tags** — Color-coded tags for FEDERAL, PROVINCIAL, MUNICIPAL, SCHOOL_BOARD
- **Response type tracking** — EMAIL (sent via SMTP) vs PHONE (called representative)
- **Upvote display** — Show public upvote count for each response
- **Verification badges** — SafetyCertificateOutlined icon for verified email addresses
- **Clickable rows** — Click any row to open detail drawer
- **Detail drawer** — Comprehensive response view with all metadata
- **Action buttons** — Conditional rendering based on status (Approve hidden if already approved)
- **Responsive table** — Columns hide on smaller screens (Verified, Upvotes: md+, Submitted: sm+)

## User Workflow

### Viewing Responses List

1. Navigate to `/app/influence/responses`
2. Page loads first 20 responses (paginated)
3. View response details:
   - Representative name
   - Government level tag (colored)
   - Response type (EMAIL/PHONE)
   - Campaign title
   - Status tag (PENDING: yellow, APPROVED: green, REJECTED: red)
   - Verified checkmark icon (if email verified)
   - Upvote count
   - Submitted date
   - Action buttons
4. Click any row to open detail drawer

### Filtering Responses

1. **Status filter** (dropdown):
   - Select PENDING, APPROVED, or REJECTED
   - Clear to show all statuses
2. **Campaign filter** (dropdown with search):
   - Select campaign from list (up to 100 campaigns)
   - Type to search campaign titles
   - Clear to show all campaigns
3. **Search bar**:
   - Type keywords to search response text
   - 400ms debounce (waits for typing pause)
   - Search resets pagination to page 1
4. Filters combine (AND logic): status + campaign + search

### Approving a Response

1. Locate PENDING or REJECTED response in table
2. Click **"Approve"** button (green, CheckCircleOutlined icon)
3. Button shows loading spinner
4. Success message: "Response approved"
5. Table refreshes with updated status
6. **Effect:**
   - Response status changes to APPROVED
   - Response now visible on public response wall
   - User receives confirmation email (if email verified)
7. **Approve button hidden** if response already APPROVED

### Rejecting a Response

1. Locate PENDING or APPROVED response in table
2. Click **"Reject"** button (red, CloseCircleOutlined icon)
3. Button shows loading spinner
4. Success message: "Response rejected"
5. Table refreshes with updated status
6. **Effect:**
   - Response status changes to REJECTED
   - Response hidden from public response wall
   - User does NOT receive notification (silent rejection)
7. **Reject button hidden** if response already REJECTED

### Resending Verification Email

1. Locate response with `representativeEmail` (not null)
2. Click **"Verify"** button (MailOutlined icon)
3. Button shows loading spinner
4. Success message: "Verification email sent"
5. Email sent to user with verification link
6. User clicks link → `isVerified` set to true
7. Verified responses show SafetyCertificateOutlined icon

**Verification flow:**
1. User submits response on public page
2. System sends verification email to `submittedByEmail`
3. User clicks verification link in email
4. Backend marks response as verified (`isVerified: true`)
5. Verified responses show checkmark icon in table

### Deleting a Response

1. Locate response in table
2. Click **Delete** icon button (DeleteOutlined, red)
3. Popconfirm: "Delete this response?"
4. Click **"OK"** to confirm
5. Button shows loading spinner
6. Success message: "Response deleted"
7. Table refreshes (response disappears)
8. **Cascade behavior:** Response record permanently deleted from database

**Warning:** Deletion is permanent. No soft delete. Upvotes also deleted (cascade).

### Viewing Response Details

1. Click any row in table
2. Detail drawer opens on right side (520px width)
3. **Drawer content** (Descriptions component with bordered layout):
   - **Representative:** Name + Title (if present)
   - **Level:** Government level tag (colored)
   - **Type:** Response type tag (EMAIL/PHONE)
   - **Campaign:** Campaign title
   - **Status:** Status tag (colored)
   - **Verified:** Yes/No + verified by + verified date (if verified)
   - **Upvotes:** Count
   - **Response Text:** Full response text (scrollable, max 300px height, pre-wrap)
   - **User Comment:** Additional comment (if present)
   - **Submitted By:** Name + Email OR "Anonymous" (if anonymous)
   - **Submitted:** Full timestamp (MMM D, YYYY h:mm A)
4. Click **"X"** or outside drawer to close

### Refreshing Data

1. Click **"Refresh"** button in page header
2. Table reloads with current filters applied
3. Fetches latest responses from API
4. Useful for checking new submissions without full page reload

## Component Breakdown

### Ant Design Components Used

- **Table** — Main responses list with columns, pagination, row click handler
- **Input** — Search bar with SearchOutlined prefix, 400ms debounce
- **Select** — Status filter dropdown (3 options), Campaign filter dropdown (searchable)
- **Button** — Refresh (header), Approve, Reject, Verify (table actions), Delete (icon button)
- **Tag** — Government level tags, response type tags, status tags
- **Space** — Action button grouping (allows wrapping)
- **Drawer** — Response detail view (520px width, destroyOnClose)
- **Descriptions** — Detail view with labeled fields (column: 1, bordered, size: small)
- **Popconfirm** — Delete confirmation
- **Row, Col** — Responsive grid for filters (3 columns on desktop, stacked on mobile)
- **SafetyCertificateOutlined** — Verified email icon (green)

### Table Columns

```typescript
const columns: ColumnsType<RepresentativeResponse> = [
  {
    title: 'Representative',
    dataIndex: 'representativeName',
    ellipsis: true,
  },
  {
    title: 'Level',
    dataIndex: 'representativeLevel',
    width: 120,
    render: (level) => (
      <Tag color={GOVERNMENT_LEVEL_COLORS[level]}>
        {GOVERNMENT_LEVEL_LABELS[level]}
      </Tag>
    ),
  },
  {
    title: 'Type',
    dataIndex: 'responseType',
    width: 110,
    render: (type) => <Tag>{RESPONSE_TYPE_LABELS[type]}</Tag>,
  },
  {
    title: 'Campaign',
    width: 160,
    ellipsis: true,
    render: (_, record) => record.campaign?.title || '—',
  },
  {
    title: 'Status',
    dataIndex: 'status',
    width: 100,
    render: (status) => (
      <Tag color={RESPONSE_STATUS_COLORS[status]}>{status}</Tag>
    ),
  },
  {
    title: 'Verified',
    width: 80,
    align: 'center',
    responsive: ['md'],
    render: (_, record) =>
      record.isVerified ? (
        <SafetyCertificateOutlined style={{ color: '#16a34a', fontSize: 16 }} />
      ) : null,
  },
  {
    title: 'Upvotes',
    dataIndex: 'upvoteCount',
    width: 80,
    align: 'center',
    responsive: ['md'],
  },
  {
    title: 'Submitted',
    dataIndex: 'createdAt',
    width: 120,
    responsive: ['sm'],
    render: (date) => dayjs(date).format('MMM D, YYYY'),
  },
  {
    title: 'Actions',
    width: 200,
    render: (_, record) => (
      <Space size="small" wrap>
        {record.status !== 'APPROVED' && (
          <Button size="small" type="link" icon={<CheckCircleOutlined />} style={{ color: '#16a34a' }} loading={actionLoading === record.id} onClick={() => handleApprove(record.id)}>
            Approve
          </Button>
        )}
        {record.status !== 'REJECTED' && (
          <Button size="small" type="link" icon={<CloseCircleOutlined />} danger loading={actionLoading === record.id} onClick={() => handleReject(record.id)}>
            Reject
          </Button>
        )}
        {record.representativeEmail && (
          <Button size="small" type="link" icon={<MailOutlined />} loading={actionLoading === record.id} onClick={() => handleResendVerification(record.id)}>
            Verify
          </Button>
        )}
        <Popconfirm title="Delete this response?" onConfirm={() => handleDelete(record.id)}>
          <Button size="small" type="link" icon={<DeleteOutlined />} danger loading={actionLoading === record.id} />
        </Popconfirm>
      </Space>
    ),
  },
];
```

**Key patterns:**
- Conditional button rendering: Approve hidden if APPROVED, Reject hidden if REJECTED
- Verify button only shown if `representativeEmail` exists
- `actionLoading` state tracks which row's action is in progress
- `wrap` on Space allows buttons to wrap on narrow screens

### Status Colors

```typescript
export const RESPONSE_STATUS_COLORS = {
  PENDING: 'gold',      // Yellow (awaiting moderation)
  APPROVED: 'green',    // Green (visible on public wall)
  REJECTED: 'red',      // Red (hidden from public)
};
```

### Government Level Colors

```typescript
export const GOVERNMENT_LEVEL_COLORS = {
  FEDERAL: 'blue',
  PROVINCIAL: 'purple',
  MUNICIPAL: 'cyan',
  SCHOOL_BOARD: 'magenta',
};
```

### Response Type Labels

```typescript
export const RESPONSE_TYPE_LABELS = {
  EMAIL: 'Email',      // Sent via SMTP to representative
  PHONE: 'Phone',      // Called representative
};
```

## State Management

### Zustand Stores Used

None — Responses fetched from API on each interaction.

### Local State

```typescript
const [responses, setResponses] = useState<RepresentativeResponse[]>([]);
const [pagination, setPagination] = useState<PaginationMeta>({ page: 1, limit: 20, total: 0, totalPages: 0 });
const [loading, setLoading] = useState(false);
const [actionLoading, setActionLoading] = useState<string | null>(null);  // Row ID with action in progress
const [statusFilter, setStatusFilter] = useState<ResponseStatus | undefined>();
const [campaignFilter, setCampaignFilter] = useState<string | undefined>();
const [search, setSearch] = useState('');
const [campaigns, setCampaigns] = useState<Campaign[]>([]);
const [detailResponse, setDetailResponse] = useState<RepresentativeResponse | null>(null);
const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
```

### Debounced Search

```typescript
const handleSearch = (value: string) => {
  if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
  searchTimerRef.current = setTimeout(() => {
    setSearch(value);
  }, 400);
};
```

**Why 400ms?** Slightly longer than other pages (300ms) — response text can be lengthy, giving users more time to type complete phrases.

### Per-Row Action Loading

```typescript
const [actionLoading, setActionLoading] = useState<string | null>(null);

const handleApprove = async (id: string) => {
  setActionLoading(id);  // Mark this row as loading
  try {
    await api.patch(`/responses/${id}/status`, { status: 'APPROVED' });
    message.success('Response approved');
    fetchResponses(pagination.page);
  } catch {
    message.error('Failed to approve response');
  } finally {
    setActionLoading(null);  // Clear loading state
  }
};
```

**Pattern:** Only the clicked button shows loading spinner, not all buttons in table.

## API Integration

### Endpoints Used

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/responses` | List responses (paginated, filtered) |
| PATCH | `/api/responses/:id/status` | Update response status (approve/reject) |
| POST | `/api/responses/:id/resend-verification` | Resend verification email |
| DELETE | `/api/responses/:id` | Delete response |
| GET | `/api/campaigns` | List campaigns for filter dropdown |

### List Responses

**Request:**

```typescript
const { data } = await api.get<ResponsesListResponse>('/responses', {
  params: {
    page: 1,
    limit: 20,
    status: 'PENDING',           // Optional: filter by status
    campaignId: 'cm-123',        // Optional: filter by campaign
    search: 'climate change',    // Optional: search response text
  },
});
```

**Response:**

```json
{
  "responses": [
    {
      "id": "resp-123",
      "representativeName": "Hon. Jane Smith",
      "representativeTitle": "MP for Ottawa Centre",
      "representativeLevel": "FEDERAL",
      "representativeEmail": "jane.smith@parl.gc.ca",
      "responseType": "EMAIL",
      "responseText": "I contacted my MP about climate action and urged support for renewable energy legislation.",
      "userComment": "Looking forward to their response!",
      "status": "PENDING",
      "isVerified": false,
      "verifiedBy": null,
      "verifiedAt": null,
      "upvoteCount": 3,
      "isAnonymous": false,
      "submittedByName": "John Doe",
      "submittedByEmail": "john@example.com",
      "campaignId": "cm-456",
      "campaign": {
        "id": "cm-456",
        "title": "Contact Your MP About Climate Action"
      },
      "createdAt": "2026-02-10T14:30:00.000Z",
      "updatedAt": "2026-02-10T14:30:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 47,
    "totalPages": 3
  }
}
```

**Key fields:**
- `representativeEmail` — Email address (may be null if not available from Represent API)
- `isVerified` — Email address verified by user clicking link
- `verifiedBy` / `verifiedAt` — Verification metadata
- `upvoteCount` — Denormalized counter (updated on upvote/unvote)
- `isAnonymous` — If true, hide submitter name/email on public wall

### Update Response Status

**Request (Approve):**

```typescript
await api.patch(`/responses/${responseId}/status`, { status: 'APPROVED' });
```

**Request (Reject):**

```typescript
await api.patch(`/responses/${responseId}/status`, { status: 'REJECTED' });
```

**Response:**

```json
{
  "id": "resp-123",
  "status": "APPROVED",
  "updatedAt": "2026-02-11T10:15:00.000Z"
}
```

### Resend Verification Email

**Request:**

```typescript
await api.post(`/responses/${responseId}/resend-verification`);
```

**Response:** 204 No Content

**Email sent to:** `submittedByEmail` with verification link

**Verification link format:**

```
https://app.cmlite.org/responses/verify?token={jwt_token}
```

**Email template:**

```
Subject: Verify Your Response Submission

Hi {submittedByName},

Please verify your email address by clicking the link below:

{verification_link}

This ensures your response is authentic and can be displayed publicly.

Thank you for participating!
Changemaker Lite
```

### Delete Response

**Request:**

```typescript
await api.delete(`/responses/${responseId}`);
```

**Response:** 204 No Content

**Cascade behavior:**
- ResponseUpvote records deleted (Prisma cascade)

## Code Examples

### Conditional Action Buttons

```typescript
<Space size="small" wrap>
  {/* Approve button: hidden if already APPROVED */}
  {record.status !== 'APPROVED' && (
    <Button
      size="small"
      type="link"
      icon={<CheckCircleOutlined />}
      style={{ color: '#16a34a' }}  // Green
      loading={actionLoading === record.id}
      onClick={() => handleApprove(record.id)}
    >
      Approve
    </Button>
  )}

  {/* Reject button: hidden if already REJECTED */}
  {record.status !== 'REJECTED' && (
    <Button
      size="small"
      type="link"
      icon={<CloseCircleOutlined />}
      danger
      loading={actionLoading === record.id}
      onClick={() => handleReject(record.id)}
    >
      Reject
    </Button>
  )}

  {/* Verify button: only shown if email address exists */}
  {record.representativeEmail && (
    <Button
      size="small"
      type="link"
      icon={<MailOutlined />}
      loading={actionLoading === record.id}
      onClick={() => handleResendVerification(record.id)}
    >
      Verify
    </Button>
  )}

  {/* Delete button: always shown */}
  <Popconfirm title="Delete this response?" onConfirm={() => handleDelete(record.id)}>
    <Button
      size="small"
      type="link"
      icon={<DeleteOutlined />}
      danger
      loading={actionLoading === record.id}
    />
  </Popconfirm>
</Space>
```

**Pattern:** Conditional rendering prevents confusing UI (can't approve an already-approved response).

### Clickable Table Rows

```typescript
<Table
  columns={columns}
  dataSource={responses}
  rowKey="id"
  loading={loading}
  scroll={{ x: 900 }}  // Horizontal scroll for narrow screens
  onRow={(record) => ({
    onClick: () => setDetailResponse(record),  // Click row → open drawer
    style: { cursor: 'pointer' },              // Show pointer cursor
  })}
  pagination={{
    current: pagination.page,
    pageSize: pagination.limit,
    total: pagination.total,
    showSizeChanger: false,
    onChange: (page) => fetchResponses(page),
  }}
/>
```

**Pattern:** Entire row clickable (except action buttons use `stopPropagation` to prevent drawer opening when clicking button).

### Detail Drawer with Conditional Verified Info

```typescript
<Drawer
  title="Response Details"
  open={!!detailResponse}
  onClose={() => setDetailResponse(null)}
  width={520}
  destroyOnClose
>
  {detailResponse && (
    <Descriptions column={1} bordered size="small">
      {/* ... other fields */}
      <Descriptions.Item label="Verified">
        {detailResponse.isVerified ? (
          <Space>
            <SafetyCertificateOutlined style={{ color: '#16a34a' }} />
            {detailResponse.verifiedBy && `by ${detailResponse.verifiedBy}`}
            {detailResponse.verifiedAt && ` on ${dayjs(detailResponse.verifiedAt).format('MMM D, YYYY')}`}
          </Space>
        ) : 'No'}
      </Descriptions.Item>
      <Descriptions.Item label="Response Text">
        <div style={{ whiteSpace: 'pre-wrap', maxHeight: 300, overflow: 'auto' }}>
          {detailResponse.responseText}
        </div>
      </Descriptions.Item>
      <Descriptions.Item label="Submitted By">
        {detailResponse.isAnonymous
          ? 'Anonymous'
          : `${detailResponse.submittedByName || '—'} (${detailResponse.submittedByEmail || '—'})`}
      </Descriptions.Item>
    </Descriptions>
  )}
</Drawer>
```

**Pattern:**
- `whiteSpace: 'pre-wrap'` preserves line breaks in response text
- `maxHeight: 300px` + `overflow: 'auto'` for scrolling long responses
- Conditional rendering for verified metadata

## Performance Considerations

### Debounced Search (400ms)

Longer debounce than other pages:
- Response text can be several paragraphs
- Users need time to type complete search phrases
- Reduces API calls during typing

### Per-Row Action Loading

```typescript
const [actionLoading, setActionLoading] = useState<string | null>(null);
```

**Benefits:**
- Only one button shows spinner at a time
- Other rows remain interactive
- Better UX than disabling entire table

### useCallback Optimization

```typescript
const fetchResponses = useCallback(async (page = 1) => {
  // ... fetch logic
}, [statusFilter, campaignFilter, search]);
```

Memoized function prevents unnecessary re-fetches.

## Responsive Design

### Mobile (< 576px)

- **Filters:** Stacked vertically (xs={24})
  - Search bar: Full width
  - Status filter: Full width below search
  - Campaign filter: Full width below status
- **Table:** Minimal columns
  - Visible: Representative, Level, Type, Campaign, Status, Actions
  - Hidden: Verified, Upvotes, Submitted
- **Detail drawer:** Full screen overlay (width: 100vw)

### Tablet (576px - 992px)

- **Filters:** 3 columns (search: sm={8}, status: sm={5}, campaign: sm={7})
- **Table:** Submitted column visible (responsive: ['sm'])
- **Detail drawer:** 520px overlay (right side)

### Desktop (≥ 992px)

- **Filters:** Compact layout
- **Table:** All columns visible (Verified, Upvotes: responsive: ['md'])
- **Detail drawer:** 520px overlay

## Accessibility

- **Keyboard navigation:** All buttons focusable via Tab
- **ARIA labels:** Icon-only buttons have `title` attribute
- **Color coding:** Status tags use color + text (not color alone)
- **Screen reader support:** Descriptions component labels properly associated
- **Focus management:** Drawer auto-focuses on open

## Troubleshooting

### Verify Button Not Showing

**Problem:** Response has email in table, but Verify button missing.

**Diagnosis:**

Check `representativeEmail` field:
```typescript
{record.representativeEmail && (
  <Button icon={<MailOutlined />} onClick={() => handleResendVerification(record.id)}>
    Verify
  </Button>
)}
```

**Common Issues:**

1. **Email null in database:**
   - Represent API didn't return email for this representative
   - Some reps don't have public emails
   - Solution: Not fixable (representative doesn't have email)

2. **Email not fetched from API:**
   - Check API response includes `representativeEmail` field
   - Solution: Ensure backend includes field in response serialization

**Solution:** Verify button only shown if email exists. No email = no verification possible.

---

### Approved Response Not Showing on Public Wall

**Problem:** Approve response, but doesn't appear on `/responses/:campaignId` page.

**Diagnosis:**

Check campaign `showResponseWall` flag:
1. Navigate to `/app/influence/campaigns`
2. Edit campaign
3. Verify "Show Response Wall" toggle is ON

**Common Issues:**

1. **Response wall disabled for campaign:**
   - Campaign `showResponseWall` is false
   - Solution: Edit campaign, enable Show Response Wall, save

2. **Response not verified:**
   - Some campaigns require verified responses only
   - Solution: Click Verify button, user clicks email link

3. **Browser cache:**
   - Hard refresh public page (Ctrl+Shift+R)

**Solution:** Ensure campaign has response wall enabled + response is approved.

---

### Verification Email Not Sending

**Problem:** Click Verify button → Success message → User doesn't receive email.

**Diagnosis:**

Check SMTP configuration:
1. Navigate to Settings → Email tab
2. Verify active provider: Production (not MailHog)
3. Click "Test Connection" → Should succeed

**Common Issues:**

1. **MailHog active (dev mode):**
   - Check MailHog UI: http://localhost:8025
   - Email sent to MailHog instead of real inbox
   - Solution: Switch to Production provider in Settings

2. **SMTP credentials invalid:**
   - Test connection fails
   - Solution: Update SMTP credentials, re-test

3. **Spam folder:**
   - Email marked as spam
   - Solution: Check user's spam folder, whitelist sender

**Solution:** Verify SMTP settings, test connection, check MailHog vs Production.

---

### Delete Button Deletes Immediately

**Problem:** Click Delete icon → Response deletes without confirmation.

**Diagnosis:**

Check Popconfirm placement:
```typescript
<Popconfirm title="Delete this response?" onConfirm={() => handleDelete(record.id)}>
  <Button icon={<DeleteOutlined />} />
</Popconfirm>
```

**Solution:** Popconfirm should wrap Button. If missing, delete happens immediately (bad UX).

---

### Campaign Filter Dropdown Empty

**Problem:** Click Campaign filter → No options in dropdown.

**Diagnosis:**

Check campaigns API endpoint:
```bash
curl http://localhost:4000/api/campaigns?limit=100
```

**Common Issues:**

1. **No campaigns created:**
   - Navigate to `/app/influence/campaigns`
   - Create at least one campaign
   - Return to responses page

2. **Campaigns API failing:**
   - Check API logs: `docker compose logs api | grep "campaigns"`
   - Verify database connection

**Solution:** Create at least one campaign before filtering responses.

## Related Documentation

- [Responses Module (Backend)](/v2/backend/modules/responses.md) — API implementation, schemas, verification flow
- [Campaigns Module](/v2/backend/modules/campaigns.md) — Campaign showResponseWall flag
- [Response Wall (Public)](/v2/frontend/pages/public/response-wall-page.md) — Public response submission + display
- [Email Service](/v2/backend/services/email.md) — SMTP email sending, verification emails
- [Responses API Reference](/v2/api-reference/responses.md) — Complete endpoint documentation
- [Influence Feature Guide](/v2/features/influence/responses.md) — End-to-end response workflow
- [User Guide: Response Moderation](/v2/user-guides/campaign-manager-guide.md#response-moderation) — Moderation best practices
- [Troubleshooting: Response Issues](/v2/troubleshooting/response-issues.md) — Response debugging
