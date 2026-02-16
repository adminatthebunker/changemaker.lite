import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ConfigProvider, Spin, Typography, theme, Button, Tooltip, message } from 'antd';
import { Link } from 'react-router-dom';
import { ArrowLeftOutlined, AimOutlined, FullscreenOutlined, FullscreenExitOutlined } from '@ant-design/icons';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap, useMapEvents } from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import axios from 'axios';

// Extend Leaflet Map type to include private animation properties
declare module 'leaflet' {
  interface Map {
    _animatingZoom?: boolean;
    _moving?: boolean;
  }
}
import { useSettingsStore } from '@/stores/settings.store';
import type { MapSettings, Location, SupportLevel, PublicCut } from '@/types/api';
import { SUPPORT_LEVEL_LABELS } from '@/types/api';
import { groupLocations, getMarkerColor } from '@/components/map/mapUtils';
import MapLegend from '@/components/map/MapLegend';
import CutOverlays from '@/components/map/CutOverlays';
import CutOverlayControls from '@/components/map/CutOverlayControls';
import 'leaflet/dist/leaflet.css';

type BoundsQuery = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
};

const HEADER_HEIGHT = 48;

function FlyToPosition({ position }: { position: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo(position, 17, { duration: 1.5 });
  }, [map, position]);
  return null;
}

function FullscreenInvalidator() {
  const map = useMap();
  useEffect(() => {
    const handler = () => {
      setTimeout(() => map.invalidateSize(), 100);
    };
    document.addEventListener('fullscreenchange', handler);
    document.addEventListener('webkitfullscreenchange', handler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      document.removeEventListener('webkitfullscreenchange', handler);
    };
  }, [map]);
  return null;
}

function MapEventsHandler({ onMove }: { onMove: (map: LeafletMap) => void }) {
  const map = useMapEvents({
    moveend: () => {
      // Only trigger if not animating to prevent Leaflet state corruption
      if (!map._animatingZoom && !map._moving) {
        onMove(map);
      }
    },
    zoomend: () => {
      // Wait a tick for Leaflet to finish internal zoom state updates
      setTimeout(() => {
        if (!map._animatingZoom && !map._moving) {
          onMove(map);
        }
      }, 100);
    },
  });
  return null;
}

function CenterOnSettings({ settings }: { settings: MapSettings | null }) {
  const map = useMap();

  useEffect(() => {
    if (!settings?.latitude || !settings?.longitude) return;
    const lat = parseFloat(settings.latitude);
    const lng = parseFloat(settings.longitude);
    const zoom = settings.zoom ?? 12;

    // Use setView to imperatively update map center
    map.setView([lat, lng], zoom);
  }, [map, settings]);

  return null;
}

export default function MapPage() {
  const [settings, setSettings] = useState<MapSettings | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [cuts, setCuts] = useState<PublicCut[]>([]);
  const [visibleCutIds, setVisibleCutIds] = useState<Set<string>>(new Set());
  const [userPosition, setUserPosition] = useState<[number, number] | null>(null);
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const fetchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const abortControllerRef = useRef<AbortController | null>(null);
  const { settings: siteSettings } = useSettingsStore();

  const fetchLocations = useCallback(async (b: BoundsQuery) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    setLoadingLocations(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const params = new URLSearchParams({
        minLat: b.minLat.toString(),
        maxLat: b.maxLat.toString(),
        minLng: b.minLng.toString(),
        maxLng: b.maxLng.toString(),
      });
      const res = await axios.get<Location[]>(`/api/map/locations/public?${params}`, {
        signal: controller.signal,
      });

      // Check if we hit the safety limit
      const limitHit = res.headers['x-location-limit-hit'] === 'true';
      if (limitHit) {
        message.warning('Too many locations in view. Zoom in for more detail.', 3);
      }

      setLocations(res.data);
    } catch (err) {
      if (!axios.isCancel(err)) {
        message.error('Failed to load locations');
      }
    } finally {
      setLoadingLocations(false);
      abortControllerRef.current = null;
    }
  }, []);

  const handleMapMove = useCallback((map: LeafletMap) => {
    const b = map.getBounds();
    const newBounds = {
      minLat: b.getSouth(),
      maxLat: b.getNorth(),
      minLng: b.getWest(),
      maxLng: b.getEast(),
    };

    clearTimeout(fetchTimerRef.current);
    fetchTimerRef.current = setTimeout(() => {
      fetchLocations(newBounds);
    }, 800); // Increased debounce to 800ms to allow zoom animations to complete
  }, [fetchLocations]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [settingsRes, cutsRes] = await Promise.all([
          axios.get<MapSettings>('/api/map/settings'),
          axios.get<PublicCut[]>('/api/map/cuts/public'),
        ]);
        setSettings(settingsRes.data);
        setCuts(cutsRes.data);
        setVisibleCutIds(new Set(cutsRes.data.map((c) => c.id)));
      } catch {
        // Still render map with defaults
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Clear user position after 30s
  useEffect(() => {
    if (userPosition) {
      const timer = setTimeout(() => setUserPosition(null), 30000);
      return () => clearTimeout(timer);
    }
  }, [userPosition]);

  // Track fullscreen state
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    document.addEventListener('webkitfullscreenchange', handler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      document.removeEventListener('webkitfullscreenchange', handler);
    };
  }, []);

  const groups = useMemo(() => groupLocations(locations as any), [locations]);

  const center: [number, number] = settings?.latitude && settings?.longitude
    ? [parseFloat(settings.latitude), parseFloat(settings.longitude)]
    : [45.4215, -75.6972];
  const zoom = settings?.zoom ?? 12;

  const handleGeolocate = useCallback(() => {
    if (!navigator.geolocation) {
      message.error('Geolocation not supported');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserPosition(p);
        setFlyTo(p);
        setTimeout(() => setFlyTo(null), 2000);
      },
      () => message.error('Could not get your location'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  const handleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      const requestFs = el.requestFullscreen || (el as any).webkitRequestFullscreen;
      if (requestFs) requestFs.call(el);
    } else {
      const exitFs = document.exitFullscreen || (document as any).webkitExitFullscreen;
      if (exitFs) exitFs.call(document);
    }
  }, []);

  const toggleCut = useCallback((id: string) => {
    setVisibleCutIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: siteSettings?.publicColorPrimary ?? '#3498db',
          colorBgBase: siteSettings?.publicColorBgBase ?? '#0d1b2a',
          colorBgContainer: siteSettings?.publicColorBgContainer ?? '#1b2838',
          colorBgElevated: siteSettings?.publicColorBgContainer ?? '#1b2838',
          colorBorder: 'rgba(255,255,255,0.1)',
          colorBorderSecondary: 'rgba(255,255,255,0.06)',
          borderRadius: 8,
          colorLink: siteSettings?.publicColorPrimary ?? '#3498db',
        },
      }}
    >
      <div ref={containerRef} style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: siteSettings?.publicColorBgBase ?? '#0d1b2a' }}>
        {/* Thin header */}
        <div
          style={{
            height: HEADER_HEIGHT,
            background: siteSettings?.publicHeaderGradient ?? 'linear-gradient(135deg, #005a9c 0%, #007acc 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 16px',
            flexShrink: 0,
          }}
        >
          <Link to="/campaigns" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
            <ArrowLeftOutlined style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14 }} />
            <Typography.Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>
              Back to Campaigns
            </Typography.Text>
          </Link>
          <Typography.Text strong style={{ fontSize: 16, color: '#fff' }}>
            {siteSettings?.organizationName ?? 'Changemaker Lite'}
          </Typography.Text>
          <div style={{ width: 140 }} /> {/* Spacer for centering */}
        </div>

        {/* Full-viewport map */}
        {loading ? (
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <Spin size="large" />
          </div>
        ) : (
          <div style={{ flex: 1, position: 'relative' }}>
            {/* Floating controls */}
            <div
              style={{
                position: 'absolute',
                top: 10,
                right: 10,
                zIndex: 1000,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <Tooltip title="My Location" placement="left">
                <Button
                  type="primary"
                  shape="circle"
                  icon={<AimOutlined />}
                  onClick={handleGeolocate}
                  style={{ background: 'rgba(27, 40, 56, 0.9)', borderColor: 'rgba(255,255,255,0.2)' }}
                />
              </Tooltip>
              <Tooltip title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'} placement="left">
                <Button
                  type="primary"
                  shape="circle"
                  icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
                  onClick={handleFullscreen}
                  style={{ background: 'rgba(27, 40, 56, 0.9)', borderColor: 'rgba(255,255,255,0.2)' }}
                />
              </Tooltip>
            </div>

            {loadingLocations && (
              <div style={{ position: 'absolute', top: 16, right: 16, zIndex: 1000 }}>
                <Spin size="small" />
              </div>
            )}

            <MapContainer
              center={center}
              zoom={zoom}
              style={{ width: '100%', height: '100%' }}
              scrollWheelZoom={true}
            >
              <FullscreenInvalidator />
              <CenterOnSettings settings={settings} />
              <MapEventsHandler onMove={handleMapMove} />
              {flyTo && <FlyToPosition position={flyTo} />}
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              {/* Cut overlays (render beneath markers) */}
              <CutOverlays cuts={cuts} visibleCutIds={visibleCutIds} />

              {/* User position */}
              {userPosition && (
                <CircleMarker
                  center={userPosition}
                  radius={8}
                  pathOptions={{
                    fillColor: '#2196F3',
                    fillOpacity: 0.9,
                    color: '#fff',
                    weight: 2,
                    opacity: 1,
                  }}
                />
              )}

              {groups.map((group, idx) => {
                const color = getMarkerColor(group.dominantLevel);
                const radius = group.isMultiUnit ? 10 : 7;

                return (
                  <CircleMarker
                    key={idx}
                    center={[group.latitude, group.longitude]}
                    radius={radius}
                    pathOptions={{
                      fillColor: color,
                      fillOpacity: 0.8,
                      color: '#fff',
                      weight: group.isMultiUnit ? 2 : 1,
                      opacity: 0.9,
                    }}
                  >
                    <Popup>
                      <div style={{ minWidth: 180, maxWidth: 280 }}>
                        {group.isMultiUnit ? (
                          // Multi-unit building display
                          <>
                            <div style={{ marginBottom: 8, paddingBottom: 8, borderBottom: '2px solid #a02c8d' }}>
                              <div style={{ fontWeight: 600, fontSize: 14, color: '#a02c8d' }}>
                                🏢 {group.location.address || 'Multi-Unit Building'}
                              </div>
                              <div style={{ fontSize: 11, color: '#666', marginTop: 2 }}>
                                {group.location.addresses.length} units
                              </div>
                            </div>
                            {group.location.addresses
                              .sort((a, b) => {
                                // Sort by unit number
                                const aUnit = a.unitNumber || '';
                                const bUnit = b.unitNumber || '';
                                return aUnit.localeCompare(bUnit, undefined, { numeric: true });
                              })
                              .map((addr, i) => (
                                <div
                                  key={addr.id}
                                  style={{
                                    marginBottom: i < group.location.addresses.length - 1 ? 8 : 0,
                                    paddingBottom: i < group.location.addresses.length - 1 ? 8 : 0,
                                    borderBottom: i < group.location.addresses.length - 1 ? '1px solid #eee' : 'none',
                                  }}
                                >
                                  {addr.unitNumber && (
                                    <div style={{ fontSize: 12, fontWeight: 600, color: '#555' }}>
                                      Unit {addr.unitNumber}
                                    </div>
                                  )}
                                  {addr.supportLevel && (
                                    <div style={{ fontSize: 12, marginTop: 2 }}>
                                      <span
                                        style={{
                                          display: 'inline-block',
                                          width: 8,
                                          height: 8,
                                          borderRadius: '50%',
                                          backgroundColor: getMarkerColor(addr.supportLevel as SupportLevel),
                                          marginRight: 4,
                                        }}
                                      />
                                      {SUPPORT_LEVEL_LABELS[addr.supportLevel as SupportLevel]}
                                    </div>
                                  )}
                                  {addr.sign && (
                                    <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>
                                      Sign{addr.signSize ? ` (${addr.signSize})` : ''}
                                    </div>
                                  )}
                                </div>
                              ))}
                          </>
                        ) : (
                          // Single unit display
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>
                              {group.location.address || 'Unknown address'}
                            </div>
                            {group.location.addresses[0]?.unitNumber && (
                              <div style={{ fontSize: 12, color: '#666' }}>Unit {group.location.addresses[0].unitNumber}</div>
                            )}
                            {group.location.addresses[0]?.supportLevel && (
                              <div style={{ fontSize: 12 }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    width: 8,
                                    height: 8,
                                    borderRadius: '50%',
                                    backgroundColor: getMarkerColor(group.location.addresses[0].supportLevel as SupportLevel),
                                    marginRight: 4,
                                  }}
                                />
                                {SUPPORT_LEVEL_LABELS[group.location.addresses[0].supportLevel as SupportLevel]}
                              </div>
                            )}
                            {group.location.addresses[0]?.sign && (
                              <div style={{ fontSize: 11, color: '#888' }}>
                                Sign{group.location.addresses[0].signSize ? ` (${group.location.addresses[0].signSize})` : ''}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </Popup>
                  </CircleMarker>
                );
              })}
            </MapContainer>
            <MapLegend variant="public" />

            {/* Cut overlay controls */}
            {cuts.length > 0 && (
              <CutOverlayControls
                cuts={cuts}
                visibleCutIds={visibleCutIds}
                onToggleCut={toggleCut}
                variant="public"
              />
            )}
          </div>
        )}
      </div>
    </ConfigProvider>
  );
}
