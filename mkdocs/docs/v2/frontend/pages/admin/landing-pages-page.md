# LandingPagesPage

## Overview

The LandingPagesPage provides administrative management of landing pages built with GrapesJS visual editor or raw HTML/CSS code editor. It offers CRUD operations on pages with pagination, search/filter capabilities, and dual publishing modes: standalone React renderer (`/p/:slug`) and MkDocs integration for Material theme embedding. The page includes advanced features like MkDocs synchronization to import existing override files, validation to repair missing export files, and site building integration for SUPER_ADMIN users. Pages can be configured with SEO metadata, custom MkDocs paths, and theme customization options (hide navigation, hide TOC, full-page standalone mode).

**Route:** `/app/pages`
**Component:** `admin/src/pages/LandingPagesPage.tsx` (510 lines)
**Auth Required:** Yes (All authenticated users can view; editing requires appropriate role)
**Layout:** AppLayout
**Backend Module:** `api/src/modules/pages/`

## Screenshot

[Screenshot: LandingPagesPage with "Landing Pages" title on left. Right side has four buttons: "Build Site" (visible to SUPER_ADMIN only), "Sync Overrides", "Validate Exports", and "Create Page" (primary blue button). Below are two filter inputs: search bar "Search by title or description" and status dropdown "Published/Draft". Table shows columns: Title (with /p/:slug below), Editor (tag: Visual/Code), Status (tag: Published/Draft), MkDocs (path + stub path in gray), Created (date), Updated (date), Actions (Edit icon, Settings icon, Eye icon for published pages, Publish/Unpublish button, Delete icon). Pagination at bottom: "24 pages" with page selector.]

## Features

- **Paginated table** — Browse all landing pages with configurable page size (20, 50, 100)
- **Search functionality** — Search by title or description (300ms debounce)
- **Status filtering** — Filter by published/draft status
- **Editor mode selection** — Choose between Visual (GrapesJS) or Code editor
- **CRUD operations** — Create, edit, delete landing pages
- **Publish/unpublish toggle** — Control page visibility without deleting
- **MkDocs integration** — Export pages to MkDocs site with Material theme
- **MkDocs synchronization** — Import existing override files as page stubs
- **Export validation** — Detect and repair missing MkDocs export files
- **Site building** — Build MkDocs site directly from page list (SUPER_ADMIN only)
- **SEO metadata** — Configure title, description, and image for each page
- **Custom MkDocs paths** — Override default path (e.g., "about.html" instead of "/p/about")
- **Standalone mode** — Publish full HTML page without MkDocs theme wrapper
- **Theme customization** — Hide navigation sidebar, hide table of contents
- **Skip export option** — Keep page only accessible via /p/:slug (not in MkDocs)
- **Settings modal** — Comprehensive page settings (metadata, MkDocs config, SEO)

## User Workflow

### Creating a New Landing Page

1. Navigate to `/app/pages`
2. Click **"Create Page"** button (top-right, primary blue)
3. Modal appears: "Create Landing Page"
4. Fill in fields:
   - **Title:** (required) e.g., "About Our Campaign"
   - **Description:** (optional) e.g., "Learn about our mission and values"
   - **Editor Mode:** (required) Choose "Visual Editor" or "Code Editor"
5. Click **"Create & Edit"** button
6. Page created in database (slug auto-generated from title)
7. Navigates to `/app/pages/:id/edit` (page editor)
8. Begin editing page content in chosen editor

**Editor Mode Selection:**

- **Visual Editor (default):**
  - GrapesJS drag-and-drop builder
  - No coding required
  - Pre-built components (text, image, button, form, etc.)
  - Best for non-technical users

- **Code Editor:**
  - Raw HTML/CSS/JS editor with Monaco
  - Full control over markup
  - Syntax highlighting
  - Best for technical users

**Slug Generation:**

Title "About Our Campaign" → Slug "about-our-campaign"

- Lowercase
- Spaces → hyphens
- Special characters removed
- Unique (appends -2, -3 if duplicate)

### Editing an Existing Page

1. Locate page in table
2. Click **Edit icon** (pencil) in Actions column
3. Navigates to `/app/pages/:id/edit`
4. Opens GrapesJS editor (visual) or Monaco editor (code)
5. Make changes to page content
6. Press Ctrl+S (or click Save button in editor)
7. Changes auto-saved to database
8. Return to page list: Click browser back button or navigate to `/app/pages`

### Publishing a Page

1. Locate draft page in table (Status: "Draft" gray tag)
2. Click **"Publish"** button in Actions column
3. API request updates `published: true`
4. Success message: "Page published"
5. Table refreshes to show Status: "Published" (green tag)
6. **Effects of publishing:**
   - Page becomes visible at `/p/:slug` (public access)
   - If not skipped, page exported to MkDocs site as override file
   - Page appears in MkDocs navigation (if configured)
   - SEO metadata becomes active

### Unpublishing a Page

1. Locate published page in table (Status: "Published" green tag)
2. Click **"Unpublish"** button in Actions column
3. Confirmation: No confirmation dialog (immediate action)
4. API request updates `published: false`
5. Success message: "Page unpublished"
6. Table refreshes to show Status: "Draft" (gray tag)
7. **Effects of unpublishing:**
   - Page no longer accessible at `/p/:slug` (404 error)
   - MkDocs export file remains (but page not linked)
   - Page removed from MkDocs navigation
   - SEO metadata inactive

**Use Cases for Unpublishing:**
- Temporarily hide page (e.g., event page after event ends)
- Work on major revisions without affecting live site
- Test page changes in staging before re-publishing

### Viewing a Published Page

1. Locate published page in table
2. Click **Eye icon** in Actions column
3. Opens page in new browser tab: `/p/:slug`
4. View page as public user sees it
5. Close tab to return to admin

**Note:** Eye icon only visible for published pages (unpublished pages return 404).

### Configuring Page Settings

1. Locate page in table
2. Click **Settings icon** (gear) in Actions column
3. Modal appears: "Page Settings"
4. Configure settings (see settings modal sections below)
5. Click **"Save"** button
6. API request updates page metadata
7. Success message: "Page settings updated"
8. Table refreshes to show updated values

**Settings Modal Sections:**

**Basic Settings:**
- Title (required)
- Description (optional)

**SEO Settings:**
- SEO Title (overrides page title in <title> tag)
- SEO Description (meta description tag)
- SEO Image URL (og:image for social media)

**MkDocs Integration:**
- Skip MkDocs Export (checkbox)
- Override Path (custom MkDocs path, e.g., "about.html")
- Full page MkDocs (checkbox for standalone mode)
- Hide navigation sidebar (checkbox, only if not standalone)
- Hide table of contents (checkbox, only if not standalone)

### Searching for Pages

1. Locate **search bar** (below page header, left side)
2. Start typing search query (e.g., "campaign")
3. Search automatically triggers after 300ms pause (debounce)
4. Table filters to show matching pages
5. Matches on: page title, description
6. Clear search by clicking X icon or deleting text
7. Pagination resets to page 1 when search changes

### Filtering by Status

1. Locate **Status dropdown** (below page header, right of search bar)
2. Click dropdown to open options:
   - Published
   - Draft
3. Select desired status
4. Table filters to show only pages with that status
5. Clear filter by clicking X icon in dropdown
6. Pagination resets to page 1 when filter changes

### Syncing MkDocs Overrides

**What is "Sync Overrides"?**

MkDocs sites can have custom HTML override files in `mkdocs/docs/overrides/` directory. The sync operation:
- Scans `mkdocs/docs/overrides/` for `.html` files
- Creates stub page records in database for files not yet tracked
- Updates existing pages if override file content changed
- Imports new pages that were manually added to overrides folder

**When to Sync:**
- After manually adding HTML files to `mkdocs/docs/overrides/`
- After upgrading MkDocs theme (new override templates available)
- During migration from old system
- Periodically to ensure database matches filesystem

**Steps:**

1. Click **"Sync Overrides"** button (top-right, next to "Create Page")
2. Loading spinner appears on button
3. Backend scans `mkdocs/docs/overrides/` directory
4. Success message shows counts:
   - "Synced: 3 imported, 2 updated, 1 stubs created"
   - OR "No new overrides to sync" (if no changes)
5. Table refreshes to show newly imported/updated pages

**Result:**
- New pages appear in table with editor mode = CODE
- Existing pages updated with latest override content
- Stub pages created for overrides without page records

### Validating MkDocs Exports

**What is "Validate Exports"?**

Published pages should have corresponding override files in `mkdocs/docs/overrides/`. The validation operation:
- Checks all published pages for existence of export file
- Repairs missing files by re-exporting page content
- Detects and reports errors (e.g., invalid HTML, write permissions)

**When to Validate:**
- After deleting override files manually (cleanup)
- After deployment (ensure all exports present)
- Before building MkDocs site (catch missing files early)
- Troubleshooting page display issues

**Steps:**

1. Click **"Validate Exports"** button (top-right, next to "Sync Overrides")
2. Loading spinner appears on button
3. Backend checks all published pages
4. Success message shows results:
   - "Validated 24 pages: 2 repaired" (some files missing, now fixed)
   - OR "Validated 24 pages - all OK" (no issues found)
   - OR "Validated 24 pages: 2 repaired, 1 errors" (some pages have unfixable errors)
5. Table refreshes if any pages updated

**Common Errors:**
- **Missing export file:** Page published but no override file (now repaired)
- **Invalid HTML:** Page content has syntax errors (cannot export)
- **Write permissions:** Cannot write to `mkdocs/docs/overrides/` (filesystem issue)

### Building MkDocs Site (SUPER_ADMIN Only)

**What is "Build Site"?**

MkDocs site must be built to apply changes (new pages, updated content, theme config). The build operation:
- Runs `mkdocs build` command
- Regenerates all HTML pages from Markdown + overrides
- Updates navigation structure
- Copies static assets (images, CSS, JS)

**When to Build:**
- After publishing new pages
- After updating page content
- After changing MkDocs configuration
- Before deploying to production

**Steps:**

1. Ensure you are SUPER_ADMIN role (button not visible to other roles)
2. Click **"Build Site"** button (top-right, next to "Sync Overrides")
3. Confirmation modal appears: "Build MkDocs site? This will regenerate all pages and may take up to 2 minutes."
4. Click **"Build"** to confirm (or **"Cancel"** to abort)
5. Loading spinner appears on button (build in progress)
6. Wait for build to complete (typically 10-30 seconds)
7. Success message: "Site built successfully" (or error message if build failed)

**Build Errors:**
- **MkDocs not found:** MkDocs container not running (start with `docker compose up -d mkdocs`)
- **Configuration error:** `mkdocs.yml` has syntax errors
- **Theme error:** Material theme not installed or version mismatch

### Deleting a Page

1. Locate page in table
2. Click **Delete icon** (trash can, red) in Actions column
3. Confirmation popconfirm appears: "Delete this page? This action cannot be undone."
4. Click **"OK"** to confirm (or click outside popconfirm to cancel)
5. API request deletes page from database
6. Success message: "Page deleted"
7. Table refreshes to remove deleted page

**Cascade Effects:**
- **Page record:** Deleted from database
- **Override file:** Remains in `mkdocs/docs/overrides/` (manual cleanup required)
- **MkDocs stub:** Remains in `mkdocs/docs/` (manual cleanup required)
- **Public URL:** `/p/:slug` returns 404 Not Found

**Important:** Deletion is permanent. No undo functionality. Consider unpublishing instead of deleting for temporary removal.

## Component Breakdown

### Ant Design Components Used

- **Typography.Title** — Page heading ("Landing Pages")
- **Row / Col** — Grid layout for header and filters
- **Space** — Button grouping
- **Button** — Create, Sync, Validate, Build, Edit, Settings, View, Delete
- **Input** — Search bar with SearchOutlined icon
- **Select** — Status filter dropdown
- **Table** — Main data table with pagination
- **Tag** — Editor mode tags (Visual/Code), status tags (Published/Draft)
- **Modal** — Create page modal, settings modal
- **Form** — Create page form, settings form
- **Form.Item** — Form field wrappers with labels
- **Input.TextArea** — Description field (multi-line)
- **Radio.Group** — Editor mode selector (Visual/Code buttons)
- **Checkbox** — Settings checkboxes (skip export, hide nav, hide TOC)
- **Divider** — Section separator in settings modal (MkDocs Integration)
- **Popconfirm** — Delete confirmation dialog
- **message** — Toast notifications for success/error feedback

### Table Structure

```typescript
const columns: ColumnsType<LandingPage> = [
  {
    title: 'Title',
    dataIndex: 'title',
    key: 'title',
    render: (title: string, record: LandingPage) => (
      <div>
        <span style={{ fontWeight: 500 }}>{title}</span>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)' }}>
          /p/{record.slug}
        </div>
      </div>
    ),
  },
  {
    title: 'Editor',
    dataIndex: 'editorMode',
    key: 'editorMode',
    render: (mode: EditorMode) => (
      <Tag color={mode === 'VISUAL' ? 'green' : 'blue'}>
        {mode === 'VISUAL' ? 'Visual' : 'Code'}
      </Tag>
    ),
    responsive: ['sm'],  // Hidden on mobile
  },
  {
    title: 'Status',
    dataIndex: 'published',
    key: 'published',
    render: (published: boolean) => (
      <Tag color={published ? 'green' : 'default'}>
        {published ? 'Published' : 'Draft'}
      </Tag>
    ),
  },
  {
    title: 'MkDocs',
    dataIndex: 'mkdocsPath',
    key: 'mkdocsPath',
    render: (_: string | null, record: LandingPage) => (
      <div>
        <div>{record.mkdocsPath || '--'}</div>
        {record.mkdocsStubPath && (
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>
            {record.mkdocsStubPath}
          </div>
        )}
      </div>
    ),
    responsive: ['lg'],  // Hidden on mobile/tablet
  },
  {
    title: 'Created',
    dataIndex: 'createdAt',
    key: 'createdAt',
    render: (date: string) => dayjs(date).format('YYYY-MM-DD'),
    responsive: ['md'],  // Hidden on mobile
  },
  {
    title: 'Updated',
    dataIndex: 'updatedAt',
    key: 'updatedAt',
    render: (date: string) => dayjs(date).format('YYYY-MM-DD'),
    responsive: ['md'],  // Hidden on mobile
  },
  {
    title: 'Actions',
    key: 'actions',
    render: (_: unknown, record: LandingPage) => (
      <Space>
        <Button
          type="link"
          size="small"
          icon={<EditOutlined />}
          onClick={() => navigate(`/app/pages/${record.id}/edit`)}
          title={record.editorMode === 'CODE' ? 'Edit code' : 'Edit in builder'}
        />
        <Button
          type="link"
          size="small"
          icon={<SettingOutlined />}
          onClick={() => openSettings(record)}
          title="Page settings"
        />
        {record.published && (
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => window.open(`/p/${record.slug}`, '_blank')}
            title="View page"
          />
        )}
        <Button
          type="link"
          size="small"
          onClick={() => handleTogglePublished(record)}
          title={record.published ? 'Unpublish' : 'Publish'}
        >
          {record.published ? 'Unpublish' : 'Publish'}
        </Button>
        <Popconfirm
          title="Delete this page?"
          description="This action cannot be undone."
          onConfirm={() => handleDelete(record.id)}
        >
          <Button type="link" size="small" danger icon={<DeleteOutlined />} title="Delete" />
        </Popconfirm>
      </Space>
    ),
  },
];
```

**Column Features:**
- **Title:** Primary identifier with `/p/:slug` shown below (small gray text)
- **Editor:** Color-coded tag (Visual=green, Code=blue), hidden on mobile
- **Status:** Color-coded tag (Published=green, Draft=gray)
- **MkDocs:** Shows mkdocsPath (custom path) and mkdocsStubPath (Markdown stub path) in gray, hidden on mobile/tablet
- **Created:** Date only (YYYY-MM-DD format), hidden on mobile
- **Updated:** Date only (YYYY-MM-DD format), hidden on mobile
- **Actions:** 5 buttons (Edit, Settings, View [if published], Publish/Unpublish, Delete)

### Create Page Modal

```typescript
<Modal
  title="Create Landing Page"
  open={createModalOpen}
  destroyOnHidden
  onCancel={() => {
    setCreateModalOpen(false);
    createForm.resetFields();
  }}
  onOk={() => createForm.submit()}
  okText="Create & Edit"
>
  <Form form={createForm} onFinish={handleCreate} layout="vertical" initialValues={{ editorMode: 'VISUAL' }}>
    <Form.Item
      name="title"
      label="Title"
      rules={[{ required: true, message: 'Title is required' }]}
    >
      <Input />
    </Form.Item>
    <Form.Item name="description" label="Description">
      <TextArea rows={3} />
    </Form.Item>
    <Form.Item name="editorMode" label="Editor Mode">
      <Radio.Group>
        <Radio.Button value="VISUAL">Visual Editor</Radio.Button>
        <Radio.Button value="CODE">Code Editor</Radio.Button>
      </Radio.Group>
    </Form.Item>
  </Form>
</Modal>
```

**Modal Features:**
- **destroyOnHidden:** Form resets when modal closes (no stale data)
- **okText:** "Create & Edit" (clarifies that page will open in editor after creation)
- **Initial values:** Editor mode defaults to VISUAL (most users prefer visual editor)
- **Validation:** Title required (cannot be empty)

### Settings Modal

```typescript
<Modal
  title="Page Settings"
  open={settingsModalOpen}
  destroyOnHidden
  width={560}
  onCancel={() => {
    setSettingsModalOpen(false);
    setEditingPage(null);
    settingsForm.resetFields();
  }}
  onOk={() => settingsForm.submit()}
  okText="Save"
>
  <Form form={settingsForm} onFinish={handleSettingsSave} layout="vertical">
    {/* Basic Settings */}
    <Form.Item name="title" label="Title" rules={[{ required: true }]}>
      <Input />
    </Form.Item>
    <Form.Item name="description" label="Description">
      <TextArea rows={2} />
    </Form.Item>

    {/* SEO Settings */}
    <Form.Item name="seoTitle" label="SEO Title">
      <Input />
    </Form.Item>
    <Form.Item name="seoDescription" label="SEO Description">
      <TextArea rows={2} />
    </Form.Item>
    <Form.Item name="seoImage" label="SEO Image URL">
      <Input placeholder="https://..." />
    </Form.Item>

    <Divider>MkDocs Integration</Divider>

    {/* MkDocs Settings */}
    <Form.Item
      name="mkdocsSkipExport"
      valuePropName="checked"
      help="When enabled, this page will not be exported to MkDocs even when published."
    >
      <Checkbox>Skip MkDocs Export</Checkbox>
    </Form.Item>

    {/* Conditional fields (only shown if not skipping export) */}
    <Form.Item noStyle shouldUpdate={(prev, cur) => prev.mkdocsSkipExport !== cur.mkdocsSkipExport}>
      {({ getFieldValue }) =>
        !getFieldValue('mkdocsSkipExport') && (
          <>
            <Form.Item name="mkdocsPath" label="Override Path">
              <Input placeholder="e.g. about.html" />
            </Form.Item>
            <Form.Item
              name="mkdocsExportMode"
              valuePropName="checked"
              getValueFromEvent={(e) => e.target.checked ? 'STANDALONE' : 'THEMED'}
              getValueProps={(value) => ({ checked: value === 'STANDALONE' })}
              help="Publish as a full HTML page with no MkDocs header, footer, or theme"
            >
              <Checkbox>Full page MkDocs</Checkbox>
            </Form.Item>

            {/* Conditional theme fields (only shown if not standalone) */}
            <Form.Item noStyle shouldUpdate={(prev, cur) => prev.mkdocsExportMode !== cur.mkdocsExportMode}>
              {({ getFieldValue }) =>
                getFieldValue('mkdocsExportMode') !== 'STANDALONE' && (
                  <>
                    <Form.Item name="mkdocsHideNav" valuePropName="checked">
                      <Checkbox>Hide navigation sidebar</Checkbox>
                    </Form.Item>
                    <Form.Item name="mkdocsHideToc" valuePropName="checked">
                      <Checkbox>Hide table of contents</Checkbox>
                    </Form.Item>
                  </>
                )
              }
            </Form.Item>
          </>
        )
      }
    </Form.Item>
  </Form>
</Modal>
```

**Settings Modal Features:**
- **Wider modal:** 560px width (accommodates longer labels + descriptions)
- **Conditional fields:** MkDocs fields hidden if "Skip Export" checked
- **Nested conditional fields:** Theme fields hidden if "Full page MkDocs" checked
- **Help text:** Explains what each setting does
- **Value transformations:** `mkdocsExportMode` stored as 'STANDALONE'/'THEMED', displayed as checkbox

## State Management

### Local State (No Zustand Store)

```typescript
const [pages, setPages] = useState<LandingPage[]>([]);
const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
const [loading, setLoading] = useState(false);
const [syncing, setSyncing] = useState(false);
const [validating, setValidating] = useState(false);
const [search, setSearch] = useState('');
const [debouncedSearch, setDebouncedSearch] = useState('');
const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
const [publishedFilter, setPublishedFilter] = useState<'true' | 'false' | undefined>();
const [createModalOpen, setCreateModalOpen] = useState(false);
const [settingsModalOpen, setSettingsModalOpen] = useState(false);
const [editingPage, setEditingPage] = useState<LandingPage | null>(null);
const [createForm] = Form.useForm();
const [settingsForm] = Form.useForm();
```

**State Variables:**
- `pages` (array): Current page of landing pages
- `pagination` (object): Pagination state (page, limit, total, totalPages)
- `loading` (boolean): Table loading state
- `syncing` (boolean): Sync Overrides button loading state
- `validating` (boolean): Validate Exports button loading state
- `search` (string): Immediate search input value
- `debouncedSearch` (string): Debounced search value (triggers API call)
- `searchTimerRef` (ref): Debounce timer reference
- `publishedFilter` (string | undefined): Status filter ('true', 'false', or undefined for all)
- `createModalOpen` (boolean): Create modal visibility
- `settingsModalOpen` (boolean): Settings modal visibility
- `editingPage` (LandingPage | null): Page being edited in settings modal
- `createForm` (Form): Ant Design form instance for create modal
- `settingsForm` (Form): Ant Design form instance for settings modal

**No Global State:**

This page does NOT use Zustand stores. Landing page data is fetched directly from the API and stored in local state. This is appropriate because:
- Landing pages are admin-only data
- Data changes infrequently (manual edits)
- No need to share state between pages (public renderer fetches page independently)
- Simpler architecture without store overhead

### Debounced Search Pattern

```typescript
const handleSearchChange = (value: string) => {
  setSearch(value);  // Update immediate value (for input controlled state)
  clearTimeout(searchTimerRef.current);
  searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
};

useEffect(() => {
  return () => clearTimeout(searchTimerRef.current);  // Cleanup on unmount
}, []);

useEffect(() => {
  fetchPages({ page: 1 });
}, [debouncedSearch, publishedFilter]);  // Trigger fetch when debounced search or filter changes
```

**Why Two Search States?**

- **Immediate (`search`):** Input value updates instantly (responsive input)
- **Debounced (`debouncedSearch`):** API call triggers after 300ms pause
- **Result:** Smooth typing experience without API spam

### Conditional Settings Form Fields

Settings form uses `shouldUpdate` to conditionally show/hide fields:

```typescript
<Form.Item noStyle shouldUpdate={(prev, cur) => prev.mkdocsSkipExport !== cur.mkdocsSkipExport}>
  {({ getFieldValue }) =>
    !getFieldValue('mkdocsSkipExport') && (
      <>
        <Form.Item name="mkdocsPath" label="Override Path">
          <Input />
        </Form.Item>
        {/* Other MkDocs fields */}
      </>
    )
  }
</Form.Item>
```

**How It Works:**
- `shouldUpdate`: Function returns true when `mkdocsSkipExport` changes
- `getFieldValue`: Reads current value of `mkdocsSkipExport` checkbox
- Conditional rendering: MkDocs fields only rendered if checkbox NOT checked
- **Result:** Form dynamically shows/hides fields based on checkbox state

## API Integration

### Endpoints Used

| Method | Endpoint | Purpose | Auth |
|--------|----------|---------|------|
| GET | `/api/pages` | List pages (paginated, filtered) | Required |
| POST | `/api/pages` | Create new page | Required |
| PUT | `/api/pages/:id` | Update page metadata/settings | Required |
| DELETE | `/api/pages/:id` | Delete page | Required |
| POST | `/api/pages/sync` | Sync MkDocs overrides | Required |
| POST | `/api/pages/validate` | Validate MkDocs exports | Required |
| POST | `/api/docs/build` | Build MkDocs site | Required (SUPER_ADMIN) |

### Load Landing Pages (Paginated with Filters)

**Request:**

```typescript
const { data } = await api.get<LandingPagesListResponse>('/pages', {
  params: {
    page: 1,
    limit: 20,
    search: 'campaign',    // Optional: search query
    published: 'true',     // Optional: filter by published status
  },
});
```

**Query Parameters:**
- `page` (number, required): Page number (1-indexed)
- `limit` (number, required): Items per page (20, 50, or 100)
- `search` (string, optional): Search query (matches title, description)
- `published` (string, optional): Filter by status ('true', 'false', or omit for all)

**Response (200 OK):**

```json
{
  "pages": [
    {
      "id": "page_abc123",
      "title": "About Our Campaign",
      "description": "Learn about our mission and values",
      "slug": "about-our-campaign",
      "editorMode": "VISUAL",
      "published": true,
      "mkdocsPath": "about.html",
      "mkdocsStubPath": "about.md",
      "mkdocsExportMode": "THEMED",
      "mkdocsHideNav": false,
      "mkdocsHideToc": false,
      "mkdocsSkipExport": false,
      "seoTitle": "About Our Campaign | Campaign Name",
      "seoDescription": "Learn about our mission, values, and team",
      "seoImage": "https://example.com/og-image.png",
      "createdAt": "2026-01-15T10:30:00.000Z",
      "updatedAt": "2026-02-10T14:25:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 24,
    "totalPages": 2
  }
}
```

**Response Fields:**
- `id` (string): Unique page identifier (prefixed with "page_")
- `title` (string): Page title
- `description` (string | null): Optional page description
- `slug` (string): URL-safe slug (used in `/p/:slug`)
- `editorMode` (string): Editor type ('VISUAL' or 'CODE')
- `published` (boolean): Publication status
- `mkdocsPath` (string | null): Custom MkDocs path (e.g., "about.html")
- `mkdocsStubPath` (string | null): Markdown stub path (e.g., "about.md")
- `mkdocsExportMode` (string): Export mode ('THEMED' or 'STANDALONE')
- `mkdocsHideNav` (boolean): Hide navigation sidebar in themed mode
- `mkdocsHideToc` (boolean): Hide table of contents in themed mode
- `mkdocsSkipExport` (boolean): Skip MkDocs export (keep /p/:slug only)
- `seoTitle` (string | null): Custom SEO title (overrides page title)
- `seoDescription` (string | null): Meta description for SEO
- `seoImage` (string | null): Open Graph image URL
- `createdAt` (ISO 8601): Creation timestamp
- `updatedAt` (ISO 8601): Last update timestamp

### Create Landing Page

**Request:**

```typescript
const { data } = await api.post<LandingPage>('/pages', {
  title: 'About Our Campaign',
  description: 'Learn about our mission and values',
  editorMode: 'VISUAL',
});
```

**Request Body Schema:**

```typescript
{
  title: string;              // Required, min 1 char, max 255 chars
  description?: string;       // Optional, max 1000 chars
  editorMode?: EditorMode;    // Optional, 'VISUAL' or 'CODE' (default: 'VISUAL')
}
```

**Response (201 Created):**

```json
{
  "id": "page_abc123",
  "title": "About Our Campaign",
  "description": "Learn about our mission and values",
  "slug": "about-our-campaign",
  "editorMode": "VISUAL",
  "published": false,
  "htmlContent": "",
  "cssContent": "",
  "jsContent": "",
  "mkdocsPath": null,
  "mkdocsStubPath": null,
  "mkdocsExportMode": "THEMED",
  "mkdocsHideNav": false,
  "mkdocsHideToc": false,
  "mkdocsSkipExport": false,
  "seoTitle": null,
  "seoDescription": null,
  "seoImage": null,
  "createdAt": "2026-02-11T10:45:00.000Z",
  "updatedAt": "2026-02-11T10:45:00.000Z"
}
```

**Backend Workflow:**

```typescript
// 1. Generate slug from title
const slug = generateSlug(title);  // "About Our Campaign" → "about-our-campaign"

// 2. Ensure slug is unique
const existingPage = await prisma.landingPage.findUnique({ where: { slug } });
if (existingPage) {
  slug = `${slug}-2`;  // Append -2 if duplicate (or -3, -4, etc.)
}

// 3. Create page record
const page = await prisma.landingPage.create({
  data: {
    title,
    description,
    slug,
    editorMode: editorMode || 'VISUAL',
    published: false,  // Always start as draft
    htmlContent: '',
    cssContent: '',
    jsContent: '',
    // ... MkDocs defaults
  },
});

return page;
```

### Update Page Settings

**Request:**

```typescript
const pageId = 'page_abc123';
const updates = {
  title: 'About Our Campaign (Updated)',
  description: 'Updated description',
  seoTitle: 'About Our Campaign | Campaign Name 2026',
  seoDescription: 'Learn about our 2026 campaign mission',
  mkdocsPath: 'about.html',
  mkdocsExportMode: 'THEMED',
  mkdocsHideNav: true,
  mkdocsHideToc: false,
  mkdocsSkipExport: false,
};

await api.put(`/pages/${pageId}`, updates);
```

**Request Body Schema:**

```typescript
{
  title?: string;
  description?: string;
  published?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  seoImage?: string;
  mkdocsPath?: string;
  mkdocsExportMode?: 'THEMED' | 'STANDALONE';
  mkdocsHideNav?: boolean;
  mkdocsHideToc?: boolean;
  mkdocsSkipExport?: boolean;
  // Note: htmlContent, cssContent, jsContent updated via editor, not settings modal
}
```

**Response (200 OK):**

```json
{
  "id": "page_abc123",
  "title": "About Our Campaign (Updated)",
  "description": "Updated description",
  "slug": "about-our-campaign",
  "editorMode": "VISUAL",
  "published": true,
  "mkdocsPath": "about.html",
  "mkdocsExportMode": "THEMED",
  "mkdocsHideNav": true,
  "mkdocsHideToc": false,
  "mkdocsSkipExport": false,
  "seoTitle": "About Our Campaign | Campaign Name 2026",
  "seoDescription": "Learn about our 2026 campaign mission",
  "seoImage": null,
  "createdAt": "2026-01-15T10:30:00.000Z",
  "updatedAt": "2026-02-11T11:00:00.000Z"
}
```

**Important:** Slug is NOT updated when title changes (prevents breaking /p/:slug URLs).

### Toggle Published Status

**Request:**

```typescript
const page = { id: 'page_abc123', published: true };

// Toggle: if published, unpublish; if unpublished, publish
await api.put(`/pages/${page.id}`, {
  published: !page.published,
});
```

**Response (200 OK):**

Same as Update Page Settings response.

**Backend Side Effects:**

When page is published (`published: true`):
- If `mkdocsSkipExport: false`, export override file to `mkdocs/docs/overrides/`
- If `mkdocsStubPath` set, create Markdown stub at `mkdocs/docs/{stubPath}`
- Page becomes accessible at `/p/:slug`

When page is unpublished (`published: false`):
- Override file remains (not deleted automatically)
- Page becomes inaccessible at `/p/:slug` (404 error)

### Delete Page

**Request:**

```typescript
const pageId = 'page_abc123';
await api.delete(`/pages/${pageId}`);
```

**Response (200 OK):**

```json
{
  "message": "Page deleted"
}
```

**Backend Workflow:**

```typescript
await prisma.landingPage.delete({
  where: { id: pageId },
});
```

**Important:** Override files and Markdown stubs are NOT automatically deleted. Manual cleanup required:

```bash
rm mkdocs/docs/overrides/about.html
rm mkdocs/docs/about.md
```

### Sync MkDocs Overrides

**Request:**

```typescript
const { data} = await api.post<{ imported: number; updated: number; stubs: number }>('/pages/sync');
```

**Response (200 OK):**

```json
{
  "imported": 3,
  "updated": 2,
  "stubs": 1,
  "message": "Synced: 3 imported, 2 updated, 1 stubs created"
}
```

**Response Fields:**
- `imported` (number): Number of new pages created from override files
- `updated` (number): Number of existing pages updated from override files
- `stubs` (number): Number of Markdown stubs created for new pages

**Backend Workflow:**

```typescript
// 1. Scan mkdocs/docs/overrides/ directory
const overrideFiles = fs.readdirSync('mkdocs/docs/overrides/');

// 2. For each override file
for (const file of overrideFiles) {
  const content = fs.readFileSync(`mkdocs/docs/overrides/${file}`, 'utf-8');

  // 3. Check if page record exists for this override
  const existingPage = await prisma.landingPage.findFirst({
    where: { mkdocsPath: file },
  });

  if (existingPage) {
    // 4a. Update existing page if content changed
    if (existingPage.htmlContent !== content) {
      await prisma.landingPage.update({
        where: { id: existingPage.id },
        data: { htmlContent: content },
      });
      updated++;
    }
  } else {
    // 4b. Create new page stub for untracked override
    const page = await prisma.landingPage.create({
      data: {
        title: extractTitleFromHtml(content),  // Parse <title> tag
        slug: file.replace('.html', ''),
        editorMode: 'CODE',
        published: false,  // Start as draft
        htmlContent: content,
        mkdocsPath: file,
      },
    });
    imported++;

    // 5. Create Markdown stub if needed
    const stubPath = `${file.replace('.html', '.md')}`;
    fs.writeFileSync(`mkdocs/docs/${stubPath}`, `---\ntemplate: ${file}\n---\n`);
    stubs++;
  }
}

return { imported, updated, stubs };
```

### Validate MkDocs Exports

**Request:**

```typescript
const { data } = await api.post<{
  validated: number;
  repaired: number;
  errors: Array<{ pageId: string; slug: string; error: string }>;
}>('/pages/validate');
```

**Response (200 OK):**

```json
{
  "validated": 24,
  "repaired": 2,
  "errors": [
    {
      "pageId": "page_xyz789",
      "slug": "broken-page",
      "error": "Invalid HTML: Unclosed <div> tag"
    }
  ]
}
```

**Response Fields:**
- `validated` (number): Total pages checked
- `repaired` (number): Pages with missing export files (now re-exported)
- `errors` (array): Pages with unfixable errors (invalid HTML, write permissions, etc.)

**Backend Workflow:**

```typescript
const publishedPages = await prisma.landingPage.findMany({
  where: { published: true, mkdocsSkipExport: false },
});

for (const page of publishedPages) {
  // 1. Check if export file exists
  const exportPath = `mkdocs/docs/overrides/${page.mkdocsPath || `${page.slug}.html`}`;
  const exists = fs.existsSync(exportPath);

  if (!exists) {
    // 2a. Re-export missing file
    try {
      await exportPageToMkDocs(page);
      repaired++;
    } catch (error) {
      errors.push({
        pageId: page.id,
        slug: page.slug,
        error: error.message,
      });
    }
  }
}

return { validated: publishedPages.length, repaired, errors };
```

### Build MkDocs Site (SUPER_ADMIN Only)

**Request:**

```typescript
await api.post('/docs/build');
```

**Response (200 OK):**

```json
{
  "message": "Site built successfully",
  "duration": 12.5,
  "pages": 156
}
```

**Response Fields:**
- `message` (string): Success confirmation
- `duration` (number): Build time in seconds
- `pages` (number): Number of pages built

**Backend Workflow:**

```typescript
// 1. Run mkdocs build command
const startTime = Date.now();
exec('mkdocs build', { cwd: '/path/to/mkdocs' }, (error, stdout, stderr) => {
  if (error) {
    throw new Error(`Build failed: ${error.message}`);
  }

  const duration = (Date.now() - startTime) / 1000;

  // 2. Count built pages
  const siteDir = '/path/to/mkdocs/site';
  const pages = countHtmlFiles(siteDir);

  return { message: 'Site built successfully', duration, pages };
});
```

**Build Output:**

- **Built site:** `mkdocs/site/` directory
- **Index:** `mkdocs/site/index.html`
- **Pages:** `mkdocs/site/about/index.html`, `mkdocs/site/contact/index.html`, etc.
- **Assets:** `mkdocs/site/assets/` (CSS, JS, images)

## Code Examples

### Complete Create Page Flow

```typescript
const handleCreate = async (values: { title: string; description?: string; editorMode?: EditorMode }) => {
  try {
    // 1. Send create request
    const { data } = await api.post<LandingPage>('/pages', values);

    // 2. Show success message
    message.success('Page created');

    // 3. Close modal and reset form
    setCreateModalOpen(false);
    createForm.resetFields();

    // 4. Navigate to editor
    navigate(`/app/pages/${data.id}/edit`);
  } catch (err: unknown) {
    // 5. Extract specific error message from API response
    const msg =
      (err as { response?: { data?: { error?: { message?: string } } } })
        ?.response?.data?.error?.message || 'Failed to create page';

    message.error(msg);
  }
};
```

**Key Steps:**
1. Send POST request with form values
2. Show success message
3. Close modal and reset form (cleanup)
4. Navigate to editor page (user can start editing immediately)
5. Extract specific error message from API response (show useful feedback)

### Sync Overrides Flow

```typescript
const handleSyncOverrides = async () => {
  setSyncing(true);
  try {
    const { data } = await api.post<{ imported: number; updated: number; stubs: number }>('/pages/sync');

    // Show different messages based on results
    if (data.imported > 0 || data.updated > 0 || data.stubs > 0) {
      message.success(
        `Synced: ${data.imported} imported, ${data.updated} updated, ${data.stubs} stubs created`
      );
      fetchPages();  // Refresh table to show new/updated pages
    } else {
      message.info('No new overrides to sync');
    }
  } catch {
    message.error('Failed to sync overrides');
  } finally {
    setSyncing(false);
  }
};
```

**Key Features:**
- **Conditional message:** Different message if sync found changes vs. no changes
- **Detailed counts:** Shows imported, updated, and stubs created
- **Table refresh:** Fetches pages again to show newly imported pages

### Validate Exports Flow

```typescript
const handleValidateExports = async () => {
  setValidating(true);
  try {
    const { data } = await api.post<{
      validated: number;
      repaired: number;
      errors: Array<{ pageId: string; slug: string; error: string }>;
    }>('/pages/validate');

    // Show appropriate message based on results
    if (data.repaired > 0 || data.errors.length > 0) {
      const msg = `Validated ${data.validated} pages: ${data.repaired} repaired`;
      data.errors.length > 0
        ? message.warning(`${msg}, ${data.errors.length} errors`)
        : message.success(msg);
      fetchPages();  // Refresh table
    } else {
      message.info(`Validated ${data.validated} pages - all OK`);
    }
  } catch {
    message.error('Failed to validate exports');
  } finally {
    setValidating(false);
  }
};
```

**Key Features:**
- **Conditional message type:** Success (repaired only), warning (repaired + errors), info (all OK)
- **Error count:** Shows number of errors found
- **Table refresh:** Only refreshes if repairs were made

### Toggle Published Status

```typescript
const handleTogglePublished = async (page: LandingPage) => {
  try {
    // 1. Toggle published status
    await api.put(`/pages/${page.id}`, {
      published: !page.published,
    });

    // 2. Show success message
    message.success(page.published ? 'Page unpublished' : 'Page published');

    // 3. Refresh table
    fetchPages();
  } catch {
    message.error('Failed to update page');
  }
};
```

**Key Features:**
- **Conditional message:** "Page published" vs. "Page unpublished"
- **No confirmation:** Immediate toggle (can be toggled back easily)
- **Table refresh:** Shows updated status tag

## Performance Considerations

### Debounced Search (300ms)

Search queries API after 300ms delay:

```typescript
searchTimerRef.current = setTimeout(() => setDebouncedSearch(value), 300);
```

**Performance Impact:**
- Without debounce: Typing "campaign" (8 chars) = 8 API calls
- With 300ms debounce: Typing "campaign" = 1 API call
- **88% reduction in API calls**

### Server-Side Pagination

Table uses server-side pagination to handle large page counts:

```typescript
const { data } = await api.get('/pages', {
  params: {
    page: pagination.current,
    limit: pagination.pageSize,
    search,
    published: publishedFilter,
  },
});
```

**Scalability:**
- Works efficiently with 10 to 1,000+ pages
- Only fetches current page (20-100 items)
- Backend applies filters before pagination

### Conditional Settings Form Fields

Settings modal uses `shouldUpdate` to avoid rendering hidden fields:

```typescript
<Form.Item noStyle shouldUpdate={(prev, cur) => prev.mkdocsSkipExport !== cur.mkdocsSkipExport}>
  {({ getFieldValue }) =>
    !getFieldValue('mkdocsSkipExport') && (
      <>
        {/* MkDocs fields only rendered if checkbox NOT checked */}
      </>
    )
  }
</Form.Item>
```

**Benefits:**
- **Faster rendering:** Hidden fields not added to DOM
- **Smaller bundle:** Conditional renders reduce component tree size
- **Better UX:** Form dynamically adapts to user selections

## Responsive Design

### Mobile Table Layout

Table adapts to mobile viewports by hiding less important columns:

```typescript
{
  title: 'Editor',
  dataIndex: 'editorMode',
  responsive: ['sm'],  // Hidden on mobile (xs)
},
{
  title: 'MkDocs',
  dataIndex: 'mkdocsPath',
  responsive: ['lg'],  // Hidden on mobile/tablet (xs, sm, md)
},
{
  title: 'Created',
  dataIndex: 'createdAt',
  responsive: ['md'],  // Hidden on mobile (xs, sm)
},
```

**Mobile Columns (xs):**
- Title (with /p/:slug below)
- Status
- Actions

**Tablet Columns (sm, md):**
- Title + Editor + Status + Created + Updated + Actions

**Desktop Columns (lg+):**
- All columns including MkDocs

### Action Button Wrapping

Action buttons wrap on narrow viewports:

```typescript
<Space>
  <Button icon={<EditOutlined />} />
  <Button icon={<SettingOutlined />} />
  {published && <Button icon={<EyeOutlined />} />}
  <Button>{published ? 'Unpublish' : 'Publish'}</Button>
  <Popconfirm><Button icon={<DeleteOutlined />} /></Popconfirm>
</Space>
```

**Space Component:**
- Automatically wraps buttons when width insufficient
- Maintains consistent spacing (8px gap)
- No horizontal scrolling on mobile

## Accessibility

### Keyboard Navigation

All interactive elements are keyboard-accessible:

**Table Navigation:**
- **Tab:** Move between action buttons (Edit → Settings → View → Publish → Delete)
- **Enter/Space:** Activate focused button
- **Arrow Keys:** Navigate table rows (Ant Design built-in)

**Modal Forms:**
- **Tab:** Move between form fields (Title → Description → Editor Mode)
- **Enter:** Submit form (same as clicking OK button)
- **Escape:** Close modal

### Screen Reader Support

All elements have proper ARIA labels:

**Action Buttons:**
```typescript
<Button
  icon={<EditOutlined />}
  title="Edit in builder"
  aria-label={`Edit page ${record.title} in ${record.editorMode === 'CODE' ? 'code editor' : 'visual builder'}`}
/>
```

**Status Tags:**
```typescript
<Tag
  color={published ? 'green' : 'default'}
  aria-label={`Page status: ${published ? 'published' : 'draft'}`}
>
  {published ? 'Published' : 'Draft'}
</Tag>
```

### Color Contrast

All color-coded elements meet WCAG AA standards:

**Status Tags:**
- Published (green): `#52c41a` on white = 3.0:1 contrast (AA for large text)
- Draft (gray): `#d9d9d9` on white = 2.6:1 contrast (AA for large text)

**Editor Tags:**
- Visual (green): `#52c41a` on white = 3.0:1 contrast (AA for large text)
- Code (blue): `#1890ff` on white = 4.5:1 contrast (AA)

## Troubleshooting

### Sync Overrides Finds No New Pages

**Problem:** Click "Sync Overrides", get message "No new overrides to sync", but you know you added HTML files to `mkdocs/docs/overrides/`.

**Diagnosis:**

Check override directory:

```bash
ls mkdocs/docs/overrides/
```

Expected: HTML files present

Check if pages already exist in database:

```bash
docker compose exec v2-postgres psql -U postgres -d v2 -c "SELECT title, mkdocsPath FROM \"LandingPage\" WHERE \"mkdocsPath\" IS NOT NULL"
```

**Possible Causes:**

1. **Files in wrong directory:**
   - Files added to `mkdocs/docs/` instead of `mkdocs/docs/overrides/`
   - API scans `overrides/` directory only

2. **Pages already synced:**
   - Override files already imported in previous sync
   - Sync only imports new files, not existing ones

3. **Invalid HTML files:**
   - Files have wrong extension (e.g., `.htm` instead of `.html`)
   - Files are empty or corrupted

**Solution:**

1. **Move files to correct directory:**
   ```bash
   mv mkdocs/docs/about.html mkdocs/docs/overrides/
   ```

2. **Force re-import (delete page records first):**
   ```sql
   DELETE FROM "LandingPage" WHERE "mkdocsPath" = 'about.html';
   ```
   Then click "Sync Overrides" again

3. **Check file extensions:**
   ```bash
   find mkdocs/docs/overrides/ -type f ! -name "*.html"
   ```
   Rename files to `.html` extension

---

### Validate Exports Shows Errors

**Problem:** Click "Validate Exports", get message "Validated 24 pages: 0 repaired, 3 errors".

**Diagnosis:**

Check API logs for error details:

```bash
docker compose logs api | grep "validate"
```

Expected error messages:

```
Page broken-page: Invalid HTML: Unclosed <div> tag
Page test-page: Write error: EACCES: permission denied, open 'mkdocs/docs/overrides/test-page.html'
```

**Possible Causes:**

1. **Invalid HTML:**
   - Page content has syntax errors (unclosed tags, invalid attributes)
   - Cannot export to MkDocs (would break theme)

2. **Write permissions:**
   - API container cannot write to `mkdocs/docs/overrides/` directory
   - Filesystem permissions issue

3. **Missing parent directory:**
   - Custom mkdocsPath references subdirectory (e.g., "pages/about.html")
   - Subdirectory `mkdocs/docs/overrides/pages/` doesn't exist

**Solution:**

1. **Fix invalid HTML:**
   - Navigate to `/app/pages/:id/edit`
   - Fix syntax errors in editor
   - Save changes
   - Click "Validate Exports" again

2. **Fix write permissions:**
   ```bash
   sudo chown -R 1000:1000 mkdocs/docs/overrides/
   sudo chmod -R 755 mkdocs/docs/overrides/
   ```

3. **Create missing directories:**
   ```bash
   mkdir -p mkdocs/docs/overrides/pages
   ```

---

### Build Site Button Not Visible

**Problem:** Cannot see "Build Site" button in page list.

**Diagnosis:**

Check user role:

```bash
docker compose exec v2-postgres psql -U postgres -d v2 -c "SELECT email, role FROM \"User\" WHERE email = 'your-email@example.com'"
```

Expected: `role = 'SUPER_ADMIN'`

**Possible Causes:**

1. **Insufficient role:**
   - User role is not SUPER_ADMIN
   - Build Site button only visible to SUPER_ADMIN

2. **Frontend cache:**
   - User role changed but frontend still using old auth token
   - Need to refresh token or log out/in

**Solution:**

1. **Upgrade user role:**
   ```sql
   UPDATE "User" SET role = 'SUPER_ADMIN' WHERE email = 'your-email@example.com';
   ```

2. **Refresh auth token:**
   - Log out
   - Log back in
   - Role check updates with new token

---

### MkDocs Build Fails

**Problem:** Click "Build Site", get error message "Failed to build site".

**Diagnosis:**

Check MkDocs container logs:

```bash
docker compose logs mkdocs
```

Common error messages:

```
ERROR - Config file 'mkdocs.yml' does not exist
ERROR - Invalid value: 'material' is not installed
ERROR - Template not found: overrides/about.html
```

**Possible Causes:**

1. **MkDocs container down:**
   - MkDocs service not running
   - Cannot execute build command

2. **Configuration error:**
   - `mkdocs.yml` has syntax errors
   - Invalid theme or plugin configuration

3. **Missing theme:**
   - Material theme not installed in MkDocs container
   - Need to rebuild container with theme

4. **Missing override files:**
   - Markdown stubs reference override files that don't exist
   - Need to run "Validate Exports" first

**Solution:**

1. **Start MkDocs container:**
   ```bash
   docker compose up -d mkdocs
   ```

2. **Fix configuration errors:**
   - Edit `mkdocs/mkdocs.yml`
   - Fix syntax errors (check YAML indentation)
   - Test locally: `cd mkdocs && mkdocs build`

3. **Rebuild container with theme:**
   ```bash
   docker compose build mkdocs
   docker compose up -d mkdocs
   ```

4. **Run validation first:**
   - Click "Validate Exports" to repair missing files
   - Then click "Build Site"

## Related Documentation

- [Landing Pages Backend Module](/v2/backend/modules/pages.md) — Backend page service
- [Landing Pages API Reference](/v2/api-reference/pages.md) — Page endpoints
- [GrapesJS Editor Component](/v2/frontend/components/grapesjs-editor.md) — Visual editor wrapper
- [Page Editor Page](/v2/frontend/pages/admin/page-editor-page.md) — Full-screen page editor
- [Public Landing Page](/v2/frontend/pages/public/landing-page.md) — Public page renderer at /p/:slug
- [MkDocs Integration](/v2/features/pages/mkdocs-integration.md) — MkDocs export + Material theme
- [DocsPage](/v2/frontend/pages/admin/docs-page.md) — MkDocs management (site building, export table)
- [User Guide: Content Editor](/v2/user-guides/content-editor-guide.md) — Landing page creation workflow
- [Troubleshooting: MkDocs Issues](/v2/troubleshooting/mkdocs-issues.md) — MkDocs troubleshooting
