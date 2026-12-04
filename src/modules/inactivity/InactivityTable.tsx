import React, { useEffect, useState } from 'react'
import type { AppUser } from '../../models'
import { formatClock } from '../../services/billing'
import { inactivityService, type InactivityLog } from './inactivityService'

interface Props {
  profile: AppUser
}

export default function InactivityTable({ profile }: Props) {
  const [logs, setLogs] = useState<InactivityLog[]>([])
  const isReviewer = ['SUPERVISOR', 'ADMIN', 'SUPERUSER'].includes(profile.role)

  useEffect(() => {
    return inactivityService.subscribeLogs(profile.id, isReviewer, setLogs)
  }, [profile.id, isReviewer])

  const totalSeconds = logs.reduce((acc, item) => acc + item.durationSeconds, 0)

  return (
    <section
      className="card"
      style={{
        marginTop: '1.25rem',
        padding: '1.25rem 1.4rem',
        borderRadius: 12
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: '0.9rem'
        }}
      >
        <div>
          <h3 style={{ margin: 0 }}>Registro automático de inactividad</h3>
          <p className="module-note" style={{ margin: '0.2rem 0 0' }}>
            {logs.length} {logs.length === 1 ? 'registro' : 'registros'} · Tiempo acumulado:{' '}
            <strong>{formatClock(totalSeconds)}</strong>
          </p>
        </div>
      </div>

      {logs.length === 0 ? (
        <p className="module-note">Sin periodos de inactividad registrados.</p>
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {isReviewer && <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem' }}>Colaborador</th>}
                <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>Fecha</th>
                <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>Inicio</th>
                <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>Regreso</th>
                <th style={{ textAlign: 'right', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>Tiempo inactivo</th>
                <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>Origen</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((item) => (
                <tr key={item.id} style={{ borderTop: '1px solid #e2e8f0' }}>
                  {isReviewer && (
                    <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                      {item.userName}
                    </td>
                  )}
                  <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                    {new Date(item.startedAt).toLocaleDateString('es-MX')}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                    {new Date(item.startedAt).toLocaleTimeString('es-MX', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                    {new Date(item.endedAt).toLocaleTimeString('es-MX', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <strong>{formatClock(item.durationSeconds)}</strong>
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                    <span className="pill neutral">
                      {item.source === 'desktop' ? 'Escritorio' : 'Navegador'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}