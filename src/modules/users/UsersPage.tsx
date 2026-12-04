import React, { useEffect, useMemo, useState } from 'react'
import { sendPasswordResetEmail } from 'firebase/auth'
import { auth } from '../../firebase/config'
import { createUserWithPassword, authErrorMessage } from '../../firebase/createAuthAccount'
import { usersService } from './usersService'
import { useAuth } from '../../hooks/useAuth'
import { ROLE_LABEL, ROLE_SUMMARY, assignableRoles, canManageUser } from '../../services/permissions'
import { AppUser, Role } from '../../models'
import './UsersPage.css'

const emptyForm = { name: '', email: '', phone: '', position: '', role: 'OPERATOR' as Role, password: '', confirm: '' }

// Contraseña aleatoria sin caracteres ambiguos (0/O, 1/l/I).
function generatePassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint32Array(length))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

export default function UsersPage() {
  const { profile } = useAuth()
  const [users, setUsers] = useState<AppUser[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'ALL' | Role>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL')

  useEffect(() => {
    return usersService.subscribe((items) => { setUsers(items); setLoading(false) })
  }, [])

  const roles = assignableRoles(profile?.role)
  const editingSelf = editingId === profile?.id
  const set = (patch: Partial<typeof emptyForm>) => setForm((f) => ({ ...f, ...patch }))

  const openCreate = () => {
    setForm({ ...emptyForm, role: roles.includes('OPERATOR') ? 'OPERATOR' : roles[0] })
    setEditingId(null); setError(null); setNotice(null); setShowPassword(false); setShowForm(true)
  }

  const openEdit = (u: AppUser) => {
    setForm({ name: u.name, email: u.email, phone: u.phone ?? '', position: u.position ?? '', role: u.role, password: '', confirm: '' })
    setEditingId(u.id); setError(null); setNotice(null); setShowForm(true)
  }

  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(emptyForm); setError(null) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null); setNotice(null)
    const name = form.name.trim()
    const email = form.email.trim().toLowerCase()
    if (!name) return setError('El nombre es obligatorio.')

    setBusy(true)
    try {
      if (editingId) {
        await usersService.update(editingId, { name, phone: form.phone.trim(), position: form.position.trim(), ...(editingSelf ? {} : { role: form.role }) })
        setNotice('Cambios guardados.')
        closeForm()
        return
      }

      // --- Alta de usuario nuevo ---
      if (!email) return setError('El correo es obligatorio.')
      if (users.some((u) => u.email.toLowerCase() === email)) return setError('Ya existe un usuario con ese correo.')
      if (form.password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.')
      if (form.password !== form.confirm) return setError('Las contraseñas no coinciden.')

      await createUserWithPassword(
        { name, email, phone: form.phone.trim(), position: form.position.trim(), role: form.role, active: true, createdAt: Date.now(), mustChangePassword: true },
        form.password
      )
      setNotice(`Usuario creado. ${name} ya puede iniciar sesión con ${email} y la contraseña que le asignaste.`)
      closeForm()
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = (u: AppUser) => usersService.update(u.id, { active: !u.active })

  const resetPassword = async (u: AppUser) => {
    setError(null); setNotice(null)
    try {
      await sendPasswordResetEmail(auth, u.email)
      setNotice(`Se envió un correo a ${u.email} para restablecer su contraseña.`)
    } catch (err) {
      setError(authErrorMessage(err))
    }
  }

  const visible = useMemo(() => users
    .filter((u) => roleFilter === 'ALL' || u.role === roleFilter)
    .filter((u) => statusFilter === 'ALL' || (statusFilter === 'ACTIVE') === u.active)
    .filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(search.toLowerCase())),
  [users, roleFilter, statusFilter, search])

  const summary = ROLE_SUMMARY[form.role]

  return (
    <div className="users-page-slate slate-full-page">
      <div className="up-container">
        <div className="up-header">
          <div>
            <h1 className="up-title">Usuarios</h1>
            <p className="up-subtitle">Da de alta a tu equipo y define qué puede ver y hacer cada rol</p>
          </div>
          <span className="up-badge-count">
            {visible.length} de {users.length} {users.length === 1 ? 'usuario' : 'usuarios'}
          </span>
        </div>

        {notice && <div className="up-alert-success">{notice}</div>}
        {error && !showForm && <div className="up-alert-error">{error}</div>}

        <div className="up-toolbar-card">
          <div className="up-search-wrapper">
            <svg className="up-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              className="up-input up-search-input"
              placeholder="Buscar por nombre o correo…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="up-select"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'ALL' | Role)}
          >
            <option value="ALL">Rol: Todos</option>
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
              <option key={r} value={r}>{ROLE_LABEL[r]}</option>
            ))}
          </select>

          <select
            className="up-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
          >
            <option value="ALL">Estado: Todos</option>
            <option value="ACTIVE">Activos</option>
            <option value="INACTIVE">Inactivos</option>
          </select>

          <button
            type="button"
            className={showForm ? 'up-btn-ghost push-right' : 'up-btn-primary push-right'}
            onClick={() => (showForm ? closeForm() : openCreate())}
          >
            {showForm ? 'Cancelar' : '+ Nuevo usuario'}
          </button>
        </div>

        {showForm && (
          <form className="up-form-card" onSubmit={handleSubmit}>
            <h2 className="up-form-title">{editingId ? 'Editar usuario' : 'Nuevo usuario'}</h2>
            <div className="up-form-grid">
              <label className="up-field">
                <span className="up-label">Nombre completo *</span>
                <input
                  className="up-input"
                  value={form.name}
                  onChange={(e) => set({ name: e.target.value })}
                  required
                />
              </label>

              <label className="up-field">
                <span className="up-label">Correo electrónico * {editingId && '(es su usuario de acceso)'}</span>
                <input
                  className="up-input"
                  type="email"
                  value={form.email}
                  onChange={(e) => set({ email: e.target.value })}
                  disabled={!!editingId}
                  required
                />
              </label>

              <label className="up-field">
                <span className="up-label">Teléfono</span>
                <input
                  className="up-input"
                  value={form.phone}
                  onChange={(e) => set({ phone: e.target.value })}
                />
              </label>

              <label className="up-field">
                <span className="up-label">Puesto</span>
                <input
                  className="up-input"
                  value={form.position}
                  onChange={(e) => set({ position: e.target.value })}
                  placeholder="Ej. Contador Senior"
                />
              </label>

              <label className="up-field">
                <span className="up-label">Rol *</span>
                <select
                  className="up-select"
                  value={form.role}
                  onChange={(e) => set({ role: e.target.value as Role })}
                  disabled={editingSelf}
                >
                  {roles.map((r) => (
                    <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                  ))}
                </select>
              </label>
            </div>

            {!editingId && (
              <div className="up-form-grid" style={{ marginTop: '1rem' }}>
                <label className="up-field">
                  <span className="up-label">Contraseña * (mínimo 8 caracteres)</span>
                  <input
                    className="up-input"
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => set({ password: e.target.value })}
                    autoComplete="new-password"
                    required
                  />
                </label>

                <label className="up-field">
                  <span className="up-label">Confirmar contraseña *</span>
                  <input
                    className="up-input"
                    type={showPassword ? 'text' : 'password'}
                    value={form.confirm}
                    onChange={(e) => set({ confirm: e.target.value })}
                    autoComplete="new-password"
                    required
                  />
                </label>

                <div className="up-password-tools">
                  <button
                    type="button"
                    className="up-btn-ghost up-btn-sm"
                    onClick={() => {
                      const p = generatePassword()
                      set({ password: p, confirm: p })
                      setShowPassword(true)
                    }}
                  >
                    Generar contraseña
                  </button>
                  <button
                    type="button"
                    className="up-btn-ghost up-btn-sm"
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
              </div>
            )}

            <div className="up-role-preview">
              <strong>Qué podrá hacer un {ROLE_LABEL[form.role]}</strong>
              <ul className="up-perm-list">
                {summary.can.map((t) => <li key={t} className="up-perm-yes">{t}</li>)}
                {summary.cannot.map((t) => <li key={t} className="up-perm-no">{t}</li>)}
              </ul>
            </div>

            {error && <div className="up-alert-error" style={{ marginTop: '1rem', marginBottom: 0 }}>{error}</div>}

            <div className="up-form-actions">
              <button className="up-btn-primary" type="submit" disabled={busy}>
                {busy ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Crear usuario'}
              </button>
              <button className="up-btn-ghost" type="button" onClick={closeForm}>
                Cancelar
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p className="up-loading">Cargando…</p>
        ) : (
          <div className="up-table-card">
            <table className="up-table">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Correo</th>
                  <th>Teléfono</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={6} className="up-empty-row">
                      No hay usuarios con estos filtros.
                    </td>
                  </tr>
                )}
                {visible.map((u) => {
                  const manageable = canManageUser(profile?.role, u.role)
                  const isSelf = u.id === profile?.id
                  const initial = u.name?.trim()?.charAt(0)?.toUpperCase() || 'U'
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="up-user-cell">
                          <span className="up-user-avatar">{initial}</span>
                          <div>
                            <span className="up-user-name">{u.name}</span>
                            {isSelf && <span className="up-self-tag">(tú)</span>}
                            {u.position && <small className="up-user-pos">{u.position}</small>}
                          </div>
                        </div>
                      </td>
                      <td data-label="Correo">
                        <span className="up-email-text">{u.email}</span>
                      </td>
                      <td data-label="Teléfono">
                        <span className="up-phone-text">{u.phone || '—'}</span>
                      </td>
                      <td data-label="Rol">
                        <span className="up-role-pill">{ROLE_LABEL[u.role]}</span>
                      </td>
                      <td data-label="Estado">
                        <span className={'up-status-pill ' + (u.active ? 'ok' : 'off')}>
                          <span className="up-status-dot" />
                          {u.active ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td>
                        <div className="up-row-actions">
                          {manageable && (
                            <button type="button" className="up-action-btn" onClick={() => openEdit(u)}>
                              Editar
                            </button>
                          )}
                          {manageable && !isSelf && (
                            <button
                              type="button"
                              className={'up-action-btn' + (u.active ? ' is-danger' : '')}
                              onClick={() => toggleActive(u)}
                            >
                              {u.active ? 'Desactivar' : 'Activar'}
                            </button>
                          )}
                          {manageable && (
                            <button type="button" className="up-action-btn" onClick={() => resetPassword(u)}>
                              Restablecer contraseña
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