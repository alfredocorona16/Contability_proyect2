import React, { useEffect, useMemo, useState } from 'react'
import {
  obligationsService,
  obligationSemaphore,
  completeObligation,
  reassignObligation
} from './obligationsService'
import { useSemaphoreSettings } from '../calendar/semaphoreSettings'
import { clientsService } from '../clients/clientsService'
import { useUsers } from '../users/useUsers'
import { useAuth } from '../../hooks/useAuth'
import { can } from '../../services/permissions'
import { Obligation, ObligationStatus, Client } from '../../models'
import './ObligationsPage.css'

const emptyForm = {
  clientId: '',
  name: '',
  status: 'PENDING' as ObligationStatus,
  dueDate: '',
  assignedUserId: ''
}

const STATUS_LABEL: Record<ObligationStatus, string> = {
  PENDING: 'Pendiente',
  IN_PROGRESS: 'En progreso',
  DONE: 'Cumplida',
  OVERDUE: 'Vencida'
}

export default function ObligationsPage() {
  const { profile } = useAuth()
  const { settings } = useSemaphoreSettings()
  const canManage = can(profile?.role, 'obligations.manage')

  const [items, setItems] = useState<Obligation[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const users = useUsers()

  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [form, setForm] = useState({ ...emptyForm })

  const [filters, setFilters] = useState({
    clientId: '',
    status: '',
    assignedUserId: '',
    period: ''
  })

  const [historyId, setHistoryId] = useState<string | null>(null)

  useEffect(() => {
    const unsubO = obligationsService.subscribe((i) => {
      setItems(i)
      setLoading(false)
    })

    const unsubC = clientsService.subscribe(setClients)

    return () => {
      unsubO()
      unsubC()
    }
  }, [])

  const clientName = (id: string) =>
    clients.find((c) => c.id === id)?.name ?? '—'

  const userName = (id: string) =>
    users.find((u) => u.id === id)?.name ?? '—'

  const filtered = useMemo(
    () =>
      items
        .filter(
          (o) =>
            (!filters.clientId || o.clientId === filters.clientId) &&
            (!filters.status || o.status === filters.status) &&
            (!filters.assignedUserId ||
              o.assignedUserId === filters.assignedUserId) &&
            (!filters.period ||
              o.dueDate?.slice(0, 7) === filters.period)
        )
        .sort((a, b) =>
          (a.dueDate || '').localeCompare(b.dueDate || '')
        ),
    [items, filters]
  )

  async function perform(
    id: string,
    action: () => Promise<unknown>
  ) {
    setError('')
    setBusyId(id)

    try {
      await action()
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No fue posible guardar el cambio'
      )
    } finally {
      setBusyId(null)
    }
  }

  // Crear obligación fiscal y mostrar aviso de confirmación
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!profile || !canManage || busyId !== null) return

    setError('')
    setSuccess('')
    setBusyId('new')

    try {
      await obligationsService.create({
        ...form,
        assignedBy: profile.id,
        assignmentHistory: [],
        completionHistory: []
      })

      setForm({ ...emptyForm })

      setSuccess('¡Obligación fiscal creada correctamente!')
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No fue posible crear la obligación fiscal.'
      )
    } finally {
      setBusyId(null)
    }
  }

  const changeStatus = (
    o: Obligation,
    status: ObligationStatus
  ) => {
    if (!profile || busyId) return

    if (status === 'DONE') {
      void perform(o.id, () =>
        completeObligation(o.id, profile.id, profile.name)
      )
    } else {
      void perform(o.id, () =>
        obligationsService.update(o.id, { status })
      )
    }
  }

  const changeAssignee = (
    o: Obligation,
    nextId: string
  ) => {
    if (
      !profile ||
      !canManage ||
      !nextId ||
      nextId === o.assignedUserId ||
      busyId
    ) {
      return
    }

    void perform(o.id, () =>
      reassignObligation(
        o.id,
        nextId,
        profile.id,
        profile.name
      )
    )
  }

  return (
    <div className="obligations-page-slate slate-full-page">
      <div className="ob-container">
        <div className="ob-header">
          <div>
            <h1 className="ob-title">Obligaciones fiscales</h1>
            <p className="ob-subtitle">
              Control de obligaciones fiscales por cliente,
              responsable y fecha límite.
            </p>
          </div>

          <span className="ob-count-badge">
            {filtered.length} obligación(es) encontrada(s)
          </span>
        </div>

        {error && (
          <p role="alert" className="ob-alert-error">
            {error}
          </p>
        )}

        {/* Aviso de creación exitosa */}
        {success && (
          <div role="status" className="ob-alert-success">
            ✓ {success}
          </div>
        )}

        {canManage && (
          <form
            className="ob-card"
            onSubmit={handleSubmit}
          >
            <span className="ob-card-label">Nueva obligación fiscal</span>
            <div className="ob-create-grid">
              <select
                className="ob-select"
                value={form.clientId}
                onChange={(e) => {
                  setSuccess('')
                  setForm({
                    ...form,
                    clientId: e.target.value
                  })
                }}
                required
              >
                <option value="">Cliente…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <input
                className="ob-input"
                placeholder="Nombre de la obligación fiscal"
                value={form.name}
                onChange={(e) => {
                  setSuccess('')
                  setForm({
                    ...form,
                    name: e.target.value
                  })
                }}
                required
              />

              <input
                className="ob-input"
                type="date"
                value={form.dueDate}
                onChange={(e) => {
                  setSuccess('')
                  setForm({
                    ...form,
                    dueDate: e.target.value
                  })
                }}
                required
              />

              <select
                className="ob-select"
                value={form.assignedUserId}
                onChange={(e) => {
                  setSuccess('')
                  setForm({
                    ...form,
                    assignedUserId: e.target.value
                  })
                }}
                required
              >
                <option value="">Responsable…</option>
                {users
                  .filter((u) => u.active)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>

              <button
                type="submit"
                className="ob-btn-primary"
                disabled={busyId !== null}
              >
                {busyId === 'new'
                  ? 'Guardando…'
                  : 'Crear obligación fiscal'}
              </button>
            </div>
          </form>
        )}

        <div
          className="ob-card"
          aria-label="Filtros de obligaciones fiscales"
        >
          <span className="ob-card-label">Filtros de búsqueda</span>
          <div className="ob-filter-grid">
            <select
              className="ob-select"
              aria-label="Filtrar por cliente"
              value={filters.clientId}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  clientId: e.target.value
                })
              }
            >
              <option value="">Todos los clientes</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              className="ob-select"
              aria-label="Filtrar por estado"
              value={filters.status}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  status: e.target.value
                })
              }
            >
              <option value="">Todos los estados</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <select
              className="ob-select"
              aria-label="Filtrar por responsable"
              value={filters.assignedUserId}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  assignedUserId: e.target.value
                })
              }
            >
              <option value="">Todos los responsables</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>

            <input
              className="ob-input"
              aria-label="Filtrar por periodo"
              type="month"
              value={filters.period}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  period: e.target.value
                })
              }
            />

            <button
              type="button"
              className="ob-btn-ghost"
              onClick={() =>
                setFilters({
                  clientId: '',
                  status: '',
                  assignedUserId: '',
                  period: ''
                })
              }
            >
              Limpiar filtros
            </button>
          </div>
        </div>

        {loading ? (
          <p className="ob-loading">Cargando…</p>
        ) : (
          <div className="ob-table-card">
            <table className="ob-table">
              <thead>
                <tr>
                  <th>Obligación fiscal</th>
                  <th>Cliente</th>
                  <th>Responsable</th>
                  <th>Fecha límite</th>
                  <th>Estado</th>
                  <th>Cumplimiento / historial</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((o) => {
                  const allowed =
                    canManage ||
                    o.assignedUserId === profile?.id

                  const statusClass =
                    o.status === 'DONE'
                      ? 'is-done'
                      : o.status === 'OVERDUE'
                      ? 'is-overdue'
                      : 'is-default'

                  return (
                    <tr key={o.id}>
                      <td>
                        <div className="ob-obligation-cell">
                          <span
                            className={
                              'ob-semaphore ' +
                              obligationSemaphore(
                                o.dueDate,
                                o.status,
                                settings
                              )
                            }
                          />
                          <span className="ob-obligation-name">{o.name}</span>
                        </div>
                      </td>

                      <td data-label="Cliente">
                        <span className="ob-client-text">{clientName(o.clientId)}</span>
                      </td>

                      <td data-label="Responsable">
                        {canManage ? (
                          <select
                            className="ob-inline-select"
                            aria-label={
                              'Responsable de ' + o.name
                            }
                            disabled={
                              busyId !== null ||
                              o.status === 'DONE'
                            }
                            value={o.assignedUserId}
                            onChange={(e) =>
                              changeAssignee(o, e.target.value)
                            }
                          >
                            <option value="">
                              Sin responsable
                            </option>
                            {users.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="ob-client-text">{userName(o.assignedUserId)}</span>
                        )}
                      </td>

                      <td data-label="Fecha límite">
                        <span className="ob-date-text">{o.dueDate}</span>
                      </td>

                      <td data-label="Estado">
                        {allowed && o.status !== 'DONE' ? (
                          <select
                            className="ob-inline-select"
                            aria-label={'Estado de ' + o.name}
                            disabled={busyId !== null}
                            value={o.status}
                            onChange={(e) =>
                              changeStatus(
                                o,
                                e.target.value as ObligationStatus
                              )
                            }
                          >
                            {Object.entries(STATUS_LABEL).map(
                              ([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              )
                            )}
                          </select>
                        ) : (
                          <span className={'ob-status-pill ' + statusClass}>
                            {STATUS_LABEL[o.status]}
                          </span>
                        )}
                      </td>

                      <td>
                        <div className="ob-history-wrap">
                          {o.completedAt && (
                            <div className="ob-completed-meta">
                              Completada:{' '}
                              {new Date(
                                o.completedAt
                              ).toLocaleString('es-MX')}
                              <span>
                                Por:{' '}
                                {o.completedByName ||
                                  userName(o.completedBy || '')}
                              </span>
                            </div>
                          )}

                          <button
                            type="button"
                            className="ob-history-btn"
                            onClick={() =>
                              setHistoryId(
                                historyId === o.id ? null : o.id
                              )
                            }
                          >
                            {historyId === o.id
                              ? 'Ocultar'
                              : 'Ver'}{' '}
                            historial
                          </button>

                          {historyId === o.id && (
                            <div className="ob-history-drawer">
                              <strong>Reasignaciones</strong>

                              {(o.assignmentHistory || []).length ===
                              0 ? (
                                <p>
                                  Sin reasignaciones registradas.
                                </p>
                              ) : (
                                <ul>
                                  {o.assignmentHistory!.map(
                                    (h, i) => (
                                      <li key={i}>
                                        {userName(h.fromUserId)}
                                        {' → '}
                                        {userName(h.toUserId)}
                                        {' · '}
                                        {new Date(
                                          h.changedAt
                                        ).toLocaleString('es-MX')}
                                        {' · Por '}
                                        {h.changedByName}
                                      </li>
                                    )
                                  )}
                                </ul>
                              )}

                              <strong>Cumplimientos</strong>

                              {(o.completionHistory || []).length ===
                              0 ? (
                                <p>
                                  Sin registros de cumplimiento.
                                </p>
                              ) : (
                                <ul>
                                  {o.completionHistory!.map(
                                    (h, i) => (
                                      <li key={i}>
                                        {h.userName}
                                        {' · '}
                                        {new Date(
                                          h.completedAt
                                        ).toLocaleString('es-MX')}
                                      </li>
                                    )
                                  )}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}

                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="ob-empty-row">
                      No hay obligaciones fiscales con estos filtros.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}