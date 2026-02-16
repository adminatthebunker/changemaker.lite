# MkDocsSettingsPage

## Overview

**File:** `admin/src/pages/MkDocsSettingsPage.tsx`

**Route:** `/app/docs/settings`

**Role Requirements:** `SUPER_ADMIN` only

**Purpose:** Comprehensive MkDocs configuration editor providing four different interfaces for managing documentation site settings, navigation structure, raw YAML configuration, and static site builds. This page serves as the central control panel for the documentation system.

**Key Features:**
- Four-tab interface (Settings, Navigation, YAML Editor, Build)
- Visual form-based settings editor with validation
- Interactive drag-and-drop navigation tree builder
- Raw YAML editor with syntax highlighting and keyboard shortcuts
- Orphaned file detection and management
- Campaign link integration
- Static site build triggering
- Mobile-responsive YAML editor warning

**Layout:** Full AppLayout with sidebar navigation

**Dependencies:**
- Ant Design v5 (Form, Input, Switch, Tree, Modal, Button, Card, Tabs, Alert, Typography, message)
- @monaco-editor/react for YAML editing
- yaml library for parsing/stringifying
- dayjs for date formatting
- react-beautiful-dnd for drag-and-drop (tree operations)

---

## Features

### 1. Settings Tab (Form-Based Configuration)

**Form Fields:**
- **Site Name** (Input) - Documentation site title
- **Site URL** (Input.TextArea) - Public site URL
- **Site Description** (Input.TextArea) - Site meta description
- **Site Author** (Input) - Author attribution
- **Copyright** (Input) - Copyright notice
- **Repo URL** (Input) - GitHub repository URL
- **Repo Name** (Input) - Repository display name
- **Edit URI** (Input) - Edit page URI pattern
- **Theme Name** (Input) - MkDocs theme selection
- **Primary Color** (Input) - Theme primary color (hex)
- **Accent Color** (Input) - Theme accent color (hex)
- **Features** (dynamic tag input) - Theme feature toggles
- **Plugins** (dynamic tag input) - MkDocs plugins
- **Markdown Extensions** (dynamic tag input) - Markdown extension list
- **Extra CSS** (dynamic tag input) - Additional CSS file paths
- **Extra JavaScript** (dynamic tag input) - Additional JS file paths

**Validation:**
- URL fields validated for proper format
- Color fields validated for hex format (#RRGGBB)
- Required fields enforced (site name, theme)

### 2. Navigation Tab (Visual Tree Builder)

**Navigation Tree:**
- Hierarchical tree view of site navigation structure
- Drag-and-drop reordering (via react-beautiful-dnd)
- Section/page distinction (folder icons vs file icons)
- Expandable/collapsible sections
- Edit titles inline
- Add/remove navigation items
- Orphaned file detection

**Orphaned Files Section:**
- Separate panel showing markdown files not in navigation
- Drag files from orphaned list to navigation tree
- One-click "Add to Navigation" buttons
- File path display with relative paths

**Campaign Link Integration:**
- Dedicated "Add Campaign Link" button
- Fetches active campaigns via API
- Generates campaign page links automatically
- Inserts into navigation tree

### 3. YAML Editor Tab (Raw Configuration)

**Monaco Editor:**
- Full YAML syntax highlighting
- 600px height
- Auto-formatting on save
- Keyboard shortcuts:
  - `Ctrl+S` / `Cmd+S` - Save changes
  - `Ctrl+F` - Find
  - `Ctrl+H` - Find and replace

**Custom YAML Parsing:**
- Handles Python tags (e.g., `!relative $config_dir/includes`)
- Preserves tag structure during parse/stringify
- Error handling for invalid YAML

**Mobile Warning:**
- Detects mobile devices with `Grid.useBreakpoint()`
- Shows warning Alert if `!screens.md`
- Recommends using desktop for YAML editing

### 4. Build Tab (Static Site Generation)

**Build Trigger:**
- Manual build button
- Builds MkDocs static site
- Shows success/error messages
- Displays build timestamp (last successful build)

**Build Status:**
- Last build date (formatted with dayjs)
- Build in progress indicator
- Build error display

---

## User Workflow

### Editing Basic Settings

1. **Navigate to MkDocs Settings:**
   - Click "Documentation" → "MkDocs Settings" in sidebar
   - Page loads with 4 tabs at top

2. **Select Settings Tab:**
   - First tab is active by default
   - Shows form with ~15 fields

3. **Edit Site Information:**
   - Update site name: "Changemaker Lite Documentation"
   - Update site description
   - Set author name
   - Configure copyright notice

4. **Configure Repository Links:**
   - Enter GitHub repository URL
   - Set repository name (e.g., "changemaker-lite")
   - Configure edit URI pattern (e.g., "edit/main/docs/")

5. **Customize Theme:**
   - Select theme name (e.g., "material")
   - Set primary color (hex, e.g., "#1976d2")
   - Set accent color (hex, e.g., "#f50057")
   - Add theme features as tags:
     - Type "navigation.tabs" and press Enter
     - Type "toc.integrate" and press Enter
     - Repeat for other features

6. **Configure Plugins:**
   - Add plugins as tags:
     - "search"
     - "minify"
     - "git-revision-date-localized"
   - Click X on tags to remove

7. **Add Markdown Extensions:**
   - Add extensions as tags:
     - "pymdownx.highlight"
     - "pymdownx.superfences"
     - "admonition"

8. **Save Settings:**
   - Click "Save Changes" button at bottom
   - Success message appears
   - Settings persisted to database

### Building Navigation Structure

1. **Navigate to Navigation Tab:**
   - Click "Navigation" tab (second tab)
   - Tree view loads with current navigation

2. **Understand Tree Structure:**
   - **Sections:** Items with children (folder icon)
     - Example: "Getting Started" with sub-pages
   - **Pages:** Leaf items (file icon)
     - Example: "Installation.md"
   - **Expandable:** Click arrow to expand/collapse sections

3. **Reorder Items (Drag and Drop):**
   - Click and hold on navigation item
   - Drag to new position
   - Drop to reorder
   - Changes saved automatically

4. **Add New Section:**
   - Click "Add Section" button
   - Modal appears
   - Enter section title (e.g., "API Reference")
   - Click "Create"
   - New section appears in tree

5. **Add New Page:**
   - Click "Add Page" button
   - Modal appears
   - Enter page title (e.g., "Authentication API")
   - Enter file path (e.g., "api/authentication.md")
   - Click "Create"
   - New page appears in tree

6. **Edit Navigation Item:**
   - Click "Edit" icon next to item
   - Modal appears with title field
   - Update title
   - Click "Save"

7. **Remove Navigation Item:**
   - Click "Delete" icon next to item
   - Confirmation modal appears
   - Click "Confirm" to remove
   - Item removed from navigation (file remains on disk)

8. **Handle Orphaned Files:**
   - Scroll to "Orphaned Files" section at bottom
   - See list of markdown files not in navigation
   - Two options per file:
     - **Drag to tree:** Click and drag file to navigation tree
     - **Add button:** Click "Add to Navigation" for default placement
   - File moves from orphaned list to navigation tree

9. **Add Campaign Links:**
   - Click "Add Campaign Link" button
   - Modal appears with campaign dropdown
   - Select active campaign from list
   - Click "Add"
   - Campaign link inserted into navigation with auto-generated path

10. **Save Navigation:**
    - Click "Save Navigation" button at bottom
    - Navigation structure persisted
    - MkDocs site rebuilt with new structure

### Advanced YAML Editing

1. **Navigate to YAML Editor Tab:**
   - Click "YAML Editor" tab (third tab)
   - Monaco editor loads with current mkdocs.yml content

2. **Check Mobile Warning:**
   - If on mobile device, warning Alert shows:
     - "YAML Editor is best used on desktop"
     - "Consider using Settings or Navigation tabs instead"

3. **Edit Raw YAML:**
   - Click in editor to position cursor
   - Edit YAML directly:
     ```yaml
     site_name: Changemaker Lite Documentation
     site_url: https://docs.cmlite.org
     theme:
       name: material
       palette:
         primary: blue
         accent: pink
       features:
         - navigation.tabs
         - toc.integrate
     ```

4. **Use Keyboard Shortcuts:**
   - **Ctrl+S (Cmd+S on Mac):** Save changes immediately
   - **Ctrl+F:** Open find dialog
   - **Ctrl+H:** Open find and replace dialog
   - **Ctrl+Z:** Undo
   - **Ctrl+Y:** Redo

5. **Handle Python Tags:**
   - Editor preserves custom Python tags:
     ```yaml
     nav:
       - Home: !relative $config_dir/index.md
     ```
   - Tags preserved during parse/stringify cycle

6. **Save YAML:**
   - Click "Save Changes" button below editor
   - OR press Ctrl+S keyboard shortcut
   - Success message appears
   - YAML validated and saved to database

7. **Handle YAML Errors:**
   - If YAML is invalid, error message appears:
     - "Invalid YAML syntax"
     - Shows line number of error
   - Fix syntax and try saving again

### Building Static Site

1. **Navigate to Build Tab:**
   - Click "Build" tab (fourth tab)
   - Build status card loads

2. **Check Last Build:**
   - See "Last Build" timestamp
   - Example: "Built 2 hours ago"

3. **Trigger New Build:**
   - Click "Build Site" button
   - Button shows loading spinner
   - Build starts in background

4. **Monitor Build Progress:**
   - "Building..." status appears
   - Wait 10-30 seconds for build to complete

5. **View Build Result:**
   - Success: Green checkmark, "Build completed successfully"
   - Error: Red X, error message displayed

6. **Access Built Site:**
   - Built site served at `http://localhost:4001` (production)
   - Or `http://localhost:4003` (dev server)

---

## Component Breakdown

### Main Component Structure

```typescript
const MkDocsSettingsPage: React.FC = () => {
  // State
  const [activeTab, setActiveTab] = useState<'settings' | 'navigation' | 'yaml' | 'build'>('settings');
  const [config, setConfig] = useState<MkDocsConfig | null>(null);
  const [navStructure, setNavStructure] = useState<NavItem[]>([]);
  const [orphanedFiles, setOrphanedFiles] = useState<string[]>([]);
  const [yamlContent, setYamlContent] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [building, setBuilding] = useState(false);
  const [lastBuild, setLastBuild] = useState<string | null>(null);

  // Form instance for Settings tab
  const [form] = Form.useForm();

  // Responsive breakpoints
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  // Load configuration on mount
  useEffect(() => {
    loadConfig();
  }, []);

  return (
    <div>
      <Typography.Title level={2}>MkDocs Settings</Typography.Title>

      <Tabs activeKey={activeTab} onChange={setActiveTab}>
        <Tabs.TabPane tab="Settings" key="settings">
          {/* Form-based settings editor */}
        </Tabs.TabPane>

        <Tabs.TabPane tab="Navigation" key="navigation">
          {/* Tree-based navigation builder */}
        </Tabs.TabPane>

        <Tabs.TabPane tab="YAML Editor" key="yaml">
          {/* Monaco YAML editor */}
        </Tabs.TabPane>

        <Tabs.TabPane tab="Build" key="build">
          {/* Static site build trigger */}
        </Tabs.TabPane>
      </Tabs>
    </div>
  );
};
```

### Ant Design Components Used

1. **Tabs** - Four-tab interface switcher
2. **Form** - Settings form with validation
3. **Input** / **Input.TextArea** - Text field inputs
4. **Switch** - Boolean toggles
5. **Select** - Dropdown selections (used in modals)
6. **Tree** - Hierarchical navigation tree view
7. **Button** - Action buttons (Save, Add, Delete, Build)
8. **Modal** - Dialogs for add/edit operations
9. **Card** - Content containers for each tab
10. **Alert** - Warning messages (mobile YAML editor, orphaned files)
11. **Typography.Title** - Page heading
12. **Typography.Text** - Descriptive text
13. **message** - Toast notifications (save success/error)
14. **Space** - Component spacing
15. **Divider** - Visual separators
16. **Tag** - Closable tags for arrays (features, plugins, etc.)

### Monaco Editor Configuration

```typescript
<Editor
  height="600px"
  defaultLanguage="yaml"
  value={yamlContent}
  onChange={(value) => setYamlContent(value || '')}
  theme="vs-dark"
  options={{
    minimap: { enabled: false },
    fontSize: 14,
    wordWrap: 'on',
    automaticLayout: true,
    scrollBeyondLastLine: false,
    renderWhitespace: 'selection',
  }}
  onMount={(editor) => {
    // Register Ctrl+S keyboard shortcut
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      handleSaveYAML();
    });
  }}
/>
```

### Navigation Tree Structure

```typescript
interface NavItem {
  key: string;
  title: string;
  children?: NavItem[];
  file?: string;  // File path for pages (leaves)
}

// Example navigation structure
const navStructure: NavItem[] = [
  {
    key: '1',
    title: 'Getting Started',
    children: [
      { key: '1-1', title: 'Installation', file: 'getting-started/installation.md' },
      { key: '1-2', title: 'Quick Start', file: 'getting-started/quick-start.md' },
    ],
  },
  {
    key: '2',
    title: 'API Reference',
    children: [
      { key: '2-1', title: 'Authentication', file: 'api/authentication.md' },
      { key: '2-2', title: 'Users', file: 'api/users.md' },
    ],
  },
];
```

### Custom YAML Parser (Python Tag Handling)

```typescript
import yaml from 'yaml';

// Custom YAML parser that preserves Python tags
const parseYAML = (yamlString: string): any => {
  try {
    // Parse with yaml library (supports tags)
    const parsed = yaml.parse(yamlString);
    return parsed;
  } catch (error) {
    console.error('YAML parse error:', error);
    throw new Error('Invalid YAML syntax');
  }
};

// Custom YAML stringifier
const stringifyYAML = (obj: any): string => {
  try {
    return yaml.stringify(obj, {
      indent: 2,
      lineWidth: 0,  // No line wrapping
    });
  } catch (error) {
    console.error('YAML stringify error:', error);
    throw new Error('Failed to stringify YAML');
  }
};

// Example: Parsing YAML with Python tags
const yamlWithTags = `
nav:
  - Home: !relative $config_dir/index.md
  - API: !relative $config_dir/api/index.md
`;

const parsed = parseYAML(yamlWithTags);
// Tags preserved as special objects
```

---

## State Management

### Local Component State (useState)

**No Zustand stores used** - All state managed locally with React hooks.

```typescript
// Active tab state
const [activeTab, setActiveTab] = useState<'settings' | 'navigation' | 'yaml' | 'build'>('settings');

// Configuration state (loaded from API)
const [config, setConfig] = useState<MkDocsConfig | null>(null);

// Navigation structure state
const [navStructure, setNavStructure] = useState<NavItem[]>([]);

// Orphaned files state
const [orphanedFiles, setOrphanedFiles] = useState<string[]>([]);

// YAML editor content state
const [yamlContent, setYamlContent] = useState<string>('');

// Loading states
const [loading, setLoading] = useState(false);      // Initial load
const [saving, setSaving] = useState(false);        // Save operation
const [building, setBuilding] = useState(false);    // Build operation

// Last build timestamp
const [lastBuild, setLastBuild] = useState<string | null>(null);

// Form instance (Ant Design)
const [form] = Form.useForm();

// Responsive breakpoints
const screens = Grid.useBreakpoint();
const isMobile = !screens.md;
```

### State Flow

1. **Component Mounts:**
   - `loadConfig()` called in `useEffect`
   - Fetches MkDocs config via `GET /api/docs/config`
   - Sets `config`, `navStructure`, `orphanedFiles`, `yamlContent`
   - Sets `form` field values

2. **User Edits Settings Tab:**
   - Form fields update `form` state (Ant Design managed)
   - Click "Save Changes" → `handleSaveSettings()`
   - Gets values from `form.getFieldsValue()`
   - Sends `PUT /api/docs/config` with updated config
   - Re-fetches config on success

3. **User Edits Navigation Tab:**
   - Drag-and-drop updates `navStructure` state
   - Add/edit/delete modals update `navStructure`
   - Click "Save Navigation" → `handleSaveNavigation()`
   - Sends `PUT /api/docs/config` with updated nav structure
   - Re-fetches config on success

4. **User Edits YAML Tab:**
   - Monaco editor updates `yamlContent` state on change
   - Click "Save Changes" or Ctrl+S → `handleSaveYAML()`
   - Parses YAML to validate
   - Sends `PUT /api/docs/config` with parsed YAML object
   - Re-fetches config on success

5. **User Triggers Build:**
   - Click "Build Site" → `handleBuild()`
   - Sets `building` to `true`
   - Sends `POST /api/docs/build`
   - Sets `building` to `false` on completion
   - Updates `lastBuild` timestamp

---

## API Integration

### Endpoints Used

1. **GET /api/docs/config** - Fetch MkDocs configuration
2. **PUT /api/docs/config** - Update MkDocs configuration
3. **POST /api/docs/build** - Trigger static site build
4. **GET /api/influence/campaigns** - Fetch active campaigns (for campaign link insertion)
5. **GET /api/docs/orphaned-files** - Fetch markdown files not in navigation

### API Client

```typescript
import { api } from '@/lib/api';

// All requests use authenticated API client with automatic token refresh
```

### Example API Calls

#### 1. Load Configuration

```typescript
const loadConfig = async () => {
  try {
    setLoading(true);
    const response = await api.get('/api/docs/config');
    const configData = response.data.data;

    // Set configuration state
    setConfig(configData);

    // Set navigation structure
    setNavStructure(configData.nav || []);

    // Set orphaned files
    setOrphanedFiles(configData.orphanedFiles || []);

    // Set YAML content
    const yamlString = stringifyYAML(configData);
    setYamlContent(yamlString);

    // Populate form fields
    form.setFieldsValue({
      site_name: configData.site_name,
      site_url: configData.site_url,
      site_description: configData.site_description,
      site_author: configData.site_author,
      copyright: configData.copyright,
      repo_url: configData.repo_url,
      repo_name: configData.repo_name,
      edit_uri: configData.edit_uri,
      theme_name: configData.theme?.name,
      theme_primary: configData.theme?.palette?.primary,
      theme_accent: configData.theme?.palette?.accent,
      theme_features: configData.theme?.features || [],
      plugins: configData.plugins || [],
      markdown_extensions: configData.markdown_extensions || [],
      extra_css: configData.extra_css || [],
      extra_javascript: configData.extra_javascript || [],
    });

    // Set last build timestamp
    setLastBuild(configData.last_build);
  } catch (error) {
    message.error('Failed to load MkDocs configuration');
    console.error('Load config error:', error);
  } finally {
    setLoading(false);
  }
};
```

**Response Format:**
```json
{
  "success": true,
  "data": {
    "site_name": "Changemaker Lite Documentation",
    "site_url": "https://docs.cmlite.org",
    "site_description": "Comprehensive documentation for Changemaker Lite platform",
    "site_author": "Changemaker Team",
    "copyright": "Copyright &copy; 2025 Changemaker",
    "repo_url": "https://github.com/example/changemaker-lite",
    "repo_name": "changemaker-lite",
    "edit_uri": "edit/main/docs/",
    "theme": {
      "name": "material",
      "palette": {
        "primary": "blue",
        "accent": "pink"
      },
      "features": [
        "navigation.tabs",
        "navigation.sections",
        "toc.integrate"
      ]
    },
    "plugins": ["search", "minify"],
    "markdown_extensions": ["admonition", "pymdownx.highlight"],
    "extra_css": ["stylesheets/extra.css"],
    "extra_javascript": ["javascripts/extra.js"],
    "nav": [
      {
        "key": "1",
        "title": "Home",
        "file": "index.md"
      },
      {
        "key": "2",
        "title": "Getting Started",
        "children": [
          {
            "key": "2-1",
            "title": "Installation",
            "file": "getting-started/installation.md"
          }
        ]
      }
    ],
    "orphanedFiles": ["changelog.md", "contributing.md"],
    "last_build": "2025-02-11T10:30:00Z"
  }
}
```

#### 2. Save Settings (Form-Based)

```typescript
const handleSaveSettings = async () => {
  try {
    setSaving(true);

    // Get form values
    const values = form.getFieldsValue();

    // Construct updated config
    const updatedConfig = {
      ...config,
      site_name: values.site_name,
      site_url: values.site_url,
      site_description: values.site_description,
      site_author: values.site_author,
      copyright: values.copyright,
      repo_url: values.repo_url,
      repo_name: values.repo_name,
      edit_uri: values.edit_uri,
      theme: {
        ...config?.theme,
        name: values.theme_name,
        palette: {
          primary: values.theme_primary,
          accent: values.theme_accent,
        },
        features: values.theme_features,
      },
      plugins: values.plugins,
      markdown_extensions: values.markdown_extensions,
      extra_css: values.extra_css,
      extra_javascript: values.extra_javascript,
    };

    // Send update request
    await api.put('/api/docs/config', updatedConfig);

    message.success('Settings saved successfully');

    // Reload configuration
    await loadConfig();
  } catch (error) {
    message.error('Failed to save settings');
    console.error('Save settings error:', error);
  } finally {
    setSaving(false);
  }
};
```

**Request Payload:**
```json
{
  "site_name": "Changemaker Lite Documentation",
  "site_url": "https://docs.cmlite.org",
  "theme": {
    "name": "material",
    "palette": {
      "primary": "blue",
      "accent": "pink"
    },
    "features": ["navigation.tabs", "toc.integrate"]
  },
  "plugins": ["search", "minify"],
  "markdown_extensions": ["admonition"]
}
```

#### 3. Save Navigation

```typescript
const handleSaveNavigation = async () => {
  try {
    setSaving(true);

    // Construct updated config with new navigation
    const updatedConfig = {
      ...config,
      nav: navStructure,
    };

    // Send update request
    await api.put('/api/docs/config', updatedConfig);

    message.success('Navigation saved successfully');

    // Reload configuration
    await loadConfig();
  } catch (error) {
    message.error('Failed to save navigation');
    console.error('Save navigation error:', error);
  } finally {
    setSaving(false);
  }
};
```

**Request Payload:**
```json
{
  "nav": [
    {
      "key": "1",
      "title": "Home",
      "file": "index.md"
    },
    {
      "key": "2",
      "title": "Getting Started",
      "children": [
        {
          "key": "2-1",
          "title": "Installation",
          "file": "getting-started/installation.md"
        },
        {
          "key": "2-2",
          "title": "Quick Start",
          "file": "getting-started/quick-start.md"
        }
      ]
    }
  ]
}
```

#### 4. Save YAML

```typescript
const handleSaveYAML = async () => {
  try {
    setSaving(true);

    // Parse YAML to validate and convert to object
    const parsedConfig = parseYAML(yamlContent);

    // Send update request
    await api.put('/api/docs/config', parsedConfig);

    message.success('YAML saved successfully');

    // Reload configuration
    await loadConfig();
  } catch (error) {
    if (error.message === 'Invalid YAML syntax') {
      message.error('Invalid YAML syntax. Please check and try again.');
    } else {
      message.error('Failed to save YAML');
    }
    console.error('Save YAML error:', error);
  } finally {
    setSaving(false);
  }
};
```

**Request Payload:** (Parsed YAML object)
```json
{
  "site_name": "Changemaker Lite Documentation",
  "theme": {
    "name": "material"
  },
  "nav": [
    {
      "Home": "index.md"
    }
  ]
}
```

#### 5. Build Site

```typescript
const handleBuild = async () => {
  try {
    setBuilding(true);

    // Trigger build
    await api.post('/api/docs/build');

    message.success('Site built successfully');

    // Reload configuration to get updated last_build timestamp
    await loadConfig();
  } catch (error) {
    message.error('Failed to build site');
    console.error('Build error:', error);
  } finally {
    setBuilding(false);
  }
};
```

**Response Format:**
```json
{
  "success": true,
  "message": "Site built successfully",
  "data": {
    "build_time": "2025-02-11T10:35:00Z",
    "output_dir": "/app/mkdocs/site"
  }
}
```

#### 6. Fetch Active Campaigns (for link insertion)

```typescript
const fetchCampaigns = async () => {
  try {
    const response = await api.get('/api/influence/campaigns', {
      params: {
        status: 'active',
        limit: 100,
      },
    });

    return response.data.data.campaigns;
  } catch (error) {
    console.error('Fetch campaigns error:', error);
    return [];
  }
};

const handleAddCampaignLink = async () => {
  // Fetch campaigns
  const campaigns = await fetchCampaigns();

  // Show modal with campaign dropdown
  Modal.confirm({
    title: 'Add Campaign Link',
    content: (
      <Select
        placeholder="Select campaign"
        options={campaigns.map(c => ({
          label: c.title,
          value: c.id,
        }))}
        onChange={(campaignId) => {
          // Find selected campaign
          const campaign = campaigns.find(c => c.id === campaignId);

          // Generate navigation item
          const navItem: NavItem = {
            key: `campaign-${campaignId}`,
            title: campaign.title,
            file: `campaigns/${campaign.slug}.md`,
          };

          // Add to navigation structure
          setNavStructure([...navStructure, navItem]);
        }}
      />
    ),
  });
};
```

**Response Format:**
```json
{
  "success": true,
  "data": {
    "campaigns": [
      {
        "id": 1,
        "title": "Climate Action Now",
        "slug": "climate-action-now",
        "status": "active"
      },
      {
        "id": 2,
        "title": "Education Funding",
        "slug": "education-funding",
        "status": "active"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 100,
      "total": 2
    }
  }
}
```

#### 7. Fetch Orphaned Files

```typescript
const fetchOrphanedFiles = async () => {
  try {
    const response = await api.get('/api/docs/orphaned-files');

    setOrphanedFiles(response.data.data.files);
  } catch (error) {
    console.error('Fetch orphaned files error:', error);
  }
};
```

**Response Format:**
```json
{
  "success": true,
  "data": {
    "files": [
      "changelog.md",
      "contributing.md",
      "troubleshooting/common-issues.md"
    ]
  }
}
```

---

## Code Examples

### Complete loadConfig Implementation

```typescript
const loadConfig = useCallback(async () => {
  try {
    setLoading(true);
    const response = await api.get('/api/docs/config');
    const configData = response.data.data;

    // Set all state from API response
    setConfig(configData);
    setNavStructure(configData.nav || []);
    setOrphanedFiles(configData.orphanedFiles || []);
    setYamlContent(stringifyYAML(configData));
    setLastBuild(configData.last_build);

    // Populate form fields
    form.setFieldsValue({
      site_name: configData.site_name,
      site_url: configData.site_url,
      site_description: configData.site_description,
      site_author: configData.site_author,
      copyright: configData.copyright,
      repo_url: configData.repo_url,
      repo_name: configData.repo_name,
      edit_uri: configData.edit_uri,
      theme_name: configData.theme?.name,
      theme_primary: configData.theme?.palette?.primary,
      theme_accent: configData.theme?.palette?.accent,
      theme_features: configData.theme?.features || [],
      plugins: configData.plugins || [],
      markdown_extensions: configData.markdown_extensions || [],
      extra_css: configData.extra_css || [],
      extra_javascript: configData.extra_javascript || [],
    });
  } catch (error) {
    message.error('Failed to load MkDocs configuration');
    console.error('Load config error:', error);
  } finally {
    setLoading(false);
  }
}, [form]);

useEffect(() => {
  loadConfig();
}, [loadConfig]);
```

### Settings Tab Form Rendering

```typescript
<Form
  form={form}
  layout="vertical"
  onFinish={handleSaveSettings}
>
  <Form.Item
    label="Site Name"
    name="site_name"
    rules={[{ required: true, message: 'Site name is required' }]}
  >
    <Input placeholder="e.g., Changemaker Lite Documentation" />
  </Form.Item>

  <Form.Item
    label="Site URL"
    name="site_url"
    rules={[
      { required: true, message: 'Site URL is required' },
      { type: 'url', message: 'Must be a valid URL' },
    ]}
  >
    <Input.TextArea
      rows={2}
      placeholder="e.g., https://docs.cmlite.org"
    />
  </Form.Item>

  <Form.Item
    label="Site Description"
    name="site_description"
  >
    <Input.TextArea
      rows={3}
      placeholder="Brief description of your documentation site"
    />
  </Form.Item>

  <Form.Item
    label="Site Author"
    name="site_author"
  >
    <Input placeholder="e.g., Changemaker Team" />
  </Form.Item>

  <Form.Item
    label="Copyright"
    name="copyright"
  >
    <Input placeholder="e.g., Copyright &copy; 2025 Changemaker" />
  </Form.Item>

  <Divider>Repository Configuration</Divider>

  <Form.Item
    label="Repository URL"
    name="repo_url"
    rules={[{ type: 'url', message: 'Must be a valid URL' }]}
  >
    <Input placeholder="e.g., https://github.com/username/repo" />
  </Form.Item>

  <Form.Item
    label="Repository Name"
    name="repo_name"
  >
    <Input placeholder="e.g., changemaker-lite" />
  </Form.Item>

  <Form.Item
    label="Edit URI"
    name="edit_uri"
  >
    <Input placeholder="e.g., edit/main/docs/" />
  </Form.Item>

  <Divider>Theme Configuration</Divider>

  <Form.Item
    label="Theme Name"
    name="theme_name"
    rules={[{ required: true, message: 'Theme is required' }]}
  >
    <Input placeholder="e.g., material" />
  </Form.Item>

  <Form.Item
    label="Primary Color"
    name="theme_primary"
    rules={[
      { pattern: /^#[0-9A-Fa-f]{6}$/, message: 'Must be hex color (e.g., #1976d2)' },
    ]}
  >
    <Input placeholder="e.g., #1976d2" />
  </Form.Item>

  <Form.Item
    label="Accent Color"
    name="theme_accent"
    rules={[
      { pattern: /^#[0-9A-Fa-f]{6}$/, message: 'Must be hex color (e.g., #f50057)' },
    ]}
  >
    <Input placeholder="e.g., #f50057" />
  </Form.Item>

  <Form.Item
    label="Theme Features"
    name="theme_features"
  >
    <Select
      mode="tags"
      placeholder="Type feature name and press Enter"
      style={{ width: '100%' }}
    />
  </Form.Item>

  <Divider>Plugins & Extensions</Divider>

  <Form.Item
    label="Plugins"
    name="plugins"
  >
    <Select
      mode="tags"
      placeholder="Type plugin name and press Enter"
      style={{ width: '100%' }}
    />
  </Form.Item>

  <Form.Item
    label="Markdown Extensions"
    name="markdown_extensions"
  >
    <Select
      mode="tags"
      placeholder="Type extension name and press Enter"
      style={{ width: '100%' }}
    />
  </Form.Item>

  <Divider>Additional Assets</Divider>

  <Form.Item
    label="Extra CSS Files"
    name="extra_css"
  >
    <Select
      mode="tags"
      placeholder="Type CSS file path and press Enter"
      style={{ width: '100%' }}
    />
  </Form.Item>

  <Form.Item
    label="Extra JavaScript Files"
    name="extra_javascript"
  >
    <Select
      mode="tags"
      placeholder="Type JS file path and press Enter"
      style={{ width: '100%' }}
    />
  </Form.Item>

  <Form.Item>
    <Button
      type="primary"
      htmlType="submit"
      loading={saving}
      size="large"
    >
      Save Changes
    </Button>
  </Form.Item>
</Form>
```

### Navigation Tab Tree Rendering

```typescript
<div>
  <Space style={{ marginBottom: 16 }}>
    <Button onClick={handleAddSection}>Add Section</Button>
    <Button onClick={handleAddPage}>Add Page</Button>
    <Button onClick={handleAddCampaignLink}>Add Campaign Link</Button>
  </Space>

  <Tree
    treeData={convertNavToTreeData(navStructure)}
    draggable
    blockNode
    onDrop={handleDrop}
    titleRender={(node) => (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>
          {node.children ? (
            <FolderOutlined style={{ marginRight: 8 }} />
          ) : (
            <FileOutlined style={{ marginRight: 8 }} />
          )}
          {node.title}
        </span>
        <Space>
          <Button
            type="text"
            size="small"
            icon={<EditOutlined />}
            onClick={() => handleEditNavItem(node.key)}
          />
          <Button
            type="text"
            size="small"
            danger
            icon={<DeleteOutlined />}
            onClick={() => handleDeleteNavItem(node.key)}
          />
        </Space>
      </div>
    )}
  />

  <Divider />

  <Button
    type="primary"
    onClick={handleSaveNavigation}
    loading={saving}
    size="large"
  >
    Save Navigation
  </Button>

  {orphanedFiles.length > 0 && (
    <>
      <Divider />

      <Alert
        message="Orphaned Files"
        description={`${orphanedFiles.length} markdown files are not included in navigation`}
        type="warning"
        showIcon
      />

      <div style={{ marginTop: 16 }}>
        {orphanedFiles.map((file) => (
          <div
            key={file}
            style={{
              padding: '8px 12px',
              marginBottom: 8,
              border: '1px solid #d9d9d9',
              borderRadius: 4,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>
              <FileOutlined style={{ marginRight: 8 }} />
              {file}
            </span>
            <Button
              size="small"
              onClick={() => handleAddOrphanedFile(file)}
            >
              Add to Navigation
            </Button>
          </div>
        ))}
      </div>
    </>
  )}
</div>
```

### YAML Editor Tab Rendering

```typescript
<div>
  {isMobile && (
    <Alert
      message="Desktop Recommended"
      description="YAML Editor is best used on desktop. Consider using Settings or Navigation tabs for mobile editing."
      type="warning"
      showIcon
      closable
      style={{ marginBottom: 16 }}
    />
  )}

  <Editor
    height="600px"
    defaultLanguage="yaml"
    value={yamlContent}
    onChange={(value) => setYamlContent(value || '')}
    theme="vs-dark"
    options={{
      minimap: { enabled: false },
      fontSize: 14,
      wordWrap: 'on',
      automaticLayout: true,
      scrollBeyondLastLine: false,
      renderWhitespace: 'selection',
      tabSize: 2,
      insertSpaces: true,
    }}
    onMount={(editor, monaco) => {
      // Register Ctrl+S keyboard shortcut
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        handleSaveYAML();
      });
    }}
  />

  <div style={{ marginTop: 16 }}>
    <Space>
      <Button
        type="primary"
        onClick={handleSaveYAML}
        loading={saving}
        size="large"
      >
        Save Changes
      </Button>
      <Typography.Text type="secondary">
        Tip: Press Ctrl+S (Cmd+S on Mac) to save
      </Typography.Text>
    </Space>
  </div>
</div>
```

### Build Tab Rendering

```typescript
<Card>
  <Space direction="vertical" size="large" style={{ width: '100%' }}>
    <div>
      <Typography.Title level={4}>Build Static Site</Typography.Title>
      <Typography.Paragraph>
        Trigger a static site build using MkDocs. This will generate HTML files
        from your markdown documentation.
      </Typography.Paragraph>
    </div>

    {lastBuild && (
      <div>
        <Typography.Text strong>Last Build:</Typography.Text>
        <Typography.Text style={{ marginLeft: 8 }}>
          {dayjs(lastBuild).fromNow()}
        </Typography.Text>
      </div>
    )}

    <Button
      type="primary"
      size="large"
      onClick={handleBuild}
      loading={building}
      icon={<RocketOutlined />}
    >
      {building ? 'Building...' : 'Build Site'}
    </Button>

    {building && (
      <Alert
        message="Build in Progress"
        description="Building static site... This may take 10-30 seconds."
        type="info"
        showIcon
      />
    )}
  </Space>
</Card>
```

### Drag-and-Drop Handler

```typescript
const handleDrop = (info: any) => {
  const dropKey = info.node.key;
  const dragKey = info.dragNode.key;
  const dropPos = info.node.pos.split('-');
  const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1]);

  const loop = (data: NavItem[], key: string, callback: (item: NavItem, index: number, arr: NavItem[]) => void) => {
    for (let i = 0; i < data.length; i++) {
      if (data[i].key === key) {
        callback(data[i], i, data);
        return;
      }
      if (data[i].children) {
        loop(data[i].children!, key, callback);
      }
    }
  };

  const data = [...navStructure];

  // Find dragObject
  let dragObj: NavItem;
  loop(data, dragKey, (item, index, arr) => {
    arr.splice(index, 1);
    dragObj = item;
  });

  if (!info.dropToGap) {
    // Drop on the content
    loop(data, dropKey, (item) => {
      item.children = item.children || [];
      item.children.unshift(dragObj);
    });
  } else if (
    (info.node.children || []).length > 0 &&
    info.node.expanded &&
    dropPosition === 1
  ) {
    // Drop to the bottom gap
    loop(data, dropKey, (item) => {
      item.children = item.children || [];
      item.children.unshift(dragObj);
    });
  } else {
    // Drop to the gap
    let ar: NavItem[] = [];
    let i: number;
    loop(data, dropKey, (_item, index, arr) => {
      ar = arr;
      i = index;
    });
    if (dropPosition === -1) {
      ar.splice(i!, 0, dragObj!);
    } else {
      ar.splice(i! + 1, 0, dragObj!);
    }
  }

  setNavStructure(data);
};
```

### Add Campaign Link Handler

```typescript
const handleAddCampaignLink = async () => {
  try {
    // Fetch active campaigns
    const response = await api.get('/api/influence/campaigns', {
      params: {
        status: 'active',
        limit: 100,
      },
    });

    const campaigns = response.data.data.campaigns;

    if (campaigns.length === 0) {
      message.warning('No active campaigns found');
      return;
    }

    // Show modal with campaign selector
    let selectedCampaignId: number | null = null;

    Modal.confirm({
      title: 'Add Campaign Link',
      content: (
        <div style={{ marginTop: 16 }}>
          <Typography.Text>Select a campaign to add to navigation:</Typography.Text>
          <Select
            style={{ width: '100%', marginTop: 8 }}
            placeholder="Select campaign"
            onChange={(value) => {
              selectedCampaignId = value;
            }}
            options={campaigns.map((campaign: any) => ({
              label: campaign.title,
              value: campaign.id,
            }))}
          />
        </div>
      ),
      onOk: () => {
        if (!selectedCampaignId) {
          message.error('Please select a campaign');
          return Promise.reject();
        }

        // Find selected campaign
        const campaign = campaigns.find((c: any) => c.id === selectedCampaignId);

        // Generate navigation item
        const newNavItem: NavItem = {
          key: `campaign-${campaign.id}`,
          title: campaign.title,
          file: `campaigns/${campaign.slug}.md`,
        };

        // Add to navigation structure (at end)
        setNavStructure([...navStructure, newNavItem]);

        message.success(`Added "${campaign.title}" to navigation`);
      },
    });
  } catch (error) {
    message.error('Failed to fetch campaigns');
    console.error('Fetch campaigns error:', error);
  }
};
```

### YAML Parser with Python Tag Support

```typescript
import yaml from 'yaml';

// Parse YAML with Python tag preservation
const parseYAML = (yamlString: string): any => {
  try {
    const parsed = yaml.parse(yamlString, {
      // Preserve Python tags
      customTags: [
        {
          tag: '!relative',
          resolve: (str: string) => ({ type: 'relative', value: str }),
        },
      ],
    });
    return parsed;
  } catch (error) {
    console.error('YAML parse error:', error);
    throw new Error('Invalid YAML syntax');
  }
};

// Stringify YAML with Python tag reconstruction
const stringifyYAML = (obj: any): string => {
  try {
    return yaml.stringify(obj, {
      indent: 2,
      lineWidth: 0,  // Disable line wrapping
      // Custom replacer for Python tags
      replacer: (key, value) => {
        if (value && typeof value === 'object' && value.type === 'relative') {
          return `!relative ${value.value}`;
        }
        return value;
      },
    });
  } catch (error) {
    console.error('YAML stringify error:', error);
    throw new Error('Failed to stringify YAML');
  }
};
```

---

## Performance Considerations

### 1. Debounced Search (Not Applicable)

This page does not implement search functionality. Navigation filtering could be added with debouncing if needed.

### 2. Lazy Tab Loading

```typescript
// Only load tab content when tab is active
{activeTab === 'settings' && (
  <Form form={form} layout="vertical">
    {/* Settings form fields */}
  </Form>
)}

{activeTab === 'navigation' && (
  <div>
    {/* Navigation tree */}
  </div>
)}

{activeTab === 'yaml' && (
  <div>
    {/* Monaco editor */}
  </div>
)}

{activeTab === 'build' && (
  <Card>
    {/* Build controls */}
  </Card>
)}
```

**Benefit:** Avoids rendering all tab contents simultaneously, especially heavy Monaco editor.

### 3. Monaco Editor Lazy Loading

Monaco Editor only mounts when YAML Editor tab is active:

```typescript
{activeTab === 'yaml' && (
  <Editor
    height="600px"
    defaultLanguage="yaml"
    value={yamlContent}
    // ... editor config
  />
)}
```

**Benefit:** Saves ~500KB of JavaScript bundle loading and initialization time until needed.

### 4. useCallback for Event Handlers

```typescript
const handleSaveSettings = useCallback(async () => {
  try {
    setSaving(true);
    const values = form.getFieldsValue();
    const updatedConfig = { ...config, ...values };
    await api.put('/api/docs/config', updatedConfig);
    message.success('Settings saved successfully');
    await loadConfig();
  } catch (error) {
    message.error('Failed to save settings');
  } finally {
    setSaving(false);
  }
}, [config, form]);
```

**Benefit:** Prevents unnecessary re-renders of child components when handler function identity changes.

### 5. Tree Data Memoization

```typescript
const treeData = useMemo(() => {
  return convertNavToTreeData(navStructure);
}, [navStructure]);

return (
  <Tree treeData={treeData} draggable onDrop={handleDrop} />
);
```

**Benefit:** Avoids recalculating tree data structure on every render.

### 6. Form Field Value Caching

Ant Design Form automatically caches field values, but we explicitly set them only once after loading:

```typescript
useEffect(() => {
  if (config) {
    form.setFieldsValue({
      site_name: config.site_name,
      // ... other fields
    });
  }
}, [config, form]);
```

**Benefit:** Avoids unnecessary form re-renders and field value updates.

---

## Responsive Design

### Breakpoint Detection

```typescript
import { Grid } from 'antd';

const screens = Grid.useBreakpoint();
const isMobile = !screens.md;  // Mobile if screen width < 768px
```

### Mobile YAML Editor Warning

```typescript
{isMobile && (
  <Alert
    message="Desktop Recommended"
    description="YAML Editor is best used on desktop. Consider using Settings or Navigation tabs for mobile editing."
    type="warning"
    showIcon
    closable
    style={{ marginBottom: 16 }}
  />
)}
```

**Rationale:** Monaco Editor provides poor UX on mobile (small screen, no keyboard shortcuts, slow rendering). Warning nudges users toward form-based Settings tab instead.

### Responsive Form Layout

```typescript
<Form layout="vertical">  {/* Stacks labels above inputs on all screen sizes */}
  <Form.Item label="Site Name" name="site_name">
    <Input />
  </Form.Item>
</Form>
```

### Responsive Navigation Tree

Tree component automatically adjusts to container width. Horizontal scrolling enabled for deep nesting:

```typescript
<Tree
  style={{ overflowX: 'auto' }}  // Horizontal scroll for wide trees
  treeData={treeData}
  draggable
  blockNode
/>
```

---

## Accessibility

### Keyboard Navigation

1. **Tab Key:**
   - Cycles through all interactive elements (tabs, form fields, buttons, tree nodes)

2. **Arrow Keys:**
   - Navigate between tabs in Tabs component
   - Navigate tree structure (up/down/left/right)

3. **Enter Key:**
   - Submit forms
   - Activate buttons
   - Expand/collapse tree nodes

4. **Escape Key:**
   - Close modals
   - Cancel drag-and-drop operations

5. **Monaco Editor Shortcuts:**
   - `Ctrl+S` / `Cmd+S` - Save YAML
   - `Ctrl+F` - Find
   - `Ctrl+H` - Find and replace
   - `Ctrl+Z` - Undo
   - `Ctrl+Y` - Redo

### ARIA Labels

```typescript
<Button
  aria-label="Save MkDocs settings"
  onClick={handleSaveSettings}
>
  Save Changes
</Button>

<Tree
  aria-label="Documentation navigation tree"
  treeData={treeData}
  draggable
/>

<Tabs
  aria-label="MkDocs configuration tabs"
  activeKey={activeTab}
  onChange={setActiveTab}
>
  <Tabs.TabPane tab="Settings" key="settings" />
  <Tabs.TabPane tab="Navigation" key="navigation" />
  <Tabs.TabPane tab="YAML Editor" key="yaml" />
  <Tabs.TabPane tab="Build" key="build" />
</Tabs>
```

### Color Contrast

All text meets WCAG AA standards:
- Primary text: `rgba(0, 0, 0, 0.85)` on white background (contrast ratio 13.6:1)
- Secondary text: `rgba(0, 0, 0, 0.45)` on white background (contrast ratio 7.5:1)
- Button text: White on `#1890ff` (contrast ratio 4.5:1)

### Focus Indicators

Ant Design provides default focus outlines for all interactive elements:
- Blue outline on focused inputs
- Highlight on focused tree nodes
- Border on focused buttons

### Screen Reader Support

- Form labels properly associated with inputs via `<Form.Item label>`
- Tree nodes have descriptive text
- Buttons have descriptive text or aria-labels
- Alerts have role="alert" for screen reader announcements

---

## Troubleshooting

### Problem: YAML Fails to Save with "Invalid YAML syntax"

**Symptoms:**
- Clicking "Save Changes" in YAML Editor shows error
- Error message: "Invalid YAML syntax"

**Causes:**
1. Syntax errors (missing colons, incorrect indentation, unclosed quotes)
2. Invalid characters in YAML
3. Python tags not properly formatted

**Solutions:**

1. **Check for syntax errors:**
   ```yaml
   # ❌ Bad: Missing colon after key
   site_name Changemaker Lite

   # ✅ Good: Proper key-value syntax
   site_name: Changemaker Lite
   ```

2. **Verify indentation:**
   ```yaml
   # ❌ Bad: Inconsistent indentation (mix of spaces and tabs)
   theme:
     name: material
       palette:
         primary: blue

   # ✅ Good: Consistent 2-space indentation
   theme:
     name: material
     palette:
       primary: blue
   ```

3. **Escape special characters:**
   ```yaml
   # ❌ Bad: Unquoted special characters
   site_description: This is a site with: special chars

   # ✅ Good: Quoted string
   site_description: "This is a site with: special chars"
   ```

4. **Use Monaco Find to locate errors:**
   - Press `Ctrl+F` to open find dialog
   - Search for `:` to verify all keys have values
   - Search for `"` to verify all quotes are closed

5. **Copy YAML to external validator:**
   - Copy YAML content from editor
   - Paste into online YAML validator (e.g., yamllint.com)
   - Fix reported errors
   - Paste corrected YAML back into editor

---

### Problem: Navigation Tree Drag-and-Drop Not Working

**Symptoms:**
- Cannot drag navigation items
- Items snap back to original position after drop
- No visual feedback during drag

**Causes:**
1. Browser compatibility issues
2. JavaScript errors breaking drag handlers
3. Tree data structure corruption

**Solutions:**

1. **Check browser console for errors:**
   - Open DevTools (F12)
   - Check Console tab for red errors
   - Look for errors related to "onDrop" or "Tree"

2. **Refresh page:**
   - Hard refresh (Ctrl+Shift+R) to clear cached JavaScript
   - Check if drag-and-drop works after refresh

3. **Try alternative reordering:**
   - Instead of drag-and-drop, use Edit buttons to change order manually
   - Delete item and re-add in desired position

4. **Verify tree data structure:**
   - Switch to YAML Editor tab
   - Check `nav:` section for corrupt structure:
     ```yaml
     # ❌ Bad: Missing keys or nested arrays
     nav:
       - - Home: index.md  # Double-nested array

     # ✅ Good: Proper structure
     nav:
       - Home: index.md
       - Getting Started:
           - Installation: getting-started/installation.md
     ```

5. **Report browser compatibility:**
   - Drag-and-drop may not work in older browsers
   - Update browser to latest version
   - Try different browser (Chrome, Firefox, Edge)

---

### Problem: Orphaned Files Not Appearing

**Symptoms:**
- "Orphaned Files" section is empty
- Know that markdown files exist but not in navigation
- Expect files to show but don't see them

**Causes:**
1. Files actually included in navigation (just deep in tree)
2. API not detecting files correctly
3. Files located outside docs directory

**Solutions:**

1. **Expand all tree nodes:**
   - Click all expand arrows in navigation tree
   - Verify file is truly not present in any section

2. **Check file location:**
   - Orphaned file detection only scans `mkdocs/docs/` directory
   - Files in other directories won't appear
   - Move files to `mkdocs/docs/` if needed

3. **Verify file has `.md` extension:**
   - Only `.md` files detected
   - Files with `.txt`, `.html`, etc. won't appear

4. **Refresh orphaned files:**
   - Save navigation (even without changes)
   - API re-scans for orphaned files on save
   - Check if files appear after save

5. **Manually add files:**
   - If orphaned detection fails, use "Add Page" button
   - Enter file path manually
   - File will be added to navigation

---

### Problem: Build Fails with Error Message

**Symptoms:**
- Clicking "Build Site" shows error
- Error message displayed in alert
- Build timestamp not updated

**Causes:**
1. Invalid YAML configuration
2. Missing markdown files referenced in navigation
3. MkDocs Docker container not running
4. Theme or plugin not installed

**Solutions:**

1. **Check configuration validity:**
   - Switch to Settings tab
   - Verify all required fields filled
   - Check for validation errors (red borders on inputs)

2. **Verify file references:**
   - Switch to YAML Editor tab
   - Check `nav:` section for file paths
   - Ensure all referenced files exist:
     ```yaml
     nav:
       - Home: index.md  # Must exist at mkdocs/docs/index.md
       - Guide: guide.md  # Must exist at mkdocs/docs/guide.md
     ```

3. **Check MkDocs container status:**
   - Open terminal
   - Run: `docker compose ps`
   - Verify `mkdocs` container is "Up"
   - If not, start container: `docker compose up -d mkdocs`

4. **View build logs:**
   - Open terminal
   - Run: `docker compose logs mkdocs`
   - Look for error messages in logs
   - Fix issues indicated in logs (e.g., missing plugin, theme error)

5. **Verify theme and plugins installed:**
   - Themes/plugins must be installed in MkDocs container
   - Check `api/mkdocs/requirements.txt` for installed packages
   - Add missing packages to requirements.txt
   - Rebuild container: `docker compose up -d --build mkdocs`

---

### Problem: Settings Changes Not Persisting

**Symptoms:**
- Click "Save Changes" in Settings tab
- Success message appears
- Reload page, changes reverted to old values

**Causes:**
1. Database write failure
2. Form validation errors preventing save
3. YAML overriding database values

**Solutions:**

1. **Check browser console:**
   - Open DevTools (F12)
   - Check Console tab for errors
   - Look for API errors (400, 500 status codes)

2. **Verify form validation:**
   - Look for red borders on input fields
   - Red border indicates validation error
   - Fix validation errors before saving:
     - URL fields must be valid URLs
     - Color fields must be hex format (#RRGGBB)
     - Required fields must be filled

3. **Check API response:**
   - Open DevTools Network tab
   - Click "Save Changes"
   - Click `PUT /api/docs/config` request
   - Check Response tab for error details

4. **Verify database connection:**
   - Open terminal
   - Run: `docker compose logs api`
   - Look for database connection errors
   - If errors, restart API: `docker compose restart api`

5. **Check YAML Editor for conflicts:**
   - Switch to YAML Editor tab
   - Save YAML (even without changes)
   - YAML save may override database values
   - Re-enter settings and save again

---

### Problem: Monaco Editor Not Loading

**Symptoms:**
- YAML Editor tab shows blank space or loading spinner
- No code editor appears
- Console errors related to Monaco

**Causes:**
1. Slow network loading Monaco assets
2. JavaScript bundle corruption
3. Browser compatibility issues

**Solutions:**

1. **Wait for loading:**
   - Monaco Editor takes 2-5 seconds to load
   - Wait for editor to fully initialize before interacting

2. **Check network requests:**
   - Open DevTools Network tab
   - Look for failed requests to Monaco assets
   - Failed requests indicated by red text and 4xx/5xx status
   - If failed, refresh page to retry

3. **Clear browser cache:**
   - Hard refresh (Ctrl+Shift+R)
   - Or clear browser cache entirely
   - Reload page to fetch fresh assets

4. **Update browser:**
   - Monaco requires modern browser (Chrome 90+, Firefox 88+, Edge 90+)
   - Update browser to latest version
   - Restart browser after update

5. **Use alternative tabs:**
   - If Monaco fails, use Settings or Navigation tabs instead
   - Both provide same functionality without Monaco Editor

---

### Problem: Campaign Links Not Appearing in Dropdown

**Symptoms:**
- Click "Add Campaign Link"
- Modal appears but dropdown is empty
- No campaigns to select

**Causes:**
1. No active campaigns in database
2. API error fetching campaigns
3. Insufficient permissions

**Solutions:**

1. **Verify active campaigns exist:**
   - Navigate to "Influence" → "Campaigns" in sidebar
   - Check if any campaigns have "Active" status
   - If none, create active campaign first
   - Return to MkDocs Settings and try again

2. **Check browser console:**
   - Open DevTools (F12)
   - Click "Add Campaign Link"
   - Check Console for errors
   - Look for API errors (401, 403, 500)

3. **Verify permissions:**
   - Campaign link insertion requires `SUPER_ADMIN` role
   - Check user role in profile dropdown
   - If not `SUPER_ADMIN`, request role upgrade from administrator

4. **Check API endpoint:**
   - Open DevTools Network tab
   - Click "Add Campaign Link"
   - Look for `GET /api/influence/campaigns` request
   - Check Response tab for campaign data
   - If empty response, no campaigns available

5. **Manually add campaign pages:**
   - Instead of campaign link button, use "Add Page" button
   - Manually enter campaign details:
     - Title: "Climate Action Now"
     - File: `campaigns/climate-action-now.md`
   - Create markdown file manually in `mkdocs/docs/campaigns/`

---

## Related Documentation

### Backend Documentation
- [Docs Routes](../../backend/modules/docs.md) - API endpoints for MkDocs configuration and build
- [Pages Module](../../backend/modules/pages.md) - Landing page system (related to MkDocs export)

### Frontend Documentation
- [DocsPage](docs-page.md) - MkDocs export management (generates pages for MkDocs)
- [LandingPagesPage](landing-pages-page.md) - Landing page editor (exports to MkDocs)
- [AppLayout](../../components/app-layout.md) - Sidebar navigation structure

### Feature Documentation
- [Documentation System](../../features/documentation-system.md) - Complete docs architecture
- [MkDocs Integration](../../features/mkdocs-integration.md) - MkDocs Material theme setup
- [Content Management](../../features/content-management.md) - Content creation workflow

### API Documentation
- [GET /api/docs/config](../../api-reference/docs.md#get-apidocsconfig) - Fetch MkDocs configuration
- [PUT /api/docs/config](../../api-reference/docs.md#put-apidocsconfig) - Update MkDocs configuration
- [POST /api/docs/build](../../api-reference/docs.md#post-apidocsbuild) - Trigger static site build
- [GET /api/docs/orphaned-files](../../api-reference/docs.md#get-apidocsorphaned-files) - List markdown files not in navigation
- [GET /api/influence/campaigns](../../api-reference/campaigns.md#get-apiinfluencecampaigns) - Fetch campaigns

### User Guides
- [Admin Guide](../../user-guides/admin-guide.md) - Complete admin workflows
- [Content Editor Guide](../../user-guides/content-editor-guide.md) - Documentation authoring best practices

### Deployment Documentation
- [MkDocs Setup](../../deployment/mkdocs-setup.md) - Docker container configuration
- [Nginx Configuration](../../deployment/nginx.md) - Subdomain routing for docs.cmlite.org

### Development Documentation
- [Local Setup](../../development/local-setup.md) - Running MkDocs dev server
- [Monaco Editor Integration](../../development/monaco-editor.md) - Code editor setup patterns
