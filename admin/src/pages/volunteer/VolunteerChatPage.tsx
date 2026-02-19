import { useState, useEffect, useCallback, useRef } from 'react';
import { Button, Spin, Result, Grid } from 'antd';
import { MessageOutlined } from '@ant-design/icons';
import { api } from '@/lib/api';
import { buildServiceUrl } from '@/lib/service-url';

interface RCConfig {
  enabled: boolean;
  embedPort: number;
  subdomain: string;
  domain: string;
}

interface RCAuthResponse {
  authToken: string;
  rcUserId: string;
}

export default function VolunteerChatPage() {
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [online, setOnline] = useState<boolean | null>(null);
  const [rcConfig, setRcConfig] = useState<RCConfig | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const fetchAndAuth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statusRes, configRes] = await Promise.all([
        api.get<{ online: boolean; enabled: boolean }>('/rocketchat/status'),
        api.get<RCConfig>('/rocketchat/config'),
      ]);
      setOnline(statusRes.data.online);
      setRcConfig(configRes.data);

      if (statusRes.data.online && statusRes.data.enabled) {
        const authRes = await api.post<RCAuthResponse>('/rocketchat/auth');
        setAuthToken(authRes.data.authToken);
      }
    } catch {
      setOnline(false);
      setError('Could not connect to chat service');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAndAuth();
  }, [fetchAndAuth]);

  const handleIframeLoad = useCallback(() => {
    if (authToken && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        { externalCommand: 'login-with-token', token: authToken },
        '*',
      );
    }
  }, [authToken]);

  if (isMobile) {
    return (
      <div style={{ padding: 24, textAlign: 'center' }}>
        <Result
          icon={<MessageOutlined style={{ fontSize: 48 }} />}
          title="Desktop Recommended"
          subTitle="Chat works best on a larger screen."
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!rcConfig?.enabled) {
    return (
      <div style={{ padding: 24 }}>
        <Result status="info" title="Chat Not Available" subTitle="Team chat has not been enabled yet." />
      </div>
    );
  }

  if (!online || error) {
    return (
      <div style={{ padding: 24 }}>
        <Result
          status="error"
          title="Chat Unavailable"
          subTitle={error || 'Chat service is not running.'}
          extra={<Button type="primary" onClick={fetchAndAuth}>Retry</Button>}
        />
      </div>
    );
  }

  const serviceUrl = buildServiceUrl(rcConfig.subdomain, rcConfig.domain, rcConfig.embedPort);
  const iframeSrc = `${serviceUrl}/channel/general?layout=embedded`;

  return (
    <iframe
      ref={iframeRef}
      src={iframeSrc}
      onLoad={handleIframeLoad}
      style={{
        width: '100%',
        height: 'calc(100vh - 64px)',
        border: 'none',
        display: 'block',
      }}
      title="Team Chat"
      allow="microphone; camera"
    />
  );
}
