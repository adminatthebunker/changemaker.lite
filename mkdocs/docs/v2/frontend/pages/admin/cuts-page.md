# CutsPage

## Overview

The CutsPage provides administrative management of geographic polygon boundaries ("cuts") used to organize canvassing territories for volunteer door-knocking campaigns. It offers a dual-view interface: a table view for CRUD operations on cut metadata, and an interactive map view for drawing new polygons, editing existing boundaries, and visualizing all cuts simultaneously. The page integrates with the Location system and Shift system to enable territory-based volunteer assignments.

**Route:** `/app/map/cuts`
**Component:** `admin/src/pages/CutsPage.tsx` (561 lines)
**Auth Required:** Yes (SUPER_ADMIN or MAP_ADMIN role recommended)
**Layout:** AppLayout
**Backend Module:** `api/src/modules/map/cuts/`

## Screenshot

[Screenshot: CutsPage with large Segmented control at top showing "Table" (selected with TableOutlined icon) and "Map" (EnvironmentOutlined icon). Below in table view: search bar, "Create Cut" primary button, and "Import GeoJSON" secondary button aligned right. Table has columns: Name (sortable), Description, Color (colored circle preview), Location Count (number badge), Created At (date), Actions. Each row shows Edit, View Locations, Export GeoJSON, and Delete buttons. Pagination at bottom. When "Map" tab selected: full-screen Leaflet map with CutEditorMap component showing existing cuts as colored polygons, drawing controls in top-left corner, and "Save Cut" button when polygon drawing complete.]

## Features

- **Dual-view interface** — Segmented control to switch between table and map views
- **Cut CRUD operations** — Create, read, update, delete cut metadata (name, description, color)
- **Interactive polygon drawing** — Click vertices on map to draw custom boundaries
- **Cut visualization** — View all cuts as colored polygon overlays on map
- **GeoJSON import/export** — Import cuts from GeoJSON files, export to GeoJSON format
- **Location assignment** — Automatically assign locations within polygon boundaries
- **Color-coded polygons** — Each cut has customizable color for visual distinction
- **Location count badges** — See number of locations within each cut at a glance
- **Search and filter** — Search cuts by name or description (300ms debounce)
- **Sortable table** — Sort by name, location count, or creation date
- **Polygon editing** — Edit existing cut boundaries on map (drag vertices, add/remove points)
- **Validation** — Prevent self-intersecting polygons, ensure minimum 3 vertices
- **Responsive design** — Mobile-friendly table, full-screen map view
- **Pagination** — Configurable page size (10, 25, 50, 100 per page)

## User Workflow

### Creating a New Cut (Table View)

1. Navigate to `/app/map/cuts`
2. Ensure **"Table"** tab is selected (default)
3. Click **"Create Cut"** button (top right)
4. Modal appears: "Create Cut"
5. Fill in fields:
   - **Name:** (required) e.g., "Downtown Core"
   - **Description:** (optional) e.g., "High-density residential area with apartment buildings"
   - **Color:** (required) Click color picker to select polygon color (default: #3498db blue)
6. Click **"Create"** button
7. Success message: "Cut created successfully"
8. Modal closes, table refreshes to show new cut (with 0 locations initially)
9. New cut appears in table with selected color preview circle

### Drawing a Cut Polygon (Map View)

1. Click **"Map"** tab in Segmented control
2. Map view appears with CutEditorMap component
3. Existing cuts render as colored polygon overlays
4. Click **"Draw New Cut"** button (top-left map controls)
5. Drawing mode activates:
   - Cursor changes to crosshair
   - Instructional text: "Click to place vertices. Double-click or click first vertex to close polygon."
6. Click map to place first vertex (blue circle marker appears)
7. Click again to place second vertex (line drawn between vertices)
8. Continue clicking to place vertices (polygon outline forms)
9. Close polygon by:
   - **Double-clicking** final vertex, OR
   - **Clicking first vertex** again (close detection radius: 10 pixels)
10. Polygon closes automatically, fills with semi-transparent color
11. Modal appears: "Save Cut"
12. Fill in fields:
    - **Name:** (required) e.g., "Riverside District"
    - **Description:** (optional) e.g., "Area bounded by river and highway"
    - **Color:** (required, pre-filled with default blue)
13. Click **"Save"** button
14. Backend calculates locations within polygon (point-in-polygon algorithm)
15. Success message: "Cut created successfully with 47 locations"
16. Polygon remains on map, now saved to database
17. Switch to "Table" tab to see new cut with location count: 47

### Editing a Cut

1. In **Table** view, locate cut to edit
2. Click **"Edit"** button in Actions column
3. Modal appears: "Edit Cut"
4. Modify fields:
   - **Name:** Update cut name
   - **Description:** Update or add description
   - **Color:** Change polygon color (affects map visualization)
5. Click **"Save"** button
6. Success message: "Cut updated successfully"
7. Table refreshes to show updated values
8. Color preview circle updates to new color

**Note:** Editing cut metadata does NOT modify polygon boundary. To change boundary, must delete cut and redraw.

### Importing Cuts from GeoJSON

1. In **Table** view, click **"Import GeoJSON"** button (top right, next to Create Cut)
2. File picker opens
3. Select GeoJSON file from local filesystem (e.g., `cuts-export-2026-01-15.geojson`)
4. File uploads to backend
5. Backend parses GeoJSON:
   - Validates FeatureCollection format
   - Extracts polygons from features
   - Creates Cut records with properties (name, description, color)
   - Calculates locations within each polygon
6. Success message: "Imported 5 cuts with 234 total locations"
7. Table refreshes to show imported cuts
8. Switch to Map view to see imported polygons

**GeoJSON Format Expected:**

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [-75.69602, 45.42153],
            [-75.69102, 45.42153],
            [-75.69102, 45.41653],
            [-75.69602, 45.41653],
            [-75.69602, 45.42153]
          ]
        ]
      },
      "properties": {
        "name": "Downtown Core",
        "description": "High-density residential area",
        "color": "#3498db"
      }
    }
  ]
}
```

### Exporting a Cut to GeoJSON

1. In **Table** view, locate cut to export
2. Click **"Export GeoJSON"** button in Actions column
3. Backend generates GeoJSON with:
   - Polygon geometry (coordinates array)
   - Cut properties (name, description, color)
   - Location count metadata
4. Browser downloads file: `cut-{name}-{id}.geojson`
5. File can be opened in GIS software (QGIS, ArcGIS) or re-imported later

**Example Export:**

```json
{
  "type": "Feature",
  "geometry": {
    "type": "Polygon",
    "coordinates": [
      [
        [-75.69602, 45.42153],
        [-75.69102, 45.42153],
        [-75.69102, 45.41653],
        [-75.69602, 45.41653],
        [-75.69602, 45.42153]
      ]
    ]
  },
  "properties": {
    "id": "cut_abc123",
    "name": "Downtown Core",
    "description": "High-density residential area",
    "color": "#3498db",
    "locationCount": 47,
    "createdAt": "2026-01-15T10:30:00.000Z"
  }
}
```

### Viewing Locations in a Cut

1. In **Table** view, locate cut
2. Note location count badge (e.g., "47 locations")
3. Click **"View Locations"** button in Actions column
4. Navigates to `/app/map/locations?cutId={cutId}`
5. LocationsPage opens with cut filter pre-applied
6. Table shows only locations within that cut's polygon
7. Can edit locations, view on map, or export to CSV

### Deleting a Cut

1. In **Table** view, locate cut to delete
2. Click **"Delete"** button in Actions column (red text)
3. Confirmation modal appears: "Are you sure you want to delete the cut 'Downtown Core'? This will unassign all locations from this cut but will not delete the locations themselves."
4. Click **"Delete"** to confirm (or **"Cancel"** to abort)
5. Backend:
   - Deletes Cut record from database
   - Sets `cutId = null` on all Location records within polygon (unassigns)
   - Deletes associated Shift records (shifts are cut-specific)
6. Success message: "Cut deleted successfully. 47 locations unassigned."
7. Table refreshes, deleted cut removed
8. Switch to Map view: polygon no longer visible

### Searching Cuts

1. Locate **search bar** at top of Table view (below Segmented control)
2. Start typing search query (e.g., "Downtown")
3. Search automatically triggers after 300ms pause (debounce)
4. Table filters to show matching cuts
5. Matches on: cut name, description
6. Clear search by clicking X icon or deleting text

### Sorting the Table

1. Identify sortable columns (Name, Location Count, Created At)
2. Click **Name** column header to sort alphabetically (A→Z)
3. Click again to reverse sort (Z→A)
4. Click **Location Count** to sort by number of locations (ascending)
5. Click again to reverse sort (descending, highest first)
6. Click **Created At** to sort by creation date (newest first)
7. Can combine with search filter (sorted results only)

## Component Breakdown

### Ant Design Components Used

- **Typography.Title** — Page heading ("Cuts")
- **Typography.Text** — Labels, descriptions, empty state text
- **Segmented** — Tab control for table/map view switching (large button style)
- **Space** — Button grouping (Create, Import)
- **Button** — Primary actions (Create, Import, Draw), row actions (Edit, View, Export, Delete)
- **Input.Search** — Cut search field with debounce
- **Table** — Main data table with sortable columns, pagination
- **Tag** — Location count badges
- **Modal** — Create/edit cut form, confirmation dialogs
- **Form** — Cut metadata form (name, description, color)
- **Form.Item** — Form field wrapper with validation
- **Input** — Text fields (name, description)
- **Input.TextArea** — Description field (multi-line)
- **ColorPicker** — Cut color selection
- **Upload** — GeoJSON file upload
- **message** — Toast notifications for success/error feedback
- **Empty** — Empty state when no cuts exist

### Map Components (Custom)

- **CutEditorMap** — Specialized Leaflet map wrapper for cut drawing/editing
  - Renders existing cuts as polygon overlays
  - Provides drawing mode for new polygons
  - Handles vertex placement, line drawing, polygon closing
  - Validates polygon geometry (minimum 3 vertices, no self-intersections)
  - Provides save callback after polygon closes

- **CutOverlays** — Component for rendering cut polygons on map
  - Renders Leaflet Polygon layers for each cut
  - Applies cut color to fill and stroke
  - Adds tooltip on hover (cut name + location count)
  - Handles click events for cut selection

### Segmented Tab Control

```typescript
<Segmented
  value={activeTab}
  onChange={(val) => setActiveTab(val as string)}
  options={[
    {
      value: 'table',
      label: 'Table',
      icon: <TableOutlined />,
    },
    {
      value: 'map',
      label: 'Map',
      icon: <EnvironmentOutlined />,
    },
  ]}
  size="large"
  block
  style={{ marginBottom: 16 }}
/>
```

**Segmented Control Features:**
- **Large size:** Prominent button-style tabs
- **Block layout:** Full-width tabs (50% each)
- **Icons:** Visual indicators (TableOutlined, EnvironmentOutlined)
- **Value state:** Controlled component with activeTab state
- **Smooth transition:** Instant view switching (no loading)

### Table Structure

```typescript
const columns: ColumnsType<Cut> = [
  {
    title: 'Name',
    dataIndex: 'name',
    key: 'name',
    sorter: (a, b) => a.name.localeCompare(b.name),
    width: 200,
  },
  {
    title: 'Description',
    dataIndex: 'description',
    key: 'description',
    width: 300,
    ellipsis: true,
    render: (text: string | null) => text || <Text type="secondary">—</Text>,
  },
  {
    title: 'Color',
    dataIndex: 'color',
    key: 'color',
    width: 80,
    render: (color: string) => (
      <div
        style={{
          width: 24,
          height: 24,
          borderRadius: '50%',
          backgroundColor: color,
          border: '2px solid rgba(0,0,0,0.1)',
        }}
      />
    ),
  },
  {
    title: 'Location Count',
    dataIndex: 'locationCount',
    key: 'locationCount',
    width: 150,
    sorter: (a, b) => (a.locationCount || 0) - (b.locationCount || 0),
    render: (count: number) => (
      <Tag color={count > 0 ? 'blue' : 'default'}>{count} locations</Tag>
    ),
  },
  {
    title: 'Created At',
    dataIndex: 'createdAt',
    key: 'createdAt',
    width: 180,
    sorter: (a, b) => dayjs(a.createdAt).unix() - dayjs(b.createdAt).unix(),
    render: (date: string) => dayjs(date).format('MMM D, YYYY h:mm A'),
  },
  {
    title: 'Actions',
    key: 'actions',
    width: 300,
    fixed: 'right',
    render: (_: unknown, record: Cut) => (
      <Space size="small" wrap>
        <Button size="small" type="link" icon={<EditOutlined />} onClick={() => handleEdit(record)}>
          Edit
        </Button>
        <Button
          size="small"
          type="link"
          icon={<EnvironmentOutlined />}
          onClick={() => handleViewLocations(record)}
        >
          View Locations
        </Button>
        <Button
          size="small"
          type="link"
          icon={<DownloadOutlined />}
          onClick={() => handleExportGeoJSON(record)}
        >
          Export GeoJSON
        </Button>
        <Button
          size="small"
          type="link"
          danger
          icon={<DeleteOutlined />}
          onClick={() => handleDeleteConfirm(record)}
        >
          Delete
        </Button>
      </Space>
    ),
  },
];
```

**Column Features:**
- **Name**: Primary identifier, sortable, 200px width
- **Description**: Optional text, ellipsis for overflow, nullable (shows "—" if null)
- **Color**: Visual circle preview (24px diameter, rounded, bordered), 80px width
- **Location Count**: Number of locations within polygon, color-coded tag (blue if > 0, gray if 0), sortable
- **Created At**: Formatted timestamp (e.g., "Jan 15, 2026 10:30 AM"), sortable
- **Actions**: 4 buttons (Edit, View Locations, Export, Delete), 300px width, fixed right

## State Management

### Local State (No Zustand Store)

```typescript
// View state
const [activeTab, setActiveTab] = useState<string>('table');

// Data state
const [cuts, setCuts] = useState<Cut[]>([]);
const [loading, setLoading] = useState(false);

// Filter state
const [search, setSearch] = useState('');

// Pagination state
const [pagination, setPagination] = useState({
  current: 1,
  pageSize: 10,
  total: 0,
});

// Modal state
const [createModalOpen, setCreateModalOpen] = useState(false);
const [editModalOpen, setEditModalOpen] = useState(false);
const [selectedCut, setSelectedCut] = useState<Cut | null>(null);

// Import state
const [importing, setImporting] = useState(false);

// Debounce timer
const searchTimerRef = useRef<NodeJS.Timeout | null>(null);
```

**No Global State:**

This page does NOT use Zustand stores. Cut data is fetched directly from the API on mount and after mutations. This is appropriate because:
- Cut data is admin-only (not needed globally)
- Data changes infrequently (only on manual create/edit/delete)
- No need to share state between pages (LocationsPage fetches cuts independently)
- Simpler architecture without store overhead

### Debounced Search Pattern

```typescript
const handleSearch = (value: string) => {
  // Clear existing timer
  if (searchTimerRef.current) {
    clearTimeout(searchTimerRef.current);
  }

  // Set new timer
  searchTimerRef.current = setTimeout(() => {
    setSearch(value);
    setPagination((prev) => ({ ...prev, current: 1 })); // Reset to page 1
  }, 300);
};

// Cleanup on unmount
useEffect(() => {
  return () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
  };
}, []);
```

**Why 300ms Debounce?**

- **Performance:** Prevents API call on every keystroke
- **User Experience:** Long enough to avoid lag, short enough to feel responsive
- **API Load:** Reduces backend database queries
- **Reset pagination:** Search resets to page 1 (user expects to see first results)

### useCallback Optimization

```typescript
const loadCuts = useCallback(async () => {
  setLoading(true);
  try {
    const params: Record<string, unknown> = {
      page: pagination.current,
      limit: pagination.pageSize,
    };

    if (search) params.search = search;

    const { data } = await api.get<{
      data: Cut[];
      pagination: { total: number };
    }>('/cuts', { params });

    setCuts(data.data);
    setPagination((prev) => ({
      ...prev,
      total: data.pagination.total,
    }));
  } catch (error) {
    message.error('Failed to load cuts');
  } finally {
    setLoading(false);
  }
}, [pagination.current, pagination.pageSize, search]);

useEffect(() => {
  if (activeTab === 'table') {
    loadCuts();
  }
}, [activeTab, loadCuts]);
```

**Conditional Loading:**

Cuts only load when **Table** tab is active. Map view uses separate data fetching in CutEditorMap component.

## API Integration

### Endpoints Used

| Method | Endpoint | Purpose | Auth |
|--------|----------|---------|------|
| GET | `/api/cuts` | List cuts (paginated, filtered) | Required |
| GET | `/api/cuts/:id` | Get single cut with geometry | Required |
| POST | `/api/cuts` | Create new cut | Required |
| PUT | `/api/cuts/:id` | Update cut metadata | Required |
| DELETE | `/api/cuts/:id` | Delete cut | Required |
| POST | `/api/cuts/import` | Import cuts from GeoJSON | Required |
| GET | `/api/cuts/:id/export` | Export cut to GeoJSON | Required |

### Load Cuts (Paginated with Search)

**Request:**

```typescript
const params: Record<string, unknown> = {
  page: 1,
  limit: 10,
  search: 'Downtown',  // Optional: search query
};

const { data } = await api.get<{
  data: Cut[];
  pagination: { total: number; page: number; limit: number };
}>('/cuts', { params });
```

**Query Parameters:**
- `page` (number, required): Page number (1-indexed)
- `limit` (number, required): Items per page (10, 25, 50, or 100)
- `search` (string, optional): Search query (matches name, description)

**Response (200 OK):**

```json
{
  "data": [
    {
      "id": "cut_abc123",
      "name": "Downtown Core",
      "description": "High-density residential area with apartment buildings",
      "color": "#3498db",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [-75.69602, 45.42153],
            [-75.69102, 45.42153],
            [-75.69102, 45.41653],
            [-75.69602, 45.41653],
            [-75.69602, 45.42153]
          ]
        ]
      },
      "locationCount": 47,
      "createdAt": "2026-01-15T10:30:00.000Z",
      "updatedAt": "2026-01-15T10:30:00.000Z"
    },
    {
      "id": "cut_def456",
      "name": "Riverside District",
      "description": null,
      "color": "#e74c3c",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [-75.70602, 45.43153],
            [-75.70102, 45.43153],
            [-75.70102, 45.42653],
            [-75.70602, 45.42653],
            [-75.70602, 45.43153]
          ]
        ]
      },
      "locationCount": 32,
      "createdAt": "2026-01-16T14:20:00.000Z",
      "updatedAt": "2026-01-16T14:20:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 12
  }
}
```

**Response Fields:**

- `id` (string): Unique cut identifier (prefixed with "cut_")
- `name` (string): Cut name
- `description` (string | null): Optional description
- `color` (string): Hex color code (e.g., "#3498db")
- `geometry` (GeoJSON Polygon): Polygon boundary (GeoJSON format)
- `locationCount` (number): Number of locations within polygon (calculated field, not stored)
- `createdAt` (ISO 8601): Creation timestamp
- `updatedAt` (ISO 8601): Last update timestamp

### Create Cut

**Request:**

```typescript
const cutData = {
  name: 'Downtown Core',
  description: 'High-density residential area',
  color: '#3498db',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-75.69602, 45.42153],
        [-75.69102, 45.42153],
        [-75.69102, 45.41653],
        [-75.69602, 45.41653],
        [-75.69602, 45.42153]  // Closed polygon (first point = last point)
      ]
    ]
  }
};

const { data } = await api.post<{
  message: string;
  cut: Cut;
  locationCount: number;
}>('/cuts', cutData);
```

**Request Body Schema:**

```typescript
{
  name: string;           // Required, min 1 char, max 255 chars
  description?: string;   // Optional, max 1000 chars
  color: string;          // Required, hex color code (e.g., "#3498db")
  geometry: {             // Required, GeoJSON Polygon
    type: 'Polygon';
    coordinates: number[][][];  // [[[lng, lat], [lng, lat], ...]]
  };
}
```

**Validation Rules:**

- **Name**: Required, 1-255 characters
- **Description**: Optional, max 1000 characters
- **Color**: Required, must be valid hex color (#RRGGBB format)
- **Geometry**: Required, must be valid GeoJSON Polygon
  - Minimum 3 vertices (4 coordinates including closing point)
  - Closing point must match first point (polygon must be closed)
  - No self-intersections (validated by backend)
  - Coordinates in [longitude, latitude] order (GeoJSON standard)

**Response (201 Created):**

```json
{
  "message": "Cut created successfully with 47 locations",
  "cut": {
    "id": "cut_abc123",
    "name": "Downtown Core",
    "description": "High-density residential area",
    "color": "#3498db",
    "geometry": {
      "type": "Polygon",
      "coordinates": [[[...]]
    },
    "locationCount": 47,
    "createdAt": "2026-01-15T10:30:00.000Z",
    "updatedAt": "2026-01-15T10:30:00.000Z"
  },
  "locationCount": 47
}
```

**Backend Workflow:**

```typescript
// 1. Validate polygon geometry
const isValidPolygon = validatePolygonGeometry(geometry);
if (!isValidPolygon) {
  throw new Error('Invalid polygon geometry (self-intersecting or unclosed)');
}

// 2. Create Cut record
const cut = await prisma.cut.create({
  data: {
    name,
    description,
    color,
    geometry: geometry as unknown as Prisma.InputJsonValue,
  },
});

// 3. Find locations within polygon (point-in-polygon algorithm)
const allLocations = await prisma.location.findMany({
  where: { deletedAt: null },
});

const locationsInCut = allLocations.filter((location) => {
  if (!location.latitude || !location.longitude) return false;
  return isPointInPolygon(
    [location.longitude, location.latitude],
    geometry.coordinates[0]
  );
});

// 4. Assign locations to cut
await prisma.location.updateMany({
  where: {
    id: { in: locationsInCut.map((l) => l.id) },
  },
  data: { cutId: cut.id },
});

// 5. Return cut with location count
return {
  message: `Cut created successfully with ${locationsInCut.length} locations`,
  cut,
  locationCount: locationsInCut.length,
};
```

### Update Cut Metadata

**Request:**

```typescript
const cutId = 'cut_abc123';
const updates = {
  name: 'Downtown Core (Updated)',
  description: 'Updated description',
  color: '#2ecc71',  // New color
};

const { data } = await api.put<Cut>(`/cuts/${cutId}`, updates);
```

**Request Body Schema:**

```typescript
{
  name?: string;           // Optional, min 1 char, max 255 chars
  description?: string;    // Optional, max 1000 chars
  color?: string;          // Optional, hex color code
  // Note: geometry cannot be updated (must delete and recreate)
}
```

**Response (200 OK):**

```json
{
  "id": "cut_abc123",
  "name": "Downtown Core (Updated)",
  "description": "Updated description",
  "color": "#2ecc71",
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[...]]]
  },
  "locationCount": 47,
  "createdAt": "2026-01-15T10:30:00.000Z",
  "updatedAt": "2026-01-15T12:45:00.000Z"
}
```

**Important:** Updating cut metadata does NOT recalculate locations within polygon. Geometry cannot be updated via this endpoint (must delete cut and create new one with new geometry).

### Delete Cut

**Request:**

```typescript
const cutId = 'cut_abc123';
await api.delete(`/cuts/${cutId}`);
```

**URL Parameter:**
- `id` (string): Cut ID to delete

**Response (200 OK):**

```json
{
  "message": "Cut deleted successfully",
  "unassignedLocations": 47
}
```

**Response Fields:**
- `message` (string): Confirmation message
- `unassignedLocations` (number): Number of locations that were unassigned from cut

**Backend Workflow:**

```typescript
// 1. Delete Cut record
await prisma.cut.delete({
  where: { id: cutId },
});

// 2. Unassign locations (set cutId = null)
const unassignedCount = await prisma.location.updateMany({
  where: { cutId },
  data: { cutId: null },
});

// 3. Delete associated shifts (cascade delete)
await prisma.shift.deleteMany({
  where: { cutId },
});

return {
  message: 'Cut deleted successfully',
  unassignedLocations: unassignedCount.count,
};
```

**Cascade Effects:**
- **Locations**: Unassigned (cutId set to null), NOT deleted
- **Shifts**: Deleted (shifts are cut-specific, meaningless without cut)
- **Canvass Sessions**: Closed/abandoned (sessions reference cutId)

### Import Cuts from GeoJSON

**Request:**

```typescript
const formData = new FormData();
formData.append('file', geoJsonFile);  // File object from <input type="file">

const { data } = await api.post<{
  message: string;
  importedCuts: number;
  totalLocations: number;
}>('/cuts/import', formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
});
```

**Request Body:**
- `file` (File): GeoJSON file (FeatureCollection with Polygon features)

**Expected GeoJSON Format:**

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [-75.69602, 45.42153],
            [-75.69102, 45.42153],
            [-75.69102, 45.41653],
            [-75.69602, 45.41653],
            [-75.69602, 45.42153]
          ]
        ]
      },
      "properties": {
        "name": "Downtown Core",
        "description": "High-density residential area",
        "color": "#3498db"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Polygon",
        "coordinates": [[...]]
      },
      "properties": {
        "name": "Riverside District",
        "description": null,
        "color": "#e74c3c"
      }
    }
  ]
}
```

**Response (200 OK):**

```json
{
  "message": "Imported 2 cuts with 79 total locations",
  "importedCuts": 2,
  "totalLocations": 79,
  "details": [
    {
      "cutId": "cut_abc123",
      "name": "Downtown Core",
      "locationCount": 47
    },
    {
      "cutId": "cut_def456",
      "name": "Riverside District",
      "locationCount": 32
    }
  ]
}
```

**Error Response (400 Bad Request) - Invalid GeoJSON:**

```json
{
  "error": "Validation Error",
  "message": "Invalid GeoJSON format. Expected FeatureCollection with Polygon features."
}
```

**Backend Workflow:**

```typescript
// 1. Parse GeoJSON file
const geoJson = JSON.parse(fileContent);
if (geoJson.type !== 'FeatureCollection') {
  throw new Error('Expected GeoJSON FeatureCollection');
}

// 2. Validate features
const polygonFeatures = geoJson.features.filter(
  (f) => f.geometry.type === 'Polygon'
);
if (polygonFeatures.length === 0) {
  throw new Error('No Polygon features found in GeoJSON');
}

// 3. Import each feature as a Cut
const importResults = [];
for (const feature of polygonFeatures) {
  const cut = await prisma.cut.create({
    data: {
      name: feature.properties.name || 'Untitled Cut',
      description: feature.properties.description || null,
      color: feature.properties.color || '#3498db',
      geometry: feature.geometry as unknown as Prisma.InputJsonValue,
    },
  });

  // 4. Assign locations to cut
  const locationCount = await assignLocationsToCut(cut.id, feature.geometry);

  importResults.push({
    cutId: cut.id,
    name: cut.name,
    locationCount,
  });
}

// 5. Return summary
return {
  message: `Imported ${importResults.length} cuts with ${totalLocations} total locations`,
  importedCuts: importResults.length,
  totalLocations,
  details: importResults,
};
```

### Export Cut to GeoJSON

**Request:**

```typescript
const cutId = 'cut_abc123';
const { data } = await api.get<GeoJSON.Feature>(`/cuts/${cutId}/export`);

// Convert to JSON string and download
const blob = new Blob([JSON.stringify(data, null, 2)], {
  type: 'application/geo+json',
});
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = `cut-${data.properties.name}-${cutId}.geojson`;
a.click();
URL.revokeObjectURL(url);
```

**Response (200 OK):**

```json
{
  "type": "Feature",
  "geometry": {
    "type": "Polygon",
    "coordinates": [
      [
        [-75.69602, 45.42153],
        [-75.69102, 45.42153],
        [-75.69102, 45.41653],
        [-75.69602, 45.41653],
        [-75.69602, 45.42153]
      ]
    ]
  },
  "properties": {
    "id": "cut_abc123",
    "name": "Downtown Core",
    "description": "High-density residential area",
    "color": "#3498db",
    "locationCount": 47,
    "createdAt": "2026-01-15T10:30:00.000Z",
    "updatedAt": "2026-01-15T10:30:00.000Z"
  }
}
```

**GeoJSON Feature Structure:**
- `type`: "Feature" (GeoJSON standard)
- `geometry`: Polygon geometry with coordinates
- `properties`: Cut metadata including location count, timestamps

## Code Examples

### Complete Cut Creation Flow (Map View)

```typescript
const handleSaveCut = async (polygon: LatLng[], formValues: { name: string; description?: string; color: string }) => {
  try {
    // 1. Convert Leaflet LatLng array to GeoJSON coordinates
    const coordinates = polygon.map((point) => [point.lng, point.lat]);

    // 2. Close polygon (first point = last point)
    if (
      coordinates[0][0] !== coordinates[coordinates.length - 1][0] ||
      coordinates[0][1] !== coordinates[coordinates.length - 1][1]
    ) {
      coordinates.push(coordinates[0]);
    }

    // 3. Create GeoJSON geometry
    const geometry: GeoJSON.Polygon = {
      type: 'Polygon',
      coordinates: [coordinates],
    };

    // 4. Validate polygon (minimum 3 vertices)
    if (coordinates.length < 4) {  // 4 including closing point
      message.error('Polygon must have at least 3 vertices');
      return;
    }

    // 5. Create cut via API
    const { data } = await api.post<{
      message: string;
      cut: Cut;
      locationCount: number;
    }>('/cuts', {
      name: formValues.name,
      description: formValues.description || null,
      color: formValues.color,
      geometry,
    });

    message.success(data.message);

    // 6. Refresh cuts on map
    await loadCuts();

    // 7. Reset drawing mode
    setDrawingMode(false);
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 400) {
      message.error('Invalid polygon geometry. Ensure polygon is closed and does not self-intersect.');
    } else {
      message.error('Failed to create cut');
    }
  }
};
```

**Key Steps:**
1. Convert Leaflet LatLng objects to [lng, lat] arrays (GeoJSON format)
2. Ensure polygon is closed (first point = last point)
3. Wrap coordinates in GeoJSON Polygon structure
4. Validate minimum vertex count (3 vertices + 1 closing point = 4 coordinates)
5. Send POST request with geometry + metadata
6. Refresh map to show new polygon overlay
7. Exit drawing mode to allow normal map interaction

### GeoJSON Import Flow

```typescript
const handleImportGeoJSON = async (file: File) => {
  setImporting(true);
  try {
    // 1. Create FormData
    const formData = new FormData();
    formData.append('file', file);

    // 2. Upload to backend
    const { data } = await api.post<{
      message: string;
      importedCuts: number;
      totalLocations: number;
      details: Array<{ cutId: string; name: string; locationCount: number }>;
    }>('/cuts/import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });

    // 3. Show detailed success message
    message.success(data.message);

    // 4. Log import details
    console.log('Import details:', data.details);

    // 5. Refresh table
    await loadCuts();
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 400) {
      message.error('Invalid GeoJSON format. Expected FeatureCollection with Polygon features.');
    } else {
      message.error('Failed to import GeoJSON');
    }
  } finally {
    setImporting(false);
  }
};
```

**Error Handling:**
- **400 Bad Request**: Invalid GeoJSON format (not FeatureCollection, no Polygon features)
- **500 Internal Server Error**: Server error during import (e.g., database error, polygon validation failure)

### GeoJSON Export Flow

```typescript
const handleExportGeoJSON = async (cut: Cut) => {
  try {
    // 1. Fetch cut with geometry
    const { data } = await api.get<GeoJSON.Feature>(`/cuts/${cut.id}/export`);

    // 2. Convert to JSON string (pretty-printed)
    const geoJsonString = JSON.stringify(data, null, 2);

    // 3. Create Blob
    const blob = new Blob([geoJsonString], {
      type: 'application/geo+json',
    });

    // 4. Create download link
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cut-${cut.name.replace(/\s+/g, '-').toLowerCase()}-${cut.id}.geojson`;

    // 5. Trigger download
    document.body.appendChild(a);
    a.click();

    // 6. Cleanup
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    message.success(`Exported "${cut.name}" to GeoJSON`);
  } catch (error) {
    message.error('Failed to export GeoJSON');
  }
};
```

**File Naming:**
- Pattern: `cut-{name}-{id}.geojson`
- Example: `cut-downtown-core-cut_abc123.geojson`
- Spaces in name replaced with hyphens
- Lowercase for consistency

### Delete with Cascade Warning

```typescript
const handleDeleteConfirm = (cut: Cut) => {
  Modal.confirm({
    title: 'Delete Cut',
    content: (
      <div>
        <p>Are you sure you want to delete the cut <strong>"{cut.name}"</strong>?</p>
        <p style={{ marginTop: 8, color: '#ff4d4f' }}>
          <WarningOutlined /> This will:
        </p>
        <ul style={{ marginTop: 4, paddingLeft: 20 }}>
          <li>Unassign all {cut.locationCount} locations from this cut</li>
          <li>Delete all associated shifts</li>
          <li>Close any active canvass sessions in this cut</li>
        </ul>
        <p style={{ marginTop: 8 }}>Locations will NOT be deleted (only unassigned).</p>
      </div>
    ),
    okText: 'Delete',
    okType: 'danger',
    cancelText: 'Cancel',
    width: 520,
    onOk: async () => {
      try {
        const { data } = await api.delete<{
          message: string;
          unassignedLocations: number;
        }>(`/cuts/${cut.id}`);

        message.success(`Cut deleted successfully. ${data.unassignedLocations} locations unassigned.`);

        // Refresh both table and map views
        await loadCuts();
      } catch (error) {
        message.error('Failed to delete cut');
      }
    },
  });
};
```

**Enhanced Confirmation:**
- Shows cut name for clarity
- Lists all cascade effects (unassign locations, delete shifts, close sessions)
- Clarifies that locations are NOT deleted (only unassigned)
- Uses danger button styling
- Wider modal (520px) to accommodate detailed content

## Performance Considerations

### Lazy Map Loading

Map view only loads when tab is active:

```typescript
useEffect(() => {
  if (activeTab === 'map') {
    // Load cuts for map visualization
    loadCutsForMap();
  }
}, [activeTab]);
```

**Benefits:**
- **Faster initial page load**: Leaflet map library not loaded until needed
- **Reduced memory**: Map tiles not downloaded until Map tab clicked
- **Better UX**: Table view loads instantly without map overhead

### Server-Side Pagination

Table uses server-side pagination to handle large cut datasets:

```typescript
const { data } = await api.get('/cuts', {
  params: {
    page: pagination.current,
    limit: pagination.pageSize,
    search,
  },
});
```

**Scalability:**
- Works efficiently with 10 to 1,000+ cuts
- Only fetches current page (10-100 items)
- Backend applies search filter before pagination

### Debounced Search (300ms)

Prevents API spam during typing:

```typescript
searchTimerRef.current = setTimeout(() => {
  setSearch(value);
}, 300);
```

**Performance Impact:**
- Without debounce: Typing "Downtown Core" (13 chars) = 13 API calls
- With 300ms debounce: Typing "Downtown Core" = 1 API call
- **92% reduction in API requests**

### Polygon Simplification (Future Enhancement)

For cuts with 1,000+ vertices (very detailed polygons), consider simplifying geometry:

```typescript
// Using Turf.js library
import { simplify } from '@turf/simplify';

const simplifiedPolygon = simplify(polygon, {
  tolerance: 0.0001,  // Degrees (~10 meters)
  highQuality: false,
});
```

**Benefits:**
- Reduces GeoJSON payload size
- Faster map rendering (fewer vertices to draw)
- Maintains visual accuracy for canvassing purposes

## Responsive Design

### Mobile Table Layout

Table adapts to mobile viewports:

```typescript
{
  title: 'Description',
  dataIndex: 'description',
  responsive: ['md'],  // Hidden on mobile
  ellipsis: true,
  render: (text) => text || '—',
},
{
  title: 'Location Count',
  dataIndex: 'locationCount',
  responsive: ['sm'],  // Visible on tablet+
  render: (count) => <Tag>{count} locations</Tag>,
}
```

**Mobile Columns (xs):**
- Name (visible)
- Color (visible)
- Actions (visible, wrapped)

**Tablet Columns (sm+):**
- Name + Color + Location Count + Actions

**Desktop Columns (md+):**
- Name + Description + Color + Location Count + Created At + Actions

### Full-Screen Map View

Map view uses full available height:

```typescript
<div style={{ height: 'calc(100vh - 200px)', width: '100%' }}>
  <CutEditorMap
    cuts={cuts}
    onSaveCut={handleSaveCut}
  />
</div>
```

**Calculation:**
- `100vh`: Full viewport height
- `-200px`: Subtract header (64px) + page title (48px) + segmented control (48px) + margins (40px)
- Result: Map fills remaining vertical space

## Accessibility

### Keyboard Navigation

All interactive elements are keyboard-accessible:

**Segmented Control:**
- **Tab:** Focus on segmented control
- **Arrow Keys:** Switch between Table and Map tabs
- **Enter/Space:** Activate selected tab

**Table Navigation:**
- **Tab:** Move between action buttons (Edit, View, Export, Delete)
- **Enter/Space:** Activate focused button
- **Arrow Keys:** Navigate table rows

**Map Drawing:**
- **Escape:** Cancel drawing mode
- **Enter:** Complete polygon (after placing 3+ vertices)
- **Backspace:** Remove last vertex

### Screen Reader Support

All elements have proper ARIA labels:

**Action Buttons:**
```typescript
<Button
  icon={<EditOutlined />}
  onClick={() => handleEdit(cut)}
  aria-label={`Edit cut ${cut.name}`}
>
  Edit
</Button>

<Button
  icon={<EnvironmentOutlined />}
  onClick={() => handleViewLocations(cut)}
  aria-label={`View ${cut.locationCount} locations in cut ${cut.name}`}
>
  View Locations
</Button>
```

**Color Preview:**
```typescript
<div
  style={{ backgroundColor: cut.color }}
  aria-label={`Cut color: ${cut.color}`}
  role="img"
/>
```

### Focus Indicators

All interactive elements have visible focus states:

**Buttons:**
```css
.ant-btn:focus {
  outline: 2px solid #1890ff;
  outline-offset: 2px;
}
```

**Segmented Control:**
```css
.ant-segmented-item:focus {
  outline: 2px solid #1890ff;
  outline-offset: 2px;
}
```

## Troubleshooting

### Polygon Won't Close

**Problem:** Drawing polygon on map, clicked 5+ vertices, but polygon won't close automatically.

**Diagnosis:**

Check if first vertex is being clicked:

```typescript
// Close detection radius: 10 pixels
const distanceToFirst = Math.sqrt(
  Math.pow(clickX - firstVertexX, 2) + Math.pow(clickY - firstVertexY, 2)
);

if (distanceToFirst <= 10) {
  // Close polygon
}
```

**Possible Causes:**

1. **Click not close enough to first vertex:**
   - Must click within 10 pixels of first vertex marker
   - First vertex marker may be small or obscured

2. **Double-click required:**
   - Some users expect double-click to close polygon
   - Single-click on first vertex should work but may feel unintuitive

3. **Drawing mode not active:**
   - Forgot to click "Draw New Cut" button first
   - Drawing mode indicator not visible

**Solution:**

1. **For close detection:**
   - Click directly on the blue circle marker (first vertex)
   - Or double-click anywhere to force close polygon
   - Ensure at least 3 vertices placed before closing

2. **Alternative closing methods:**
   - Press **Enter** key to close polygon (keyboard shortcut)
   - Right-click and select "Close Polygon" from context menu (if implemented)

3. **Visual feedback:**
   - First vertex marker should pulse or highlight when hovering nearby (indicates close detection active)
   - Drawing mode indicator should show "Click first vertex to close" text

---

### Import GeoJSON Fails

**Problem:** Click "Import GeoJSON", select file, get error: "Invalid GeoJSON format".

**Diagnosis:**

Check GeoJSON structure:

```json
// Valid GeoJSON FeatureCollection
{
  "type": "FeatureCollection",
  "features": [...]
}

// Invalid: Single Feature (missing FeatureCollection wrapper)
{
  "type": "Feature",
  "geometry": {...}
}
```

**Possible Causes:**

1. **Single Feature instead of FeatureCollection:**
   - GeoJSON file contains single Feature, not FeatureCollection
   - Backend expects FeatureCollection with multiple features

2. **Non-Polygon geometries:**
   - GeoJSON contains Point, LineString, or MultiPolygon features
   - Backend only supports Polygon geometry type

3. **Missing required properties:**
   - Feature properties don't include "name" field
   - Backend requires name to create cut

4. **Invalid JSON syntax:**
   - Trailing commas, missing quotes, incorrect brackets
   - JSON parser cannot read file

**Solution:**

1. **For single Feature:**
   - Wrap in FeatureCollection:
   ```json
   {
     "type": "FeatureCollection",
     "features": [
       {
         "type": "Feature",
         "geometry": {...},
         "properties": {...}
       }
     ]
   }
   ```

2. **For non-Polygon geometries:**
   - Convert Point/LineString to Polygon using GIS software (QGIS, ArcGIS)
   - Or manually edit GeoJSON to create Polygon boundaries

3. **For missing properties:**
   - Add "name" property to each Feature:
   ```json
   "properties": {
     "name": "Untitled Cut",
     "description": "",
     "color": "#3498db"
   }
   ```

4. **For invalid JSON:**
   - Validate JSON syntax using online tool (jsonlint.com)
   - Fix any syntax errors before importing

---

### Locations Not Appearing in Cut

**Problem:** Create cut polygon, success message says "Cut created successfully with 0 locations", but there should be locations within boundary.

**Diagnosis:**

Check location coordinates vs. polygon coordinates:

```typescript
// Example: Location at [45.42, -75.69] (lat, lng)
// Polygon coordinates: [[-75.69, 45.42], ...] (lng, lat)

// Are coordinates in correct order?
// Is location actually within polygon boundary?
```

**Possible Causes:**

1. **Coordinate order confusion:**
   - Location stored as [lat, lng] but polygon uses [lng, lat] (GeoJSON standard)
   - Point-in-polygon algorithm receives wrong coordinate order

2. **Locations not geocoded:**
   - Locations have null latitude/longitude values
   - Cannot check if point is in polygon without coordinates

3. **Polygon too small:**
   - Drew very small polygon that doesn't actually contain any location markers
   - Zoom in on map to verify polygon size vs. location density

4. **Precision issues:**
   - Location coordinates have low precision (e.g., rounded to 2 decimal places)
   - Polygon boundary is at edge of location, but point-in-polygon check fails due to rounding

**Solution:**

1. **For coordinate order:**
   - Verify backend point-in-polygon function uses correct order:
   ```typescript
   isPointInPolygon(
     [location.longitude, location.latitude],  // [lng, lat] order
     polygon.coordinates[0]
   );
   ```

2. **For missing coordinates:**
   - Run geocoding on locations before assigning to cut
   - Navigate to LocationsPage, bulk geocode locations, then create cut

3. **For small polygons:**
   - Zoom in on map to see location markers
   - Draw larger polygon that clearly encompasses location clusters
   - Use Location Count filter on LocationsPage to verify locations exist in area

4. **For precision issues:**
   - Use higher precision coordinates (6+ decimal places = ~0.1 meter accuracy)
   - Slightly expand polygon boundary to account for rounding errors

---

### Delete Cut Fails with Constraint Error

**Problem:** Click "Delete" button, confirm deletion, get error: "Failed to delete cut. Constraint violation."

**Diagnosis:**

Check database foreign key constraints:

```sql
-- Check for references to cut
SELECT COUNT(*) FROM "Shift" WHERE "cutId" = 'cut_abc123';
SELECT COUNT(*) FROM "CanvassSession" WHERE "cutId" = 'cut_abc123';
```

**Possible Causes:**

1. **Active shifts:**
   - Shift records reference this cutId
   - Foreign key constraint prevents deletion

2. **Active canvass sessions:**
   - CanvassSession records reference this cutId
   - Sessions must be closed/deleted before cut can be deleted

3. **Database migration issue:**
   - Foreign key constraints not set to CASCADE
   - Deletion of parent record (Cut) should cascade to child records (Shift, CanvassSession)

**Solution:**

1. **For active shifts:**
   - Navigate to `/app/map/shifts`
   - Filter by cut name
   - Delete all shifts in this cut
   - Return to CutsPage and retry delete

2. **For active sessions:**
   - Navigate to `/app/canvass/dashboard`
   - Find active sessions in this cut
   - Close or abandon sessions
   - Return to CutsPage and retry delete

3. **For migration issue (developer fix):**
   - Update Prisma schema to add cascade delete:
   ```prisma
   model Shift {
     cutId String?
     cut   Cut?    @relation(fields: [cutId], references: [id], onDelete: Cascade)
   }

   model CanvassSession {
     cutId String?
     cut   Cut?    @relation(fields: [cutId], references: [id], onDelete: Cascade)
   }
   ```
   - Run migration: `npx prisma migrate dev`

## Related Documentation

- [Map Module Overview](/v2/features/map/overview.md) — Geographic mapping feature set
- [Cuts Backend Module](/v2/backend/modules/cuts.md) — Backend cut service and API
- [Cuts API Reference](/v2/api-reference/cuts.md) — API endpoint documentation
- [Spatial Utils](/v2/backend/utilities/spatial.md) — Point-in-polygon algorithm
- [LocationsPage](/v2/frontend/pages/admin/locations-page.md) — Location management (references cuts)
- [ShiftsPage](/v2/frontend/pages/admin/shifts-page.md) — Shift scheduling (references cuts)
- [Canvass Dashboard](/v2/frontend/pages/admin/canvass-dashboard-page.md) — Canvassing overview (uses cuts)
- [CutEditorMap Component](/v2/frontend/components/cut-editor-map.md) — Map drawing component
- [User Guide: Map Organizer](/v2/user-guides/map-organizer-guide.md) — Cut management workflow
- [GeoJSON Specification](https://geojson.org/) — GeoJSON format reference
- [Troubleshooting: GIS Issues](/v2/troubleshooting/gis-issues.md) — Geographic data troubleshooting
