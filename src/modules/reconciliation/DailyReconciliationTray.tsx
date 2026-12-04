import React, { useEffect, useMemo, useState } from 'react'
import type { AppUser, Client, Project, Task } from '../../models'
import { formatClock } from '../../services/billing'
import ActivityPicker, { type PickerValue } from '../timeTracker/ActivityPicker'
import {
  reconciliationService,
  type ReconciliationItem
} from './reconciliationService'
import type { CallLogRecord } from '../../clientCalls/useActiveCall'
import { formatPhone10 } from '../../clientCalls/phoneUtils'

interface Props {
  profile: AppUser
  clients: Client[]
  projects: Project[]
  tasks: Task[]
  calls?: CallLogRecord[]
  liveSeconds?: number
}

type TrayRow = ReconciliationItem & {
  isCall?: boolean
}

function toLocalDateKey(ms: number | null): string | null {
  if (!ms || !Number.isFinite(ms)) return null
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function todayKey(): string {
  return toLocalDateKey(Date.now())!
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pendiente',
  KEPT: 'Conservado',
  REASSIGNED: 'Reasignado',
  DISCARDED: 'Descartado',
  CONCILIADA: 'Conciliada',
  COMPLETED: 'Completada',
  FINALIZADA: 'Finalizada',
  OUT_NO_CLIENT: 'Sin cliente',
  EN_ROUTE_CLIENT: 'En traslado',
  WITH_CLIENT: 'Con cliente',
  EN_TRASLADO_CLIENTE: 'En traslado',
  EN_CLIENTE: 'Con cliente',
  EN_RETORNO_DESPACHO: 'Retorno',
  CALL_ACTIVE: 'En curso',
  CALL_COMPLETED: 'Completada'
}

export default function DailyReconciliationTray({
  profile,
  clients,
  projects,
  tasks,
  calls = [],
  liveSeconds = 0
}: Props) {
  const [dateKey, setDateKey] = useState(todayKey)
  const [items, setItems] = useState<ReconciliationItem[]>([])
  const [selectedUids, setSelectedUids] = useState<string[]>([])
  const [reassignTarget, setReassignTarget] = useState<TrayRow | null>(null)
  const [pick, setPick] = useState<PickerValue>({ clientId: '', projectId: '', taskId: '' })
  const [notes, setNotes] = useState('')
  const [splitTarget, setSplitTarget] = useState<TrayRow | null>(null)
  const [firstMinutes, setFirstMinutes] = useState(2)
  const [busyUid, setBusyUid] = useState<string | null>(null)

  const isReviewer = ['SUPERVISOR', 'ADMIN', 'SUPERUSER'].includes(profile.role)

  useEffect(() => {
    setSelectedUids([])
    return reconciliationService.subscribeDayItems(profile.id, isReviewer, dateKey, setItems)
  }, [profile.id, isReviewer, dateKey])

  const callRows = useMemo<TrayRow[]>(() => {
    const now = Date.now()
    return calls
      .map((call): TrayRow | null => {
        const startMs = call.startedAtMs ?? call.endedAtMs
        if (!startMs) return null

        const callDateKey = toLocalDateKey(startMs)
        if (callDateKey !== dateKey) return null

        const isActive = call.status === 'active'
        const durationSeconds = isActive
          ? Math.max(liveSeconds, call.durationSeconds)
          : call.durationSeconds > 0
            ? call.durationSeconds
            : call.callMinutes * 60

        const endMs =
          call.endedAtMs ??
          (isActive ? Math.max(startMs, now) : startMs + durationSeconds * 1000)

        const formattedPhone = call.clientPhone ? formatPhone10(call.clientPhone) : ''

        return {
  uid: `call-${call.id}`,
  sourceId: call.id,
  dateKey: callDateKey,
  kind: 'CALL' as ReconciliationItem['kind'],
  title: `Llamada · ${call.clientName || 'Cliente Registrado'}`,
  subtitle: formattedPhone || undefined,
  userId: call.accountantId,
  userName: profile.name || call.accountantId,
  clientId: call.clientId || undefined,
  projectId: undefined,
  taskId: undefined,
  startedAt: startMs,
  endedAt: endMs,
  durationSeconds,
  statusLabel: isActive ? 'CALL_ACTIVE' : 'CALL_COMPLETED',
  isPending: isActive,
  isCall: true
}
      })
      .filter((row): row is TrayRow => row !== null)
  }, [calls, liveSeconds, dateKey, profile.name])

  const mergedItems = useMemo<TrayRow[]>(() => {
    const combined: TrayRow[] = [...items, ...callRows]
    return combined.sort((a, b) => a.startedAt - b.startedAt)
  }, [items, callRows])

  const pendingCount = mergedItems.filter((it) => it.isPending).length
  const reconciledCount = mergedItems.length - pendingCount
  const totalSeconds = mergedItems.reduce((acc, it) => acc + it.durationSeconds, 0)

  const toggleSelect = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid].slice(-2)
    )
  }

  const canMerge =
    selectedUids.length === 2 &&
    (() => {
      const a = mergedItems.find((i) => i.uid === selectedUids[0])
      const b = mergedItems.find((i) => i.uid === selectedUids[1])
      return Boolean(a && b && a.kind === 'INACTIVITY' && b.kind === 'INACTIVITY')
    })()

  const handleMerge = async () => {
    if (!canMerge) return
    const a = mergedItems.find((i) => i.uid === selectedUids[0])!
    const b = mergedItems.find((i) => i.uid === selectedUids[1])!
    setBusyUid(a.uid)
    try {
      await reconciliationService.mergeTwoItems(a, b)
      setSelectedUids([])
    } finally {
      setBusyUid(null)
    }
  }

  const handleConfirm = async (item: TrayRow) => {
    if (item.isCall) return
    setBusyUid(item.uid)
    try {
      await reconciliationService.confirmItem(item)
    } finally {
      setBusyUid(null)
    }
  }

  const handleDiscard = async (item: TrayRow) => {
    if (item.isCall) return
    setBusyUid(item.uid)
    try {
      await reconciliationService.discardItem(item)
    } finally {
      setBusyUid(null)
    }
  }

  const handleSaveReassign = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reassignTarget || reassignTarget.isCall) return
    setBusyUid(reassignTarget.uid)
    try {
      await reconciliationService.reassignItem(reassignTarget, {
        ...pick,
        notes: notes.trim() || undefined
      })
      setReassignTarget(null)
      setNotes('')
    } finally {
      setBusyUid(null)
    }
  }

  const handleSaveSplit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!splitTarget || splitTarget.isCall) return
    setBusyUid(splitTarget.uid)
    try {
      await reconciliationService.splitItem(splitTarget, firstMinutes * 60)
      setSplitTarget(null)
    } finally {
      setBusyUid(null)
    }
  }

  return (
    <section
      className="card"
      style={{
        marginTop: '1.25rem',
        padding: '1.25rem 1.4rem',
        borderRadius: 12
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 12,
          paddingBottom: '0.85rem',
          borderBottom: '1px solid #e2e8f0'
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Bandeja de conciliación diaria</h2>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              marginTop: '0.45rem',
              fontSize: '0.9rem'
            }}
          >
            <span className="pill neutral">
              <strong>{pendingCount}</strong> pendientes
            </span>
            <span className="pill neutral">
              <strong>{reconciledCount}</strong> conciliados
            </span>
            <span className="muted">
              Tiempo total: <strong>{formatClock(totalSeconds)}</strong>
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 500 }}>
            Día
            <input
              type="date"
              value={dateKey}
              onChange={(e) => setDateKey(e.target.value)}
            />
          </label>

          {canMerge && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={Boolean(busyUid)}
              onClick={handleMerge}
            >
              Fusionar seleccionados (2)
            </button>
          )}
        </div>
      </div>

      {reassignTarget && (
        <form
          onSubmit={handleSaveReassign}
          style={{
            background: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: 8,
            padding: '0.9rem 1rem',
            margin: '0.85rem 0'
          }}
        >
          <strong>Reasignar bloque:</strong> {reassignTarget.title}
          <div className="inline-form form-grid" style={{ marginTop: '0.6rem' }}>
            <ActivityPicker
              clients={clients}
              projects={projects}
              tasks={tasks}
              value={pick}
              onChange={setPick}
            />
            <input
              placeholder="Nota o motivo (opcional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setReassignTarget(null)}
            >
              Cancelar
            </button>
            <button type="submit" className="btn btn-sm" disabled={Boolean(busyUid)}>
              Guardar reasignación
            </button>
          </div>
        </form>
      )}

      {splitTarget && (
        <form
          onSubmit={handleSaveSplit}
          style={{
            background: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: 8,
            padding: '0.9rem 1rem',
            margin: '0.85rem 0',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <strong>Dividir bloque ({splitTarget.title}):</strong>
          <label>
            Primer tramo (min):{' '}
            <input
              type="number"
              min={1}
              max={Math.max(1, Math.floor(splitTarget.durationSeconds / 60) - 1)}
              value={firstMinutes}
              onChange={(e) => setFirstMinutes(Number(e.target.value))}
              style={{ width: 75 }}
            />
          </label>
          <button type="submit" className="btn btn-sm" disabled={Boolean(busyUid)}>
            Aplicar división
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setSplitTarget(null)}
          >
            Cancelar
          </button>
        </form>
      )}

      {mergedItems.length === 0 ? (
        <p className="module-note" style={{ marginTop: '0.85rem' }}>
          No hay bloques registrados para la fecha seleccionada.
        </p>
      ) : (
        <div className="table-wrap" style={{ marginTop: '0.85rem' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ width: 44, textAlign: 'center', padding: '0.6rem 0.5rem' }}>Sel.</th>
                {isReviewer && (
                  <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>
                    Colaborador
                  </th>
                )}
                <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem' }}>Bloque</th>
                <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>
                  Horario
                </th>
                <th style={{ textAlign: 'right', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>
                  Duración
                </th>
                <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>
                  Estado
                </th>
                <th style={{ textAlign: 'left', padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {mergedItems.map((item) => {
                const readableStatus = STATUS_LABEL[item.statusLabel] ?? item.statusLabel
                const showSubtitle =
                  Boolean(item.subtitle) &&
                  item.subtitle !== item.statusLabel &&
                  item.subtitle !== readableStatus

                return (
                  <tr key={item.uid} style={{ borderTop: '1px solid #e2e8f0' }}>
                    <td style={{ textAlign: 'center', padding: '0.65rem 0.5rem' }}>
                      <input
                        type="checkbox"
                        checked={selectedUids.includes(item.uid)}
                        disabled={item.isCall}
                        onChange={() => toggleSelect(item.uid)}
                        aria-label={`Seleccionar ${item.title}`}
                      />
                    </td>
                    {isReviewer && (
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                        {item.userName}
                      </td>
                    )}
                    <td style={{ padding: '0.65rem 0.75rem', minWidth: 200 }}>
                      <strong>{item.title}</strong>
                      {showSubtitle && (
                        <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                          {item.subtitle}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                      {new Date(item.startedAt).toLocaleTimeString('es-MX', {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}{' '}
                      –{' '}
                      {new Date(item.endedAt).toLocaleTimeString('es-MX', {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <strong>{formatClock(item.durationSeconds)}</strong>
                    </td>
                    <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                      <span className="pill neutral">{readableStatus}</span>
                    </td>
                    <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                      {item.isCall ? (
                        <span className="muted" style={{ fontSize: '0.82rem' }}>
                          Registro de llamada
                        </span>
                      ) : (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busyUid === item.uid}
                            onClick={() => void handleConfirm(item)}
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busyUid === item.uid}
                            onClick={() => {
                              setReassignTarget(item)
                              setPick({
                                clientId: item.clientId ?? '',
                                projectId: item.projectId ?? '',
                                taskId: item.taskId ?? ''
                              })
                              setNotes(item.subtitle ?? '')
                            }}
                          >
                            Reasignar
                          </button>
                          {item.kind === 'INACTIVITY' && item.durationSeconds >= 120 && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busyUid === item.uid}
                              onClick={() => {
                                setSplitTarget(item)
                                setFirstMinutes(Math.max(1, Math.floor(item.durationSeconds / 120)))
                              }}
                            >
                              Dividir
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busyUid === item.uid}
                            onClick={() => void handleDiscard(item)}
                          >
                            Descartar
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}