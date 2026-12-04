import React from 'react'
import { useActiveCall } from './useActiveCall'

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export default function ActiveCallBanner() {
  const {
    activeCall,
    hasActiveCall,
    liveSeconds,
    liveCallMinutes,
    formattedPhone
  } = useActiveCall()

  if (!hasActiveCall || !activeCall) return null

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '10px 18px',
        background: '#fef3c7',
        borderBottom: '1px solid #f59e0b',
        color: '#78350f',
        fontSize: '0.92rem'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <strong>Llamada en curso:</strong>
        <span>{activeCall.clientName}</span>
        {formattedPhone && <span>{formattedPhone}</span>}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontWeight: 600 }}>
        <span>Duración: {formatDuration(liveSeconds)}</span>
        <span>
          Minutos en llamada: {liveCallMinutes} {liveCallMinutes === 1 ? 'min' : 'mins'}
        </span>
      </div>
    </div>
  )
}