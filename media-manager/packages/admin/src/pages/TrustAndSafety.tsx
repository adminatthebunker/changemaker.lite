import { useState, useEffect } from 'react';
import {
  loadTrustSafetyTab,
  saveTrustSafetyTab,
  type TrustSafetyTab,
} from '../hooks/useTabStatePersistence';
import { CommentsTab, ReportsTab, GeoBlockingTab, SessionsTab } from '../components/trustsafety';

export default function TrustAndSafety() {
  const [activeTab, setActiveTab] = useState<TrustSafetyTab>(() => loadTrustSafetyTab());
  const [reportsPending, setReportsPending] = useState(0);
  const [onlineCount, setOnlineCount] = useState(0);

  useEffect(() => {
    saveTrustSafetyTab(activeTab);
  }, [activeTab]);

  const tabs: { id: TrustSafetyTab; label: string; badge?: number }[] = [
    { id: 'comments', label: 'Comments' },
    { id: 'reports', label: 'Reports', badge: reportsPending > 0 ? reportsPending : undefined },
    { id: 'geo', label: 'Geo' },
    { id: 'sessions', label: 'Sessions', badge: onlineCount > 0 ? onlineCount : undefined },
  ];

  return (
    <div className="space-y-6">
      {/* Header with tabs */}
      <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
        <h2 className="text-2xl font-bold text-white shrink-0">Trust & Safety</h2>
        <div className="flex gap-1 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] md:min-h-0 px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-purple-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white'
              }`}
            >
              {tab.label}
              {tab.badge !== undefined && (
                <span
                  className={`px-2 py-0.5 text-xs rounded-full ${
                    activeTab === tab.id
                      ? 'bg-white/20 text-white'
                      : tab.id === 'reports'
                      ? 'bg-red-600 text-white'
                      : 'bg-green-600 text-white'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      {activeTab === 'comments' && <CommentsTab />}
      {activeTab === 'reports' && <ReportsTab onPendingCountChange={setReportsPending} />}
      {activeTab === 'geo' && <GeoBlockingTab />}
      {activeTab === 'sessions' && (
        <SessionsTab isActive={activeTab === 'sessions'} onOnlineCountChange={setOnlineCount} />
      )}
    </div>
  );
}
