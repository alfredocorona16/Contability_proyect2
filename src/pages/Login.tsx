import React, { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth, homeRouteForRole } from '../hooks/useAuth'
import { doc, getDoc } from 'firebase/firestore'
import { db, auth } from '../firebase/config'

function loginErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ''
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(code)) {
    return 'Correo o contraseña incorrectos.'
  }
  if (code === 'auth/too-many-requests') return 'Demasiados intentos. Espera unos minutos o restablece tu contraseña.'
  if (code === 'auth/user-disabled') return 'Esta cuenta está deshabilitada.'
  if (code === 'auth/network-request-failed') return 'Sin conexión. Revisa tu internet.'
  if (code === 'permission-denied') return 'Tus credenciales son correctas, pero no se pudo leer tu perfil. Revisa las reglas de Firestore.'
  if (code.startsWith('auth/')) return `No se pudo iniciar sesión (${code}).`
  return 'No se pudo iniciar sesión. Inténtalo de nuevo.'
}

export default function Login() {
  const { login, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const locationState = location.state as { error?: string } | null

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(locationState?.error ?? null)
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await login(email.trim(), password)
      const uid = auth.currentUser?.uid
      if (uid) {
        const snap = await getDoc(doc(db, 'users', uid))
        if (!snap.exists()) {
          await logout()
          setError('Tus credenciales son correctas, pero tu cuenta no tiene perfil en el sistema. Avisa a un administrador.')
          return
        }
        const userRole = snap.data().role as Parameters<typeof homeRouteForRole>[0]
        navigate(homeRouteForRole(userRole), { replace: true })
      }
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string }
      console.error('Firebase Auth error:', firebaseErr?.code, firebaseErr?.message, err)
      setError(loginErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modern-login-wrapper">
      <style>{`
        .modern-login-wrapper {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: radial-gradient(circle at top, #1e293b 0%, #0f172a 55%, #020617 100%);
          padding: 1.5rem;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          color: #f8fafc;
        }

        .modern-login-shell {
          width: 100%;
          max-width: 960px;
          display: grid;
          grid-template-columns: 1fr 1fr;
          background: #0f172a;
          border: 1px solid rgba(194, 163, 84, 0.22);
          border-radius: 24px;
          overflow: hidden;
          box-shadow: 0 28px 60px -15px rgba(0, 0, 0, 0.75);
        }

        .modern-login-left {
          padding: 3rem 2.75rem;
          display: flex;
          flex-direction: column;
          justify-content: center;
          background: #0f172a;
        }

        .modern-brand {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          margin-bottom: 1.5rem;
          background: transparent;
        }

        .modern-brand img {
          height: 82px;
          width: auto;
          object-fit: contain;
          background: transparent;
          border: none;
          box-shadow: none;
        }

        .modern-login-title {
          font-size: 1.85rem;
          font-weight: 700;
          margin: 0 0 0.4rem 0;
          color: #ffffff;
          letter-spacing: -0.02em;
        }

        .modern-login-subtitle {
          font-size: 0.92rem;
          color: #94a3b8;
          margin: 0 0 2rem 0;
        }

        .modern-error-box {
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
          animation: shakeIn 0.3s ease;
        }

        @keyframes shakeIn {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-4px); }
          75% { transform: translateX(4px); }
        }

        .modern-field {
          margin-bottom: 1.25rem;
        }

        .modern-field-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 0.45rem;
        }

        .modern-label {
          font-size: 0.85rem;
          font-weight: 500;
          color: #cbd5e1;
        }

        .modern-input-group {
          position: relative;
          display: flex;
          align-items: center;
        }

        .modern-input-icon {
          position: absolute;
          left: 0.95rem;
          color: #9e813b;
          pointer-events: none;
          display: flex;
          align-items: center;
          transition: color 0.2s ease;
        }

        .modern-input {
          width: 100%;
          padding: 0.78rem 2.75rem 0.78rem 2.65rem;
          background: #1e293b;
          border: 1px solid rgba(194, 163, 84, 0.3);
          border-radius: 12px;
          color: #f8fafc;
          font-size: 0.95rem;
          transition: all 0.2s ease;
          outline: none;
          box-sizing: border-box;
        }

        .modern-input::placeholder {
          color: #64748b;
        }

        .modern-input:hover {
          border-color: rgba(194, 163, 84, 0.55);
        }

        .modern-input:focus {
          border-color: #c2a354;
          background: #1e293b;
          box-shadow: 0 0 0 3px rgba(194, 163, 84, 0.18);
        }

        .modern-input-group:focus-within .modern-input-icon {
          color: #d8bd75;
        }

        .modern-toggle-pass {
          position: absolute;
          right: 0.85rem;
          background: none;
          border: none;
          color: #94a3b8;
          cursor: pointer;
          padding: 0.25rem;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 6px;
          transition: color 0.2s;
        }

        .modern-toggle-pass:hover {
          color: #c2a354;
        }

        .modern-forgot-link {
          font-size: 0.82rem;
          color: #c2a354;
          text-decoration: none;
          font-weight: 500;
          transition: color 0.2s;
        }

        .modern-forgot-link:hover {
          color: #d8bd75;
          text-decoration: underline;
        }

        .modern-submit-btn {
          width: 100%;
          margin-top: 0.75rem;
          padding: 0.88rem 1.25rem;
          background: linear-gradient(135deg, #0284c7 0%, #2563eb 100%);
          color: #ffffff;
          border: 1px solid rgba(194, 163, 84, 0.4);
          border-radius: 12px;
          font-size: 0.98rem;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.5rem;
          transition: transform 0.15s ease, box-shadow 0.2s ease, border-color 0.2s ease, opacity 0.2s ease;
          box-shadow: 0 10px 20px -5px rgba(37, 99, 235, 0.45);
        }

        .modern-submit-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          border-color: #d8bd75;
          box-shadow: 0 14px 24px -5px rgba(37, 99, 235, 0.65);
        }

        .modern-submit-btn:active:not(:disabled) {
          transform: translateY(0);
        }

        .modern-submit-btn:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }

        .modern-spinner {
          width: 18px;
          height: 18px;
          border: 2.5px solid rgba(255, 255, 255, 0.3);
          border-top-color: #ffffff;
          border-radius: 50%;
          animation: spin 0.75s linear infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .modern-login-right {
          background: linear-gradient(155deg, #0284c7 0%, #1d4ed8 55%, #0f172a 100%);
          padding: 2.75rem 2.5rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          position: relative;
        }

        .modern-right-badge {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          background: linear-gradient(145deg, rgba(194, 163, 84, 0.26) 0%, rgba(158, 129, 59, 0.34) 100%);
          border: 1px solid rgba(194, 163, 84, 0.65);
          box-shadow: 0 8px 20px -4px rgba(15, 23, 42, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          color: #d8bd75;
          font-size: 1.55rem;
          font-weight: 800;
        }

        .modern-right-card {
          background: rgba(15, 23, 42, 0.46);
          border: 1px solid rgba(194, 163, 84, 0.28);
          backdrop-filter: blur(8px);
          border-radius: 18px;
          padding: 1.85rem 1.75rem;
          margin-top: 2rem;
        }

        .modern-right-title {
          font-size: 1.4rem;
          font-weight: 700;
          color: #ffffff;
          line-height: 1.3;
          margin: 0 0 0.85rem 0;
        }

        .modern-right-desc {
          font-size: 0.9rem;
          color: #cbd5e1;
          line-height: 1.55;
          margin: 0 0 1.4rem 0;
        }

        .modern-right-list {
          list-style: none;
          padding: 0;
          margin: 0;
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
        }

        .modern-right-list li {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          font-size: 0.86rem;
          color: #e2e8f0;
        }

        .modern-check-icon {
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: rgba(194, 163, 84, 0.22);
          border: 1px solid rgba(194, 163, 84, 0.5);
          color: #d8bd75;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        @media (max-width: 820px) {
          .modern-login-shell {
            grid-template-columns: 1fr;
            max-width: 440px;
          }
          .modern-login-right {
            display: none;
          }
          .modern-login-left {
            padding: 2.25rem 1.75rem;
          }
        }
      `}</style>

      <div className="modern-login-shell">
        <div className="modern-login-left">
          <div className="modern-brand">
            <img
              src="/logo-tpa.png"
              alt="Logo TPA"
              onError={(e) => {
                e.currentTarget.style.display = 'none'
              }}
            />
          </div>

          <h1 className="modern-login-title">Bienvenido de nuevo</h1>
          <p className="modern-login-subtitle">Plataforma de gestión contable y fiscal</p>

          {error && (
            <div className="modern-error-box" role="alert">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: '2px' }}>
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="modern-field">
              <div className="modern-field-header">
                <label className="modern-label" htmlFor="login-email">Correo electrónico</label>
              </div>
              <div className="modern-input-group">
                <span className="modern-input-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                </span>
                <input
                  id="login-email"
                  className="modern-input"
                  type="email"
                  placeholder="nombre@despacho.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="modern-field">
              <div className="modern-field-header">
                <label className="modern-label" htmlFor="login-password">Contraseña</label>
                <Link className="modern-forgot-link" to="/forgot-password">
                  ¿Olvidaste tu contraseña?
                </Link>
              </div>
              <div className="modern-input-group">
                <span className="modern-input-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </span>
                <input
                  id="login-password"
                  className="modern-input"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="modern-toggle-pass"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPassword ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <button type="submit" className="modern-submit-btn" disabled={busy}>
              {busy ? (
                <>
                  <span className="modern-spinner" />
                  <span>Ingresando…</span>
                </>
              ) : (
                <>
                  <span>Ingresar al panel</span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                </>
              )}
            </button>
          </form>
        </div>

        <div className="modern-login-right">
          <div className="modern-right-badge">$</div>

          <div className="modern-right-card">
            <h2 className="modern-right-title">
              Control de horas y precisión contable en un solo lugar
            </h2>
            <p className="modern-right-desc">
              Administra tiempos por cliente, supervisa obligaciones fiscales y mantén el control operativo de tu equipo.
            </p>
            <ul className="modern-right-list">
              <li>
                <span className="modern-check-icon">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <span>Registro de tiempos y productividad por proyecto</span>
              </li>
              <li>
                <span className="modern-check-icon">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <span>Acceso seguro basado en roles de usuario</span>
              </li>
              <li>
                <span className="modern-check-icon">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <span>Seguimiento contable y fiscal en tiempo real</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}