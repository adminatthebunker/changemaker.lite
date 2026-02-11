import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Spin, Checkbox, Button, Typography, message } from 'antd';
import { EditOutlined, DragOutlined } from '@ant-design/icons';
import { MapContainer, CircleMarker, Popup, Marker, useMap, useMapEvents } from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import L from 'leaflet';
import { api } from '@/lib/api';
import type { Location, MapSettings, SupportLevel, Cut } from '@/types/api';
import { SUPPORT_LEVEL_LABELS, SUPPORT_LEVEL_COLORS } from '@/types/api';
import { groupLocations, getMarkerColor } from './mapUtils';
import MapLegend from './MapLegend';
import MapControls from './MapControls';
import AddLocationMode from './AddLocationMode';
import MoveLocationMode from './MoveLocationMode';
import CutOverlays from './CutOverlays';
import CutOverlayControls from './CutOverlayControls';
import DynamicTileLayer from './DynamicTileLayer';
import TileLayerToggle from './TileLayerToggle';
import { getPersistedTileLayer, persistTileLayer, getTileConfig } from './tileLayers';
import 'leaflet/dist/leaflet.css';

const { Text } = Typography;

const ALL_LEVELS: (SupportLevel | 'NONE')[] = ['LEVEL_1', 'LEVEL_2', 'LEVEL_3', 'LEVEL_4', 'NONE'];

const LEVEL_FILTER_LABELS: Record<string, string> = {
  LEVEL_1: 'Strong Support',
  LEVEL_2: 'Likely Support',
  LEVEL_3: 'Unsure',
  LEVEL_4: 'Opposition',
  NONE: 'No Level',
};

const homeIcon = L.divIcon({
  html: '<div style="font-size:22px;text-align:center;line-height:30px">🏠</div>',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  className: '',
});

interface Props {
  locations: Location[];
  loading: boolean;
  onEditLocation: (location: Location) => void;
  onAddLocationAtPoint?: (lat: number, lng: number) => void;
  onMoveLocation?: (id: string, lat: number, lng: number) => void;
  onRefresh?: () => void;
  onMapMove?: (map: LeafletMap) => void;
  visible: boolean;
}

function InvalidateSizeOnVisible({ visible }: { visible: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (visible) {
      const timer = setTimeout(() => map.invalidateSize(), 100);
      return () => clearTimeout(timer);
    }
  }, [visible, map]);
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

function MapEventsHandler({ onMove }: { onMove?: (map: LeafletMap) => void }) {
  const map = useMapEvents({
    moveend: () => {
      // Only trigger if not animating to prevent Leaflet state corruption
      if (!map._animatingZoom && !map._moving) {
        onMove?.(map);
      }
    },
    zoomend: () => {
      // Wait a tick for Leaflet to finish internal zoom state updates
      setTimeout(() => {
        if (!map._animatingZoom && !map._moving) {
          onMove?.(map);
        }
      }, 100);
    },
  });
  return null;
}

function FlyToPosition({ position }: { position: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo(position, 17, { duration: 1.5 });
  }, [map, position]);
  return null;
}

export default function AdminMapView({
  locations,
  loading,
  onEditLocation,
  onAddLocationAtPoint,
  onMoveLocation,
  onRefresh,
  onMapMove,
  visible,
}: Props) {
  const [settings, setSettings] = useState<MapSettings | null>(null);
  const [visibleLevels, setVisibleLevels] = useState<Set<string>>(new Set(ALL_LEVELS));
  const [addMode, setAddMode] = useState(false);
  const [moveMode, setMoveMode] = useState<{ active: boolean; locationId: string | null }>({ active: false, locationId: null });
  const [showStartLocation, setShowStartLocation] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [userPosition, setUserPosition] = useState<[number, number] | null>(null);
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [tileKey, setTileKey] = useState(getPersistedTileLayer);
  const containerRef = useRef<HTMLDivElement>(null);
  const autoRefreshRef = useRef<ReturnType<typeof setInterval>>(undefined);

  // Cuts state
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [visibleCutIds, setVisibleCutIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    api.get<MapSettings>('/map/settings').then(({ data }) => setSettings(data)).catch(() => {});
  }, []);

  // Fetch cuts
  useEffect(() => {
    api.get<{ cuts: Cut[] }>('/map/cuts', { params: { limit: 100 } })
      .then(({ data }) => {
        setCuts(data.cuts);
        setVisibleCutIds(new Set(data.cuts.map((c) => c.id)));
      })
      .catch(() => {});
  }, []);

  // Auto-refresh
  useEffect(() => {
    if (autoRefresh && onRefresh) {
      autoRefreshRef.current = setInterval(onRefresh, 60000);
    }
    return () => clearInterval(autoRefreshRef.current);
  }, [autoRefresh, onRefresh]);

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

  const groups = useMemo(() => groupLocations(locations), [locations]);

  const filteredGroups = useMemo(() => {
    return groups.filter((g) =>
      g.locations.some((loc) => {
        const level = loc.supportLevel || 'NONE';
        return visibleLevels.has(level);
      })
    );
  }, [groups, visibleLevels]);

  const center: [number, number] = settings?.latitude && settings?.longitude
    ? [parseFloat(settings.latitude), parseFloat(settings.longitude)]
    : [45.4215, -75.6972];
  const zoom = settings?.zoom ?? 12;

  const toggleLevel = (level: string, checked: boolean) => {
    setVisibleLevels((prev) => {
      const next = new Set(prev);
      if (checked) next.add(level);
      else next.delete(level);
      return next;
    });
  };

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
        // Clear flyTo after use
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

  const handleMapClick = useCallback(
    (lat: number, lng: number) => {
      if (onAddLocationAtPoint) {
        onAddLocationAtPoint(lat, lng);
        setAddMode(false);
      }
    },
    [onAddLocationAtPoint]
  );

  const startMoveMode = useCallback((locationId: string) => {
    setMoveMode({ active: true, locationId });
    setAddMode(false);
  }, []);

  const handleConfirmMove = useCallback(
    (lat: number, lng: number) => {
      if (onMoveLocation && moveMode.locationId) {
        onMoveLocation(moveMode.locationId, lat, lng);
      }
      setMoveMode({ active: false, locationId: null });
    },
    [onMoveLocation, moveMode.locationId]
  );

  const handleCancelMove = useCallback(() => {
    setMoveMode({ active: false, locationId: null });
  }, []);

  const toggleCut = useCallback((id: string) => {
    setVisibleCutIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 400 }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      id="admin-map-container"
      style={{ position: 'relative', width: '100%', height: 'calc(100vh - 340px)', minHeight: 500, background: '#1a1025' }}
    >
      {/* Support level filter overlay */}
      <div
        role="group"
        aria-label="Support level filter"
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          zIndex: 1000,
          background: 'rgba(26, 16, 37, 0.92)',
          borderRadius: 8,
          padding: '8px 12px',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.65)', marginBottom: 4 }}>
          Filter
        </div>
        {ALL_LEVELS.map((level) => (
          <div key={level} style={{ marginBottom: 2 }}>
            <Checkbox
              checked={visibleLevels.has(level)}
              onChange={(e) => toggleLevel(level, e.target.checked)}
              style={{ fontSize: 12 }}
            >
              <span style={{ color: level === 'NONE' ? '#3498db' : SUPPORT_LEVEL_COLORS[level as SupportLevel] }}>
                {LEVEL_FILTER_LABELS[level]}
              </span>
            </Checkbox>
          </div>
        ))}
      </div>

      {/* Mode indicators */}
      {(addMode || moveMode.active) && (
        <div
          style={{
            position: 'absolute',
            top: 10,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1001,
            background: addMode ? 'rgba(157, 78, 221, 0.9)' : 'rgba(255, 77, 79, 0.9)',
            borderRadius: 8,
            padding: '6px 16px',
            color: '#fff',
            fontWeight: 600,
            fontSize: 13,
          }}
        >
          {addMode ? 'Click map to add location' : 'Click map to move location'}
        </div>
      )}

      <MapControls
        addMode={addMode}
        onToggleAddMode={() => {
          setAddMode((p) => !p);
          if (!addMode) setMoveMode({ active: false, locationId: null });
        }}
        moveMode={moveMode.active}
        onCancelMoveMode={handleCancelMove}
        showStartLocation={showStartLocation}
        onToggleStartLocation={() => setShowStartLocation((p) => !p)}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleFullscreen}
        onGeolocate={handleGeolocate}
        onRefresh={() => onRefresh?.()}
        autoRefresh={autoRefresh}
        onToggleAutoRefresh={() => setAutoRefresh((p) => !p)}
      />

      <style>{`
        .admin-map .leaflet-popup-content-wrapper {
          background: #1a1025;
          color: rgba(255,255,255,0.85);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 8px;
        }
        .admin-map .leaflet-popup-tip {
          background: #1a1025;
        }
        .admin-map .leaflet-popup-content {
          margin: 10px 14px;
        }
      `}</style>

      <MapContainer
        center={center}
        zoom={zoom}
        style={{ width: '100%', height: '100%', borderRadius: 8 }}
        scrollWheelZoom={true}
        className="admin-map"
      >
        <InvalidateSizeOnVisible visible={visible} />
        <FullscreenInvalidator />
        <MapEventsHandler onMove={onMapMove} />
        {flyTo && <FlyToPosition position={flyTo} />}
        <DynamicTileLayer config={getTileConfig(tileKey)} />

        {/* Cut overlays (render beneath location markers) */}
        <CutOverlays cuts={cuts} visibleCutIds={visibleCutIds} />

        {/* Add location mode */}
        <AddLocationMode active={addMode && !moveMode.active} onMapClick={handleMapClick} />

        {/* Move location mode */}
        <MoveLocationMode
          active={moveMode.active}
          onConfirmMove={handleConfirmMove}
          onCancel={handleCancelMove}
        />

        {/* Start location marker */}
        {showStartLocation && settings?.latitude && settings?.longitude && (
          <Marker
            position={[parseFloat(settings.latitude), parseFloat(settings.longitude)]}
            icon={homeIcon}
          />
        )}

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

        {/* Location markers */}
        {filteredGroups.map((group, idx) => {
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
                <div style={{ minWidth: 200, maxWidth: 280 }}>
                  {group.locations.map((loc, i) => {
                    const name = [loc.firstName, loc.lastName].filter(Boolean).join(' ');
                    return (
                      <div
                        key={loc.id}
                        style={{
                          marginBottom: i < group.locations.length - 1 ? 10 : 0,
                          paddingBottom: i < group.locations.length - 1 ? 10 : 0,
                          borderBottom: i < group.locations.length - 1 ? '1px solid rgba(255,255,255,0.1)' : 'none',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
                          {loc.address || 'Unknown address'}
                          {loc.unitNumber && <Text type="secondary" style={{ fontSize: 12 }}> Unit {loc.unitNumber}</Text>}
                        </div>
                        {name && <div style={{ fontSize: 12, marginBottom: 2 }}>{name}</div>}
                        {loc.email && <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>{loc.email}</div>}
                        {loc.phone && <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>{loc.phone}</div>}
                        {loc.supportLevel && (
                          <div style={{ fontSize: 12, marginTop: 4 }}>
                            <span
                              style={{
                                display: 'inline-block',
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                backgroundColor: getMarkerColor(loc.supportLevel),
                                marginRight: 4,
                              }}
                            />
                            {SUPPORT_LEVEL_LABELS[loc.supportLevel]}
                          </div>
                        )}
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', marginTop: 2 }}>
                          {loc.sign && <>Sign{loc.signSize ? ` (${loc.signSize})` : ''} &middot; </>}
                          {loc.geocodeConfidence != null && <>Confidence: {loc.geocodeConfidence}%</>}
                        </div>
                        {loc.notes && (
                          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginTop: 4, fontStyle: 'italic' }}>
                            {loc.notes}
                          </div>
                        )}
                        <div style={{ marginTop: 4, display: 'flex', gap: 8 }}>
                          <Button
                            type="link"
                            size="small"
                            icon={<EditOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditLocation(loc);
                            }}
                            style={{ padding: 0, height: 'auto', fontSize: 12 }}
                          >
                            Edit
                          </Button>
                          {onMoveLocation && (
                            <Button
                              type="link"
                              size="small"
                              icon={<DragOutlined />}
                              onClick={(e) => {
                                e.stopPropagation();
                                startMoveMode(loc.id);
                              }}
                              style={{ padding: 0, height: 'auto', fontSize: 12 }}
                            >
                              Move
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>

      <MapLegend variant="admin" />

      <TileLayerToggle
        activeKey={tileKey}
        onChange={(key) => { setTileKey(key); persistTileLayer(key); }}
        position="bottom-right"
      />

      {/* Cut overlay controls */}
      {cuts.length > 0 && (
        <CutOverlayControls
          cuts={cuts}
          visibleCutIds={visibleCutIds}
          onToggleCut={toggleCut}
          variant="admin"
        />
      )}
    </div>
  );
}
