# DataQualityDashboardPage

## Overview

**File:** `admin/src/pages/DataQualityDashboardPage.tsx`
**Route:** `/app/map/data-quality`
**Role Requirements:** `SUPER_ADMIN`, `MAP_ADMIN`

DataQualityDashboardPage is a specialized dashboard for monitoring geocoding data quality across the location database. It displays comprehensive statistics about total locations, geocoding success rates, confidence levels, provider distribution, and building type breakdown. The page features auto-refresh every 30 seconds, responsive grid layout, and color-coded statistics cards for quick visual assessment of data quality.

The page provides insights into:
- **Total locations** in database
- **Geocoding status** (geocoded vs. ungeocoded)
- **Confidence levels** (high/medium/low confidence, manual/none)
- **Provider distribution** (Nominatim, ArcGIS, Photon, Google, Manual, etc.)
- **Building types** (Single Family, Multi-Unit, Mixed Use, Commercial)

**Key Features:**
- Auto-refresh every 30 seconds (no manual intervention needed)
- Color-coded statistics (green=good, red=warning, gray=neutral)
- Responsive grid layout (1-4 columns depending on screen size)
- Refresh button for manual updates
- Geocoded percentage calculation
- Average confidence score with color thresholds

**Key Components:**
- Ant Design Statistic cards for all metrics
- Row/Col grid layout for responsive design
- Typography for section headers
- Auto-refresh interval with cleanup

---

## Screenshot

**[Screenshot: DataQualityDashboardPage showing four rows of statistics cards: 1) Overview row with Total Locations (blue), Geocoded with percentage (green), Ungeocoded (red if > 0), Average Confidence with color (green ≥85%, yellow 60-84%, red <60%); 2) Geocoding Confidence row with High Confidence (green, ≥85%), Medium Confidence (yellow, 60-84%), Low Confidence (red, <60%), Manual/None (gray); 3) Provider Distribution row showing counts for Nominatim, ArcGIS, Photon, Google, Manual; 4) Building Types row with Single Family (blue), Multi-Unit (green), Mixed Use (yellow), Commercial (purple). Refresh button in header.]**

---

## Features

### Core Features

1. **Overview Statistics (4 cards)**
   - **Total Locations:** Count of all locations in database (blue)
   - **Geocoded:** Count + percentage of geocoded locations (green)
   - **Ungeocoded:** Count of locations without coordinates (red if > 0, gray if 0)
   - **Average Confidence:** Percentage score with color-coded threshold (green ≥85%, yellow 60-84%, red <60%)

2. **Geocoding Confidence Breakdown (4 cards)**
   - **High Confidence:** Count of locations with ≥85% confidence (green)
   - **Medium Confidence:** Count of locations with 60-84% confidence (yellow)
   - **Low Confidence:** Count of locations with <60% confidence (red)
   - **Manual/None:** Count of locations with no confidence score (gray)

3. **Provider Distribution (Dynamic cards)**
   - One card per geocoding provider (Nominatim, ArcGIS, Photon, Google, Manual, etc.)
   - Capitalized provider names
   - Count of locations geocoded by each provider
   - Dynamic grid layout (adapts to number of providers)

4. **Building Type Distribution (4 cards)**
   - **Single Family:** Count of single-family residences (blue)
   - **Multi-Unit:** Count of multi-unit residential buildings (green)
   - **Mixed Use:** Count of mixed-use properties (yellow)
   - **Commercial:** Count of commercial properties (purple)

5. **Auto-Refresh**
   - Refreshes every 30 seconds automatically
   - Interval set with `setInterval`, cleaned up on unmount
   - No loading spinner on auto-refresh (seamless updates)

6. **Manual Refresh**
   - Refresh button in page header
   - Loading state during refresh
   - Fetches latest statistics from API

7. **Responsive Grid Layout**
   - Desktop (≥768px): 4 columns per row
   - Tablet (≥576px): 2 columns per row
   - Mobile (<576px): 1 column per row
   - Consistent gap (16px horizontal, 16px vertical)

8. **Color-Coded Statistics**
   - **Green (#52c41a):** Good/high confidence/geocoded
   - **Red (#ff4d4f):** Warning/low confidence/ungeocoded
   - **Yellow (#faad14):** Medium confidence
   - **Blue (#1890ff):** Neutral/informational
   - **Gray (#8c8c8c):** Neutral/none
   - **Purple (#722ed1):** Commercial building type

---

## User Workflow

### Viewing Data Quality Overview

1. **Navigate to page:** Admin sidebar → Map → Data Quality
2. **Page loads:** Initial statistics fetched and displayed
3. **Review overview cards:**
   - Check total locations count
   - Verify geocoded percentage (aim for > 90%)
   - Check if any ungeocoded locations (red warning)
   - Review average confidence score (aim for ≥85%)

### Interpreting Confidence Levels

**High Confidence (≥85%):**
- Indicates accurate geocoding with precise coordinates
- Green color = good data quality
- Goal: Most locations should be in this category

**Medium Confidence (60-84%):**
- Indicates acceptable geocoding but less precise
- Yellow color = acceptable but could improve
- Consider manual review or re-geocoding

**Low Confidence (<60%):**
- Indicates poor geocoding accuracy
- Red color = data quality issue
- Action: Re-geocode with different provider or manually verify

**Manual/None:**
- Manually entered coordinates or no confidence score
- Gray color = neutral (may be accurate if manually verified)

### Monitoring Provider Performance

1. **Check provider distribution cards:**
   - See which providers are most used
   - Identify dominant provider (e.g., Nominatim: 8000, Google: 2000)
2. **Correlate with confidence levels:**
   - If high confidence count matches dominant provider, good sign
   - If low confidence count high, may indicate provider issues
3. **Consider provider switching:**
   - Use LocationsPage to re-geocode low-confidence locations with different provider

### Reviewing Building Types

1. **Check building type distribution:**
   - Single Family: Residential detached homes
   - Multi-Unit: Apartments, condos, duplexes
   - Mixed Use: Residential + commercial combo
   - Commercial: Stores, offices, warehouses
2. **Verify data accuracy:**
   - Ensure building types match expected distribution for your area
   - Flag anomalies (e.g., 0 single-family homes in suburban area)

### Using Auto-Refresh

1. **Leave page open:** Auto-refresh updates data every 30 seconds
2. **Monitor changes:** Watch for new locations being added/geocoded
3. **No action needed:** Data updates seamlessly without loading spinners

### Manual Refresh

1. **Click Refresh button:** In page header
2. **Loading state:** Brief spinner or loading indicator
3. **Data updates:** Latest statistics fetched from API
4. **Use case:** Immediate update after bulk geocoding operation

---

## Component Breakdown

### Overview Statistics Cards

```typescript
<Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
  <Col xs={24} sm={12} md={6}>
    <Card size="small">
      <Statistic
        title="Total Locations"
        value={stats.total}
        prefix={<EnvironmentOutlined />}
        valueStyle={{ color: '#1890ff' }}
      />
    </Card>
  </Col>
  <Col xs={24} sm={12} md={6}>
    <Card size="small">
      <Statistic
        title="Geocoded"
        value={stats.geocoded}
        suffix={
          <Text type="secondary" style={{ fontSize: 12 }}>
            ({stats.total > 0 ? Math.round((stats.geocoded / stats.total) * 100) : 0}%)
          </Text>
        }
        valueStyle={{ color: '#52c41a' }}
      />
    </Card>
  </Col>
  <Col xs={24} sm={12} md={6}>
    <Card size="small">
      <Statistic
        title="Ungeocoded"
        value={stats.ungeocoded}
        valueStyle={{ color: stats.ungeocoded > 0 ? '#ff4d4f' : '#8c8c8c' }}
        prefix={stats.ungeocoded > 0 ? <WarningOutlined /> : undefined}
      />
    </Card>
  </Col>
  <Col xs={24} sm={12} md={6}>
    <Card size="small">
      <Statistic
        title="Average Confidence"
        value={stats.confidence.average ?? 0}
        suffix="%"
        valueStyle={{
          color:
            !stats.confidence.average ? '#8c8c8c'
            : stats.confidence.average >= 85 ? '#52c41a'
            : stats.confidence.average >= 60 ? '#faad14'
            : '#ff4d4f',
        }}
      />
    </Card>
  </Col>
</Row>
```

**Responsive Grid:**
- `xs={24}`: Mobile (full width)
- `sm={12}`: Tablet (2 columns, 50% width each)
- `md={6}`: Desktop (4 columns, 25% width each)

### Confidence Level Cards

```typescript
<Row gutter={[12, 12]} style={{ marginBottom: 24 }}>
  <Col xs={24} sm={12} md={6}>
    <Card size="small">
      <Statistic
        title="High Confidence"
        value={stats.confidence.high}
        prefix={<CheckCircleOutlined />}
        suffix={<Text type="secondary" style={{ fontSize: 12 }}>≥85%</Text>}
        valueStyle={{ color: '#52c41a' }}
      />
    </Card>
  </Col>
  <Col xs={24} sm={12} md={6}>
    <Card size="small">
      <Statistic
        title="Medium Confidence"
        value={stats.confidence.medium}
        prefix={<InfoCircleOutlined />}
        suffix={<Text type="secondary" style={{ fontSize: 12 }}>60-84%</Text>}
        valueStyle={{ color: '#faad14' }}
      />
    </Card>
  </Col>
  {/* Low confidence and Manual/None cards... */}
</Row>
```

### Provider Distribution Cards

```typescript
<Row gutter={[12, 12]} style={{ marginBottom: 24 }}>
  {Object.entries(stats.providers).map(([provider, count]) => (
    <Col xs={24} sm={12} md={6} key={provider}>
      <Card size="small">
        <Statistic
          title={provider.charAt(0).toUpperCase() + provider.slice(1)}
          value={count}
          valueStyle={{ fontSize: 18 }}
        />
      </Card>
    </Col>
  ))}
</Row>
```

**Dynamic Grid:** Number of cards adapts to number of providers in response.

### Building Type Cards

```typescript
<Row gutter={[12, 12]}>
  <Col xs={24} sm={12} md={6}>
    <Card size="small">
      <Statistic
        title="Single Family"
        value={stats.buildingTypes.SINGLE_FAMILY}
        valueStyle={{ color: '#1890ff' }}
      />
    </Card>
  </Col>
  {/* Multi-Unit, Mixed Use, Commercial cards... */}
</Row>
```

---

## State Management

### Local State

```typescript
const [stats, setStats] = useState<LocationStats | null>(null);
const [loading, setLoading] = useState(true);
```

### Data Fetching

```typescript
const loadStats = useCallback(async () => {
  try {
    const { data } = await api.get<LocationStats>('/map/locations/stats');
    setStats(data);
  } catch {
    message.error('Failed to load data quality stats');
  } finally {
    setLoading(false);
  }
}, [message]);
```

### Auto-Refresh Setup

```typescript
useEffect(() => {
  loadStats();  // Initial load
  const interval = setInterval(loadStats, 30000);  // Refresh every 30s
  return () => clearInterval(interval);  // Cleanup on unmount
}, [loadStats]);
```

**Pattern:**
1. Load data immediately on mount
2. Set up interval for 30-second refreshes
3. Clean up interval when component unmounts (prevents memory leaks)

---

## API Integration

### Endpoint Used

**GET `/map/locations/stats`** - Fetch location statistics
```typescript
const { data } = await api.get<LocationStats>('/map/locations/stats');
```

**Response:**
```json
{
  "total": 15234,
  "geocoded": 14980,
  "ungeocoded": 254,
  "confidence": {
    "average": 87.3,
    "high": 13500,
    "medium": 1200,
    "low": 280,
    "none": 254
  },
  "providers": {
    "nominatim": 8500,
    "arcgis": 3200,
    "photon": 1800,
    "google": 980,
    "manual": 500
  },
  "buildingTypes": {
    "SINGLE_FAMILY": 10500,
    "MULTI_UNIT": 3200,
    "MIXED_USE": 1000,
    "COMMERCIAL": 534
  }
}
```

---

## Code Examples

### Percentage Calculation

```typescript
<Text type="secondary" style={{ fontSize: 12 }}>
  ({stats.total > 0 ? Math.round((stats.geocoded / stats.total) * 100) : 0}%)
</Text>
```

**Pattern:** Round percentage to nearest integer, handle division by zero.

### Conditional Color

```typescript
valueStyle={{
  color:
    !stats.confidence.average ? '#8c8c8c'
    : stats.confidence.average >= 85 ? '#52c41a'
    : stats.confidence.average >= 60 ? '#faad14'
    : '#ff4d4f',
}}
```

**Color Logic:**
- No average → Gray
- ≥85% → Green
- 60-84% → Yellow
- <60% → Red

### Conditional Icon

```typescript
prefix={stats.ungeocoded > 0 ? <WarningOutlined /> : undefined}
```

**Pattern:** Show warning icon only if ungeocoded count > 0.

### Auto-Refresh Pattern

```typescript
useEffect(() => {
  loadStats();
  const interval = setInterval(loadStats, 30000);
  return () => clearInterval(interval);
}, [loadStats]);
```

**Best Practice:** Always clean up intervals to prevent memory leaks.

---

## Performance Considerations

### Auto-Refresh Cleanup

```typescript
return () => clearInterval(interval);
```

**Why Important:** Without cleanup, interval continues running after component unmounts, causing memory leaks and unnecessary API calls.

### useCallback for Load Function

```typescript
const loadStats = useCallback(async () => { /* ... */ }, [message]);
```

**Why:** Prevents recreation of load function on every render, essential for stable `useEffect` dependency.

### Efficient Percentage Calculation

```typescript
Math.round((stats.geocoded / stats.total) * 100)
```

**Math.round()** is more efficient than `.toFixed()` for integer percentages.

---

## Responsive Design

### Responsive Grid

```typescript
<Col xs={24} sm={12} md={6}>
```

**Breakpoints:**
- **Mobile (`xs`, < 576px):** 24/24 = 100% width (1 column)
- **Tablet (`sm`, ≥ 576px):** 12/24 = 50% width (2 columns)
- **Desktop (`md`, ≥ 768px):** 6/24 = 25% width (4 columns)

### Padding Adjustment

```typescript
<div style={{ padding: screens.md ? 24 : 16 }}>
```

**Reduces padding on mobile** to maximize screen space.

---

## Accessibility

### Statistic Titles

```typescript
<Statistic title="Total Locations" />
```

**Clear, descriptive titles** for each metric.

### Icon + Text Combination

```typescript
<Statistic
  prefix={<EnvironmentOutlined />}
  value={stats.total}
/>
```

**Icons enhance visual communication** but text labels provide meaning.

### Suffix Explanations

```typescript
<Statistic
  suffix={<Text type="secondary">≥85%</Text>}
/>
```

**Explains threshold** for confidence levels.

---

## Troubleshooting

### Statistics Not Loading

**Symptoms:**
- Loading spinner forever
- Error message "Failed to load data quality stats"

**Causes:**
1. API server down
2. Database connection issue
3. Permission denied

**Solutions:**
```bash
# Check API logs
docker compose logs -f api | grep locations

# Test endpoint
curl -H "Authorization: Bearer <token>" \
  http://localhost:4000/map/locations/stats

# Check database
docker compose exec api npx prisma studio
# Navigate to Location model, verify records exist
```

### Percentage Shows 0% (but locations exist)

**Cause:** All locations ungeocoded (`stats.geocoded === 0`)

**Expected Behavior:** Percentage correctly shows 0% (not a bug)

**Solution:** Geocode locations using LocationsPage bulk geocoding feature.

### Average Confidence Shows 0%

**Cause:** No geocoded locations have confidence scores

**Expected Behavior:** Shows 0% and gray color

**Solution:** Confidence scores only populated during geocoding. Re-geocode locations to populate confidence.

### Auto-Refresh Not Working

**Symptoms:**
- Statistics never update automatically
- Must manually click Refresh button

**Causes:**
1. Component unmounting and remounting (React Strict Mode in dev)
2. Interval cleared prematurely
3. Browser tab inactive (browser throttles timers)

**Debug:**
```typescript
useEffect(() => {
  console.log('Setting up auto-refresh');
  loadStats();
  const interval = setInterval(() => {
    console.log('Auto-refreshing...');
    loadStats();
  }, 30000);
  return () => {
    console.log('Cleaning up interval');
    clearInterval(interval);
  };
}, [loadStats]);
```

### Building Types Show Unexpected Zeros

**Cause:** Building type not set for locations (optional field)

**Expected Behavior:** `buildingTypes` counts only locations with `buildingType` set

**Solution:** Update locations to set `buildingType` field (use LocationsPage).

---

## Related Documentation

### Backend Integration
- [Locations Module](../../backend/modules/locations.md) - Service, schemas, routes
- [Locations API Reference](../../api-reference/locations.md) - Full endpoint documentation

### Frontend Pages
- [LocationsPage](./locations-page.md) - Location CRUD and geocoding operations

### Features
- [Geocoding System](../../features/map/geocoding.md) - Multi-provider geocoding
- [Location Management](../../features/map/locations.md) - Location data management

### User Guides
- [Admin Guide - Data Quality](../../user-guides/admin-guide.md#data-quality) - Data quality workflows
- [Map Organizer Guide](../../user-guides/map-organizer-guide.md) - Location management

### Troubleshooting
- [Geocoding Issues](../../troubleshooting/geocoding-issues.md) - Geocoding troubleshooting
- [Database Issues](../../troubleshooting/database-issues.md) - Database troubleshooting

### Related Pages
- [LocationsPage](./locations-page.md) - Bulk geocoding operations
- [MapSettingsPage](./map-settings-page.md) - Map configuration
