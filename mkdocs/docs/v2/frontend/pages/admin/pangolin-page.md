# PangolinPage

## Overview

**File:** `admin/src/pages/PangolinPage.tsx`
**Route:** `/app/tunnel`
**Role Requirements:** `SUPER_ADMIN`

PangolinPage is the tunnel management interface for Changemaker Lite's Pangolin Integration, which provides secure tunneling and public access to the platform via the Newt container. The page provides a complete setup wizard for first-time configuration, resource management for subdomains and services, exit node selection for multi-node setups, and Newt container lifecycle controls.

The page displays three main sections:
1. **Status Dashboard:** Shows Pangolin API health, configuration state, and Newt container status
2. **Setup Wizard:** Guides admins through site creation, subnet allocation, and exit node selection
3. **Resource Management:** Table of tunnel resources with SSL, active status, port, protocol, and access controls

**Key Components:**
- Status card with Descriptions showing configuration and health
- Setup form with auto-suggested subnet calculation
- Exit node selector (optional for self-hosted setups)
- Resource table with edit modal and delete confirmation
- Newt container restart button
- Credential display with show/hide toggle

---

## Screenshot

**[Screenshot: PangolinPage showing three sections: 1) Status card at top with configuration (Configured=Yes, Healthy, API URL, Newt Container Ready, Org ID, Site ID), 2) Setup wizard (if not configured) with site name input, subnet input, exit node dropdown, and Create button, 3) Resource management table showing domains with SSL, Active, Port, Protocol, Blocked columns and Edit/Delete actions. Setup wizard includes credential display alert with show/hide button after successful setup.]**

---

## Features

### Core Features

1. **Status Monitoring**
   - Pangolin API configuration check (Configured: Yes/No)
   - Server health check (Healthy/Unreachable)
   - API URL display with copy button
   - Newt container status (Ready/Running/Stopped/Not configured)
   - Organization ID and Site ID display
   - Auto-refresh on status change

2. **Setup Wizard (First-Time Configuration)**
   - Site name input (defaults to `changemaker-{domain}`)
   - Subnet allocation with auto-suggestion (calculates next available subnet)
   - Exit node selection (optional, only shown if exit nodes available)
   - Online/offline exit node status indicators
   - Auto-select single online exit node
   - Create Site + Resources button
   - Post-setup credential display with show/hide toggle

3. **Credential Management**
   - Shows PANGOLIN_SITE_ID and NEWT_* credentials after setup
   - Show/Hide credentials button (security)
   - Copy to Clipboard button
   - Clear Credentials button
   - Step-by-step instructions for .env setup
   - Newt container restart button after credential update

4. **Resource Management**
   - Table showing all tunnel resources (subdomains)
   - Columns: Name, Domain (copyable), SSL status, Active status, Port, Protocol, Blocked
   - Edit button opens modal for resource configuration
   - Delete button with Popconfirm
   - Sync Resources button (creates missing resources from docker-compose.yml)
   - Restart Newt button in table header

5. **Resource Editing**
   - Edit modal with form fields:
     - Name (text input)
     - Protocol (e.g., http, https)
     - Proxy Port (number input)
     - Enable SSL (checkbox)
     - Active (checkbox)
     - Block Access (checkbox for maintenance mode)
   - Update button saves changes to Pangolin API

6. **Exit Node Support**
   - Fetches available exit nodes from Pangolin API
   - Displays exit node name and location
   - Shows online/offline status
   - Filters out offline nodes (with user notice)
   - Auto-selects if only one online node available
   - Graceful fallback if no exit nodes (self-hosted setups)

7. **Newt Container Management**
   - Status monitoring (running/stopped/ready)
   - Restart button in Status card
   - Restart button in Resource table header
   - 3-second delay after restart before status check
   - Success/error messages for restart operations

8. **Subnet Auto-Suggestion**
   - Fetches existing sites from Pangolin API
   - Parses last subnet (e.g., `100.90.128.2/24`)
   - Suggests next available subnet (increments last octet)
   - Defaults to `100.90.128.3/24` if no sites exist
   - Allows manual override if suggested subnet conflicts

9. **Security Features**
   - Credentials hidden by default
   - Show/Hide toggle for sensitive values
   - Clear button to remove credentials from screen
   - Text sanitization for external API data (defense-in-depth)

---

## User Workflow

### Initial Setup (First-Time Configuration)

1. **Navigate to page:** Admin sidebar → System → Tunnel Management
2. **Check status:** If "Configured: No", see blue info alert
3. **Configure .env:** Add PANGOLIN_API_URL, PANGOLIN_API_KEY, PANGOLIN_ORG_ID to .env
4. **Restart API:** `docker compose restart api`
5. **Reload page:** Status card shows "Configured: Yes"
6. **Fill setup form:**
   - Site Name: `changemaker-cmlite.org` (or custom)
   - Subnet: `100.90.128.3/24` (auto-suggested, or override)
   - Exit Node: Select if available (or leave empty for self-hosted)
7. **Click "Create Site + Resources"**
8. **Wait for setup:** Loading spinner, ~5-10 seconds
9. **View credentials:** Success alert shows PANGOLIN_SITE_ID and NEWT_* values
10. **Show credentials:** Click "Show Credentials" button
11. **Copy to .env:** Click "Copy to Clipboard" button, paste into .env file
12. **Clear credentials:** After copying, click "Clear Credentials" (security)
13. **Update .env:** Save .env file with new values
14. **Restart Newt:** Click "Restart Newt Container" button
15. **Verify status:** Newt status changes to "Ready" (green tag)

### Viewing Status

1. **Open page:** Navigate to /app/tunnel
2. **Check configuration:** Status card shows Configured/Healthy/Newt Container status
3. **Verify API URL:** Copy URL if needed for external tools
4. **Check Org/Site IDs:** Verify correct organization and site selected
5. **Monitor Newt:** Check if container is Ready (green) or Stopped (red)

### Managing Resources

1. **View resources:** Scroll to "Tunnel Resources" card
2. **Check domains:** Each row shows subdomain (e.g., `api.cmlite.org`)
3. **Verify SSL:** Green "Yes" tag indicates SSL enabled
4. **Check active status:** Green "Active" tag = resource enabled
5. **Review ports:** Verify proxy port matches docker-compose.yml
6. **Edit resource:** Click Edit button for a resource
7. **Modify settings:** Change name, protocol, port, SSL, active, or block access
8. **Save changes:** Click Update button in modal
9. **Verify update:** Table refreshes with new values

### Syncing Resources

1. **Add new service:** Update docker-compose.yml with new subdomain
2. **Click "Sync Resources":** Button in table header
3. **Wait for sync:** Loading state, ~2-5 seconds
4. **View results:** Success message shows `{created} created, {skipped} skipped`
5. **Check table:** New resources appear in table

### Restarting Newt Container

**Scenario 1: After Credential Update**
1. **Update .env:** Add PANGOLIN_SITE_ID and NEWT_* credentials
2. **Click "Restart Newt Container"** in setup wizard alert
3. **Wait ~3 seconds:** Container takes time to restart
4. **Check status:** "Newt Container: Ready" in status card

**Scenario 2: Troubleshooting Connection**
1. **Notice Newt not ready:** Status shows "Running (Not configured)" or "Stopped"
2. **Click "Restart Newt"** button in Resource table header
3. **Wait for restart:** Success message appears
4. **Verify status:** Refresh status after 3 seconds

### Deleting Resources

1. **Identify resource:** Find resource to delete in table
2. **Click Delete button:** Red icon button on right
3. **Read Popconfirm:** "Delete this resource?"
4. **Confirm deletion:** Click OK
5. **Resource removed:** Table refreshes, resource no longer shown

### Editing Resource Configuration

1. **Click Edit button:** Opens Edit Resource modal
2. **Modify fields:**
   - Name: Display name for resource
   - Protocol: `http` or `https`
   - Proxy Port: Internal container port (e.g., 4000 for API)
   - Enable SSL: Checkbox for HTTPS
   - Active: Checkbox to enable/disable resource
   - Block Access: Checkbox to block public access (maintenance mode)
3. **Click Update:** Saves changes to Pangolin API
4. **Close modal:** Modal closes automatically on success
5. **Verify changes:** Table shows updated values

---

## Component Breakdown

### Status Card

```typescript
<Card title={<><CloudServerOutlined /> Pangolin Tunnel Status</>}>
  <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
    <Descriptions.Item label="Configured">
      {isConfigured ? <Tag color="success">Yes</Tag> : <Tag color="error">No</Tag>}
    </Descriptions.Item>
    <Descriptions.Item label="Server Health">
      {isHealthy ? <Tag color="success">Healthy</Tag> : <Tag color="error">Unreachable</Tag>}
    </Descriptions.Item>
    <Descriptions.Item label="API URL">
      <Text copyable>{config?.pangolinApiUrl || 'Not set'}</Text>
    </Descriptions.Item>
    <Descriptions.Item label="Newt Container">
      {newtStatus?.ready ? <Tag color="success">Ready</Tag> : <Tag color="error">Stopped</Tag>}
    </Descriptions.Item>
    <Descriptions.Item label="Organization ID">
      <Text code>{config?.orgId || 'Not set'}</Text>
    </Descriptions.Item>
    <Descriptions.Item label="Site ID">
      <Text code>{config?.siteId || 'Not set'}</Text>
    </Descriptions.Item>
  </Descriptions>
</Card>
```

**Responsive:** 1 column on mobile, 2 columns on desktop

### Setup Form

```typescript
<Form form={setupForm} layout="vertical" onFinish={handleSetup}>
  <Form.Item name="siteName" label="Site Name">
    <Input placeholder={`changemaker-${config?.domain || 'cmlite.org'}`} />
  </Form.Item>
  <Form.Item
    name="subnet"
    label="Subnet (CIDR notation)"
    tooltip="Network subnet for this site. Auto-suggested based on existing allocations."
    initialValue={suggestedSubnet}
  >
    <Input placeholder="100.90.128.3/24" />
  </Form.Item>
  {exitNodes.length > 0 && (
    <Form.Item
      name="exitNodeId"
      label="Exit Node (optional)"
      tooltip="Network exit point for tunneled traffic. Only needed for multi-node Pangolin setups."
    >
      <Select placeholder="Select an exit node (optional)" allowClear>
        {exitNodes.map(node => (
          <Select.Option key={node.exitNodeId} value={node.exitNodeId} disabled={!node.online}>
            {sanitizeText(node.name)}
            {node.location && ` (${sanitizeText(node.location)})`}
            {!node.online && ' [OFFLINE]'}
          </Select.Option>
        ))}
      </Select>
    </Form.Item>
  )}
  <Form.Item>
    <Button type="primary" htmlType="submit" loading={actionLoading} icon={<RocketOutlined />}>
      Create Site + Resources
    </Button>
  </Form.Item>
</Form>
```

### Credential Display Alert

```typescript
<Alert
  type="success"
  showIcon
  closable
  onClose={() => {
    setSetupResult(null);
    setShowCredentials(false);
  }}
  message="Setup Complete"
  description={
    <div>
      <Paragraph>
        <strong>Step 1:</strong> Add these to your <Text code>.env</Text> file:
      </Paragraph>
      <Space style={{ marginBottom: 12 }}>
        <Button
          size="small"
          icon={showCredentials ? <EyeInvisibleOutlined /> : <EyeOutlined />}
          onClick={() => setShowCredentials(!showCredentials)}
        >
          {showCredentials ? 'Hide' : 'Show'} Credentials
        </Button>
        <Button
          size="small"
          icon={<CopyOutlined />}
          onClick={() => {
            const text = setupResult.instructions.slice(1, -1).join('\n');
            navigator.clipboard.writeText(text);
            message.success('Copied to clipboard');
          }}
        >
          Copy to Clipboard
        </Button>
        <Button
          size="small"
          danger
          onClick={() => {
            setSetupResult(null);
            setShowCredentials(false);
          }}
        >
          Clear Credentials
        </Button>
      </Space>

      {showCredentials && (
        <pre style={{ background: 'rgba(0,0,0,0.2)', padding: 12, borderRadius: 6, fontSize: 12 }}>
          {setupResult.instructions.slice(1, -1).join('\n')}
        </pre>
      )}

      <Paragraph style={{ marginTop: 16 }}>
        <strong>Step 2:</strong> After updating .env, restart the Newt container:
      </Paragraph>
      <Button
        type="primary"
        icon={<SyncOutlined />}
        loading={restartLoading}
        onClick={handleRestartNewt}
      >
        Restart Newt Container
      </Button>
    </div>
  }
/>
```

### Resource Table

```typescript
<Table
  dataSource={resources}
  rowKey="resourceId"
  size="small"
  pagination={false}
  columns={[
    {
      title: 'Name',
      dataIndex: 'name',
    },
    {
      title: 'Domain',
      render: (_, r: PangolinResource) => (
        <Text copyable>{r.fullDomain || r.subdomain || '(root)'}</Text>
      ),
    },
    {
      title: 'SSL',
      dataIndex: 'ssl',
      render: (ssl: boolean) => ssl ? <Tag color="green">Yes</Tag> : <Tag>No</Tag>,
    },
    {
      title: 'Active',
      dataIndex: 'active',
      render: (active: boolean) => active !== false
        ? <Tag color="success">Active</Tag>
        : <Tag color="error">Inactive</Tag>,
    },
    {
      title: 'Port',
      dataIndex: 'proxyPort',
      render: (port?: number) => port || '80',
    },
    {
      title: 'Protocol',
      dataIndex: 'protocol',
      render: (p?: string) => p || 'http',
    },
    {
      title: 'Blocked',
      dataIndex: 'blockAccess',
      render: (blocked?: boolean) => blocked ? <Tag color="red">Blocked</Tag> : null,
    },
    {
      title: 'Actions',
      render: (_, r: PangolinResource) => (
        <Space>
          <Button size="small" onClick={() => handleEditResource(r)}>Edit</Button>
          <Popconfirm title="Delete this resource?" onConfirm={() => handleDeleteResource(r.resourceId)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]}
/>
```

### Edit Resource Modal

```typescript
<Modal
  title="Edit Resource"
  open={editModalVisible}
  onCancel={() => {
    setEditModalVisible(false);
    setEditingResource(null);
    editForm.resetFields();
  }}
  footer={null}
  width={600}
>
  <Form form={editForm} layout="vertical" onFinish={handleUpdateResource}>
    <Form.Item label="Name" name="name" rules={[{ required: true }]}>
      <Input />
    </Form.Item>
    <Form.Item label="Protocol" name="protocol">
      <Input placeholder="http" />
    </Form.Item>
    <Form.Item label="Proxy Port" name="proxyPort">
      <Input type="number" placeholder="80" />
    </Form.Item>
    <Form.Item name="ssl" valuePropName="checked">
      <Checkbox>Enable SSL</Checkbox>
    </Form.Item>
    <Form.Item name="active" valuePropName="checked">
      <Checkbox>Active</Checkbox>
    </Form.Item>
    <Form.Item name="blockAccess" valuePropName="checked">
      <Checkbox>Block Access</Checkbox>
    </Form.Item>
    <Form.Item>
      <Space>
        <Button type="primary" htmlType="submit" loading={actionLoading}>Update</Button>
        <Button onClick={() => setEditModalVisible(false)}>Cancel</Button>
      </Space>
    </Form.Item>
  </Form>
</Modal>
```

---

## State Management

### Local State

**Status & Config:**
```typescript
const [status, setStatus] = useState<PangolinStatus | null>(null);
const [config, setConfig] = useState<PangolinConfig | null>(null);
const [resources, setResources] = useState<PangolinResource[]>([]);
const [newtStatus, setNewtStatus] = useState<PangolinNewtStatus | null>(null);
const [loading, setLoading] = useState(true);
```

**Setup Wizard State:**
```typescript
const [setupResult, setSetupResult] = useState<Record<string, unknown> | null>(null);
const [suggestedSubnet, setSuggestedSubnet] = useState<string>('100.90.128.3/24');
const [exitNodes, setExitNodes] = useState<PangolinExitNode[]>([]);
const [exitNodesLoading, setExitNodesLoading] = useState(false);
const [showCredentials, setShowCredentials] = useState(false);
const [setupForm] = Form.useForm();
```

**Resource Management State:**
```typescript
const [editModalVisible, setEditModalVisible] = useState(false);
const [editingResource, setEditingResource] = useState<PangolinResource | null>(null);
const [editForm] = Form.useForm();
const [actionLoading, setActionLoading] = useState(false);
const [restartLoading, setRestartLoading] = useState(false);
const [newtLoading, setNewtLoading] = useState(false);
```

### Data Fetching

**Fetch Status + Config:**
```typescript
const fetchData = useCallback(async () => {
  setLoading(true);
  try {
    const [statusRes, configRes] = await Promise.all([
      api.get<PangolinStatus>('/pangolin/status'),
      api.get<PangolinConfig>('/pangolin/config'),
    ]);
    setStatus(statusRes.data);
    setConfig(configRes.data);

    if (statusRes.data.configured) {
      try {
        const resourcesRes = await api.get<{ resources: PangolinResource[] }>('/pangolin/resources');
        setResources(resourcesRes.data.resources);
      } catch {
        // Resources may not load if site isn't set up
      }
    }
  } catch {
    message.error('Failed to load Pangolin status');
  } finally {
    setLoading(false);
  }
}, [message]);
```

**Fetch Newt Status:**
```typescript
const fetchNewtStatus = useCallback(async () => {
  if (!status?.newtConfigured) return;

  setNewtLoading(true);
  try {
    const res = await api.get<PangolinNewtStatus>('/pangolin/newt-status');
    setNewtStatus(res.data);
  } catch {
    // Silently fail - status card will show "unknown"
  } finally {
    setNewtLoading(false);
  }
}, [status?.newtConfigured]);
```

**Fetch Exit Nodes:**
```typescript
useEffect(() => {
  if (status?.configured && !config?.siteId) {
    setExitNodesLoading(true);
    api.get<{ exitNodes: PangolinExitNode[] }>('/pangolin/exit-nodes')
      .then(res => {
        setExitNodes(res.data.exitNodes);

        // Auto-select if only one ONLINE exit node available
        const onlineNodes = res.data.exitNodes.filter(n => n.online);
        if (onlineNodes.length === 1 && onlineNodes[0]) {
          setupForm.setFieldsValue({ exitNodeId: onlineNodes[0].exitNodeId });
        }
      })
      .catch(() => {
        // Exit nodes not available - OK for self-hosted setups
      })
      .finally(() => setExitNodesLoading(false));
  }
}, [status?.configured, config?.siteId, setupForm]);
```

### Subnet Auto-Suggestion

**Helper Function:**
```typescript
const suggestNextSubnet = (sites: PangolinSite[]): string => {
  if (!sites || sites.length === 0) {
    return '100.90.128.0/24'; // Default first subnet
  }

  const subnets = sites
    .map(s => s.address || s.subnet)
    .filter(Boolean)
    .sort();

  if (subnets.length === 0) {
    return '100.90.128.0/24';
  }

  const lastSubnet = subnets[subnets.length - 1];
  const match = lastSubnet.match(/^100\.90\.128\.(\d+)\/24$/);

  if (match && match[1]) {
    const lastOctet = parseInt(match[1], 10);
    const nextOctet = lastOctet + 1;
    if (nextOctet <= 255) {
      return `100.90.128.${nextOctet}/24`;
    }
  }

  return '100.90.128.3/24'; // Fallback
};
```

**Fetch and Suggest:**
```typescript
useEffect(() => {
  if (status?.configured && !config?.siteId) {
    api.get<{ sites: PangolinSite[] }>('/pangolin/sites')
      .then(res => {
        const suggested = suggestNextSubnet(res.data.sites);
        setSuggestedSubnet(suggested);
        setupForm.setFieldsValue({ subnet: suggested });
      })
      .catch(() => {
        setupForm.setFieldsValue({ subnet: '100.90.128.3/24' });
      });
  }
}, [status?.configured, config?.siteId, setupForm]);
```

---

## API Integration

### Endpoints Used

**GET `/pangolin/status`** - Check configuration and health
```typescript
const { data } = await api.get<PangolinStatus>('/pangolin/status');
```

**Response:**
```json
{
  "configured": true,
  "healthy": true,
  "newtConfigured": true
}
```

**GET `/pangolin/config`** - Fetch Pangolin configuration
```typescript
const { data } = await api.get<PangolinConfig>('/pangolin/config');
```

**Response:**
```json
{
  "pangolinApiUrl": "https://api.bnkserve.org/v1",
  "orgId": "org_abc123",
  "siteId": "site_xyz789",
  "domain": "cmlite.org"
}
```

**GET `/pangolin/resources`** - List all tunnel resources
```typescript
const { data } = await api.get<{ resources: PangolinResource[] }>('/pangolin/resources');
```

**Response:**
```json
{
  "resources": [
    {
      "resourceId": "res_1",
      "name": "API",
      "subdomain": "api",
      "fullDomain": "api.cmlite.org",
      "ssl": true,
      "active": true,
      "proxyPort": 4000,
      "protocol": "http",
      "blockAccess": false
    }
  ]
}
```

**POST `/pangolin/setup`** - Create site and resources
```typescript
const { data } = await api.post('/pangolin/setup', {
  siteName: 'changemaker-cmlite.org',
  subnet: '100.90.128.3/24',
  exitNodeId: 'exit_node_123'  // Optional
});
```

**Response:**
```json
{
  "siteId": "site_xyz789",
  "instructions": [
    "# Add these to your .env file:",
    "PANGOLIN_SITE_ID=site_xyz789",
    "NEWT_ID=newt_abc456",
    "NEWT_SECRET=secret_def789",
    "# Then restart the Newt container"
  ]
}
```

**POST `/pangolin/sync`** - Sync resources from docker-compose.yml
```typescript
const { data } = await api.post<{ created: number; skipped: number; errors: number }>('/pangolin/sync');
```

**Response:**
```json
{
  "created": 3,
  "skipped": 5,
  "errors": 0
}
```

**PUT `/pangolin/resource/:resourceId`** - Update resource
```typescript
await api.put(`/pangolin/resource/${resourceId}`, {
  name: 'Updated API',
  protocol: 'http',
  proxyPort: 4000,
  ssl: true,
  active: true,
  blockAccess: false
});
```

**DELETE `/pangolin/resource/:resourceId`** - Delete resource
```typescript
await api.delete(`/pangolin/resource/${resourceId}`);
```

**POST `/pangolin/newt-restart`** - Restart Newt container
```typescript
await api.post('/pangolin/newt-restart');
```

**GET `/pangolin/newt-status`** - Get Newt container status
```typescript
const { data } = await api.get<PangolinNewtStatus>('/pangolin/newt-status');
```

**Response:**
```json
{
  "containerRunning": true,
  "ready": true
}
```

**GET `/pangolin/sites`** - List all sites (for subnet suggestion)
```typescript
const { data } = await api.get<{ sites: PangolinSite[] }>('/pangolin/sites');
```

**Response:**
```json
{
  "sites": [
    {
      "siteId": "site_1",
      "name": "changemaker-dev",
      "address": "100.90.128.2/24"
    }
  ]
}
```

**GET `/pangolin/exit-nodes`** - List available exit nodes
```typescript
const { data } = await api.get<{ exitNodes: PangolinExitNode[] }>('/pangolin/exit-nodes');
```

**Response:**
```json
{
  "exitNodes": [
    {
      "exitNodeId": "exit_1",
      "name": "US East",
      "location": "New York",
      "online": true
    },
    {
      "exitNodeId": "exit_2",
      "name": "US West",
      "location": "San Francisco",
      "online": false
    }
  ]
}
```

---

## Code Examples

### Subnet Auto-Suggestion Logic

```typescript
const suggestNextSubnet = (sites: PangolinSite[]): string => {
  if (!sites || sites.length === 0) {
    return '100.90.128.0/24';
  }

  // Get all existing subnets and sort
  const subnets = sites
    .map(s => s.address || s.subnet)
    .filter(Boolean)
    .sort();

  if (subnets.length === 0) return '100.90.128.0/24';

  // Parse last subnet to extract octet
  const lastSubnet = subnets[subnets.length - 1];
  const match = lastSubnet.match(/^100\.90\.128\.(\d+)\/24$/);

  if (match && match[1]) {
    const lastOctet = parseInt(match[1], 10);
    const nextOctet = lastOctet + 1;

    if (nextOctet <= 255) {
      return `100.90.128.${nextOctet}/24`;
    }
  }

  return '100.90.128.3/24';
};

// Example usage:
// Sites: [{ address: '100.90.128.2/24' }, { address: '100.90.128.3/24' }]
// Returns: '100.90.128.4/24'
```

### Exit Node Auto-Selection

```typescript
const onlineNodes = exitNodes.filter(n => n.online);

if (onlineNodes.length === 1 && onlineNodes[0]) {
  // Auto-select the only online node
  setupForm.setFieldsValue({ exitNodeId: onlineNodes[0].exitNodeId });
} else if (onlineNodes.length > 1 && onlineNodes.length < exitNodes.length) {
  // Some nodes offline, warn user
  message.info('Some exit nodes are offline. Select from available nodes.');
}
```

### Text Sanitization for External API Data

```typescript
const sanitizeText = (text: string | undefined): string => {
  if (!text) return '';
  return text.replace(/[<>'"&]/g, (char) => {
    const escapeMap: Record<string, string> = {
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
      '&': '&amp;',
    };
    return escapeMap[char] || char;
  });
};

// Usage in exit node options
<Select.Option value={node.exitNodeId}>
  {sanitizeText(node.name)}
  {node.location && ` (${sanitizeText(node.location)})`}
</Select.Option>
```

**Why:** Defense-in-depth against XSS if Pangolin API returns malicious data.

### Credential Show/Hide Pattern

```typescript
const [showCredentials, setShowCredentials] = useState(false);

<Button
  icon={showCredentials ? <EyeInvisibleOutlined /> : <EyeOutlined />}
  onClick={() => setShowCredentials(!showCredentials)}
>
  {showCredentials ? 'Hide' : 'Show'} Credentials
</Button>

{showCredentials && (
  <pre>{setupResult.instructions.slice(1, -1).join('\n')}</pre>
)}
```

**Security:** Credentials hidden by default, require user action to view.

### Delayed Status Check After Restart

```typescript
const handleRestartNewt = async () => {
  setRestartLoading(true);
  try {
    await api.post('/pangolin/newt-restart');
    message.success('Newt container restarted successfully. Checking status...');

    // Poll status after restart (container takes a few seconds to start)
    setTimeout(() => {
      fetchNewtStatus();
    }, 3000);
  } catch (err: unknown) {
    const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || 'Failed to restart container';
    message.error(msg);
  } finally {
    setRestartLoading(false);
  }
};
```

**Why 3 seconds:** Newt container needs time to fully start before status check succeeds.

---

## Performance Considerations

### Parallel API Calls on Mount

```typescript
const [statusRes, configRes] = await Promise.all([
  api.get('/pangolin/status'),
  api.get('/pangolin/config'),
]);
```

**Benefit:** Loads status and config simultaneously (faster than sequential).

### Optional Newt Status Fetch

```typescript
const fetchNewtStatus = useCallback(async () => {
  if (!status?.newtConfigured) return; // Don't check if not configured
  // ... fetch logic
}, [status?.newtConfigured]);
```

**Benefit:** Avoids unnecessary API call when Newt not configured.

### Graceful Exit Node Failure

```typescript
api.get('/pangolin/exit-nodes')
  .catch(() => {
    // Don't show error messages
    // Exit nodes not available - OK for self-hosted setups
  });
```

**Benefit:** Page works without exit nodes (self-hosted Pangolin doesn't use them).

---

## Responsive Design

### Status Card Columns

```typescript
<Descriptions column={{ xs: 1, sm: 2 }}>
```

**Mobile (< 576px):** 1 column (stacked)
**Desktop (≥ 576px):** 2 columns (side-by-side)

### Form Layout

```typescript
<Form layout="vertical">
```

**Vertical layout:** Label above input (works well on all screen sizes).

---

## Accessibility

### Button Labels

All buttons have text labels (not icon-only):
```typescript
<Button icon={<SyncOutlined />}>Sync Resources</Button>
<Button icon={<SaveOutlined />}>Update</Button>
```

### Form Tooltips

```typescript
<Form.Item
  tooltip="Network subnet for this site. Auto-suggested based on existing allocations."
>
```

**Provides context without cluttering label.**

### Popconfirm for Destructive Actions

```typescript
<Popconfirm title="Delete this resource?" onConfirm={handleDelete}>
  <Button danger />
</Popconfirm>
```

**Prevents accidental deletion.**

---

## Troubleshooting

### "Configured: No" Status

**Cause:** Missing environment variables

**Solution:**
```bash
# Add to .env
PANGOLIN_API_URL=https://api.bnkserve.org/v1
PANGOLIN_API_KEY=your_api_key_here
PANGOLIN_ORG_ID=org_abc123

# Restart API
docker compose restart api
```

### "Server Health: Unreachable"

**Causes:**
1. Pangolin API server down
2. Incorrect API URL
3. Network connectivity issue

**Debug:**
```bash
# Test API URL directly
curl -H "Authorization: Bearer $PANGOLIN_API_KEY" \
  https://api.bnkserve.org/v1/status

# Check API logs
docker compose logs -f api | grep pangolin
```

### Setup Fails with "Subnet already in use"

**Cause:** Suggested subnet conflicts with existing site

**Solution:**
1. Manually override subnet in form (e.g., `100.90.128.5/24`)
2. Try again

### Newt Container Shows "Stopped"

**Causes:**
1. Container crashed
2. Missing NEWT_ID or NEWT_SECRET in .env
3. Wrong credentials

**Solutions:**
```bash
# Check container logs
docker compose logs newt

# Verify credentials in .env
cat .env | grep NEWT

# Restart container
docker compose restart newt

# Or use UI button
```

### Resources Not Syncing

**Symptoms:**
- Sync button does nothing
- New resources not created

**Causes:**
1. docker-compose.yml not updated
2. Subdomain naming mismatch
3. API error

**Debug:**
```bash
# Check API logs during sync
docker compose logs -f api

# Verify docker-compose.yml has subdomain labels
cat docker-compose.yml | grep subdomain
```

### Credentials Not Showing After Setup

**Cause:** `setupResult` state is null

**Debug:**
```typescript
console.log('Setup result:', setupResult);
```

**If null:** Setup API call failed or returned unexpected format.

---

## Related Documentation

### Backend Integration
- [Pangolin Module](../../backend/modules/pangolin.md) - Service, client, routes
- [Pangolin API Reference](../../api-reference/pangolin.md) - Full endpoint documentation

### Features
- [Tunnel Management](../../features/tunnel/overview.md) - Feature overview
- [Newt Container](../../features/tunnel/newt-container.md) - Container configuration

### Deployment
- [Pangolin Deployment](../../deployment/tunneling.md) - Production setup guide
- [Environment Variables](../../deployment/environment-variables.md) - All Pangolin env vars

### Troubleshooting
- [Tunnel Issues](../../troubleshooting/tunnel-issues.md) - Connection troubleshooting
- [Common Errors](../../troubleshooting/common-errors.md) - General error resolution

### User Guides
- [Admin Guide - Tunnel Management](../../user-guides/admin-guide.md#tunnel-management) - Setup workflows

### External Resources
- [Pangolin Integration API Documentation](https://docs.pangolin.dev/) - Pangolin API reference
- [Newt Container Documentation](https://github.com/pangolin-dev/newt) - Newt GitHub repo
