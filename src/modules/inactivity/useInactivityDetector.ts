import { useEffect, useRef, useState } from 'react'
import type { AppUser } from '../../models'
import {
  DEFAULT_INACTIVITY_MINUTES,
  inactivityService,
  type InactivityLog
} from './inactivityService'

export function useInactivityDetector(profile: AppUser | null) {
  const [thresholdMinutes, setThresholdMinutes] = useState(DEFAULT_INACTIVITY_MINUTES)
  const [activePrompt, setActivePrompt] = useState<InactivityLog | null>(null)
  const lastActivityRef = useRef<number>(Date.now())
  const creatingRef = useRef(false)

  useEffect(() => {
    if (!profile) return
    return inactivityService.subscribeThreshold(setThresholdMinutes)
  }, [profile])

  useEffect(() => {
    if (!profile) return

    const thresholdMs = thresholdMinutes * 60 * 1000
    lastActivityRef.current = Date.now()

    const handleUserReturnOrActivity = () => {
      const now = Date.now()
      const idleStart = lastActivityRef.current
      const elapsed = now - idleStart
      lastActivityRef.current = now

      if (elapsed >= thresholdMs && !creatingRef.current) {
        creatingRef.current = true
        const payload: Omit<InactivityLog, 'id'> = {
          userId: profile.id,
          userName: profile.name,
          startedAt: idleStart,
          endedAt: now,
          durationSeconds: Math.round(elapsed / 1000),
          source: 'web',
          resolution: 'PENDING'
        }

        void inactivityService
          .createLog(payload)
          .then((id) => {
            setActivePrompt({ ...payload, id })
          })
          .finally(() => {
            creatingRef.current = false
          })
      }
    }

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart'
    ]

    events.forEach((ev) =>
      window.addEventListener(ev, handleUserReturnOrActivity, { passive: true })
    )

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleUserReturnOrActivity()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      events.forEach((ev) =>
        window.removeEventListener(ev, handleUserReturnOrActivity)
      )
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [profile, thresholdMinutes])

  return {
    thresholdMinutes,
    activePrompt,
    dismissPrompt: () => setActivePrompt(null)
  }
}