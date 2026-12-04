import React, { useEffect, useState } from 'react'

function formatElapsed(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600)
  const mins = Math.floor((totalSeconds % 3600) / 60)
  const secs = totalSeconds % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`
}

export default function SessionTimer({ active }: { active: boolean }) {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    if (!active) {
      setSeconds(0)
      return
    }

    const startedAt = Date.now()
    const tick = () => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000))
    }

    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [active])

  if (!active) return null

  return (
    <span
      className="session-timer"
      title="Tiempo de sesión activa (agente sincronizando a Historial de actividades)"
      style={{
        fontVariantNumeric: 'tabular-nums',
        padding: '0.25rem 0.6rem',
        borderRadius: '6px',
        background: '#ecfdf5',
        color: '#047857',
        fontWeight: 600,
        fontSize: '0.85rem',
      }}
    >
      Sesión: {formatElapsed(seconds)}
    </span>
  )
}