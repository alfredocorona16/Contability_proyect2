import React, { useEffect, useMemo, useState } from 'react'
import { where } from 'firebase/firestore'
import { notificationsService } from './notificationsService'
import { useAuth } from '../../hooks/useAuth'
import { timeAgo } from '../../services/period'
import { AppNotification } from '../../models'
import './NotificationsPage.css'

export default function NotificationsPage() {
  const { profile } = useAuth()
  const [items, setItems] = useState<AppNotification[]>([])

  useEffect(() => {
    if (!profile) return
    return notificationsService.subscribe(setItems, [where('userId', '==', profile.id)])
  }, [profile])

  const sorted = useMemo(() => [...items].sort((a, b) => b.createdAt - a.createdAt), [items])
  const unread = sorted.filter((n) => !n.read)

  const markRead = (n: AppNotification) => !n.read && notificationsService.update(n.id, { read: true })
  const markAll = () => Promise.all(unread.map((n) => notificationsService.update(n.id, { read: true })))

  return (
    <div className="notifications-page-slate slate-full-page">
      <div className="np-container">
        <div className="np-header">
          <div>
            <h1 className="np-title">Notificaciones</h1>
            <p className="np-subtitle">Avisos del sistema</p>
          </div>

          <div className="np-header-actions">
            {unread.length > 0 ? (
              <>
                <span className="np-badge-unread">
                  {unread.length} {unread.length === 1 ? 'sin leer' : 'sin leer'}
                </span>
                <button type="button" className="np-mark-all-btn" onClick={markAll}>
                  Marcar todas como leídas ({unread.length})
                </button>
              </>
            ) : (
              <span className="np-badge-clear">Al día</span>
            )}
          </div>
        </div>

        {sorted.length === 0 ? (
          <div className="np-empty-card">
            <div className="np-empty-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.7 21a2 2 0 0 1-3.4 0" />
              </svg>
            </div>
            <strong className="np-empty-title">No tienes notificaciones.</strong>
            <span className="np-empty-desc">
              Aquí aparecerán los avisos cuando se asignen, completen o comenten tareas en tu equipo.
            </span>
          </div>
        ) : (
          <div className="np-list-card">
            <ul className="np-list">
              {sorted.map((n) => (
                <li
                  key={n.id}
                  className={'np-item' + (n.read ? '' : ' unread') + (n.level === 'URGENT' ? ' urgent' : '')}
                  onClick={() => markRead(n)}
                >
                  <span className="np-dot" />
                  <div className="np-body">
                    <div className="np-title-row">
                      <span className="np-item-title">{n.title}</span>
                      <div className="np-badges">
                        {n.level === 'URGENT' && <span className="np-pill-urgent">Urgente</span>}
                        {!n.read && <span className="np-pill-new">Nueva</span>}
                      </div>
                    </div>
                    {n.message && <div className="np-item-message">{n.message}</div>}
                    <div className="np-item-time">{timeAgo(n.createdAt)}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="np-footnote">
          <svg className="np-footnote-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <div>
            Las notificaciones se generan automáticamente al asignar, reasignar, completar o comentar tareas.
            Las alertas de vencimiento están implementadas y probadas localmente; su activación en producción está pendiente
            del despliegue de Cloud Functions. El envío por correo electrónico aún no está habilitado.
          </div>
        </div>
      </div>
    </div>
  )
}