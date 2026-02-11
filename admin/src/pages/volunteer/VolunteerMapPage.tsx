import { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Drawer, Spin, App, ConfigProvider, theme } from 'antd';
import { MapContainer, useMapEvents } from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useCanvassStore } from '@/stores/canvass.store';
import { useTrackingStore } from '@/stores/tracking.store';
import { useAuthStore } from '@/stores/auth.store';
import { useSettingsStore } from '@/stores/settings.store';
import { MAP_ADMIN_ROLES } from '@/types/api';
import type { RecordVisitPayload } from '@/types/canvass';
import VolunteerSessionBar from '@/components/canvass/VolunteerMapHeader';
import VolunteerMapDrawer from '@/components/canvass/VolunteerMapDrawer';
import MapCrosshair from '@/components/canvass/MapCrosshair';
import CanvassMarker from '@/components/canvass/CanvassMarker';
import WalkingRouteLine from '@/components/canvass/WalkingRouteLine';
import GPSTracker from '@/components/canvass/GPSTracker';
import CanvassBottomToolbar from '@/components/canvass/CanvassBottomToolbar';
import CanvassLegend from '@/components/canvass/CanvassLegend';
import VisitRecordingForm from '@/components/canvass/VisitRecordingForm';
import LocationEditDrawer from '@/components/canvass/LocationEditDrawer';
import AddLocationDrawer from '@/components/canvass/AddLocationDrawer';
import CutOverlays from '@/components/map/CutOverlays';
import CutOverlayControls from '@/components/map/CutOverlayControls';
import DynamicTileLayer from '@/components/map/DynamicTileLayer';
import TileLayerToggle from '@/components/map/TileLayerToggle';
import NorthCompass from '@/components/map/NorthCompass';
import AddressSearchOverlay from '@/components/canvass/AddressSearchOverlay';
import VolunteerFooterNav from '@/components/VolunteerFooterNav';
import { getPersistedTileLayer, persistTileLayer, getTileConfig } from '@/components/map/tileLayers';
const DEFAULT_CENTER: [number, number] = [45.42, -75.69];
const DEFAULT_ZOOM = 13;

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

export default function VolunteerMapPage() {
  const [searchParams] = useSearchParams();
  const { message, modal } = App.useApp();
  const { user } = useAuthStore();
  const { settings } = useSettingsStore();
  const trackingStore = useTrackingStore();

  const {
    mode, activeCutId, session,
    locations,
    cuts, mapSettings,
    route, routeVisible, loadRoute, toggleRoute,
    selectedLocationId, selectLocation,
    gpsFollowing, setGpsFollowing,
    loadAllLocations, loadCuts, loadMapSettings, loadSession,
    enterSessionMode, exitSessionMode,
    recordVisit, reset,
  } = useCanvassStore();

  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bottomSheetOpen, setBottomSheetOpen] = useState(false);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [addDrawerOpen, setAddDrawerOpen] = useState(false);
  const [addLatLng, setAddLatLng] = useState<{ lat: number; lng: number } | null>(null);
  const [endingSession, setEndingSession] = useState(false);
  const [recording, setRecording] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [visibleCutIds, setVisibleCutIds] = useState<Set<string>>(new Set());
  const [tileKey, setTileKey] = useState(getPersistedTileLayer);
  const mapRef = useRef<LeafletMap | null>(null);
  const gpsPositionRef = useRef<{ lat: number; lng: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fetchTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const abortControllerRef = useRef<AbortController | null>(null);

  const userRole = user?.role ?? 'TEMP';
  const isAdmin = MAP_ADMIN_ROLES.includes(userRole);
  const sessionActive = mode === 'session' && !!session;

  // Footer nav height + session bar height for positioning
  const FOOTER_HEIGHT = 56;
  const SESSION_BAR_GAP = 4; // gap between session bar and footer
  const SESSION_BAR_HEIGHT = sessionActive ? 40 + SESSION_BAR_GAP : 0;
  const toolbarBottom = FOOTER_HEIGHT + SESSION_BAR_HEIGHT + 16;

  // ─── Initialize ──────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        await Promise.all([loadAllLocations(), loadCuts(), loadMapSettings()]);

        // Check for existing active session
        await loadSession();
        const state = useCanvassStore.getState();

        // Handle URL query params
        const cutIdParam = searchParams.get('cutId');
        const shiftIdParam = searchParams.get('shiftId') ?? undefined;
        if (cutIdParam && !state.session) {
          await enterSessionMode(cutIdParam, shiftIdParam);
        } else if (state.session) {
          // Re-load cut-filtered locations for existing session
          const store = useCanvassStore.getState();
          if (store.session) {
            await useCanvassStore.getState().loadLocations(store.session.cutId);
            useCanvassStore.setState({ mode: 'session', activeCutId: store.session.cutId });
          }
        }

        // Start GPS tracking (restore existing or create new)
        await trackingStore.restoreSession();
        if (!useTrackingStore.getState().isTracking) {
          await trackingStore.startTracking();
        }
      } catch {
        message.error('Failed to load map data');
      } finally {
        setLoading(false);
      }
    };

    init();

    return () => {
      trackingStore.stopTracking();
      reset();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Initialize visible cuts when cuts load
  useEffect(() => {
    if (cuts.length > 0) {
      setVisibleCutIds(new Set(cuts.map((c) => c.id)));
    }
  }, [cuts]);

  // Fit map to cut bounds in session mode
  useEffect(() => {
    if (!sessionActive || !activeCutId || !mapRef.current) return;
    const cut = cuts.find((c) => c.id === activeCutId);
    if (!cut?.bounds) return;
    try {
      const bounds = JSON.parse(cut.bounds);
      mapRef.current.fitBounds(
        [[bounds.minLat, bounds.minLng], [bounds.maxLat, bounds.maxLng]],
        { padding: [20, 20] },
      );
    } catch { /* ignore */ }
  }, [sessionActive, activeCutId, cuts]);

  // Center map on settings when in free mode on load
  useEffect(() => {
    if (loading || sessionActive || !mapSettings || !mapRef.current) return;
    const lat = mapSettings.latitude ? parseFloat(mapSettings.latitude) : null;
    const lng = mapSettings.longitude ? parseFloat(mapSettings.longitude) : null;
    const zoom = mapSettings.zoom ?? DEFAULT_ZOOM;
    if (lat && lng) {
      mapRef.current.setView([lat, lng], zoom);
    }
  }, [loading, sessionActive, mapSettings]);

  // ─── Map Move Handler (Viewport Loading) ──────────────────────────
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
      // Cancel any pending request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      if (mode === 'session' && activeCutId) {
        useCanvassStore.getState().loadLocations(activeCutId, newBounds);
      } else {
        useCanvassStore.getState().loadAllLocations(newBounds);
      }
    }, 800); // Increased debounce to 800ms to allow zoom animations to complete
  }, [mode, activeCutId]);

  // ─── Handlers ────────────────────────────────────────────────────

  const handleMarkerClick = useCallback((locationId: string) => {
    selectLocation(locationId);
    setBottomSheetOpen(true);
  }, [selectLocation]);

  const handleRecordVisit = useCallback(async (payload: RecordVisitPayload) => {
    setRecording(true);
    try {
      await recordVisit(payload);
      // Track event point for visit
      const pos = gpsPositionRef.current;
      if (pos) trackingStore.addEventPoint(pos.lat, pos.lng, 'VISIT_RECORDED');
      message.success('Visit recorded');
      setBottomSheetOpen(false);
    } catch {
      message.error('Failed to record visit');
    } finally {
      setRecording(false);
    }
  }, [recordVisit, message, trackingStore]);

  const handleNextDoor = useCallback(() => {
    const unvisited = locations.filter((l) => !l.lastVisit);
    if (unvisited.length === 0) {
      message.info('All locations visited!');
      return;
    }

    let target = unvisited[0]!;
    if (gpsPositionRef.current) {
      let nearest = Infinity;
      for (const loc of unvisited) {
        const dx = loc.latitude - gpsPositionRef.current.lat;
        const dy = loc.longitude - gpsPositionRef.current.lng;
        const dist = dx * dx + dy * dy;
        if (dist < nearest) {
          nearest = dist;
          target = loc;
        }
      }
    }

    selectLocation(target.id);
    setBottomSheetOpen(true);
    mapRef.current?.setView([target.latitude, target.longitude], 18, { animate: true });
  }, [locations, selectLocation, message]);

  const handleGpsPositionChange = useCallback((lat: number, lng: number) => {
    gpsPositionRef.current = { lat, lng };
  }, []);

  const handleEndSession = useCallback(async () => {
    modal.confirm({
      title: 'End Canvass Session?',
      content: 'Your progress will be saved. You can start a new session later.',
      okText: 'End Session',
      okType: 'danger',
      onOk: async () => {
        setEndingSession(true);
        try {
          const pos = gpsPositionRef.current;
          if (pos) trackingStore.addEventPoint(pos.lat, pos.lng, 'SESSION_ENDED');
          await exitSessionMode();
          message.success('Session ended');
          if (mapSettings && mapRef.current) {
            const lat = mapSettings.latitude ? parseFloat(mapSettings.latitude) : null;
            const lng = mapSettings.longitude ? parseFloat(mapSettings.longitude) : null;
            if (lat && lng) {
              mapRef.current.setView([lat, lng], mapSettings.zoom ?? DEFAULT_ZOOM);
            }
          }
        } catch {
          message.error('Failed to end session');
        } finally {
          setEndingSession(false);
        }
      },
    });
  }, [exitSessionMode, message, modal, mapSettings]);

  const handleStartSession = useCallback(async (cutId: string, shiftId?: string) => {
    try {
      const pos = gpsPositionRef.current;
      await enterSessionMode(cutId, shiftId, pos?.lat, pos?.lng);
      // Link canvass session to tracking + add event
      const canvassSession = useCanvassStore.getState().session;
      if (canvassSession) {
        await trackingStore.linkCanvassSession(canvassSession.id);
        if (pos) trackingStore.addEventPoint(pos.lat, pos.lng, 'SESSION_STARTED');
      }
      message.success('Session started');
    } catch {
      message.error('Failed to start session');
    }
  }, [enterSessionMode, message, trackingStore]);

  const handleTileChange = useCallback((key: string) => {
    setTileKey(key);
    persistTileLayer(key);
  }, []);

  const handleSearchFlyTo = useCallback((lat: number, lng: number) => {
    mapRef.current?.flyTo([lat, lng], 18);
    setGpsFollowing(false);
  }, [setGpsFollowing]);

  const handleToggleCut = useCallback((id: string) => {
    setVisibleCutIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // "+" tapped — read map center from the crosshair position
  const handleAddAtCenter = useCallback(() => {
    if (!mapRef.current) return;
    const center = mapRef.current.getCenter();
    setAddLatLng({ lat: center.lat, lng: center.lng });
    setAddDrawerOpen(true);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      (containerRef.current.requestFullscreen?.() ??
        (containerRef.current as unknown as { webkitRequestFullscreen?: () => Promise<void> }).webkitRequestFullscreen?.());
      setFullscreen(true);
    } else {
      document.exitFullscreen();
      setFullscreen(false);
    }
  }, []);

  useEffect(() => {
    const handler = () => { if (!document.fullscreenElement) setFullscreen(false); };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const selectedLocation = locations.find((l) => l.id === selectedLocationId) ?? null;
  const visitedCount = locations.filter((l) => l.lastVisit).length;

  const center: [number, number] = mapSettings?.latitude && mapSettings?.longitude
    ? [parseFloat(mapSettings.latitude), parseFloat(mapSettings.longitude)]
    : DEFAULT_CENTER;
  const zoom = mapSettings?.zoom ?? DEFAULT_ZOOM;

  if (loading) {
    return (
      <div style={{ height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#0d1b2a' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: settings?.publicColorPrimary ?? '#3498db',
          colorBgBase: settings?.publicColorBgBase ?? '#0d1b2a',
          colorBgContainer: settings?.publicColorBgContainer ?? '#1b2838',
          colorBgElevated: settings?.publicColorBgContainer ?? '#1b2838',
          borderRadius: 8,
        },
      }}
    >
      <App>
        <div ref={containerRef} style={{ position: 'relative', width: '100vw', height: '100vh' }}>

          <MapContainer
            center={center}
            zoom={zoom}
            style={{ width: '100%', height: '100%' }}
            zoomControl={false}
            ref={mapRef}
          >
            <MapEventsHandler onMove={handleMapMove} />
            <DynamicTileLayer config={getTileConfig(tileKey)} />

            {/* Cut polygon overlays */}
            <CutOverlays cuts={cuts} visibleCutIds={visibleCutIds} />

            {/* Location markers */}
            {locations.map((loc) => (
              <CanvassMarker
                key={loc.id}
                location={loc}
                isSelected={loc.id === selectedLocationId}
                onClick={() => handleMarkerClick(loc.id)}
              />
            ))}

            {/* Walking route (session mode) */}
            {sessionActive && routeVisible && route && <WalkingRouteLine route={route} />}

            {/* GPS tracker */}
            <GPSTracker
              following={gpsFollowing}
              onPositionChange={handleGpsPositionChange}
            />
          </MapContainer>

          {/* Persistent crosshair at map center — tap center dot to add location */}
          <MapCrosshair onClick={handleAddAtCenter} />

          {/* Legend — top-right, clear of bottom controls */}
          <CanvassLegend />

          {/* North compass — below legend */}
          <NorthCompass />

          {/* Tile layer toggle — bottom-left */}
          <TileLayerToggle activeKey={tileKey} onChange={handleTileChange} position="bottom-left" />

          {/* Address search overlay */}
          <AddressSearchOverlay onFlyTo={handleSearchFlyTo} />

          {/* Cut overlay controls — top-left to avoid footer collision */}
          {cuts.length > 0 && (
            <CutOverlayControls
              cuts={cuts}
              visibleCutIds={visibleCutIds}
              onToggleCut={handleToggleCut}
              variant="public"
              style={{ top: 10, bottom: 'auto', left: 10 }}
            />
          )}

          {/* Floating toolbar — above footer + session bar */}
          <CanvassBottomToolbar
            visitedCount={visitedCount}
            totalCount={locations.length}
            routeVisible={routeVisible}
            gpsFollowing={gpsFollowing}
            onNextDoor={handleNextDoor}
            onToggleRoute={() => {
              if (!routeVisible && activeCutId) {
                const pos = gpsPositionRef.current;
                loadRoute(activeCutId, true, pos?.lat, pos?.lng);
              }
              toggleRoute();
            }}
            onToggleGps={() => setGpsFollowing(!gpsFollowing)}
            sessionActive={sessionActive}
            onAddAtCenter={handleAddAtCenter}
            fullscreen={fullscreen}
            onToggleFullscreen={handleToggleFullscreen}
            onMenuOpen={() => setDrawerOpen(true)}
            bottomOffset={toolbarBottom}
          />

          {/* Session bar — above footer nav, only when session active */}
          {sessionActive && (
            <VolunteerSessionBar
              sessionCutName={session?.cut?.name}
              sessionStartedAt={session?.startedAt}
              onEndSession={handleEndSession}
              endingSession={endingSession}
              headerGradient={settings?.publicHeaderGradient}
            />
          )}

          {/* Footer nav — bottom of screen */}
          <VolunteerFooterNav
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              zIndex: 1000,
            }}
          />

          {/* Left drawer — menu, stats, assignments, session picker */}
          <VolunteerMapDrawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            cuts={cuts}
            onStartSession={handleStartSession}
          />

          {/* Bottom sheet — visit recording */}
          <Drawer
            placement="bottom"
            open={bottomSheetOpen && !!selectedLocation}
            onClose={() => { setBottomSheetOpen(false); selectLocation(null); }}
            height="auto"
            styles={{
              body: { padding: '12px 16px', maxHeight: '70vh', overflow: 'auto' },
              header: { display: 'none' },
            }}
            maskClosable
          >
            {selectedLocation && (
              <>
                <VisitRecordingForm
                  location={selectedLocation}
                  sessionId={session?.id}
                  shiftId={session?.shiftId ?? undefined}
                  onRecord={handleRecordVisit}
                  recording={recording}
                  userRole={userRole}
                />
                {isAdmin && (
                  <div style={{ marginTop: 8, textAlign: 'center' }}>
                    <a
                      onClick={() => { setBottomSheetOpen(false); setEditDrawerOpen(true); }}
                      style={{ fontSize: 12 }}
                    >
                      Edit Location Details
                    </a>
                  </div>
                )}
              </>
            )}
          </Drawer>

          {/* Bottom sheet — location editing (admin only) */}
          <LocationEditDrawer
            open={editDrawerOpen}
            onClose={() => setEditDrawerOpen(false)}
            location={selectedLocation}
          />

          {/* Bottom sheet — add new location + record visit */}
          <AddLocationDrawer
            open={addDrawerOpen}
            onClose={() => { setAddDrawerOpen(false); setAddLatLng(null); }}
            lat={addLatLng?.lat ?? null}
            lng={addLatLng?.lng ?? null}
            userRole={userRole}
            sessionId={session?.id}
            shiftId={session?.shiftId ?? undefined}
          />
        </div>
      </App>
    </ConfigProvider>
  );
}
