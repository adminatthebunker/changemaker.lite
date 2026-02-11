import { useEffect, useState, useCallback, useRef } from 'react';
import { MapContainer, TileLayer } from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '@/lib/api';
import type { LiveVolunteer } from '@/types/tracking';
import type { PublicCut, MapSettings } from '@/types/api';
import CutOverlays from '@/components/map/CutOverlays';
import VolunteerMarker from './VolunteerMarker';

const DARK_TILE = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const DEFAULT_CENTER: [number, number] = [45.42, -75.69];
const DEFAULT_ZOOM = 13;
const POLL_INTERVAL = 15000;

interface AdminLiveMapProps {
  cuts: PublicCut[];
  mapSettings: MapSettings | null;
}

export default function AdminLiveMap({ cuts, mapSettings }: AdminLiveMapProps) {
  const [volunteers, setVolunteers] = useState<LiveVolunteer[]>([]);
  const mapRef = useRef<LeafletMap | null>(null);

  const fetchLive = useCallback(async () => {
    try {
      const { data } = await api.get('/map/tracking/live');
      setVolunteers(data);
    } catch {
      // Silently fail — will retry
    }
  }, []);

  useEffect(() => {
    fetchLive();
    const interval = setInterval(fetchLive, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchLive]);

  const center: [number, number] = mapSettings?.latitude && mapSettings?.longitude
    ? [parseFloat(mapSettings.latitude), parseFloat(mapSettings.longitude)]
    : DEFAULT_CENTER;
  const zoom = mapSettings?.zoom ?? DEFAULT_ZOOM;

  const visibleCutIds = new Set(cuts.map((c) => c.id));

  return (
    <MapContainer
      center={center}
      zoom={zoom}
      style={{ width: '100%', height: '100%', borderRadius: 6 }}
      zoomControl={true}
      ref={mapRef}
    >
      <TileLayer
        attribution='&copy; <a href="https://carto.com">CARTO</a>'
        url={DARK_TILE}
      />

      <CutOverlays cuts={cuts} visibleCutIds={visibleCutIds} />

      {volunteers.map((v, i) => (
        <VolunteerMarker key={v.trackingSessionId} volunteer={v} index={i} />
      ))}
    </MapContainer>
  );
}
