import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore'
import { db } from '../../firebase/config'

export const DEFAULT_INACTIVITY_MINUTES = 5
export const MIN_INACTIVITY_MINUTES = 3
export const MAX_INACTIVITY_MINUTES = 10

export type InactivityResolution = 'PENDING' | 'DISCARDED' | 'KEPT' | 'REASSIGNED'
export type InactivityActivityType = 'TASK' | 'MEETING' | 'CALL'

export interface InactivityLog {
  id: string
  userId: string
  userName: string
  startedAt: number
  endedAt: number
  durationSeconds: number
  source: 'web' | 'desktop'
  resolution: InactivityResolution
  activityType?: InactivityActivityType
  clientId?: string
  clientName?: string
  projectId?: string
  taskId?: string
  notes?: string
  resolvedAt?: number
}

export function clampInactivityMinutes(value: unknown): number {
  const num =
    typeof value === 'number' && Number.isFinite(value)
      ? Math.round(value)
      : DEFAULT_INACTIVITY_MINUTES
  return Math.min(MAX_INACTIVITY_MINUTES, Math.max(MIN_INACTIVITY_MINUTES, num))
}

const settingsRef = () => doc(db, 'settings', 'inactivity')

export const inactivityService = {
  subscribeThreshold(onChange: (minutes: number) => void): () => void {
    return onSnapshot(
      settingsRef(),
      (snap) => {
        if (!snap.exists()) {
          onChange(DEFAULT_INACTIVITY_MINUTES)
          return
        }
        onChange(clampInactivityMinutes(snap.data()?.thresholdMinutes))
      },
      () => onChange(DEFAULT_INACTIVITY_MINUTES)
    )
  },

  async saveThreshold(minutes: number, userId: string): Promise<number> {
    const safe = clampInactivityMinutes(minutes)
    await setDoc(
      settingsRef(),
      {
        thresholdMinutes: safe,
        updatedAt: Date.now(),
        updatedBy: userId
      },
      { merge: true }
    )
    return safe
  },

  async getThreshold(): Promise<number> {
    try {
      const snap = await getDoc(settingsRef())
      return snap.exists()
        ? clampInactivityMinutes(snap.data()?.thresholdMinutes)
        : DEFAULT_INACTIVITY_MINUTES
    } catch {
      return DEFAULT_INACTIVITY_MINUTES
    }
  },

  subscribePending(
    userId: string,
    onData: (logs: InactivityLog[]) => void
  ): () => void {
    const q = query(
      collection(db, 'inactivityLogs'),
      where('userId', '==', userId),
      where('resolution', '==', 'PENDING')
    )
    return onSnapshot(q, (snap) => {
      const rows = snap.docs
        .map((d) => ({ ...(d.data() as Omit<InactivityLog, 'id'>), id: d.id }))
        .sort((a, b) => b.endedAt - a.endedAt)
      onData(rows)
    })
  },

  subscribeLogs(
    userId: string,
    isReviewer: boolean,
    onData: (logs: InactivityLog[]) => void
  ): () => void {
    const col = collection(db, 'inactivityLogs')
    const q = isReviewer ? query(col) : query(col, where('userId', '==', userId))
    return onSnapshot(q, (snap) => {
      const rows = snap.docs
        .map((d) => ({ ...(d.data() as Omit<InactivityLog, 'id'>), id: d.id }))
        .sort((a, b) => b.endedAt - a.endedAt)
      onData(rows)
    })
  },

  async createLog(entry: Omit<InactivityLog, 'id'>): Promise<string> {
    const ref = doc(collection(db, 'inactivityLogs'))
    await setDoc(ref, entry)
    return ref.id
  },

  async resolveLog(
    id: string,
    patch: {
      resolution: Exclude<InactivityResolution, 'PENDING'>
      activityType?: InactivityActivityType
      clientId?: string
      clientName?: string
      projectId?: string
      taskId?: string
      notes?: string
    }
  ): Promise<void> {
    await updateDoc(doc(db, 'inactivityLogs', id), {
      ...patch,
      resolvedAt: Date.now()
    })
  }
}