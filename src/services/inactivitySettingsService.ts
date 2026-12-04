import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore'
import { db } from '../firebase/config'

export const DEFAULT_INACTIVITY_MINUTES = 5
export const MIN_INACTIVITY_MINUTES = 3
export const MAX_INACTIVITY_MINUTES = 10

export interface InactivitySettings {
  thresholdMinutes: number
  updatedAt?: number
  updatedBy?: string
}

export function clampInactivityMinutes(value: unknown): number {
  const num = typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : DEFAULT_INACTIVITY_MINUTES

  if (num < MIN_INACTIVITY_MINUTES) return MIN_INACTIVITY_MINUTES
  if (num > MAX_INACTIVITY_MINUTES) return MAX_INACTIVITY_MINUTES
  return num
}

const settingsDocRef = () => doc(db, 'settings', 'inactivity')

export const inactivitySettingsService = {
  async getThresholdMinutes(): Promise<number> {
    try {
      const snap = await getDoc(settingsDocRef())
      if (!snap.exists()) return DEFAULT_INACTIVITY_MINUTES
      return clampInactivityMinutes(snap.data()?.thresholdMinutes)
    } catch {
      return DEFAULT_INACTIVITY_MINUTES
    }
  },

  subscribe(
    onChange: (settings: InactivitySettings) => void,
    onError?: (err: unknown) => void
  ): () => void {
    return onSnapshot(
      settingsDocRef(),
      (snap) => {
        if (!snap.exists()) {
          onChange({ thresholdMinutes: DEFAULT_INACTIVITY_MINUTES })
          return
        }
        const data = snap.data()
        onChange({
          thresholdMinutes: clampInactivityMinutes(data?.thresholdMinutes),
          updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : undefined,
          updatedBy: typeof data?.updatedBy === 'string' ? data.updatedBy : undefined
        })
      },
      (err) => {
        onChange({ thresholdMinutes: DEFAULT_INACTIVITY_MINUTES })
        if (onError) onError(err)
      }
    )
  },

  async saveThresholdMinutes(minutes: number, userId: string): Promise<number> {
    const safeMinutes = clampInactivityMinutes(minutes)
    await setDoc(
      settingsDocRef(),
      {
        thresholdMinutes: safeMinutes,
        updatedAt: Date.now(),
        updatedBy: userId
      },
      { merge: true }
    )
    return safeMinutes
  }
}