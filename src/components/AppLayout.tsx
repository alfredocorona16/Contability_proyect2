import React, { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  where,
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from 'firebase/firestore'
import { useAuth, homeRouteForRole } from '../hooks/useAuth'
import { notificationsService } from '../modules/notifications/notificationsService'
import { checkMyDeadlines } from '../modules/notifications/deadlineAlerts'
import { initials } from '../services/period'
import { can } from '../services/permissions'
import SessionTimer from '../modules/timeTracker/SessionTimer'
import { Role } from '../models'
import PanelUser from '../modules/panel_user/PanelUser'
import './AppLayout.css'

interface NavItem {
  label: string
  to: string
  section?: string
}

const nav = (
  base: string,
  extra: NavItem[] = [],
  withClients = true,
  includeTeamPanel = true
): NavItem[] => [
  { label: 'Dashboard', to: base },
  ...(withClients
    ? [{ label: 'Dashboard del equipo', to: `${base}/team` }]
    : []),
  { label: 'Tareas', to: `${base}/tasks` },
  { label: 'Tablero Kanban', to: `${base}/kanban` },
  { label: 'Registro de tiempos', to: `${base}/time-tracker` },
  { label: 'Rutas de campo', to: `${base}/field-routes` },
  ...(includeTeamPanel
    ? [
        {
          label: 'Administradores y colaboradores',
          to: `${base}/activities`
        }
      ]
    : []),
  { label: 'Sugerencias de horas', to: `${base}/suggestions` },
  ...(withClients
    ? [
        { label: 'Clientes', to: `${base}/clients` },
        { label: 'Proyectos', to: `${base}/projects` }
      ]
    : []),
  { label: 'Obligaciones fiscales', to: `${base}/obligations` },
  { label: 'Calendario fiscal', to: `${base}/calendar` },
  ...(withClients
    ? [{ label: 'Reportes', to: `${base}/reports` }]
    : []),
  { label: 'Notificaciones', to: `${base}/notifications` },
  ...extra,
  { label: 'Mi perfil', to: `${base}/panel-user` }
]

const buildManagementNav = (base: string): NavItem[] =>
  nav(
    base,
    [
      {
        label: 'Asignación de equipo',
        to: `${base}/activities`,
        section: 'Administración'
      },
      {
        label: 'Usuarios',
        to: `${base}/users`,
        section: 'Administración'
      },
      {
        label: 'Aplicaciones',
        to: `${base}/tracked-apps`,
        section: 'Administración'
      },
      {
        label: 'Tarifas por cliente',
        to: `${base}/rates`,
        section: 'Administración'
      },
      {
        label: 'Costo por hora',
        to: `${base}/costs`,
        section: 'Administración'
      }
    ],
    true,
    true
  )

const ADMIN_NAV = buildManagementNav('/admin')
const SUPERVISOR_NAV = buildManagementNav('/supervisor')

const NAV_BY_ROLE: Partial<Record<Role | 'SUPERVISOR', NavItem[]>> = {
  SUPERUSER: ADMIN_NAV,
  SUPERVISOR: SUPERVISOR_NAV,
  ADMIN: ADMIN_NAV,
  OPERATOR: nav('/operator', [], false, false)
}

const ROLE_LABEL: Partial<Record<Role | 'SUPERVISOR', string>> = {
  SUPERUSER: 'Superusuario',
  SUPERVISOR: 'Supervisor',
  ADMIN: 'Administrador',
  OPERATOR: 'Operador / Colaborador'
}

function hideBrokenLogo(
  e: React.SyntheticEvent<HTMLImageElement>
) {
  e.currentTarget.style.display = 'none'
}

function NavIcon({ label }: { label: string }) {
  const props = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const
  }

  switch (label) {
    case 'Dashboard':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
        </svg>
      )
    case 'Dashboard del equipo':
      return (
        <svg {...props}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      )
    case 'Tareas':
      return (
        <svg {...props}>
          <polyline points="9 11 12 14 22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      )
    case 'Tablero Kanban':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="9" y1="3" x2="9" y2="21" />
          <line x1="15" y1="3" x2="15" y2="21" />
        </svg>
      )
    case 'Registro de tiempos':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      )
    case 'Rutas de campo':
      return (
        <svg {...props}>
          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
      )
    case 'Administradores y colaboradores':
    case 'Asignación de equipo':
    case 'Historial de actividades':
      return (
        <svg {...props}>
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      )
    case 'Sugerencias de horas':
      return (
        <svg {...props}>
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4" />
        </svg>
      )
    case 'Clientes':
      return (
        <svg {...props}>
          <rect x="2" y="7" width="20" height="14" rx="2" />
          <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </svg>
      )
    case 'Proyectos':
      return (
        <svg {...props}>
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      )
    case 'Obligaciones fiscales':
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      )
    case 'Calendario fiscal':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      )
    case 'Reportes':
      return (
        <svg {...props}>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      )
    case 'Notificaciones':
      return (
        <svg {...props}>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
      )
    case 'Usuarios':
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <line x1="19" y1="8" x2="19" y2="14" />
          <line x1="22" y1="11" x2="16" y2="11" />
        </svg>
      )
    case 'Aplicaciones':
      return (
        <svg {...props}>
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      )
    case 'Tarifas por cliente':
    case 'Costo por hora':
      return (
        <svg {...props}>
          <line x1="12" y1="1" x2="12" y2="23" />
          <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
      )
    case 'Mi perfil':
      return (
        <svg {...props}>
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      )
    default:
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="4" />
        </svg>
      )
  }
}

export default function AppLayout() {
  const { profile, logout } = useAuth()
  const navigate = useNavigate()

  const [unread, setUnread] = useState(0)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [loadingCheck, setLoadingCheck] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    if (!mobileMenuOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileMenuOpen])

  useEffect(() => {
    const checkPasswordStatus = async () => {
      if (!profile?.id) {
        setLoadingCheck(false)
        return
      }

      setLoadingCheck(true)

      try {
        const db = getFirestore()
        const userDocRef = doc(db, 'users', profile.id)
        const userSnap = await getDoc(userDocRef)

        if (userSnap.exists()) {
          setMustChangePassword(
            userSnap.data().mustChangePassword === true
          )
        }
      } catch (err) {
        console.error(
          'Error al verificar el estado de la contraseña:',
          err
        )
      } finally {
        setLoadingCheck(false)
      }
    }

    void checkPasswordStatus()
  }, [profile?.id])

  const normalizedRole = String(profile?.role || '').trim().toUpperCase()
  const isSupervisor =
    normalizedRole === 'SUPERVISOR' || normalizedRole === 'SUPERUSER'
  const showSessionTimer =
    normalizedRole === 'OPERATOR' || normalizedRole === 'ADMIN'
  const isSessionReady = Boolean(
    profile?.id &&
      profile?.active &&
      !loadingCheck &&
      !mustChangePassword &&
      !isSupervisor
  )

  useEffect(() => {
    if (!isSessionReady || !profile?.id) {
      setUnread(0)
      return
    }

    return notificationsService.subscribe(
      (items) => setUnread(items.filter((n) => !n.read).length),
      [where('userId', '==', profile.id)]
    )
  }, [isSessionReady, profile?.id])

  useEffect(() => {
    if (!profile?.id || loadingCheck) return

    const db = getFirestore()
    const userDocRef = doc(db, 'users', profile.id)

    void setDoc(
      userDocRef,
      {
        agentActive: isSupervisor ? false : isSessionReady,
        agentUpdatedAt: serverTimestamp()
      },
      { merge: true }
    ).catch((err) => {
      console.warn(
        'No se pudo actualizar el estado del agente en Firestore:',
        err
      )
    })
  }, [isSessionReady, isSupervisor, loadingCheck, profile?.id])

  useEffect(() => {
    if (!isSessionReady || !profile?.id) return

    const check = () => {
      void checkMyDeadlines(profile.id).catch((err) => {
        console.warn(
          'No se pudieron revisar los vencimientos:',
          err
        )
      })
    }

    check()

    window.addEventListener('focus', check)

    return () => {
      window.removeEventListener('focus', check)
    }
  }, [isSessionReady, profile?.id])

  if (!profile) return null

  if (loadingCheck) {
    return (
      <div
        style={{
          textAlign: 'center',
          marginTop: '50px'
        }}
      >
        Verificando seguridad de la cuenta...
      </div>
    )
  }

  if (mustChangePassword) {
    return (
      <main
        className="main-content"
        style={{
          maxWidth: '700px',
          margin: '40px auto',
          padding: '20px'
        }}
      >
        <div
          className="alert alert-error"
          style={{
            marginBottom: '20px',
            padding: '15px',
            background: '#fff3cd',
            color: '#856404',
            borderRadius: '6px'
          }}
        >
          <strong>Cambio de contraseña obligatorio:</strong>{' '}
          Esta es una cuenta nueva. Por seguridad, debes
          cambiar tu contraseña temporal para poder utilizar
          el sistema.
        </div>

        <PanelUser
          isForced={true}
          onSuccessChange={() => setMustChangePassword(false)}
        />
      </main>
    )
  }

  const base = homeRouteForRole(profile.role)
  const roleKey = normalizedRole as Role | 'SUPERVISOR'
  const items = NAV_BY_ROLE[roleKey] ?? nav(base, [], false, false)
  const roleLabel = ROLE_LABEL[roleKey] ?? profile.role
  const canCreateTask = can(profile.role, 'tasks.create')

  const handleLogout = async () => {
    try {
      const db = getFirestore()
      const userDocRef = doc(db, 'users', profile.id)
      await setDoc(
        userDocRef,
        {
          agentActive: false,
          agentUpdatedAt: serverTimestamp()
        },
        { merge: true }
      )
    } catch (err) {
      console.warn(
        'No se pudo marcar agentActive=false al cerrar sesión:',
        err
      )
    }

    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell app-shell-slate">
      {mobileMenuOpen && (
        <div
          className="sb-mobile-backdrop"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside className={`sidebar sidebar-slate ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <img
            src="/logo.png"
            alt="Logo"
            className="sidebar-logo"
            onError={hideBrokenLogo}
          />
          <span className="sidebar-brand-text">
            Proyecto Contable
          </span>
        </div>

        <nav>
          {items.map((item, i) => (
            <React.Fragment key={item.to}>
              {item.section &&
                item.section !== items[i - 1]?.section && (
                  <div className="nav-section">
                    {item.section}
                  </div>
                )}

              <NavLink
                to={item.to}
                end={item.to === base}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  'nav-item' + (isActive ? ' active' : '')
                }
              >
                <span className="nav-item-icon">
                  <NavIcon label={item.label} />
                </span>
                <span className="nav-item-label">{item.label}</span>
              </NavLink>
            </React.Fragment>
          ))}
        </nav>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <button
            type="button"
            className="sb-mobile-btn"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Abrir o cerrar menú"
          >
            {mobileMenuOpen ? '✕' : '☰'}
          </button>

          <span className="role-badge">
            {roleLabel}
          </span>

          <span className="topbar-spacer" />

          {isSupervisor && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigate(`${base}/activities`)}
            >
              Asignar colaboradores
            </button>
          )}

          {showSessionTimer && <SessionTimer active={isSessionReady} />}

          {canCreateTask && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => navigate(`${base}/tasks?new=1`)}
            >
              + Nueva tarea
            </button>
          )}

          <button
            className="bell-btn"
            onClick={() => navigate(`${base}/notifications`)}
            aria-label="Notificaciones"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.7 21a2 2 0 0 1-3.4 0" />
            </svg>

            {unread > 0 && (
              <span className="bell-badge">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>

          <div
            className="avatar"
            title={profile.name}
          >
            {initials(profile.name)}
          </div>

          <span className="user-name">
            {profile.name}
          </span>

          <button
            className="logout-btn"
            onClick={handleLogout}
          >
            Salir
          </button>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}