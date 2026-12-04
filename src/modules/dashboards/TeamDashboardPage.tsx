import React, { useEffect, useMemo, useState } from 'react'
import { tasksService } from '../tasks/tasksService'
import { isOverdue } from '../tasks/TasksPage'
import { timeEntriesService, startOfWeek } from '../timeTracker/timeTrackerService'
import { useUsers } from '../users/useUsers'
import { Link } from 'react-router-dom'
import { useAuth, homeRouteForRole } from '../../hooks/useAuth'
import { formatHours } from '../../services/billing'
import { currentMonthValue, initials, monthOptions, monthRange } from '../../services/period'
import { Task, TimeEntry } from '../../models'
import { buildTeamStats, WEEKLY_TARGET_HOURS } from './teamStats'
import './TeamDashboardPage.css'

// HU-43: dashboard del equipo para el Supervisor (también disponible para Admin).
// Muestra, por colaborador, las horas de la semana (contra la meta de 40 h),
// las horas del periodo y el estado de sus tareas.
export default function TeamDashboardPage() {
  const { profile } = useAuth()
  const users = useUsers()
  const [tasks, setTasks] = useState<Task[]>([])
  const [entries, setEntries] = useState<TimeEntry[]>([])
  const [period, setPeriod] = useState(currentMonthValue())
  const [onlyProblems, setOnlyProblems] = useState(false)

  useEffect(() => {
    const u1 = tasksService.subscribe(setTasks)
    const u2 = timeEntriesService.subscribe(setEntries)
    return () => { u1(); u2() }
  }, [])

  // El equipo son los colaboradores activos (rol Operador).
  const members = useMemo(() => users.filter((u) => u.role === 'OPERATOR' && u.active), [users])

  const stats = useMemo(
    () => buildTeamStats(members, tasks, entries, startOfWeek(), monthRange(period), isOverdue),
    [members, tasks, entries, period]
  )

  if (!profile) return null
  const base = homeRouteForRole(profile.role)

  const rows = stats
    .filter((s) => !onlyProblems || s.overdueTasks > 0 || s.weekSeconds < (WEEKLY_TARGET_HOURS * 3600) * 0.5)
    .sort((a, b) => b.weekSeconds - a.weekSeconds)

  const totalWeek = stats.reduce((s, r) => s + r.weekSeconds, 0)
  const totalMonth = stats.reduce((s, r) => s + r.monthSeconds, 0)
  const totalActive = stats.reduce((s, r) => s + r.activeTasks, 0)
  const totalOverdue = stats.reduce((s, r) => s + r.overdueTasks, 0)
  const workingNow = stats.filter((s) => s.runningNow).length

  return (
    <div className="team-dashboard-slate slate-full-page">
      <div className="td-container">
        <div className="td-header">
          <div>
            <h1 className="td-title">Dashboard del equipo</h1>
            <p className="td-subtitle">Horas y avance de {members.length} colaboradores activos</p>
          </div>
          {workingNow > 0 && (
            <span className="td-live-badge">
              <span className="td-live-dot" />
              {workingNow} {workingNow === 1 ? 'en curso' : 'en curso'}
            </span>
          )}
        </div>

        <div className="td-toolbar-card">
          <select className="td-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {monthOptions().map((m) => (
              <option key={m.value} value={m.value}>Periodo: {m.label}</option>
            ))}
          </select>
          <label className="td-check-label">
            <input
              type="checkbox"
              checked={onlyProblems}
              onChange={(e) => setOnlyProblems(e.target.checked)}
            />
            <span>Solo con pendientes de atención</span>
          </label>
        </div>

        <div className="td-stats-grid">
          <div className="td-stat-card">
            <span className="td-stat-label">Horas esta semana</span>
            <span className="td-stat-value">{formatHours(totalWeek)}</span>
            <span className="td-stat-sub">meta del equipo: {members.length * WEEKLY_TARGET_HOURS} h</span>
          </div>
          <div className="td-stat-card">
            <span className="td-stat-label">Horas del periodo</span>
            <span className="td-stat-value">{formatHours(totalMonth)}</span>
            <span className="td-stat-sub">{workingNow} {workingNow === 1 ? 'persona' : 'personas'} con cronómetro activo</span>
          </div>
          <div className="td-stat-card">
            <span className="td-stat-label">Tareas activas</span>
            <span className="td-stat-value">{totalActive}</span>
            <span className="td-stat-sub">asignadas al equipo</span>
          </div>
          <div className={'td-stat-card' + (totalOverdue > 0 ? ' is-danger' : '')}>
            <span className="td-stat-label">Tareas vencidas</span>
            <span className="td-stat-value">{totalOverdue}</span>
            <span className="td-stat-sub">requieren atención</span>
          </div>
        </div>

        <div className="td-panel">
          <div className="td-panel-head">
            <h2 className="td-panel-title">Colaboradores</h2>
            <span className="td-meta-badge">semana actual vs. meta de {WEEKLY_TARGET_HOURS} h</span>
          </div>

          {rows.length === 0 ? (
            <p className="td-empty-state">No hay colaboradores que mostrar.</p>
          ) : (
            <div className="td-table-scroll">
              <table className="td-table">
                <thead>
                  <tr>
                    <th>Colaborador</th>
                    <th style={{ width: '24%' }}>Semana</th>
                    <th className="num">Periodo</th>
                    <th className="num">Activas</th>
                    <th className="num">Vencidas</th>
                    <th className="num">Completadas</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const pct = Math.min(100, (r.weekSeconds / (WEEKLY_TARGET_HOURS * 3600)) * 100)
                    return (
                      <tr key={r.user.id}>
                        <td>
                          <div className="td-member-cell">
                            <div className="td-avatar">{initials(r.user.name)}</div>
                            <div>
                              <Link className="td-member-link" to={`${base}/team/${r.user.id}`}>
                                {r.user.name}
                              </Link>
                              {r.runningNow && (
                                <span className="td-running-tag">● en curso</span>
                              )}
                              <small className="td-member-role">{r.user.position ?? 'Colaborador'}</small>
                            </div>
                          </div>
                        </td>
                        <td data-label="Semana">
                          <div className="td-progress-wrap">
                            <div className="td-bar-track">
                              <div className="td-bar-fill" style={{ width: `${pct}%` }} />
                            </div>
                            <small className="td-progress-text">
                              {formatHours(r.weekSeconds)} / {WEEKLY_TARGET_HOURS} h
                            </small>
                          </div>
                        </td>
                        <td className="num" data-label="Periodo">
                          {formatHours(r.monthSeconds)}
                        </td>
                        <td className="num" data-label="Activas">
                          {r.activeTasks}
                        </td>
                        <td className="num" data-label="Vencidas">
                          {r.overdueTasks > 0 ? (
                            <span className="td-overdue-pill">{r.overdueTasks}</span>
                          ) : (
                            r.overdueTasks
                          )}
                        </td>
                        <td className="num" data-label="Completadas">
                          {r.completedInPeriod}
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
    </div>
  )
}