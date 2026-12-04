import React, { useEffect, useState } from 'react'
import { Clock, Sliders } from 'lucide-react'
import type { AppUser } from '../../models'
import { formatClock } from '../../services/billing'
import {
  MAX_INACTIVITY_MINUTES,
  MIN_INACTIVITY_MINUTES,
  inactivityService,
  type InactivityLog
} from './inactivityService'

interface Props {
  profile: AppUser
  log: InactivityLog
  thresholdMinutes: number
  onDismiss: () => void
}

export default function ReturnInactivityModal({
  profile,
  log,
  thresholdMinutes,
  onDismiss
}: Props) {
  const [customThreshold, setCustomThreshold] = useState(thresholdMinutes)
  const [showThresholdBox, setShowThresholdBox] = useState(false)
  const [busy, setBusy] = useState(false)

  const canConfigure = ['ADMIN', 'SUPERUSER'].includes(profile.role)

  useEffect(() => {
    setCustomThreshold(thresholdMinutes)
  }, [thresholdMinutes])

  const startLabel = new Date(log.startedAt).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit'
  })
  const endLabel = new Date(log.endedAt).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit'
  })
  const inactiveMinutes = Math.max(1, Math.round(log.durationSeconds / 60))

  const handleSaveThreshold = async () => {
    if (!canConfigure) return
    setBusy(true)
    try {
      await inactivityService.saveThreshold(customThreshold, profile.id)
      setShowThresholdBox(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '1rem'
      }}
    >
      <div className="card" style={{ maxWidth: 460, width: '100%' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8
          }}
        >
          <span className="pill warn">
            <Clock size={14} /> Umbral configurado: {thresholdMinutes} min
          </span>

          {canConfigure && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowThresholdBox((v) => !v)}
              title="Configurar umbral (3 a 10 min)"
            >
              <Sliders size={14} /> Umbral
            </button>
          )}
        </div>

        <h2 style={{ marginTop: '.75rem' }}>¡Bienvenido de vuelta!</h2>
        <p className="module-note">
          Estuviste{' '}
          <strong>
            {inactiveMinutes} {inactiveMinutes === 1 ? 'minuto' : 'minutos'}
          </strong>{' '}
          ({formatClock(log.durationSeconds)}) inactivo en tu horario laboral, de{' '}
          <strong>{startLabel}</strong> a <strong>{endLabel}</strong>. El registro
          se guardó automáticamente.
        </p>

        {showThresholdBox && canConfigure && (
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '.75rem',
              margin: '.75rem 0',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap'
            }}
          >
            <label style={{ fontSize: '.85rem', fontWeight: 600 }}>
              Umbral ({MIN_INACTIVITY_MINUTES}–{MAX_INACTIVITY_MINUTES} min):
            </label>
            <input
              type="number"
              min={MIN_INACTIVITY_MINUTES}
              max={MAX_INACTIVITY_MINUTES}
              value={customThreshold}
              onChange={(e) => setCustomThreshold(Number(e.target.value))}
              style={{ width: 70 }}
            />
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={handleSaveThreshold}
            >
              Guardar umbral
            </button>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
          <button type="button" className="btn" onClick={onDismiss}>
            Entendido
          </button>
        </div>
      </div>
    </div>
  )
}