import React, { useEffect, useMemo, useState } from 'react'
import { userCostsService } from './ratesService'
import { useUsers } from '../users/useUsers'
import { useAuth } from '../../hooks/useAuth'
import { can, ROLE_LABEL } from '../../services/permissions'
import { formatMoney } from '../../services/billing'
import { UserCost } from '../../models'
import './CostsPage.css'

// HU-49: costo por hora de cada colaborador. Dato sensible: solo lo ven y editan
// Administrador y Superusuario (la página y las reglas de Firestore lo imponen).
export default function CostsPage() {
  const { profile } = useAuth()
  const users = useUsers()
  const [costs, setCosts] = useState<UserCost[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const allowed = can(profile?.role, 'costs.manage')

  useEffect(() => {
    if (!allowed) return
    return userCostsService.subscribe(setCosts, () => setError('No se pudieron cargar los costos. Verifica tus permisos.'))
  }, [allowed])

  const costOf = useMemo(() => new Map(costs.map((c) => [c.id, c.hourlyCost])), [costs])
  const rows = useMemo(
    () => users.filter((u) => u.active).sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)),
    [users]
  )

  if (!profile) return null
  if (!allowed) {
    return (
      <div className="costs-page-slate slate-full-page">
        <div className="cp-container">
          <h1 className="cp-title">Costo por hora</h1>
          <p className="cp-subtitle">No tienes permiso para ver esta sección.</p>
        </div>
      </div>
    )
  }

  const valueFor = (id: string) => drafts[id] ?? (costOf.has(id) ? String(costOf.get(id)) : '')

  const save = async (id: string) => {
    const n = Number(drafts[id])
    if (!Number.isFinite(n) || n < 0) { setError('El costo debe ser un número igual o mayor a 0.'); return }
    setSavingId(id); setError('')
    try {
      await userCostsService.set(id, n, profile.id)
      setDrafts((d) => {
        const next = { ...d }
        delete next[id]
        return next
      })
    } catch (err) {
      console.error('Error al guardar costo:', err)
      setError('No se pudo guardar el costo. Verifica tus permisos.')
    } finally { setSavingId(null) }
  }

  return (
    <div className="costs-page-slate slate-full-page">
      <div className="cp-container">
        <div className="cp-header">
          <div>
            <h1 className="cp-title">Costo por hora</h1>
            <p className="cp-subtitle">
              Lo que le cuesta a la empresa cada hora de un colaborador. Solo visible para Administrador y Superusuario.
            </p>
          </div>
          <span className="cp-badge-count">
            {rows.length} {rows.length === 1 ? 'colaborador activo' : 'colaboradores activos'}
          </span>
        </div>

        {error && <p role="alert" className="cp-alert-error">{error}</p>}

        <div className="cp-table-card">
          <table className="cp-table">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Rol</th>
                <th className="num">Costo actual</th>
                <th style={{ width: 220 }}>Nuevo costo / hora (MXN)</th>
                <th style={{ width: 130 }}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const dirty = drafts[u.id] !== undefined && drafts[u.id] !== String(costOf.get(u.id) ?? '')
                const initial = u.name?.trim()?.charAt(0)?.toUpperCase() || 'U'
                return (
                  <tr key={u.id} className={dirty ? 'is-dirty' : ''}>
                    <td>
                      <div className="cp-user-cell">
                        <span className="cp-user-avatar">{initial}</span>
                        <div>
                          <span className="cp-user-name">{u.name}</span>
                          {u.position && <small className="cp-user-pos">{u.position}</small>}
                        </div>
                      </div>
                    </td>
                    <td data-label="Rol">
                      <span className="cp-role-pill">{ROLE_LABEL[u.role]}</span>
                    </td>
                    <td className="num" data-label="Costo actual">
                      {costOf.has(u.id) ? (
                        <span className="cp-cost-defined">{formatMoney(costOf.get(u.id)!)}</span>
                      ) : (
                        <span className="cp-cost-undefined">Sin definir</span>
                      )}
                    </td>
                    <td data-label="Nuevo costo (MXN)">
                      <div className="cp-input-group">
                        <span className="cp-currency-prefix">$</span>
                        <input
                          className="cp-input"
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={valueFor(u.id)}
                          onChange={(e) => setDrafts({ ...drafts, [u.id]: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && dirty && savingId !== u.id) {
                              void save(u.id)
                            }
                          }}
                        />
                      </div>
                    </td>
                    <td>
                      <button
                        className="cp-save-btn"
                        disabled={!dirty || savingId === u.id}
                        onClick={() => save(u.id)}
                      >
                        {savingId === u.id ? 'Guardando...' : 'Guardar'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}