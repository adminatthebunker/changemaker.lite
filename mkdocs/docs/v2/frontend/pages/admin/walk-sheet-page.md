# WalkSheetPage

## Overview

**File:** `admin/src/pages/WalkSheetPage.tsx`

**Route:** `/app/walk-sheet`

**Role Requirements:** Any authenticated user (uses `authenticate` middleware)

**Purpose:** Generates a printable walk sheet form for canvassing volunteers. The walk sheet is a physical form that volunteers use to record contact information and support levels during door-to-door canvassing. The page fetches customizable settings (title, subtitle, QR codes, footer) and renders a standardized form optimized for printing.

**Key Features:**
- Printable walk sheet with browser print support
- Customizable title, subtitle, and footer from MapSettings
- Up to 3 configurable QR codes with labels
- 12-row contact table with pre-printed columns (Name, Address, Email, Phone, Support, Sign, Notes)
- Support level circles (1-4 scale) for quick marking
- Sign interest circles (R/L for Right/Left yard placement)
- Volunteer name, date, and area/cut fields
- Print-optimized styling with CSS `@media print` rules

**Layout:** Full AppLayout with Print button in header

**Dependencies:**
- Ant Design v5 (Button, Typography, Spin, App)
- react-router-dom (useOutletContext)
- QR code generation via `/api/qr` endpoint

---

## Features

### 1. Customizable Header

**Configurable Fields:**
- **Walk Sheet Title:** Main heading (e.g., "Volunteer Canvassing Walk Sheet")
- **Walk Sheet Subtitle:** Optional subtitle (e.g., "Ward 5 - Downtown District")

**Source:** `MapSettings.walkSheetTitle` and `MapSettings.walkSheetSubtitle`

### 2. QR Code Section

**Up to 3 QR Codes:**
- Each QR code has:
  - **URL:** Link to encode in QR code (e.g., campaign page, response wall, shift signup)
  - **Label:** Descriptive text below QR code (e.g., "Report In", "Submit Response", "Sign Up")
- QR codes displayed horizontally centered
- 80×80 pixel size
- Generated via `/api/qr?text={url}&size=100` endpoint

**Source:** `MapSettings.qrCode1Url/Label`, `qrCode2Url/Label`, `qrCode3Url/Label`

**Example QR Code URLs:**
- `https://cmlite.org/responses/1` - Response submission page
- `https://cmlite.org/shifts` - Shift signup page
- `https://cmlite.org/campaigns` - Campaign listing

### 3. Volunteer Information Fields

**Pre-printed Fields:**
- **Volunteer:** Name line (200px underline)
- **Date:** Date line (120px underline)
- **Area/Cut:** Assignment line (120px underline)

**Purpose:** Volunteer fills these in by hand before starting canvass

### 4. Contact Table

**12 Rows with 8 Columns:**

1. **# (Number):** Row number 1-12 (pre-printed)
2. **Name:** Blank field for recording contact name
3. **Address / Unit:** Blank field for building address and unit number
4. **Email:** Blank field for contact email
5. **Phone:** Blank field for contact phone number
6. **Support:** 4 circles for support level (1-4 scale)
   - Circle 1 = Strong Support
   - Circle 2 = Likely Support
   - Circle 3 = Unsure
   - Circle 4 = Oppose
7. **Sign:** 2 circles for lawn sign interest (R/L)
   - R = Right side of entrance
   - L = Left side of entrance
8. **Notes:** Blank field for additional notes

**Table Styling:**
- 1px solid borders
- 11px font size (print-optimized)
- 28px row height (sufficient for handwriting)
- Compact padding (4px×6px)

### 5. Customizable Footer

**Footer Text:** Optional footer message (e.g., "Thank you for volunteering!")

**Source:** `MapSettings.walkSheetFooter`

### 6. Print Optimization

**CSS @media print Rules:**
- Hides everything except `.walk-sheet-print` container
- Positions walk sheet at absolute top-left
- Reduces font size to 11px for compact printing
- Optimizes table borders for clear printing
- Hides Print button (`no-print` class)

**Print Trigger:** "Print" button in page header (calls `window.print()`)

---

## User Workflow

### Configuring Walk Sheet Settings

1. **Navigate to Map Settings:**
   - Click "Map" → "Settings" in sidebar
   - Scroll to "Walk Sheet Configuration" section

2. **Set Walk Sheet Title:**
   - Enter title (e.g., "Volunteer Canvassing Walk Sheet")
   - This appears as main heading on printed sheet

3. **Set Walk Sheet Subtitle (Optional):**
   - Enter subtitle (e.g., "Ward 5 - Downtown District")
   - Appears below title in smaller font

4. **Configure QR Codes (Up to 3):**
   - **QR Code 1:**
     - URL: Enter full URL to encode (e.g., `https://cmlite.org/responses/1`)
     - Label: Enter descriptive label (e.g., "Submit Response")
   - **QR Code 2:** (Optional)
     - URL + Label
   - **QR Code 3:** (Optional)
     - URL + Label
   - QR codes appear centered above contact table

5. **Set Footer Text (Optional):**
   - Enter footer message (e.g., "Thank you for your time!")
   - Appears at bottom of printed sheet

6. **Save Settings:**
   - Click "Save" button in Map Settings page
   - Settings applied to all future walk sheets

### Printing a Walk Sheet

1. **Navigate to Walk Sheet:**
   - Click "Map" → "Walk Sheet" in sidebar
   - Page loads with preview of walk sheet

2. **Review Preview:**
   - Check title, subtitle, QR codes
   - Verify table has 12 rows
   - Confirm footer text appears

3. **Print Walk Sheet:**
   - Click "Print" button in page header
   - OR press `Ctrl+P` (Windows/Linux) or `Cmd+P` (Mac)
   - Browser print dialog opens

4. **Configure Print Settings:**
   - **Orientation:** Portrait (recommended)
   - **Paper Size:** Letter (8.5" × 11")
   - **Margins:** Default or minimal
   - **Background graphics:** ON (to print table borders clearly)

5. **Print or Save PDF:**
   - Click "Print" to send to printer
   - OR select "Save as PDF" to create digital copy

### Using Walk Sheet During Canvassing

1. **Before Starting:**
   - Print walk sheet (1 per cut/area)
   - Fill in volunteer name, date, area/cut at top

2. **At Each Door:**
   - Record contact information in next empty row:
     - Name
     - Address / Unit (if multi-unit building)
     - Email (if provided)
     - Phone (if provided)
   - Circle support level (1-4)
   - Circle sign interest (R/L) if applicable
   - Write notes (e.g., "Call back after 6pm", "Not home")

3. **Completing Walk Sheet:**
   - Fill all 12 rows OR complete area
   - Return walk sheet to campaign organizer
   - Organizer enters data into system via Admin GUI

4. **QR Code Usage:**
   - Volunteers can scan QR codes with phone to:
     - Report their location/status
     - Submit response directly to response wall
     - Access campaign resources

---

## Component Breakdown

### Main Component Structure

```typescript
export default function WalkSheetPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { message } = App.useApp();
  const [settings, setSettings] = useState<MapSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Set page header with Print button
  useEffect(() => {
    setPageHeader({
      title: 'Walk Sheet',
      actions: (
        <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
          Print
        </Button>
      ),
    });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  // Load map settings (for walk sheet config)
  useEffect(() => {
    api.get('/map/settings')
      .then(({ data }) => setSettings(data))
      .catch(() => message.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <Spin size="large" />;
  }

  // Filter QR codes (only include if URL provided)
  const qrCodes = [
    { url: settings?.qrCode1Url, label: settings?.qrCode1Label },
    { url: settings?.qrCode2Url, label: settings?.qrCode2Label },
    { url: settings?.qrCode3Url, label: settings?.qrCode3Label },
  ].filter((q) => q.url);

  // Generate 12 empty rows
  const rows = Array.from({ length: 12 }, (_, i) => i);

  return (
    <>
      <style>{/* Print CSS rules */}</style>

      <div className="walk-sheet-print">
        {/* Header */}
        <Title level={3}>{settings?.walkSheetTitle || 'Walk Sheet'}</Title>
        {settings?.walkSheetSubtitle && <Text>{settings.walkSheetSubtitle}</Text>}

        {/* QR Codes */}
        {qrCodes.map((qr) => (
          <img src={`/api/qr?text=${qr.url}&size=100`} alt={qr.label} />
        ))}

        {/* Volunteer Info */}
        <div>
          <Text strong>Volunteer: </Text><span className="underline" />
          <Text strong>Date: </Text><span className="underline" />
          <Text strong>Area/Cut: </Text><span className="underline" />
        </div>

        {/* Contact Table */}
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>Address / Unit</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Support</th>
              <th>Sign</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>&nbsp;</td> {/* Blank cells for handwriting */}
                {/* ... more blank cells ... */}
                <td> {/* Support circles */}
                  <span className="support-circle">1</span>
                  <span className="support-circle">2</span>
                  <span className="support-circle">3</span>
                  <span className="support-circle">4</span>
                </td>
                <td> {/* Sign circles */}
                  <span className="support-circle">R</span>
                  <span className="support-circle">L</span>
                </td>
                <td>&nbsp;</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Footer */}
        {settings?.walkSheetFooter && <Text>{settings.walkSheetFooter}</Text>}
      </div>
    </>
  );
}
```

### Ant Design Components Used

1. **Button** - Print button in page header
2. **Typography.Title** - Walk sheet main heading
3. **Typography.Text** - Subtitle, labels, footer text
4. **Spin** - Loading indicator while settings fetch
5. **App.useApp()** - Toast message for errors

### Print CSS Styling

```css
<style>{`
  @media print {
    /* Hide everything except walk sheet */
    body * { visibility: hidden; }
    .walk-sheet-print, .walk-sheet-print * { visibility: visible; }

    /* Position walk sheet at top-left */
    .walk-sheet-print {
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      font-size: 11px;
    }

    /* Hide Print button */
    .walk-sheet-print .no-print { display: none !important; }
  }

  /* Table styling (screen + print) */
  .walk-sheet-print table {
    width: 100%;
    border-collapse: collapse;
  }

  .walk-sheet-print th,
  .walk-sheet-print td {
    border: 1px solid #555;
    padding: 4px 6px;
    text-align: left;
    font-size: 11px;
  }

  .walk-sheet-print th {
    background: rgba(255,255,255,0.05);
    font-weight: 600;
  }

  /* Support level circles */
  .support-circle {
    display: inline-block;
    width: 16px;
    height: 16px;
    border: 1.5px solid rgba(255,255,255,0.4);
    border-radius: 50%;
    text-align: center;
    line-height: 14px;
    font-size: 9px;
    margin-right: 2px;
  }
`}</style>
```

**Key Print Rules:**
- `visibility: hidden` on all elements except `.walk-sheet-print`
- Absolute positioning at top-left (0, 0)
- 11px base font size (compact, readable when printed)
- Solid borders on table cells for clear gridlines
- Support circles rendered as border-only circles (volunteer fills in by hand)

---

## State Management

### Local Component State (useState)

**No Zustand stores used** - All state managed locally with React hooks.

```typescript
// Map settings state (loaded from API)
const [settings, setSettings] = useState<MapSettings | null>(null);

// Loading state
const [loading, setLoading] = useState(true);
```

### State Flow

1. **Component Mounts:**
   - `loadSettings()` called in `useEffect`
   - Fetches map settings via `GET /api/map/settings`
   - Sets `settings` state
   - Sets `loading` to `false`

2. **Settings Loaded:**
   - Extracts walk sheet configuration:
     - `walkSheetTitle`, `walkSheetSubtitle`, `walkSheetFooter`
     - `qrCode1Url/Label`, `qrCode2Url/Label`, `qrCode3Url/Label`
   - Filters QR codes (only include if URL provided)
   - Renders walk sheet with settings

3. **User Clicks Print:**
   - `window.print()` called
   - Browser opens print dialog
   - Print CSS rules activate
   - Walk sheet rendered in print layout

---

## API Integration

### Endpoints Used

1. **GET /api/map/settings** - Fetch map settings (including walk sheet config)
2. **GET /api/qr** - Generate QR code PNG (public endpoint, no auth)

### API Client

```typescript
import { api } from '@/lib/api';

// All authenticated requests use API client with automatic token refresh
```

### Example API Calls

#### 1. Load Map Settings

```typescript
useEffect(() => {
  api.get('/map/settings')
    .then(({ data }) => {
      setSettings(data);
    })
    .catch(() => {
      message.error('Failed to load settings');
    })
    .finally(() => {
      setLoading(false);
    });
}, []);
```

**Response Format:**
```json
{
  "id": 1,
  "walkSheetTitle": "Volunteer Canvassing Walk Sheet",
  "walkSheetSubtitle": "Ward 5 - Downtown District",
  "walkSheetFooter": "Thank you for volunteering!",
  "qrCode1Url": "https://cmlite.org/responses/1",
  "qrCode1Label": "Submit Response",
  "qrCode2Url": "https://cmlite.org/shifts",
  "qrCode2Label": "Sign Up for Shift",
  "qrCode3Url": null,
  "qrCode3Label": null,
  "centerLat": 45.5017,
  "centerLng": -73.5673,
  "defaultZoom": 13,
  "updatedAt": "2025-02-11T10:00:00Z"
}
```

#### 2. Generate QR Code (Embedded in img src)

```typescript
const API_BASE = import.meta.env.VITE_API_URL || '';

<img
  src={`${API_BASE}/api/qr?text=${encodeURIComponent(qr.url)}&size=100`}
  alt={qr.label || 'QR'}
  style={{ width: 80, height: 80 }}
/>
```

**Endpoint:** `GET /api/qr?text={url}&size={pixels}`

**Query Parameters:**
- `text` (required): URL or text to encode in QR code
- `size` (optional): QR code pixel size (default: 200)

**Response:** PNG image (binary data)

**Example URL:**
```
http://api.cmlite.org/api/qr?text=https%3A%2F%2Fcmlite.org%2Fresponses%2F1&size=100
```

**Note:** This endpoint is public (no authentication required) to allow QR codes to be scanned by anyone.

---

## Code Examples

### Complete Component with Print Button

```typescript
import { useEffect, useState } from 'react';
import { Button, Typography, Spin, App } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { useOutletContext } from 'react-router-dom';
import { api } from '@/lib/api';
import type { AppOutletContext } from '@/components/AppLayout';
import type { MapSettings } from '@/types/api';

const { Title, Text } = Typography;
const API_BASE = import.meta.env.VITE_API_URL || '';

export default function WalkSheetPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { message } = App.useApp();
  const [settings, setSettings] = useState<MapSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Set page header with Print button
  useEffect(() => {
    setPageHeader({
      title: 'Walk Sheet',
      actions: (
        <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
          Print
        </Button>
      ),
    });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  // Load settings
  useEffect(() => {
    api.get('/map/settings')
      .then(({ data }) => setSettings(data))
      .catch(() => message.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, [message]);

  if (loading) {
    return <div style={{ textAlign: 'center', padding: 48 }}><Spin size="large" /></div>;
  }

  // Filter QR codes (only show if URL provided)
  const qrCodes = [
    { url: settings?.qrCode1Url, label: settings?.qrCode1Label },
    { url: settings?.qrCode2Url, label: settings?.qrCode2Label },
    { url: settings?.qrCode3Url, label: settings?.qrCode3Label },
  ].filter((q) => q.url);

  // Generate 12 empty rows
  const rows = Array.from({ length: 12 }, (_, i) => i);

  return (
    <>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .walk-sheet-print, .walk-sheet-print * { visibility: visible; }
          .walk-sheet-print {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            font-size: 11px;
          }
          .walk-sheet-print .no-print { display: none !important; }
        }
        .walk-sheet-print table {
          width: 100%;
          border-collapse: collapse;
        }
        .walk-sheet-print th,
        .walk-sheet-print td {
          border: 1px solid #555;
          padding: 4px 6px;
          text-align: left;
          font-size: 11px;
        }
        .walk-sheet-print th {
          background: rgba(255,255,255,0.05);
          font-weight: 600;
        }
        .support-circle {
          display: inline-block;
          width: 16px;
          height: 16px;
          border: 1.5px solid rgba(255,255,255,0.4);
          border-radius: 50%;
          text-align: center;
          line-height: 14px;
          font-size: 9px;
          margin-right: 2px;
        }
      `}</style>

      <div className="walk-sheet-print">
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 16 }}>
          <Title level={3} style={{ marginBottom: 2 }}>
            {settings?.walkSheetTitle || 'Walk Sheet'}
          </Title>
          {settings?.walkSheetSubtitle && (
            <Text type="secondary" style={{ fontSize: 14 }}>{settings.walkSheetSubtitle}</Text>
          )}
        </div>

        {/* QR Codes */}
        {qrCodes.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 24, marginBottom: 16 }}>
            {qrCodes.map((qr, idx) => (
              <div key={idx} style={{ textAlign: 'center' }}>
                <img
                  src={`${API_BASE}/api/qr?text=${encodeURIComponent(qr.url!)}&size=100`}
                  alt={qr.label || 'QR'}
                  style={{ width: 80, height: 80 }}
                />
                {qr.label && (
                  <div style={{ fontSize: 10, marginTop: 2 }}>
                    <Text type="secondary">{qr.label}</Text>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Volunteer info line */}
        <div style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <Text strong>Volunteer: </Text>
            <span style={{ borderBottom: '1px solid rgba(255,255,255,0.3)', display: 'inline-block', width: 200 }}>&nbsp;</span>
          </div>
          <div>
            <Text strong>Date: </Text>
            <span style={{ borderBottom: '1px solid rgba(255,255,255,0.3)', display: 'inline-block', width: 120 }}>&nbsp;</span>
          </div>
          <div>
            <Text strong>Area/Cut: </Text>
            <span style={{ borderBottom: '1px solid rgba(255,255,255,0.3)', display: 'inline-block', width: 120 }}>&nbsp;</span>
          </div>
        </div>

        {/* Contact table */}
        <table>
          <thead>
            <tr>
              <th style={{ width: 20 }}>#</th>
              <th>Name</th>
              <th>Address / Unit</th>
              <th>Email</th>
              <th>Phone</th>
              <th style={{ width: 70 }}>Support</th>
              <th style={{ width: 50 }}>Sign</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i}>
                <td style={{ textAlign: 'center' }}>{i + 1}</td>
                <td style={{ height: 28 }}>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                <td style={{ textAlign: 'center' }}>
                  <span className="support-circle">1</span>
                  <span className="support-circle">2</span>
                  <span className="support-circle">3</span>
                  <span className="support-circle">4</span>
                </td>
                <td style={{ textAlign: 'center' }}>
                  <span className="support-circle">R</span>
                  <span className="support-circle">L</span>
                </td>
                <td>&nbsp;</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Footer */}
        {settings?.walkSheetFooter && (
          <div style={{ marginTop: 16, fontSize: 11, textAlign: 'center' }}>
            <Text type="secondary">{settings.walkSheetFooter}</Text>
          </div>
        )}
      </div>
    </>
  );
}
```

### QR Code Generation Pattern

```typescript
// 1. In component
const API_BASE = import.meta.env.VITE_API_URL || '';

// 2. In JSX
<img
  src={`${API_BASE}/api/qr?text=${encodeURIComponent(url)}&size=${size}`}
  alt="QR Code"
  style={{ width: size, height: size }}
/>

// Examples:
// Campaign response page
const url1 = 'https://cmlite.org/responses/1';
<img src={`${API_BASE}/api/qr?text=${encodeURIComponent(url1)}&size=100`} />

// Shift signup page
const url2 = 'https://cmlite.org/shifts';
<img src={`${API_BASE}/api/qr?text=${encodeURIComponent(url2)}&size=150`} />
```

**Important:** Always use `encodeURIComponent()` to escape special characters in URL.

### Print Trigger Pattern

```typescript
// 1. Add Print button to page header
useEffect(() => {
  setPageHeader({
    title: 'Walk Sheet',
    actions: (
      <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
        Print
      </Button>
    ),
  });
  return () => setPageHeader(null);
}, [setPageHeader]);

// 2. Add print CSS rules
<style>{`
  @media print {
    body * { visibility: hidden; }
    .printable-content, .printable-content * { visibility: visible; }
    .printable-content {
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
    }
  }
`}</style>

// 3. Wrap content in printable class
<div className="printable-content">
  {/* Content to print */}
</div>
```

---

## Performance Considerations

### 1. Single Settings Fetch

Settings loaded once on mount:

```typescript
useEffect(() => {
  api.get('/map/settings')
    .then(({ data }) => setSettings(data))
    .catch(() => message.error('Failed to load settings'))
    .finally(() => setLoading(false));
}, []); // Empty dependency array = run once
```

**Benefit:** Minimizes API requests. Settings cached in state until page unmount.

### 2. Inline QR Code Images

QR codes embedded as `<img>` tags with `src` pointing to QR API:

```typescript
<img src={`${API_BASE}/api/qr?text=${url}&size=100`} />
```

**Benefit:** Browser caches QR code images. No JavaScript overhead for QR generation.

### 3. Static Row Generation

12 rows generated once with `Array.from()`:

```typescript
const rows = Array.from({ length: 12 }, (_, i) => i);

{rows.map((i) => <tr key={i}>...</tr>)}
```

**Benefit:** Simple, performant array mapping. No state updates or re-renders.

### 4. Print CSS Optimization

Print rules use `visibility: hidden` instead of `display: none`:

```css
body * { visibility: hidden; }
.walk-sheet-print, .walk-sheet-print * { visibility: visible; }
```

**Benefit:** Preserves layout and spacing. Prevents reflow during print preparation.

---

## Responsive Design

### No Mobile Responsiveness Needed

Walk sheet is **print-only** - not designed for mobile viewing:
- Page intended for desktop browsers with print capability
- Print layout fixed at Letter size (8.5" × 11")
- No mobile-specific styling or breakpoints

**Rationale:** Physical walk sheets used by volunteers in field, printed from desktop computers before canvassing.

### Print Layout

```css
@media print {
  .walk-sheet-print {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    font-size: 11px;
  }

  @page {
    size: letter portrait;
    margin: 0.5in;
  }
}
```

**Fixed Layout:**
- Letter size paper (8.5" × 11")
- Portrait orientation
- 0.5" margins all sides
- 11px base font size (fits 12 rows + header/footer on one page)

---

## Accessibility

### Print-Only Page

Walk sheet is physical form, not interactive UI. Accessibility considerations minimal:

1. **Semantic HTML:**
   - `<table>` for contact grid
   - `<th>` for column headers
   - `<td>` for data cells

2. **Print Button:**
   - Keyboard accessible (Tab + Enter)
   - Icon + text label ("Print")
   - ARIA label implicit from button text

3. **Screen Reader Support:**
   - Table headers announced for each column
   - Row numbers read in sequence
   - QR code `alt` attributes describe purpose

**Note:** Once printed, walk sheet relies on visual cues (circles, lines, table borders) for volunteers to fill in by hand.

---

## Troubleshooting

### Problem: QR Codes Not Appearing

**Symptoms:**
- Walk sheet loads but QR code section is empty
- Expected 1-3 QR codes but none visible

**Causes:**
1. No QR code URLs configured in Map Settings
2. QR API endpoint not responding
3. CORS issues blocking QR images

**Solutions:**

1. **Check Map Settings:**
   - Navigate to "Map" → "Settings"
   - Scroll to "Walk Sheet Configuration"
   - Verify QR Code URLs filled in:
     - `qrCode1Url`, `qrCode2Url`, `qrCode3Url`
   - At least one URL must be provided

2. **Test QR API endpoint:**
   ```bash
   curl http://localhost:4000/api/qr?text=https://example.com&size=100 --output test-qr.png
   ```
   - Should return PNG image
   - Open `test-qr.png` to verify QR code generated

3. **Check browser console:**
   - Open DevTools (F12)
   - Go to Network tab
   - Refresh walk sheet page
   - Look for `/api/qr?text=...` requests
   - Check status codes (should be 200)
   - If 404, QR API route not registered
   - If CORS error, check nginx CORS headers

4. **Verify API base URL:**
   - Check `.env` file: `VITE_API_URL=http://localhost:4000`
   - Restart admin dev server after changing `.env`

---

### Problem: Walk Sheet Doesn't Print Correctly

**Symptoms:**
- Print preview shows blank page
- Print preview shows partial content
- Table borders not visible when printed

**Causes:**
1. Browser print settings incorrect
2. Background graphics disabled
3. Print CSS not applying
4. Page margins too large

**Solutions:**

1. **Enable background graphics:**
   - In print dialog, check "Background graphics" option
   - This ensures table borders and support circles print

2. **Adjust page margins:**
   - In print dialog, set margins to "Default" or "Minimal"
   - Too large margins can cut off content

3. **Verify print CSS:**
   - View print preview (Ctrl+P or Cmd+P)
   - Check that only walk sheet visible (no sidebar, no header)
   - If other elements visible, print CSS not applying

4. **Check browser zoom:**
   - Reset zoom to 100% (Ctrl+0 or Cmd+0)
   - Print preview at wrong zoom can cause layout issues

5. **Try different browser:**
   - Chrome, Firefox, and Edge have different print engines
   - If one fails, try another

---

### Problem: Support Circles Too Small When Printed

**Symptoms:**
- Support level circles (1-4) and sign circles (R/L) are too small to fill in by hand
- Volunteers complain circles hard to mark

**Causes:**
1. Print scaling set to "Fit to page" (shrinks content)
2. Circle size optimized for screen, not print

**Solutions:**

1. **Check print scaling:**
   - In print dialog, set scale to "100%" (not "Fit to page")
   - "Fit to page" shrinks content to fit, making circles smaller

2. **Adjust circle size in code:**
   - Edit `WalkSheetPage.tsx`
   - Increase `.support-circle` dimensions:
     ```css
     .support-circle {
       width: 20px;  /* Was 16px */
       height: 20px; /* Was 16px */
       font-size: 11px; /* Was 9px */
     }
     ```
   - Save and refresh page
   - Print again to test

3. **Increase row height:**
   - More vertical space gives volunteers more room to mark:
     ```typescript
     <td style={{ height: 32 }}>&nbsp;</td> {/* Was 28px */}
     ```

---

### Problem: Footer Text Cut Off

**Symptoms:**
- Footer message not visible in print preview
- Footer appears on screen but missing when printed

**Causes:**
1. Page margins cutting off bottom content
2. Footer outside printable area
3. Content too tall for one page

**Causes:**
1. Footer outside printable area due to margins
2. Content too tall to fit on one page

**Solutions:**

1. **Reduce page margins:**
   - In print dialog, set margins to "Minimal" (0.25")
   - This gives more vertical space for content

2. **Reduce font sizes:**
   - Edit print CSS:
     ```css
     @media print {
       .walk-sheet-print { font-size: 10px !important; } /* Was 11px */
       .walk-sheet-print table { font-size: 8px !important; } /* Was 9px */
     }
     ```
   - Smaller fonts = more content fits on page

3. **Reduce number of rows:**
   - If footer consistently cut off, reduce rows from 12 to 10:
     ```typescript
     const rows = Array.from({ length: 10 }, (_, i) => i); // Was 12
     ```

4. **Remove footer (temporary):**
   - If footer not essential, remove from Map Settings:
     - Navigate to "Map" → "Settings"
     - Clear "Walk Sheet Footer" field
     - Save settings

---

### Problem: Title/Subtitle Not Appearing

**Symptoms:**
- Walk sheet header shows default "Walk Sheet" instead of custom title
- Subtitle missing entirely

**Causes:**
1. Map Settings not saved correctly
2. API not returning settings
3. Settings state null/undefined

**Solutions:**

1. **Verify Map Settings saved:**
   - Navigate to "Map" → "Settings"
   - Check "Walk Sheet Title" and "Walk Sheet Subtitle" fields
   - Re-enter values if blank
   - Click "Save" button
   - Success message should appear

2. **Check browser console:**
   - Open DevTools (F12)
   - Go to Console tab
   - Look for error messages
   - If "Failed to load settings", API request failed

3. **Check Network tab:**
   - Open DevTools (F12)
   - Go to Network tab
   - Refresh walk sheet page
   - Look for `GET /api/map/settings` request
   - Check Response tab for settings data:
     ```json
     {
       "walkSheetTitle": "...",
       "walkSheetSubtitle": "..."
     }
     ```
   - If fields null/missing, settings not saved in database

4. **Check database:**
   ```bash
   docker compose exec api npx prisma studio
   # Navigate to MapSettings table
   # Verify walkSheetTitle and walkSheetSubtitle columns populated
   ```

---

## Related Documentation

### Backend Documentation
- [Map Settings Module](../../backend/modules/map-settings.md) - MapSettings CRUD API
- [QR Routes](../../backend/modules/qr.md) - QR code generation endpoint

### Frontend Documentation
- [MapSettingsPage](map-settings-page.md) - Configure walk sheet title, QR codes, footer
- [CutExportPage](cut-export-page.md) - Printable cut location report (related printable page)

### Feature Documentation
- [Canvassing System](../../features/canvassing-system.md) - Complete volunteer canvassing workflow
- [Walk Sheet Workflow](../../features/walk-sheet-workflow.md) - Physical walk sheet → digital data entry

### API Documentation
- [GET /api/map/settings](../../api-reference/map-settings.md#get-apimapsettings) - Fetch map settings
- [GET /api/qr](../../api-reference/qr.md#get-apiqr) - Generate QR code PNG

### User Guides
- [Volunteer Guide](../../user-guides/volunteer-guide.md) - Using walk sheets during canvassing
- [Campaign Organizer Guide](../../user-guides/campaign-organizer-guide.md) - Walk sheet configuration and printing

### Deployment Documentation
- [QR Service Setup](../../deployment/qr-service-setup.md) - Mini QR Docker container
- [Printing Best Practices](../../deployment/printing-best-practices.md) - Print server configuration for campaign offices
