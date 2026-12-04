import React, { useState } from 'react'
import { useTimer, isUnassigned } from './useTimer'
import StopTimerModal from './StopTimerModal'
import { formatClock } from '../../services/billing'

// Barra superior: muestra el cronómetro en curso únicamente cuando hay uno activo.
export default function QuickTimer() {
  const timer = useTimer({ activeOnly: true })
  const { active, running, elapsed } = timer
  const [open, setOpen] = useState(false)

  if (!active) return null

  const stop = () => (isUnassigned(active) ? setOpen(true) : timer.stop())

  return (
    <>
      <div className={'quick-timer' + (running ? ' running' : '')} title={active.description || 'Cronómetro en curso'}>
        <span className="qt-dot" />
        <span className="qt-clock">{formatClock(elapsed)}</span>
        <button className="btn btn-ghost btn-sm" onClick={() => (running ? timer.pause() : timer.resume())} aria-label={running ? 'Pausar' : 'Reanudar'}>
          {running ? '⏸' : '▶'}
        </button>
        <button className="btn btn-danger btn-sm" onClick={stop}>⏹ Detener</button>
      </div>
      {open && <StopTimerModal timer={timer} onClose={() => setOpen(false)} />}
    </>
  )
}