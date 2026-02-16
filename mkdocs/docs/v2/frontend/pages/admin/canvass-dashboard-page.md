# CanvassDashboardPage

## Overview

The CanvassDashboardPage provides a real-time administrative overview of all volunteer canvassing activities across all cuts. It displays live statistics (total visits, active volunteers, active sessions), a chronological activity feed showing recent visit outcomes, cut-by-cut progress tracking with completion percentages, a volunteer leaderboard ranked by visit count, and an interactive map showing active volunteers' current GPS positions. The dashboard auto-refreshes every 30 seconds to maintain real-time accuracy.

**Route:** `/app/canvass/dashboard`
**Component:** `admin/src/pages/CanvassDashboardPage.tsx` (316 lines)
**Auth Required:** Yes (SUPER_ADMIN or MAP_ADMIN role recommended)
**Layout:** AppLayout
**Backend Module:** `api/src/modules/map/canvass/`

## Screenshot

[Screenshot: CanvassDashboardPage with "Canvass Dashboard" title and refresh icon button. Below are four statistics cards in a row: "Total Visits: 1,247", "Active Volunteers: 8", "Active Sessions: 5", "Avg Visits per Session: 23.7". Below that is a two-column layout: left side has "Recent Activity" card with scrollable feed showing timestamped visit entries like "John Doe - NOT_HOME (123 Main St) - 2 mins ago"; right side has two stacked cards: "Cut Progress" showing progress bars for each cut with percentages, and "Top Volunteers" showing ranked list with visit counts. At bottom is full-width "Live Volunteer Map" card with Leaflet map showing blue circle markers for active volunteer positions, colored polygon overlays for cuts, and legend in bottom-right corner.]

## Features

- **Real-time statistics** — Total visits, active volunteers, active sessions, average visits per session
- **Auto-refresh** — Updates every 30 seconds automatically (configurable interval)
- **Activity feed** — Chronological list of recent visits with outcome, address, timestamp
- **Cut progress tracking** — Progress bars showing visit completion percentage per cut
- **Volunteer leaderboard** — Top 10 volunteers ranked by total visit count
- **Live volunteer map** — Interactive Leaflet map showing active volunteers' GPS positions
- **Manual refresh** — Refresh button to update data immediately
- **Responsive design** — Two-column layout on desktop, stacked on mobile
- **Color-coded outcomes** — Visit outcomes highlighted with semantic colors (green, red, orange, blue)
- **Relative timestamps** — Human-readable time since visit (e.g., "2 mins ago", "1 hour ago")
- **Empty states** — Friendly messages when no data available
- **Cut filtering** — Click cut name in progress list to view cut details

## User Workflow

### Monitoring Active Canvassing

1. Navigate to `/app/canvass/dashboard`
2. Page loads with initial data fetch
3. View **statistics cards** (top row):
   - **Total Visits:** All-time visit count across all cuts
   - **Active Volunteers:** Currently signed in with active sessions
   - **Active Sessions:** Currently ACTIVE sessions (not COMPLETED or ABANDONED)
   - **Avg Visits per Session:** Total visits / total sessions
4. Observe **auto-refresh** indicator:
   - Page refreshes every 30 seconds
   - No loading spinner (silent refresh)
   - Data updates smoothly without UI flicker
5. Monitor **activity feed** (left column):
   - See most recent 20 visits
   - Each entry shows: volunteer name, outcome, address, relative time
   - Color-coded by outcome (Answered=green, Not Home=red, etc.)
   - Auto-scrolls to top when new visits appear
6. Track **cut progress** (right column, top):
   - See all cuts with visit counts
   - Progress bars show completion percentage
   - Percentage calculated as (visits / locations) × 100%
7. View **volunteer leaderboard** (right column, bottom):
   - Top 10 volunteers by visit count
   - Shows total visits per volunteer
   - Ranked 1st to 10th place
8. Use **live map** (bottom):
   - See active volunteers as blue circle markers
   - View cut polygons as colored overlays
   - Zoom and pan to explore territory
   - Hover over markers for volunteer name and current location

### Responding to Activity

1. Notice new visit in activity feed (e.g., "Jane Doe - ANSWERED - 456 Oak Ave - Just now")
2. Click **cut name** in progress section to view cut details:
   - Navigates to `/app/map/cuts?id={cutId}`
   - Opens CutsPage filtered to that cut
   - Can view all locations, edit cut, or export data
3. Click **volunteer name** in leaderboard to view volunteer details:
   - Navigates to `/app/users?id={userId}`
   - Opens UsersPage filtered to that user
   - Can edit user info, assign roles, or view all visits
4. Click **refresh button** (top-right, next to title) to force immediate data update:
   - Fetches latest data from API
   - Updates all sections simultaneously
   - Useful when expecting urgent update (e.g., shift just ended)

### Identifying Issues

1. **No Active Volunteers:**
   - Statistics show "Active Volunteers: 0"
   - Activity feed is empty or stale
   - **Action:** Check if any shifts are scheduled, contact volunteers to start shifts

2. **High "Not Home" Rate:**
   - Activity feed shows many red "NOT_HOME" entries
   - **Action:** Consider rescheduling shifts to evening hours when residents more likely home

3. **Stalled Sessions:**
   - Active Sessions count doesn't decrease over time
   - **Action:** Check for abandoned sessions (volunteers forgot to end session), manually close via backend

4. **Volunteers Off Course:**
   - Live map shows volunteer marker far from assigned cut polygon
   - **Action:** Contact volunteer to redirect back to assigned territory

5. **Low Visits per Session:**
   - Average visits per session below expected rate (e.g., < 10)
   - **Action:** Investigate if locations are too far apart, provide walking route optimization

### Using Live Map

1. Scroll to **"Live Volunteer Map"** card at bottom
2. Map loads with:
   - Cut polygons as colored overlays (semi-transparent fill)
   - Active volunteer markers as blue circles
   - Legend in bottom-right corner
3. **Zoom controls:**
   - Plus (+) button: Zoom in
   - Minus (−) button: Zoom out
   - Scroll wheel: Zoom in/out
4. **Pan:**
   - Click and drag map to move view
   - Double-click to zoom in on point
5. **Marker interaction:**
   - Hover over blue marker: Tooltip shows volunteer name
   - Click marker: Opens popup with volunteer details (name, current session, visit count)
6. **Polygon interaction:**
   - Hover over cut polygon: Tooltip shows cut name and visit count
   - Click polygon: Navigates to cut details page

## Component Breakdown

### Ant Design Components Used

- **Typography.Title** — Page heading ("Canvass Dashboard")
- **Typography.Text** — Labels, descriptions, empty state text
- **Row / Col** — Grid layout for statistics cards and two-column layout
- **Card** — Container for all sections (stats, activity, progress, leaderboard, map)
- **Statistic** — Formatted numeric statistics display
- **Button** — Refresh button (top-right)
- **List** — Activity feed list
- **List.Item** — Individual activity entries
- **Progress** — Cut progress bars
- **Empty** — Empty state when no data available
- **Tooltip** — Hover tooltips on map markers
- **Spin** — Loading spinner during initial data fetch

### Custom Components

- **AdminMapView** — Leaflet map wrapper with volunteer markers and cut overlays
  - Renders active volunteer positions as blue circle markers
  - Renders cut polygons as colored overlays
  - Provides zoom/pan controls
  - Auto-centers on volunteer cluster

### Statistics Cards

```typescript
<Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
  <Col xs={24} sm={12} md={6}>
    <Card>
      <Statistic
        title="Total Visits"
        value={stats.totalVisits}
        prefix={<CheckCircleOutlined />}
        valueStyle={{ color: '#3f8600' }}
      />
    </Card>
  </Col>
  <Col xs={24} sm={12} md={6}>
    <Card>
      <Statistic
        title="Active Volunteers"
        value={stats.activeVolunteers}
        prefix={<TeamOutlined />}
        valueStyle={{ color: '#1890ff' }}
      />
    </Card>
  </Col>
  <Col xs={24} sm={12} md={6}>
    <Card>
      <Statistic
        title="Active Sessions"
        value={stats.activeSessions}
        prefix={<FieldTimeOutlined />}
        valueStyle={{ color: '#faad14' }}
      />
    </Card>
  </Col>
  <Col xs={24} sm={12} md={6}>
    <Card>
      <Statistic
        title="Avg Visits per Session"
        value={stats.avgVisitsPerSession}
        precision={1}
        prefix={<LineChartOutlined />}
        valueStyle={{ color: '#722ed1' }}
      />
    </Card>
  </Col>
</Row>
```

**Responsive Grid:**
- **Mobile (xs, <576px):** Stacked cards (24 columns = full width)
- **Tablet (sm, ≥576px):** 2 columns (12 columns each = 50% width)
- **Desktop (md, ≥768px):** 4 columns (6 columns each = 25% width)

**Color-Coded Values:**
- Total Visits: Green (#3f8600) — success metric
- Active Volunteers: Blue (#1890ff) — informational
- Active Sessions: Orange (#faad14) — warning/attention
- Avg Visits per Session: Purple (#722ed1) — analytical

### Activity Feed

```typescript
<Card
  title="Recent Activity"
  style={{ height: 400, overflow: 'auto' }}
>
  <List
    dataSource={recentActivity}
    renderItem={(activity) => (
      <List.Item>
        <Space direction="vertical" size={0} style={{ width: '100%' }}>
          <Space>
            <Text strong>{activity.volunteerName}</Text>
            <Tag color={getOutcomeColor(activity.outcome)}>
              {formatOutcome(activity.outcome)}
            </Tag>
          </Space>
          <Text type="secondary" style={{ fontSize: 13 }}>
            {activity.address}
          </Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {formatRelativeTime(activity.timestamp)}
          </Text>
        </Space>
      </List.Item>
    )}
  />
</Card>
```

**Activity Entry Structure:**
- **Line 1:** Volunteer name (bold) + Outcome tag (color-coded)
- **Line 2:** Location address (secondary gray text)
- **Line 3:** Relative timestamp (smaller secondary text)

**Outcome Color Mapping:**

```typescript
function getOutcomeColor(outcome: string): string {
  const colorMap: Record<string, string> = {
    ANSWERED: 'green',
    NOT_HOME: 'red',
    MOVED: 'orange',
    REFUSED: 'volcano',
    INACCESSIBLE: 'default',
    OTHER: 'blue',
  };
  return colorMap[outcome] || 'default';
}
```

**Relative Time Formatting:**

```typescript
function formatRelativeTime(timestamp: string): string {
  const now = dayjs();
  const visitTime = dayjs(timestamp);
  const diffMinutes = now.diff(visitTime, 'minute');

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes} min${diffMinutes > 1 ? 's' : ''} ago`;

  const diffHours = now.diff(visitTime, 'hour');
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;

  const diffDays = now.diff(visitTime, 'day');
  return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
}
```

### Cut Progress Section

```typescript
<Card title="Cut Progress" style={{ marginBottom: 16 }}>
  <Space direction="vertical" size="middle" style={{ width: '100%' }}>
    {cutProgress.map((cut) => (
      <div key={cut.id}>
        <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 4 }}>
          <Text strong>{cut.name}</Text>
          <Text type="secondary">
            {cut.visitCount} / {cut.locationCount} locations
          </Text>
        </Space>
        <Progress
          percent={cut.percentage}
          status={cut.percentage === 100 ? 'success' : 'active'}
          strokeColor={cut.percentage === 100 ? '#52c41a' : '#1890ff'}
        />
      </div>
    ))}
  </Space>
</Card>
```

**Progress Calculation:**

```typescript
const percentage = Math.round((cut.visitCount / cut.locationCount) * 100);
```

**Progress Bar States:**
- **Active (< 100%):** Blue bar, animated stripes
- **Success (100%):** Green bar, checkmark icon
- **Empty (0%):** Gray bar, no progress

### Volunteer Leaderboard

```typescript
<Card title="Top Volunteers">
  <List
    dataSource={topVolunteers.slice(0, 10)}  // Top 10 only
    renderItem={(volunteer, index) => (
      <List.Item>
        <Space>
          <Text strong style={{ fontSize: 16 }}>
            #{index + 1}
          </Text>
          <Text>{volunteer.name}</Text>
        </Space>
        <Tag color="blue">{volunteer.visitCount} visits</Tag>
      </List.Item>
    )}
  />
</Card>
```

**Ranking Display:**
- **#1-3:** Bold, larger font (emphasize top performers)
- **#4-10:** Standard font
- **Visit count:** Blue badge on right side

### Live Volunteer Map

```typescript
<Card title="Live Volunteer Map" style={{ marginTop: 24 }}>
  <div style={{ height: 500 }}>
    <AdminMapView
      cuts={cuts}
      volunteers={activeVolunteers}
      showCutOverlays={true}
      showVolunteerMarkers={true}
      autoCenter={true}
    />
  </div>
</Card>
```

**Map Features:**
- **Height:** Fixed 500px (provides adequate viewing area)
- **Auto-center:** Automatically zooms to show all active volunteers
- **Cut overlays:** Semi-transparent polygons with cut colors
- **Volunteer markers:** Blue circles at current GPS position
- **Legend:** Bottom-right corner explaining marker types

## State Management

### Local State (No Zustand Store)

```typescript
// Data state
const [stats, setStats] = useState<CanvassStats | null>(null);
const [recentActivity, setRecentActivity] = useState<CanvassVisit[]>([]);
const [cutProgress, setCutProgress] = useState<CutProgress[]>([]);
const [topVolunteers, setTopVolunteers] = useState<VolunteerStats[]>([]);
const [activeVolunteers, setActiveVolunteers] = useState<ActiveVolunteer[]>([]);
const [cuts, setCuts] = useState<Cut[]>([]);
const [loading, setLoading] = useState(true);
```

**No Global State:**

This page does NOT use Zustand stores. All data is fetched directly from the API and stored in local state. This is appropriate because:
- Dashboard data is admin-only (not shared with other pages)
- Data is highly dynamic (changes every 30 seconds)
- No need to persist data between page visits
- Simpler architecture without store overhead

### Auto-Refresh with useEffect

```typescript
const loadData = useCallback(async () => {
  try {
    // Fetch all data in parallel
    const [statsRes, activityRes, progressRes, volunteersRes, cutsRes, activePosRes] = await Promise.all([
      api.get<CanvassStats>('/canvass/admin/stats'),
      api.get<CanvassVisit[]>('/canvass/admin/recent-activity?limit=20'),
      api.get<CutProgress[]>('/canvass/admin/cut-progress'),
      api.get<VolunteerStats[]>('/canvass/admin/top-volunteers?limit=10'),
      api.get<Cut[]>('/cuts'),
      api.get<ActiveVolunteer[]>('/canvass/admin/active-volunteers'),
    ]);

    setStats(statsRes.data);
    setRecentActivity(activityRes.data);
    setCutProgress(progressRes.data);
    setTopVolunteers(volunteersRes.data);
    setCuts(cutsRes.data);
    setActiveVolunteers(activePosRes.data);
  } catch (error) {
    message.error('Failed to load dashboard data');
  } finally {
    setLoading(false);
  }
}, []);

useEffect(() => {
  // Initial load
  loadData();

  // Set up auto-refresh interval
  const interval = setInterval(loadData, 30000);  // Refresh every 30 seconds

  // Cleanup on unmount
  return () => clearInterval(interval);
}, [loadData]);
```

**Auto-Refresh Strategy:**

- **Initial load:** Immediate fetch on mount
- **Interval:** 30 seconds (30,000 milliseconds)
- **Parallel fetching:** 6 API calls executed simultaneously (Promise.all)
- **Silent refresh:** No loading spinner on auto-refresh (only on initial load)
- **Cleanup:** Clear interval on unmount to prevent memory leak

**Why 30 Seconds?**

- **Balance:** Frequent enough to feel real-time, infrequent enough to avoid API overload
- **Network efficiency:** 6 API calls every 30 seconds = 12 requests/minute (manageable)
- **Battery-friendly:** 30-second interval doesn't drain mobile devices excessively
- **Configurable:** Can be adjusted via environment variable if needed

### useCallback Optimization

```typescript
const loadData = useCallback(async () => {
  // ... fetch logic
}, []);

useEffect(() => {
  loadData();
  const interval = setInterval(loadData, 30000);
  return () => clearInterval(interval);
}, [loadData]);
```

**Why useCallback?**

- **Prevents infinite re-renders:** Without useCallback, useEffect would create new function reference on every render, triggering effect again
- **Stable interval:** Ensures setInterval always references same function instance
- **No dependencies:** Empty dependency array means function never re-created

## API Integration

### Endpoints Used

| Method | Endpoint | Purpose | Auth |
|--------|----------|---------|------|
| GET | `/api/canvass/admin/stats` | Overall statistics | Required (ADMIN) |
| GET | `/api/canvass/admin/recent-activity` | Recent 20 visits | Required (ADMIN) |
| GET | `/api/canvass/admin/cut-progress` | Cut-by-cut progress | Required (ADMIN) |
| GET | `/api/canvass/admin/top-volunteers` | Volunteer leaderboard | Required (ADMIN) |
| GET | `/api/canvass/admin/active-volunteers` | Live volunteer positions | Required (ADMIN) |
| GET | `/api/cuts` | All cuts for map | Required |

### Load Overall Statistics

**Request:**

```typescript
const { data } = await api.get<CanvassStats>('/canvass/admin/stats');
```

**Response (200 OK):**

```json
{
  "totalVisits": 1247,
  "activeVolunteers": 8,
  "activeSessions": 5,
  "avgVisitsPerSession": 23.7,
  "breakdown": {
    "ANSWERED": 523,
    "NOT_HOME": 412,
    "MOVED": 89,
    "REFUSED": 156,
    "INACCESSIBLE": 45,
    "OTHER": 22
  }
}
```

**Response Fields:**
- `totalVisits` (number): All-time visit count across all sessions
- `activeVolunteers` (number): Currently signed in with ACTIVE sessions
- `activeSessions` (number): Sessions with status = ACTIVE (not COMPLETED or ABANDONED)
- `avgVisitsPerSession` (number): Total visits / total sessions (decimal)
- `breakdown` (object): Visit count by outcome type

**Backend Calculation:**

```typescript
const totalVisits = await prisma.canvassVisit.count();

const activeSessions = await prisma.canvassSession.count({
  where: { status: 'ACTIVE' },
});

const activeVolunteers = await prisma.canvassSession.findMany({
  where: { status: 'ACTIVE' },
  distinct: ['userId'],
});

const allSessions = await prisma.canvassSession.count();
const avgVisitsPerSession = allSessions > 0 ? totalVisits / allSessions : 0;

const breakdown = await prisma.canvassVisit.groupBy({
  by: ['outcome'],
  _count: { id: true },
});
```

### Load Recent Activity

**Request:**

```typescript
const { data } = await api.get<CanvassVisit[]>('/canvass/admin/recent-activity', {
  params: { limit: 20 },
});
```

**Query Parameters:**
- `limit` (number, optional): Maximum number of visits to return (default: 20)

**Response (200 OK):**

```json
[
  {
    "id": "visit_abc123",
    "outcome": "ANSWERED",
    "address": "456 Oak Avenue",
    "timestamp": "2026-02-11T14:23:15.000Z",
    "volunteerName": "Jane Doe",
    "locationId": "loc_def456",
    "sessionId": "session_ghi789"
  },
  {
    "id": "visit_jkl012",
    "outcome": "NOT_HOME",
    "address": "123 Main Street",
    "timestamp": "2026-02-11T14:18:42.000Z",
    "volunteerName": "John Smith",
    "locationId": "loc_mno345",
    "sessionId": "session_pqr678"
  }
]
```

**Response Fields:**
- `id` (string): Unique visit identifier
- `outcome` (string): Visit outcome (ANSWERED, NOT_HOME, MOVED, REFUSED, INACCESSIBLE, OTHER)
- `address` (string): Location address
- `timestamp` (ISO 8601): Visit timestamp
- `volunteerName` (string): Name of volunteer who recorded visit
- `locationId` (string): Associated location ID
- `sessionId` (string): Associated canvass session ID

**Sorting:**
- Ordered by `timestamp DESC` (most recent first)

### Load Cut Progress

**Request:**

```typescript
const { data } = await api.get<CutProgress[]>('/canvass/admin/cut-progress');
```

**Response (200 OK):**

```json
[
  {
    "id": "cut_abc123",
    "name": "Downtown Core",
    "locationCount": 157,
    "visitCount": 89,
    "percentage": 57
  },
  {
    "id": "cut_def456",
    "name": "Riverside District",
    "locationCount": 203,
    "visitCount": 203,
    "percentage": 100
  },
  {
    "id": "cut_ghi789",
    "name": "Suburban Area",
    "locationCount": 312,
    "visitCount": 0,
    "percentage": 0
  }
]
```

**Response Fields:**
- `id` (string): Cut identifier
- `name` (string): Cut name
- `locationCount` (number): Total locations in cut
- `visitCount` (number): Number of locations with at least one visit
- `percentage` (number): Completion percentage (rounded to integer)

**Percentage Calculation:**

```typescript
// Backend calculation
const percentage = Math.round((visitCount / locationCount) * 100);
```

**Important:** A location is counted as "visited" if it has at least one CanvassVisit record, regardless of outcome. Multiple visits to same location don't increase count.

### Load Top Volunteers

**Request:**

```typescript
const { data } = await api.get<VolunteerStats[]>('/canvass/admin/top-volunteers', {
  params: { limit: 10 },
});
```

**Query Parameters:**
- `limit` (number, optional): Maximum number of volunteers to return (default: 10)

**Response (200 OK):**

```json
[
  {
    "id": "user_abc123",
    "name": "Jane Doe",
    "email": "jane.doe@example.com",
    "visitCount": 347,
    "sessionCount": 15,
    "avgVisitsPerSession": 23.1
  },
  {
    "id": "user_def456",
    "name": "John Smith",
    "email": "john.smith@example.com",
    "visitCount": 289,
    "sessionCount": 12,
    "avgVisitsPerSession": 24.1
  },
  {
    "id": "user_ghi789",
    "name": "Bob Johnson",
    "email": "bob.johnson@example.com",
    "visitCount": 201,
    "sessionCount": 8,
    "avgVisitsPerSession": 25.1
  }
]
```

**Response Fields:**
- `id` (string): User identifier
- `name` (string): Volunteer full name
- `email` (string): Volunteer email
- `visitCount` (number): Total visits recorded by volunteer (all-time)
- `sessionCount` (number): Total sessions completed by volunteer
- `avgVisitsPerSession` (number): Visits / sessions (decimal)

**Sorting:**
- Ordered by `visitCount DESC` (highest visit count first)
- Limited to top N volunteers (default 10)

### Load Active Volunteers

**Request:**

```typescript
const { data } = await api.get<ActiveVolunteer[]>('/canvass/admin/active-volunteers');
```

**Response (200 OK):**

```json
[
  {
    "id": "user_abc123",
    "name": "Jane Doe",
    "sessionId": "session_ghi789",
    "cutId": "cut_jkl012",
    "cutName": "Downtown Core",
    "latitude": 45.42153,
    "longitude": -75.69602,
    "lastUpdate": "2026-02-11T14:25:30.000Z",
    "visitCount": 12
  },
  {
    "id": "user_def456",
    "name": "John Smith",
    "sessionId": "session_mno345",
    "cutId": "cut_pqr678",
    "cutName": "Riverside District",
    "latitude": 45.43264,
    "longitude": -75.70813,
    "lastUpdate": "2026-02-11T14:24:15.000Z",
    "visitCount": 8
  }
]
```

**Response Fields:**
- `id` (string): User identifier
- `name` (string): Volunteer full name
- `sessionId` (string): Active session identifier
- `cutId` (string): Assigned cut identifier
- `cutName` (string): Assigned cut name
- `latitude` (number): Current GPS latitude
- `longitude` (number): Current GPS longitude
- `lastUpdate` (ISO 8601): Last GPS position update timestamp
- `visitCount` (number): Visits recorded in current session

**Filtering:**
- Only includes volunteers with status = ACTIVE sessions
- GPS position from most recent TrackPoint record
- Excludes volunteers with null GPS coordinates

**Backend Query:**

```typescript
const activeSessions = await prisma.canvassSession.findMany({
  where: { status: 'ACTIVE' },
  include: {
    user: true,
    cut: true,
    visits: true,
    trackPoints: {
      orderBy: { timestamp: 'desc' },
      take: 1,  // Most recent track point
    },
  },
});

const activeVolunteers = activeSessions
  .filter((session) => session.trackPoints.length > 0)
  .map((session) => ({
    id: session.userId,
    name: session.user.name,
    sessionId: session.id,
    cutId: session.cutId,
    cutName: session.cut?.name || 'Unknown',
    latitude: session.trackPoints[0].latitude,
    longitude: session.trackPoints[0].longitude,
    lastUpdate: session.trackPoints[0].timestamp,
    visitCount: session.visits.length,
  }));
```

## Code Examples

### Complete Data Loading Flow

```typescript
const loadData = useCallback(async () => {
  try {
    // Fetch all dashboard data in parallel (6 API calls)
    const [statsRes, activityRes, progressRes, volunteersRes, cutsRes, activePosRes] = await Promise.all([
      api.get<CanvassStats>('/canvass/admin/stats'),
      api.get<CanvassVisit[]>('/canvass/admin/recent-activity', { params: { limit: 20 } }),
      api.get<CutProgress[]>('/canvass/admin/cut-progress'),
      api.get<VolunteerStats[]>('/canvass/admin/top-volunteers', { params: { limit: 10 } }),
      api.get<Cut[]>('/cuts'),
      api.get<ActiveVolunteer[]>('/canvass/admin/active-volunteers'),
    ]);

    // Update all state simultaneously
    setStats(statsRes.data);
    setRecentActivity(activityRes.data);
    setCutProgress(progressRes.data);
    setTopVolunteers(volunteersRes.data);
    setCuts(cutsRes.data);
    setActiveVolunteers(activePosRes.data);
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      message.error('Authentication expired. Please log in again.');
    } else {
      message.error('Failed to load dashboard data');
    }
  } finally {
    setLoading(false);
  }
}, []);
```

**Parallel Fetching Benefits:**
- **Faster load time:** 6 requests execute simultaneously, not sequentially
- **Without parallel:** 6 × 200ms average = 1,200ms total load time
- **With parallel:** max(200ms) = 200ms total load time (6× faster)
- **Atomic updates:** All state updates happen together (no partial UI updates)

### Auto-Refresh Setup

```typescript
useEffect(() => {
  // Initial load on mount
  loadData();

  // Set up 30-second auto-refresh interval
  const interval = setInterval(loadData, 30000);

  // Cleanup interval on unmount (prevents memory leak)
  return () => {
    clearInterval(interval);
    console.log('Dashboard auto-refresh stopped');
  };
}, [loadData]);
```

**Cleanup Importance:**

If interval is not cleared on unmount:
- Memory leak (interval continues running in background)
- API calls continue even after user navigates away
- Multiple overlapping intervals if user returns to page

**Testing Auto-Refresh:**

```typescript
// Mock API responses changing over time
const mockStats = {
  totalVisits: 1247 + Math.floor(Math.random() * 10),  // Increases by 0-10 each refresh
  activeVolunteers: 8,
  activeSessions: 5,
  avgVisitsPerSession: 23.7,
};
```

### Manual Refresh Handler

```typescript
const handleRefresh = async () => {
  message.loading('Refreshing dashboard data...', 0);  // Indefinite loading message
  try {
    await loadData();
    message.destroy();  // Clear loading message
    message.success('Dashboard refreshed');
  } catch (error) {
    message.destroy();
    message.error('Failed to refresh dashboard');
  }
};

// Refresh button in header
<Button
  type="text"
  icon={<ReloadOutlined />}
  onClick={handleRefresh}
  style={{ marginLeft: 8 }}
>
  Refresh
</Button>
```

**Manual Refresh Use Cases:**
- User expects immediate update after completing action (e.g., ending shift)
- 30-second auto-refresh feels too slow for urgent update
- User wants to verify data accuracy

### Relative Time Formatting

```typescript
function formatRelativeTime(timestamp: string): string {
  const now = dayjs();
  const visitTime = dayjs(timestamp);

  const diffMinutes = now.diff(visitTime, 'minute');
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes === 1) return '1 min ago';
  if (diffMinutes < 60) return `${diffMinutes} mins ago`;

  const diffHours = now.diff(visitTime, 'hour');
  if (diffHours === 1) return '1 hour ago';
  if (diffHours < 24) return `${diffHours} hours ago`;

  const diffDays = now.diff(visitTime, 'day');
  if (diffDays === 1) return '1 day ago';
  if (diffDays < 7) return `${diffDays} days ago`;

  // For older visits, show absolute date
  return visitTime.format('MMM D, h:mm A');
}
```

**Examples:**
- "Just now" (< 1 minute)
- "1 min ago" (exactly 1 minute)
- "5 mins ago" (5 minutes)
- "1 hour ago" (exactly 1 hour)
- "3 hours ago" (3 hours)
- "1 day ago" (exactly 1 day)
- "5 days ago" (5 days)
- "Jan 25, 2:30 PM" (> 7 days)

### Outcome Color Mapping

```typescript
function getOutcomeColor(outcome: string): string {
  const colorMap: Record<string, string> = {
    ANSWERED: 'green',       // Success: resident answered door
    NOT_HOME: 'red',         // Fail: no answer
    MOVED: 'orange',         // Warning: resident moved away
    REFUSED: 'volcano',      // Fail: resident refused to engage
    INACCESSIBLE: 'default', // Neutral: location inaccessible
    OTHER: 'blue',           // Info: other outcome
  };
  return colorMap[outcome] || 'default';
}

function formatOutcome(outcome: string): string {
  const labelMap: Record<string, string> = {
    ANSWERED: 'Answered',
    NOT_HOME: 'Not Home',
    MOVED: 'Moved',
    REFUSED: 'Refused',
    INACCESSIBLE: 'Inaccessible',
    OTHER: 'Other',
  };
  return labelMap[outcome] || outcome;
}
```

**Semantic Colors:**
- **Green (Answered):** Positive outcome, resident engaged
- **Red (Not Home):** Negative outcome, wasted visit
- **Orange (Moved):** Warning, location needs update
- **Volcano/Red (Refused):** Negative, hostile interaction
- **Gray (Inaccessible):** Neutral, infrastructure issue
- **Blue (Other):** Informational, miscellaneous

## Performance Considerations

### Parallel API Requests

Dashboard loads 6 API endpoints simultaneously:

```typescript
const [statsRes, activityRes, progressRes, volunteersRes, cutsRes, activePosRes] = await Promise.all([
  api.get('/canvass/admin/stats'),
  api.get('/canvass/admin/recent-activity'),
  api.get('/canvass/admin/cut-progress'),
  api.get('/canvass/admin/top-volunteers'),
  api.get('/cuts'),
  api.get('/canvass/admin/active-volunteers'),
]);
```

**Performance Comparison:**

**Sequential Fetching (bad):**
```typescript
const statsRes = await api.get('/stats');           // 200ms
const activityRes = await api.get('/activity');     // 200ms
const progressRes = await api.get('/progress');     // 200ms
const volunteersRes = await api.get('/volunteers'); // 200ms
const cutsRes = await api.get('/cuts');             // 200ms
const activePosRes = await api.get('/positions');   // 200ms
// Total: 1,200ms
```

**Parallel Fetching (good):**
```typescript
const allResults = await Promise.all([...]);  // max(200ms) = 200ms
// Total: 200ms (6× faster)
```

### Silent Auto-Refresh

Auto-refresh doesn't show loading spinner:

```typescript
const loadData = useCallback(async () => {
  // No setLoading(true) here for silent refresh
  try {
    const results = await Promise.all([...]);
    // Update state without UI flicker
  } catch (error) {
    // Error handling without disrupting UX
  }
  // No finally setLoading(false)
}, []);
```

**Benefits:**
- **No UI flicker:** Dashboard doesn't flash every 30 seconds
- **Better UX:** User can continue reading data during refresh
- **Smooth updates:** Data changes appear naturally without distraction

**Trade-off:**

User doesn't see loading indicator, so may not know if data is stale. Mitigation:
- Show "Last updated: 15 seconds ago" timestamp
- Add refresh icon that spins during update
- Use Ant Design Skeleton for shimmer effect

### Limited Data Sets

API endpoints return limited data:

- **Recent Activity:** 20 most recent visits (not all 1,247 visits)
- **Top Volunteers:** 10 highest-ranked volunteers (not all 50 volunteers)
- **Active Volunteers:** Only currently active (not all users)
- **Cut Progress:** All cuts (typically < 50)

**Benefits:**
- **Reduced payload:** Smaller API responses = faster load times
- **Faster rendering:** React renders 20 list items faster than 1,247
- **Manageable UI:** User can process 20 recent visits; 1,247 would be overwhelming

### useCallback Memoization

Fetch function is memoized to prevent re-creation:

```typescript
const loadData = useCallback(async () => {
  // ... fetch logic
}, []);  // Empty dependency array = function never re-created
```

**Without useCallback:**
```typescript
const loadData = async () => { /* ... */ };

useEffect(() => {
  loadData();
  const interval = setInterval(loadData, 30000);
  return () => clearInterval(interval);
}, [loadData]);  // loadData changes every render → infinite loop
```

**With useCallback:**
```typescript
const loadData = useCallback(async () => { /* ... */ }, []);

useEffect(() => {
  loadData();
  const interval = setInterval(loadData, 30000);
  return () => clearInterval(interval);
}, [loadData]);  // loadData stable → effect runs once
```

## Responsive Design

### Mobile Layout

Dashboard adapts to mobile viewports:

**Statistics Cards:**
```typescript
<Row gutter={[16, 16]}>
  <Col xs={24} sm={12} md={6}>  {/* Full width mobile, half tablet, quarter desktop */}
    <Card><Statistic title="Total Visits" value={1247} /></Card>
  </Col>
  {/* Repeat for other cards */}
</Row>
```

**Two-Column Layout:**
```typescript
<Row gutter={[16, 16]}>
  <Col xs={24} lg={12}>  {/* Full width mobile, half desktop */}
    <Card title="Recent Activity">{/* ... */}</Card>
  </Col>
  <Col xs={24} lg={12}>  {/* Full width mobile, half desktop */}
    <Space direction="vertical" style={{ width: '100%' }}>
      <Card title="Cut Progress">{/* ... */}</Card>
      <Card title="Top Volunteers">{/* ... */}</Card>
    </Space>
  </Col>
</Row>
```

**Responsive Breakpoints:**
- **xs (mobile, <576px):** Stacked layout (all cards full-width)
- **sm (tablet, ≥576px):** 2-column statistics cards
- **md (small desktop, ≥768px):** 4-column statistics cards
- **lg (large desktop, ≥992px):** 2-column main layout (activity left, progress/leaderboard right)

### Map Height

Map adapts to viewport height:

```typescript
<Card title="Live Volunteer Map">
  <div style={{ height: 500, minHeight: 300 }}>
    <AdminMapView {...props} />
  </div>
</Card>
```

**Responsive Heights:**
- **Desktop:** 500px fixed height
- **Tablet:** 400px (less vertical space)
- **Mobile:** 300px minimum height (prevent squishing)

## Accessibility

### Keyboard Navigation

All interactive elements are keyboard-accessible:

**Refresh Button:**
- **Tab:** Focus on refresh button
- **Enter/Space:** Trigger refresh

**Activity Feed:**
- **Tab:** Focus on list items
- **Enter:** Activate clickable items (volunteer name, location)
- **Arrow Keys:** Scroll list (native browser behavior)

**Map:**
- **Tab:** Focus on map container
- **Arrow Keys:** Pan map
- **+/−:** Zoom in/out
- **Enter:** Activate focused marker

### Screen Reader Support

All elements have proper ARIA labels:

**Statistics Cards:**
```typescript
<Statistic
  title="Total Visits"
  value={stats.totalVisits}
  aria-label={`Total visits: ${stats.totalVisits}`}
/>
```

**Activity Feed:**
```typescript
<List
  aria-label="Recent canvassing activity"
  dataSource={recentActivity}
  renderItem={(activity) => (
    <List.Item aria-label={`${activity.volunteerName} recorded ${activity.outcome} at ${activity.address}`}>
      {/* ... */}
    </List.Item>
  )}
/>
```

**Progress Bars:**
```typescript
<Progress
  percent={cut.percentage}
  aria-label={`${cut.name} progress: ${cut.percentage}% complete`}
/>
```

### Color Contrast

All color-coded elements meet WCAG AA standards:

**Outcome Tags:**
- Green (ANSWERED): `#52c41a` on white = 3.0:1 contrast (AA for large text)
- Red (NOT_HOME): `#f5222d` on white = 4.5:1 contrast (AA)
- Orange (MOVED): `#fa8c16` on white = 3.3:1 contrast (AA for large text)

**Statistics Values:**
- Green: `#3f8600` on white = 4.8:1 contrast (AA)
- Blue: `#1890ff` on white = 4.5:1 contrast (AA)
- Orange: `#faad14` on white = 3.2:1 contrast (AA for large text)

## Troubleshooting

### Dashboard Not Auto-Refreshing

**Problem:** Dashboard loads initially, but data doesn't update after 30 seconds.

**Diagnosis:**

Check if interval is set up correctly:

```typescript
useEffect(() => {
  loadData();
  const interval = setInterval(loadData, 30000);
  return () => clearInterval(interval);
}, [loadData]);
```

Open browser console and check for errors:

```javascript
// Expected: No errors every 30 seconds
// If errors appear every 30 seconds, auto-refresh is running but failing
```

**Possible Causes:**

1. **Interval not set up:**
   - Missing `setInterval` call
   - Interval not returned from useEffect

2. **Interval cleared prematurely:**
   - Component unmounted and remounted (React Strict Mode in development)
   - Cleanup function called too early

3. **API errors silently failing:**
   - Backend API down, but error not shown to user
   - JWT token expired, 401 errors swallowed by try/catch

**Solution:**

1. **Verify interval exists:**
   - Add console.log in loadData: `console.log('Dashboard refresh:', new Date())`
   - Check console every 30 seconds for log message

2. **Handle React Strict Mode:**
   - Accept that development mode unmounts/remounts components
   - Ensure production build works correctly (no double mounting)

3. **Show API errors:**
   - Remove generic try/catch error handling
   - Let errors bubble up to user as message.error()
   - Add retry logic for transient failures

---

### "Active Volunteers: 0" Despite Active Sessions

**Problem:** Statistics show "Active Volunteers: 0" but shifts are scheduled and volunteers are canvassing.

**Diagnosis:**

Check active sessions in database:

```sql
SELECT COUNT(*) FROM "CanvassSession" WHERE status = 'ACTIVE';
-- Expected: > 0 if volunteers are active
-- Actual: 0 (sessions not marked as ACTIVE)
```

**Possible Causes:**

1. **Sessions not started:**
   - Volunteers signed up for shifts but didn't start canvassing
   - No sessions with status = ACTIVE

2. **Sessions abandoned:**
   - Volunteers forgot to end sessions, sessions auto-closed by backend
   - Sessions marked as ABANDONED instead of ACTIVE

3. **Sessions completed:**
   - Volunteers ended sessions, now showing as COMPLETED
   - Active count only includes ACTIVE status

**Solution:**

1. **Contact volunteers:**
   - Ask them to start canvassing session from volunteer portal
   - Navigate to `/volunteer/assignments`, click "Start Canvassing"

2. **Check abandoned sessions:**
   - Navigate to Canvass Dashboard
   - Look for sessions with "ABANDONED" status
   - Manually reopen if volunteer is still active

3. **Adjust status query:**
   - If volunteers frequently forget to end sessions, consider showing ACTIVE + recently updated sessions (< 1 hour ago)

---

### Map Not Showing Volunteer Markers

**Problem:** Live Volunteer Map loads but shows no blue markers, even though "Active Volunteers: 8".

**Diagnosis:**

Check active volunteers API response:

```typescript
const { data } = await api.get('/canvass/admin/active-volunteers');
console.log('Active volunteers:', data);
// Expected: Array with 8 volunteers
// Actual: Empty array or volunteers without GPS coordinates
```

**Possible Causes:**

1. **No GPS tracking enabled:**
   - Volunteers have active sessions but GPS tracking not enabled
   - No TrackPoint records exist for sessions

2. **Null GPS coordinates:**
   - TrackPoint records exist but latitude/longitude are null
   - Backend filters out volunteers without valid coordinates

3. **Map zoom level:**
   - Volunteers outside current map viewport
   - Auto-center not working correctly

**Solution:**

1. **Enable GPS tracking:**
   - Ensure volunteers grant location permissions in browser
   - Check volunteer portal GPS tracker is running
   - Navigate to `/volunteer/canvass/:cutId`, verify "GPS Active" indicator

2. **Check GPS permissions:**
   - Ask volunteers to enable location services in browser settings
   - Chrome: Settings → Privacy → Site Settings → Location → Allow
   - Safari: Preferences → Websites → Location → Allow

3. **Zoom out on map:**
   - Click zoom out (−) button several times
   - See if markers appear outside initial viewport
   - If yes, auto-center logic is broken (should zoom to fit all markers)

---

### Progress Percentages Over 100%

**Problem:** Cut Progress section shows "Downtown Core: 157 / 150 locations (105%)".

**Diagnosis:**

Check location count vs. visit count:

```sql
-- Count locations in cut
SELECT COUNT(*) FROM "Location" WHERE "cutId" = 'cut_abc123';
-- Result: 150

-- Count unique locations with visits
SELECT COUNT(DISTINCT "locationId") FROM "CanvassVisit"
WHERE "locationId" IN (
  SELECT id FROM "Location" WHERE "cutId" = 'cut_abc123'
);
-- Result: 157 (more than location count!)
```

**Possible Causes:**

1. **Locations moved out of cut:**
   - Locations visited while in cut, then unassigned from cut
   - Visit records still reference old cutId, inflating count

2. **Duplicate visits counted:**
   - Multiple visits to same location counted separately
   - Should count unique locations, not total visits

3. **Backend calculation bug:**
   - Visit count not filtered by current cut membership
   - Includes visits to locations now in different cuts

**Solution:**

1. **Fix backend query:**
   - Only count visits to locations currently in cut:
   ```typescript
   const visitCount = await prisma.canvassVisit.count({
     where: {
       location: {
         cutId: cut.id,
         deletedAt: null,
       },
     },
     distinct: ['locationId'],  // Count unique locations only
   });
   ```

2. **Cap percentage at 100%:**
   - Frontend safety check:
   ```typescript
   const percentage = Math.min(100, Math.round((visitCount / locationCount) * 100));
   ```

3. **Investigate data integrity:**
   - Find orphaned visits:
   ```sql
   SELECT * FROM "CanvassVisit"
   WHERE "locationId" NOT IN (SELECT id FROM "Location");
   ```
   - Delete orphaned visits or reassociate with correct locations

## Related Documentation

- [Canvassing Overview](/v2/features/map/canvassing.md) — Volunteer canvassing feature set
- [Canvass Backend Module](/v2/backend/modules/canvass.md) — Backend canvass service and API
- [Canvass API Reference](/v2/api-reference/canvass.md) — Admin canvass endpoints
- [Volunteer Map Page](/v2/frontend/pages/volunteer/volunteer-map-page.md) — Volunteer canvassing interface
- [Volunteer Activity Page](/v2/frontend/pages/volunteer/my-activity-page.md) — Volunteer visit history
- [CutsPage](/v2/frontend/pages/admin/cuts-page.md) — Cut management
- [ShiftsPage](/v2/frontend/pages/admin/shifts-page.md) — Shift scheduling
- [LocationsPage](/v2/frontend/pages/admin/locations-page.md) — Location management
- [AdminMapView Component](/v2/frontend/components/admin-map-view.md) — Map component with overlays
- [User Guide: Map Organizer](/v2/user-guides/map-organizer-guide.md) — Canvass management workflow
- [Troubleshooting: GPS Issues](/v2/troubleshooting/gps-issues.md) — GPS tracking troubleshooting
