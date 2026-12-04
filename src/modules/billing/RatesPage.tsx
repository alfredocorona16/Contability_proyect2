import React, { useEffect, useMemo, useState } from 'react'
import { where } from 'firebase/firestore'
import { clientsService } from '../clients/clientsService'
import { clientRatesService } from './ratesService'
import { useAuth } from '../../hooks/useAuth'
import { formatMoney, toDateStr, validateRatePeriod } from '../../services/billing'
import { Client, ClientRate } from '../../models'
import './RatesPage.css'

// HU-48: tarifa por cliente y periodo. Solo Administrador / Superusuario.
export default function RatesPage() {
  const { profile } = useAuth()
  const [clients, setClients] = useState<Client[]>([])
  const [clientId, setClientId] = useState('')
  const [rates, setRates] = useState<ClientRate[]>([])
  const [form, setForm] = useState({ validFrom: '', validTo: '', hourlyRate: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => clientsService.subscribe(setClients), [])
  useEffect(() => {
    if (!clientId) { setRates([]); return }
    return clientRatesService.subscribe(setRates, [where('clientId', '==', clientId)])
  }, [clientId])

  const sorted = useMemo(() => [...rates].sort((a, b) => b.validFrom.localeCompare(a.validFrom)), [rates])
  const selectedClient = useMemo(() => clients.find((c) => c.id === clientId), [clients, clientId])
  const today = toDateStr(Date.now())
  const isCurrent = (r: ClientRate) => r.validFrom <= today && today <= (r.validTo || '9999-12-31')

  if (!profile) return null

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy || !clientId) return
    const candidate = { clientId, hourlyRate: Number(form.hourlyRate), validFrom: form.validFrom, validTo: form.validTo }
    const problem = validateRatePeriod(rates, candidate)
    if (problem) { setError(problem); return }
    setBusy(true); setError('')
    try {
      await clientRatesService.create({ ...candidate, createdAt: Date.now(), createdBy: profile.id })
      setForm({ validFrom: '', validTo: '', hourlyRate: '' })
    } catch (err) {
      console.error('Error al guardar tarifa:', err)
      setError('No se pudo guardar la tarifa. Verifica tus permisos.')
    } finally { setBusy(false) }
  }

  const handleDelete = async (r: ClientRate) => {
    if (!window.confirm(`¿Eliminar la tarifa de ${formatMoney(r.hourlyRate)}/h (${r.validFrom} → ${r.validTo || 'sin fin'})?`)) return
    try { await clientRatesService.remove(r.id) } catch { setError('No se pudo eliminar la tarifa.') }
  }

  return (
    <div className="rates-page-slate slate-full-page">
      <div className="rp-container">
        <div className="rp-header">
          <div>
            <h1 className="rp-title">Tarifas por cliente</h1>
            <p className="rp-subtitle">
              Precio por hora que se cobra a cada cliente. El cobro estimado usa la tarifa vigente en la fecha en que se trabajó.
            </p>
          </div>
          {selectedClient && (
            <span className="rp-client-badge">
              Cliente: {selectedClient.name}
            </span>
          )}
        </div>

        <div className="rp-selector-card">
          <div className="rp-selector-group">
            <label className="rp-label" htmlFor="rp-client-select">
              Cliente a configurar
            </label>
            <select
              id="rp-client-select"
              className="rp-select"
              value={clientId}
              onChange={(e) => { setClientId(e.target.value); setError('') }}
            >
              <option value="">Selecciona un cliente…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        {!clientId && (
          <div className="rp-empty-placeholder">
            <strong>Selecciona un cliente para administrar sus tarifas</strong>
            <span>Podrás consultar su historial de precios por hora y registrar nuevas vigencias.</span>
          </div>
        )}

        {clientId && (
          <>
            <form className="rp-form-card" onSubmit={handleAdd}>
              <h2 className="rp-form-title">Registrar nueva tarifa</h2>
              <div className="rp-form-grid">
                <label className="rp-field">
                  <span className="rp-label">Desde</span>
                  <input
                    className="rp-input"
                    type="date"
                    value={form.validFrom}
                    onChange={(e) => setForm({ ...form, validFrom: e.target.value })}
                    required
                  />
                </label>

                <label className="rp-field">
                  <span className="rp-label">Hasta (opcional)</span>
                  <input
                    className="rp-input"
                    type="date"
                    value={form.validTo}
                    onChange={(e) => setForm({ ...form, validTo: e.target.value })}
                  />
                </label>

                <label className="rp-field">
                  <span className="rp-label">Tarifa por hora (MXN)</span>
                  <div className="rp-input-wrapper">
                    <span className="rp-currency-prefix">$</span>
                    <input
                      className="rp-input has-prefix"
                      type="number"
                      min="1"
                      step="0.01"
                      placeholder="Ej. 450"
                      value={form.hourlyRate}
                      onChange={(e) => setForm({ ...form, hourlyRate: e.target.value })}
                      required
                    />
                  </div>
                </label>

                <button type="submit" className="rp-btn-primary" disabled={busy}>
                  {busy ? 'Agregando...' : 'Agregar tarifa'}
                </button>
              </div>
            </form>

            {error && <p role="alert" className="rp-alert-error">{error}</p>}

            <div className="rp-table-card">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Desde</th>
                    <th>Hasta</th>
                    <th className="num">Tarifa / hora</th>
                    <th>Estado</th>
                    <th style={{ width: 120 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.length === 0 && (
                    <tr>
                      <td colSpan={5} className="rp-empty-row">
                        Este cliente todavía no tiene tarifas. Sus horas no se incluirán en el cobro estimado.
                      </td>
                    </tr>
                  )}
                  {sorted.map((r) => {
                    const current = isCurrent(r)
                    return (
                      <tr key={r.id}>
                        <td data-label="Desde">{r.validFrom}</td>
                        <td data-label="Hasta">{r.validTo || 'Sin fin'}</td>
                        <td className="num" data-label="Tarifa / hora">
                          <span className="rp-rate-amount">{formatMoney(r.hourlyRate)}</span>
                        </td>
                        <td data-label="Estado">
                          {current ? (
                            <span className="rp-pill-active">Vigente</span>
                          ) : (
                            <span className="rp-pill-inactive">Inactiva</span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="rp-delete-btn"
                            onClick={() => handleDelete(r)}
                          >
                            Eliminar
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}