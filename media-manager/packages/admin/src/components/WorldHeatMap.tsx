import { memo, useMemo, useState } from 'react';
import {
  ComposableMap,
  Geographies,
  Geography,
  ZoomableGroup,
} from 'react-simple-maps';

// TopoJSON world map from natural earth data
const GEO_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json';

interface CountryData {
  country: string;      // ISO Alpha-2 code
  countryName: string;
  count: number;
}

interface WorldHeatMapProps {
  data: CountryData[];
  onCountryClick?: (countryCode: string) => void;
  selectedCountry?: string;
  height?: number;
}

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  name: string;
  count: number;
}

// ISO Alpha-2 to ISO 3166-1 numeric code mapping
// world-atlas TopoJSON uses numeric codes as IDs
const alpha2ToNumeric: Record<string, string> = {
  AF: '004', AL: '008', DZ: '012', AS: '016', AD: '020', AO: '024', AG: '028',
  AR: '032', AM: '051', AU: '036', AT: '040', AZ: '031', BS: '044', BH: '048',
  BD: '050', BB: '052', BY: '112', BE: '056', BZ: '084', BJ: '204', BT: '064',
  BO: '068', BA: '070', BW: '072', BR: '076', BN: '096', BG: '100', BF: '854',
  BI: '108', KH: '116', CM: '120', CA: '124', CV: '132', CF: '140', TD: '148',
  CL: '152', CN: '156', CO: '170', KM: '174', CG: '178', CD: '180', CR: '188',
  CI: '384', HR: '191', CU: '192', CY: '196', CZ: '203', DK: '208', DJ: '262',
  DM: '212', DO: '214', EC: '218', EG: '818', SV: '222', GQ: '226', ER: '232',
  EE: '233', ET: '231', FJ: '242', FI: '246', FR: '250', GA: '266', GM: '270',
  GE: '268', DE: '276', GH: '288', GR: '300', GD: '308', GT: '320', GN: '324',
  GW: '624', GY: '328', HT: '332', HN: '340', HU: '348', IS: '352', IN: '356',
  ID: '360', IR: '364', IQ: '368', IE: '372', IL: '376', IT: '380', JM: '388',
  JP: '392', JO: '400', KZ: '398', KE: '404', KI: '296', KP: '408', KR: '410',
  KW: '414', KG: '417', LA: '418', LV: '428', LB: '422', LS: '426', LR: '430',
  LY: '434', LI: '438', LT: '440', LU: '442', MK: '807', MG: '450', MW: '454',
  MY: '458', MV: '462', ML: '466', MT: '470', MH: '584', MR: '478', MU: '480',
  MX: '484', FM: '583', MD: '498', MC: '492', MN: '496', ME: '499', MA: '504',
  MZ: '508', MM: '104', NA: '516', NR: '520', NP: '524', NL: '528', NZ: '554',
  NI: '558', NE: '562', NG: '566', NO: '578', OM: '512', PK: '586', PW: '585',
  PA: '591', PG: '598', PY: '600', PE: '604', PH: '608', PL: '616', PT: '620',
  QA: '634', RO: '642', RU: '643', RW: '646', KN: '659', LC: '662', VC: '670',
  WS: '882', SM: '674', ST: '678', SA: '682', SN: '686', RS: '688', SC: '690',
  SL: '694', SG: '702', SK: '703', SI: '705', SB: '090', SO: '706', ZA: '710',
  SS: '728', ES: '724', LK: '144', SD: '729', SR: '740', SZ: '748', SE: '752',
  CH: '756', SY: '760', TW: '158', TJ: '762', TZ: '834', TH: '764', TL: '626',
  TG: '768', TO: '776', TT: '780', TN: '788', TR: '792', TM: '795', TV: '798',
  UG: '800', UA: '804', AE: '784', GB: '826', US: '840', UY: '858', UZ: '860',
  VU: '548', VE: '862', VN: '704', YE: '887', ZM: '894', ZW: '716',
  // Additional territories
  HK: '344', MO: '446', PR: '630', PS: '275', XK: '-99', // Kosovo uses -99 in world-atlas
};

// Reverse mapping for getting Alpha-2 from numeric
const numericToAlpha2: Record<string, string> = Object.fromEntries(
  Object.entries(alpha2ToNumeric).map(([k, v]) => [v, k])
);

// Color scale from dark to light purple based on count
function getColor(count: number, maxCount: number): string {
  if (count === 0) return '#1f2937'; // gray-800 for no data

  // Use logarithmic scale for better distribution
  const logMax = Math.log10(maxCount + 1);
  const logCount = Math.log10(count + 1);
  const intensity = logCount / logMax;

  // Gradient from purple-900 to purple-200
  const colors = [
    { threshold: 0, color: '#581c87' },    // purple-900
    { threshold: 0.2, color: '#6b21a8' },  // purple-800
    { threshold: 0.4, color: '#7c3aed' },  // purple-600
    { threshold: 0.6, color: '#8b5cf6' },  // purple-500
    { threshold: 0.8, color: '#a78bfa' },  // purple-400
    { threshold: 1, color: '#c4b5fd' },    // purple-300
  ];

  for (let i = colors.length - 1; i >= 0; i--) {
    if (intensity >= colors[i].threshold) {
      return colors[i].color;
    }
  }
  return colors[0].color;
}

function WorldHeatMap({ data, onCountryClick, selectedCountry, height = 400 }: WorldHeatMapProps) {
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    name: '',
    count: 0,
  });

  // Build lookup map from numeric codes to counts
  // Use both string and number keys since geo.id type varies
  const countryCountMap = useMemo(() => {
    const map = new Map<string | number, { count: number; name: string; alpha2: string }>();
    data.forEach(d => {
      if (!d.country) return;
      const numericCode = alpha2ToNumeric[d.country.toUpperCase()];
      if (numericCode) {
        // Store both string and number versions for reliable lookup
        map.set(numericCode, { count: d.count, name: d.countryName, alpha2: d.country });
        map.set(parseInt(numericCode, 10), { count: d.count, name: d.countryName, alpha2: d.country });
      }
    });
    return map;
  }, [data]);

  const maxCount = useMemo(() => {
    return Math.max(...data.map(d => d.count), 1);
  }, [data]);

  const selectedNumericStr = selectedCountry
    ? alpha2ToNumeric[selectedCountry.toUpperCase()]
    : null;

  const handleMouseEnter = (
    geo: { properties?: Record<string, unknown>; id?: string | number },
    event: React.MouseEvent
  ) => {
    const geoIdStr = String(geo.id);
    const countryData = countryCountMap.get(geo.id!) || countryCountMap.get(geoIdStr);
    const name = countryData?.name || (geo.properties?.name as string) || geoIdStr;
    const count = countryData?.count || 0;

    const rect = (event.currentTarget as SVGElement).closest('svg')?.getBoundingClientRect();
    if (rect) {
      setTooltip({
        visible: true,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top - 10,
        name,
        count,
      });
    }
  };

  const handleMouseLeave = () => {
    setTooltip(prev => ({ ...prev, visible: false }));
  };

  const handleMouseMove = (event: React.MouseEvent) => {
    if (tooltip.visible) {
      const rect = (event.currentTarget as SVGElement).closest('svg')?.getBoundingClientRect();
      if (rect) {
        setTooltip(prev => ({
          ...prev,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top - 10,
        }));
      }
    }
  };

  return (
    <div className="bg-gray-800 rounded-lg overflow-hidden relative" style={{ height }}>
      <ComposableMap
        projectionConfig={{
          rotate: [-10, 0, 0],
          scale: 147,
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <ZoomableGroup center={[0, 20]} zoom={1}>
          <Geographies geography={GEO_URL}>
            {({ geographies }) =>
              geographies.map((geo) => {
                // geo.id can be string or number depending on TopoJSON source
                const geoId = geo.id;
                const geoIdStr = String(geoId);
                const countryData = countryCountMap.get(geoId) || countryCountMap.get(geoIdStr);
                const count = countryData?.count || 0;
                const isSelected = geoIdStr === selectedNumericStr;
                const alpha2 = countryData?.alpha2 || numericToAlpha2[geoIdStr];

                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    onClick={() => {
                      if (alpha2 && onCountryClick) {
                        onCountryClick(alpha2);
                      }
                    }}
                    onMouseEnter={(e) => handleMouseEnter(geo, e)}
                    onMouseLeave={handleMouseLeave}
                    onMouseMove={handleMouseMove}
                    style={{
                      default: {
                        fill: isSelected ? '#f59e0b' : getColor(count, maxCount),
                        stroke: '#374151',
                        strokeWidth: 0.5,
                        outline: 'none',
                        cursor: count > 0 || alpha2 ? 'pointer' : 'default',
                      },
                      hover: {
                        fill: count > 0 ? '#f59e0b' : '#374151',
                        stroke: '#6b7280',
                        strokeWidth: 0.75,
                        outline: 'none',
                        cursor: count > 0 || alpha2 ? 'pointer' : 'default',
                      },
                      pressed: {
                        fill: '#d97706',
                        stroke: '#374151',
                        strokeWidth: 0.5,
                        outline: 'none',
                      },
                    }}
                  />
                );
              })
            }
          </Geographies>
        </ZoomableGroup>
      </ComposableMap>

      {/* Tooltip */}
      {tooltip.visible && (
        <div
          className="absolute pointer-events-none bg-gray-900 text-white px-3 py-2 rounded-lg shadow-lg text-sm z-10 whitespace-nowrap"
          style={{
            left: tooltip.x,
            top: tooltip.y,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <div className="font-medium">{tooltip.name}</div>
          <div className="text-gray-400">
            {tooltip.count > 0 ? `${tooltip.count.toLocaleString()} sessions` : 'No sessions'}
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="absolute bottom-2 left-2 flex items-center gap-3 bg-gray-900/90 rounded-lg px-3 py-2 text-xs">
        <span className="text-gray-400 font-medium">Sessions</span>
        <div className="flex items-center gap-0.5">
          <div className="w-4 h-2 rounded-sm" style={{ backgroundColor: '#581c87' }} />
          <div className="w-4 h-2 rounded-sm" style={{ backgroundColor: '#6b21a8' }} />
          <div className="w-4 h-2 rounded-sm" style={{ backgroundColor: '#7c3aed' }} />
          <div className="w-4 h-2 rounded-sm" style={{ backgroundColor: '#8b5cf6' }} />
          <div className="w-4 h-2 rounded-sm" style={{ backgroundColor: '#a78bfa' }} />
          <div className="w-4 h-2 rounded-sm" style={{ backgroundColor: '#c4b5fd' }} />
        </div>
        <span className="text-gray-500">Low to High</span>
      </div>

      {/* Stats overlay */}
      <div className="absolute top-2 right-2 bg-gray-900/90 rounded-lg px-3 py-2 text-xs">
        <span className="text-gray-400">{data.length} countries with sessions</span>
      </div>
    </div>
  );
}

export default memo(WorldHeatMap);
