# DashboardPage

## Overview

The DashboardPage serves as the landing page for authenticated admin users after login. It provides a high-level overview of key metrics across all modules (Users, Campaigns, Locations, Emails) using statistic cards. Currently displays placeholder values with a notice that full analytics are coming soon.

**Route:** `/app`
**Component:** `admin/src/pages/DashboardPage.tsx` (67 lines)
**Auth Required:** Yes (any authenticated admin role)
**Layout:** AppLayout

## Screenshot

[Screenshot: Dashboard with 4 statistic cards in a responsive grid showing Total Users, Active Campaigns, Map Locations, and Emails Sent. Below the cards is an info alert explaining that analytics are coming soon. The page shows a personalized welcome message "Welcome, [User Name]" at the top.]

## Features

- **Personalized greeting** — Shows "Welcome, [User Name]" if user has a name set
- **Quick metrics overview** — 4 statistic cards with icons:
  - Total Users (TeamOutlined icon)
  - Active Campaigns (SendOutlined icon)
  - Map Locations (EnvironmentOutlined icon)
  - Emails Sent (MailOutlined icon)
- **Responsive grid layout** — Cards adapt to screen size (xs: full width, sm: 2 columns, lg: 4 columns)
- **Placeholder state** — Currently shows "--" for all metrics with info alert
- **Future-ready** — Structure prepared for real-time statistics integration

## User Workflow

### Viewing Dashboard (Current State)

1. User logs in and is redirected to `/app`
2. Dashboard loads with personalized greeting
3. Four metric cards display with placeholder values ("--")
4. Info alert explains that analytics are coming soon

### Planned Workflow (Future Enhancement)

1. User logs in and is redirected to `/app`
2. Dashboard fetches real-time statistics from API
3. Metric cards populate with actual values
4. Charts and graphs display below cards (planned)
5. Recent activity feed shows latest actions (planned)

## Component Breakdown

### Ant Design Components Used

- **Typography.Title** — Page title with greeting
- **Row, Col** — Responsive grid layout
  - Row with gutter: `[16, 16]` (horizontal, vertical)
  - Col breakpoints: `xs={24} sm={12} lg={6}` (responsive card sizing)
- **Card** — Container for each statistic
- **Statistic** — Numeric display with title, value, prefix icon
- **Alert** — Info message about future analytics
- **Icons** — Ant Design icons for visual clarity
  - TeamOutlined (users)
  - SendOutlined (campaigns)
  - EnvironmentOutlined (locations)
  - MailOutlined (emails)

### Component Structure

```tsx
<>
  <Title level={4}>Welcome{user?.name ? `, ${user.name}` : ''}</Title>

  <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
    <Col xs={24} sm={12} lg={6}>
      <Card>
        <Statistic title="Total Users" value="--" prefix={<TeamOutlined />} />
      </Card>
    </Col>
    {/* 3 more similar cards */}
  </Row>

  <Alert
    message="Dashboard analytics coming soon"
    description="Statistics and charts will be populated as additional modules are implemented."
    type="info"
    showIcon
  />
</>
```

### Layout Breakpoints

| Screen Size | Columns | Cards Per Row |
|-------------|---------|---------------|
| xs (< 576px) | 24/24 | 1 |
| sm (≥ 576px) | 12/24 | 2 |
| lg (≥ 992px) | 6/24 | 4 |

## State Management

### Zustand Stores Used

- **auth.store** — Accesses current user data
  - `user` — User object with `name` field for personalized greeting

```typescript
import { useAuthStore } from '@/stores/auth.store';

const { user } = useAuthStore();
```

### Local State

None — Component is stateless, reads user from auth store only.

## API Integration

### Current Implementation

No API calls — displays placeholder values.

### Planned API Integration

**GET /api/dashboard/stats** — Fetch dashboard statistics

Planned request:
```typescript
const { data } = await api.get('/api/dashboard/stats');

// Expected response:
{
  totalUsers: 45,
  activeUsers: 32,
  activeCampaigns: 8,
  totalCampaigns: 12,
  mapLocations: 1250,
  emailsSent: 3420,
  emailsQueued: 15,
  queuedJobs: 3,
  recentActivity: [...]
}
```

## Code Example

### Adding Real Statistics (Future Enhancement)

```tsx
import { useState, useEffect } from 'react';
import { api } from '@/lib/api';

export default function DashboardPage() {
  const { user } = useAuthStore();
  const [stats, setStats] = useState({
    totalUsers: 0,
    activeCampaigns: 0,
    mapLocations: 0,
    emailsSent: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const { data } = await api.get('/api/dashboard/stats');
        setStats(data);
      } catch (err) {
        message.error('Failed to load dashboard statistics');
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, []);

  return (
    <>
      <Title level={4}>Welcome{user?.name ? `, ${user.name}` : ''}</Title>

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Total Users"
              value={stats.totalUsers}
              loading={loading}
              prefix={<TeamOutlined />}
            />
          </Card>
        </Col>
        {/* ... other cards */}
      </Row>
    </>
  );
}
```

## Responsive Design

### Mobile (< 576px)

- Cards stack vertically (full width)
- Greeting text wraps naturally
- Alert description wraps

### Tablet (576px - 992px)

- Cards display 2 per row
- Even spacing maintained

### Desktop (≥ 992px)

- Cards display 4 per row
- Optimal for wide screens
- All content visible without scrolling

## Accessibility

- **Semantic HTML** — Proper heading hierarchy (h4 for title)
- **Icon labels** — Statistic titles provide text alternative to icons
- **Color contrast** — Default Ant Design theme ensures WCAG AA compliance
- **Keyboard navigation** — All interactive elements focusable

## Performance Considerations

### Current Performance

- **Fast initial render** — No API calls, minimal DOM
- **Small bundle** — Only imports necessary Ant Design components
- **No re-renders** — Stateless, no local state changes

### Planned Optimizations

- **Memoization** — Use `useMemo` for derived stats
- **Caching** — Cache dashboard stats with 5-minute expiry
- **Skeleton loading** — Show loading skeleton during fetch

```tsx
import { Skeleton } from 'antd';

{loading ? (
  <Card>
    <Skeleton.Input active size="small" style={{ width: 100 }} />
    <Skeleton.Input active size="large" style={{ width: 60, marginTop: 8 }} />
  </Card>
) : (
  <Card>
    <Statistic title="Total Users" value={stats.totalUsers} />
  </Card>
)}
```

## Future Enhancements

1. **Real-time statistics** — WebSocket updates for live metrics
2. **Charts and graphs** — Trend visualizations (Chart.js or Recharts)
3. **Recent activity feed** — List of latest actions across all modules
4. **Quick actions** — Buttons for common tasks (Create Campaign, Add User, etc.)
5. **Module-specific widgets** — Expandable cards with detailed stats
6. **Date range filter** — View metrics for custom time periods
7. **Export dashboard** — PDF report generation

## Related Documentation

- [Auth Module](/v2/backend/modules/auth.md) — Authentication system
- [Users Module](/v2/backend/modules/users.md) — User statistics
- [Campaigns Module](/v2/backend/modules/campaigns.md) — Campaign statistics
- [Locations Module](/v2/backend/modules/locations.md) — Location statistics
- [AppLayout Component](/v2/frontend/components/app-layout.md) — Layout wrapper
- [Auth Store](/v2/frontend/stores/auth-store.md) — Authentication state
