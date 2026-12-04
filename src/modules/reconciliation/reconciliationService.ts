import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { inactivityService, type InactivityLog } from '../inactivity/inactivityService'

export type ReconciliationKind = 'INACTIVITY' | 'CALL' | 'ROUTE'

export interface ReconciliationItem {
  uid: string
  sourceId: string
  kind: ReconciliationKind
  userId: string
  userName: string
  dateKey: string
  startedAt: number
  endedAt: number
  durationSeconds: number
  title: string
  subtitle?: string
  statusLabel: string
  isPending: boolean
  clientId?: string
  projectId?: string
  taskId?: string
}

function toDateKey(ms: number): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const reconciliationService = {
  subscribeDayItems(
    userId: string,
    isReviewer: boolean,
    dateKey: string,
    onChange: (items: ReconciliationItem[]) => void
  ): () => void {
    let inactivityRows: InactivityLog[] = []
    let callRows: ReconciliationItem[] = []
    let routeRows: ReconciliationItem[] = []

    const emit = () => {
      const mappedInactivity: ReconciliationItem[] = inactivityRows.map((row) => ({
        uid: `inactivity_${row.id}`,
        sourceId: row.id,
        kind: 'INACTIVITY',
        userId: row.userId,
        userName: row.userName,
        dateKey: toDateKey(row.startedAt),
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        durationSeconds: row.durationSeconds,
        title: `Inactividad (${row.source === 'desktop' ? 'Escritorio' : 'Navegador'})`,
        subtitle: row.notes?.trim() || undefined,
        statusLabel: row.resolution,
        isPending: row.resolution === 'PENDING',
        clientId: row.clientId,
        projectId: row.projectId,
        taskId: row.taskId
      }))

      const merged = [...mappedInactivity, ...callRows, ...routeRows]
        .filter((it) => it.dateKey === dateKey)
        .filter((it) => (isReviewer ? true : it.userId === userId))
        .sort((a, b) => b.startedAt - a.startedAt)

      onChange(merged)
    }

    const unsubInactivity = inactivityService.subscribeLogs(
      userId,
      isReviewer,
      (rows) => {
        inactivityRows = rows
        emit()
      }
    )

    const callQuery = isReviewer
      ? query(collection(db, 'callLogs'))
      : query(collection(db, 'callLogs'), where('accountantId', '==', userId))

    const unsubCalls = onSnapshot(callQuery, (snap) => {
      callRows = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>
        const startedAt = Number(data.startedAt ?? data.startTime ?? Date.now())
        const durationSeconds = Number(data.durationSeconds ?? 0)
        const endedAt = Number(data.endedAt ?? startedAt + durationSeconds * 1000)
        const accId = String(data.accountantId ?? '')
        const status = String(data.status ?? 'completed')
        const reconciled = data.reconciled === true
        const callNote = String(data.phone ?? data.notes ?? '').trim()

        return {
          uid: `call_${d.id}`,
          sourceId: d.id,
          kind: 'CALL',
          userId: accId,
          userName: String(data.accountantName ?? accId),
          dateKey: toDateKey(startedAt),
          startedAt,
          endedAt,
          durationSeconds,
          title: String(data.clientName ? `Llamada · ${data.clientName}` : 'Llamada con cliente'),
          subtitle: callNote && callNote !== status ? callNote : undefined,
          statusLabel: reconciled ? 'CONCILIADA' : status,
          isPending: !reconciled && !data.clientId,
          clientId: data.clientId ? String(data.clientId) : undefined,
          projectId: data.projectId ? String(data.projectId) : undefined,
          taskId: data.taskId ? String(data.taskId) : undefined
        }
      })
      emit()
    })

    const routeQuery = isReviewer
      ? query(collection(db, 'fieldRoutes'))
      : query(collection(db, 'fieldRoutes'), where('userId', '==', userId))

    const unsubRoutes = onSnapshot(routeQuery, (snap) => {
      routeRows = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>
        const startedAt = Number(data.startedAt ?? data.createdAt ?? Date.now())
        const totalSec =
          Number(data.travelToClientSeconds ?? 0) +
          Number(data.stayAtClientSeconds ?? 0) +
          Number(data.returnToOfficeSeconds ?? 0)
        const endedAt = Number(data.endedAt ?? startedAt + totalSec * 1000)
        const uid = String(data.userId ?? '')
        const status = String(data.status ?? '')
        const reconciled = data.reconciled === true
        const notesText = String(data.notes ?? data.destinationLabel ?? '').trim()

        return {
          uid: `route_${d.id}`,
          sourceId: d.id,
          kind: 'ROUTE',
          userId: uid,
          userName: String(data.userName ?? uid),
          dateKey: toDateKey(startedAt),
          startedAt,
          endedAt,
          durationSeconds: totalSec,
          title: String(data.clientName ? `Ruta · ${data.clientName}` : 'Ruta de campo'),
          subtitle: notesText && notesText !== status ? notesText : undefined,
          statusLabel: reconciled ? 'CONCILIADA' : status,
          isPending: !reconciled && status !== 'COMPLETED' && status !== 'FINALIZADA',
          clientId: data.clientId ? String(data.clientId) : undefined,
          projectId: data.projectId ? String(data.projectId) : undefined,
          taskId: data.taskId ? String(data.taskId) : undefined
        }
      })
      emit()
    })

    return () => {
      unsubInactivity()
      unsubCalls()
      unsubRoutes()
    }
  },

  async confirmItem(item: ReconciliationItem): Promise<void> {
    if (item.kind === 'INACTIVITY') {
      await inactivityService.resolveLog(item.sourceId, { resolution: 'KEPT' })
      return
    }
    if (item.kind === 'CALL') {
      await updateDoc(doc(db, 'callLogs', item.sourceId), { reconciled: true })
      return
    }
    if (item.kind === 'ROUTE') {
      await updateDoc(doc(db, 'fieldRoutes', item.sourceId), { reconciled: true })
    }
  },

  async discardItem(item: ReconciliationItem): Promise<void> {
    if (item.kind === 'INACTIVITY') {
      await inactivityService.resolveLog(item.sourceId, { resolution: 'DISCARDED' })
      return
    }
    if (item.kind === 'CALL') {
      await deleteDoc(doc(db, 'callLogs', item.sourceId))
      return
    }
    if (item.kind === 'ROUTE') {
      await deleteDoc(doc(db, 'fieldRoutes', item.sourceId))
    }
  },

  async reassignItem(
    item: ReconciliationItem,
    target: { clientId: string; projectId: string; taskId: string; notes?: string }
  ): Promise<void> {
    if (item.kind === 'INACTIVITY') {
      await inactivityService.resolveLog(item.sourceId, {
        resolution: 'REASSIGNED',
        activityType: 'TASK',
        clientId: target.clientId,
        projectId: target.projectId,
        taskId: target.taskId,
        notes: target.notes
      })
      return
    }
    if (item.kind === 'CALL') {
      await updateDoc(doc(db, 'callLogs', item.sourceId), {
        clientId: target.clientId,
        projectId: target.projectId,
        taskId: target.taskId,
        notes: target.notes ?? '',
        reconciled: true
      })
      return
    }
    if (item.kind === 'ROUTE') {
      await updateDoc(doc(db, 'fieldRoutes', item.sourceId), {
        clientId: target.clientId,
        projectId: target.projectId,
        taskId: target.taskId,
        notes: target.notes ?? '',
        reconciled: true
      })
    }
  },

  async splitItem(item: ReconciliationItem, firstSeconds: number): Promise<void> {
    const safeFirst = Math.max(60, Math.min(item.durationSeconds - 60, Math.round(firstSeconds)))
    const secondSeconds = item.durationSeconds - safeFirst
    if (secondSeconds <= 0) return

    const midTime = item.startedAt + safeFirst * 1000

    if (item.kind === 'INACTIVITY') {
      await updateDoc(doc(db, 'inactivityLogs', item.sourceId), {
        endedAt: midTime,
        durationSeconds: safeFirst
      })
      const newRef = doc(collection(db, 'inactivityLogs'))
      await setDoc(newRef, {
        userId: item.userId,
        userName: item.userName,
        startedAt: midTime,
        endedAt: item.endedAt,
        durationSeconds: secondSeconds,
        source: 'web',
        resolution: 'PENDING'
      })
    }
  },

  async mergeTwoItems(a: ReconciliationItem, b: ReconciliationItem): Promise<void> {
    if (a.kind !== b.kind || a.kind !== 'INACTIVITY') return
    const minStart = Math.min(a.startedAt, b.startedAt)
    const maxEnd = Math.max(a.endedAt, b.endedAt)
    const totalSec = Math.round((maxEnd - minStart) / 1000)

    await updateDoc(doc(db, 'inactivityLogs', a.sourceId), {
      startedAt: minStart,
      endedAt: maxEnd,
      durationSeconds: totalSec
    })
    await deleteDoc(doc(db, 'inactivityLogs', b.sourceId))
  }
}