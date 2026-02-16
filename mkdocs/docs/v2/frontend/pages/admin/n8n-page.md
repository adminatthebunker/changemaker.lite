# N8nPage

## Overview

**File:** `admin/src/pages/N8nPage.tsx`

**Route:** `/app/services/n8n`

**Role Requirements:** Any authenticated user (uses `authenticate` middleware)

**Purpose:** Provides an embedded interface to the n8n workflow automation service via iframe. n8n is a node-based workflow automation tool that allows administrators to create automated workflows connecting different services (email, webhooks, databases, APIs) without writing code. This page serves as a wrapper that embeds the n8n editor with status monitoring and mobile detection.

**Key Features:**
- Full-page iframe embed of n8n workflow editor
- Service online/offline status monitoring
- Mobile device detection with warning screen
- "Refresh" and "Open in New Tab" buttons
- Fullbleed layout for maximum editor space
- Access to 200+ n8n integrations

**Layout:** AppLayout with fullbleed

**Dependencies:**
- Ant Design v5 (Button, Space, Badge, Spin, Grid, Result)
- Service URL builder utility

---

## Features

### 1. Service Status Monitoring

**Status Display:**
- Green "Online" badge when n8n is accessible
- Red "Offline" badge when unavailable
- Blue "Checking..." badge during status check

### 2. Mobile Device Detection

**Mobile Warning:**
- ApiOutlined icon (48px)
- Message: "The workflow editor requires a desktop browser"
- "Open in New Tab" button for external access

### 3. Workflow Automation

**n8n Features (within iframe):**
- **Visual Editor:** Node-based workflow canvas
- **200+ Integrations:** Pre-built nodes for popular services
- **Trigger Nodes:** Start workflows on schedule, webhook, manual trigger
- **Action Nodes:** Perform actions (send email, HTTP request, database query)
- **Logic Nodes:** IF conditions, loops, merge data
- **Execution History:** View workflow runs and debug errors
- **Credentials:** Securely store API keys and passwords

**Common Use Cases:**
- **Email Notifications:** Send campaign updates via SMTP
- **Webhook Handlers:** Respond to external events (Stripe payments, GitHub webhooks)
- **Database Sync:** Sync data between PostgreSQL and external services
- **Scheduled Tasks:** Run cleanup jobs, generate reports, send reminders
- **API Integrations:** Connect to Listmonk, Represent API, geocoding services

---

## User Workflow

### Creating a Workflow

1. **Navigate to Workflow Automation:**
   - Click "Services" → "Workflow Automation" in sidebar
   - Page loads with status check

2. **Wait for Load:**
   - Status badge shows "Checking..." then "Online"
   - n8n editor loads in iframe

3. **Create New Workflow:**
   - Click "New Workflow" button in n8n
   - Empty canvas appears

4. **Add Trigger Node:**
   - Click "+" button on canvas
   - Select trigger type:
     - **Schedule:** Run on cron schedule (e.g., daily at 9am)
     - **Webhook:** Trigger via HTTP POST
     - **Manual:** Run manually via button

5. **Add Action Nodes:**
   - Click "+" button after trigger
   - Search for integration (e.g., "PostgreSQL", "Gmail", "HTTP Request")
   - Configure node:
     - Select credentials (API keys, database connection)
     - Set parameters (SQL query, email recipient, API endpoint)
     - Map data from previous nodes

6. **Test Workflow:**
   - Click "Execute Workflow" button
   - View execution result for each node
   - Check output data
   - Debug errors if any

7. **Activate Workflow:**
   - Toggle "Active" switch in top-right
   - Workflow now runs automatically based on trigger

8. **Monitor Executions:**
   - Click "Executions" tab
   - View history of all workflow runs
   - Click execution to see detailed logs
   - Identify failed executions

### Example Workflows

**1. Daily Campaign Report Email:**
- **Trigger:** Schedule (daily at 9am)
- **Node 1:** PostgreSQL query (count responses per campaign)
- **Node 2:** Format data (create HTML email)
- **Node 3:** Gmail send (email report to campaign manager)

**2. Listmonk Subscriber Sync:**
- **Trigger:** Schedule (hourly)
- **Node 1:** PostgreSQL query (fetch new shift signups)
- **Node 2:** Listmonk API (create/update subscribers)
- **Node 3:** Slack notification (notify team of sync completion)

**3. Response Submission Webhook:**
- **Trigger:** Webhook (POST /webhook/response)
- **Node 1:** Extract data from webhook payload
- **Node 2:** PostgreSQL insert (create response record)
- **Node 3:** Email notification (notify campaign manager)

---

## Component Structure

```typescript
export default function N8nPage() {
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
      setOnline(statusRes.data.n8n.online);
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
    ? buildServiceUrl(config.n8nSubdomain, config.domain, config.n8nPort)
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
    setPageHeader({ title: 'Workflow Automation', actions: headerActions, fullBleed: true });
    return () => setPageHeader(null);
  }, [setPageHeader, headerActions]);

  if (isMobile) {
    return (
      <Result
        status="info"
        title="Desktop Required"
        subTitle="The workflow editor requires a desktop browser with a larger screen."
        icon={<ApiOutlined style={{ fontSize: 48 }} />}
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
        title="n8n Unavailable"
        subTitle="n8n is not running or could not be reached. Check that the n8n container is started."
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
      title="n8n Workflows"
    />
  );
}
```

---

## API Integration

### Endpoints Used

1. **GET /api/services/status** - Check n8n health
2. **GET /api/services/config** - Fetch subdomain/port config

### Example Responses

**Status:**
```json
{
  "n8n": { "online": true },
  "mailhog": { "online": true },
  "nocodb": { "online": true }
}
```

**Config:**
```json
{
  "domain": "cmlite.org",
  "n8nSubdomain": "n8n",
  "n8nPort": 5678
}
```

**Service URL:**
- Production: `http://n8n.cmlite.org`
- Development: `http://localhost:5678`

---

## Troubleshooting

### Problem: n8n Login Required

**Symptoms:**
- Iframe shows n8n login screen
- Cannot access workflows without credentials

**Solutions:**

1. **Check n8n credentials:**
   - Username: `N8N_BASIC_AUTH_USER` env var
   - Password: `N8N_BASIC_AUTH_PASSWORD` env var

2. **Login manually:**
   - Enter credentials in n8n login form
   - n8n saves session in browser cookies

3. **Disable authentication (dev only):**
   - Set `N8N_BASIC_AUTH_ACTIVE=false` in `.env`
   - Restart n8n: `docker compose restart n8n`

---

### Problem: Workflow Execution Failed

**Symptoms:**
- Workflow shows red error icon
- Execution stopped at specific node
- Error message displayed

**Solutions:**

1. **Check node configuration:**
   - Click failed node
   - Review parameters
   - Verify credentials valid

2. **Check credentials:**
   - Click "Credentials" in n8n sidebar
   - Test credential connection
   - Re-enter if expired

3. **View error details:**
   - Click execution in history
   - Expand failed node
   - Read error message
   - Common errors:
     - "Connection refused": Service not accessible
     - "Unauthorized": Invalid API key/credentials
     - "Timeout": Request took too long

4. **Test individual nodes:**
   - Right-click node → "Execute Node"
   - Test each node in isolation
   - Identify problematic node

---

### Problem: Webhook Not Triggering

**Symptoms:**
- Webhook workflow not executing
- External service sending webhooks but n8n not responding

**Solutions:**

1. **Check webhook URL:**
   - Copy webhook URL from n8n trigger node
   - Example: `http://n8n.cmlite.org/webhook/response`
   - Verify URL accessible from external service

2. **Check workflow active:**
   - Toggle "Active" switch must be ON
   - Inactive workflows don't respond to webhooks

3. **Test webhook manually:**
   ```bash
   curl -X POST http://n8n.cmlite.org/webhook/response \
     -H "Content-Type: application/json" \
     -d '{"test": "data"}'
   ```
   - Should return 200 OK
   - Check execution history in n8n

4. **Check nginx routing:**
   - Webhook URL must route through nginx
   - Verify proxy_pass configured for n8n

---

## Related Documentation

- [n8n Setup](../../deployment/n8n-setup.md) - Docker configuration and credentials
- [Workflow Examples](../../features/workflow-automation.md) - Pre-built workflows
- [Services API](../../api-reference/services.md) - Status endpoints
- [n8n Documentation](https://docs.n8n.io) - Official n8n docs (external)
