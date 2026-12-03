import React, { useEffect, useState } from 'react'
import { trackedAppsService } from './trackedAppsService'
import { useAuth } from '../../hooks/useAuth'
import { TrackedApp } from '../../models'

// "https://www.Mail.Google.com/inbox?x=1" -> "mail.google.com"
export function normalizeDomain(input: string): string {
  return input.trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, '')
    .replace(/^www\./, '')
}
const DOMAIN_RE = /^([a-z0-9-]+\.)+[a-z]{2,}$/

// Atajos para no escribir los dominios más comunes.
const SUGGESTIONS = [
  { name: 'Gmail', domain: 'mail.google.com' },
  { name: 'Google Calendar', domain: 'calendar.google.com' },
  { name: 'Google Docs / Sheets', domain: 'docs.google.com' },
  { name: 'Google Drive', domain: 'drive.google.com' },
  { name: 'Outlook (web)', domain: 'outlook.office.com' },
  { name: 'Microsoft Teams', domain: 'teams.microsoft.com' },
  { name: 'SAT', domain: 'sat.gob.mx' },
  { name: 'IMSS', domain: 'imss.gob.mx' },
]

export default function TrackedAppsPage() {
  const { profile } = useAuth()
  const [apps, setApps] = useState<TrackedApp[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ name: '', domain: '' })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => trackedAppsService.subscribe((items) => { setApps(items); setLoading(false) }), [])

  const add = async (name: string, rawDomain: string) => {
    setError(null)
    const domain = normalizeDomain(rawDomain)
    if (!DOMAIN_RE.test(domain)) return setError('Escribe un dominio válido, por ejemplo mail.google.com')
    if (apps.some((a) => normalizeDomain(a.domain) === domain)) return setError('Esa aplicación ya está en la lista.')
    await trackedAppsService.create({ name: name.trim() || domain, domain, active: true, createdAt: Date.now(), createdBy: profile?.id ?? '' })
    setForm({ name: '', domain: '' })
  }

  const remove = async (a: TrackedApp) => {
    if (window.confirm(`¿Quitar "${a.name}" de la lista? Dejará de registrarse en todos los equipos.`)) await trackedAppsService.remove(a.id)
  }

  const sorted = [...apps].sort((a, b) => a.name.localeCompare(b.name))
  const missing = SUGGESTIONS.filter((s) => !apps.some((a) => normalizeDomain(a.domain) === s.domain))

  return (
    <div className="ed-apps-wrapper">
      <style>{`
        @keyframes edAppsFade {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .ed-apps-wrapper {
          background: #0f172a;
          min-height: calc(100vh - 64px);
          padding: 2.25rem 2.5rem;
          color: #f8fafc;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          border-radius: 16px;
        }

        /* Cabecera limpia */
        .ed-apps-header {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-end;
          justify-content: space-between;
          gap: 1rem;
          padding-bottom: 1.5rem;
          margin-bottom: 1.75rem;
          border-bottom: 1px solid rgba(255, 255, 255, 0.07);
          animation: edAppsFade 0.4s ease both;
        }

        .ed-apps-title {
          font-size: 1.65rem;
          font-weight: 600;
          color: #ffffff;
          margin: 0 0 0.25rem 0;
          letter-spacing: -0.025em;
        }

        .ed-apps-subtitle {
          font-size: 0.88rem;
          color: #64748b;
          margin: 0;
        }

        .ed-apps-counter {
          font-size: 0.8rem;
          color: #38bdf8;
          background: rgba(56, 189, 248, 0.1);
          border: 1px solid rgba(56, 189, 248, 0.22);
          padding: 0.32rem 0.75rem;
          border-radius: 999px;
          font-weight: 500;
        }

        /* Aviso informativo minimalista */
        .ed-apps-notice {
          display: flex;
          align-items: flex-start;
          gap: 0.75rem;
          background: rgba(30, 41, 59, 0.5);
          border: 1px solid rgba(56, 189, 248, 0.2);
          border-radius: 12px;
          padding: 0.95rem 1.15rem;
          margin-bottom: 1.5rem;
          font-size: 0.84rem;
          line-height: 1.55;
          color: #cbd5e1;
          animation: edAppsFade 0.45s ease both;
        }

        .ed-apps-notice-icon {
          color: #38bdf8;
          flex-shrink: 0;
          margin-top: 2px;
        }

        .ed-apps-notice code {
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: #7dd3fc;
          padding: 0.12rem 0.4rem;
          border-radius: 6px;
          font-size: 0.8rem;
        }

        /* Formulario de alta */
        .ed-apps-form-card {
          background: rgba(30, 41, 59, 0.45);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 14px;
          padding: 1.1rem 1.25rem;
          margin-bottom: 1.1rem;
          animation: edAppsFade 0.5s ease both;
        }

        .ed-apps-form-grid {
          display: grid;
          grid-template-columns: 1fr 1fr auto;
          gap: 0.75rem;
          align-items: center;
        }

        .ed-apps-input {
          width: 100%;
          background: #0f172a;
          border: 1px solid #334155;
          color: #f8fafc;
          padding: 0.62rem 0.95rem;
          border-radius: 10px;
          font-size: 0.88rem;
          outline: none;
          box-sizing: border-box;
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
        }

        .ed-apps-input::placeholder {
          color: #64748b;
        }

        .ed-apps-input:focus {
          border-color: #38bdf8;
          box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.15);
        }

        .ed-apps-submit-btn {
          padding: 0.64rem 1.2rem;
          background: linear-gradient(135deg, #0284c7 0%, #2563eb 100%);
          color: #ffffff;
          border: none;
          border-radius: 10px;
          font-size: 0.86rem;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
          transition: transform 0.15s ease, box-shadow 0.2s ease;
          box-shadow: 0 6px 16px -4px rgba(37, 99, 235, 0.45);
        }

        .ed-apps-submit-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 10px 20px -4px rgba(37, 99, 235, 0.6);
        }

        .ed-apps-error {
          grid-column: 1 / -1;
          background: rgba(239, 68, 68, 0.12);
          border: 1px solid rgba(239, 68, 68, 0.3);
          color: #fca5a5;
          padding: 0.6rem 0.85rem;
          border-radius: 9px;
          font-size: 0.83rem;
          margin-top: 0.2rem;
        }

        /* Chips de agregar rápido */
        .ed-apps-chips-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0.5rem;
          margin-bottom: 1.75rem;
          animation: edAppsFade 0.55s ease both;
        }

        .ed-apps-chips-label {
          font-size: 0.8rem;
          color: #64748b;
          margin-right: 0.2rem;
        }

        .ed-apps-chip {
          background: transparent;
          border: 1px solid #1e293b;
          color: #94a3b8;
          padding: 0.34rem 0.72rem;
          border-radius: 999px;
          font-size: 0.79rem;
          cursor: pointer;
          transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.15s ease;
        }

        .ed-apps-chip:hover {
          background: rgba(56, 189, 248, 0.1);
          border-color: rgba(56, 189, 248, 0.35);
          color: #38bdf8;
          transform: translateY(-1px);
        }

        /* Lista / Tabla minimalista con animación lateral */
        .ed-apps-list {
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 14px;
          background: rgba(30, 41, 59, 0.3);
          overflow: hidden;
          animation: edAppsFade 0.6s ease both;
        }

        .ed-apps-list-head {
          display: grid;
          grid-template-columns: 1.4fr 1.4fr 0.8fr auto;
          gap: 1rem;
          padding: 0.8rem 1.25rem;
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
          font-size: 0.74rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #64748b;
        }

        .ed-apps-row {
          display: grid;
          grid-template-columns: 1.4fr 1.4fr 0.8fr auto;
          align-items: center;
          gap: 1rem;
          padding: 0.95rem 1.25rem;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          transition: background 0.18s ease, padding-left 0.18s ease;
        }

        .ed-apps-row:last-child {
          border-bottom: none;
        }

        .ed-apps-row:hover {
          background: rgba(30, 41, 59, 0.65);
          padding-left: 1.45rem;
        }

        .ed-apps-name {
          font-size: 0.9rem;
          font-weight: 500;
          color: #f8fafc;
        }

        .ed-apps-domain {
          font-size: 0.85rem;
          color: #94a3b8;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }

        .ed-apps-pill {
          display: inline-flex;
          align-items: center;
          gap: 0.38rem;
          font-size: 0.76rem;
          font-weight: 500;
          padding: 0.24rem 0.65rem;
          border-radius: 999px;
          width: fit-content;
        }

        .ed-apps-pill.is-ok {
          background: rgba(16, 185, 129, 0.12);
          color: #34d399;
          border: 1px solid rgba(16, 185, 129, 0.25);
        }

        .ed-apps-pill.is-off {
          background: rgba(100, 116, 139, 0.15);
          color: #94a3b8;
          border: 1px solid rgba(100, 116, 139, 0.25);
        }

        .ed-apps-pill-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: currentColor;
        }

        .ed-apps-actions {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          justify-content: flex-end;
        }

        .ed-apps-action-btn {
          background: transparent;
          border: 1px solid #334155;
          color: #cbd5e1;
          padding: 0.38rem 0.72rem;
          border-radius: 8px;
          font-size: 0.79rem;
          font-weight: 500;
          cursor: pointer;
          transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease;
        }

        .ed-apps-action-btn:hover {
          background: #1e293b;
          border-color: #38bdf8;
          color: #38bdf8;
        }

        .ed-apps-action-btn.is-danger:hover {
          background: rgba(239, 68, 68, 0.12);
          border-color: rgba(239, 68, 68, 0.45);
          color: #fca5a5;
        }

        .ed-apps-empty {
          padding: 1.75rem 1.25rem;
          font-size: 0.86rem;
          color: #64748b;
          text-align: center;
        }

        @media (max-width: 820px) {
          .ed-apps-wrapper {
            padding: 1.5rem 1.15rem;
          }
          .ed-apps-form-grid {
            grid-template-columns: 1fr;
          }
          .ed-apps-list-head {
            display: none;
          }
          .ed-apps-row {
            grid-template-columns: 1fr;
            gap: 0.5rem;
          }
          .ed-apps-actions {
            justify-content: flex-start;
            margin-top: 0.25rem;
          }
        }
      `}</style>

      {/* Cabecera */}
      <div className="ed-apps-header">
        <div>
          <h1 className="ed-apps-title">Aplicaciones a registrar</h1>
          <p className="ed-apps-subtitle">Lea Memory solo registra la actividad de tu equipo cuando entra a las aplicaciones de esta lista</p>
        </div>
        <span className="ed-apps-counter">{apps.length} configuradas</span>
      </div>

      {/* Aviso informativo */}
      <div className="ed-apps-notice">
        <svg className="ed-apps-notice-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
        <div>
          Es una lista de <strong>sitios web</strong>: un dominio cubre también sus subdominios (<code>sat.gob.mx</code> incluye <code>portal.sat.gob.mx</code>).
          Los cambios llegan a todas las extensiones en un máximo de 15 minutos. Mientras la lista esté vacía no se registra nada.
          Los programas de escritorio (Excel, Word, etc.) no se pueden detectar desde el navegador.
        </div>
      </div>

      {/* Formulario */}
      <div className="ed-apps-form-card">
        <form className="ed-apps-form-grid" onSubmit={(e) => { e.preventDefault(); void add(form.name, form.domain) }}>
          <input
            className="ed-apps-input"
            placeholder="Nombre (ej. Gmail)"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            className="ed-apps-input"
            placeholder="Dominio (ej. mail.google.com)"
            value={form.domain}
            onChange={(e) => setForm({ ...form, domain: e.target.value })}
            required
          />
          <button type="submit" className="ed-apps-submit-btn">+ Agregar aplicación</button>
          {error && <div className="ed-apps-error">{error}</div>}
        </form>
      </div>

      {/* Chips rápidos */}
      {missing.length > 0 && (
        <div className="ed-apps-chips-row">
          <span className="ed-apps-chips-label">Agregar rápido:</span>
          {missing.map((s) => (
            <button key={s.domain} type="button" className="ed-apps-chip" onClick={() => add(s.name, s.domain)}>
              + {s.name}
            </button>
          ))}
        </div>
      )}

      {/* Tabla / Lista */}
      {loading ? (
        <p className="ed-apps-empty">Cargando…</p>
      ) : (
        <div className="ed-apps-list">
          <div className="ed-apps-list-head">
            <span>Aplicación</span>
            <span>Dominio</span>
            <span>Estado</span>
            <span style={{ textAlign: 'right' }}>Acciones</span>
          </div>

          {sorted.length === 0 ? (
            <div className="ed-apps-empty">
              Aún no hay aplicaciones: por ahora no se registra ninguna actividad.
            </div>
          ) : (
            sorted.map((a) => (
              <div className="ed-apps-row" key={a.id}>
                <span className="ed-apps-name">{a.name}</span>
                <span className="ed-apps-domain">{a.domain}</span>
                <span>
                  <span className={'ed-apps-pill ' + (a.active ? 'is-ok' : 'is-off')}>
                    <span className="ed-apps-pill-dot" />
                    {a.active ? 'Activa' : 'Desactivada'}
                  </span>
                </span>
                <div className="ed-apps-actions">
                  <button
                    className="ed-apps-action-btn"
                    onClick={() => trackedAppsService.update(a.id, { active: !a.active })}
                  >
                    {a.active ? 'Desactivar' : 'Activar'}
                  </button>
                  <button
                    className="ed-apps-action-btn is-danger"
                    onClick={() => remove(a)}
                  >
                    Quitar
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}