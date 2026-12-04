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
        'ed-min-kpi' +
        (accent ? ' is-accent' : '') +
        (danger ? ' is-danger' : '')
      }
      style={{ animationDelay: `${delay}ms` }}
    >
      <span className="ed-min-kpi-label">{label}</span>
      <span className="ed-min-kpi-value">{value}</span>
      {sub && <span className="ed-min-kpi-sub">{sub}</span>}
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
    <div className="ed-min-wrapper">
      <style>{`
        @keyframes edMinFade {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .ed-min-wrapper {
          background: #0f172a;
          min-height: calc(100vh - 64px);
          padding: 2.25rem 2.5rem;
          color: #f8fafc;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          border-radius: 16px;
        }

        /* Cabecera limpia */
        .ed-min-header {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-end;
          justify-content: space-between;
          gap: 1.25rem;
          padding-bottom: 1.5rem;
          margin-bottom: 1.75rem;
          border-bottom: 1px solid rgba(255, 255, 255, 0.07);
          animation: edMinFade 0.4s ease both;
        }

        .ed-min-title {
          font-size: 1.65rem;
          font-weight: 600;
          color: #ffffff;
          margin: 0 0 0.25rem 0;
          letter-spacing: -0.025em;
        }

        .ed-min-subtitle {
          font-size: 0.88rem;
          color: #64748b;
          margin: 0;
        }

        .ed-min-controls {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0.6rem;
        }

        .ed-min-select {
          background: transparent;
          border: 1px solid #1e293b;
          color: #cbd5e1;
          padding: 0.5rem 0.85rem;
          border-radius: 9px;
          font-size: 0.84rem;
          outline: none;
          cursor: pointer;
          transition: border-color 0.2s ease, color 0.2s ease, background 0.2s ease;
        }

        .ed-min-select:hover {
          border-color: #334155;
          background: #1e293b;
          color: #ffffff;
        }

        .ed-min-select:focus {
          border-color: #38bdf8;
          color: #ffffff;
        }

        .ed-min-select option {
          background: #0f172a;
          color: #f8fafc;
        }

        .ed-min-pdf-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.45rem;
          padding: 0.52rem 0.95rem;
          background: #1e293b;
          color: #38bdf8;
          border: 1px solid rgba(56, 189, 248, 0.25);
          border-radius: 9px;
          font-size: 0.84rem;
          font-weight: 500;
          cursor: pointer;
          transition: background 0.2s ease, border-color 0.2s ease, transform 0.15s ease;
        }

        .ed-min-pdf-btn:hover {
          background: rgba(56, 189, 248, 0.12);
          border-color: #38bdf8;
          transform: translateY(-1px);
        }

        /* Fila de métricas minimalistas con la misma animación de Obligaciones próximas */
        .ed-min-kpi-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
          gap: 1rem;
          margin-bottom: 2.25rem;
        }

        .ed-min-kpi {
          background: rgba(30, 41, 59, 0.45);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 14px;
          padding: 1.35rem 1.45rem;
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
          animation: edMinFade 0.45s ease both;
          transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease, padding-left 0.18s ease;
        }

        .ed-min-kpi:hover {
          background: rgba(30, 41, 59, 0.65);
          border-color: rgba(56, 189, 248, 0.25);
          transform: translateX(4px);
          padding-left: 1.6rem;
        }

        .ed-min-kpi.is-accent {
          border-color: rgba(56, 189, 248, 0.28);
        }

        .ed-min-kpi.is-danger {
          border-color: rgba(239, 68, 68, 0.28);
        }

        .ed-min-kpi.is-danger:hover {
          border-color: rgba(239, 68, 68, 0.45);
        }

        .ed-min-kpi-label {
          font-size: 0.78rem;
          font-weight: 500;
          color: #94a3b8;
        }

        .ed-min-kpi-value {
          font-size: 2.1rem;
          font-weight: 600;
          color: #ffffff;
          letter-spacing: -0.03em;
          line-height: 1.15;
        }

        .ed-min-kpi.is-accent .ed-min-kpi-value {
          color: #38bdf8;
        }

        .ed-min-kpi.is-danger .ed-min-kpi-value {
          color: #fca5a5;
        }

        .ed-min-kpi-sub {
          font-size: 0.78rem;
          color: #64748b;
        }

        /* Sección de Obligaciones en lista limpia */
        .ed-min-section {
          animation: edMinFade 0.5s ease both;
          animation-delay: 220ms;
        }

        .ed-min-section-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 1rem;
        }

        .ed-min-section-title {
          font-size: 0.95rem;
          font-weight: 600;
          color: #cbd5e1;
          margin: 0;
        }

        .ed-min-section-count {
          font-size: 0.78rem;
          color: #64748b;
        }

        .ed-min-empty {
          font-size: 0.86rem;
          color: #64748b;
          padding: 1.5rem 0;
          margin: 0;
        }

        .ed-min-list {
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 14px;
          background: rgba(30, 41, 59, 0.3);
          overflow: hidden;
        }

        .ed-min-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          padding: 0.95rem 1.25rem;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          transition: background 0.18s ease, padding-left 0.18s ease;
        }

        .ed-min-row:last-child {
          border-bottom: none;
        }

        .ed-min-row:hover {
          background: rgba(30, 41, 59, 0.65);
          padding-left: 1.45rem;
        }

        .ed-min-row-left {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          min-width: 0;
        }

        .ed-min-row-name {
          font-size: 0.9rem;
          font-weight: 500;
          color: #f8fafc;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .ed-min-row-right {
          display: flex;
          align-items: center;
          gap: 1.5rem;
          flex-shrink: 0;
        }

        .ed-min-row-client {
          font-size: 0.82rem;
          color: #64748b;
        }

        .ed-min-row-date {
          font-size: 0.82rem;
          font-variant-numeric: tabular-nums;
          color: #94a3b8;
        }

        @media (max-width: 720px) {
          .ed-min-wrapper {
            padding: 1.5rem 1.15rem;
          }
          .ed-min-row-client {
            display: none;
          }
        }

        @media print {
          .ed-min-wrapper {
            background: #ffffff !important;
            color: #0f172a !important;
            padding: 0 !important;
          }
          .no-print {
            display: none !important;
          }
          .ed-min-kpi, .ed-min-list {
            background: #ffffff !important;
            border: 1px solid #cbd5e1 !important;
            animation: none !important;
          }
          .ed-min-title, .ed-min-kpi-value, .ed-min-row-name {
            color: #0f172a !important;
          }
        }
      `}</style>

      {/* Cabecera y filtros */}
      <div className="ed-min-header">
        <div>
          <h1 className="ed-min-title">{isOperator ? 'Mi panel' : 'Panel de control'}</h1>
          <p className="ed-min-subtitle">Hola, {profile.name}</p>
        </div>

        <div className="ed-min-controls no-print">
          <select className="ed-min-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {monthOptions().map((m) => (
              <option key={m.value} value={m.value}>Periodo: {m.label}</option>
            ))}
          </select>
          {!isOperator && (
            <select className="ed-min-select" value={employee} onChange={(e) => setEmployee(e.target.value)}>
              <option value="">Empleado: Todos</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          )}
          <select className="ed-min-select" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Cliente: Todos</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <button className="ed-min-pdf-btn" onClick={() => window.print()}>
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
      <div className="ed-min-kpi-grid">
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

      {/* Lista minimalista de obligaciones próximas */}
      <div className="ed-min-section">
        <div className="ed-min-section-head">
          <h2 className="ed-min-section-title">Obligaciones próximas</h2>
          <span className="ed-min-section-count">{upcoming.length} pendientes</span>
        </div>

        {upcoming.length === 0 ? (
          <p className="ed-min-empty">Sin obligaciones próximas.</p>
        ) : (
          <div className="ed-min-list">
            {upcoming.map((o) => (
              <div className="ed-min-row" key={o.id}>
                <div className="ed-min-row-left">
                  <span className={'semaphore ' + obligationSemaphore(o.dueDate, o.status)} />
                  <span className="ed-min-row-name">{o.name}</span>
                </div>
                <div className="ed-min-row-right">
                  <span className="ed-min-row-client">
                    {clients.find((c) => c.id === o.clientId)?.name ?? '—'}
                  </span>
                  <span className="ed-min-row-date">{o.dueDate}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}