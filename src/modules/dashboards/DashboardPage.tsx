import React, { useEffect, useMemo, useState } from 'react'
import { where } from 'firebase/firestore'
import { useAuth } from '../../hooks/useAuth'
import { tasksService } from '../tasks/tasksService'
import { isOverdue } from '../tasks/TasksPage'
import { projectsService } from '../projects/projectsService'
import { clientsService } from '../clients/clientsService'
import { obligationsService, obligationSemaphore } from '../obligations/obligationsService'
import { timeEntriesService } from '../timeTracker/timeTrackerService'
import { clientRatesService } from '../billing/ratesService'
import { useUsers } from '../users/useUsers'
import { estimatedCharge, unpricedSeconds, formatCompactMoney, formatHours } from '../../services/billing'
import { currentMonthValue, entryDate, inRange, monthOptions, monthRange } from '../../services/period'
import { Client, ClientRate, Obligation, Project, Task, TimeEntry } from '../../models'
import './DashboardPage.css'

function StatCard({
  label,
  value,
  sub,
  accent,
  danger,
  delay = 0
}: {
  label: string
  value: React.ReactNode
  sub?: string
  accent?: boolean
  danger?: boolean
  delay?: number
}) {
  return (
    <div
      className={
        'db-kpi' +
        (accent ? ' is-accent' : '') +
        (danger ? ' is-danger' : '')
      }
      style={{ animationDelay: `${delay}ms` }}
    >
      <span className="db-kpi-label">{label}</span>
      <span className="db-kpi-value">{value}</span>
      {sub && <span className="db-kpi-sub">{sub}</span>}
    </div>
  )
}

export default function DashboardPage() {
  const { profile } = useAuth()
  const users = useUsers()
  const [tasks, setTasks] = useState<Task[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [obligations, setObligations] = useState<Obligation[]>([])
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [rates, setRates] = useState<ClientRate[]>([])

  const [period, setPeriod] = useState(currentMonthValue())
  const [employee, setEmployee] = useState('')
  const [clientId, setClientId] = useState('')

  const isOperator = profile?.role === 'OPERATOR'

  useEffect(() => {
    const u1 = tasksService.subscribe(setTasks)
    const u2 = projectsService.subscribe(setProjects)
    const u3 = clientsService.subscribe(setClients)
    const u4 = obligationsService.subscribe(setObligations)
    return () => { u1(); u2(); u3(); u4() }
  }, [])

  // El Operador solo ve sus propios registros de tiempo (reglas de Firestore).
  useEffect(() => {
    if (!profile) return
    return timeEntriesService.subscribe(setEntries, isOperator ? [where('userId', '==', profile.id)] : [])
  }, [profile, isOperator])

  // Las tarifas (HU-48) las leen Supervisor/Admin; el Operador no ve cobros.
  useEffect(() => {
    if (!profile || isOperator) return
    return clientRatesService.subscribe(setRates)
  }, [profile, isOperator])

  const clientOfProject = useMemo(() => new Map(projects.map((p) => [p.id, p.clientId])), [projects])

  const pick = (offset: number) => {
    const range = monthRange(period, offset)
    return entries
      .filter((e) => e.status === 'STOPPED' && inRange(entryDate(e), range))
      .filter((e) => !clientId || e.clientId === clientId)
      .filter((e) => !employee || e.userId === employee)
  }
  const current = useMemo(() => pick(0), [entries, period, clientId, employee]) // eslint-disable-line react-hooks/exhaustive-deps
  const previous = useMemo(() => pick(-1), [entries, period, clientId, employee]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!profile) return null

  const totalSeconds = current.reduce((s, e) => s + e.duration, 0)
  const prevSeconds = previous.reduce((s, e) => s + e.duration, 0)
  const delta = prevSeconds > 0 ? Math.round(((totalSeconds - prevSeconds) / prevSeconds) * 100) : null

  const scopedTasks = tasks
    .filter((t) => !isOperator || t.assignedUserId === profile.id)
    .filter((t) => !employee || t.assignedUserId === employee)
    .filter((t) => !clientId || clientOfProject.get(t.projectId) === clientId)
  const active = scopedTasks.filter((t) => t.status !== 'COMPLETED')
  const overdue = scopedTasks.filter(isOverdue)
  const soon = active.filter((t) => {
    if (!t.dueDate || isOverdue(t)) return false
    const days = (new Date(t.dueDate + 'T23:59:59').getTime() - Date.now()) / 86400000
    return days <= 3
  })

  const unpriced = unpricedSeconds(current, rates)

  const upcoming = obligations
    .filter((o) => o.status !== 'DONE' && (!clientId || o.clientId === clientId))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 6)

  return (
    <div className="dashboard-page-slate slate-full-page">
      <div className="db-container">
        {/* Cabecera y filtros */}
        <div className="db-header">
          <div>
            <h1 className="db-title">{isOperator ? 'Mi panel' : 'Panel de control'}</h1>
            <p className="db-subtitle">Hola, {profile.name}</p>
          </div>

          <div className="db-controls no-print">
            <select className="db-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
              {monthOptions().map((m) => (
                <option key={m.value} value={m.value}>Periodo: {m.label}</option>
              ))}
            </select>
            {!isOperator && (
              <select className="db-select" value={employee} onChange={(e) => setEmployee(e.target.value)}>
                <option value="">Empleado: Todos</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            )}
            <select className="db-select" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Cliente: Todos</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button type="button" className="db-pdf-btn" onClick={() => window.print()}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Generar PDF</span>
            </button>
          </div>
        </div>

        {/* 4 métricas esenciales */}
        <div className="db-kpi-grid">
          {!isOperator && (
            <StatCard
              accent
              delay={40}
              label="Cobro estimado"
              value={formatCompactMoney(estimatedCharge(current, rates))}
              sub={unpriced > 0 ? `${formatHours(unpriced)} sin tarifa` : 'Tarifa vigente'}
            />
          )}
          <StatCard
            delay={90}
            label="Horas totales"
            value={formatHours(totalSeconds)}
            sub={delta === null ? 'Sin periodo previo' : `${delta >= 0 ? '+' : ''}${delta}% vs. mes anterior`}
          />
          <StatCard
            delay={140}
            label="Tareas activas"
            value={active.length}
            sub={`${soon.length} próximas a vencer`}
          />
          <StatCard
            delay={190}
            label="Tareas vencidas"
            value={overdue.length}
            sub={overdue.length > 0 ? 'Requieren atención' : 'Al corriente'}
            danger={overdue.length > 0}
          />
        </div>

        {/* Lista de obligaciones próximas */}
        <div className="db-section">
          <div className="db-panel">
            <div className="db-section-head">
              <h2 className="db-section-title">Obligaciones próximas</h2>
              <span className="db-section-count">{upcoming.length} pendientes</span>
            </div>

            {upcoming.length === 0 ? (
              <p className="db-empty">Sin obligaciones próximas.</p>
            ) : (
              <div className="db-list">
                {upcoming.map((o) => {
                  const clientLabel = clients.find((c) => c.id === o.clientId)?.name ?? '—'
                  return (
                    <div className="db-row" key={o.id}>
                      <div className="db-row-left">
                        <span className={'semaphore ' + obligationSemaphore(o.dueDate, o.status)} />
                        <div className="db-row-text">
                          <span className="db-row-name">{o.name}</span>
                          <span className="db-row-mobile-client">{clientLabel}</span>
                        </div>
                      </div>
                      <div className="db-row-right">
                        <span className="db-row-client">{clientLabel}</span>
                        <span className="db-row-date">{o.dueDate}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}