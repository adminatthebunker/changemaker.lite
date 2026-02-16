# NocoDBPage

## Overview

**File:** `admin/src/pages/NocoDBPage.tsx`

**Route:** `/app/services/nocodb`

**Role Requirements:** Any authenticated user (uses `authenticate` middleware)

**Purpose:** Provides an embedded interface to the NocoDB database browser via iframe. NocoDB is a no-code database platform that provides a spreadsheet-like interface for viewing and editing database tables. This page serves as a read-only data browser for administrators to explore the PostgreSQL database without SQL knowledge.

**Key Features:**
- Full-page iframe embed of NocoDB service
- Service online/offline status monitoring
- Mobile device detection with warning screen
- "Refresh" and "Open in New Tab" buttons
- Fullbleed layout (no padding)
- Read-only access to database tables

**Layout:** AppLayout with fullbleed

**Dependencies:**
- Ant Design v5 (Button, Space, Badge, Spin, Grid, Result)
- Service URL builder utility

---

## Features

### 1. Service Status Monitoring

**Status Display:**
- Green "Online" badge when NocoDB is accessible
- Red "Offline" badge when unavailable
- Blue "Checking..." badge during status check

### 2. Mobile Device Detection

**Mobile Warning:**
- DatabaseOutlined icon (48px)
- Message: "The database browser requires a desktop browser"
- "Open in New Tab" button for external access

### 3. Database Browsing

**NocoDB Features (within iframe):**
- **Table View:** Spreadsheet-like interface for all tables
- **Filter:** Filter rows by column values
- **Sort:** Sort rows by any column
- **Search:** Global table search
- **Export:** Export tables to CSV/Excel
- **Read-Only:** No edit/delete capabilities (view only)

**Tables Available:**
- User, RefreshToken (auth)
- Campaign, Representative, Response, CampaignEmail (influence)
- Location, Cut, Shift, ShiftSignup (map)
- CanvassSession, CanvassVisit (canvassing)
- LandingPage, PageBlock (pages)
- And more...

---

## User Workflow

### Browsing Database Tables

1. **Navigate to Database Browser:**
   - Click "Services" → "Database Browser" in sidebar
   - Page loads with status check

2. **Wait for Load:**
   - Status badge shows "Checking..." then "Online"
   - NocoDB interface loads in iframe

3. **Select Table:**
   - Left sidebar lists all tables
   - Click table name to view contents

4. **View Table Data:**
   - Spreadsheet view with all rows and columns
   - Scroll horizontally/vertically
   - Click row to expand details

5. **Filter Data:**
   - Click filter icon in column header
   - Select filter condition (equals, contains, etc.)
   - Enter filter value
   - View filtered results

6. **Export Data:**
   - Click "..." menu in table header
   - Select "Export" → "CSV" or "Excel"
   - Download file for offline analysis

7. **Common Use Cases:**
   - **User Management:** Browse User table to see all accounts
   - **Campaign Analysis:** View Campaign responses by filtering Response table
   - **Location Data:** Export Location table for mapping analysis
   - **Audit Trail:** Check RefreshToken table for login activity

---

## Component Structure

```typescript
export default function NocoDBPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [online, setOnline] = useState<boolean | null>(null);
  const [config, setConfig] = useState<ServicesConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStatus = useCallback(async () => {
    try {
      const [statusRes, configRes] = await Promise.all([
        api.get<ServicesStatus>('/services/status'),
        api.get<ServicesConfig>('/services/config'),
      ]);
      setOnline(statusRes.data.nocodb.online);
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

  const serviceUrl = config
    ? buildServiceUrl(config.nocodbSubdomain, config.domain, config.nocodbPort)
    : null;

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
    setPageHeader({ title: 'Database Browser', actions: headerActions, fullBleed: true });
    return () => setPageHeader(null);
  }, [setPageHeader, headerActions]);

  if (isMobile) {
    return (
      <Result
        status="info"
        title="Desktop Required"
        subTitle="The database browser requires a desktop browser with a larger screen."
        icon={<DatabaseOutlined style={{ fontSize: 48 }} />}
      />
    );
  }

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!online || !serviceUrl) {
    return (
      <Result
        status="error"
        title="NocoDB Unavailable"
        subTitle="NocoDB is not running or could not be reached. Check that the NocoDB container is started."
        extra={
          <Button type="primary" onClick={fetchStatus}>
            Retry
          </Button>
        }
      />
    );
  }

  return (
    <iframe
      src={serviceUrl}
      style={{
        width: '100%',
        height: 'calc(100vh - 64px)',
        border: 'none',
        display: 'block',
      }}
      title="NocoDB"
    />
  );
}
```

---

## API Integration

### Endpoints Used

1. **GET /api/services/status** - Check NocoDB health
2. **GET /api/services/config** - Fetch subdomain/port config

### Example Responses

**Status:**
```json
{
  "nocodb": { "online": true },
  "mailhog": { "online": true },
  "n8n": { "online": true }
}
```

**Config:**
```json
{
  "domain": "cmlite.org",
  "nocodbSubdomain": "db",
  "nocodbPort": 8091
}
```

**Service URL:**
- Production: `http://db.cmlite.org`
- Development: `http://localhost:8091`

---

## Troubleshooting

### Problem: NocoDB Login Required

**Symptoms:**
- Iframe shows NocoDB login screen
- Cannot access tables without credentials

**Solutions:**

1. **Check NocoDB admin credentials:**
   - Username: `NC_ADMIN_EMAIL` env var
   - Password: `NC_ADMIN_PASSWORD` env var

2. **Login manually:**
   - Enter admin credentials in NocoDB login form
   - NocoDB saves session in browser cookies

3. **Reset password:**
   ```bash
   docker compose exec nocodb sh
   nc-cli reset-password --email admin@example.com
   ```

---

### Problem: Tables Not Visible

**Symptoms:**
- NocoDB loads but no tables in left sidebar
- "No projects found" message

**Solutions:**

1. **Check NocoDB configuration:**
   - NocoDB must be connected to PostgreSQL
   - Check `NC_DB` env var: `postgresql://user:password@host:port/database`

2. **Create NocoDB project:**
   - Click "New Project" button
   - Connect to PostgreSQL database
   - Enter database credentials (from `V2_POSTGRES_*` env vars)

3. **Restart NocoDB:**
   ```bash
   docker compose restart nocodb
   ```

---

## Related Documentation

- [NocoDB Setup](../../deployment/nocodb-setup.md) - Docker configuration
- [Database Schema](../../database/schema.md) - Complete table reference
- [Services API](../../api-reference/services.md) - Status endpoints
