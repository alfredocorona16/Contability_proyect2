import React, { useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { endSimulatedCall, startSimulatedCall } from './callSimulator'

interface ActiveSimSession {
  id: string
  startedAtMs: number
}

export default function CallSimulatorBar() {
  const { profile } = useAuth()
  const [clientName, setClientName] = useState('Cliente Simulado')
  const [clientPhone, setClientPhone] = useState('2411234567')
  const [session, setSession] = useState<ActiveSimSession | null>(null)
  const [busy, setBusy] = useState(false)
  const [lastResult, setLastResult] = useState<string | null>(null)

  if (!profile?.id) return null

  const handleStart = async () => {
    setBusy(true)
    setLastResult(null)
    try {
      const created = await startSimulatedCall({
        accountantId: profile.id,
        clientName,
        clientPhone
      })
      setSession({ id: created.id, startedAtMs: created.startedAtMs })
    } catch (err) {
      console.error('Error al iniciar llamada simulada:', err)
      setLastResult('Error al iniciar la simulación en Firestore.')
    } finally {
      setBusy(false)
    }
  }

  const handleHangup = async () => {
    if (!session) return
    setBusy(true)
    try {
      const result = await endSimulatedCall(session.id, session.startedAtMs)
      setSession(null)
      setLastResult(
        `Llamada finalizada: ${result.durationSeconds}s · ${result.deadMinutes} min muerto(s) guardados.`
      )
    } catch (err) {
      console.error('Error al colgar llamada simulada:', err)
      setLastResult('Error al finalizar la simulación en Firestore.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 14px',
        marginBottom: '16px',
        background: '#f8fafc',
        border: '1px dashed #94a3b8',
        borderRadius: '8px',
        fontSize: '0.88rem'
      }}
    >
      <strong>Simulador de llamada:</strong>

      <input
        type="text"
        value={clientName}
        onChange={(e) => setClientName(e.target.value)}
        placeholder="Nombre del cliente"
        disabled={Boolean(session) || busy}
        style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
      />

      <input
        type="text"
        value={clientPhone}
        onChange={(e) => setClientPhone(e.target.value)}
        placeholder="Teléfono (10 dígitos)"
        disabled={Boolean(session) || busy}
        style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', width: '150px' }}
      />

      {!session ? (
        <button
          type="button"
          onClick={handleStart}
          disabled={busy}
          className="btn btn-primary btn-sm"
        >
          {busy ? 'Iniciando...' : 'Simular llamada entrante'}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleHangup}
          disabled={busy}
          className="btn btn-ghost btn-sm"
          style={{ borderColor: '#dc2626', color: '#b91c1c' }}
        >
          {busy ? 'Colgando...' : 'Colgar llamada'}
        </button>
      )}

      {lastResult && <span style={{ color: '#334155' }}>{lastResult}</span>}
    </div>
  )
}