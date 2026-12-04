import React from 'react'
import { secondsToMinutes, useActiveCall } from './useActiveCall'
import { formatPhone10 } from './phoneUtils'

function formatTime(ms: number | null): string {
  if (!ms) return '—'
  return new Date(ms).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

function formatClock(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600)
  const mins = Math.floor((totalSeconds % 3600) / 60)
  const secs = totalSeconds % 60
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':')
}

export default function CallSummaryTable() {
  const { calls, liveSeconds, liveCallMinutes, totalCallMinutes } = useActiveCall()

  return (
    <section className="card" style={{ marginBottom: '20px' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '12px'
        }}
      >
        <h2 style={{ margin: 0 }}>Registro de llamadas</h2>
        <strong>
          Total en llamada: {totalCallMinutes}{' '}
          {totalCallMinutes === 1 ? 'minuto' : 'minutos'}
        </strong>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Teléfono</th>
              <th>Hora de inicio</th>
              <th>Hora de fin</th>
              <th>Estado</th>
              <th className="num">Duración</th>
              <th className="num">Minutos en llamada</th>
            </tr>
          </thead>
          <tbody>
            {calls.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  Sin llamadas registradas todavía.
                </td>
              </tr>
            )}
            {calls.map((call) => {
              const isActive = call.status === 'active'
              const seconds = isActive ? liveSeconds : call.durationSeconds
              const minutes = isActive ? liveCallMinutes : secondsToMinutes(seconds)

              return (
                <tr key={call.id}>
                  <td>{call.clientName}</td>
                  <td>{call.clientPhone ? formatPhone10(call.clientPhone) : '—'}</td>
                  <td>{formatTime(call.startedAtMs)}</td>
                  <td>{isActive ? 'En curso' : formatTime(call.endedAtMs)}</td>
                  <td>{isActive ? 'Activa' : 'Finalizada'}</td>
                  <td className="num">{formatClock(seconds)}</td>
                  <td className="num">{minutes} min</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}