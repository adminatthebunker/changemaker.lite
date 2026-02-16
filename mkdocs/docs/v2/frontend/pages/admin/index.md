# Admin Pages

Admin pages provide the main administrative interface for managing campaigns, locations, content, media, and system settings. All admin pages require authentication and appropriate role permissions.

## Route Context

- **Prefix:** `/app/*`
- **Layout:** [AppLayout](../../layouts/index.md) (sidebar navigation)
- **Auth Required:** Yes
- **Roles:** SUPER_ADMIN, INFLUENCE_ADMIN, MAP_ADMIN (feature-specific)

## Dashboard & Overview

### [Dashboard Page](dashboard-page.md)

**Route:** `/app/dashboard`

Main admin landing page with:

- Recent activity feed
- Quick statistics (users, campaigns, locations)
- Action shortcuts
- System status overview

**Role:** Any admin role

## User Management

### [Users Page](users-page.md)

**Route:** `/app/users`

User CRUD interface with:

- Paginated user table
- Search and filter
- Role assignment
- User creation/editing
- Bulk operations

**Role:** SUPER_ADMIN only

### [Settings Page](settings-page.md)

**Route:** `/app/settings`

Global site settings:

- Site name and branding
- Contact information
- Feature flags
- API configuration

**Role:** SUPER_ADMIN only

## Influence Module

### [Campaigns Page](campaigns-page.md)

**Route:** `/app/influence/campaigns`

Campaign management:

- Campaign CRUD table
- Status filtering
- Email stats drawer
- Target audience configuration

**Role:** SUPER_ADMIN, INFLUENCE_ADMIN

### [Responses Page](responses-page.md)

**Route:** `/app/influence/responses`

Response moderation:

- Response table with filters
- Verification status
- Detail drawer
- Bulk moderation
- Export options

**Role:** SUPER_ADMIN, INFLUENCE_ADMIN

### [Representatives Page](representatives-page.md)

**Route:** `/app/influence/representatives`

Representative cache:

- Lookup by postal code
- Cache statistics
- Manual cache refresh
- Representative details

**Role:** SUPER_ADMIN, INFLUENCE_ADMIN

### [Email Queue Page](email-queue-page.md)

**Route:** `/app/influence/email-queue`

BullMQ queue monitoring:

- Queue statistics
- Job status (active, completed, failed)
- Pause/resume controls
- Failed job retry
- Queue cleanup

**Role:** SUPER_ADMIN, INFLUENCE_ADMIN

## Map Module

### [Locations Page](locations-page.md)

**Route:** `/app/map/locations`

Location database management:

- Location CRUD table
- CSV import/export
- Geocoding controls
- Map integration
- NAR import
- Bulk operations

**Role:** SUPER_ADMIN, MAP_ADMIN

### [Cuts Page](cuts-page.md)

**Route:** `/app/map/cuts`

Geographic cut management:

- Cut CRUD table
- Map drawing interface
- Polygon editing
- Point-in-polygon queries
- Export options

**Role:** SUPER_ADMIN, MAP_ADMIN

### [Shifts Page](shifts-page.md)

**Route:** `/app/map/shifts`

Volunteer shift management:

- Shift CRUD table
- Signups drawer
- Email all volunteers
- Cut assignment
- Status tracking

**Role:** SUPER_ADMIN, MAP_ADMIN

### [Map Settings Page](map-settings-page.md)

**Route:** `/app/map/settings`

Map configuration:

- Default center coordinates
- Default zoom level
- Walk sheet settings
- Display preferences

**Role:** SUPER_ADMIN, MAP_ADMIN

### [Data Quality Dashboard Page](data-quality-dashboard-page.md)

**Route:** `/app/map/data-quality`

Geocoding quality metrics:

- Geocode success rates by provider
- Failed geocode list
- Provider statistics
- Retry controls

**Role:** SUPER_ADMIN, MAP_ADMIN

## Canvassing

### [Canvass Dashboard Page](canvass-dashboard-page.md)

**Route:** `/app/canvass/dashboard`

Canvass monitoring:

- Active session tracking
- Visit statistics
- Cut progress
- Volunteer leaderboard
- Activity feed

**Role:** SUPER_ADMIN, MAP_ADMIN

### [Walk Sheet Page](walk-sheet-page.md)

**Route:** `/app/canvass/walk-sheet`

Printable walk sheet:

- Location list by cut
- QR codes for quick access
- Walking route order
- Browser print integration

**Role:** SUPER_ADMIN, MAP_ADMIN

### [Cut Export Page](cut-export-page.md)

**Route:** `/app/canvass/cut-export`

Printable location report:

- Cut statistics
- Location table
- Map snapshot
- Browser print integration

**Role:** SUPER_ADMIN, MAP_ADMIN

## Content Management

### [Landing Pages Page](landing-pages-page.md)

**Route:** `/app/pages`

Landing page CRUD:

- Page table with search
- Create/edit/delete
- Slug management
- Settings modal
- MkDocs export

**Role:** SUPER_ADMIN

### [Page Editor Page](page-editor-page.md)

**Route:** `/app/pages/:id/edit`

GrapesJS WYSIWYG editor:

- Full-screen editor
- Custom block library
- Ctrl+S save
- Desktop-only
- Preview mode

**Role:** SUPER_ADMIN

### [Email Templates Page](email-templates-page.md)

**Route:** `/app/email-templates`

Email template CRUD:

- Template table
- Variable documentation
- Preview rendering
- Version history

**Role:** SUPER_ADMIN

### [Email Template Editor Page](email-template-editor-page.md)

**Route:** `/app/email-templates/:id/edit`

Email template editor:

- Rich text editing
- Variable insertion
- HTML source view
- Preview mode
- Desktop-only

**Role:** SUPER_ADMIN

## Media Management

### [Library Page](../admin/library-page.md)

**Route:** `/app/media/library`

Video library management:

- Video CRUD table
- Upload modal
- Metadata editing
- Lock/unlock
- Bulk operations

**Role:** SUPER_ADMIN

### [Shared Media Page](../admin/shared-media-page.md)

**Route:** `/app/media/shared`

Public gallery administration:

- Shared video management
- Category assignment
- Visibility controls
- Reaction moderation

**Role:** SUPER_ADMIN

### [Media Jobs Page](../admin/media-jobs-page.md)

**Route:** `/app/media/jobs`

Job queue monitoring:

- Job status tracking
- Progress indicators
- Error logs
- Retry controls

**Role:** SUPER_ADMIN

## Service Integrations

### [Listmonk Page](listmonk-page.md)

**Route:** `/app/services/listmonk`

Newsletter sync management:

- Connection status
- Sync controls
- List statistics
- Test connection

**Role:** SUPER_ADMIN

### [Pangolin Page](pangolin-page.md)

**Route:** `/app/services/pangolin`

Tunnel setup wizard:

- Tunnel status
- Configuration wizard
- Site management
- Resource configuration

**Role:** SUPER_ADMIN

### [Docs Page](docs-page.md)

**Route:** `/app/services/docs`

MkDocs management:

- Service status
- Export table
- Configuration
- Health checks

**Role:** SUPER_ADMIN

### [MkDocs Settings Page](mkdocs-settings-page.md)

**Route:** `/app/services/mkdocs-settings`

Documentation configuration:

- Site settings
- Export options
- Template configuration

**Role:** SUPER_ADMIN

### [Mini QR Page](mini-qr-page.md)

**Route:** `/app/services/qr`

QR code service iframe:

- QR generation interface
- Download options

**Role:** SUPER_ADMIN

### [MailHog Page](mailhog-page.md)

**Route:** `/app/services/mailhog`

Email capture UI:

- Test email viewer
- Email list
- Search/filter

**Role:** SUPER_ADMIN

### [Code Editor Page](code-editor-page.md)

**Route:** `/app/services/code`

Code Server management:

- Code editor iframe
- File browser
- Terminal access

**Role:** SUPER_ADMIN

### [N8n Page](n8n-page.md)

**Route:** `/app/services/n8n`

Workflow automation:

- n8n interface iframe
- Workflow management

**Role:** SUPER_ADMIN

### [Gitea Page](gitea-page.md)

**Route:** `/app/services/gitea`

Git repository hosting:

- Gitea interface iframe
- Repository browser

**Role:** SUPER_ADMIN

### [NocoDB Page](nocodb-page.md)

**Route:** `/app/services/nocodb`

Data browser management:

- NocoDB interface iframe
- Database browser

**Role:** SUPER_ADMIN

## Monitoring

### [Observability Page](observability-page.md)

**Route:** `/app/observability`

Monitoring dashboard:

- Prometheus metrics
- Grafana dashboards
- Alertmanager alerts
- Service health

**Role:** SUPER_ADMIN

## Admin Page Count

Total: **30 admin pages**

## Common Features

Most admin pages include:

- **Data Tables** - Pagination, search, sort, filters
- **Forms** - Validation, error display, submit handlers
- **Modals** - Create/edit forms, detail views
- **Drawers** - Side panels for related data
- **Action Buttons** - CRUD operations, exports, bulk actions
- **Loading States** - Spinners, skeletons
- **Error Handling** - User-friendly error messages

## Related Documentation

- [Frontend Pages Overview](../index.md)
- [Public Pages](../public/index.md)
- [Volunteer Pages](../volunteer/index.md)
- [Backend Modules](../../../backend/modules/index.md)
- [Admin User Guide](../../../user-guides/admin-guide.md)
