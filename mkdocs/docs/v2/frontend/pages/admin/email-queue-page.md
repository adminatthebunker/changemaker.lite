# EmailQueuePage

## Overview

The EmailQueuePage provides real-time monitoring of the BullMQ email job queue that handles asynchronous advocacy email sending for the Influence module. It displays four key statistics (waiting, active, completed, failed jobs) with auto-refresh functionality and provides administrative controls to pause/resume the queue and clean up old completed jobs. The page is designed for monitoring email delivery health and troubleshooting stuck jobs.

**Route:** `/app/influence/email-queue`
**Component:** `admin/src/pages/EmailQueuePage.tsx` (140 lines)
**Auth Required:** Yes (SUPER_ADMIN or INFLUENCE_ADMIN role recommended)
**Layout:** AppLayout
**Backend Module:** `api/src/modules/influence/email-queue/`

## Screenshot

[Screenshot: EmailQueuePage with "Email Queue" header showing "RUNNING" green tag. Right side has three buttons: "Refresh", "Pause", and "Clean Old Jobs". Below are four statistics cards in a row: "Waiting: 23" (blue text), "Active: 2" (green text), "Completed: 1,487" (default gray), and "Failed: 12" (red text). The page has minimal UI, focusing on the statistics cards.]

## Features

- **Real-time statistics** — Waiting, active, completed, and failed job counts
- **Auto-refresh** — Updates every 10 seconds automatically
- **Queue status indicator** — Visual tag showing RUNNING (green) or PAUSED (orange)
- **Pause/Resume control** — Stop/start email processing with single button
- **Clean old jobs** — Remove completed jobs from queue to free memory
- **Manual refresh** — Force immediate statistics update
- **Color-coded metrics** — Semantic colors for each job state
- **Minimal UI** — Focus on essential monitoring data without clutter
- **Header-integrated actions** — Controls in page header for quick access

## User Workflow

### Monitoring Email Queue Health

1. Navigate to `/app/influence/email-queue`
2. Page loads with initial statistics fetch
3. Observe **statistics cards** (displayed in single row):
   - **Waiting:** Jobs queued but not yet processing (blue text)
   - **Active:** Jobs currently being processed (green text)
   - **Completed:** Successfully sent emails (gray text)
   - **Failed:** Jobs that encountered errors (red text)
4. Check **queue status tag** in header:
   - **RUNNING (green):** Queue is processing jobs normally
   - **PAUSED (orange):** Queue is stopped, no jobs being processed
5. Auto-refresh occurs every 10 seconds:
   - Statistics update silently (no loading spinner)
   - Numbers increment/decrement based on queue activity
   - Status tag updates if queue state changes

### Pausing the Email Queue

**When to Pause:**
- Troubleshooting SMTP connection issues
- Performing backend maintenance
- Preventing emails from sending during off-hours
- Testing email configuration changes

**Steps:**

1. Click **"Pause"** button in header (next to Refresh button)
2. API request sent to `/api/email-queue/pause`
3. Success message: "Queue paused"
4. Queue status tag changes from "RUNNING" (green) to "PAUSED" (orange)
5. **Active** count drops to 0 (currently processing jobs complete)
6. **Waiting** count remains (jobs queued but not processing)
7. Button label changes to **"Resume"**

**Effect:**
- No new jobs will be picked up from queue
- Currently active jobs will complete (cannot interrupt mid-send)
- New campaign emails will still be added to queue (just not processed)

### Resuming the Email Queue

1. Verify SMTP configuration is correct (Settings page)
2. Click **"Resume"** button in header
3. API request sent to `/api/email-queue/resume`
4. Success message: "Queue resumed"
5. Queue status tag changes from "PAUSED" (orange) to "RUNNING" (green)
6. **Waiting** count begins decreasing as jobs are picked up
7. **Active** count increases (workers processing jobs)
8. Button label changes back to **"Pause"**

### Cleaning Old Completed Jobs

**When to Clean:**
- Completed job count exceeds 10,000 (memory usage)
- Queue dashboard feels sluggish
- Regular maintenance (weekly/monthly)

**Steps:**

1. Click **"Clean Old Jobs"** button in header
2. Confirmation: No confirmation dialog (immediate action)
3. API request sent to `/api/email-queue/clean`
4. Backend deletes all jobs with status = COMPLETED
5. Success message: "Cleaned 1,487 completed jobs"
6. **Completed** count resets to 0
7. Statistics automatically refresh

**Important:** This only removes **completed** jobs. Waiting, active, and failed jobs are preserved.

### Refreshing Statistics Manually

1. Click **"Refresh"** button in header (circular arrow icon)
2. Loading spinner appears on button
3. API request sent to `/api/email-queue/stats`
4. All four statistics update simultaneously
5. Loading spinner disappears
6. Use case: Immediate update without waiting for 10-second auto-refresh

### Investigating Failed Jobs

**Problem:** "Failed" count increases (e.g., from 5 to 12)

**Diagnosis Steps:**

1. Note current failed count (e.g., 12)
2. Navigate to backend logs: `docker compose logs -f api | grep "Email job failed"`
3. Look for error messages:
   ```
   Email job failed for campaign abc123: SMTP connection timeout
   ```
4. Identify root cause:
   - SMTP server down
   - Invalid credentials
   - Rate limiting
   - Network connectivity issues

**Resolution:**

1. Fix underlying issue (e.g., update SMTP credentials in Settings)
2. Return to Email Queue page
3. Consider options:
   - **Retry failed jobs:** Currently no UI button (requires backend job retry API)
   - **Clean failed jobs:** Click "Clean Old Jobs" to remove (also removes completed)
   - **Wait for auto-retry:** BullMQ will retry failed jobs automatically (3 attempts)

## Component Breakdown

### Ant Design Components Used

- **Card** — Container for each statistic
- **Statistic** — Formatted numeric display with title
- **Row / Col** — Grid layout for statistics cards
- **Button** — Header action buttons (Refresh, Pause/Resume, Clean)
- **Tag** — Queue status indicator (RUNNING/PAUSED)
- **Space** — Button grouping in header
- **message** — Toast notifications for success/error feedback

### Statistics Card Grid

```typescript
<Row gutter={[16, 16]}>
  <Col xs={12} sm={6}>
    <Card>
      <Statistic
        title="Waiting"
        value={stats?.waiting ?? 0}
        valueStyle={{ color: '#1890ff' }}
      />
    </Card>
  </Col>
  <Col xs={12} sm={6}>
    <Card>
      <Statistic
        title="Active"
        value={stats?.active ?? 0}
        valueStyle={{ color: '#52c41a' }}
      />
    </Card>
  </Col>
  <Col xs={12} sm={6}>
    <Card>
      <Statistic
        title="Completed"
        value={stats?.completed ?? 0}
      />
    </Card>
  </Col>
  <Col xs={12} sm={6}>
    <Card>
      <Statistic
        title="Failed"
        value={stats?.failed ?? 0}
        valueStyle={{ color: '#ff4d4f' }}
      />
    </Card>
  </Col>
</Row>
```

**Responsive Grid:**
- **Mobile (xs, <576px):** 2 columns (Waiting/Active on top row, Completed/Failed on bottom)
- **Tablet/Desktop (sm+, ≥576px):** 4 columns (all cards in single row)

**Color-Coded Values:**
- **Waiting:** Blue (#1890ff) — informational, jobs pending
- **Active:** Green (#52c41a) — success, jobs processing
- **Completed:** Gray (default) — neutral, jobs done
- **Failed:** Red (#ff4d4f) — error, jobs failed

### Header Actions

```typescript
const headerActions = useMemo(() => (
  <Space>
    {stats && (
      <Tag color={stats.paused ? 'orange' : 'green'}>
        {stats.paused ? 'PAUSED' : 'RUNNING'}
      </Tag>
    )}
    <Button icon={<ReloadOutlined />} onClick={fetchStats} loading={loading}>
      Refresh
    </Button>
    <Button
      icon={stats?.paused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
      onClick={handlePauseResume}
      loading={actionLoading}
    >
      {stats?.paused ? 'Resume' : 'Pause'}
    </Button>
    <Button
      icon={<DeleteOutlined />}
      onClick={handleClean}
      loading={actionLoading}
    >
      Clean Old Jobs
    </Button>
  </Space>
), [stats, loading, actionLoading, fetchStats, handlePauseResume, handleClean]);
```

**Dynamic Elements:**
- **Status Tag:** Color and text change based on `stats.paused` boolean
- **Pause/Resume Button:** Icon and label toggle based on current state
- **Loading States:** Separate loading states for refresh (`loading`) and actions (`actionLoading`)

## State Management

### Local State (No Zustand Store)

```typescript
const [stats, setStats] = useState<QueueStats | null>(null);
const [loading, setLoading] = useState(false);
const [actionLoading, setActionLoading] = useState(false);
```

**State Variables:**
- `stats` (QueueStats | null): Current queue statistics (waiting, active, completed, failed, paused)
- `loading` (boolean): Refresh button loading state
- `actionLoading` (boolean): Pause/Resume/Clean buttons loading state (shared)

**No Global State:**

This page does NOT use Zustand stores. Queue statistics are fetched directly from the API and stored in local state. This is appropriate because:
- Queue stats are admin-only monitoring data
- Data changes frequently (auto-refresh every 10 seconds)
- No need to share state between pages
- Simpler architecture without store overhead

### Auto-Refresh with useEffect

```typescript
const fetchStats = useCallback(async () => {
  setLoading(true);
  try {
    const { data } = await api.get<QueueStats>('/email-queue/stats');
    setStats(data);
  } catch {
    message.error('Failed to load queue stats');
  } finally {
    setLoading(false);
  }
}, []);

useEffect(() => {
  fetchStats();
  const interval = setInterval(fetchStats, 10_000);  // Refresh every 10 seconds
  return () => clearInterval(interval);
}, [fetchStats]);
```

**Auto-Refresh Strategy:**

- **Initial load:** Immediate fetch on mount
- **Interval:** 10 seconds (10,000 milliseconds)
- **Silent refresh:** Loading state updates, but no UI disruption
- **Cleanup:** Clear interval on unmount to prevent memory leak

**Why 10 Seconds?**

- **Faster than dashboard:** Email queue needs more frequent updates than canvass dashboard (30s)
- **Balance:** Fast enough to catch stuck jobs quickly, slow enough to avoid API overload
- **Email context:** Emails send in 1-5 seconds each, so 10s interval catches status changes promptly

### useCallback Optimization

```typescript
const fetchStats = useCallback(async () => {
  // ... fetch logic
}, []);

const handlePauseResume = useCallback(async () => {
  // ... pause/resume logic
}, [stats, fetchStats]);

const handleClean = useCallback(async () => {
  // ... clean logic
}, [fetchStats]);
```

**Why useCallback?**

- **Prevents infinite re-renders:** Without useCallback, useEffect would create new function reference on every render
- **useMemo dependency:** Header actions use `fetchStats` in dependency array, so must be stable
- **No unnecessary re-renders:** Functions only re-created when dependencies change

## API Integration

### Endpoints Used

| Method | Endpoint | Purpose | Auth |
|--------|----------|---------|------|
| GET | `/api/email-queue/stats` | Get queue statistics | Required |
| POST | `/api/email-queue/pause` | Pause queue processing | Required |
| POST | `/api/email-queue/resume` | Resume queue processing | Required |
| POST | `/api/email-queue/clean` | Clean completed jobs | Required |

### Load Queue Statistics

**Request:**

```typescript
const { data } = await api.get<QueueStats>('/email-queue/stats');
```

**Response (200 OK):**

```json
{
  "waiting": 23,
  "active": 2,
  "completed": 1487,
  "failed": 12,
  "paused": false
}
```

**Response Fields:**
- `waiting` (number): Jobs queued but not yet picked up by worker
- `active` (number): Jobs currently being processed by worker
- `completed` (number): Successfully completed jobs (still in Redis)
- `failed` (number): Jobs that failed after all retry attempts
- `paused` (boolean): Whether queue is paused (true) or running (false)

**Backend Calculation:**

```typescript
// api/src/modules/influence/email-queue/email-queue.routes.ts
import { emailQueueService } from '@/services/email-queue.service';

const queue = emailQueueService.getQueue();
const counts = await queue.getJobCounts();
const isPaused = await queue.isPaused();

return {
  waiting: counts.waiting,
  active: counts.active,
  completed: counts.completed,
  failed: counts.failed,
  paused: isPaused,
};
```

**Job Count Breakdown:**

- **Waiting:** `await queue.getWaitingCount()` — jobs in "wait" state
- **Active:** `await queue.getActiveCount()` — jobs in "active" state
- **Completed:** `await queue.getCompletedCount()` — jobs in "completed" state
- **Failed:** `await queue.getFailedCount()` — jobs in "failed" state

### Pause Queue

**Request:**

```typescript
await api.post('/email-queue/pause');
```

**Response (200 OK):**

```json
{
  "message": "Queue paused"
}
```

**Backend Implementation:**

```typescript
await queue.pause();
return { message: 'Queue paused' };
```

**Effect:**
- Queue stops picking up new jobs from "waiting" state
- Currently active jobs continue to completion
- New jobs can still be added to queue (will wait until resumed)

### Resume Queue

**Request:**

```typescript
await api.post('/email-queue/resume');
```

**Response (200 OK):**

```json
{
  "message": "Queue resumed"
}
```

**Backend Implementation:**

```typescript
await queue.resume();
return { message: 'Queue resumed' };
```

**Effect:**
- Queue starts picking up jobs from "waiting" state
- Workers process jobs according to concurrency setting (default: 1 job at a time)

### Clean Completed Jobs

**Request:**

```typescript
const { data } = await api.post<{ cleaned: number }>('/email-queue/clean');
```

**Response (200 OK):**

```json
{
  "cleaned": 1487,
  "message": "Cleaned 1487 completed jobs"
}
```

**Response Fields:**
- `cleaned` (number): Number of jobs removed from Redis
- `message` (string): Confirmation message

**Backend Implementation:**

```typescript
const completedJobs = await queue.getCompleted();
await queue.clean(0, 'completed');  // Remove all completed jobs
return {
  cleaned: completedJobs.length,
  message: `Cleaned ${completedJobs.length} completed jobs`,
};
```

**Important:** This only removes jobs in "completed" state. Failed jobs are preserved for troubleshooting.

## Code Examples

### Complete Pause/Resume Flow

```typescript
const handlePauseResume = useCallback(async () => {
  if (!stats) return;  // Guard: stats must be loaded
  setActionLoading(true);
  try {
    // Determine action based on current state
    const action = stats.paused ? 'resume' : 'pause';

    // Send POST request
    await api.post(`/email-queue/${action}`);

    // Show success message
    message.success(`Queue ${action}d`);

    // Refresh statistics to reflect new state
    fetchStats();
  } catch {
    message.error('Action failed');
  } finally {
    setActionLoading(false);
  }
}, [stats, fetchStats]);
```

**Key Steps:**
1. Guard clause: Ensure stats are loaded before determining action
2. Conditional action: Pause if running, resume if paused
3. Dynamic message: Show "Queue paused" or "Queue resumed"
4. Refresh stats: Update UI to reflect new queue state
5. Error handling: Generic error message (no sensitive details)
6. Always clear loading state in finally block

### Clean Old Jobs Flow

```typescript
const handleClean = useCallback(async () => {
  setActionLoading(true);
  try {
    // Send clean request
    const { data } = await api.post<{ cleaned: number }>('/email-queue/clean');

    // Show detailed success message
    message.success(`Cleaned ${data.cleaned} completed jobs`);

    // Refresh statistics (completed count should be 0 now)
    fetchStats();
  } catch {
    message.error('Clean failed');
  } finally {
    setActionLoading(false);
  }
}, [fetchStats]);
```

**Key Steps:**
1. Set loading state before API call
2. Extract `cleaned` count from response
3. Show specific count in success message (confirms action worked)
4. Refresh stats to update completed count (should drop to 0)
5. Generic error message on failure

### Auto-Refresh Setup

```typescript
useEffect(() => {
  // Initial load on mount
  fetchStats();

  // Set up 10-second auto-refresh interval
  const interval = setInterval(fetchStats, 10_000);

  // Cleanup interval on unmount (prevents memory leak)
  return () => {
    clearInterval(interval);
    console.log('Email queue auto-refresh stopped');
  };
}, [fetchStats]);
```

**Cleanup Importance:**

If interval is not cleared on unmount:
- Memory leak (interval continues running in background)
- API calls continue even after user navigates away
- Multiple overlapping intervals if user returns to page

### Header Actions with useMemo

```typescript
const headerActions = useMemo(() => (
  <Space>
    {stats && (
      <Tag color={stats.paused ? 'orange' : 'green'}>
        {stats.paused ? 'PAUSED' : 'RUNNING'}
      </Tag>
    )}
    <Button icon={<ReloadOutlined />} onClick={fetchStats} loading={loading}>
      Refresh
    </Button>
    <Button
      icon={stats?.paused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
      onClick={handlePauseResume}
      loading={actionLoading}
    >
      {stats?.paused ? 'Resume' : 'Pause'}
    </Button>
    <Button
      icon={<DeleteOutlined />}
      onClick={handleClean}
      loading={actionLoading}
    >
      Clean Old Jobs
    </Button>
  </Space>
), [stats, loading, actionLoading, fetchStats, handlePauseResume, handleClean]);

useEffect(() => {
  setPageHeader({ title: 'Email Queue', actions: headerActions });
  return () => setPageHeader(null);
}, [setPageHeader, headerActions]);
```

**Why useMemo?**

- **Prevents infinite loop:** Header actions passed to `setPageHeader`, which triggers useEffect if reference changes
- **Optimized re-renders:** Only re-creates actions when dependencies change (stats, loading states, handler functions)
- **Stable reference:** Ensures AppLayout doesn't unnecessarily re-render header

## Performance Considerations

### 10-Second Auto-Refresh

Queue statistics update every 10 seconds:

```typescript
const interval = setInterval(fetchStats, 10_000);
```

**Performance Impact:**
- **API Load:** 1 request per 10 seconds = 6 requests/minute (very manageable)
- **Redis Queries:** Each stats request queries Redis (fast, <10ms)
- **Network:** Minimal payload (~100 bytes JSON response)

**Comparison to Dashboard:**
- Dashboard: 30-second refresh, 6 API calls in parallel
- Email Queue: 10-second refresh, 1 API call
- Email Queue is more frequent but lighter weight

### Shared Action Loading State

All action buttons share single `actionLoading` state:

```typescript
const [actionLoading, setActionLoading] = useState(false);

<Button loading={actionLoading} onClick={handlePauseResume}>Pause</Button>
<Button loading={actionLoading} onClick={handleClean}>Clean Old Jobs</Button>
```

**Why Shared State?**

- **Simplicity:** Fewer state variables to manage
- **Prevent concurrent actions:** User cannot pause and clean simultaneously
- **UI clarity:** All action buttons disabled during any action

**Trade-off:**

User cannot trigger multiple actions at once (e.g., pause + clean). This is acceptable because:
- Actions are fast (< 1 second)
- Concurrent actions could cause conflicts (pausing while cleaning)
- Simpler mental model for user

### Silent Refresh

Auto-refresh doesn't show loading spinner:

```typescript
const fetchStats = useCallback(async () => {
  setLoading(true);  // But this doesn't affect UI during auto-refresh
  try {
    const { data } = await api.get<QueueStats>('/email-queue/stats');
    setStats(data);
  } catch {
    message.error('Failed to load queue stats');
  } finally {
    setLoading(false);
  }
}, []);
```

**Why Silent?**

- **No UI flicker:** Statistics update smoothly without visual distraction
- **Better UX:** User can read numbers without interruption
- **Manual refresh shows loading:** Clicking "Refresh" button shows loading spinner on button

## Responsive Design

### Mobile Layout

Statistics cards adapt to mobile viewports:

```typescript
<Row gutter={[16, 16]}>
  <Col xs={12} sm={6}>  {/* Half width mobile, quarter width desktop */}
    <Card><Statistic title="Waiting" value={23} /></Card>
  </Col>
  {/* Repeat for other cards */}
</Row>
```

**Responsive Grid:**
- **Mobile (xs, <576px):** 2×2 grid (Waiting/Active on row 1, Completed/Failed on row 2)
- **Tablet/Desktop (sm+, ≥576px):** 1×4 grid (all cards in single row)

### Header Actions

Header actions are part of AppLayout's page header:

```typescript
useEffect(() => {
  setPageHeader({ title: 'Email Queue', actions: headerActions });
  return () => setPageHeader(null);
}, [setPageHeader, headerActions]);
```

**Mobile Behavior:**

AppLayout automatically collapses header actions into hamburger menu on mobile:
- **Desktop:** Actions visible in header
- **Mobile:** Actions in dropdown menu (hamburger icon)

## Accessibility

### Keyboard Navigation

All interactive elements are keyboard-accessible:

**Buttons:**
- **Tab:** Focus on next button (Refresh → Pause → Clean)
- **Enter/Space:** Activate focused button
- **Escape:** Blur focused button

**Auto-refresh:**
- No keyboard interaction needed (automatic updates)

### Screen Reader Support

All elements have proper ARIA labels:

**Statistics Cards:**
```typescript
<Statistic
  title="Waiting"
  value={stats?.waiting ?? 0}
  aria-label={`${stats?.waiting ?? 0} waiting jobs`}
/>
```

**Status Tag:**
```typescript
<Tag
  color={stats.paused ? 'orange' : 'green'}
  aria-label={`Queue status: ${stats.paused ? 'paused' : 'running'}`}
>
  {stats.paused ? 'PAUSED' : 'RUNNING'}
</Tag>
```

**Action Buttons:**
```typescript
<Button
  icon={<ReloadOutlined />}
  onClick={fetchStats}
  aria-label="Refresh queue statistics"
>
  Refresh
</Button>
```

### Color Contrast

All color-coded elements meet WCAG AA standards:

**Statistic Values:**
- Waiting (blue): `#1890ff` on white = 4.5:1 contrast (AA)
- Active (green): `#52c41a` on white = 3.0:1 contrast (AA for large text)
- Completed (gray): `rgba(0,0,0,0.85)` on white = 13.6:1 contrast (AAA)
- Failed (red): `#ff4d4f` on white = 4.5:1 contrast (AA)

**Status Tags:**
- RUNNING (green): `#52c41a` background with white text = 3.5:1 contrast (AA for large text)
- PAUSED (orange): `#fa8c16` background with white text = 3.2:1 contrast (AA for large text)

## Troubleshooting

### Statistics Not Updating

**Problem:** Navigate to Email Queue page, statistics load initially, but don't update after 10 seconds.

**Diagnosis:**

Check browser console for errors:

```javascript
// Expected: No errors every 10 seconds
// If errors appear every 10 seconds, auto-refresh is running but failing
GET /api/email-queue/stats 401 Unauthorized
```

**Possible Causes:**

1. **JWT token expired:**
   - Access token expired, refresh token not working
   - User needs to log out and log back in

2. **Interval cleared prematurely:**
   - Component unmounted and remounted (React Strict Mode in development)
   - useEffect cleanup called too early

3. **Backend API down:**
   - API container not running
   - Email queue service crashed

**Solution:**

1. **For token issues:**
   - Refresh page to trigger token refresh
   - If that fails, log out and log back in
   - Check JWT_ACCESS_SECRET and JWT_REFRESH_SECRET env vars

2. **For interval issues:**
   - Accept that development mode unmounts/remounts components
   - Ensure production build works correctly (no double mounting)

3. **For backend issues:**
   - Check API container: `docker compose ps api`
   - Check API logs: `docker compose logs -f api | grep email-queue`
   - Restart API: `docker compose restart api`

---

### Pause Button Not Working

**Problem:** Click "Pause" button, success message appears, but queue status remains "RUNNING" (green).

**Diagnosis:**

Check API logs:

```bash
docker compose logs -f api | grep "Queue pause"
```

Expected output:

```
API: Queue paused successfully
```

Actual output:

```
API: Error pausing queue: Queue not initialized
```

**Possible Causes:**

1. **BullMQ queue not initialized:**
   - Email queue service failed to start
   - Redis connection error during queue initialization

2. **Redis connection lost:**
   - Redis container down
   - Network connectivity issue between API and Redis

3. **Multiple workers:**
   - Multiple API containers running, only one paused
   - Other workers continue processing jobs

**Solution:**

1. **For queue initialization:**
   - Check email queue service: `docker compose logs api | grep "Email queue service"`
   - Expected: "Email queue service started successfully"
   - If missing, check Redis connection

2. **For Redis issues:**
   - Check Redis container: `docker compose ps redis`
   - Test Redis connection: `docker compose exec redis redis-cli PING`
   - Expected: "PONG"
   - If down, restart: `docker compose restart redis`

3. **For multiple workers:**
   - Check running API containers: `docker compose ps api`
   - Scale down to single instance: `docker compose up -d --scale api=1`

---

### "Failed" Count Increasing

**Problem:** "Failed" count increases from 5 to 50 over time.

**Diagnosis:**

Check failed jobs in Redis:

```bash
docker compose exec redis redis-cli
> LRANGE bull:email-queue:failed 0 -1
```

Check API logs for failure reasons:

```bash
docker compose logs -f api | grep "Email job failed"
```

Common error messages:

```
Email job failed: SMTP connection timeout
Email job failed: Authentication failed (535)
Email job failed: Recipient address rejected
```

**Possible Causes:**

1. **SMTP server issues:**
   - SMTP server down (connection timeout)
   - Invalid credentials (authentication failed)
   - Rate limiting (too many emails sent)

2. **Invalid recipient addresses:**
   - Email addresses with typos
   - Non-existent domains
   - Blocked by recipient server

3. **Network connectivity:**
   - Firewall blocking SMTP ports (25, 587, 465)
   - DNS resolution failure

**Solution:**

1. **For SMTP server issues:**
   - Test SMTP connection: Navigate to `/app/settings`, click "Test Connection"
   - Update SMTP credentials if authentication failed
   - Wait 5 minutes if rate limited, then resume queue

2. **For invalid addresses:**
   - Review campaign email list: Navigate to `/app/influence/campaigns`
   - Check representative email addresses: Navigate to `/app/influence/representatives`
   - Delete invalid addresses or update to correct ones

3. **For network issues:**
   - Check firewall rules: `sudo iptables -L | grep 587`
   - Test DNS: `nslookup smtp.protonmail.ch`
   - Test SMTP port: `telnet smtp.protonmail.ch 587`

---

### Clean Button Removes All Jobs

**Problem:** Click "Clean Old Jobs" expecting to remove only completed jobs, but all jobs disappear (waiting + completed).

**Diagnosis:**

Check API logs:

```bash
docker compose logs api | grep "clean"
```

Expected:

```
Cleaned 1487 completed jobs
```

Actual:

```
Cleaned 1500 jobs (completed + waiting + failed)
```

**Possible Causes:**

1. **Backend bug:**
   - Clean endpoint removing all job types, not just completed
   - BullMQ clean() called with wrong parameters

2. **User misunderstanding:**
   - Clean button label unclear (should say "Clean Completed Jobs")
   - User expected to remove failed jobs too

**Solution:**

1. **For backend bug (developer fix):**
   - Update clean endpoint to only remove completed jobs:
   ```typescript
   await queue.clean(0, 'completed');  // Only completed, not 'failed' or 'waiting'
   ```
   - Test: Add jobs to queue, click clean, verify waiting/failed jobs remain

2. **For unclear UI:**
   - Update button label: "Clean Old Jobs" → "Clean Completed Jobs"
   - Add tooltip: "Removes completed jobs from queue. Failed and waiting jobs are preserved."

---

### Statistics Show Wrong Counts

**Problem:** "Completed" count shows 1,487, but only 500 emails were sent.

**Diagnosis:**

Check actual job counts in Redis:

```bash
docker compose exec redis redis-cli
> LLEN bull:email-queue:completed
```

Expected: 1487 (matches UI)

Check campaign email records in database:

```sql
SELECT COUNT(*) FROM "CampaignEmail" WHERE status = 'SENT';
```

Result: 500 (mismatch with Redis count)

**Possible Causes:**

1. **Duplicate jobs:**
   - Multiple jobs created for same email
   - Job retry logic creating duplicates

2. **Test jobs:**
   - Developer testing created many jobs
   - Test mode emails counting toward total

3. **Redis not cleaned:**
   - Completed jobs from previous campaigns still in Redis
   - Clean operation not run in months

**Solution:**

1. **For duplicates:**
   - Investigate job creation logic in CampaignsPage
   - Ensure single job created per campaign email
   - Add deduplication: Check if job already exists before creating

2. **For test jobs:**
   - Clean queue after testing: Click "Clean Old Jobs"
   - Use separate test queue (not production queue)

3. **For stale jobs:**
   - Run clean operation regularly (weekly)
   - Consider auto-clean after 30 days (backend cron job)

## Related Documentation

- [Email Queue Backend Module](/v2/backend/modules/email-queue.md) — Backend email queue service
- [Email Queue API Reference](/v2/api-reference/email-queue.md) — Queue API endpoints
- [Email Service](/v2/backend/services/email-service.md) — Email sending service (Nodemailer)
- [Email Queue Service](/v2/backend/services/email-queue-service.md) — BullMQ queue + worker
- [CampaignsPage](/v2/frontend/pages/admin/campaigns-page.md) — Campaign management (triggers email jobs)
- [Campaign Emails Drawer](/v2/frontend/components/campaign-emails-drawer.md) — Email stats drawer (links to queue page)
- [SettingsPage](/v2/frontend/pages/admin/settings-page.md) — SMTP configuration
- [BullMQ Documentation](https://docs.bullmq.io/) — Official BullMQ docs
- [Troubleshooting: Email Issues](/v2/troubleshooting/email-issues.md) — Email troubleshooting guide
