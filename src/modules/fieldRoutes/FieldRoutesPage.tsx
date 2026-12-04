import React, { useEffect, useState } from 'react';
import { MapPin, Navigation, CheckCircle2, Clock, Map as MapIcon } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { clientsService } from '../clients/clientsService';
import { Client } from '../../models';
import { formatClock } from '../../services/billing';
import { FieldRouteRecord, PHASE_LABELS, formatTimeClock } from './geoMath';
import { useFieldRoute } from './useFieldRoute';
import { RouteMapModal } from './RouteMapModal';
import './FieldRoutesPage.css';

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
    <div className="field-routes-slate slate-full-page">
      <div className="fr-container">
        <div className="fr-header">
          <div>
            <h1 className="fr-title">Tiempo en campo abierto</h1>
            <p className="fr-subtitle">
              Control geolocalizado Punto A ({office.name}) ↔ Punto B (Cliente)
            </p>
          </div>
          <button type="button" className="fr-btn-ghost" disabled={busy} onClick={saveOfficeHere}>
            <MapPin size={15} /> Fijar ubicación actual como Despacho (Punto A)
          </button>
        </div>

        {geoError && <div className="fr-alert-error">{geoError}</div>}

        {bannerMessage && (
          <div className="fr-alert-success">
            <span>{bannerMessage}</span>
            <button type="button" className="fr-alert-close" onClick={() => setBannerMessage(null)}>
              ✕
            </button>
          </div>
        )}

        <div className={'fr-control-card' + (activeRoute ? ' is-active' : '')}>
          {!activeRoute ? (
            <div>
              <h2 className="fr-card-heading">Iniciar salida del despacho</h2>
              <p className="fr-card-note">
                Al salir del radio del despacho ({office.radiusMeters} m) se iniciará el traslado automáticamente, o puedes activarlo aquí:
              </p>
              <button
                type="button"
                className="fr-btn-primary"
                disabled={busy}
                onClick={leaveOffice}
              >
                <Navigation size={16} /> {busy ? 'Obteniendo ubicación…' : 'Salir del despacho'}
              </button>
            </div>
          ) : (
            <div>
              <div className="fr-active-top">
                <div>
                  <span className="fr-phase-pill">
                    <span className="fr-phase-dot" />
                    {PHASE_LABELS[activeRoute.status] ?? activeRoute.status}
                  </span>
                  <h2 className="fr-dest-title">
                    {activeRoute.destinationLabel || 'Cliente pendiente por asignar'}
                  </h2>
                </div>

                <div className="fr-timers-row">
                  <div className="fr-timer-box">
                    <Clock size={16} />
                    <span>Ida:</span>
                    <span className="fr-timer-value">{formatClock(liveTravelSecs)}</span>
                  </div>
                  <div className="fr-timer-box">
                    <Clock size={16} />
                    <span>En cliente:</span>
                    <span className="fr-timer-value">{formatClock(liveStaySecs)}</span>
                  </div>
                  <div className="fr-timer-box">
                    <Clock size={16} />
                    <span>Regreso:</span>
                    <span className="fr-timer-value">{formatClock(liveReturnSecs)}</span>
                  </div>
                </div>
              </div>

              {distanceMeters !== null && activeRoute.destinationCoords && (
                <div className="fr-distance-badge">
                  <MapPin size={14} />
                  <span>
                    Distancia al punto del cliente:{' '}
                    <strong>{Math.round(distanceMeters)} m</strong> (radio:{' '}
                    {activeRoute.clientRadiusMeters} m)
                  </span>
                </div>
              )}

              <form className="fr-assign-grid" onSubmit={handleAssign}>
                <select
                  className="fr-select"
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
                  className="fr-input"
                  placeholder="Nombre o referencia del establecimiento"
                  value={placeLabel}
                  onChange={(e) => setPlaceLabel(e.target.value)}
                />
                <input
                  className="fr-input"
                  type="number"
                  min={5}
                  max={500}
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(Number(e.target.value))}
                  title="Radio de detección en metros"
                />
                <button
                  type="submit"
                  className="fr-btn-primary"
                  disabled={busy || (!selectedClientId && !placeLabel.trim())}
                >
                  Fijar ubicación actual como destino y continuar
                </button>
              </form>

              <label className="fr-check-row">
                <input
                  type="checkbox"
                  checked={saveCoordsToClient}
                  onChange={(e) => setSaveCoordsToClient(e.target.checked)}
                />
                <span>Guardar estas coordenadas en el cliente para futuras visitas</span>
              </label>

              <div className="fr-route-actions">
                {activeRoute.status === 'EN_TRASLADO_CLIENTE' && (
                  <button type="button" className="fr-btn-ghost" disabled={busy} onClick={markArrived}>
                    Marcar llegada con cliente
                  </button>
                )}
                {activeRoute.status === 'EN_CLIENTE' && (
                  <button type="button" className="fr-btn-ghost" disabled={busy} onClick={leaveClientToOffice}>
                    Salir del lugar e iniciar regreso al despacho
                  </button>
                )}
                <button type="button" className="fr-btn-danger" disabled={busy} onClick={finishRoute}>
                  <CheckCircle2 size={16} /> Finalizar salida de campo
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="fr-section-head">
          <h2 className="fr-section-title">
            {isReviewer ? 'Historial de campo abierto del equipo' : 'Mi historial en campo abierto'}
          </h2>
          <span className="fr-count-badge">
            {history.length} {history.length === 1 ? 'recorrido' : 'recorridos'}
          </span>
        </div>

        <div className="fr-table-card">
          <table className="fr-table">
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
                  <td colSpan={isReviewer ? 10 : 9} className="fr-empty-row">
                    Aún no hay recorridos registrados.
                  </td>
                </tr>
              )}
              {history.map((r: FieldRouteRecord) => (
                <tr key={r.id}>
                  <td data-label="Fecha">
                    <span className="fr-date-cell">
                      {r.date || new Date(r.startedAt).toLocaleDateString('es-MX')}
                    </span>
                  </td>
                  {isReviewer && (
                    <td data-label="Colaborador">
                      <span className="fr-place-cell">{r.userName}</span>
                    </td>
                  )}
                  <td data-label="Lugar salida (A)">
                    <span className="fr-place-cell">{r.originLabel || 'Despacho'}</span>
                  </td>
                  <td data-label="Lugar destino (B)">
                    <span className="fr-place-cell">{r.destinationLabel || '—'}</span>
                  </td>
                  <td data-label="Estado">
                    <span className={'fr-status-badge' + (r.status === 'FINALIZADA' ? ' is-done' : '')}>
                      {PHASE_LABELS[r.status] ?? r.status}
                    </span>
                  </td>
                  <td className="num" data-label="Traslado">
                    {formatClock(r.travelToClientSeconds || 0)}
                  </td>
                  <td className="num" data-label="En lugar">
                    {formatClock(r.stayAtClientSeconds || 0)}
                  </td>
                  <td data-label="Salida lugar">
                    <span className="fr-date-cell">{formatTimeClock(r.leftClientAt)}</span>
                  </td>
                  <td className="num" data-label="Regreso">
                    {formatClock(r.returnToOfficeSeconds || 0)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="fr-map-btn"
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
    </div>
  );
}
