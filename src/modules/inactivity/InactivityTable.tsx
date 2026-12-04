import React, { useEffect, useState } from 'react'
import type { AppUser } from '../../models'
import { formatClock } from '../../services/billing'
import { inactivityService, type InactivityLog } from './inactivityService'
import './Inactivity.css'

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
    <section className="inactivity-slate-card">
      <div className="in-header">
        <div>
          <h3 className="in-title">Registro automático de inactividad</h3>
          <p className="in-subtitle">
            Tiempo acumulado: <strong>{formatClock(totalSeconds)}</strong>
          </p>
        </div>
        <span className="in-count-badge">
          {logs.length} {logs.length === 1 ? 'registro' : 'registros'}
        </span>
      </div>

      {logs.length === 0 ? (
        <p className="in-empty">Sin periodos de inactividad registrados.</p>
      ) : (
        <div className="in-table-scroll">
          <table className="in-table">
            <thead>
              <tr>
                {isReviewer && <th>Colaborador</th>}
                <th>Fecha</th>
                <th>Inicio</th>
                <th>Regreso</th>
                <th className="num">Tiempo inactivo</th>
                <th>Origen</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((item) => (
                <tr key={item.id}>
                  {isReviewer && (
                    <td data-label="Colaborador">{item.userName}</td>
                  )}
                  <td data-label="Fecha">
                    <span className="in-time-cell">
                      {new Date(item.startedAt).toLocaleDateString('es-MX')}
                    </span>
                  </td>
                  <td data-label="Inicio">
                    <span className="in-time-cell">
                      {new Date(item.startedAt).toLocaleTimeString('es-MX', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                      })}
                    </span>
                  </td>
                  <td data-label="Regreso">
                    <span className="in-time-cell">
                      {new Date(item.endedAt).toLocaleTimeString('es-MX', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                      })}
                    </span>
                  </td>
                  <td className="num" data-label="Tiempo inactivo">
                    {formatClock(item.durationSeconds)}
                  </td>
                  <td data-label="Origen">
                    <span className={'in-source-pill' + (item.source === 'desktop' ? ' is-desktop' : '')}>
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