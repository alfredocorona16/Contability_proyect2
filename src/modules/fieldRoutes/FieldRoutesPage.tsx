import React, { useEffect, useState } from 'react';
import { MapPin, Navigation, CheckCircle2, Clock, Map as MapIcon } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { clientsService } from '../clients/clientsService';
import { Client } from '../../models';
import { formatClock } from '../../services/billing';
import { FieldRouteRecord, PHASE_LABELS, formatTimeClock } from './geoMath';
import { useFieldRoute } from './useFieldRoute';
import { RouteMapModal } from './RouteMapModal';

export default function FieldRoutesPage() {
  const { profile } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [placeLabel, setPlaceLabel] = useState('');
  const [radiusMeters, setRadiusMeters] = useState(15);
  const [saveCoordsToClient, setSaveCoordsToClient] = useState(true);
  const [selectedMapRoute, setSelectedMapRoute] = useState<FieldRouteRecord | null>(null);

  const {
    office,
    activeRoute,
    history,
    liveTravelSecs,
    liveStaySecs,
    liveReturnSecs,
    distanceMeters,
    geoError,
    bannerMessage,
    setBannerMessage,
    busy,
    saveOfficeHere,
    leaveOffice,
    assignDestination,
    markArrived,
    leaveClientToOffice,
    finishRoute,
  } = useFieldRoute(profile);

  useEffect(() => {
    return clientsService.subscribe(setClients);
  }, []);

  if (!profile) return null;

  const isReviewer = ['SUPERVISOR', 'ADMIN', 'SUPERUSER'].includes(profile.role);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === selectedClientId);
    await assignDestination({
      clientId: selectedClientId,
      clientName: client?.name || placeLabel.trim() || 'Cliente sin especificar',
      label: placeLabel.trim() || client?.name || 'Ubicación del cliente',
      radiusMeters,
      saveToClient: saveCoordsToClient,
    });
  };

  return (
    <div className="module-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1>Tiempo en campo abierto</h1>
          <p className="page-subtitle">
            Control geolocalizado Punto A ({office.name}) ↔ Punto B (Cliente)
          </p>
        </div>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={saveOfficeHere}>
          <MapPin size={15} /> Fijar ubicación actual como Despacho (Punto A)
        </button>
      </div>

      {geoError && <div className="alert alert-error">{geoError}</div>}

      {bannerMessage && (
        <div
          className="alert"
          style={{
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{bannerMessage}</span>
          <button type="button" className="btn btn-ghost" onClick={() => setBannerMessage(null)}>
            ✕
          </button>
        </div>
      )}

      <div className="card" style={{ marginBottom: '1.2rem' }}>
        {!activeRoute ? (
          <div>
            <h2>Iniciar salida del despacho</h2>
            <p className="module-note">
              Al salir del radio del despacho ({office.radiusMeters} m) se iniciará el traslado automáticamente, o puedes activarlo aquí:
            </p>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={leaveOffice}
            >
              <Navigation size={16} /> {busy ? 'Obteniendo ubicación…' : 'Salir del despacho'}
            </button>
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <span className="pill warn">{PHASE_LABELS[activeRoute.status] ?? activeRoute.status}</span>
                <h2 style={{ marginTop: '.5rem' }}>
                  {activeRoute.destinationLabel || 'Cliente pendiente por asignar'}
                </h2>
              </div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <div className="timer-display" style={{ margin: 0, fontSize: '1rem' }}>
                  <Clock size={18} /> Ida: {formatClock(liveTravelSecs)}
                </div>
                <div className="timer-display" style={{ margin: 0, fontSize: '1rem' }}>
                  <Clock size={18} /> En cliente: {formatClock(liveStaySecs)}
                </div>
                <div className="timer-display" style={{ margin: 0, fontSize: '1rem' }}>
                  <Clock size={18} /> Regreso: {formatClock(liveReturnSecs)}
                </div>
              </div>
            </div>

            {distanceMeters !== null && activeRoute.destinationCoords && (
              <p className="module-note" style={{ marginTop: '.5rem' }}>
                <MapPin size={14} /> Distancia al punto del cliente:{' '}
                <strong>{Math.round(distanceMeters)} m</strong> (radio:{' '}
                {activeRoute.clientRadiusMeters} m)
              </p>
            )}

            <form className="inline-form form-grid" style={{ marginTop: '1rem' }} onSubmit={handleAssign}>
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
              >
                <option value="">Selecciona un cliente…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                placeholder="Nombre o referencia del establecimiento"
                value={placeLabel}
                onChange={(e) => setPlaceLabel(e.target.value)}
              />
              <input
                type="number"
                min={5}
                max={500}
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                title="Radio de detección en metros"
              />
              <button
                type="submit"
                className="btn"
                disabled={busy || (!selectedClientId && !placeLabel.trim())}
              >
                Fijar ubicación actual como destino y continuar
              </button>
            </form>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.85rem', marginTop: '.5rem' }}>
              <input
                type="checkbox"
                checked={saveCoordsToClient}
                onChange={(e) => setSaveCoordsToClient(e.target.checked)}
              />
              Guardar estas coordenadas en el cliente para futuras visitas
            </label>

            <div className="timer-actions" style={{ marginTop: '1rem' }}>
              {activeRoute.status === 'EN_TRASLADO_CLIENTE' && (
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={markArrived}>
                  Marcar llegada con cliente
                </button>
              )}
              {activeRoute.status === 'EN_CLIENTE' && (
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={leaveClientToOffice}>
                  Salir del lugar e iniciar regreso al despacho
                </button>
              )}
              <button type="button" className="btn btn-danger" disabled={busy} onClick={finishRoute}>
                <CheckCircle2 size={16} /> Finalizar salida de campo
              </button>
            </div>
          </div>
        )}
      </div>

      <h2>{isReviewer ? 'Historial de campo abierto del equipo' : 'Mi historial en campo abierto'}</h2>
      <div style={{ overflowX: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Fecha</th>
              {isReviewer && <th>Colaborador</th>}
              <th>Lugar salida (A)</th>
              <th>Lugar destino (B)</th>
              <th>Estado</th>
              <th className="num">Traslado</th>
              <th className="num">En lugar</th>
              <th>Salida lugar</th>
              <th className="num">Regreso</th>
              <th>Mapa</th>
            </tr>
          </thead>
          <tbody>
            {history.length === 0 && (
              <tr>
                <td colSpan={isReviewer ? 10 : 9} className="muted">
                  Aún no hay recorridos registrados.
                </td>
              </tr>
            )}
            {history.map((r: FieldRouteRecord) => (
              <tr key={r.id}>
                <td>{r.date || new Date(r.startedAt).toLocaleDateString('es-MX')}</td>
                {isReviewer && <td>{r.userName}</td>}
                <td>{r.originLabel || 'Despacho'}</td>
                <td>{r.destinationLabel || '—'}</td>
                <td>{PHASE_LABELS[r.status] ?? r.status}</td>
                <td className="num">{formatClock(r.travelToClientSeconds || 0)}</td>
                <td className="num">{formatClock(r.stayAtClientSeconds || 0)}</td>
                <td>{formatTimeClock(r.leftClientAt)}</td>
                <td className="num">{formatClock(r.returnToOfficeSeconds || 0)}</td>
                <td>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setSelectedMapRoute(r)}
                  >
                    <MapIcon size={14} /> Ver mapa
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <RouteMapModal route={selectedMapRoute} onClose={() => setSelectedMapRoute(null)} />
    </div>
  );
}