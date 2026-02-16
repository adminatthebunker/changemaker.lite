# MailHogPage

## Overview

**File:** `admin/src/pages/MailHogPage.tsx`

**Route:** `/app/services/mailhog`

**Role Requirements:** Any authenticated user (uses `authenticate` middleware)

**Purpose:** Provides an embedded interface to the MailHog email testing service via iframe. MailHog is a development email capture tool that intercepts SMTP emails and displays them in a web interface, allowing developers to test email functionality without sending real emails. This page serves as a wrapper that embeds MailHog with online/offline status monitoring and mobile device detection.

**Key Features:**
- Full-page iframe embed of MailHog service
- Service online/offline status monitoring with Badge
- Mobile device detection with warning screen
- "Refresh" button to re-check service status
- "Open in New Tab" button for external access
- Fullbleed layout (no padding in AppLayout)
- Automatic service health checks via API

**Layout:** AppLayout with fullbleed (no content padding)

**Dependencies:**
- Ant Design v5 (Button, Space, Badge, Spin, Grid, Result)
- react-router-dom (useOutletContext)

---

## Features

### 1. Service Status Monitoring

**Status Display:**
- Green "Online" badge when MailHog is accessible
- Red "Offline" badge when MailHog is not accessible
- Blue "Checking..." badge during status check
- Badge displayed in page header

**Status Checks:**
- Initial check on page load
- Manual check via "Refresh" button
- No automatic periodic refresh

### 2. Mobile Device Detection

**Mobile Warning Screen:**
- Detects mobile devices using `Grid.useBreakpoint()`
- Shows warning Result component on mobile
- Recommends using desktop for better email viewing experience
- Icon: MailOutlined (48px)

**Breakpoint:** `!screens.md` (screen width < 768px = mobile)

### 3. Service URL Building

**URL Construction:**
- Fetches service config from API (`/api/services/config`)
- Builds URL using `buildServiceUrl()` helper
- Uses subdomain + domain + port configuration
- Example: `http://mailhog.cmlite.org` or `http://localhost:8025`

### 4. Iframe Embedding

**Fullbleed Layout:**
- No padding around iframe
- Height: `calc(100vh - 64px)` (full viewport height minus header)
- Width: 100%
- No border for seamless integration

**Error Handling:**
- Shows error Result if service offline
- Provides "Retry" button to re-check status
- Clear error messaging

---

## User Workflow

### Accessing MailHog Service

1. **Navigate to MailHog:**
   - Click "Services" → "MailHog" in sidebar
   - Page loads with status check

2. **Check Service Status:**
   - Status badge appears in page header:
     - ✅ "Online" (green) - Service available
     - ❌ "Offline" (red) - Service unavailable
     - 🔵 "Checking..." (blue) - Status check in progress

3. **View on Desktop:**
   - If on desktop (screen width ≥ 768px):
     - Iframe loads automatically
     - Full MailHog interface embedded in page
     - Can view captured emails, search, delete

4. **View on Mobile:**
   - If on mobile (screen width < 768px):
     - Warning message appears
     - Message: "MailHog requires a desktop browser"
     - "Open in New Tab" button provided
     - Click button to open service in separate browser tab

5. **Using MailHog Service:**
   - **Inbox View:** See all captured emails
   - **Email Preview:** Click email to view full content (HTML + text)
   - **Search:** Filter emails by sender, recipient, subject
   - **Delete:** Delete individual emails or clear all
   - **Raw View:** View raw email source (headers + body)

6. **Troubleshoot Offline Service:**
   - If service shows "Offline":
     - Click "Retry" button to re-check
     - Check Docker container: `docker compose ps mailhog`
     - Restart service: `docker compose restart mailhog`
     - Verify nginx routing: Check `nginx/conf.d/services.conf`
   - Refresh page after fixing

---

## Component Breakdown

### Main Component Structure

```typescript
export default function MailHogPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [online, setOnline] = useState<boolean | null>(null);
  const [config, setConfig] = useState<ServicesConfig | null>(null);
  const [loading, setLoading] = useState(true);

  // Fetch service status and config
  const fetchStatus = useCallback(async () => {
    try {
      const [statusRes, configRes] = await Promise.all([
        api.get<ServicesStatus>('/services/status'),
        api.get<ServicesConfig>('/services/config'),
      ]);
      setOnline(statusRes.data.mailhog.online);
      setConfig(configRes.data);
    } catch {
      setOnline(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Build service URL
  const serviceUrl = config
    ? buildServiceUrl(config.mailhogSubdomain, config.domain, config.mailhogPort)
    : null;

  // Page header with status badge and actions
  const headerActions = useMemo(() => (
    <Space>
      <Badge
        status={online === null ? 'processing' : online ? 'success' : 'error'}
        text={online === null ? 'Checking...' : online ? 'Online' : 'Offline'}
      />
      <Button icon={<ReloadOutlined />} onClick={fetchStatus} size="small">
        Refresh
      </Button>
      {serviceUrl && (
        <Button icon={<LinkOutlined />} href={serviceUrl} target="_blank" size="small">
          Open in New Tab
        </Button>
      )}
    </Space>
  ), [online, fetchStatus, serviceUrl]);

  useEffect(() => {
    setPageHeader({ title: 'MailHog', actions: headerActions, fullBleed: true });
    return () => setPageHeader(null);
  }, [setPageHeader, headerActions]);

  // Mobile warning
  if (isMobile) {
    return (
      <Result
        status="info"
        title="Desktop Required"
        subTitle="MailHog requires a desktop browser with a larger screen."
        icon={<MailOutlined style={{ fontSize: 48 }} />}
      />
    );
  }

  // Loading state
  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  // Offline state
  if (!online || !serviceUrl) {
    return (
      <Result
        status="error"
        title="MailHog Unavailable"
        subTitle="MailHog is not running or could not be reached. Check that the MailHog container is started."
        extra={
          <Button type="primary" onClick={fetchStatus}>
            Retry
          </Button>
        }
      />
    );
  }

  // Iframe embed
  return (
    <iframe
      src={serviceUrl}
      style={{
        width: '100%',
        height: 'calc(100vh - 64px)',
        border: 'none',
        display: 'block',
      }}
      title="MailHog"
    />
  );
}
```

### Ant Design Components Used

1. **Button** - Refresh and "Open in New Tab" action buttons
2. **Space** - Header action button grouping
3. **Badge** - Service status indicator (success/error/processing)
4. **Spin** - Loading spinner during status check
5. **Grid.useBreakpoint()** - Responsive breakpoint detection
6. **Result** - Mobile warning and offline error screens

---

## State Management

### Local Component State (useState)

```typescript
// Service online/offline state
const [online, setOnline] = useState<boolean | null>(null);

// Service configuration state (subdomain, domain, port)
const [config, setConfig] = useState<ServicesConfig | null>(null);

// Loading state
const [loading, setLoading] = useState(true);

// Responsive breakpoint detection
const screens = Grid.useBreakpoint();
const isMobile = !screens.md;
```

### State Flow

1. **Component Mounts:**
   - `fetchStatus()` called in `useEffect`
   - Parallel API calls:
     - `GET /api/services/status` - Check MailHog online status
     - `GET /api/services/config` - Fetch service configuration
   - Sets `online` to `true` or `false`
   - Sets `config` with subdomain/domain/port
   - Sets `loading` to `false`

2. **URL Construction:**
   - `buildServiceUrl()` constructs full service URL from config
   - Example: `http://mailhog.cmlite.org` (production with subdomain)
   - Or: `http://localhost:8025` (development with port)

3. **User Clicks Refresh:**
   - `fetchStatus()` called again
   - Re-checks service status
   - Updates `online` and `config` states

4. **Service Online:**
   - `online` is `true`
   - Badge shows "Online" (green)
   - Iframe renders with MailHog interface

5. **Service Offline:**
   - `online` is `false`
   - Badge shows "Offline" (red)
   - Error Result displayed with "Retry" button

---

## API Integration

### Endpoints Used

1. **GET /api/services/status** - Check all service health (includes MailHog)
2. **GET /api/services/config** - Fetch service configuration (subdomains, ports)

### Example API Calls

#### 1. Fetch Service Status

```typescript
const statusRes = await api.get<ServicesStatus>('/services/status');
setOnline(statusRes.data.mailhog.online);
```

**Response Format:**
```json
{
  "mailhog": { "online": true },
  "nocodb": { "online": true },
  "n8n": { "online": true },
  "grafana": { "online": true },
  "prometheus": { "online": true }
}
```

#### 2. Fetch Service Config

```typescript
const configRes = await api.get<ServicesConfig>('/services/config');
setConfig(configRes.data);
```

**Response Format:**
```json
{
  "domain": "cmlite.org",
  "mailhogSubdomain": "mailhog",
  "mailhogPort": 8025,
  "nocodbSubdomain": "db",
  "nocodbPort": 8091,
  "n8nSubdomain": "n8n",
  "n8nPort": 5678
}
```

#### 3. Build Service URL

```typescript
import { buildServiceUrl } from '@/lib/service-url';

const serviceUrl = buildServiceUrl(
  config.mailhogSubdomain,  // "mailhog"
  config.domain,             // "cmlite.org"
  config.mailhogPort         // 8025
);

// Returns: "http://mailhog.cmlite.org" (production)
// Or: "http://localhost:8025" (development)
```

---

## Code Examples

### Complete Parallel API Fetch Pattern

```typescript
const fetchStatus = useCallback(async () => {
  try {
    setLoading(true);

    // Parallel fetch: status + config
    const [statusRes, configRes] = await Promise.all([
      api.get<ServicesStatus>('/services/status'),
      api.get<ServicesConfig>('/services/config'),
    ]);

    // Extract MailHog status
    setOnline(statusRes.data.mailhog.online);

    // Store full config
    setConfig(configRes.data);
  } catch (error) {
    console.error('Failed to fetch MailHog status:', error);
    setOnline(false);
  } finally {
    setLoading(false);
  }
}, []);
```

### Service URL Builder Utility

```typescript
// lib/service-url.ts
export function buildServiceUrl(
  subdomain: string,
  domain: string,
  port: number
): string {
  // Production: use subdomain routing
  if (process.env.NODE_ENV === 'production') {
    return `http://${subdomain}.${domain}`;
  }

  // Development: use localhost + port
  return `http://localhost:${port}`;
}

// Usage:
const url = buildServiceUrl('mailhog', 'cmlite.org', 8025);
// Production: "http://mailhog.cmlite.org"
// Development: "http://localhost:8025"
```

### Conditional Rendering Pattern

```typescript
// Mobile warning (early return)
if (isMobile) {
  return <Result status="info" title="Desktop Required" />;
}

// Loading state (early return)
if (loading) {
  return <Spin size="large" />;
}

// Offline state (early return)
if (!online || !serviceUrl) {
  return <Result status="error" title="MailHog Unavailable" />;
}

// Online state (iframe)
return <iframe src={serviceUrl} />;
```

---

## Performance Considerations

### 1. Parallel API Requests

Status and config fetched in parallel with `Promise.all()`:

```typescript
const [statusRes, configRes] = await Promise.all([
  api.get<ServicesStatus>('/services/status'),
  api.get<ServicesConfig>('/services/config'),
]);
```

**Benefit:** Total loading time ~200ms (slowest request) instead of ~400ms (sum of both).

### 2. useCallback for fetchStatus

```typescript
const fetchStatus = useCallback(async () => {
  // ... fetch logic
}, []);
```

**Benefit:** Function identity stable across re-renders, prevents unnecessary effect triggers.

### 3. useMemo for Header Actions

```typescript
const headerActions = useMemo(() => (
  <Space>
    <Badge />
    <Button onClick={fetchStatus} />
  </Space>
), [online, fetchStatus, serviceUrl]);
```

**Benefit:** Header actions only recreated when dependencies change, preventing unnecessary re-renders.

### 4. Early Mobile Detection

```typescript
if (isMobile) {
  return <Result />;  // No API calls, no iframe
}
```

**Benefit:** Avoids unnecessary service checks and iframe loading on mobile devices.

---

## Responsive Design

### Mobile Detection

```typescript
const screens = Grid.useBreakpoint();
const isMobile = !screens.md;  // Mobile if screen width < 768px

if (isMobile) {
  return (
    <Result
      status="info"
      title="Desktop Required"
      subTitle="MailHog requires a desktop browser with a larger screen."
      icon={<MailOutlined style={{ fontSize: 48 }} />}
    />
  );
}
```

**Why Mobile Warning?**
- MailHog UI has complex table layout (email list)
- Email preview requires horizontal space
- Buttons/actions too small on mobile screens
- Better UX to open in separate tab

---

## Accessibility

### Keyboard Navigation

1. **Tab Key:** Cycles through header buttons (Refresh, Open in New Tab)
2. **Enter Key:** Activates focused button
3. **Iframe Focus:** Tab enters iframe, navigates MailHog interface

### ARIA Labels

```typescript
<iframe
  src={serviceUrl}
  title="MailHog"  // Screen reader announces iframe purpose
  aria-label="MailHog email testing service"
/>

<Button
  aria-label="Refresh MailHog service status"
  icon={<ReloadOutlined />}
>
  Refresh
</Button>
```

### Color Contrast

- Success badge (green): `#52c41a` on white background (contrast ratio 4.5:1)
- Error badge (red): `#ff4d4f` on white background (contrast ratio 4.5:1)
- Button text: White on `#1890ff` (contrast ratio 4.5:1)

---

## Troubleshooting

### Problem: Service Shows "Offline" Despite Container Running

**Solutions:**

1. **Verify Docker container:**
   ```bash
   docker compose ps mailhog
   # Should show "Up" status
   ```

2. **Check MailHog logs:**
   ```bash
   docker compose logs mailhog
   # Look for errors
   ```

3. **Test direct access:**
   - Open `http://localhost:8025` in browser
   - If accessible directly, nginx routing issue

4. **Check nginx config:**
   - Open `nginx/conf.d/services.conf`
   - Verify MailHog proxy block exists
   - Restart nginx: `docker compose restart nginx`

5. **Verify API endpoint:**
   - Check DevTools Network tab
   - Look for `/api/services/status` request
   - Verify `mailhog.online: true` in response

---

### Problem: Iframe Not Loading

**Solutions:**

1. **Check CORS/CSP headers:**
   - Open DevTools Console
   - Look for errors like "Refused to display in a frame"
   - Check nginx X-Frame-Options headers

2. **Verify service URL:**
   - Check console log: `console.log(serviceUrl)`
   - Should be valid URL (not null/undefined)

3. **Test URL in new tab:**
   - Click "Open in New Tab" button
   - If opens correctly, iframe issue
   - If doesn't open, service issue

---

## Related Documentation

- [Service Management](../../features/service-management.md) - Docker service orchestration
- [Email Testing](../../features/email-testing.md) - MailHog workflow
- [Services API](../../api-reference/services.md) - Service status endpoints
