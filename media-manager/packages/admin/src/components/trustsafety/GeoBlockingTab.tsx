import { useState, useEffect } from 'react';
import { getAuthHeaders } from '../../utils/api';

type GeoBlockingMode = 'disabled' | 'blocklist' | 'allowlist';

interface GeoBlockingRule {
  id: number;
  country: string;
  countryName: string | null;
  region: string | null;
  city: string | null;
  note: string | null;
  createdAt: string;
  createdBy: number | null;
}

const COUNTRIES = [
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'IT', name: 'Italy' },
  { code: 'ES', name: 'Spain' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'BR', name: 'Brazil' },
  { code: 'MX', name: 'Mexico' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
  { code: 'CN', name: 'China' },
  { code: 'IN', name: 'India' },
  { code: 'RU', name: 'Russia' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'SG', name: 'Singapore' },
  { code: 'PH', name: 'Philippines' },
  { code: 'TH', name: 'Thailand' },
  { code: 'VN', name: 'Vietnam' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'PL', name: 'Poland' },
  { code: 'SE', name: 'Sweden' },
  { code: 'NO', name: 'Norway' },
  { code: 'DK', name: 'Denmark' },
  { code: 'FI', name: 'Finland' },
  { code: 'AT', name: 'Austria' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'BE', name: 'Belgium' },
  { code: 'PT', name: 'Portugal' },
  { code: 'GR', name: 'Greece' },
  { code: 'CZ', name: 'Czech Republic' },
  { code: 'HU', name: 'Hungary' },
  { code: 'RO', name: 'Romania' },
  { code: 'UA', name: 'Ukraine' },
  { code: 'TR', name: 'Turkey' },
  { code: 'AR', name: 'Argentina' },
  { code: 'CL', name: 'Chile' },
  { code: 'CO', name: 'Colombia' },
  { code: 'NZ', name: 'New Zealand' },
  { code: 'IE', name: 'Ireland' },
  { code: 'IL', name: 'Israel' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'EG', name: 'Egypt' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'KE', name: 'Kenya' },
  { code: 'PK', name: 'Pakistan' },
].sort((a, b) => a.name.localeCompare(b.name));

export function GeoBlockingTab() {
  const [mode, setMode] = useState<GeoBlockingMode>('disabled');
  const [rules, setRules] = useState<GeoBlockingRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [newCountry, setNewCountry] = useState('');
  const [newRegion, setNewRegion] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newNote, setNewNote] = useState('');
  const [addingRule, setAddingRule] = useState(false);

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/admin/geo-blocking`, {
        headers: getAuthHeaders(),
      });
      if (!response.ok) throw new Error('Failed to fetch geo-blocking config');
      const data = await response.json();
      setMode(data.mode);
      setRules(data.rules);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const updateMode = async (newMode: GeoBlockingMode) => {
    if (newMode === mode) return;

    try {
      setSaving(true);
      const response = await fetch(`/api/admin/geo-blocking/mode`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ mode: newMode }),
      });
      if (!response.ok) throw new Error('Failed to update mode');
      setMode(newMode);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setSaving(false);
    }
  };

  const addRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCountry) return;

    try {
      setAddingRule(true);
      const countryInfo = COUNTRIES.find(c => c.code === newCountry);
      const response = await fetch(`/api/admin/geo-blocking/rules`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          country: newCountry,
          countryName: countryInfo?.name,
          region: newRegion || undefined,
          city: newCity || undefined,
          note: newNote || undefined,
        }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to add rule');
      }
      const rule = await response.json();
      setRules([...rules, rule].sort((a, b) => a.country.localeCompare(b.country)));
      setNewCountry('');
      setNewRegion('');
      setNewCity('');
      setNewNote('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setAddingRule(false);
    }
  };

  const deleteRule = async (ruleId: number) => {
    if (!confirm('Delete this rule?')) return;

    try {
      const response = await fetch(`/api/admin/geo-blocking/rules/${ruleId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!response.ok) throw new Error('Failed to delete rule');
      setRules(rules.filter(r => r.id !== ruleId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Description */}
      <p className="text-gray-400">
        Restrict access based on geographic location. Uses GeoIP data from visitor sessions.
      </p>

      {/* Error Banner */}
      {error && (
        <div className="bg-red-500/20 border border-red-500/50 rounded-lg p-4 text-red-400">
          {error}
        </div>
      )}

      {/* Mode Selection */}
      <div className="bg-gray-800 rounded-lg p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Mode</h2>
        <div className="flex gap-4">
          <button
            onClick={() => updateMode('disabled')}
            disabled={saving}
            className={`px-4 py-2 rounded-lg font-medium transition-colors cursor-pointer ${
              mode === 'disabled'
                ? 'bg-gray-600 text-white ring-2 ring-gray-400'
                : 'bg-gray-700 text-gray-400 hover:bg-gray-600 hover:text-white'
            }`}
          >
            Disabled
          </button>
          <button
            onClick={() => updateMode('blocklist')}
            disabled={saving}
            className={`px-4 py-2 rounded-lg font-medium transition-colors cursor-pointer ${
              mode === 'blocklist'
                ? 'bg-red-600 text-white ring-2 ring-red-400'
                : 'bg-gray-700 text-gray-400 hover:bg-gray-600 hover:text-white'
            }`}
          >
            Blocklist
          </button>
          <button
            onClick={() => updateMode('allowlist')}
            disabled={saving}
            className={`px-4 py-2 rounded-lg font-medium transition-colors cursor-pointer ${
              mode === 'allowlist'
                ? 'bg-green-600 text-white ring-2 ring-green-400'
                : 'bg-gray-700 text-gray-400 hover:bg-gray-600 hover:text-white'
            }`}
          >
            Allowlist
          </button>
        </div>
        <p className="text-gray-500 text-sm mt-3">
          {mode === 'disabled' && 'Geo-blocking is disabled. All regions can access the site.'}
          {mode === 'blocklist' && 'Blocklist mode: All regions allowed EXCEPT those in the rules below.'}
          {mode === 'allowlist' && 'Allowlist mode: All regions blocked EXCEPT those in the rules below.'}
        </p>
      </div>

      {/* Add Rule Form */}
      {mode !== 'disabled' && (
        <div className="bg-gray-800 rounded-lg p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Add Rule</h2>
          <form onSubmit={addRule} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Country <span className="text-red-400">*</span>
                </label>
                <select
                  value={newCountry}
                  onChange={(e) => setNewCountry(e.target.value)}
                  required
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">Select country...</option>
                  {COUNTRIES.map(c => (
                    <option key={c.code} value={c.code}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Region (optional)
                </label>
                <input
                  type="text"
                  value={newRegion}
                  onChange={(e) => setNewRegion(e.target.value)}
                  placeholder="e.g., CA, TX"
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  City (optional)
                </label>
                <input
                  type="text"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  placeholder="e.g., Los Angeles"
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Reason for rule"
                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={addingRule || !newCountry}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors"
            >
              {addingRule ? 'Adding...' : 'Add Rule'}
            </button>
          </form>
        </div>
      )}

      {/* Rules Table */}
      {mode !== 'disabled' && (
        <div className="bg-gray-800 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-gray-700">
            <h2 className="text-lg font-semibold text-white">
              {mode === 'blocklist' ? 'Blocked Regions' : 'Allowed Regions'}
              <span className="ml-2 text-gray-500 font-normal">({rules.length})</span>
            </h2>
          </div>
          {rules.length === 0 ? (
            <div className="p-8 text-center text-gray-500">
              No rules configured yet.
              {mode === 'blocklist' && ' All regions are currently allowed.'}
              {mode === 'allowlist' && ' All regions are currently blocked.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-700/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Country
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Region
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      City
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Note
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Created
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-700">
                  {rules.map((rule) => (
                    <tr key={rule.id} className="hover:bg-gray-700/50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-white font-medium">
                          {rule.countryName || rule.country}
                        </span>
                        <span className="ml-2 text-gray-500 text-sm">({rule.country})</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-400">
                        {rule.region || '-'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-400">
                        {rule.city || '-'}
                      </td>
                      <td className="px-4 py-3 text-gray-400 max-w-xs truncate">
                        {rule.note || '-'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-500 text-sm">
                        {new Date(rule.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          onClick={() => deleteRule(rule.id)}
                          className="text-red-400 hover:text-red-300 transition-colors"
                          title="Delete rule"
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Info Box */}
      <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
        <h3 className="text-blue-400 font-medium mb-2">How it works</h3>
        <ul className="text-gray-400 text-sm space-y-1">
          <li>
            <strong className="text-gray-300">Blocklist mode:</strong> All visitors are allowed except those from regions in the rules list.
          </li>
          <li>
            <strong className="text-gray-300">Allowlist mode:</strong> All visitors are blocked except those from regions in the rules list.
          </li>
          <li>
            Rules are hierarchical: a country-only rule blocks/allows the entire country. Adding region/city creates more specific rules.
          </li>
          <li>
            Blocked visitors receive HTTP 451 (Unavailable For Legal Reasons) response.
          </li>
          <li>
            Changes take effect within 1 minute due to caching.
          </li>
        </ul>
      </div>
    </div>
  );
}
