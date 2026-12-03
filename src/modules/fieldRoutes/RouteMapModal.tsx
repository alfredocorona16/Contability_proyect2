import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { FieldRouteRecord, PHASE_LABELS, formatTimeClock } from './geoMath';

interface RouteMapModalProps {
  route: FieldRouteRecord | null;
  onClose: () => void;
}

export const RouteMapModal: React.FC<RouteMapModalProps> = ({ route, onClose }) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!route || !mapContainerRef.current) return;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const origin = route.originCoords;
    const dest = route.destinationCoords;
    const centerLat = dest?.lat ?? origin?.lat ?? 19.3139;
    const centerLng = dest?.lng ?? origin?.lng ?? -97.9234;

    const map = L.map(mapContainerRef.current).setView([centerLat, centerLng], 15);
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);

    const bounds: L.LatLngExpression[] = [];

    if (origin) {
      const originLatLng: L.LatLngExpression = [origin.lat, origin.lng];
      bounds.push(originLatLng);
      L.marker(originLatLng)
        .addTo(map)
        .bindPopup(`<b>Punto A (Salida):</b> ${route.originLabel || 'Despacho'}`);
    }

    if (dest) {
      const destLatLng: L.LatLngExpression = [dest.lat, dest.lng];
      bounds.push(destLatLng);
      L.marker(destLatLng)
        .addTo(map)
        .bindPopup(`<b>Punto B (Destino):</b> ${route.destinationLabel || 'Cliente'}`);

      L.circle(destLatLng, {
        radius: route.clientRadiusMeters || 15,
        color: '#059669',
        fillColor: '#10b981',
        fillOpacity: 0.2,
      }).addTo(map);
    }

    const pathCoords: L.LatLngExpression[] = (route.path || []).map((p) => [p.lat, p.lng]);
    if (pathCoords.length > 0) {
      pathCoords.forEach((pt) => bounds.push(pt));
      L.polyline(pathCoords, {
        color: '#2563eb',
        weight: 4,
      }).addTo(map);
    }

    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [30, 30] });
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [route]);

  if (!route) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{ width: '100%', maxWidth: 780, maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>
              Recorrido: {route.originLabel || 'Despacho'} → {route.destinationLabel || 'Cliente'}
            </h3>
            <p className="module-note" style={{ margin: '4px 0 0' }}>
              Colaborador: <strong>{route.userName}</strong> · Estado:{' '}
              <strong>{PHASE_LABELS[route.status] ?? route.status}</strong> · Salida del lugar:{' '}
              <strong>{formatTimeClock(route.leftClientAt)}</strong>
            </p>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            ✕ Cerrar
          </button>
        </div>

        <div
          ref={mapContainerRef}
          style={{ width: '100%', height: 380, borderRadius: 8, overflow: 'hidden' }}
        />
      </div>
    </div>
  );
};

export default RouteMapModal;