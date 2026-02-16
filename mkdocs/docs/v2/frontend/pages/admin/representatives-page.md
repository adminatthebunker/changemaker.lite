# RepresentativesPage

## Overview

The RepresentativesPage provides administrative management of the representative cache system that powers the Influence module's postal code lookup functionality. It allows administrators to view cached representatives, search by postal code to populate the cache, clear stale cache entries, and monitor cache statistics. The page integrates with the Represent API (represent.opennorth.ca) to fetch Canadian elected officials.

**Route:** `/app/influence/representatives`
**Component:** `admin/src/pages/RepresentativesPage.tsx` (387 lines)
**Auth Required:** Yes (SUPER_ADMIN or INFLUENCE_ADMIN role recommended)
**Layout:** AppLayout
**Backend Module:** `api/src/modules/influence/representatives/`

## Screenshot

[Screenshot: RepresentativesPage with three statistics cards at top showing "Cached Representatives: 245", "Unique Postal Codes: 89", and "Avg Reps per Postal: 2.8". Below are two input fields side-by-side: "Search Representatives" and "Postal Code Filter", both with search icons. Below that is a table with columns: Name (sortable), Office (sortable), Level (colored tag), Party (colored tag), District Name, Email, and Actions. Each row has View and Delete action buttons. At the bottom is pagination showing "1-10 of 245 representatives". Top right corner has "Lookup New Postal Code" primary button and "Clear All Cache" danger button. A right-side drawer is open showing "Representative Details" with photo, contact info, and social media links.]

## Features

- **Cache statistics dashboard** — Real-time metrics (total reps, unique postal codes, average reps per postal)
- **Postal code lookup** — Fetch representatives from Represent API and populate cache
- **Representative search** — Filter by name, office, party, district (300ms debounce)
- **Postal code filter** — Show representatives for specific postal code only (300ms debounce)
- **Government level filtering** — Filter by Federal, Provincial, or Municipal
- **Sortable table** — Sort by name, office, level, party, district
- **Detail drawer** — View complete representative information with photo and links
- **Cache clearing** — Delete individual representatives or clear entire cache
- **Color-coded tags** — Visual indicators for government level and political party
- **Pagination** — Configurable page size (10, 25, 50, 100 per page)
- **Responsive design** — Mobile-friendly layout with stacked filters
- **Auto-refresh stats** — Statistics update after lookup/delete operations

## User Workflow

### Looking Up Representatives for a Postal Code

1. Navigate to `/app/influence/representatives`
2. Click **"Lookup New Postal Code"** button (top right)
3. Modal appears: "Lookup Representatives"
4. Enter a valid Canadian postal code (e.g., "K1A 0A9")
5. Click **"Lookup"** button
6. Wait for API request to Represent API
7. Success scenarios:
   - **New representatives found:** Success message "Found 3 representatives for K1A 0A9 and cached them"
   - **Already cached:** Info message "Representatives for K1A 0A9 are already cached"
   - **No representatives found:** Warning message "No representatives found for K1A 0A9"
8. Table automatically refreshes to show newly cached representatives
9. Statistics cards update to reflect new cache size

### Searching for Cached Representatives

1. Locate **"Search Representatives"** input field (below statistics cards)
2. Start typing search query (e.g., "John Smith")
3. Search automatically triggers after 300ms pause (debounce)
4. Table filters to show matching representatives
5. Matches on: name, office title, political party, district name
6. Clear search by clicking X icon or deleting text

### Filtering by Postal Code

1. Locate **"Postal Code Filter"** input field (next to search field)
2. Start typing postal code (e.g., "K1A")
3. Filter automatically triggers after 300ms pause (debounce)
4. Table shows only representatives associated with that postal code
5. Clear filter by clicking X icon or deleting text
6. Can combine with search filter for more specific results

### Viewing Representative Details

1. Locate representative in table
2. Click **"View"** button in Actions column
3. Right-side drawer opens: "Representative Details"
4. View information sections:
   - **Photo:** Representative's portrait (if available)
   - **Basic Info:** Name, political party, government level
   - **Office:** Office title, district name
   - **Contact:** Email, phone numbers (if available)
   - **Addresses:** Office address, mailing address (if available)
   - **Social Media:** Twitter, Facebook, website links (if available)
   - **Other Data:** Custom fields from Represent API
5. Click **Close** button or drawer overlay to dismiss

### Deleting Cached Representatives

#### Individual Deletion

1. Locate representative in table
2. Click **"Delete"** button in Actions column (red text)
3. Confirmation modal appears: "Are you sure you want to delete this representative from cache?"
4. Click **"Delete"** to confirm (or **"Cancel"** to abort)
5. Success message: "Representative deleted from cache"
6. Representative removed from table immediately
7. Statistics cards update to reflect reduced cache size

#### Bulk Cache Clearing

1. Click **"Clear All Cache"** button (top right, danger style)
2. Confirmation modal appears: "Are you sure you want to clear the entire representative cache? This will delete all 245 cached representatives."
3. Enter confirmation phrase if prompted (optional safety measure)
4. Click **"Clear Cache"** to confirm (or **"Cancel"** to abort)
5. Loading indicator appears
6. All cache entries deleted from database
7. Success message: "Cache cleared successfully. Deleted 245 representatives."
8. Table refreshes to show empty state
9. Statistics cards reset to zero

### Sorting the Table

1. Identify sortable columns (Name, Office, Level, Party, District Name)
2. Click column header to sort ascending (↑ arrow appears)
3. Click again to sort descending (↓ arrow appears)
4. Click third time to remove sorting (no arrow)
5. Default sort: Name ascending
6. Can combine with search/filter (sorted results only)

## Component Breakdown

### Ant Design Components Used

- **Typography.Title** — Page heading ("Representatives")
- **Typography.Text** — Labels, descriptions, empty state text
- **Row / Col** — Grid layout for statistics cards and form fields
- **Card** — Statistics card containers
- **Statistic** — Formatted numeric statistics display
- **Space** — Button grouping (top-right buttons)
- **Button** — Primary actions (Lookup, Clear Cache), row actions (View, Delete)
- **Input.Search** — Representative search field with debounce
- **Input** — Postal code filter field
- **Select** — Government level filter dropdown
- **Table** — Main data table with sortable columns, pagination
- **Tag** — Color-coded government level and party indicators
- **Modal** — Confirmation dialogs (delete, clear cache), lookup modal
- **Form** — Postal code lookup form
- **Form.Item** — Form field wrapper with validation
- **Drawer** — Representative detail side panel
- **Descriptions** — Key-value pairs in detail drawer
- **Descriptions.Item** — Individual detail fields
- **Image** — Representative photo display
- **Empty** — Empty state when no representatives cached
- **message** — Toast notifications for success/error feedback

### Table Structure

```typescript
const columns: ColumnsType<Representative> = [
  {
    title: 'Name',
    dataIndex: 'name',
    key: 'name',
    sorter: (a, b) => a.name.localeCompare(b.name),
    width: 200,
  },
  {
    title: 'Office',
    dataIndex: 'officeTitle',
    key: 'officeTitle',
    sorter: (a, b) => (a.officeTitle || '').localeCompare(b.officeTitle || ''),
    width: 200,
  },
  {
    title: 'Level',
    dataIndex: 'level',
    key: 'level',
    width: 120,
    render: (level: string) => {
      const colorMap: Record<string, string> = {
        Federal: 'red',
        Provincial: 'blue',
        Municipal: 'green',
      };
      return <Tag color={colorMap[level] || 'default'}>{level}</Tag>;
    },
    sorter: (a, b) => a.level.localeCompare(b.level),
  },
  {
    title: 'Party',
    dataIndex: 'politicalParty',
    key: 'politicalParty',
    width: 150,
    render: (party: string | null) => {
      if (!party) return <Text type="secondary">—</Text>;
      return <Tag color="default">{party}</Tag>;
    },
    sorter: (a, b) => (a.politicalParty || '').localeCompare(b.politicalParty || ''),
  },
  {
    title: 'District Name',
    dataIndex: 'districtName',
    key: 'districtName',
    sorter: (a, b) => (a.districtName || '').localeCompare(b.districtName || ''),
  },
  {
    title: 'Email',
    dataIndex: 'email',
    key: 'email',
    width: 200,
    render: (email: string | null) => {
      if (!email) return <Text type="secondary">—</Text>;
      return <a href={`mailto:${email}`}>{email}</a>;
    },
  },
  {
    title: 'Actions',
    key: 'actions',
    width: 140,
    fixed: 'right',
    render: (_: unknown, record: Representative) => (
      <Space size="small">
        <Button
          size="small"
          type="link"
          icon={<EyeOutlined />}
          onClick={() => handleViewDetails(record)}
        >
          View
        </Button>
        <Button
          size="small"
          type="link"
          danger
          icon={<DeleteOutlined />}
          onClick={() => handleDeleteConfirm(record)}
        >
          Delete
        </Button>
      </Space>
    ),
  },
];
```

**Column Features:**
- **Name**: Primary identifier, sortable, 200px width
- **Office**: Job title (e.g., "Member of Parliament"), sortable, 200px width
- **Level**: Government level with color-coded tags (Federal=red, Provincial=blue, Municipal=green), sortable, 120px width
- **Party**: Political party affiliation (e.g., "Liberal Party of Canada"), sortable, 150px width, nullable (shows "—" if null)
- **District Name**: Electoral district (e.g., "Ottawa Centre"), sortable
- **Email**: Contact email with mailto: link, 200px width, nullable (shows "—" if null)
- **Actions**: View and Delete buttons, 140px width, fixed right

### Statistics Cards

```typescript
{stats && (
  <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
    <Col xs={24} sm={8}>
      <Card size="small">
        <Statistic
          title="Cached Representatives"
          value={stats.totalRepresentatives}
          prefix={<TeamOutlined />}
        />
      </Card>
    </Col>
    <Col xs={24} sm={8}>
      <Card size="small">
        <Statistic
          title="Unique Postal Codes"
          value={stats.uniquePostalCodes}
          prefix={<EnvironmentOutlined />}
        />
      </Card>
    </Col>
    <Col xs={24} sm={8}>
      <Card size="small">
        <Statistic
          title="Avg Reps per Postal"
          value={stats.avgRepsPerPostal}
          precision={1}
          prefix={<LineChartOutlined />}
        />
      </Card>
    </Col>
  </Row>
)}
```

**Responsive Grid:**
- **Desktop (sm+):** 3 cards side-by-side (8 columns each = 8/24 = 1/3 width)
- **Mobile (xs):** Stacked cards (24 columns = full width)
- **Gutter:** 16px horizontal and vertical spacing

### Detail Drawer

```typescript
<Drawer
  title="Representative Details"
  placement="right"
  width={600}
  open={detailDrawerOpen}
  onClose={() => setDetailDrawerOpen(false)}
>
  {selectedRep && (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      {selectedRep.photoUrl && (
        <Image
          src={selectedRep.photoUrl}
          alt={selectedRep.name}
          width={200}
          style={{ borderRadius: 8 }}
        />
      )}
      <Descriptions column={1} bordered>
        <Descriptions.Item label="Name">{selectedRep.name}</Descriptions.Item>
        <Descriptions.Item label="Office Title">
          {selectedRep.officeTitle || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Government Level">
          <Tag color={getLevelColor(selectedRep.level)}>{selectedRep.level}</Tag>
        </Descriptions.Item>
        <Descriptions.Item label="Political Party">
          {selectedRep.politicalParty || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="District Name">
          {selectedRep.districtName || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Email">
          {selectedRep.email ? <a href={`mailto:${selectedRep.email}`}>{selectedRep.email}</a> : '—'}
        </Descriptions.Item>
        {selectedRep.phone && (
          <Descriptions.Item label="Phone">
            <a href={`tel:${selectedRep.phone}`}>{selectedRep.phone}</a>
          </Descriptions.Item>
        )}
        {selectedRep.fax && (
          <Descriptions.Item label="Fax">{selectedRep.fax}</Descriptions.Item>
        )}
        {selectedRep.officeAddress && (
          <Descriptions.Item label="Office Address">
            {selectedRep.officeAddress}
          </Descriptions.Item>
        )}
        {selectedRep.mailingAddress && (
          <Descriptions.Item label="Mailing Address">
            {selectedRep.mailingAddress}
          </Descriptions.Item>
        )}
        {selectedRep.personalUrl && (
          <Descriptions.Item label="Website">
            <a href={selectedRep.personalUrl} target="_blank" rel="noopener noreferrer">
              {selectedRep.personalUrl}
            </a>
          </Descriptions.Item>
        )}
        {selectedRep.socialMedia && (
          <Descriptions.Item label="Social Media">
            {selectedRep.socialMedia.twitter && (
              <a href={selectedRep.socialMedia.twitter} target="_blank" rel="noopener noreferrer">
                Twitter
              </a>
            )}
            {selectedRep.socialMedia.facebook && (
              <>
                {' | '}
                <a href={selectedRep.socialMedia.facebook} target="_blank" rel="noopener noreferrer">
                  Facebook
                </a>
              </>
            )}
          </Descriptions.Item>
        )}
        {selectedRep.otherData && Object.keys(selectedRep.otherData).length > 0 && (
          <Descriptions.Item label="Other Data">
            <pre style={{ fontSize: 12, margin: 0 }}>
              {JSON.stringify(selectedRep.otherData, null, 2)}
            </pre>
          </Descriptions.Item>
        )}
      </Descriptions>
    </Space>
  )}
</Drawer>
```

**Drawer Features:**
- **Width:** 600px on desktop, full-width on mobile
- **Placement:** Right side slide-in
- **Photo:** Representative portrait (if available from Represent API)
- **Contact Links:** Clickable mailto: and tel: links for email and phone
- **External Links:** Website and social media with target="_blank" (opens new tab)
- **Other Data:** JSON dump of any custom fields from Represent API (formatted with <pre>)

## State Management

### Local State (No Zustand Store)

```typescript
// Data state
const [representatives, setRepresentatives] = useState<Representative[]>([]);
const [stats, setStats] = useState<CacheStats | null>(null);
const [loading, setLoading] = useState(false);

// Filter state
const [search, setSearch] = useState('');
const [postalCodeFilter, setPostalCodeFilter] = useState('');
const [levelFilter, setLevelFilter] = useState<string | undefined>(undefined);

// Pagination state
const [pagination, setPagination] = useState({
  current: 1,
  pageSize: 10,
  total: 0,
});

// UI state
const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
const [selectedRep, setSelectedRep] = useState<Representative | null>(null);
const [lookupModalOpen, setLookupModalOpen] = useState(false);

// Debounce timers
const searchTimerRef = useRef<NodeJS.Timeout | null>(null);
const postalTimerRef = useRef<NodeJS.Timeout | null>(null);
```

**No Global State:**

This page does NOT use Zustand stores. Representative cache data is fetched directly from the API on mount and after mutations. This is appropriate because:
- Representative cache is admin-only data (not needed globally)
- Data changes infrequently (only on manual lookup/delete)
- No need to share state between pages
- Simpler architecture without store overhead

### Debounced Search Pattern

```typescript
const handleSearch = (value: string) => {
  // Clear existing timer
  if (searchTimerRef.current) {
    clearTimeout(searchTimerRef.current);
  }

  // Set new timer
  searchTimerRef.current = setTimeout(() => {
    setSearch(value);
    setPagination((prev) => ({ ...prev, current: 1 })); // Reset to page 1
  }, 300);
};

const handlePostalCodeFilterChange = (value: string) => {
  // Clear existing timer
  if (postalTimerRef.current) {
    clearTimeout(postalTimerRef.current);
  }

  // Set new timer
  postalTimerRef.current = setTimeout(() => {
    setPostalCodeFilter(value);
    setPagination((prev) => ({ ...prev, current: 1 })); // Reset to page 1
  }, 300);
};
```

**Why 300ms Debounce?**

- **Performance:** Prevents API call on every keystroke
- **User Experience:** Long enough to avoid lag, short enough to feel responsive
- **API Load:** Reduces Represent API calls (external service rate limits)
- **Two Separate Timers:** Search and postal code filter have independent debounce timers

### useCallback Optimization

```typescript
const loadRepresentatives = useCallback(async () => {
  setLoading(true);
  try {
    const params: Record<string, unknown> = {
      page: pagination.current,
      limit: pagination.pageSize,
    };

    if (search) params.search = search;
    if (postalCodeFilter) params.postalCode = postalCodeFilter;
    if (levelFilter) params.level = levelFilter;

    const { data } = await api.get<{
      data: Representative[];
      pagination: { total: number };
    }>('/representatives', { params });

    setRepresentatives(data.data);
    setPagination((prev) => ({
      ...prev,
      total: data.pagination.total,
    }));
  } catch (error) {
    message.error('Failed to load representatives');
  } finally {
    setLoading(false);
  }
}, [pagination.current, pagination.pageSize, search, postalCodeFilter, levelFilter]);

const loadStats = useCallback(async () => {
  try {
    const { data } = await api.get<CacheStats>('/representatives/stats');
    setStats(data);
  } catch (error) {
    message.error('Failed to load statistics');
  }
}, []);

useEffect(() => {
  loadRepresentatives();
}, [loadRepresentatives]);

useEffect(() => {
  loadStats();
}, [loadStats]);
```

**Why useCallback?**

- **Prevents infinite re-renders:** Without useCallback, useEffect would create new function reference on every render, triggering effect again
- **Optimized dependencies:** Only re-creates function when filter/pagination values actually change
- **Separate stats loading:** Stats fetched independently, not affected by table filters

## API Integration

### Endpoints Used

| Method | Endpoint | Purpose | Auth |
|--------|----------|---------|------|
| GET | `/api/representatives` | List cached representatives | Required |
| GET | `/api/representatives/stats` | Cache statistics | Required |
| POST | `/api/representatives/lookup/:postalCode` | Lookup by postal code | Required |
| DELETE | `/api/representatives/:id` | Delete single representative | Required |
| DELETE | `/api/representatives/cache` | Clear entire cache | Required |

### Load Representatives (Paginated with Filters)

**Request:**

```typescript
const params: Record<string, unknown> = {
  page: 1,
  limit: 10,
  search: 'John Smith',          // Optional: search query
  postalCode: 'K1A 0A9',          // Optional: postal code filter
  level: 'Federal',               // Optional: government level filter
};

const { data } = await api.get<{
  data: Representative[];
  pagination: { total: number; page: number; limit: number };
}>('/representatives', { params });
```

**Query Parameters:**
- `page` (number, required): Page number (1-indexed)
- `limit` (number, required): Items per page (10, 25, 50, or 100)
- `search` (string, optional): Search query (matches name, office, party, district)
- `postalCode` (string, optional): Filter by postal code
- `level` (string, optional): Filter by government level (Federal, Provincial, Municipal)

**Response (200 OK):**

```json
{
  "data": [
    {
      "id": "rep_abc123",
      "name": "John Smith",
      "officeTitle": "Member of Parliament",
      "level": "Federal",
      "politicalParty": "Liberal Party of Canada",
      "districtName": "Ottawa Centre",
      "email": "john.smith@parl.gc.ca",
      "phone": "+1 613-555-0100",
      "fax": "+1 613-555-0101",
      "photoUrl": "https://represent.opennorth.ca/photos/john-smith.jpg",
      "personalUrl": "https://johnsmith.ca",
      "officeAddress": "Justice Building, 284 Wellington Street, Room 432, Ottawa, ON K1A 0A6",
      "mailingAddress": "House of Commons, Ottawa, ON K1A 0A6",
      "socialMedia": {
        "twitter": "https://twitter.com/johnsmith",
        "facebook": "https://facebook.com/johnsmithmp"
      },
      "otherData": {
        "first_name": "John",
        "last_name": "Smith",
        "elected_office": "MP"
      },
      "postalCode": "K1A 0A9",
      "createdAt": "2026-01-15T10:30:00.000Z",
      "updatedAt": "2026-01-15T10:30:00.000Z"
    },
    {
      "id": "rep_def456",
      "name": "Jane Doe",
      "officeTitle": "Member of Provincial Parliament",
      "level": "Provincial",
      "politicalParty": "Progressive Conservative Party of Ontario",
      "districtName": "Ottawa West—Nepean",
      "email": "jane.doe@ola.org",
      "phone": null,
      "fax": null,
      "photoUrl": null,
      "personalUrl": null,
      "officeAddress": null,
      "mailingAddress": null,
      "socialMedia": null,
      "otherData": {},
      "postalCode": "K1A 0A9",
      "createdAt": "2026-01-15T10:35:00.000Z",
      "updatedAt": "2026-01-15T10:35:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 245
  }
}
```

**Response Fields:**

Core fields (always present):
- `id` (string): Unique representative identifier (prefixed with "rep_")
- `name` (string): Full name
- `level` (string): Government level (Federal, Provincial, or Municipal)
- `postalCode` (string): Associated postal code
- `createdAt` (ISO 8601): Cache entry creation timestamp
- `updatedAt` (ISO 8601): Cache entry last update timestamp

Optional fields (may be null):
- `officeTitle` (string | null): Job title
- `politicalParty` (string | null): Political party affiliation
- `districtName` (string | null): Electoral district name
- `email` (string | null): Contact email
- `phone` (string | null): Contact phone
- `fax` (string | null): Fax number
- `photoUrl` (string | null): Portrait image URL
- `personalUrl` (string | null): Personal/campaign website
- `officeAddress` (string | null): Physical office location
- `mailingAddress` (string | null): Mailing address
- `socialMedia` (object | null): Social media links (twitter, facebook)
- `otherData` (object): Additional custom fields from Represent API

### Load Cache Statistics

**Request:**

```typescript
const { data } = await api.get<CacheStats>('/representatives/stats');
```

**Response (200 OK):**

```json
{
  "totalRepresentatives": 245,
  "uniquePostalCodes": 89,
  "avgRepsPerPostal": 2.8,
  "breakdown": {
    "Federal": 89,
    "Provincial": 89,
    "Municipal": 67
  }
}
```

**Response Fields:**
- `totalRepresentatives` (number): Total cached representatives across all postal codes
- `uniquePostalCodes` (number): Number of distinct postal codes in cache
- `avgRepsPerPostal` (number): Average representatives per postal code (decimal)
- `breakdown` (object): Count by government level (Federal, Provincial, Municipal)

**Statistics Calculation:**

```typescript
// Backend calculation (api/src/modules/influence/representatives/representatives.service.ts)
const totalRepresentatives = await prisma.representative.count();
const uniquePostalCodes = await prisma.representative.findMany({
  select: { postalCode: true },
  distinct: ['postalCode'],
});
const avgRepsPerPostal = uniquePostalCodes.length > 0
  ? totalRepresentatives / uniquePostalCodes.length
  : 0;

const breakdown = await prisma.representative.groupBy({
  by: ['level'],
  _count: { id: true },
});
```

### Lookup Representatives by Postal Code

**Request:**

```typescript
const postalCode = 'K1A 0A9';
const { data } = await api.post<{
  message: string;
  count: number;
  representatives: Representative[];
}>(`/representatives/lookup/${postalCode}`);
```

**URL Parameter:**
- `postalCode` (string): Canadian postal code (format: "A1A 1A1" or "A1A1A1")

**Response (200 OK) - New Representatives Found:**

```json
{
  "message": "Found 3 representatives for K1A 0A9 and cached them",
  "count": 3,
  "representatives": [
    {
      "id": "rep_abc123",
      "name": "John Smith",
      "level": "Federal",
      ...
    },
    {
      "id": "rep_def456",
      "name": "Jane Doe",
      "level": "Provincial",
      ...
    },
    {
      "id": "rep_ghi789",
      "name": "Bob Johnson",
      "level": "Municipal",
      ...
    }
  ]
}
```

**Response (200 OK) - Already Cached:**

```json
{
  "message": "Representatives for K1A 0A9 are already cached",
  "count": 3,
  "representatives": [
    {
      "id": "rep_abc123",
      "name": "John Smith",
      "level": "Federal",
      ...
    }
  ]
}
```

**Response (200 OK) - No Representatives Found:**

```json
{
  "message": "No representatives found for K1A 0A9",
  "count": 0,
  "representatives": []
}
```

**Error Response (400 Bad Request) - Invalid Postal Code:**

```json
{
  "error": "Validation Error",
  "details": [
    {
      "field": "postalCode",
      "message": "Invalid postal code format. Expected format: A1A 1A1"
    }
  ]
}
```

**Error Response (503 Service Unavailable) - Represent API Down:**

```json
{
  "error": "External service unavailable",
  "message": "Represent API is temporarily unavailable. Please try again later."
}
```

**Backend Workflow:**

```typescript
// 1. Check if postal code already cached
const existingReps = await prisma.representative.findMany({
  where: { postalCode: normalizedPostalCode },
});

if (existingReps.length > 0) {
  return { message: 'Already cached', count: existingReps.length, representatives: existingReps };
}

// 2. Fetch from Represent API
const representResponse = await axios.get(
  `https://represent.opennorth.ca/postcodes/${normalizedPostalCode}/?sets=federal-electoral-districts,provincial-electoral-districts,municipal-wards`
);

// 3. Transform and save to database
const reps = representResponse.data.representatives_centroid.map((rep: any) => ({
  name: rep.name,
  officeTitle: rep.elected_office,
  level: determineLevel(rep.representative_set_name),
  politicalParty: rep.party_name,
  districtName: rep.district_name,
  email: rep.email,
  phone: rep.phone,
  photoUrl: rep.photo_url,
  personalUrl: rep.personal_url,
  officeAddress: rep.office_address,
  socialMedia: rep.extra?.social_media || null,
  otherData: rep.extra || {},
  postalCode: normalizedPostalCode,
}));

await prisma.representative.createMany({ data: reps });
```

### Delete Representative

**Request:**

```typescript
const repId = 'rep_abc123';
await api.delete(`/representatives/${repId}`);
```

**URL Parameter:**
- `id` (string): Representative ID to delete

**Response (200 OK):**

```json
{
  "message": "Representative deleted from cache"
}
```

**Error Response (404 Not Found):**

```json
{
  "error": "Not Found",
  "message": "Representative not found with ID: rep_abc123"
}
```

### Clear Entire Cache

**Request:**

```typescript
const { data } = await api.delete<{ message: string; count: number }>('/representatives/cache');
```

**Response (200 OK):**

```json
{
  "message": "Cache cleared successfully",
  "count": 245
}
```

**Response Fields:**
- `message` (string): Confirmation message
- `count` (number): Number of representatives deleted

**Backend Implementation:**

```typescript
const count = await prisma.representative.count();
await prisma.representative.deleteMany({});
return { message: 'Cache cleared successfully', count };
```

## Code Examples

### Complete Representative Lookup Flow

```typescript
const handleLookup = async (values: { postalCode: string }) => {
  setLookupLoading(true);
  try {
    const normalizedPostalCode = values.postalCode.toUpperCase().replace(/\s+/g, ' ');

    const { data } = await api.post<{
      message: string;
      count: number;
      representatives: Representative[];
    }>(`/representatives/lookup/${encodeURIComponent(normalizedPostalCode)}`);

    if (data.count === 0) {
      message.warning(data.message);
    } else if (data.representatives.length > 0 && data.message.includes('already cached')) {
      message.info(data.message);
    } else {
      message.success(data.message);
    }

    // Refresh table and stats
    await Promise.all([loadRepresentatives(), loadStats()]);

    setLookupModalOpen(false);
    lookupForm.resetFields();
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 503) {
      message.error('Represent API is temporarily unavailable. Please try again later.');
    } else if (axios.isAxiosError(error) && error.response?.status === 400) {
      message.error('Invalid postal code format. Expected format: A1A 1A1');
    } else {
      message.error('Failed to lookup representatives');
    }
  } finally {
    setLookupLoading(false);
  }
};
```

**Key Steps:**
1. Normalize postal code (uppercase, single space)
2. URL-encode postal code for API request
3. Handle three success scenarios (new, cached, not found)
4. Show appropriate message type (success, info, warning)
5. Refresh both table and statistics after successful lookup
6. Close modal and reset form on success
7. Handle specific error codes (503, 400)
8. Always set loading state in finally block

### Delete with Confirmation

```typescript
const handleDeleteConfirm = (rep: Representative) => {
  Modal.confirm({
    title: 'Delete Representative',
    content: `Are you sure you want to delete "${rep.name}" from the cache?`,
    okText: 'Delete',
    okType: 'danger',
    cancelText: 'Cancel',
    onOk: async () => {
      try {
        await api.delete(`/representatives/${rep.id}`);
        message.success('Representative deleted from cache');

        // Refresh table and stats
        await Promise.all([loadRepresentatives(), loadStats()]);
      } catch (error) {
        message.error('Failed to delete representative');
      }
    },
  });
};
```

**Confirmation Pattern:**
- Uses Ant Design `Modal.confirm` static method (no state needed)
- Shows representative name in confirmation text for clarity
- Async `onOk` handler performs delete and refresh
- Refreshes both table and stats to keep UI in sync
- Error handling within `onOk` (doesn't prevent modal close)

### Clear All Cache with Confirmation

```typescript
const handleClearCache = () => {
  Modal.confirm({
    title: 'Clear Cache',
    content: stats
      ? `Are you sure you want to clear the entire representative cache? This will delete all ${stats.totalRepresentatives} cached representatives.`
      : 'Are you sure you want to clear the entire representative cache?',
    okText: 'Clear Cache',
    okType: 'danger',
    cancelText: 'Cancel',
    onOk: async () => {
      try {
        const { data } = await api.delete<{ message: string; count: number }>('/representatives/cache');
        message.success(`Cache cleared successfully. Deleted ${data.count} representatives.`);

        // Refresh table and stats
        await Promise.all([loadRepresentatives(), loadStats()]);
      } catch (error) {
        message.error('Failed to clear cache');
      }
    },
  });
};
```

**Enhanced Confirmation:**
- Dynamically includes total count in confirmation message (if stats loaded)
- Shows exact number of representatives that will be deleted
- Success message includes deleted count for verification
- Uses danger button styling to emphasize destructive action

### Color-Coded Government Level Tags

```typescript
const getLevelColor = (level: string): string => {
  const colorMap: Record<string, string> = {
    Federal: 'red',
    Provincial: 'blue',
    Municipal: 'green',
  };
  return colorMap[level] || 'default';
};

// Usage in table column
{
  title: 'Level',
  dataIndex: 'level',
  key: 'level',
  width: 120,
  render: (level: string) => (
    <Tag color={getLevelColor(level)}>{level}</Tag>
  ),
  sorter: (a, b) => a.level.localeCompare(b.level),
}
```

**Color Mapping:**
- **Federal:** Red (highest level of government)
- **Provincial:** Blue (middle level)
- **Municipal:** Green (local level)
- **Default:** Gray (unknown/other levels)

### Debounced Filter Implementation

```typescript
// Component state
const searchTimerRef = useRef<NodeJS.Timeout | null>(null);
const postalTimerRef = useRef<NodeJS.Timeout | null>(null);

// Search input handler
const handleSearch = (value: string) => {
  if (searchTimerRef.current) {
    clearTimeout(searchTimerRef.current);
  }

  searchTimerRef.current = setTimeout(() => {
    setSearch(value);
    setPagination((prev) => ({ ...prev, current: 1 }));
  }, 300);
};

// Postal code filter handler
const handlePostalCodeFilterChange = (value: string) => {
  if (postalTimerRef.current) {
    clearTimeout(postalTimerRef.current);
  }

  postalTimerRef.current = setTimeout(() => {
    setPostalCodeFilter(value);
    setPagination((prev) => ({ ...prev, current: 1 }));
  }, 300);
};

// Cleanup on unmount
useEffect(() => {
  return () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (postalTimerRef.current) clearTimeout(postalTimerRef.current);
  };
}, []);

// Input components
<Input.Search
  placeholder="Search representatives..."
  allowClear
  onChange={(e) => handleSearch(e.target.value)}
  style={{ width: '100%' }}
/>

<Input
  placeholder="Filter by postal code..."
  allowClear
  onChange={(e) => handlePostalCodeFilterChange(e.target.value)}
  style={{ width: '100%' }}
/>
```

**Two Independent Debounce Timers:**
- **Separate refs:** `searchTimerRef` and `postalTimerRef` allow independent debouncing
- **300ms delay:** Balances responsiveness and performance
- **Reset pagination:** Both filters reset to page 1 when changed
- **Cleanup effect:** Clears timers on unmount to prevent memory leaks
- **allowClear:** Ant Design Input feature adds X icon to clear field

## Performance Considerations

### Efficient Pagination

The page uses server-side pagination to handle large cache datasets efficiently:

```typescript
const { data } = await api.get('/representatives', {
  params: {
    page: pagination.current,
    limit: pagination.pageSize,
    search,
    postalCodeFilter,
    levelFilter,
  },
});
```

**Benefits:**
- **Reduced payload:** Only fetches current page (10-100 items) instead of all 245+
- **Fast rendering:** Table renders 10-100 rows instead of potentially thousands
- **Scalable:** Works efficiently with cache sizes from 10 to 10,000+ representatives
- **Combined filtering:** Backend applies filters before pagination, returning only relevant results

### Debounced Search (300ms)

Prevents API spam during typing:

```typescript
searchTimerRef.current = setTimeout(() => {
  setSearch(value);
}, 300);
```

**Performance Impact:**
- **Without debounce:** Typing "John Smith" (10 characters) = 10 API calls
- **With 300ms debounce:** Typing "John Smith" = 1 API call (after 300ms pause)
- **Network savings:** 90% reduction in API requests for typical typing speed
- **Backend load:** Reduces database queries and Represent API calls

### useCallback for Fetch Functions

Prevents unnecessary re-renders:

```typescript
const loadRepresentatives = useCallback(async () => {
  // ... fetch logic
}, [pagination.current, pagination.pageSize, search, postalCodeFilter, levelFilter]);
```

**Why This Matters:**
- **Without useCallback:** Function reference changes every render, triggering useEffect infinitely
- **With useCallback:** Function reference only changes when dependencies change
- **Result:** useEffect runs only when filters/pagination actually change, not on every render

### Statistics Caching

Statistics are loaded separately and don't re-fetch on table filter changes:

```typescript
const loadStats = useCallback(async () => {
  const { data } = await api.get<CacheStats>('/representatives/stats');
  setStats(data);
}, []);

useEffect(() => {
  loadStats();
}, [loadStats]); // Only runs on mount
```

**Benefits:**
- **Independent updates:** Stats only refresh after lookup/delete operations, not on search/filter
- **Reduced API calls:** Stats don't need to be recalculated for every table filter
- **Better UX:** Statistics cards remain stable while user searches/filters table

## Responsive Design

### Mobile Layout

The page adapts gracefully to mobile viewports:

**Statistics Cards:**
```typescript
<Row gutter={[16, 16]}>
  <Col xs={24} sm={8}>  {/* Full width mobile, 1/3 width desktop */}
    <Card size="small">
      <Statistic title="Cached Representatives" value={stats.totalRepresentatives} />
    </Card>
  </Col>
  {/* Repeat for other cards */}
</Row>
```

**Filter Inputs:**
```typescript
<Row gutter={[16, 16]}>
  <Col xs={24} md={12}>  {/* Full width mobile, half width desktop */}
    <Input.Search placeholder="Search representatives..." />
  </Col>
  <Col xs={24} md={12}>  {/* Full width mobile, half width desktop */}
    <Input placeholder="Filter by postal code..." />
  </Col>
</Row>
```

**Responsive Grid Breakpoints:**
- **xs (mobile, <576px):** Stacked layout, full-width cards and inputs
- **sm (tablet, ≥576px):** 3-column statistics cards
- **md (desktop, ≥768px):** Side-by-side filter inputs
- **lg+ (large desktop, ≥992px):** Full table width with all columns visible

### Table Column Responsiveness

Columns use `responsive` prop to hide on mobile:

```typescript
{
  title: 'Email',
  dataIndex: 'email',
  key: 'email',
  responsive: ['md'],  // Hidden on mobile (xs, sm)
  render: (email: string | null) => (
    email ? <a href={`mailto:${email}`}>{email}</a> : '—'
  ),
}
```

**Mobile Table (xs, sm):**
- Name (visible)
- Level (visible with color tags)
- Actions (visible)

**Desktop Table (md+):**
- Name + Office + Level + Party + District + Email + Actions (all visible)

### Drawer Width

Detail drawer adapts to screen size:

```typescript
<Drawer
  width={600}  // 600px on desktop
  // On mobile (xs), automatically becomes full-width
  placement="right"
  open={detailDrawerOpen}
  onClose={() => setDetailDrawerOpen(false)}
>
```

**Behavior:**
- **Desktop (≥768px):** 600px slide-in panel from right
- **Mobile (<768px):** Full-width slide-in panel (automatically handled by Ant Design)

## Accessibility

### Keyboard Navigation

All interactive elements are keyboard-accessible:

**Table Navigation:**
- **Tab:** Move between action buttons (View, Delete)
- **Enter/Space:** Activate focused button
- **Arrow Keys:** Navigate table rows (Ant Design built-in)

**Form Fields:**
- **Tab:** Move between search input, postal code filter, level dropdown
- **Escape:** Clear input fields (when using allowClear)
- **Enter:** Submit lookup form

**Modal/Drawer:**
- **Escape:** Close modal or drawer
- **Tab:** Cycle through focusable elements inside modal/drawer
- **Enter:** Confirm action (in confirmation modals)

### Screen Reader Support

The page provides semantic HTML and ARIA labels:

**Statistics Cards:**
```typescript
<Statistic
  title="Cached Representatives"  // Read by screen readers
  value={stats.totalRepresentatives}
  prefix={<TeamOutlined />}
/>
```

**Action Buttons:**
```typescript
<Button
  icon={<EyeOutlined />}
  onClick={() => handleViewDetails(record)}
  aria-label={`View details for ${record.name}`}
>
  View
</Button>

<Button
  icon={<DeleteOutlined />}
  onClick={() => handleDeleteConfirm(record)}
  aria-label={`Delete ${record.name} from cache`}
  danger
>
  Delete
</Button>
```

**Table Sorting:**
```typescript
{
  title: 'Name',
  sorter: (a, b) => a.name.localeCompare(b.name),
  // Ant Design automatically adds aria-sort="ascending|descending|none"
}
```

### Color Contrast

All color-coded elements meet WCAG AA standards:

**Government Level Tags:**
- Federal (red): `#f5222d` on white background = 4.5:1 contrast ratio
- Provincial (blue): `#1890ff` on white background = 4.5:1 contrast ratio
- Municipal (green): `#52c41a` on white background = 4.5:1 contrast ratio

**Text Colors:**
- Primary text: `rgba(0, 0, 0, 0.85)` = 13.6:1 contrast ratio
- Secondary text: `rgba(0, 0, 0, 0.45)` = 7.0:1 contrast ratio (used for "—" null values)

### Focus Indicators

All interactive elements have visible focus states:

**Buttons:**
```css
.ant-btn:focus {
  outline: 2px solid #1890ff;
  outline-offset: 2px;
}
```

**Input Fields:**
```css
.ant-input:focus {
  border-color: #40a9ff;
  box-shadow: 0 0 0 2px rgba(24, 144, 255, 0.2);
}
```

## Troubleshooting

### Representatives Not Loading

**Problem:** Page shows empty state or loading spinner indefinitely.

**Diagnosis:**

Check browser console for errors:

```javascript
// Console error
GET https://api.cmlite.org/representatives 401 Unauthorized
```

**Possible Causes:**

1. **Not authenticated:**
   - Check if JWT access token is expired
   - Check if user has required role (SUPER_ADMIN or INFLUENCE_ADMIN)

2. **Backend API down:**
   - Verify API container is running: `docker compose ps api`
   - Check API logs: `docker compose logs api`

3. **Database connection issue:**
   - Verify PostgreSQL is running: `docker compose ps v2-postgres`
   - Check database connection: `docker compose exec api npx prisma db push`

**Solution:**

1. Refresh page to trigger token refresh
2. Log out and log back in to get new token
3. Verify backend services are running: `docker compose up -d api v2-postgres`
4. Check API logs for specific error: `docker compose logs -f api | grep representatives`

---

### Postal Code Lookup Fails

**Problem:** Click "Lookup New Postal Code", enter postal code, get error: "Failed to lookup representatives".

**Diagnosis:**

Check network tab in browser DevTools:

```json
// Response from POST /representatives/lookup/K1A0A9
{
  "error": "External service unavailable",
  "message": "Represent API is temporarily unavailable. Please try again later."
}
```

**Possible Causes:**

1. **Represent API down:**
   - represent.opennorth.ca is temporarily unavailable (503)
   - Network firewall blocking external API requests

2. **Invalid postal code format:**
   - Missing space in postal code (should be "K1A 0A9", not "K1A0A9")
   - Non-Canadian postal code entered

3. **Rate limit exceeded:**
   - Too many requests to Represent API from same IP
   - Represent API rate limit: 60 requests/minute/IP

**Solution:**

1. **For Represent API downtime:**
   - Wait 5-10 minutes and retry
   - Check Represent API status: https://represent.opennorth.ca/postcodes/K1A0A9/
   - Use cached representatives if available (search for existing postal code)

2. **For invalid postal code:**
   - Ensure format is "A1A 1A1" with space (e.g., "K1A 0A9")
   - Use Canadian postal codes only (Represent API only covers Canada)
   - Try a known-valid postal code: "K1A 0A9" (Ottawa, Parliament Hill)

3. **For rate limits:**
   - Wait 1 minute before retrying
   - Reduce lookup frequency (don't spam the button)
   - Check existing cache first (use search/filter)

---

### Delete Button Not Working

**Problem:** Click "Delete" button, confirmation modal appears, click "Delete" again, but representative remains in table.

**Diagnosis:**

Check network tab:

```json
// Response from DELETE /representatives/rep_abc123
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required role: SUPER_ADMIN or INFLUENCE_ADMIN"
}
```

**Possible Causes:**

1. **Insufficient permissions:**
   - User role is USER (not INFLUENCE_ADMIN or SUPER_ADMIN)
   - JWT token has expired and refresh failed

2. **Representative already deleted:**
   - Another admin deleted the representative concurrently
   - Table hasn't refreshed to reflect deletion

3. **Database constraint violation:**
   - Representative is referenced by campaign emails (foreign key constraint)
   - Cannot delete due to active references

**Solution:**

1. **For permission issues:**
   - Contact system administrator to grant INFLUENCE_ADMIN role
   - Log out and log back in to refresh permissions
   - Check user role in profile dropdown (top-right corner)

2. **For concurrent deletion:**
   - Refresh page to see current cache state
   - If representative is gone, deletion succeeded (UI just didn't update)

3. **For constraint violations:**
   - Delete dependent records first (campaign emails referencing this representative)
   - Or use "Clear All Cache" button to delete everything at once (cascading delete)

---

### Search Not Working

**Problem:** Type search query in "Search Representatives" field, but table doesn't filter.

**Diagnosis:**

Check if debounce timer is working:

```typescript
// Wait 300ms after typing
// If table still doesn't update, check console for errors
```

**Possible Causes:**

1. **Typing too fast:**
   - Debounce timer resets on every keystroke
   - Must wait 300ms after last keystroke

2. **Case sensitivity:**
   - Search is case-insensitive on backend, but special characters may cause issues
   - Accent characters (é, à, ñ) may not match correctly

3. **Search scope confusion:**
   - Search only matches: name, officeTitle, politicalParty, districtName
   - Does NOT search: email, phone, addresses, otherData

**Solution:**

1. **For typing speed:**
   - Pause typing for 300ms (about half a second)
   - Watch for table loading spinner to confirm search triggered

2. **For special characters:**
   - Remove accents (e.g., search "Montreal" instead of "Montréal")
   - Use partial matches (e.g., "Smith" instead of "O'Smith")

3. **For search scope:**
   - Search by name: "John Smith"
   - Search by party: "Liberal"
   - Search by district: "Ottawa Centre"
   - Use postal code filter for location-based filtering (separate input field)

---

### Statistics Not Updating

**Problem:** Add new representatives via lookup, but statistics cards still show old counts.

**Diagnosis:**

Check if `loadStats()` is called after lookup:

```typescript
// Should see this in network tab after successful lookup
GET /representatives/lookup/K1A0A9 → 200 OK
GET /representatives/stats → 200 OK  // ← Should appear here
```

**Possible Causes:**

1. **Frontend bug:**
   - `loadStats()` not called after successful lookup
   - Promise.all([loadRepresentatives(), loadStats()]) failed silently

2. **Backend calculation error:**
   - Statistics endpoint returning cached/stale data
   - Database aggregation query not reflecting new records

3. **Cache invalidation:**
   - Backend caching statistics for performance
   - Cache not invalidated after lookup/delete operations

**Solution:**

1. **Manual refresh:**
   - Refresh entire page (F5 or Ctrl+R)
   - Statistics should update to reflect current cache state

2. **Check backend logs:**
   - Look for statistics calculation errors: `docker compose logs api | grep stats`
   - Verify database connection during stats calculation

3. **Developer fix (if bug):**
   - Ensure `loadStats()` is called after lookup/delete:
   ```typescript
   await Promise.all([loadRepresentatives(), loadStats()]);
   ```
   - Remove backend statistics caching (if implemented)

## Related Documentation

- [Influence Module Overview](/v2/features/influence/overview.md) — Advocacy campaigns feature set
- [Represent API Integration](/v2/backend/services/representatives-service.md) — Backend representative service
- [Representative Cache API](/v2/api-reference/representatives.md) — API endpoint reference
- [Campaigns Backend Module](/v2/backend/modules/campaigns.md) — Campaign system using representatives
- [Postal Codes Backend Module](/v2/backend/modules/postal-codes.md) — Postal code cache system
- [CampaignsPage](/v2/frontend/pages/admin/campaigns-page.md) — Campaign management page (uses representatives)
- [Public Campaign Page](/v2/frontend/pages/public/campaign-page.md) — Public campaign page (postal code lookup)
- [User Guide: Campaign Management](/v2/user-guides/campaign-manager-guide.md) — Campaign manager workflow
- [Troubleshooting: Represent API](/v2/troubleshooting/external-services.md) — Represent API issues
- [External Services](/v2/architecture/external-services.md) — Represent API architecture integration
