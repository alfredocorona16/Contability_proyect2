import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, CalendarDays, CheckCircle2, Clock3, Search } from 'lucide-react'
import { tasksService } from './tasksService'
import { projectsService } from '../projects/projectsService'
import { clientsService } from '../clients/clientsService'
import { useUsers } from '../users/useUsers'
import { useAuth, homeRouteForRole } from '../../hooks/useAuth'
import { Task, TaskStatus, Project, Client } from '../../models'
import { STATUS_LABEL, PRIORITY_LABEL, isOverdue } from './TasksPage'
import { buildStatusPatch } from './statusHistory'
import './KanbanPage.css'

const COLUMNS: TaskStatus[] = ['PENDING', 'IN_PROGRESS', 'COMPLETED']

export default function KanbanPage({ onlyMine = false }: { onlyMine?: boolean }) {
  const { profile } = useAuth()
  const users = useUsers()
  const [tasks, setTasks] = useState<Task[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [assignee, setAssignee] = useState('')
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const unsubTasks = tasksService.subscribe(items => {
      setTasks(items)
      setLoading(false)
    })
    const unsubProjects = projectsService.subscribe(setProjects)
    const unsubClients = clientsService.subscribe(setClients)

    return () => {
      unsubTasks()
      unsubProjects()
      unsubClients()
    }
  }, [])

  if (!profile) return null

  const base = homeRouteForRole(profile.role)
  const isOperator = profile.role === 'OPERATOR'

  const visible = tasks
    .filter(t => !onlyMine || t.assignedUserId === profile.id)
    .filter(t => !assignee || t.assignedUserId === assignee)
    .filter(t => t.title.toLowerCase().includes(search.trim().toLowerCase()))

  const projectOf = (id: string) => projects.find(p => p.id === id)
  const clientName = (id: string) =>
    clients.find(c => c.id === projectOf(id)?.clientId)?.name ?? '—'
  const userName = (id: string) =>
    users.find(u => u.id === id)?.name ?? 'Sin asignar'

  const moveTask = async (taskId: string, status: TaskStatus) => {
    if (busy) return

    const task = tasks.find(t => t.id === taskId)
    if (!task || task.status === status) return

    if (isOperator && task.assignedUserId !== profile.id) {
      setError('Solo puedes cambiar tus tareas asignadas.')
      return
    }

    setBusy(true)
    setError('')

    try {
      const patch = buildStatusPatch(task, status, profile)

      await tasksService.update(task.id, patch)
    } catch (err) {
      console.error('Error al mover tarea:', err)
      setError(
        'No se pudo actualizar la tarea. ' +
        'Verifica los permisos de Firestore.'
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="kanban-page-slate slate-full-page">
      <div className="kb-container">
        <div className="kb-header">
          <div>
            <h1 className="kb-title">Tablero Kanban</h1>
            <p className="kb-subtitle">
              Organiza y consulta el avance de las tareas del despacho.
            </p>
          </div>
          <span className="kb-count-badge">
            {visible.length} {visible.length === 1 ? 'tarea visible' : 'tareas visibles'}
          </span>
        </div>

        <div className="kb-toolbar-card">
          <div className="kb-search-wrapper">
            <Search className="kb-search-icon" size={16} />
            <input
              className="kb-input kb-search-input"
              aria-label="Buscar tareas"
              placeholder="Buscar tarea…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          {!onlyMine && (
            <select
              className="kb-select"
              aria-label="Filtrar por responsable"
              value={assignee}
              onChange={e => setAssignee(e.target.value)}
            >
              <option value="">Responsable: Todos</option>
              {users.map(u => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          )}

          <Link className="kb-btn-primary" to={`${base}/tasks?new=1`}>
            + Nueva tarea
          </Link>
        </div>

        {error && (
          <div className="kb-alert-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="kb-alert-close"
              onClick={() => setError('')}
            >
              Cerrar
            </button>
          </div>
        )}

        {loading ? (
          <p className="kb-loading">Cargando tareas…</p>
        ) : (
          <div className="kb-board">
            {COLUMNS.map(column => {
              const columnTasks = visible.filter(t => t.status === column)

              return (
                <div
                  className={'kb-col' + (dragOverCol === column ? ' is-drag-over' : '')}
                  key={column}
                  onDragOver={e => {
                    e.preventDefault()
                    if (dragOverCol !== column) setDragOverCol(column)
                  }}
                  onDragLeave={() => {
                    if (dragOverCol === column) setDragOverCol(null)
                  }}
                  onDrop={e => {
                    e.preventDefault()
                    setDragOverCol(null)
                    if (draggedId) void moveTask(draggedId, column)
                    setDraggedId(null)
                  }}
                >
                  <div className="kb-col-header">
                    <div className="kb-col-title-group">
                      <span className={`kb-col-dot col-${column.toLowerCase()}`} />
                      <h3 className="kb-col-title">{STATUS_LABEL[column]}</h3>
                    </div>
                    <span className="kb-col-count">{columnTasks.length}</span>
                  </div>

                  <div className="kb-col-list">
                    {columnTasks.map(task => {
                      const overdue = isOverdue(task)
                      const completed = task.status === 'COMPLETED'

                      return (
                        <div
                          key={task.id}
                          className={'kb-card-wrap' + (draggedId === task.id ? ' is-dragging' : '')}
                          draggable={!busy}
                          onDragStart={e => {
                            e.dataTransfer.effectAllowed = 'move'
                            setDraggedId(task.id)
                          }}
                          onDragEnd={() => {
                            setDraggedId(null)
                            setDragOverCol(null)
                          }}
                          style={{ cursor: busy ? 'wait' : 'grab' }}
                        >
                          <Link
                            className="kb-task-card"
                            to={`${base}/tasks/${task.id}`}
                          >
                            <div className="kb-task-head">
                              <span className="kb-task-title">{task.title}</span>
                              <span
                                className={`kb-priority-pill priority-${(task.priority ?? 'MEDIUM').toLowerCase()}`}
                              >
                                {PRIORITY_LABEL[task.priority ?? 'MEDIUM']}
                              </span>
                            </div>

                            <div className="kb-task-meta">
                              <span className="kb-meta-project">
                                {clientName(task.projectId)} · {projectOf(task.projectId)?.name ?? '—'}
                              </span>
                              <span>{userName(task.assignedUserId)}</span>
                              <span className={'kb-meta-row' + (overdue ? ' is-overdue' : '')}>
                                <CalendarDays size={13} />
                                Vence {task.dueDate || '—'}
                              </span>
                              {(task.subtasks ?? []).length > 0 && (
                                <span>
                                  Subtareas {(task.subtasks ?? []).filter(s => s.done).length}/
                                  {(task.subtasks ?? []).length}
                                </span>
                              )}
                            </div>

                            <div
                              className={`kb-deadline-badge is-${
                                completed ? 'completed' : overdue ? 'overdue' : 'safe'
                              }`}
                            >
                              {completed ? (
                                <CheckCircle2 size={14} />
                              ) : overdue ? (
                                <AlertCircle size={14} />
                              ) : (
                                <Clock3 size={14} />
                              )}
                              <span>
                                {completed
                                  ? 'Completada'
                                  : overdue
                                    ? 'Vencida'
                                    : `Vence ${task.dueDate || 'sin fecha'}`}
                              </span>
                            </div>
                          </Link>
                        </div>
                      )
                    })}

                    {columnTasks.length === 0 && (
                      <p className="kb-col-empty">
                        Sin tareas
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}