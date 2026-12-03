export type FieldRoutePhase =
  | 'EN_TRASLADO_CLIENTE'
  | 'EN_CLIENTE'
  | 'EN_RETORNO_DESPACHO'
  | 'FINALIZADA';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface GeoPointData {
  lat: number;
  lng: number;
  timestamp?: number;
  phase?: FieldRoutePhase;
}

export interface OfficeLocationConfig {
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface ClientGeoItem {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
  radiusMeters?: number;
  addressLabel?: string;
}

export interface FieldRouteRecord {
  id: string;
  userId: string;
  userName: string;
  date: string;
  status: FieldRoutePhase;
  originLabel: string;
  originCoords: GeoPointData;
  clientId?: string;
  destinationLabel: string;
  destinationCoords: GeoPointData | null;
  clientRadiusMeters: number;
  startedAt: number;
  arrivedAtClientAt: number | null;
  leftClientAt: number | null;
  returnedToOfficeAt: number | null;
  travelToClientSeconds: number;
  stayAtClientSeconds: number;
  returnToOfficeSeconds: number;
  path: GeoPointData[];
}

export const PHASE_LABELS: Record<FieldRoutePhase, string> = {
  EN_TRASLADO_CLIENTE: 'En traslado al cliente',
  EN_CLIENTE: 'En visita con el cliente',
  EN_RETORNO_DESPACHO: 'Regresando al despacho',
  FINALIZADA: 'Visita finalizada',
};

export function distanceInMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return R * c;
}

export function calculateHaversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  return Math.round(distanceInMeters({ lat: lat1, lng: lon1 }, { lat: lat2, lng: lon2 }));
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function formatTimeClock(timestamp: number | null): string {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}