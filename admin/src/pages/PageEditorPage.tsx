import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, Switch, Space, Typography, message, Spin, Tag, Grid, Result, theme } from 'antd';
import { ArrowLeftOutlined, SaveOutlined, EyeOutlined } from '@ant-design/icons';
import Editor from '@monaco-editor/react';
import { api } from '@/lib/api';
import GrapesJSEditor from '@/components/GrapesJSEditor';
import type { GrapesJSEditorHandle } from '@/components/GrapesJSEditor';
import type { LandingPage, PageBlock } from '@/types/api';

const { Text } = Typography;

export default function PageEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [page, setPage] = useState<LandingPage | null>(null);
  const [blocks, setBlocks] = useState<PageBlock[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [codeContent, setCodeContent] = useState('');
  const editorRef = useRef<GrapesJSEditorHandle>(null);
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const { token } = theme.useToken();

  const isCodeMode = page?.editorMode === 'CODE';

  useEffect(() => {
    const fetchData = async () => {
      try {
        if (isCodeMode) {
          // CODE mode only needs page data
          const pageRes = await api.get<LandingPage>(`/pages/${id}`);
          setPage(pageRes.data);
          setCodeContent(pageRes.data.htmlOutput || '');
        } else {
          const [pageRes, blocksRes] = await Promise.all([
            api.get<LandingPage>(`/pages/${id}`),
            api.get<PageBlock[]>('/page-blocks'),
          ]);
          setPage(pageRes.data);
          setBlocks(blocksRes.data);
          setCodeContent(pageRes.data.htmlOutput || '');
        }
      } catch {
        message.error('Failed to load page');
        navigate('/app/pages');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveVisual = useCallback(async (data: { projectData: Record<string, unknown>; html: string; css: string }) => {
    if (!page) return;
    setSaving(true);
    try {
      const { data: updated } = await api.put<LandingPage>(`/pages/${page.id}`, {
        blocks: data.projectData,
        htmlOutput: data.html,
        cssOutput: data.css,
      });
      setPage(updated);
      message.success('Page saved');
    } catch {
      message.error('Failed to save page');
    } finally {
      setSaving(false);
    }
  }, [page]);

  const handleSaveCode = useCallback(async () => {
    if (!page) return;
    setSaving(true);
    try {
      const { data: updated } = await api.put<LandingPage>(`/pages/${page.id}`, {
        htmlOutput: codeContent,
      });
      setPage(updated);
      message.success('Page saved');
    } catch {
      message.error('Failed to save page');
    } finally {
      setSaving(false);
    }
  }, [page, codeContent]);

  const handleTogglePublished = async () => {
    if (!page) return;
    try {
      const { data: updated } = await api.put<LandingPage>(`/pages/${page.id}`, {
        published: !page.published,
      });
      setPage(updated);
      message.success(updated.published ? 'Page published' : 'Page unpublished');
    } catch {
      message.error('Failed to update page');
    }
  };

  // Ctrl+S handler for CODE mode
  useEffect(() => {
    if (!isCodeMode) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSaveCode();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isCodeMode, handleSaveCode]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!page) return null;

  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', padding: 24, background: token.colorBgBase }}>
        <Result
          status="info"
          title="Desktop Required"
          subTitle={`The ${isCodeMode ? 'code' : 'page'} editor requires a desktop browser. Please switch to a larger screen to edit this page.`}
          extra={
            <Button type="primary" onClick={() => navigate('/app/pages')}>
              Back to Pages
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: token.colorBgBase }}>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 16px',
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
          background: token.colorBgBase,
          zIndex: 10,
          flexShrink: 0,
        }}
      >
        <Space>
          <Button
            type="text"
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate('/app/pages')}
            aria-label="Back to pages list"
            style={{ color: '#fff' }}
          />
          <Text strong style={{ color: '#fff', fontSize: 16 }}>{page.title}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>/p/{page.slug}</Text>
          <Tag color={isCodeMode ? 'blue' : 'green'}>{isCodeMode ? 'Code' : 'Visual'}</Tag>
        </Space>
        <Space>
          <Space size={4}>
            <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 13 }}>Published</Text>
            <Switch
              checked={page.published}
              onChange={handleTogglePublished}
              size="small"
            />
          </Space>
          {page.published && (
            <Tag color="green">Live</Tag>
          )}
          {page.published && (
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => window.open(`/p/${page.slug}`, '_blank')}
            >
              Preview
            </Button>
          )}
          <Button
            type="primary"
            size="small"
            icon={<SaveOutlined />}
            loading={saving}
            onClick={() => {
              if (isCodeMode) {
                handleSaveCode();
              } else {
                editorRef.current?.triggerSave();
              }
            }}
          >
            Save
          </Button>
        </Space>
      </div>

      {/* Editor — conditional on mode */}
      {isCodeMode ? (
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <Editor
            height="100%"
            defaultLanguage="html"
            theme="vs-dark"
            value={codeContent}
            onChange={(value) => setCodeContent(value ?? '')}
            options={{
              wordWrap: 'on',
              minimap: { enabled: false },
              fontSize: 14,
              scrollBeyondLastLine: false,
              automaticLayout: true,
            }}
          />
        </div>
      ) : (
        <GrapesJSEditor
          ref={editorRef}
          initialData={page.blocks as Record<string, unknown>}
          onSave={handleSaveVisual}
          customBlocks={blocks}
        />
      )}
    </div>
  );
}
