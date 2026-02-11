import { useEffect } from 'react';
import { ConfigProvider, Layout, Typography, theme } from 'antd';
import { Outlet, Link } from 'react-router-dom';
import { useSettingsStore } from '@/stores/settings.store';

const { Header, Content, Footer } = Layout;

export default function PublicLayout() {
  const { settings } = useSettingsStore();

  const colorPrimary = settings?.publicColorPrimary ?? '#3498db';
  const colorBgBase = settings?.publicColorBgBase ?? '#0d1b2a';
  const colorBgContainer = settings?.publicColorBgContainer ?? '#1b2838';
  const headerGradient = settings?.publicHeaderGradient ?? 'linear-gradient(135deg, #005a9c 0%, #007acc 100%)';
  const orgName = settings?.organizationName ?? 'Changemaker Lite';
  const footerText = settings?.footerText ?? 'Powered by Changemaker Lite';
  const logoUrl = settings?.organizationLogoUrl;

  // Dynamic document title + favicon for public pages
  useEffect(() => {
    if (!settings) return;
    document.title = settings.organizationName || 'Changemaker Lite';
    if (settings.organizationFaviconUrl) {
      let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = settings.organizationFaviconUrl;
    }
  }, [settings]);

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary,
          colorBgBase,
          colorBgContainer,
          colorBgElevated: colorBgContainer,
          colorBorder: 'rgba(255,255,255,0.1)',
          colorBorderSecondary: 'rgba(255,255,255,0.06)',
          borderRadius: 8,
          colorLink: colorPrimary,
        },
      }}
    >
      <Layout style={{ minHeight: '100vh', background: colorBgBase }}>
        <Header
          style={{
            background: headerGradient,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 24px',
            height: 56,
            borderBottom: 'none',
          }}
        >
          <Link to="/campaigns" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 10 }}>
            {logoUrl && (
              <img
                src={logoUrl}
                alt={orgName}
                style={{ maxHeight: 32, objectFit: 'contain' }}
              />
            )}
            <Typography.Text strong style={{ fontSize: 18, color: '#fff' }}>
              {orgName}
            </Typography.Text>
          </Link>
        </Header>
        <Content
          style={{
            maxWidth: 960,
            width: '100%',
            margin: '0 auto',
            padding: '24px 16px',
          }}
        >
          <Outlet />
        </Content>
        <Footer
          style={{
            textAlign: 'center',
            background: 'transparent',
            color: 'rgba(255,255,255,0.35)',
            fontSize: 13,
            borderTop: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div>{footerText}</div>
          <div style={{ marginTop: 8 }}>
            <Link to="/campaigns" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>
              Return to Main Page
            </Link>
          </div>
        </Footer>
      </Layout>
    </ConfigProvider>
  );
}
