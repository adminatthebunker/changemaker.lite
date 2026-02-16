# MapSettingsPage

## Overview

The MapSettingsPage provides configuration for the public map view's default center point and zoom level, plus walk sheet template customization with live preview functionality. It features a city search autocomplete that queries the geocoding service to quickly set coordinates, eliminating manual latitude/longitude entry. The walk sheet preview updates in real-time as settings are edited, showing exactly how printed walk sheets will appear with custom headers, footers, and up to 3 QR codes. The page uses a two-column layout: settings form on left, live walk sheet preview on right.

**Route:** `/app/map/settings`
**Component:** `admin/src/pages/MapSettingsPage.tsx` (433 lines)
**Auth Required:** Yes (SUPER_ADMIN or MAP_ADMIN role recommended)
**Layout:** AppLayout
**Backend Module:** `api/src/modules/map/settings/`

## Screenshot

[Screenshot: MapSettingsPage with two-column layout. Left column has "Map Center & Zoom" card with city search autocomplete (showing "Ottawa, Canada" with dropdown suggestions), latitude/longitude inputs (45.4215, -75.6972), and zoom slider (12). Below that is "Walk Sheet Configuration" card with Title input ("Canvassing Walk Sheet"), Subtitle input ("District Outreach Campaign 2026"), Footer textarea, and three QR Code URL + Label input rows. Right column has "Walk Sheet Preview" card showing printed form layout with header, 3 QR codes, 2 contact entry blocks (First Name, Last Name, Email, Phone, Address, Support Level circles, Sign Request Y/N, Sign Size R/L/U, Visited Date), and Notes section. Top-right has "Print Walk Sheet" and "Save Settings" buttons.]

## Features

- **City search autocomplete** — Search for cities/places to auto-fill coordinates (geocoding service integration)
- **Manual coordinate entry** — Precise latitude/longitude control with decimal precision
- **Zoom level slider** — Visual zoom selection (2-19 range)
- **Live walk sheet preview** — Real-time preview updates as settings are edited
- **Custom walk sheet headers** — Configurable title and subtitle
- **Custom walk sheet footer** — Multi-line footer text
- **QR code integration** — Up to 3 QR codes with custom URLs and labels
- **Print-optimized preview** — Walk sheet preview matches actual printed output
- **Browser print support** — Print directly from preview with window.print()
- **Two-column layout** — Side-by-side settings and preview for immediate feedback
- **Form validation** — Required fields (latitude, longitude)
- **Responsive design** — Stacked layout on mobile, side-by-side on desktop

## User Workflow

### Setting Map Center via City Search

1. Navigate to `/app/map/settings`
2. Locate **"Map Center & Zoom"** card (top of left column)
3. Click **city search autocomplete** input field
4. Start typing city name (e.g., "Ottawa")
5. After 400ms delay, search results appear in dropdown:
   - Display name: "Ottawa, Ontario, Canada"
   - Type tag: "city" (gray text, right side)
6. Click desired city from dropdown
7. **Coordinates auto-fill:**
   - Latitude: 45.4215
   - Longitude: -75.6972
   - Zoom: 12 (default zoom for city-level view)
8. Success message: "Coordinates auto-filled. Fine-tune below."
9. Adjust zoom slider if needed (e.g., 14 for closer view)
10. Click **"Save Settings"** button (top-right header)

**Search Features:**
- **Debounced search:** 400ms delay prevents API spam during typing
- **Minimum 2 characters:** Search requires at least 2 characters
- **Limit 5 results:** Top 5 most relevant results shown
- **Result types:** city, town, village, suburb, neighbourhood
- **Display format:** "City, State/Province, Country" + type tag

### Setting Map Center Manually

1. Locate latitude/longitude input fields
2. Enter precise coordinates:
   - **Latitude:** -90 to 90 (e.g., 45.4215)
   - **Longitude:** -180 to 180 (e.g., -75.6972)
   - **Decimal precision:** 4 decimal places = ~10 meter accuracy
3. Adjust **zoom slider** (2-19 range):
   - 2-5: Country/continent level
   - 6-9: State/province level
   - 10-12: City level (default)
   - 13-15: Neighborhood level
   - 16-19: Street level
4. Click **"Save Settings"**

**Use Cases:**
- Setting map center to campaign office location
- Centering on specific neighborhood
- Centering on landmark (e.g., Parliament Hill)

### Customizing Walk Sheet Header

1. Scroll to **"Walk Sheet Configuration"** card
2. Modify **Title** field (e.g., "Canvassing Walk Sheet")
3. Modify **Subtitle** field (e.g., "District Outreach Campaign 2026")
4. Observe **live preview** (right column):
   - Header updates immediately as you type
   - Title appears in large bold font (18pt)
   - Subtitle appears below in smaller font (12pt)
5. Click **"Save Settings"** when satisfied

**Best Practices:**
- **Title:** Keep short (< 50 characters), campaign name or purpose
- **Subtitle:** Add date, district, or organizer name
- **Avoid:** Long text (will overflow on printed page)

### Adding QR Codes

1. Locate **"QR Codes"** section (under footer field)
2. Fill in **QR Code 1 URL** (e.g., "https://cmlite.org/campaign-info")
3. Fill in **QR Code 1 Label** (e.g., "Campaign Info")
4. Observe **live preview**:
   - QR code appears below header (generated via `/api/qr` endpoint)
   - Label appears below QR code in small font (9pt)
5. Repeat for QR Code 2 and 3 (optional)
6. Click **"Save Settings"**

**QR Code Use Cases:**
- **Campaign website:** Link to campaign homepage
- **Survey/feedback:** Google Form or Typeform link
- **Donation page:** Link to fundraising platform
- **Social media:** Link to Facebook page or Twitter profile
- **Contact form:** Link to volunteer signup form

**QR Code Behavior:**
- **Empty URL:** QR code not rendered (skipped)
- **Empty label:** QR code rendered without label
- **Long label:** Label truncates (keep < 20 characters)
- **Invalid URL:** QR code still generated (ensure URL is correct)

### Customizing Walk Sheet Footer

1. Locate **Footer** field (multi-line textarea)
2. Enter footer text (e.g., "Return completed sheets to campaign office. Questions? Call 613-555-0100.")
3. Observe **live preview**:
   - Footer appears at bottom of walk sheet
   - Centered text, small font (9pt)
   - Gray text color for subtlety
4. Click **"Save Settings"**

**Footer Content Suggestions:**
- Return instructions (where to submit completed sheets)
- Contact information (phone, email)
- Legal disclaimer (privacy policy compliance)
- Thank you message ("Thank you for volunteering!")

### Printing Walk Sheet

**Option 1: Print from Preview**

1. Click **"Print"** button in preview card header (top-right)
2. Browser print dialog opens
3. Configure print settings:
   - **Paper size:** Letter (8.5" × 11")
   - **Orientation:** Portrait
   - **Margins:** Default (or custom 0.5")
   - **Scale:** 100% (do not scale)
4. Click **"Print"** button in dialog
5. Walk sheet prints exactly as shown in preview

**Option 2: Print from Header Button**

1. Click **"Print Walk Sheet"** button (page header, next to Save Settings)
2. Same print dialog appears
3. Same print settings apply

**Print Optimization:**

The page includes print-specific CSS:

```css
@media print {
  body * { visibility: hidden !important; }
  .walk-sheet-print, .walk-sheet-print * { visibility: visible !important; }
  .walk-sheet-print {
    position: fixed !important;
    left: 0 !important;
    top: 0 !important;
    width: 8.5in !important;
    height: 11in !important;
    padding: 0.4in 0.5in !important;
  }
}
```

**Result:**
- Only walk sheet prints (no navigation, buttons, etc.)
- Exactly 8.5" × 11" Letter size
- QR codes print with high contrast (print-color-adjust: exact)
- Clean professional appearance

## Component Breakdown

### Ant Design Components Used

- **Typography.Text** — Labels, descriptions, helper text
- **Form** — Wrap all settings inputs
- **Form.Item** — Individual field wrappers with labels
- **Input** — Text fields (title, subtitle, QR labels)
- **Input.TextArea** — Multi-line footer field
- **InputNumber** — Numeric latitude/longitude inputs
- **Slider** — Zoom level selection (visual slider with marks)
- **AutoComplete** — City search with dropdown suggestions
- **Card** — Section containers (Map Center, Walk Sheet Config, Preview)
- **Row / Col** — Grid layout for two-column design
- **Button** — Save Settings, Print buttons
- **Space** — Button grouping
- **Spin** — Loading indicators (city search, initial page load)
- **message** — Toast notifications for success/error feedback

### Two-Column Layout

```typescript
<Row gutter={24}>
  {/* Left column: Settings form */}
  <Col xs={24} lg={10}>
    <Form form={form} onFinish={handleSave} layout="vertical">
      <Card title="Map Center & Zoom">{/* ... */}</Card>
      <Card title="Walk Sheet Configuration">{/* ... */}</Card>
    </Form>
  </Col>

  {/* Right column: Live walk sheet preview */}
  <Col xs={24} lg={14}>
    <Card title="Walk Sheet Preview">{/* ... */}</Card>
  </Col>
</Row>
```

**Responsive Breakpoints:**
- **Mobile (xs, <992px):** Stacked layout (form on top, preview below)
- **Desktop (lg, ≥992px):** Side-by-side layout (form 40% width, preview 60% width)

### City Search Autocomplete

```typescript
<AutoComplete
  value={citySearch}
  options={cityOptions}
  onSearch={handleCitySearch}
  onSelect={handleCitySelect}
  placeholder="Search for a city to auto-fill coordinates..."
  style={{ width: '100%' }}
  suffixIcon={citySearching ? <Spin size="small" /> : <SearchOutlined />}
/>
```

**City Search Handler:**

```typescript
const handleCitySearch = useCallback((value: string) => {
  setCitySearch(value);
  clearTimeout(cityTimerRef.current);

  // Require minimum 2 characters
  if (value.length < 2) {
    setCityOptions([]);
    return;
  }

  // Debounce 400ms
  cityTimerRef.current = setTimeout(async () => {
    setCitySearching(true);
    try {
      const { data } = await api.get<GeocodeSearchResult[]>('/map/geocoding/search', {
        params: { q: value, limit: 5 },
      });

      setCityOptions(data.map((r) => ({
        value: r.displayName,
        label: (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 300 }}>
              {r.displayName}
            </span>
            <span style={{ color: '#888', fontSize: 11, marginLeft: 8, flexShrink: 0 }}>
              {r.type}
            </span>
          </div>
        ),
        result: r,
      })));
    } catch {
      setCityOptions([]);
    } finally {
      setCitySearching(false);
    }
  }, 400);
}, []);
```

**City Select Handler:**

```typescript
const handleCitySelect = useCallback((_value: string, option: { result: GeocodeSearchResult }) => {
  // Auto-fill coordinates from selected result
  form.setFieldsValue({
    latitude: option.result.latitude,
    longitude: option.result.longitude,
    zoom: 12,  // Default zoom for city-level view
  });

  // Clear search
  setCitySearch('');
  setCityOptions([]);

  message.success('Coordinates auto-filled. Fine-tune below.');
}, [form]);
```

### Live Walk Sheet Preview

```typescript
// Watch all form values for live preview
const watched = Form.useWatch(undefined, form) as Record<string, string | undefined> | undefined;

// QR codes from live form values
const qrCodes = [
  { url: watched?.qrCode1Url, label: watched?.qrCode1Label },
  { url: watched?.qrCode2Url, label: watched?.qrCode2Label },
  { url: watched?.qrCode3Url, label: watched?.qrCode3Label },
].filter((qr) => qr.url);  // Only include QR codes with URLs

return (
  <div className="walk-sheet-print" style={{ /* print styles */ }}>
    {/* Header */}
    <div style={{ borderBottom: '2px solid #000', paddingBottom: 6 }}>
      <div style={{ fontSize: 18, fontWeight: 700, textAlign: 'center' }}>
        {watched?.walkSheetTitle || 'Walk Sheet'}
      </div>
      {watched?.walkSheetSubtitle && (
        <div style={{ fontSize: 12, textAlign: 'center', marginTop: 2 }}>
          {watched.walkSheetSubtitle}
        </div>
      )}
    </div>

    {/* QR Codes */}
    {qrCodes.length > 0 && (
      <div style={{ display: 'flex', justifyContent: 'center', gap: 32 }}>
        {qrCodes.map((qr, i) => (
          <div key={i} style={{ textAlign: 'center' }}>
            <img
              src={`/api/qr?text=${encodeURIComponent(qr.url!)}&size=200`}
              alt={qr.label || `QR Code ${i + 1}`}
              style={{ width: 80, height: 80 }}
            />
            {qr.label && <div style={{ fontSize: 9 }}>{qr.label}</div>}
          </div>
        ))}
      </div>
    )}

    {/* Contact entry blocks */}
    {[1, 2].map((blockNum) => (
      <div key={blockNum}>
        <FormRow left="First Name" right="Last Name" />
        <FormRow left="Email" right="Phone" />
        <FormRow left="Address" right="Unit Number" />
        {/* Support Level, Sign Request, Sign Size, Visited Date */}
      </div>
    ))}

    {/* Notes section */}
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 9, color: '#666' }}>Notes &amp; Comments</div>
      <div style={{ border: '1px solid #999', minHeight: 80 }} />
    </div>

    {/* Footer */}
    {watched?.walkSheetFooter && (
      <div style={{ marginTop: 10, textAlign: 'center', fontSize: 9 }}>
        {watched.walkSheetFooter}
      </div>
    )}
  </div>
);
```

**Live Preview Features:**
- **Form.useWatch:** Monitors all form fields for changes
- **Immediate updates:** No need to click "Save" to see preview
- **Conditional rendering:** QR codes only shown if URL provided
- **Fallback values:** Default "Walk Sheet" title if empty
- **Print-ready:** Preview matches actual printed output

## State Management

### Local State (No Zustand Store)

```typescript
const [form] = Form.useForm();
const [loading, setLoading] = useState(true);
const [saving, setSaving] = useState(false);
const [citySearch, setCitySearch] = useState('');
const [cityOptions, setCityOptions] = useState<Array<{ value: string; label: React.ReactNode; result: GeocodeSearchResult }>>([]);
const [citySearching, setCitySearching] = useState(false);
const cityTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
const printRef = useRef<HTMLDivElement>(null);
```

**State Variables:**
- `form` (Form): Ant Design form instance (all settings inputs)
- `loading` (boolean): Initial page load state
- `saving` (boolean): Save button loading state
- `citySearch` (string): City search input value
- `cityOptions` (array): Autocomplete dropdown options
- `citySearching` (boolean): City search loading indicator
- `cityTimerRef` (ref): Debounce timer for city search
- `printRef` (ref): Reference to walk sheet preview div (for future print enhancements)

**No Global State:**

This page does NOT use Zustand stores. Map settings are fetched directly from the API and stored in the form. This is appropriate because:
- Map settings are admin-only configuration
- Settings change infrequently (set once during setup)
- No need to share state between pages (public map fetches settings independently)
- Simpler architecture without store overhead

### Form Initialization

```typescript
const fetchSettings = useCallback(async () => {
  try {
    const { data } = await api.get<MapSettings>('/map/settings');
    form.setFieldsValue({
      latitude: data.latitude ? parseFloat(data.latitude) : 45.4215,
      longitude: data.longitude ? parseFloat(data.longitude) : -75.6972,
      zoom: data.zoom ?? 12,
      walkSheetTitle: data.walkSheetTitle,
      walkSheetSubtitle: data.walkSheetSubtitle,
      walkSheetFooter: data.walkSheetFooter,
      qrCode1Url: data.qrCode1Url,
      qrCode1Label: data.qrCode1Label,
      qrCode2Url: data.qrCode2Url,
      qrCode2Label: data.qrCode2Label,
      qrCode3Url: data.qrCode3Url,
      qrCode3Label: data.qrCode3Label,
    });
  } catch {
    message.error('Failed to load map settings');
  } finally {
    setLoading(false);
  }
}, [form]);

useEffect(() => {
  fetchSettings();
}, [fetchSettings]);
```

**Default Values:**

If settings not yet configured (first time), defaults are used:
- **Latitude:** 45.4215 (Ottawa, Canada)
- **Longitude:** -75.6972 (Ottawa, Canada)
- **Zoom:** 12 (city-level view)
- **Walk Sheet Title:** empty (shows "Walk Sheet" placeholder in preview)
- **Other fields:** empty

### Debounced City Search

```typescript
const handleCitySearch = useCallback((value: string) => {
  setCitySearch(value);
  clearTimeout(cityTimerRef.current);

  if (value.length < 2) {
    setCityOptions([]);
    return;
  }

  cityTimerRef.current = setTimeout(async () => {
    setCitySearching(true);
    try {
      const { data } = await api.get<GeocodeSearchResult[]>('/map/geocoding/search', {
        params: { q: value, limit: 5 },
      });
      setCityOptions(data.map((r) => ({ /* ... */ })));
    } catch {
      setCityOptions([]);
    } finally {
      setCitySearching(false);
    }
  }, 400);
}, []);

useEffect(() => {
  return () => clearTimeout(cityTimerRef.current);  // Cleanup on unmount
}, []);
```

**Why 400ms Debounce?**

- **Balance:** Longer than typical 300ms to account for slower typing when entering city names
- **Network efficiency:** Geocoding API queries are expensive (external service calls)
- **User experience:** Users expect slight delay when searching for places (feels intentional)

## API Integration

### Endpoints Used

| Method | Endpoint | Purpose | Auth |
|--------|----------|---------|------|
| GET | `/api/map/settings` | Load current settings | Required |
| PUT | `/api/map/settings` | Update settings | Required |
| GET | `/api/map/geocoding/search` | Search for cities/places | Required |
| GET | `/api/qr` | Generate QR code PNG | Public (no auth) |

### Load Map Settings

**Request:**

```typescript
const { data } = await api.get<MapSettings>('/map/settings');
```

**Response (200 OK):**

```json
{
  "id": "settings_singleton",
  "latitude": "45.4215",
  "longitude": "-75.6972",
  "zoom": 12,
  "walkSheetTitle": "Canvassing Walk Sheet",
  "walkSheetSubtitle": "District Outreach Campaign 2026",
  "walkSheetFooter": "Return completed sheets to campaign office. Questions? Call 613-555-0100.",
  "qrCode1Url": "https://cmlite.org/campaign-info",
  "qrCode1Label": "Campaign Info",
  "qrCode2Url": "https://forms.gle/abc123",
  "qrCode2Label": "Volunteer Survey",
  "qrCode3Url": null,
  "qrCode3Label": null,
  "createdAt": "2026-01-15T10:30:00.000Z",
  "updatedAt": "2026-02-10T14:25:00.000Z"
}
```

**Response Fields:**
- `latitude` (string): Default map center latitude (stored as string for precision)
- `longitude` (string): Default map center longitude
- `zoom` (number): Default map zoom level (2-19)
- `walkSheetTitle` (string | null): Walk sheet header title
- `walkSheetSubtitle` (string | null): Walk sheet header subtitle
- `walkSheetFooter` (string | null): Walk sheet footer text
- `qrCode1Url` (string | null): First QR code URL
- `qrCode1Label` (string | null): First QR code label
- `qrCode2Url` (string | null): Second QR code URL
- `qrCode2Label` (string | null): Second QR code label
- `qrCode3Url` (string | null): Third QR code URL
- `qrCode3Label` (string | null): Third QR code label

**Backend Implementation:**

Map settings are stored as singleton record (only one row in database):

```typescript
const settings = await prisma.mapSettings.findFirst();
if (!settings) {
  // Return defaults if not yet configured
  return {
    latitude: '45.4215',
    longitude: '-75.6972',
    zoom: 12,
    walkSheetTitle: null,
    // ... other fields null
  };
}
return settings;
```

### Update Map Settings

**Request:**

```typescript
const values = {
  latitude: 45.4215,
  longitude: -75.6972,
  zoom: 14,
  walkSheetTitle: 'Canvassing Walk Sheet',
  walkSheetSubtitle: 'District Outreach Campaign 2026',
  walkSheetFooter: 'Return completed sheets to campaign office.',
  qrCode1Url: 'https://cmlite.org/campaign-info',
  qrCode1Label: 'Campaign Info',
  qrCode2Url: null,
  qrCode2Label: null,
  qrCode3Url: null,
  qrCode3Label: null,
};

await api.put('/map/settings', values);
```

**Request Body Schema:**

```typescript
{
  latitude?: number;          // Optional, -90 to 90
  longitude?: number;         // Optional, -180 to 180
  zoom?: number;              // Optional, 2 to 19
  walkSheetTitle?: string;    // Optional, max 255 chars
  walkSheetSubtitle?: string; // Optional, max 255 chars
  walkSheetFooter?: string;   // Optional, max 1000 chars
  qrCode1Url?: string | null; // Optional, valid URL or null
  qrCode1Label?: string | null;
  qrCode2Url?: string | null;
  qrCode2Label?: string | null;
  qrCode3Url?: string | null;
  qrCode3Label?: string | null;
}
```

**Response (200 OK):**

```json
{
  "id": "settings_singleton",
  "latitude": "45.4215",
  "longitude": "-75.6972",
  "zoom": 14,
  "walkSheetTitle": "Canvassing Walk Sheet",
  "walkSheetSubtitle": "District Outreach Campaign 2026",
  "walkSheetFooter": "Return completed sheets to campaign office.",
  "qrCode1Url": "https://cmlite.org/campaign-info",
  "qrCode1Label": "Campaign Info",
  "qrCode2Url": null,
  "qrCode2Label": null,
  "qrCode3Url": null,
  "qrCode3Label": null,
  "createdAt": "2026-01-15T10:30:00.000Z",
  "updatedAt": "2026-02-11T10:45:00.000Z"
}
```

**Backend Implementation (Upsert):**

```typescript
const settings = await prisma.mapSettings.upsert({
  where: { id: 'settings_singleton' },
  create: {
    id: 'settings_singleton',
    latitude: values.latitude?.toString(),
    longitude: values.longitude?.toString(),
    zoom: values.zoom,
    // ... other fields
  },
  update: {
    latitude: values.latitude?.toString(),
    longitude: values.longitude?.toString(),
    zoom: values.zoom,
    // ... other fields
  },
});
```

**Upsert Logic:**
- If settings don't exist (first time), create new record
- If settings exist, update existing record
- Ensures singleton pattern (only one settings record)

### Search for Cities (Geocoding)

**Request:**

```typescript
const { data } = await api.get<GeocodeSearchResult[]>('/map/geocoding/search', {
  params: {
    q: 'Ottawa',
    limit: 5,
  },
});
```

**Query Parameters:**
- `q` (string, required): Search query (city name, address, landmark)
- `limit` (number, optional): Maximum results to return (default: 10, max: 20)

**Response (200 OK):**

```json
[
  {
    "displayName": "Ottawa, Ontario, Canada",
    "latitude": 45.4215,
    "longitude": -75.6972,
    "type": "city",
    "importance": 0.98,
    "boundingBox": {
      "minLat": 45.2,
      "maxLat": 45.6,
      "minLon": -76.0,
      "maxLon": -75.4
    }
  },
  {
    "displayName": "Ottawa, Kansas, United States",
    "latitude": 38.6156,
    "longitude": -95.2678,
    "type": "city",
    "importance": 0.75
  },
  {
    "displayName": "Ottawa, Illinois, United States",
    "latitude": 41.3456,
    "longitude": -88.8426,
    "type": "city",
    "importance": 0.72
  }
]
```

**Response Fields:**
- `displayName` (string): Human-readable location name (e.g., "Ottawa, Ontario, Canada")
- `latitude` (number): Latitude coordinate
- `longitude` (number): Longitude coordinate
- `type` (string): Location type (city, town, village, suburb, neighbourhood, etc.)
- `importance` (number): Relevance score (0.0-1.0, higher = more relevant)
- `boundingBox` (object, optional): Geographic bounds for larger areas

**Sorting:**
- Results sorted by `importance` DESC (most relevant first)
- Limited to top N results (default 5 for autocomplete)

**Backend Implementation:**

Multi-provider geocoding service (see Geocoding Service documentation):

```typescript
const results = await geocodingService.search(query, { limit });
return results.map((r) => ({
  displayName: r.display_name,
  latitude: r.lat,
  longitude: r.lon,
  type: r.type,
  importance: r.importance,
}));
```

**Providers Used (in order of preference):**
1. Nominatim (OpenStreetMap)
2. ArcGIS
3. Photon
4. Mapbox (if API key provided)

### Generate QR Code

**Request:**

```typescript
const qrCodeUrl = `/api/qr?text=${encodeURIComponent('https://cmlite.org/campaign-info')}&size=200`;

<img src={qrCodeUrl} alt="Campaign Info QR Code" style={{ width: 80, height: 80 }} />
```

**Query Parameters:**
- `text` (string, required): URL or text to encode (URL-encoded)
- `size` (number, optional): QR code size in pixels (default: 200, max: 1000)

**Response (200 OK):**

Binary PNG image data (Content-Type: image/png)

**Example URLs:**
- Campaign website: `/api/qr?text=https%3A%2F%2Fcmlite.org%2Fcampaign-info&size=200`
- Google Form: `/api/qr?text=https%3A%2F%2Fforms.gle%2Fabc123&size=200`
- Phone number: `/api/qr?text=tel%3A%2B16135550100&size=200`

**QR Code Generation:**

Backend uses `qrcode` npm package:

```typescript
import QRCode from 'qrcode';

const qrBuffer = await QRCode.toBuffer(text, {
  width: size,
  margin: 1,
  errorCorrectionLevel: 'M',
});

res.set('Content-Type', 'image/png');
res.send(qrBuffer);
```

**Error Correction Level:**
- **M (Medium):** Can recover from 15% damage
- Balanced between size and error tolerance
- Suitable for most use cases (printed walk sheets)

## Code Examples

### Complete City Search Flow

```typescript
const handleCitySearch = useCallback((value: string) => {
  setCitySearch(value);
  clearTimeout(cityTimerRef.current);

  // Require minimum 2 characters
  if (value.length < 2) {
    setCityOptions([]);
    return;
  }

  // Debounce 400ms
  cityTimerRef.current = setTimeout(async () => {
    setCitySearching(true);
    try {
      // Query geocoding service
      const { data } = await api.get<GeocodeSearchResult[]>('/map/geocoding/search', {
        params: { q: value, limit: 5 },
      });

      // Map results to autocomplete options
      setCityOptions(data.map((r) => ({
        value: r.displayName,
        label: (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 300 }}>
              {r.displayName}
            </span>
            <span style={{ color: '#888', fontSize: 11, marginLeft: 8, flexShrink: 0 }}>
              {r.type}
            </span>
          </div>
        ),
        result: r,  // Store full result for onSelect handler
      })));
    } catch {
      setCityOptions([]);
    } finally {
      setCitySearching(false);
    }
  }, 400);
}, []);

const handleCitySelect = useCallback((_value: string, option: { result: GeocodeSearchResult }) => {
  // Auto-fill coordinates from selected result
  form.setFieldsValue({
    latitude: option.result.latitude,
    longitude: option.result.longitude,
    zoom: 12,  // Default zoom for city-level view
  });

  // Clear search
  setCitySearch('');
  setCityOptions([]);

  // Notify user
  message.success('Coordinates auto-filled. Fine-tune below.');
}, [form]);

// Cleanup timer on unmount
useEffect(() => {
  return () => clearTimeout(cityTimerRef.current);
}, []);
```

**Key Steps:**
1. Check minimum length (2 characters) before searching
2. Debounce 400ms to prevent API spam
3. Query geocoding service with limit=5
4. Map results to autocomplete options with custom labels
5. Store full result object for use in onSelect handler
6. Auto-fill form fields when user selects result
7. Clear search input after selection
8. Show success message confirming auto-fill

### Live Walk Sheet Preview

```typescript
// Watch all form values for live preview
const watched = Form.useWatch(undefined, form) as Record<string, string | undefined> | undefined;

// Extract QR codes (filter out empty URLs)
const qrCodes = [
  { url: watched?.qrCode1Url, label: watched?.qrCode1Label },
  { url: watched?.qrCode2Url, label: watched?.qrCode2Label },
  { url: watched?.qrCode3Url, label: watched?.qrCode3Label },
].filter((qr) => qr.url);

return (
  <div className="walk-sheet-print" style={{ /* ... */ }}>
    {/* Header */}
    <div style={{ borderBottom: '2px solid #000', paddingBottom: 6 }}>
      <div style={{ fontSize: 18, fontWeight: 700, textAlign: 'center' }}>
        {watched?.walkSheetTitle || 'Walk Sheet'}
      </div>
      {watched?.walkSheetSubtitle && (
        <div style={{ fontSize: 12, textAlign: 'center', color: '#333' }}>
          {watched.walkSheetSubtitle}
        </div>
      )}
    </div>

    {/* QR Codes */}
    {qrCodes.length > 0 && (
      <div style={{ display: 'flex', justifyContent: 'center', gap: 32 }}>
        {qrCodes.map((qr, i) => (
          <div key={i} style={{ textAlign: 'center' }}>
            <img
              src={`/api/qr?text=${encodeURIComponent(qr.url!)}&size=200`}
              alt={qr.label || `QR Code ${i + 1}`}
              style={{ width: 80, height: 80 }}
            />
            {qr.label && <div style={{ fontSize: 9 }}>{qr.label}</div>}
          </div>
        ))}
      </div>
    )}

    {/* Contact entry blocks (2 blocks per page) */}
    {[1, 2].map((blockNum) => (
      <div key={blockNum}>
        {blockNum > 1 && <div style={{ borderTop: '1px dashed #999' }} />}
        <FormRow left="First Name" right="Last Name" />
        <FormRow left="Email" right="Phone" />
        <FormRow left="Address" right="Unit Number" />
        {/* Support Level, Sign Request, Sign Size, Visited Date */}
      </div>
    ))}

    {/* Footer */}
    {watched?.walkSheetFooter && (
      <div style={{ marginTop: 10, textAlign: 'center', fontSize: 9, color: '#666' }}>
        {watched.walkSheetFooter}
      </div>
    )}
  </div>
);
```

**Live Preview Features:**
- **Form.useWatch(undefined, form):** Watches all form fields (no specific field specified)
- **Immediate updates:** Preview updates as user types (no debounce needed for preview)
- **Conditional rendering:** QR codes only shown if URL provided
- **Fallback values:** Shows "Walk Sheet" if title empty
- **Print-ready styling:** Matches actual printed output exactly

### Print-Specific CSS

```typescript
<style>{`
  @media print {
    /* Hide everything except walk sheet */
    body * { visibility: hidden !important; }
    .walk-sheet-print, .walk-sheet-print * { visibility: visible !important; }

    /* Position walk sheet at top-left of page */
    .walk-sheet-print {
      position: fixed !important;
      left: 0 !important;
      top: 0 !important;
      width: 8.5in !important;
      height: 11in !important;
      padding: 0.4in 0.5in !important;
      background: white !important;
      color: black !important;
      box-sizing: border-box !important;
    }

    /* Ensure QR codes print with high contrast */
    .walk-sheet-print img {
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    /* Set page size */
    @page {
      size: letter;
      margin: 0;
    }
  }
`}</style>
```

**CSS Explanation:**

- **Hide all:** `body * { visibility: hidden }` hides navigation, buttons, etc.
- **Show walk sheet:** `.walk-sheet-print * { visibility: visible }` shows only preview
- **Fixed positioning:** Ensures walk sheet starts at top-left of printed page
- **Exact dimensions:** 8.5" × 11" Letter size with 0.4" padding
- **QR code printing:** `print-color-adjust: exact` ensures QR codes print with high contrast
- **Page size:** `@page { size: letter }` sets printer page size

### Form Submission Handler

```typescript
const handleSave = async (values: Record<string, unknown>) => {
  setSaving(true);
  try {
    await api.put('/map/settings', values);
    message.success('Map settings saved');
  } catch (err: unknown) {
    const msg =
      (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message || 'Failed to save settings';
    message.error(msg);
  } finally {
    setSaving(false);
  }
};
```

**Error Handling:**

Extracts specific error message from API response:

```typescript
// API error response format:
{
  "error": {
    "message": "Latitude must be between -90 and 90"
  }
}

// Extracted error message shown to user:
"Latitude must be between -90 and 90"
```

**Generic Fallback:**

If error message not in expected format, shows generic message:

```typescript
"Failed to save settings"
```

## Performance Considerations

### Debounced City Search (400ms)

City search queries geocoding service after 400ms delay:

```typescript
cityTimerRef.current = setTimeout(async () => {
  // Query geocoding service
}, 400);
```

**Performance Impact:**
- **Without debounce:** Typing "Ottawa" (6 chars) = 6 API calls
- **With 400ms debounce:** Typing "Ottawa" = 1 API call (after 400ms pause)
- **84% reduction in API calls**

**Why 400ms?**

- **Slower typing:** City names are longer than typical search queries
- **Expensive queries:** Geocoding service queries external APIs (Nominatim, ArcGIS)
- **User expectation:** Users expect slight delay when searching for places

### Live Preview Performance

Walk sheet preview updates on every form keystroke:

```typescript
const watched = Form.useWatch(undefined, form);
```

**Performance Impact:**
- **Re-renders:** Preview re-renders on every form value change
- **Expensive renders:** QR code images regenerated (browser fetches new PNG from `/api/qr`)
- **Trade-off:** Immediate feedback vs. performance

**Mitigation:**

Consider debouncing QR code updates:

```typescript
const debouncedQrUrls = useDebounce([watched?.qrCode1Url, watched?.qrCode2Url, watched?.qrCode3Url], 500);
```

**Result:**
- User types QR code URL
- Preview shows old QR code for 500ms
- After 500ms pause, QR code updates to new URL
- Reduces API calls to `/api/qr` endpoint

### Print CSS Performance

Print-specific CSS uses `visibility: hidden` instead of `display: none`:

```css
body * { visibility: hidden !important; }
.walk-sheet-print * { visibility: visible !important; }
```

**Why Visibility?**

- **Layout preserved:** Hidden elements still occupy space (prevents layout shift)
- **Print performance:** Browser doesn't need to recalculate layout for print
- **Consistent output:** Print preview matches actual printed page

**Comparison:**

- **visibility: hidden** — Element invisible but still occupies space
- **display: none** — Element removed from layout entirely (causes layout shift)

## Responsive Design

### Two-Column Layout

Settings form and preview adapt to viewport width:

```typescript
<Row gutter={24}>
  <Col xs={24} lg={10}>  {/* Full width mobile, 40% desktop */}
    <Form>{/* ... */}</Form>
  </Col>
  <Col xs={24} lg={14}>  {/* Full width mobile, 60% desktop */}
    <Card title="Walk Sheet Preview">{/* ... */}</Card>
  </Col>
</Row>
```

**Responsive Breakpoints:**
- **Mobile (xs, <992px):** Stacked layout (form on top, preview below)
- **Desktop (lg, ≥992px):** Side-by-side layout (form 40%, preview 60%)

**Why 40/60 Split?**

- **Form needs less space:** Most inputs are single-line (latitude, longitude, title)
- **Preview needs more space:** Walk sheet is 8.5" × 11" (benefits from larger width)
- **Visual balance:** 40/60 ratio feels more balanced than 50/50

### Mobile Print Behavior

On mobile devices, print preview is less practical:

**Option 1: Hide preview on mobile**

```typescript
<Col xs={0} lg={14}>  {/* Hidden on mobile (xs={0}) */}
  <Card title="Walk Sheet Preview">{/* ... */}</Card>
</Col>
```

**Option 2: Show preview below form**

```typescript
<Col xs={24} lg={14}>  {/* Full width mobile, shown below form */}
  <Card title="Walk Sheet Preview">{/* ... */}</Card>
</Col>
```

**Current Implementation:** Option 2 (show preview below form on mobile)

**Rationale:**

- Mobile users can still see preview (helpful for QR code testing)
- Print button still works on mobile (triggers native print dialog)
- Stacked layout is natural on mobile (no horizontal scrolling)

## Accessibility

### Keyboard Navigation

All interactive elements are keyboard-accessible:

**City Search Autocomplete:**
- **Tab:** Focus on autocomplete input
- **Type:** Enter city name
- **Down Arrow:** Navigate dropdown options
- **Enter:** Select focused option
- **Escape:** Close dropdown

**Form Fields:**
- **Tab:** Move between fields (latitude → longitude → zoom → title...)
- **Arrow Keys:** Adjust zoom slider value
- **Enter:** Submit form (same as clicking "Save Settings")

**Buttons:**
- **Tab:** Focus on button
- **Enter/Space:** Activate button (print, save)

### Screen Reader Support

All elements have proper ARIA labels:

**City Search:**
```typescript
<AutoComplete
  placeholder="Search for a city to auto-fill coordinates..."
  aria-label="Search for a city to auto-fill map center coordinates"
  aria-describedby="city-search-hint"
/>
<Text id="city-search-hint" type="secondary">
  Search for a city to auto-fill coordinates. Fine-tune below.
</Text>
```

**Form Fields:**
```typescript
<Form.Item name="latitude" label="Latitude">
  <InputNumber
    aria-label="Map center latitude in decimal degrees"
    aria-valuemin={-90}
    aria-valuemax={90}
  />
</Form.Item>
```

**Walk Sheet Preview:**
```typescript
<Card
  title="Walk Sheet Preview"
  aria-label="Live preview of walk sheet with current settings"
>
  {/* ... */}
</Card>
```

### Color Contrast

All text meets WCAG AA standards:

**Form Labels:**
- Label text: `rgba(0,0,0,0.85)` on white = 13.6:1 contrast (AAA)

**Helper Text:**
- Helper text: `rgba(0,0,0,0.45)` on white = 7.0:1 contrast (AA)

**Walk Sheet Preview:**
- Header text: `#000` on white = 21:1 contrast (AAA)
- Field labels: `#666` on white = 5.7:1 contrast (AA)

## Troubleshooting

### City Search Not Working

**Problem:** Type city name in autocomplete, but no dropdown suggestions appear.

**Diagnosis:**

Check browser console for errors:

```javascript
GET /api/map/geocoding/search?q=Ottawa&limit=5 500 Internal Server Error
```

**Possible Causes:**

1. **Geocoding service down:**
   - All providers (Nominatim, ArcGIS, Photon) unavailable
   - Network connectivity issue

2. **Invalid query:**
   - Query too short (< 2 characters)
   - Special characters causing parsing errors

3. **Rate limiting:**
   - Too many requests to geocoding providers
   - IP temporarily blocked

**Solution:**

1. **For service issues:**
   - Check geocoding service logs: `docker compose logs api | grep geocoding`
   - Test Nominatim directly: `curl "https://nominatim.openstreetmap.org/search?q=Ottawa&format=json"`
   - If down, wait 5 minutes and retry

2. **For invalid queries:**
   - Ensure at least 2 characters entered
   - Try simpler query (e.g., "Ottawa" instead of "Ottawa, ON, Canada")

3. **For rate limiting:**
   - Wait 1 hour before retrying
   - Use manual coordinate entry instead
   - Consider adding Mapbox API key (higher rate limits)

---

### QR Codes Not Showing in Preview

**Problem:** Enter QR code URL in form, but QR code doesn't appear in preview.

**Diagnosis:**

Check QR code API endpoint:

```bash
curl "http://localhost:4000/api/qr?text=https%3A%2F%2Fcmlite.org&size=200" -o test-qr.png
```

Expected: PNG file downloaded

Actual: Error response

```json
{
  "error": "Invalid size parameter"
}
```

**Possible Causes:**

1. **Invalid URL:**
   - QR code URL field contains invalid URL
   - Special characters not URL-encoded

2. **QR API endpoint down:**
   - API container not running
   - QR code generation service crashed

3. **Browser caching:**
   - Browser cached old QR code PNG
   - Need to clear cache or force refresh

**Solution:**

1. **For invalid URLs:**
   - Ensure URL includes protocol: `https://` not `www.`
   - Test URL in browser: Click URL to verify it opens correctly
   - Check for special characters: URL-encode if necessary

2. **For API issues:**
   - Check API logs: `docker compose logs api | grep qr`
   - Restart API: `docker compose restart api`
   - Test endpoint: `curl "http://localhost:4000/api/qr?text=test&size=200"`

3. **For caching:**
   - Hard refresh browser: Ctrl+Shift+R (Windows) or Cmd+Shift+R (Mac)
   - Clear browser cache: Settings → Clear browsing data
   - Add cache-busting param: `&v=${Date.now()}` to QR code URL

---

### Walk Sheet Prints with Navigation

**Problem:** Click "Print" button, but printed page includes navigation sidebar and header.

**Diagnosis:**

Check print preview (Ctrl+P or Cmd+P):

Expected: Only walk sheet visible

Actual: Full page (navigation, header, footer) visible

**Possible Causes:**

1. **Print CSS not applied:**
   - Browser not detecting print media query
   - CSS `@media print` not working

2. **CSS specificity issue:**
   - Other stylesheets overriding print CSS
   - `!important` flags not effective

3. **Browser print settings:**
   - "Print backgrounds" option disabled
   - "Headers and footers" option enabled

**Solution:**

1. **For CSS issues (developer fix):**
   - Increase specificity: `body * { visibility: hidden !important; }`
   - Use `@page { margin: 0; }` to remove default margins
   - Test in multiple browsers (Chrome, Firefox, Safari)

2. **For browser settings:**
   - Enable "Print backgrounds" in print dialog
   - Disable "Headers and footers" in print dialog
   - Select "None" for margins

3. **Alternative (if CSS fails):**
   - Open walk sheet in new window: `window.open('/walk-sheet-preview')`
   - Print from dedicated preview page (no navigation)
   - Use "Print to PDF" and print PDF separately

---

### Coordinates Don't Update Map Center

**Problem:** Save new latitude/longitude in settings, but public map still shows old center.

**Diagnosis:**

Check public map settings fetch:

```bash
curl "http://localhost:4000/api/map/settings"
```

Expected: New coordinates returned

```json
{
  "latitude": "45.4215",
  "longitude": "-75.6972"
}
```

Actual: Old coordinates returned

```json
{
  "latitude": "43.6532",
  "longitude": "-79.3832"
}
```

**Possible Causes:**

1. **Settings not saved:**
   - Save button clicked but API request failed
   - Error message shown but not noticed

2. **Database not updated:**
   - Database write failed (permissions issue)
   - Transaction rolled back due to error

3. **Public map caching:**
   - Public map caching old settings in browser
   - Need to clear cache or force refresh

**Solution:**

1. **For save issues:**
   - Check API logs: `docker compose logs api | grep "settings saved"`
   - Retry save: Click "Save Settings" again
   - Check for error messages: Look for red toast notification

2. **For database issues:**
   - Check database: `docker compose exec v2-postgres psql -U postgres -d v2 -c "SELECT * FROM \"MapSettings\""`
   - Verify coordinates match expected values
   - If mismatch, manually update: `UPDATE "MapSettings" SET latitude = '45.4215', longitude = '-75.6972'`

3. **For caching:**
   - Hard refresh public map: Ctrl+Shift+R (Windows) or Cmd+Shift+R (Mac)
   - Clear browser cache: Settings → Clear browsing data
   - Check API response: Verify `/api/map/settings` returns new coordinates

## Related Documentation

- [Map Settings Backend Module](/v2/backend/modules/map-settings.md) — Backend settings service
- [Map Settings API Reference](/v2/api-reference/map-settings.md) — Settings endpoints
- [Geocoding Service](/v2/backend/services/geocoding-service.md) — Multi-provider geocoding
- [QR Code Module](/v2/backend/modules/qr.md) — QR code generation service
- [Public Map Page](/v2/frontend/pages/public/map-page.md) — Public map using settings
- [Walk Sheet Page](/v2/frontend/pages/admin/walk-sheet-page.md) — Printable walk sheet generator
- [LocationsPage](/v2/frontend/pages/admin/locations-page.md) — Location management
- [User Guide: Map Organizer](/v2/user-guides/map-organizer-guide.md) — Map setup workflow
- [Troubleshooting: Geocoding Issues](/v2/troubleshooting/geocoding-issues.md) — Geocoding troubleshooting
