import type { ReactNode } from 'react';
import { Result } from 'antd';
import { useSettingsStore } from '@/stores/settings.store';
import type { SiteSettings } from '@/types/api';

interface FeatureGateProps {
  feature: keyof Pick<SiteSettings, 'enableInfluence' | 'enableMap' | 'enableLandingPages' | 'enableNewsletter' | 'enableMediaFeatures'>;
  children: ReactNode;
}

export default function FeatureGate({ feature, children }: FeatureGateProps) {
  const { settings, loading } = useSettingsStore();

  // While loading or if settings haven't arrived yet, render children (optimistic)
  if (loading || !settings) return <>{children}</>;

  if (settings[feature] === false) {
    return (
      <Result
        status="404"
        title="Not Available"
        subTitle="This feature is currently disabled."
        style={{ paddingTop: 80 }}
      />
    );
  }

  return <>{children}</>;
}
