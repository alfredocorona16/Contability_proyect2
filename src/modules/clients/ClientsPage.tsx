import { Link } from 'react-router-dom'
import React, { useEffect, useMemo, useState } from 'react'
import { saveClientFile, downloadFiscalFile } from './fiscalFile'
import { clientsService } from './clientsService'
import { projectsService } from '../projects/projectsService'
import { tasksService } from '../tasks/tasksService'
import { timeEntriesService } from '../timeTracker/timeTrackerService'
import { currentMonthValue, entryDate, inRange, monthRange } from '../../services/period'
import { formatHours } from '../../services/billing'
import { useAuth } from '../../hooks/useAuth'
import { useUsers } from '../users/useUsers'
import { can } from '../../services/permissions'
import { Client, ClientStatus, ClientType, Project, Task, TimeEntry } from '../../models'
import './ClientsPage.css'

const emptyForm = { name: '', type: 'PHYSICAL_PERSON' as ClientType, email: '', phone: '', responsibleUserId: '' }

const STATUS_LABEL: Record<ClientStatus, string> = { ACTIVE: 'Activo', PAUSED: 'Pausa', INACTIVE: 'Inactivo' }
const STATUS_PILL: Record<ClientStatus, string> = { ACTIVE: 'ok', PAUSED: 'warn', INACTIVE: 'off' }
const TYPE_LABEL: Record<ClientType, string> = { PHYSICAL_PERSON: 'Persona física', LEGAL_ENTITY: 'Persona moral' }

export default function ClientsPage() {
  const { profile } = useAuth()
  const users = useUsers()
  const [error, setError] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const canEdit = can(profile?.role, 'clients.edit') // solo Administrador / Superusuario
  const [clients, setClients] = useState<Client[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | ClientStatus>('ACTIVE')
  const [typeFilter, setTypeFilter] = useState<'ALL' | ClientType>('ALL')

  useEffect(() => {
    const u1 = clientsService.subscribe((items) => { setClients(items); setLoading(false) })
    const u2 = projectsService.subscribe(setProjects)
    const u3 = tasksService.subscribe(setTasks)
    const u4 = timeEntriesService.subscribe(setEntries)
    return () => { u1(); u2(); u3(); u4() }
  }, [])

  // Tareas activas y horas del mes por cliente (tarea → proyecto → cliente).
  const stats = useMemo(() => {
    const range = monthRange(currentMonthValue())
    const clientOfProject = new Map(projects.map((p) => [p.id, p.clientId]))
    const map = new Map<string, { tasks: number; seconds: number }>()
    const get = (id: string) => map.get(id) ?? { tasks: 0, seconds: 0 }
    tasks.filter((t) => t.status !== 'COMPLETED').forEach((t) => {
      const cid = clientOfProject.get(t.projectId)
      if (cid) map.set(cid, { ...get(cid), tasks: get(cid).tasks + 1 })
    })
    entries.filter((e) => e.status === 'STOPPED' && e.clientId && inRange(entryDate(e), range)).forEach((e) => {
      map.set(e.clientId, { ...get(e.clientId), seconds: get(e.clientId).seconds + e.duration })
    })
    return map
  }, [projects, tasks, entries])

  const resetForm = () => { setError(''); setFile(null); setForm(emptyForm); setEditingId(null); setShowForm(false) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canEdit || saving) return
    if (!form.name.trim() || !form.responsibleUserId) return setError('Captura el nombre y selecciona un responsable.')
    if (!editingId && !file) return setError('Adjunta el documento de régimen fiscal.')
    const data = { ...form, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() }
    setSaving(true)
    setError('')
    try {
      if (file) await saveClientFile(editingId, data, file)
      else if (editingId) await clientsService.update(editingId, { ...data, updatedAt: Date.now() })

      resetForm()
    } catch (err) { setError(err instanceof Error && !('code' in err) ? err.message : 'No se pudo guardar. Comprueba la conexión y los permisos del archivo fiscal.') }
    finally { setSaving(false) }
  }

  const handleEdit = (c: Client) => {
    setError('')
    setFile(null)
    setForm({ responsibleUserId: c.responsibleUserId || '', name: c.name, type: c.type, email: c.email, phone: c.phone })
    setEditingId(c.id)
    setShowForm(true)
  }

  const visible = clients
    .filter((c) => statusFilter === 'ALL' || c.status === statusFilter)
    .filter((c) => typeFilter === 'ALL' || c.type === typeFilter)
    .filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))

  return (
    <div className="clients-page-slate slate-full-page">
      <div className="cl-container">
        <div className="cl-header">
          <div>
            <div className="cl-title-row">
              <h1 className="cl-title">Clientes</h1>
              <span className="cl-expected-badge">
                {clients.length} / ~120 esperados
              </span>
            </div>
            <p className="cl-subtitle">Cartera del despacho · horas y tareas por cliente</p>
          </div>
        </div>

        <div className="cl-toolbar-card">
          <select
            className="cl-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ClientStatus)}
          >
            <option value="ALL">Estatus: Todos</option>
            <option value="ACTIVE">Estatus: Activos</option>
            <option value="PAUSED">Estatus: Pausa</option>
            <option value="INACTIVE">Estatus: Inactivos</option>
          </select>

          <select
            className="cl-select"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | ClientType)}
          >
            <option value="ALL">Tipo: Todos</option>
            <option value="PHYSICAL_PERSON">Persona física</option>
            <option value="LEGAL_ENTITY">Persona moral</option>
          </select>

          <div className="cl-search-wrapper">
            <svg className="cl-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              className="cl-input cl-search-input"
              placeholder="Buscar cliente…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {canEdit && (
            <button
              type="button"
              className={showForm ? 'cl-btn-ghost push-right' : 'cl-btn-primary push-right'}
              onClick={() => (showForm ? resetForm() : setShowForm(true))}
            >
              {showForm ? 'Cancelar' : '+ Nuevo cliente'}
            </button>
          )}
        </div>

        {showForm && canEdit && (
          <form className={'cl-form-card' + (editingId ? ' is-editing' : '')} onSubmit={handleSubmit}>
            <span className="cl-form-header-label">
              {editingId ? 'Editando cliente' : 'Nuevo cliente'}
            </span>

            <div className="cl-form-grid">
              <label className="cl-field span-2">
                <span className="cl-label">Nombre o razón social *</span>
                <input
                  className="cl-input"
                  placeholder="Nombre o razón social"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>

              <label className="cl-field">
                <span className="cl-label">Tipo de contribuyente</span>
                <select
                  className="cl-select"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as ClientType })}
                >
                  {Object.entries(TYPE_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>

              <label className="cl-field">
                <span className="cl-label">Responsable *</span>
                <select
                  className="cl-select"
                  required
                  value={form.responsibleUserId}
                  onChange={e => setForm({ ...form, responsibleUserId: e.target.value })}
                >
                  <option value="">Selecciona un responsable</option>
                  {users
                    .filter(u => u.active || u.id === form.responsibleUserId)
                    .map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                </select>
              </label>

              <label className="cl-field">
                <span className="cl-label">Correo electrónico</span>
                <input
                  className="cl-input"
                  placeholder="Correo"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>

              <label className="cl-field">
                <span className="cl-label">Teléfono</span>
                <input
                  className="cl-input"
                  placeholder="Teléfono"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </label>

              <label className="cl-field">
                <span className="cl-label">
                  Documento de régimen fiscal (PDF o Excel, máx. 900 KiB) {!editingId && '*'}
                </span>
                <input
                  key={editingId || 'nuevo'}
                  className="cl-file-input"
                  type="file"
                  accept=".pdf,.xls,.xlsx"
                  required={!editingId}
                  onChange={e => setFile(e.target.files?.[0] || null)}
                />
              </label>

              <div className="cl-form-actions">
                <button className="cl-btn-primary" style={{ flex: 1 }} disabled={saving} type="submit">
                  {saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Crear cliente'}
                </button>
                <button className="cl-btn-ghost" type="button" onClick={resetForm}>
                  Cancelar
                </button>
              </div>
            </div>
          </form>
        )}

        {error && <p role="alert" className="cl-alert-error">{error}</p>}

        {loading ? (
          <p className="cl-loading">Cargando…</p>
        ) : (
          <div className="cl-table-card">
            <table className="cl-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Contacto</th>
                  <th>Responsable</th>
                  <th>Última modificación</th>
                  <th className="num">Tareas activas</th>
                  <th className="num">Horas (mes)</th>
                  <th>Estatus</th>
                  <th style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={8} className="cl-empty-row">
                      No hay clientes con estos filtros.
                    </td>
                  </tr>
                )}
                {visible.map((c) => {
                  const st = stats.get(c.id)
                  return (
                    <tr key={c.id}>
                      <td>
                        <span className="cl-client-name">{c.name}</span>
                        <small className="cl-client-sub">{TYPE_LABEL[c.type]}</small>
                        {canEdit && c.taxRegime && (
                          <span className="cl-regime-tag">{c.taxRegime}</span>
                        )}
                        {canEdit && c.hasFiscalFile && (
                          <div>
                            <button
                              type="button"
                              className="cl-fiscal-btn"
                              onClick={() =>
                                downloadFiscalFile(c.id).catch(() =>
                                  setError('No se pudo descargar el documento fiscal.')
                                )
                              }
                            >
                              Descargar documento fiscal
                            </button>
                          </div>
                        )}
                      </td>

                      <td data-label="Contacto">
                        <div>
                          <span className="cl-contact-email">{c.email || '—'}</span>
                          {c.phone && <small className="cl-contact-phone">{c.phone}</small>}
                        </div>
                      </td>

                      <td data-label="Responsable">
                        <span className="cl-muted-text">
                          {users.find(u => u.id === c.responsibleUserId)?.name || c.responsibleUserId || 'Sin asignar'}
                        </span>
                      </td>

                      <td data-label="Última modificación">
                        <span className="cl-muted-text">
                          {c.updatedAt ? new Date(c.updatedAt).toLocaleString('es-MX') : 'Sin fecha registrada'}
                        </span>
                      </td>

                      <td className="num" data-label="Tareas activas">
                        {st?.tasks ?? 0}
                      </td>

                      <td className="num" data-label="Horas (mes)">
                        {formatHours(st?.seconds ?? 0)}
                      </td>

                      <td data-label="Estatus">
                        {canEdit ? (
                          <select
                            className={'cl-status-select ' + STATUS_PILL[c.status]}
                            value={c.status}
                            onChange={(e) =>
                              clientsService
                                .update(c.id, { status: e.target.value as ClientStatus, updatedAt: Date.now() })
                                .catch(() => setError('No se pudo cambiar el estatus.'))
                            }
                          >
                            {Object.entries(STATUS_LABEL).map(([k, v]) => (
                              <option key={k} value={k}>{v}</option>
                            ))}
                          </select>
                        ) : (
                          <span className={'cl-status-pill ' + STATUS_PILL[c.status]}>
                            {STATUS_LABEL[c.status]}
                          </span>
                        )}
                      </td>

                      <td>
                        <div className="cl-row-actions">
                          <Link className="cl-link-btn" to={`../expedientes/${c.id}`}>
                            Expediente
                          </Link>
                          {canEdit && (
                            <button
                              type="button"
                              className="cl-edit-btn"
                              onClick={() => handleEdit(c)}
                            >
                              Editar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}