# CodeEditorPage

## Overview

**File:** `admin/src/pages/CodeEditorPage.tsx`

**Route:** `/app/services/code-editor`

**Role Requirements:** Any authenticated user (uses `authenticate` middleware)

**Purpose:** Provides an embedded interface to the Code Server (VS Code in browser) via iframe. Code Server is a web-based IDE that runs Visual Studio Code in the browser, allowing developers to edit code, manage files, and run terminal commands directly from the admin interface. This page serves as a wrapper that embeds Code Server with online/offline status monitoring and mobile device detection.

**Key Features:**
- Full-page iframe embed of Code Server service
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
- Green "Online" badge when Code Server is accessible
- Red "Offline" badge when Code Server is not accessible
- Blue "Checking..." badge during status check
- Badge displayed in page header

### 2. Mobile Device Detection

**Mobile Warning Screen:**
- Detects mobile devices using `Grid.useBreakpoint()`
- Shows warning Result component on mobile
- Recommends using desktop for code editing
- Icon: CodeOutlined (48px)

**Breakpoint:** `!screens.md` (screen width < 768px = mobile)

### 3. Code Server URL Construction

**URL Building:**
- Fetches docs config from API (`/api/docs/config`)
- Builds URL using `codeServerPort` configuration
- Uses hostname + port pattern
- Example: `http://localhost:8888` or `http://code.cmlite.org`

### 4. Iframe Embedding

**Fullbleed Layout:**
- No padding around iframe
- Height: `calc(100vh - 64px)` (full viewport height minus header)
- Width: 100%
- No border for seamless VS Code integration

---

## User Workflow

### Accessing Code Server

1. **Navigate to Code Editor:**
   - Click "Services" → "Code Editor" in sidebar
   - Page loads with status check

2. **Check Service Status:**
   - Status badge appears in page header:
     - ✅ "Online" (green) - Service available
     - ❌ "Offline" (red) - Service unavailable
     - 🔵 "Checking..." (blue) - Status check in progress

3. **View on Desktop:**
   - If on desktop (screen width ≥ 768px):
     - Iframe loads automatically
     - Full VS Code interface embedded
     - Can edit files, run terminal commands, use extensions

4. **View on Mobile:**
   - If on mobile (screen width < 768px):
     - Warning message appears
     - Message: "The code editor requires a desktop browser"
     - "Open in New Tab" button provided

5. **Using Code Server:**
   - **File Explorer:** Browse project files in sidebar
   - **Editor:** Edit code with syntax highlighting, IntelliSense
   - **Terminal:** Run bash commands (`npm`, `git`, `docker`)
   - **Extensions:** Install VS Code extensions
   - **Search:** Global file search (Ctrl+P)
   - **Git:** Source control integration

6. **Common Tasks:**
   - Edit API routes: `/api/src/modules/`
   - Edit admin pages: `/admin/src/pages/`
   - Run migrations: Terminal → `cd api && npx prisma migrate dev`
   - Start dev servers: Terminal → `npm run dev`
   - View logs: Terminal → `docker compose logs -f api`

---

## Component Breakdown

### Main Component Structure

```typescript
export default function CodeEditorPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [online, setOnline] = useState<boolean | null>(null);
  const [codeServerPort, setCodeServerPort] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Fetch service status and config
  const fetchStatus = useCallback(async () => {
    try {
      const [statusRes, configRes] = await Promise.all([
        api.get<DocsStatus>('/docs/status'),
        api.get<DocsConfig>('/docs/config'),
      ]);
      setOnline(statusRes.data.codeServer.online);
      setCodeServerPort(configRes.data.codeServerPort);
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
  const codeServerUrl = codeServerPort
    ? `//${window.location.hostname}:${codeServerPort}`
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
      {codeServerUrl && (
        <Button icon={<LinkOutlined />} href={codeServerUrl} target="_blank" size="small">
          Open in New Tab
        </Button>
      )}
    </Space>
  ), [online, fetchStatus, codeServerUrl]);

  useEffect(() => {
    setPageHeader({ title: 'Code Editor', actions: headerActions, fullBleed: true });
    return () => setPageHeader(null);
  }, [setPageHeader, headerActions]);

  // Mobile warning
  if (isMobile) {
    return (
      <Result
        status="info"
        title="Desktop Required"
        subTitle="The code editor requires a desktop browser with a larger screen."
        icon={<CodeOutlined style={{ fontSize: 48 }} />}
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
  if (!online || !codeServerUrl) {
    return (
      <Result
        status="error"
        title="Code Server Unavailable"
        subTitle="Code Server is not running or could not be reached. Check that the code-server container is started."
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
      src={codeServerUrl}
      style={{
        width: '100%',
        height: 'calc(100vh - 64px)',
        border: 'none',
        display: 'block',
      }}
      title="Code Server"
    />
  );
}
```

---

## State Management

### Local Component State

```typescript
// Service online/offline state
const [online, setOnline] = useState<boolean | null>(null);

// Code Server port configuration
const [codeServerPort, setCodeServerPort] = useState<number | null>(null);

// Loading state
const [loading, setLoading] = useState(true);

// Responsive breakpoint detection
const screens = Grid.useBreakpoint();
const isMobile = !screens.md;
```

### State Flow

1. **Component Mounts:**
   - `fetchStatus()` called
   - Parallel API calls:
     - `GET /api/docs/status` - Check Code Server online status
     - `GET /api/docs/config` - Fetch port configuration
   - Sets `online` and `codeServerPort`
   - Constructs URL: `//${hostname}:${port}`

2. **URL Construction:**
   - Uses current hostname (from `window.location.hostname`)
   - Appends Code Server port (default: 8888)
   - Example: `//localhost:8888` or `//app.cmlite.org:8888`

---

## API Integration

### Endpoints Used

1. **GET /api/docs/status** - Check MkDocs and Code Server health
2. **GET /api/docs/config** - Fetch Code Server port configuration

### Example API Calls

#### 1. Fetch Service Status

```typescript
const statusRes = await api.get<DocsStatus>('/docs/status');
setOnline(statusRes.data.codeServer.online);
```

**Response Format:**
```json
{
  "mkdocs": { "online": true },
  "codeServer": { "online": true }
}
```

#### 2. Fetch Config

```typescript
const configRes = await api.get<DocsConfig>('/docs/config');
setCodeServerPort(configRes.data.codeServerPort);
```

**Response Format:**
```json
{
  "mkdocsPort": 4003,
  "codeServerPort": 8888
}
```

#### 3. Build URL

```typescript
const codeServerUrl = codeServerPort
  ? `//${window.location.hostname}:${codeServerPort}`
  : null;

// Example results:
// localhost → "//localhost:8888"
// app.cmlite.org → "//app.cmlite.org:8888"
```

---

## Performance Considerations

### 1. Parallel API Requests

```typescript
const [statusRes, configRes] = await Promise.all([
  api.get<DocsStatus>('/docs/status'),
  api.get<DocsConfig>('/docs/config'),
]);
```

**Benefit:** Reduces total loading time by ~50%.

### 2. Early Mobile Detection

```typescript
if (isMobile) {
  return <Result />;  // No API calls, no iframe
}
```

**Benefit:** Saves bandwidth and API requests on mobile devices.

---

## Responsive Design

### Mobile Warning

```typescript
if (isMobile) {
  return (
    <Result
      status="info"
      title="Desktop Required"
      subTitle="The code editor requires a desktop browser with a larger screen."
      icon={<CodeOutlined style={{ fontSize: 48 }} />}
    />
  );
}
```

**Why Mobile Warning?**
- VS Code UI requires large screen (file explorer + editor + terminal)
- Keyboard shortcuts essential (Ctrl+P, Ctrl+S, etc.)
- Terminal commands difficult on mobile keyboards
- Better UX to SSH into server directly from mobile

---

## Troubleshooting

### Problem: Service Shows "Offline"

**Solutions:**

1. **Check Docker container:**
   ```bash
   docker compose ps code-server
   ```

2. **Check logs:**
   ```bash
   docker compose logs code-server
   ```

3. **Test direct access:**
   - Open `http://localhost:8888` in browser

4. **Restart service:**
   ```bash
   docker compose restart code-server
   ```

---

### Problem: Iframe Not Loading

**Solutions:**

1. **Check password:**
   - Code Server requires password authentication
   - Check `CODE_SERVER_PASSWORD` env var in `.env`

2. **Check CSP headers:**
   - Open DevTools Console
   - Look for Content Security Policy errors

3. **Try "Open in New Tab":**
   - Click button to test service directly

---

## Related Documentation

- [Code Server Setup](../../deployment/code-server-setup.md) - Docker container configuration
- [Development Workflow](../../development/local-setup.md) - Using Code Server for development
- [Docs API](../../api-reference/docs.md) - Status and config endpoints
