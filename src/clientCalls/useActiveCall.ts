import { useEffect, useMemo, useState } from 'react'
import {
  collection,
  getFirestore,
  limit,
  onSnapshot,
  query,
  where
} from 'firebase/firestore'
import { useAuth } from '../hooks/useAuth'
import { formatPhone10 } from './phoneUtils'

export interface CallLogRecord {
  id: string
  callSid: string
  clientId: string
  clientName: string
  clientPhone: string
  accountantId: string
  status: 'active' | 'completed' | string
  startedAtMs: number | null
  endedAtMs: number | null
  durationSeconds: number
  callMinutes: number
}

function toMillis(value: unknown): number | null {
  if (!value) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'object' && 'toMillis' in value && typeof value.toMillis === 'function') {
    return value.toMillis()
  }
  if (typeof value === 'object' && 'seconds' in value && typeof value.seconds === 'number') {
    return value.seconds * 1000
  }
  return null
}

export function secondsToMinutes(seconds: number): number {
  return seconds > 0 ? Math.ceil(seconds / 60) : 0
}

export function useActiveCall() {
  const { profile } = useAuth()
  const [calls, setCalls] = useState<CallLogRecord[]>([])
  const [nowMs, setNowMs] = useState<number>(() => Date.now())

  useEffect(() => {
    if (!profile?.id) {
      setCalls([])
      return
    }

    const db = getFirestore()
    const callsQuery = query(
      collection(db, 'callLogs'),
      where('accountantId', '==', profile.id),
      limit(30)
    )

    return onSnapshot(
      callsQuery,
      (snapshot) => {
        const list: CallLogRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data()
          const startedAtMs = toMillis(data.startedAt)
          const endedAtMs = toMillis(data.endedAt)
          const durationSeconds = Number(data.durationSeconds || 0)
          const savedMinutes =
            typeof data.callMinutes === 'number'
              ? data.callMinutes
              : typeof data.deadMinutes === 'number'
                ? data.deadMinutes
                : secondsToMinutes(durationSeconds)

          return {
            id: docSnap.id,
            callSid: String(data.callSid || docSnap.id),
            clientId: String(data.clientId || ''),
            clientName: String(data.clientName || 'Cliente Registrado'),
            clientPhone: String(data.clientPhone || ''),
            accountantId: String(data.accountantId || profile.id),
            status: String(data.status || 'active'),
            startedAtMs,
            endedAtMs,
            durationSeconds,
            callMinutes: savedMinutes
          }
        })

        list.sort((a, b) => (b.startedAtMs ?? 0) - (a.startedAtMs ?? 0))
        setCalls(list)
      },
      (err) => {
        console.warn('No se pudo escuchar callLogs:', err)
        setCalls([])
      }
    )
  }, [profile?.id])

  const activeCall = useMemo(
    () => calls.find((c) => c.status === 'active') ?? null,
    [calls]
  )

  useEffect(() => {
    if (!activeCall) return

    setNowMs(Date.now())
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)

    return () => {
      window.clearInterval(timer)
    }
  }, [activeCall])

  const liveSeconds = useMemo(() => {
    if (!activeCall) return 0
    if (activeCall.startedAtMs) {
      return Math.max(0, Math.floor((nowMs - activeCall.startedAtMs) / 1000))
    }
    return activeCall.durationSeconds
  }, [activeCall, nowMs])

  const liveCallMinutes = useMemo(
    () => secondsToMinutes(liveSeconds),
    [liveSeconds]
  )

  const formattedPhone = useMemo(() => {
    if (!activeCall?.clientPhone) return ''
    return formatPhone10(activeCall.clientPhone)
  }, [activeCall?.clientPhone])

  const totalCallMinutes = useMemo(() => {
    return calls.reduce((sum, call) => {
      if (call.status === 'active') {
        return sum + liveCallMinutes
      }
      const secs = call.durationSeconds > 0 ? call.durationSeconds : call.callMinutes * 60
      return sum + secondsToMinutes(secs)
    }, 0)
  }, [calls, liveCallMinutes])

  return {
    activeCall,
    calls,
    hasActiveCall: Boolean(activeCall),
    liveSeconds,
    liveCallMinutes,
    totalCallMinutes,
    formattedPhone
  }
}