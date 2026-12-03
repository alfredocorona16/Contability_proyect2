import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function ForgotPassword() {
  const { resetPassword } = useAuth()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await resetPassword(email)
      setSent(true)
    } catch {
      setError('No se pudo enviar el correo de recuperación. Verifica que el correo esté registrado.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modern-forgot-wrapper">
      <style>{`
        .modern-forgot-wrapper {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: radial-gradient(circle at top, #1e293b 0%, #0f172a 55%, #020617 100%);
          padding: 1.5rem;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          color: #f8fafc;
        }

        .modern-forgot-card {
          width: 100%;
          max-width: 440px;
          background: #0f172a;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 24px;
          padding: 2.75rem 2.5rem;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.65);
        }

        .modern-forgot-brand {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          margin-bottom: 1.75rem;
        }

        .modern-forgot-brand img {
          height: 44px;
          width: auto;
          object-fit: contain;
          border-radius: 8px;
        }

        .modern-forgot-badge {
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          font-size: 0.75rem;
          font-weight: 600;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #38bdf8;
          background: rgba(56, 189, 248, 0.1);
          border: 1px solid rgba(56, 189, 248, 0.25);
          padding: 0.35rem 0.75rem;
          border-radius: 999px;
        }

        .modern-forgot-title {
          font-size: 1.8rem;
          font-weight: 700;
          margin: 0 0 0.4rem 0;
          color: #ffffff;
          letter-spacing: -0.02em;
        }

        .modern-forgot-subtitle {
          font-size: 0.92rem;
          color: #94a3b8;
          line-height: 1.5;
          margin: 0 0 2rem 0;
        }

        .modern-forgot-error {
          display: flex;
          align-items: flex-start;
          gap: 0.65rem;
          background: rgba(239, 68, 68, 0.12);
          border: 1px solid rgba(239, 68, 68, 0.35);
          color: #fca5a5;
          padding: 0.85rem 1rem;
          border-radius: 12px;
          font-size: 0.875rem;
          line-height: 1.4;
          margin-bottom: 1.5rem;
          animation: forgotShakeIn 0.3s ease;
        }

        @keyframes forgotShakeIn {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-4px); }
          75% { transform: translateX(4px); }
        }

        .modern-forgot-success {
          background: rgba(16, 185, 129, 0.12);
          border: 1px solid rgba(16, 185, 129, 0.35);
          border-radius: 14px;
          padding: 1.15rem 1.25rem;
          margin-bottom: 1.5rem;
        }

        .modern-forgot-success-header {
          display: flex;
          align-items: center;
          gap: 0.55rem;
          color: #34d399;
          font-weight: 600;
          font-size: 0.95rem;
          margin-bottom: 0.4rem;
        }

        .modern-forgot-success-text {
          color: #cbd5e1;
          font-size: 0.87rem;
          line-height: 1.5;
          margin: 0;
        }

        .modern-forgot-field {
          margin-bottom: 1.25rem;
        }

        .modern-forgot-field-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 0.45rem;
        }

        .modern-forgot-label {
          font-size: 0.85rem;
          font-weight: 500;
          color: #cbd5e1;
        }

        .modern-forgot-back-link {
          font-size: 0.82rem;
          color: #38bdf8;
          text-decoration: none;
          font-weight: 500;
          transition: color 0.2s;
        }

        .modern-forgot-back-link:hover {
          color: #7dd3fc;
          text-decoration: underline;
        }

        .modern-forgot-input-group {
          position: relative;
          display: flex;
          align-items: center;
        }

        .modern-forgot-input-icon {
          position: absolute;
          left: 0.95rem;
          color: #64748b;
          pointer-events: none;
          display: flex;
          align-items: center;
        }

        .modern-forgot-input {
          width: 100%;
          padding: 0.78rem 1rem 0.78rem 2.65rem;
          background: #1e293b;
          border: 1px solid #334155;
          border-radius: 12px;
          color: #f8fafc;
          font-size: 0.95rem;
          transition: all 0.2s ease;
          outline: none;
          box-sizing: border-box;
        }

        .modern-forgot-input::placeholder {
          color: #64748b;
        }

        .modern-forgot-input:focus {
          border-color: #38bdf8;
          background: #1e293b;
          box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.15);
        }

        .modern-forgot-btn {
          width: 100%;
          margin-top: 0.75rem;
          padding: 0.85rem 1.25rem;
          background: linear-gradient(135deg, #0284c7 0%, #2563eb 100%);
          color: #ffffff;
          border: none;
          border-radius: 12px;
          font-size: 0.98rem;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.5rem;
          transition: transform 0.15s ease, box-shadow 0.2s ease, opacity 0.2s ease;
          box-shadow: 0 10px 20px -5px rgba(37, 99, 235, 0.45);
        }

        .modern-forgot-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 14px 24px -5px rgba(37, 99, 235, 0.6);
        }

        .modern-forgot-btn:active:not(:disabled) {
          transform: translateY(0);
        }

        .modern-forgot-btn:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }

        .modern-forgot-spinner {
          width: 18px;
          height: 18px;
          border: 2.5px solid rgba(255, 255, 255, 0.3);
          border-top-color: #ffffff;
          border-radius: 50%;
          animation: forgotSpin 0.75s linear infinite;
        }

        @keyframes forgotSpin {
          to { transform: rotate(360deg); }
        }

        @media (max-width: 480px) {
          .modern-forgot-card {
            padding: 2rem 1.5rem;
          }
        }
      `}</style>

      <div className="modern-forgot-card">
        <div className="modern-forgot-brand">
          <img
            src="/logo.png"
            alt="Logo"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
          <span className="modern-forgot-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            TimeTracker Pro
          </span>
        </div>

        <h1 className="modern-forgot-title">Recuperar contraseña</h1>
        <p className="modern-forgot-subtitle">Plataforma de gestión contable y fiscal</p>

        {error && (
          <div className="modern-forgot-error" role="alert">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: '2px' }}>
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        {sent ? (
          <>
            <div className="modern-forgot-success" role="status">
              <div className="modern-forgot-success-header">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                  <polyline points="22 4 12 14.01 9 11.01" />
                </svg>
                <span>Enlace enviado</span>
              </div>
              <p className="modern-forgot-success-text">
                Revisa tu bandeja de entrada en <strong>{email}</strong> para continuar con el restablecimiento de tu contraseña.
              </p>
            </div>

            <Link className="modern-forgot-btn" to="/login" style={{ textDecoration: 'none' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
              <span>Volver a iniciar sesión</span>
            </Link>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="modern-forgot-field">
              <div className="modern-forgot-field-header">
                <label className="modern-forgot-label" htmlFor="forgot-email">Correo electrónico</label>
                <Link className="modern-forgot-back-link" to="/login">
                  Volver al login
                </Link>
              </div>
              <div className="modern-forgot-input-group">
                <span className="modern-forgot-input-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                </span>
                <input
                  id="forgot-email"
                  className="modern-forgot-input"
                  type="email"
                  placeholder="nombre@despacho.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            <button type="submit" className="modern-forgot-btn" disabled={busy}>
              {busy ? (
                <>
                  <span className="modern-forgot-spinner" />
                  <span>Enviando enlace…</span>
                </>
              ) : (
                <>
                  <span>Enviar enlace</span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}