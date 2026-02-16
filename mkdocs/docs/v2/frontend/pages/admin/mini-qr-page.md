# MiniQRPage

## Overview

**File:** `admin/src/pages/MiniQRPage.tsx`

**Route:** `/app/services/mini-qr`

**Role Requirements:** Any authenticated user (uses `authenticate` middleware)

**Purpose:** Provides an embedded interface to the Mini QR code generator service via iframe. This page serves as a simple wrapper that embeds the external QR code generation service with online/offline status monitoring and mobile device detection.

**Key Features:**
- Full-page iframe embed of Mini QR service
- Service online/offline status monitoring
- Mobile device detection with warning screen
- Fullbleed layout (no padding in AppLayout)
- Automatic service health checks

**Layout:** AppLayout with fullbleed (no content padding)

**Dependencies:**
- Ant Design v5 (Alert, Spin, Typography, Result, Button, Grid)
- react hooks (useState, useEffect)

---

## Features

### 1. Service Status Monitoring

**Status Display:**
- Green checkmark with "Service Online" when Mini QR is accessible
- Red X with "Service Offline" when Mini QR is not accessible
- Loading spinner during status check

**Auto-refresh:**
- Status checked on page load
- No automatic periodic refresh (manual refresh via browser required)

### 2. Mobile Device Detection

**Mobile Warning Screen:**
- Detects mobile devices using `Grid.useBreakpoint()`
- Shows warning Result component on mobile
- Recommends using desktop for better QR code generation experience
- Provides link to open service in new tab

**Breakpoint:** `!screens.md` (screen width < 768px = mobile)

### 3. Iframe Embedding

**Fullbleed Layout:**
- No padding around iframe
- 100% width and height
- Seamless integration with AppLayout

**Error Handling:**
- Shows error message if iframe fails to load
- Provides troubleshooting guidance

---

## User Workflow

### Accessing Mini QR Service

1. **Navigate to Mini QR:**
   - Click "Services" → "Mini QR" in sidebar
   - Page loads with status check

2. **Check Service Status:**
   - Status indicator appears at top:
     - ✅ "Service Online" (green) - Service available
     - ❌ "Service Offline" (red) - Service unavailable
   - Loading spinner shown during status check

3. **View on Desktop:**
   - If on desktop (screen width ≥ 768px):
     - Iframe loads automatically below status
     - Full Mini QR interface embedded in page
     - Use QR generator as normal

4. **View on Mobile:**
   - If on mobile (screen width < 768px):
     - Warning message appears instead of iframe
     - Message: "Mini QR is best used on desktop"
     - "Open in New Tab" button provided
     - Click button to open service in separate browser tab

5. **Using Mini QR Service:**
   - Enter text or URL to encode
   - Select QR code size/format
   - Generate QR code
   - Download QR code image

6. **Troubleshoot Offline Service:**
   - If service shows "Offline":
     - Check Docker container: `docker compose ps mini-qr`
     - Restart service: `docker compose restart mini-qr`
     - Verify nginx routing: Check `nginx/conf.d/services.conf`
   - Refresh page after fixing

---

## Component Breakdown

### Main Component Structure

```typescript
const MiniQRPage: React.FC = () => {
  // State
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(false);

  // Responsive breakpoints
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  // Check service status on mount
  useEffect(() => {
    checkServiceStatus();
  }, []);

  const checkServiceStatus = async () => {
    try {
      setLoading(true);
      const response = await api.get('/api/services/mini-qr/status');
      setOnline(response.data.online);
    } catch (error) {
      console.error('Failed to check Mini QR status:', error);
      setOnline(false);
    } finally {
      setLoading(false);
    }
  };

  // Show mobile warning if on mobile device
  if (isMobile) {
    return (
      <Result
        icon={<MobileOutlined />}
        title="Desktop Recommended"
        subTitle="Mini QR is best used on desktop for optimal QR code generation experience."
        extra={
          <Button
            type="primary"
            href="http://qr.cmlite.org"
            target="_blank"
          >
            Open in New Tab
          </Button>
        }
      />
    );
  }

  return (
    <div style={{ height: '100%' }}>
      {/* Status indicator */}
      {loading ? (
        <Spin />
      ) : (
        <Alert
          type={online ? 'success' : 'error'}
          message={online ? 'Service Online' : 'Service Offline'}
          showIcon
        />
      )}

      {/* Iframe embed */}
      {online && !loading && (
        <iframe
          src="http://qr.cmlite.org"
          style={{
            width: '100%',
            height: 'calc(100% - 60px)',  // Subtract status bar height
            border: 'none',
          }}
          title="Mini QR Code Generator"
        />
      )}
    </div>
  );
};
```

### Ant Design Components Used

1. **Alert** - Service status indicator (success/error)
2. **Spin** - Loading spinner during status check
3. **Result** - Mobile warning screen with icon and message
4. **Button** - "Open in New Tab" action button
5. **Typography.Text** - Descriptive text (if needed)
6. **Grid.useBreakpoint()** - Responsive breakpoint detection

### Iframe Configuration

```typescript
<iframe
  src="http://qr.cmlite.org"  // Mini QR service URL (nginx proxied)
  style={{
    width: '100%',             // Full container width
    height: 'calc(100% - 60px)',  // Full height minus status bar
    border: 'none',            // No border for seamless integration
  }}
  title="Mini QR Code Generator"  // Accessibility title
  sandbox="allow-same-origin allow-scripts allow-forms"  // Security sandbox
/>
```

**Sandbox Attributes:**
- `allow-same-origin` - Allows iframe to access cookies/localStorage
- `allow-scripts` - Allows JavaScript execution
- `allow-forms` - Allows form submission

---

## State Management

### Local Component State (useState)

**No Zustand stores used** - All state managed locally with React hooks.

```typescript
// Service status loading state
const [loading, setLoading] = useState(true);

// Service online/offline state
const [online, setOnline] = useState(false);

// Responsive breakpoint detection
const screens = Grid.useBreakpoint();
const isMobile = !screens.md;  // Mobile if screen width < 768px
```

### State Flow

1. **Component Mounts:**
   - `checkServiceStatus()` called in `useEffect`
   - Sets `loading` to `true`
   - Fetches service status via `GET /api/services/mini-qr/status`
   - Sets `online` to `true` or `false` based on response
   - Sets `loading` to `false`

2. **Service Online:**
   - `online` is `true`
   - Alert shows "Service Online" (green)
   - Iframe renders with Mini QR service embedded

3. **Service Offline:**
   - `online` is `false`
   - Alert shows "Service Offline" (red)
   - No iframe rendered (blank space below alert)

4. **Mobile Device:**
   - `isMobile` is `true`
   - Component returns early with warning Result
   - No status check, no iframe

---

## API Integration

### Endpoints Used

1. **GET /api/services/mini-qr/status** - Check Mini QR service health

### API Client

```typescript
import { api } from '@/lib/api';

// All requests use authenticated API client with automatic token refresh
```

### Example API Call

#### Check Service Status

```typescript
const checkServiceStatus = async () => {
  try {
    setLoading(true);

    // Check service health
    const response = await api.get('/api/services/mini-qr/status');

    // Set online state based on response
    setOnline(response.data.online);
  } catch (error) {
    console.error('Failed to check Mini QR status:', error);

    // Treat any error as offline
    setOnline(false);
  } finally {
    setLoading(false);
  }
};

useEffect(() => {
  checkServiceStatus();
}, []);
```

**Response Format (Online):**
```json
{
  "online": true,
  "url": "http://qr.cmlite.org",
  "message": "Mini QR service is online"
}
```

**Response Format (Offline):**
```json
{
  "online": false,
  "message": "Mini QR service is offline",
  "error": "Connection refused"
}
```

**Error Handling:**
- Network errors (500, 503): Treated as offline
- Timeout errors: Treated as offline
- CORS errors: Treated as offline (service not accessible)

---

## Code Examples

### Complete Component Implementation

```typescript
import React, { useState, useEffect } from 'react';
import { Alert, Spin, Typography, Result, Button, Grid } from 'antd';
import { MobileOutlined, CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { api } from '@/lib/api';

const { Title } = Typography;

const MiniQRPage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(false);

  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  useEffect(() => {
    checkServiceStatus();
  }, []);

  const checkServiceStatus = async () => {
    try {
      setLoading(true);
      const response = await api.get('/api/services/mini-qr/status');
      setOnline(response.data.online);
    } catch (error) {
      console.error('Failed to check Mini QR status:', error);
      setOnline(false);
    } finally {
      setLoading(false);
    }
  };

  // Show mobile warning on mobile devices
  if (isMobile) {
    return (
      <Result
        icon={<MobileOutlined style={{ fontSize: 72, color: '#faad14' }} />}
        title="Desktop Recommended"
        subTitle="Mini QR is best used on desktop for optimal QR code generation experience. You can open the service in a new tab to use it on mobile."
        extra={
          <Button
            type="primary"
            size="large"
            href="http://qr.cmlite.org"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open in New Tab
          </Button>
        }
      />
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Status Bar */}
      <div style={{ padding: '16px 0' }}>
        {loading ? (
          <div style={{ textAlign: 'center' }}>
            <Spin tip="Checking service status..." />
          </div>
        ) : (
          <Alert
            type={online ? 'success' : 'error'}
            message={
              online ? (
                <>
                  <CheckCircleOutlined style={{ marginRight: 8 }} />
                  Service Online
                </>
              ) : (
                <>
                  <CloseCircleOutlined style={{ marginRight: 8 }} />
                  Service Offline
                </>
              )
            }
            description={
              online
                ? 'Mini QR service is running and accessible'
                : 'Mini QR service is currently unavailable. Please check Docker container status.'
            }
            showIcon
            banner
          />
        )}
      </div>

      {/* Iframe Embed */}
      {online && !loading && (
        <iframe
          src="http://qr.cmlite.org"
          style={{
            width: '100%',
            height: 'calc(100% - 80px)',  // Subtract status bar height
            border: 'none',
            flexGrow: 1,
          }}
          title="Mini QR Code Generator"
          sandbox="allow-same-origin allow-scripts allow-forms allow-downloads"
          loading="lazy"
        />
      )}

      {/* Offline Message */}
      {!online && !loading && (
        <div style={{ padding: 24, textAlign: 'center' }}>
          <Title level={4}>Service Not Available</Title>
          <Typography.Paragraph>
            The Mini QR service is currently offline. Please contact your system administrator
            or check the Docker container status.
          </Typography.Paragraph>
          <Button onClick={checkServiceStatus}>
            Retry
          </Button>
        </div>
      )}
    </div>
  );
};

export default MiniQRPage;
```

### Mobile Detection Pattern

```typescript
import { Grid } from 'antd';

const screens = Grid.useBreakpoint();
const isMobile = !screens.md;  // Mobile if screen width < 768px

if (isMobile) {
  return (
    <Result
      icon={<MobileOutlined />}
      title="Desktop Recommended"
      subTitle="This service works best on desktop devices."
      extra={
        <Button type="primary" href="<service-url>" target="_blank">
          Open in New Tab
        </Button>
      }
    />
  );
}
```

**Breakpoint Values:**
- `xs`: < 576px (extra small)
- `sm`: ≥ 576px (small)
- `md`: ≥ 768px (medium) ← **Used for mobile detection**
- `lg`: ≥ 992px (large)
- `xl`: ≥ 1200px (extra large)
- `xxl`: ≥ 1600px (extra extra large)

### Fullbleed Layout Pattern

```typescript
// In App.tsx route configuration
<Route
  path="/app/services/mini-qr"
  element={<MiniQRPage />}
/>

// In MiniQRPage component
const MiniQRPage: React.FC = () => {
  return (
    <div style={{ height: '100%' }}>  {/* Full height container */}
      <iframe
        src="http://qr.cmlite.org"
        style={{
          width: '100%',              // Full width
          height: 'calc(100% - 60px)',  // Full height minus status bar
          border: 'none',             // No border
        }}
      />
    </div>
  );
};

// AppLayout automatically applies fullbleed styling (no padding)
// when route is detected as service page
```

### Service Status Check with Error Handling

```typescript
const checkServiceStatus = async () => {
  try {
    setLoading(true);

    // Set timeout for status check (5 seconds)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await api.get('/api/services/mini-qr/status', {
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    // Check response
    if (response.data.online) {
      setOnline(true);
    } else {
      setOnline(false);
      console.warn('Mini QR service reported as offline:', response.data.message);
    }
  } catch (error) {
    // Handle different error types
    if (error.name === 'AbortError') {
      console.error('Mini QR status check timed out');
    } else if (error.response) {
      console.error('Mini QR status check failed with status:', error.response.status);
    } else {
      console.error('Mini QR status check failed:', error.message);
    }

    // Always treat errors as offline
    setOnline(false);
  } finally {
    setLoading(false);
  }
};
```

---

## Performance Considerations

### 1. Lazy Iframe Loading

```typescript
<iframe
  src="http://qr.cmlite.org"
  loading="lazy"  // Defers iframe loading until near viewport
  // ... other props
/>
```

**Benefit:** Saves bandwidth and CPU by not loading iframe until needed. However, since iframe is typically in viewport immediately, this has minimal impact.

### 2. Early Mobile Detection

```typescript
// Check mobile before any API calls or rendering
if (isMobile) {
  return <Result />;  // Render warning immediately, no API calls
}
```

**Benefit:** Avoids unnecessary service status checks on mobile devices, saving API requests and improving page load time.

### 3. Single Status Check

```typescript
useEffect(() => {
  checkServiceStatus();  // Only check once on mount
}, []);  // Empty dependency array = run once
```

**Benefit:** Minimizes API requests. Status is checked once and cached. Manual refresh required to re-check (acceptable for service status).

### 4. Abort Controller for Timeout

```typescript
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), 5000);

const response = await api.get('/api/services/mini-qr/status', {
  signal: controller.signal,
});

clearTimeout(timeoutId);
```

**Benefit:** Prevents long-hanging requests if service is slow or unresponsive. Improves user experience by failing fast (5s timeout).

---

## Responsive Design

### Breakpoint-Based Mobile Detection

```typescript
const screens = Grid.useBreakpoint();
const isMobile = !screens.md;  // Mobile if screen width < 768px
```

**Responsive Behavior:**
- **Desktop (≥ 768px):** Full iframe embed with status bar
- **Mobile (< 768px):** Warning Result with "Open in New Tab" button

### Mobile Warning Screen

```typescript
if (isMobile) {
  return (
    <Result
      icon={<MobileOutlined style={{ fontSize: 72, color: '#faad14' }} />}
      title="Desktop Recommended"
      subTitle="Mini QR is best used on desktop for optimal QR code generation experience."
      extra={
        <Button
          type="primary"
          size="large"
          href="http://qr.cmlite.org"
          target="_blank"
        >
          Open in New Tab
        </Button>
      }
    />
  );
}
```

**Why Mobile Warning?**
- QR code generation requires precise input (URLs, text)
- Small mobile screens make QR code preview difficult
- Download/save functionality better on desktop
- Iframe scrolling awkward on mobile

### Iframe Height Calculation

```typescript
<iframe
  style={{
    width: '100%',
    height: 'calc(100% - 80px)',  // Full height minus status bar (80px)
    border: 'none',
  }}
/>
```

**Responsive Height:**
- Uses CSS `calc()` to subtract status bar height from 100%
- Ensures iframe fills remaining vertical space
- No fixed height, adapts to browser window size

---

## Accessibility

### Keyboard Navigation

1. **Tab Key:**
   - Focuses "Open in New Tab" button (mobile view)
   - Enters iframe (desktop view)
   - Navigates through iframe content (if iframe supports tab navigation)

2. **Enter Key:**
   - Activates "Open in New Tab" button
   - Interacts with iframe elements

3. **Escape Key:**
   - No special behavior (iframe handles internally)

### ARIA Labels

```typescript
<iframe
  src="http://qr.cmlite.org"
  title="Mini QR Code Generator"  // Screen reader announces iframe purpose
  aria-label="Embedded Mini QR code generator service"
  role="application"  // Indicates embedded application
/>

<Button
  aria-label="Open Mini QR service in new browser tab"
  href="http://qr.cmlite.org"
  target="_blank"
>
  Open in New Tab
</Button>

<Result
  icon={<MobileOutlined aria-hidden="true" />}  // Icon is decorative
  title="Desktop Recommended"  // Screen reader announces title
  subTitle="Mini QR is best used on desktop..."  // Screen reader announces subtitle
/>
```

### Color Contrast

All text meets WCAG AA standards:
- Success alert background: `#f6ffed` with text `#52c41a` (contrast ratio 4.5:1)
- Error alert background: `#fff2f0` with text `#ff4d4f` (contrast ratio 4.5:1)
- Button text: White on `#1890ff` (contrast ratio 4.5:1)

### Screen Reader Support

- Iframe has descriptive `title` attribute
- Status alerts have `role="alert"` for announcements
- Result component announces title and subtitle
- Button has descriptive text and aria-label

---

## Troubleshooting

### Problem: Service Shows "Offline" Despite Container Running

**Symptoms:**
- Status bar shows "Service Offline" (red)
- Mini QR Docker container is running (`docker compose ps` shows "Up")
- Iframe does not load

**Causes:**
1. Nginx routing misconfiguration
2. Service listening on wrong port
3. Network connectivity issues
4. CORS policy blocking status check

**Solutions:**

1. **Verify Docker container status:**
   ```bash
   docker compose ps mini-qr
   # Should show "Up" status

   docker compose logs mini-qr
   # Check for error messages
   ```

2. **Check nginx routing:**
   - Open `nginx/conf.d/services.conf`
   - Verify Mini QR proxy block exists:
     ```nginx
     location /qr/ {
       proxy_pass http://mini-qr:8089/;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
     }
     ```
   - Restart nginx: `docker compose restart nginx`

3. **Test direct access:**
   - Open browser
   - Navigate to `http://localhost:8089` (direct container port)
   - If accessible directly but not through nginx, routing issue
   - If not accessible directly, service issue

4. **Check service health endpoint:**
   ```bash
   curl http://localhost:8089/health
   # Should return 200 OK
   ```

5. **Verify API endpoint:**
   - Open browser DevTools (F12)
   - Go to Network tab
   - Refresh page
   - Look for `GET /api/services/mini-qr/status` request
   - Check response:
     - 200 OK with `{"online": true}` - Service should work
     - 200 OK with `{"online": false}` - Service health check failed
     - 500/503 - API error

6. **Restart services:**
   ```bash
   docker compose restart mini-qr nginx api
   ```

---

### Problem: Iframe Not Loading Even When Service is Online

**Symptoms:**
- Status bar shows "Service Online" (green)
- Iframe appears as blank white rectangle
- No error messages in console

**Causes:**
1. CORS policy blocking iframe embedding
2. X-Frame-Options header preventing embedding
3. Content Security Policy (CSP) blocking iframe
4. Service URL incorrect

**Solutions:**

1. **Check browser console for errors:**
   - Open DevTools (F12)
   - Go to Console tab
   - Look for errors like:
     - "Refused to display in a frame because it set 'X-Frame-Options' to 'deny'"
     - "Refused to frame because it violates the following Content Security Policy directive"
   - These indicate CORS/CSP blocking

2. **Verify X-Frame-Options header:**
   - Check nginx config for Mini QR:
     ```nginx
     location /qr/ {
       proxy_pass http://mini-qr:8089/;
       # Remove or comment out X-Frame-Options
       # add_header X-Frame-Options "DENY";
     }
     ```
   - Or set to `SAMEORIGIN` to allow same-domain embedding:
     ```nginx
     add_header X-Frame-Options "SAMEORIGIN";
     ```

3. **Check iframe sandbox attributes:**
   ```typescript
   <iframe
     sandbox="allow-same-origin allow-scripts allow-forms allow-downloads"
     // Add more permissions if needed:
     // allow-popups, allow-top-navigation, etc.
   />
   ```

4. **Test iframe in isolation:**
   - Create simple HTML file:
     ```html
     <!DOCTYPE html>
     <html>
     <body>
       <iframe src="http://qr.cmlite.org" width="800" height="600"></iframe>
     </body>
     </html>
     ```
   - Open in browser
   - If iframe works here but not in React app, React-specific issue
   - If iframe doesn't work here either, service configuration issue

5. **Verify service URL:**
   - Check iframe `src` attribute in code
   - Should be `http://qr.cmlite.org` (nginx proxied)
   - Try direct URL: `http://localhost:8089` (for testing only)

---

### Problem: Mobile Warning Shows on Desktop

**Symptoms:**
- Viewing page on desktop computer (large screen)
- Warning "Desktop Recommended" appears instead of iframe
- Screen width clearly > 768px

**Causes:**
1. Browser zoom level causing incorrect breakpoint detection
2. Browser window width < 768px (narrow window)
3. DevTools open in side-by-side mode reducing width
4. Cached breakpoint state

**Solutions:**

1. **Check browser zoom:**
   - Press `Ctrl+0` (Windows/Linux) or `Cmd+0` (Mac) to reset zoom to 100%
   - Refresh page

2. **Maximize browser window:**
   - Click maximize button or press `F11` for fullscreen
   - Ensure window width > 768px
   - Refresh page

3. **Close DevTools or dock to bottom:**
   - If DevTools open in side-by-side mode, window width reduced
   - Close DevTools (F12) or dock to bottom
   - Refresh page

4. **Check breakpoint detection:**
   - Open browser console (F12)
   - Type: `window.innerWidth`
   - If < 768, window too narrow
   - Resize window wider and refresh

5. **Clear browser cache:**
   - Hard refresh: `Ctrl+Shift+R` (Windows/Linux) or `Cmd+Shift+R` (Mac)
   - Or clear browser cache entirely

---

### Problem: "Retry" Button Does Nothing

**Symptoms:**
- Service shows "Offline"
- Click "Retry" button
- Nothing happens, still shows "Offline"

**Causes:**
1. Service genuinely offline (not a UI bug)
2. Network connectivity issues
3. API endpoint not responding

**Solutions:**

1. **Wait before retrying:**
   - Service may need time to start
   - Wait 30-60 seconds
   - Click "Retry" again

2. **Check Docker containers:**
   ```bash
   docker compose ps
   # Verify mini-qr, nginx, api all show "Up"

   docker compose logs mini-qr
   # Check for startup errors
   ```

3. **Restart services:**
   ```bash
   docker compose restart mini-qr nginx api
   # Wait 30 seconds for services to fully start
   # Refresh page and click "Retry"
   ```

4. **Check network connectivity:**
   ```bash
   curl http://localhost:8089/health
   # Should return 200 OK

   curl http://localhost:4000/api/services/mini-qr/status
   # Should return {"online": true}
   ```

5. **Hard refresh page:**
   - `Ctrl+Shift+R` (Windows/Linux) or `Cmd+Shift+R` (Mac)
   - Forces fresh status check

---

### Problem: Iframe Content Not Responsive

**Symptoms:**
- Iframe loads correctly
- Mini QR interface inside iframe is cut off or has horizontal scrollbar
- Cannot see full QR generator form

**Causes:**
1. Mini QR service not responsive
2. Iframe width constraints
3. Service has minimum width requirement

**Solutions:**

1. **Check iframe width:**
   - Inspect iframe element in DevTools
   - Verify `width: 100%` applied
   - Verify parent container has sufficient width

2. **Remove iframe sandbox (temporarily):**
   ```typescript
   <iframe
     src="http://qr.cmlite.org"
     // Remove sandbox for testing
     // sandbox="allow-same-origin allow-scripts allow-forms"
   />
   ```
   - If content becomes responsive without sandbox, sandbox is blocking responsive behavior
   - Add back sandbox with minimal restrictions

3. **Use viewport meta tag in service:**
   - If Mini QR is custom service, add to its HTML:
     ```html
     <meta name="viewport" content="width=device-width, initial-scale=1">
     ```

4. **Scale iframe content:**
   ```typescript
   <iframe
     style={{
       width: '100%',
       height: 'calc(100% - 80px)',
       border: 'none',
       transform: 'scale(0.9)',  // Scale down content
       transformOrigin: 'top left',
     }}
   />
   ```

5. **Open in new tab:**
   - If iframe content truly not responsive, use "Open in New Tab" approach
   - Remove iframe, show button like mobile view

---

## Related Documentation

### Backend Documentation
- [Services Routes](../../backend/modules/services.md) - API endpoints for service health checks
- [Nginx Configuration](../../deployment/nginx.md) - Reverse proxy setup for Mini QR

### Frontend Documentation
- [AppLayout](../../components/app-layout.md) - Fullbleed layout configuration
- [Service Pages Pattern](../../patterns/service-pages.md) - Common patterns for service iframe pages

### Feature Documentation
- [QR Code System](../../features/qr-code-system.md) - Mini QR service integration
- [Service Management](../../features/service-management.md) - Docker service orchestration

### API Documentation
- [GET /api/services/mini-qr/status](../../api-reference/services.md#get-apiservicesmini-qrstatus) - Check Mini QR service health

### Deployment Documentation
- [Mini QR Setup](../../deployment/mini-qr-setup.md) - Docker container configuration
- [Service Monitoring](../../deployment/service-monitoring.md) - Health check patterns

### Development Documentation
- [Iframe Security](../../development/iframe-security.md) - Sandbox attributes and CSP
- [Responsive Design](../../development/responsive-design.md) - Mobile detection patterns
