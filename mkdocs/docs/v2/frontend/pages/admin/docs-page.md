# DocsPage

## Overview

**File:** `admin/src/pages/DocsPage.tsx`
**Route:** `/app/docs`
**Role Requirements:** `SUPER_ADMIN`

DocsPage is a comprehensive documentation editor for Changemaker Lite's MkDocs documentation system. It provides a full-featured IDE-like experience with a file tree browser, Monaco code editor with syntax highlighting, live MkDocs preview, and an extensive MkDocs snippet system with 60+ predefined templates for formatting, headings, admonitions, code blocks, and content insertion.

The page offers three layout modes (split, editor-only, preview-only), collapsible file tree with search/filter, drag-to-resize panels, keyboard shortcuts (Ctrl+S to save), CRUD operations for files/folders, and a rich formatting toolbar with dropdown menus for quick content insertion.

**Key Features:**
- Obsidian-style tight file tree with smooth hover effects
- Monaco Editor with Markdown syntax highlighting
- Split-pane layout with draggable dividers (tree, editor, preview)
- Live MkDocs preview in iframe with auto-refresh on save
- Custom right-click context menu with hierarchical snippet groups
- Formatting toolbar with Bold, Italic, Strikethrough, Highlight, etc.
- 60+ MkDocs snippets (formatting, headings, admonitions, code, insert elements)
- File/folder creation, renaming, deletion via tree context menu
- Filter/search across file tree with auto-expand
- URL preview bar (production + localhost links above iframe)
- MkDocs site building (SUPER_ADMIN only)

**Key Components:**
- Ant Design Tree for file browser
- Monaco Editor (@monaco-editor/react) for code editing
- Custom snippet system with wrap/block/insert types
- Keyboard bindings (Ctrl+B for bold, Ctrl+I for italic, Ctrl+S for save)
- Three-panel resizable layout with localStorage persistence

---

## Screenshot

**[Screenshot: DocsPage showing three-panel layout: left sidebar with file tree (Obsidian-style, collapsible, filterable), center Monaco editor with dark theme and formatting toolbar above, right iframe showing live MkDocs preview with URL bar at top displaying production/localhost links. Top toolbar has layout mode buttons (Split/Editor/Preview), Save button, Refresh Preview, Open MkDocs, and Build buttons.]**

---

## Features

### Core Features

1. **Three-Panel Resizable Layout**
   - Left: File tree (160px - 400px width, draggable divider)
   - Center: Monaco editor (40% width default, draggable)
   - Right: MkDocs preview iframe (60% width default, draggable)
   - Layout mode switcher: Split / Editor-only / Preview-only
   - Collapsible tree panel (click hamburger or thin bar to toggle)
   - Persists layout preferences in localStorage

2. **File Tree Browser**
   - Hierarchical file/folder display (Ant Design Tree)
   - Shows .md files without extension (e.g., "index" not "index.md")
   - Tight spacing (28px row height) for compact view
   - Smooth hover effects (rgba background transitions)
   - Selected file highlighted
   - Expand/collapse folders with arrow icons
   - Context menu (right-click) for New File, New Folder, Rename, Delete
   - Search/filter with auto-expand matching nodes

3. **Monaco Code Editor**
   - Markdown syntax highlighting with VS Dark theme
   - Line numbers, word wrap, no minimap (clean editing)
   - Real-time change detection (dirty state tracking)
   - Ctrl+S keyboard shortcut for saving
   - Custom right-click context menu (replaces Monaco's default)
   - Detects file type (markdown, yaml, json, css, html, javascript)

4. **MkDocs Snippet System (60+ snippets)**
   - **Formatting:** Bold (**), Italic (*), Strikethrough (~~), Highlight (==), Inline Code (`), Keyboard Key (++)
   - **Headings:** H1-H4 with # syntax
   - **Admonitions:** Note, Warning, Tip, Danger, Info, Success, Question, Abstract, Example, Bug, Quote (+ collapsible variants)
   - **Code:** Code block (```), Annotated code, Mermaid diagrams
   - **Insert:** Link, Image, Button, Primary button, Material icon, Table, Task list, Tabs, Math block, Footnote, Definition list, Horizontal rule
   - Snippet types: **wrap** (surround selection), **block** (insert template), **insert** (paste content)

5. **Formatting Toolbar**
   - Always visible for .md files (28px height, compact)
   - Direct buttons: Bold, Italic, Strikethrough, Highlight, Inline Code, Keyboard Key
   - Dropdown menus: Headings (H1-H4), Admonitions (11 types + collapsible), Code (3 types), Insert (12 elements)
   - Keyboard shortcuts shown in menus (Ctrl+B, Ctrl+I)

6. **Live Preview**
   - MkDocs server iframe (proxied via `/mkdocs-proxy/`)
   - Auto-reload on save (500ms delay)
   - Manual refresh button in toolbar
   - URL preview bar above iframe showing production + localhost URLs
   - Click URL buttons to open in new tab

7. **File Operations**
   - **New File:** Right-click folder → New File (auto-appends .md)
   - **New Folder:** Right-click folder → New Folder
   - **Rename:** Right-click file/folder → Rename
   - **Delete:** Right-click file/folder → Delete (with confirmation modal)
   - Root-level creation: Toolbar buttons (+ File, + Folder icons)

8. **File Tree Actions**
   - **Filter:** Search button in tree toolbar → input field → auto-expand matches
   - **Expand All:** Button in tree toolbar
   - **Collapse All:** Button in tree toolbar
   - **Hide Panel:** Fold icon collapses tree to thin bar
   - **Show Panel:** Click thin bar or unfold icon to restore tree

9. **Save Operations**
   - Save button in top toolbar (blue primary, shows when dirty)
   - Ctrl+S keyboard shortcut (global)
   - Loading state during save
   - Success message on save
   - Modified indicator in editor status bar

10. **Layout Modes**
    - **Split:** Editor + Preview side-by-side (default)
    - **Editor:** Editor only (full width)
    - **Preview:** Preview only (full width)
    - Toggle buttons in top toolbar
    - Persists preference in localStorage

11. **MkDocs Site Building (SUPER_ADMIN)**
    - Build button in toolbar (hammer icon)
    - Confirmation modal before build
    - Triggers static site generation
    - Success/error messages

12. **Mobile Detection**
    - Screens < 768px show "Desktop Required" message
    - No editor on mobile (unusable)

---

## User Workflow

### Opening Editor

1. **Navigate to page:** Admin sidebar → System → Documentation
2. **Page loads:** File tree appears on left, empty editor in center, MkDocs homepage in preview
3. **Select file:** Click on file in tree (e.g., `index.md`)
4. **Editor loads:** Monaco editor shows file content, preview updates to matching page

### Editing Documentation

1. **Modify content:** Type in Monaco editor (Markdown syntax)
2. **Use formatting toolbar:** Click Bold/Italic/etc. buttons or dropdown menus
3. **Insert snippets:** Click Insert dropdown → select Link/Image/Table/etc.
4. **Check preview:** Right pane shows live rendering
5. **Save changes:** Click Save button or press Ctrl+S
6. **Auto-refresh:** Preview reloads after 500ms delay

### Using Formatting Toolbar

**Direct Buttons (wrap selected text):**
1. **Bold:** Select text, click **B** button (or Ctrl+B) → `**text**`
2. **Italic:** Select text, click *I* button (or Ctrl+I) → `*text*`
3. **Strikethrough:** Select text, click **S̶** button → `~~text~~`
4. **Highlight:** Select text, click highlight button → `==text==`
5. **Inline Code:** Select text, click `<>` button → `` `text` ``
6. **Keyboard Key:** Select text, click **K** button → `++text++`

**Dropdown Menus (insert templates):**
1. **Headings:** Click "H ▼" → select H1/H2/H3/H4 → inserts `## ` at cursor
2. **Admonitions:** Click "Admonitions ▼" → select Note/Warning/etc. → inserts block:
   ```markdown
   !!! note "Title"
       Content here
   ```
3. **Code:** Click "Code ▼" → select Code Block/Annotated/Mermaid → inserts template
4. **Insert:** Click "Insert ▼" → select Link/Image/Table/etc. → pastes element

### Using Right-Click Context Menu

1. **Right-click in editor:** Custom context menu appears (not Monaco's default)
2. **Select category:** Formatting, Headings, Admonitions, Code, or Insert submenu
3. **Click snippet:** Snippet applied to cursor/selection
4. **Context menu closes:** Focus returns to editor

**Menu Structure:**
- **Formatting** (submenu) → Bold (Ctrl+B), Italic (Ctrl+I), Strikethrough, etc.
- **Headings** (submenu) → H1, H2, H3, H4
- **Admonitions** (submenu) → Note, Warning, Tip, etc. (13 types)
- **Code** (submenu) → Code Block, Annotated Code, Mermaid Diagram
- **Insert** (submenu) → Link, Image, Button, Icon, Table, etc. (12 elements)

### Managing Files

**Creating New File:**
1. **Right-click folder in tree:** Context menu appears
2. **Click "New File":** Modal opens with input
3. **Enter name:** Type filename (e.g., `my-page`)
4. **Submit:** Modal closes, new file appears in tree (auto-appends .md)
5. **File auto-opens:** Editor loads with template content (`# {filename}`)

**Creating New Folder:**
1. **Right-click folder in tree:** Context menu appears
2. **Click "New Folder":** Modal opens
3. **Enter name:** Type folder name
4. **Submit:** Modal closes, new folder appears in tree

**Renaming File/Folder:**
1. **Right-click file/folder:** Context menu appears
2. **Click "Rename":** Modal opens with current name
3. **Edit name:** Modify name
4. **Submit:** Modal closes, tree updates

**Deleting File/Folder:**
1. **Right-click file/folder:** Context menu appears
2. **Click "Delete":** Confirmation modal appears
3. **Confirm:** Click OK
4. **File removed:** Tree refreshes, if currently open file deleted, editor clears

**Root-Level Creation:**
1. **Click "+ File" or "+ Folder" icons in tree toolbar**
2. **Follow same modal flow as folder context menu**

### Filtering File Tree

1. **Click search icon in tree toolbar:** Filter input appears below toolbar
2. **Type query:** Enter filename or partial match (e.g., "api")
3. **Tree filters:** Only matching files/folders shown
4. **Matching folders auto-expand:** See nested matches
5. **Clear filter:** Click X in input or search icon to hide input

### Resizing Panels

**Tree Panel Resize:**
1. **Hover over tree divider:** Vertical bar (1px) between tree and editor
2. **Divider highlights:** Changes color to primary
3. **Drag left/right:** Tree width adjusts (160px - 400px range)
4. **Release:** Width persists in localStorage

**Editor/Preview Split:**
1. **Hover over editor/preview divider:** Vertical bar (4px) between panes
2. **Divider highlights:** Changes color to primary
3. **Drag left/right:** Adjust split percentage (15% - 85% range)
4. **Release:** Split persists in localStorage

### Switching Layout Modes

1. **Click layout mode button in toolbar:**
   - **Split icon:** Editor + Preview side-by-side
   - **Code icon:** Editor only (full width)
   - **Eye icon:** Preview only (full width)
2. **Layout changes immediately**
3. **Active mode highlighted:** Primary blue color
4. **Preference saved:** Persists in localStorage

### Opening Preview URLs

1. **Check URL bar above preview iframe** (only for .md files)
2. **Click "Production" button:** Opens `https://docs.cmlite.org/{path}` in new tab
3. **Click "Localhost" button:** Opens `http://localhost:4003/{path}` in new tab

### Building MkDocs Site (SUPER_ADMIN)

1. **Click Build button in toolbar** (hammer icon)
2. **Confirmation modal:** "Build static site? This may take a few minutes."
3. **Confirm:** Click OK
4. **Build starts:** Button shows loading spinner
5. **Wait:** ~30-60 seconds for build to complete
6. **Success message:** "Site built successfully"
7. **Check output:** Navigate to MkDocs site URL to verify

### Saving and Preview Refresh

1. **Make changes in editor**
2. **Status bar shows "Modified"** in yellow
3. **Save with Ctrl+S or Save button**
4. **Success message:** "Saved"
5. **Preview auto-refreshes:** After 500ms delay
6. **Status bar clears "Modified"**

---

## Component Breakdown

### Top Toolbar

```typescript
<Space size={8}>
  <Tooltip title="Editor + Preview">
    <Button
      type={layout === 'split' ? 'primary' : 'text'}
      icon={<ColumnWidthOutlined />}
      onClick={() => setLayout('split')}
    />
  </Tooltip>
  <Tooltip title="Editor Only">
    <Button
      type={layout === 'editor' ? 'primary' : 'text'}
      icon={<CodeOutlined />}
      onClick={() => setLayout('editor')}
    />
  </Tooltip>
  <Tooltip title="Preview Only">
    <Button
      type={layout === 'preview' ? 'primary' : 'text'}
      icon={<EyeOutlined />}
      onClick={() => setLayout('preview')}
    />
  </Tooltip>

  {dirty && (
    <Button type="primary" icon={<SaveOutlined />} onClick={saveFile} loading={saving}>
      Save
    </Button>
  )}

  <Button type="text" icon={<ReloadOutlined />} onClick={refreshPreview} />
  <Button type="text" icon={<ExportOutlined />} onClick={() => window.open(mkdocsDirectUrl, '_blank')} />

  {isSuperAdmin && (
    <Button type="text" icon={<BuildOutlined />} onClick={confirmAndBuild} loading={building} />
  )}
</Space>
```

### File Tree Component

```typescript
<Tree
  treeData={treeData}
  showIcon={false}
  showLine={false}
  selectedKeys={selectedFile ? [selectedFile] : []}
  expandedKeys={expandedKeys}
  onExpand={(keys) => setExpandedKeys(keys)}
  onSelect={(keys) => {
    if (keys.length === 0) return;
    const path = keys[0] as string;
    if (isDirectoryPath(path)) return;
    onTreeSelect(keys);
  }}
  blockNode
  titleRender={(nodeData) => {
    const nodePath = nodeData.key as string;
    const isDir = isDirectoryPath(nodePath);
    return (
      <Dropdown
        menu={{ items: getContextMenuItems(nodePath, isDir) }}
        trigger={['contextMenu']}
      >
        <span>{nodeData.title as string}</span>
      </Dropdown>
    );
  }}
/>
```

**Tree Styling (Obsidian-style):**
```css
.docs-tree .ant-tree-treenode {
  padding: 0 !important;
  min-height: 28px !important;
  line-height: 28px !important;
  border-radius: 0 !important;
  transition: background 0.15s !important;
}
.docs-tree .ant-tree-treenode:hover {
  background: rgba(255,255,255,0.06) !important;
}
.docs-tree .ant-tree-treenode-selected {
  background: rgba(255,255,255,0.10) !important;
}
```

### Monaco Editor

```typescript
<Editor
  language={selectedFile.endsWith('.md') ? 'markdown' : 'yaml'}
  theme="vs-dark"
  value={fileContent}
  onChange={onEditorChange}
  onMount={handleEditorMount}
  options={{
    minimap: { enabled: false },
    contextmenu: false,  // Disable default context menu
    wordWrap: 'on',
    lineNumbers: 'on',
    fontSize: 14,
    scrollBeyondLastLine: false,
    automaticLayout: true,
    tabSize: 2,
  }}
/>
```

### Formatting Toolbar

```typescript
<div style={{ height: 28, display: 'flex', alignItems: 'center', gap: 2 }}>
  {/* Direct buttons */}
  <Tooltip title="Bold (Ctrl+B)">
    <Button type="text" size="small" icon={<BoldOutlined />} onClick={() => handleToolbarSnippet('bold')} />
  </Tooltip>
  <Tooltip title="Italic (Ctrl+I)">
    <Button type="text" size="small" icon={<ItalicOutlined />} onClick={() => handleToolbarSnippet('italic')} />
  </Tooltip>
  {/* ... more buttons ... */}

  {/* Dropdown menus */}
  <Dropdown menu={{ items: headingItems }} trigger={['click']}>
    <Button type="text" size="small">
      <FontSizeOutlined /> H <DownOutlined />
    </Button>
  </Dropdown>

  <Dropdown menu={{ items: admonitionItems }} trigger={['click']}>
    <Button type="text" size="small">
      <AlertOutlined /> Admonitions <DownOutlined />
    </Button>
  </Dropdown>
  {/* ... more dropdowns ... */}
</div>
```

### URL Preview Bar

```typescript
const URLPreviewBar = ({ filePath }: { filePath: string | null }) => {
  if (!filePath || !filePath.endsWith('.md')) return null;

  const productionUrl = `https://docs.cmlite.org/${urlPath}/`;
  const localhostUrl = `http://localhost:4003/${urlPath}/`;

  return (
    <div style={{ height: 32, display: 'flex', alignItems: 'center', gap: 8 }}>
      <Typography.Text>Preview:</Typography.Text>
      <Button size="small" icon={<ExportOutlined />} onClick={() => openUrl(productionUrl)}>
        Production
      </Button>
      <Button size="small" icon={<ExportOutlined />} onClick={() => openUrl(localhostUrl)}>
        Localhost
      </Button>
    </div>
  );
};
```

### Snippet System

**Snippet Definition:**
```typescript
interface MkDocsSnippet {
  id: string;
  label: string;
  group: 'formatting' | 'heading' | 'admonition' | 'code' | 'insert';
  type: 'wrap' | 'block' | 'insert';
  prefix?: string;
  suffix?: string;
  template?: string;
  keybinding?: 'ctrl+b' | 'ctrl+i';
}

const SNIPPETS: MkDocsSnippet[] = [
  { id: 'bold', label: 'Bold', group: 'formatting', type: 'wrap', prefix: '**', suffix: '**', keybinding: 'ctrl+b' },
  { id: 'italic', label: 'Italic', group: 'formatting', type: 'wrap', prefix: '*', suffix: '*', keybinding: 'ctrl+i' },
  { id: 'h2', label: 'Heading 2', group: 'heading', type: 'block', template: '## $CURSOR' },
  { id: 'admonition-note', label: 'Note', group: 'admonition', type: 'block', template: '!!! note "Title"\n    Content here' },
  { id: 'code-block', label: 'Code Block', group: 'code', type: 'block', template: '```python\n$CURSOR\n```' },
  { id: 'link', label: 'Link', group: 'insert', type: 'wrap', prefix: '[', suffix: '](url)' },
  { id: 'image', label: 'Image', group: 'insert', type: 'insert', template: '![Alt text](image.png)' },
  // ... 60+ total snippets
];
```

**Apply Snippet Function:**
```typescript
function applySnippet(
  ed: monacoEditor.IStandaloneCodeEditor,
  snippet: MkDocsSnippet,
  monaco: typeof import('monaco-editor'),
) {
  const sel = ed.getSelection();
  const model = ed.getModel();
  if (!sel || !model) return;

  const selectedText = model.getValueInRange(sel);

  if (snippet.type === 'wrap' && snippet.prefix != null && snippet.suffix != null) {
    if (selectedText) {
      ed.executeEdits('mkdocs-snippet', [{
        range: sel,
        text: snippet.prefix + selectedText + snippet.suffix,
      }]);
    } else {
      const placeholder = 'text';
      ed.executeEdits('mkdocs-snippet', [{
        range: sel,
        text: snippet.prefix + placeholder + snippet.suffix,
      }]);
      // Select placeholder
      const pos = sel.getStartPosition();
      const startCol = pos.column + snippet.prefix.length;
      ed.setSelection(new monaco.Selection(pos.lineNumber, startCol, pos.lineNumber, startCol + placeholder.length));
    }
  } else if (snippet.type === 'block' && snippet.template) {
    let text = snippet.template.replace('$CURSOR', selectedText);
    ed.executeEdits('mkdocs-snippet', [{ range: sel, text }]);
  } else if (snippet.type === 'insert' && snippet.template) {
    ed.executeEdits('mkdocs-snippet', [{ range: sel, text: snippet.template }]);
  }

  ed.focus();
}
```

---

## State Management

### Local State

**File Tree & Content:**
```typescript
const [fileTree, setFileTree] = useState<FileNode[]>([]);
const [selectedFile, setSelectedFile] = useState<string | null>(null);
const [fileContent, setFileContent] = useState<string>('');
const [originalContent, setOriginalContent] = useState<string>('');
const [dirty, setDirty] = useState(false);
```

**UI State:**
```typescript
const [loading, setLoading] = useState(true);
const [saving, setSaving] = useState(false);
const [fileLoading, setFileLoading] = useState(false);
const [layout, setLayout] = useState<LayoutMode>(() => (localStorage.getItem(LAYOUT_STORAGE_KEY) as LayoutMode) || 'split');
const [splitPercent, setSplitPercent] = useState<number>(() => Number(localStorage.getItem(DIVIDER_STORAGE_KEY)) || 50);
const [treeCollapsed, setTreeCollapsed] = useState<boolean>(() => localStorage.getItem(TREE_COLLAPSED_KEY) === 'true');
const [treeWidth, setTreeWidth] = useState<number>(() => Number(localStorage.getItem(TREE_WIDTH_KEY)) || 200);
```

**Filter & Modal State:**
```typescript
const [filterQuery, setFilterQuery] = useState('');
const [filterVisible, setFilterVisible] = useState(false);
const [modalType, setModalType] = useState<'newFile' | 'newFolder' | 'rename' | null>(null);
const [modalInput, setModalInput] = useState('');
const [contextPath, setContextPath] = useState<string>('');
```

**Monaco Refs:**
```typescript
const monacoEditorRef = useRef<monacoEditor.IStandaloneCodeEditor | null>(null);
const monacoRef = useRef<typeof import('monaco-editor') | null>(null);
const previewIframeRef = useRef<HTMLIFrameElement>(null);
```

### localStorage Persistence

```typescript
useEffect(() => { localStorage.setItem(LAYOUT_STORAGE_KEY, layout); }, [layout]);
useEffect(() => { localStorage.setItem(DIVIDER_STORAGE_KEY, String(splitPercent)); }, [splitPercent]);
useEffect(() => { localStorage.setItem(TREE_COLLAPSED_KEY, String(treeCollapsed)); }, [treeCollapsed]);
useEffect(() => { localStorage.setItem(TREE_WIDTH_KEY, String(treeWidth)); }, [treeWidth]);
```

---

## API Integration

### Endpoints Used

**GET `/docs/files`** - Fetch file tree
```typescript
const { data } = await api.get<FileNode[]>('/docs/files');
```

**Response:**
```json
[
  {
    "name": "index.md",
    "path": "index.md",
    "isDirectory": false
  },
  {
    "name": "v2",
    "path": "v2",
    "isDirectory": true,
    "children": [
      {
        "name": "index.md",
        "path": "v2/index.md",
        "isDirectory": false
      }
    ]
  }
]
```

**GET `/docs/files/:filePath`** - Read file content
```typescript
const { data } = await api.get<{ path: string; content: string }>(`/docs/files/${filePath}`);
```

**Response:**
```json
{
  "path": "v2/index.md",
  "content": "# V2 Documentation\n\nWelcome to V2 docs..."
}
```

**PUT `/docs/files/:filePath`** - Update file
```typescript
await api.put(`/docs/files/${filePath}`, { content: fileContent });
```

**POST `/docs/files/:filePath`** - Create file/folder
```typescript
// Create file
await api.post(`/docs/files/${path}`, { content: '# New File\n' });

// Create folder
await api.post(`/docs/files/${path}`, { isDirectory: true });
```

**POST `/docs/files/rename`** - Rename file/folder
```typescript
await api.post('/docs/files/rename', { from: 'old-path.md', to: 'new-path.md' });
```

**DELETE `/docs/files/:filePath`** - Delete file/folder
```typescript
await api.delete(`/docs/files/${filePath}`);
```

---

## Code Examples

### Keyboard Shortcut Registration

```typescript
const handleEditorMount: OnMount = useCallback((ed, monaco) => {
  monacoEditorRef.current = ed;
  monacoRef.current = monaco;

  // Register Ctrl+B and Ctrl+I
  SNIPPETS.filter(s => s.keybinding).forEach(snippet => {
    const kb = snippet.keybinding === 'ctrl+b'
      ? monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyB
      : monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyI;
    ed.addAction({
      id: `mkdocs.${snippet.id}`,
      label: snippet.label,
      keybindings: [kb],
      run: (editor) => applySnippet(editor as monacoEditor.IStandaloneCodeEditor, snippet, monaco),
    });
  });
}, []);
```

### Drag-to-Resize Logic

```typescript
const onTreeDividerDown = useCallback(() => {
  dragging.current = 'tree';
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
}, []);

useEffect(() => {
  const onMouseMove = (e: MouseEvent) => {
    if (!dragging.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();

    if (dragging.current === 'tree') {
      const w = e.clientX - rect.left;
      setTreeWidth(Math.min(MAX_TREE_WIDTH, Math.max(MIN_TREE_WIDTH, w)));
    }
  };

  const onMouseUp = () => {
    if (dragging.current) {
      dragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
  };

  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  return () => {
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
  };
}, []);
```

### File Tree Filtering

```typescript
function filterTree(nodes: FileNode[], query: string): FileNode[] {
  const q = query.toLowerCase();
  const filtered: FileNode[] = [];

  for (const node of nodes) {
    if (node.isDirectory) {
      const childMatches = node.children ? filterTree(node.children, query) : [];
      if (childMatches.length > 0 || node.name.toLowerCase().includes(q)) {
        filtered.push({ ...node, children: childMatches.length > 0 ? childMatches : node.children });
      }
    } else {
      if (node.name.toLowerCase().includes(q)) {
        filtered.push(node);
      }
    }
  }

  return filtered;
}

// Auto-expand when filtering
const expandedKeysForFilter = useMemo(() => {
  if (filterQuery.trim()) return collectAllDirKeys(filteredTree);
  return [];
}, [filterQuery, filteredTree]);
```

---

## Performance Considerations

### Monaco Editor Lazy Load

Monaco loads from CDN when component mounts (not in main bundle).

### useCallback for Event Handlers

All drag handlers, save handler, and snippet handler use `useCallback` to prevent recreation.

### Conditional Toolbar Rendering

```typescript
{selectedFile?.endsWith('.md') && !fileLoading && (
  <div>{/* Formatting toolbar */}</div>
)}
```

**Only renders toolbar for Markdown files.**

---

## Responsive Design

### Mobile Warning

```typescript
if (isMobile) {
  return <Result status="info" title="Desktop Required" />;
}
```

**Screens < 768px:** Show warning, don't render editor.

---

## Accessibility

### Keyboard Shortcuts
- **Ctrl+S:** Save file
- **Ctrl+B:** Bold
- **Ctrl+I:** Italic
- **Tab:** Navigate through toolbar buttons, tree nodes

### Button Labels
All toolbar buttons have tooltips with keyboard shortcuts shown.

---

## Troubleshooting

### Monaco Editor Blank

**Cause:** CDN load failed or height not set

**Solution:**
```typescript
<Editor height="100%" /> // Parent must have defined height
```

### Preview Not Updating

**Cause:** Iframe src not changing or MkDocs server down

**Debug:**
```bash
# Check MkDocs container
docker compose logs mkdocs

# Restart MkDocs
docker compose restart mkdocs
```

### File Tree Not Loading

**Cause:** API endpoint failing

**Debug:**
```bash
# Check API logs
docker compose logs -f api | grep docs

# Test endpoint
curl -H "Authorization: Bearer <token>" \
  http://localhost:4000/docs/files
```

---

## Related Documentation

### Backend Integration
- [Docs Module](../../backend/modules/docs.md) - Docs routes and file operations
- [MkDocs Configuration](../../deployment/mkdocs.md) - MkDocs setup

### Features
- [Documentation System](../../features/docs/overview.md) - Feature overview
- [MkDocs Integration](../../features/docs/mkdocs-integration.md) - MkDocs setup

### User Guides
- [Admin Guide - Documentation](../../user-guides/admin-guide.md#documentation) - Editing workflows

### External Resources
- [Monaco Editor Documentation](https://microsoft.github.io/monaco-editor/) - Monaco API
- [MkDocs Documentation](https://www.mkdocs.org/) - MkDocs reference
- [Material for MkDocs](https://squidfunk.github.io/mkdocs-material/) - Theme documentation
