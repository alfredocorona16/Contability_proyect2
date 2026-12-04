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
import './Inactivity.css'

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
    <div className="inactivity-modal-overlay">
      <div className="inactivity-modal-card">
        <div className="inactivity-modal-top">
          <span className="inactivity-threshold-pill">
            <Clock size={14} /> Umbral configurado: {thresholdMinutes} min
          </span>

          {canConfigure && (
            <button
              type="button"
              className="inactivity-modal-ghost-btn"
              onClick={() => setShowThresholdBox((v) => !v)}
              title="Configurar umbral (3 a 10 min)"
            >
              <Sliders size={14} /> Umbral
            </button>
          )}
        </div>

        <h2 className="inactivity-modal-title">¡Bienvenido de vuelta!</h2>
        <p className="inactivity-modal-body">
          Estuviste{' '}
          <strong>
            {inactiveMinutes} {inactiveMinutes === 1 ? 'minuto' : 'minutos'}
          </strong>{' '}
          ({formatClock(log.durationSeconds)}) inactivo en tu horario laboral, de{' '}
          <strong>{startLabel}</strong> a <strong>{endLabel}</strong>. El registro
          se guardó automáticamente.
        </p>

        {showThresholdBox && canConfigure && (
          <div className="inactivity-threshold-box">
            <label htmlFor="inactivity-threshold-input">
              Umbral ({MIN_INACTIVITY_MINUTES}–{MAX_INACTIVITY_MINUTES} min):
            </label>
            <input
              id="inactivity-threshold-input"
              type="number"
              min={MIN_INACTIVITY_MINUTES}
              max={MAX_INACTIVITY_MINUTES}
              value={customThreshold}
              onChange={(e) => setCustomThreshold(Number(e.target.value))}
            />
            <button
              type="button"
              className="inactivity-modal-primary-btn is-sm"
              disabled={busy}
              onClick={handleSaveThreshold}
            >
              {busy ? 'Guardando…' : 'Guardar umbral'}
            </button>
          </div>
        )}

        <div className="inactivity-modal-footer">
          <button
            type="button"
            className="inactivity-modal-primary-btn"
            onClick={onDismiss}
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  )
}