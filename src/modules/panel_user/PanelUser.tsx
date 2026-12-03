import { useState, useEffect, useRef } from "react";
import { getAuth, updatePassword, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, doc, updateDoc } from "firebase/firestore";
import { useAuth } from "../../hooks/useAuth";
import { initials } from "../../services/period";
import "./PanelUser.css";

interface PanelUserProps {
  isForced?: boolean;
  onSuccessChange?: () => void;
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function PanelUser({ isForced, onSuccessChange }: PanelUserProps) {
  const { profile } = useAuth();
  const [showSecurityForm, setShowSecurityForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const profileCardRef = useRef<HTMLDivElement>(null);
  const db = getFirestore();

  const closeSecurityForm = () => {
    setShowSecurityForm(false);
    setError("");
    setMensaje("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
  };

  const toggleSecurityForm = () => {
    if (showSecurityForm) {
      closeSecurityForm();
    } else {
      setShowSecurityForm(true);
    }
  };

  useEffect(() => {
    if (!showSecurityForm) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        profileCardRef.current &&
        !profileCardRef.current.contains(event.target as Node)
      ) {
        closeSecurityForm();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showSecurityForm]);

  const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setMensaje("");

    if (newPassword !== confirmPassword) {
      return setError("Las nuevas contraseñas no coinciden.");
    }

    if (newPassword.length < 8) {
      return setError("La contraseña debe tener al menos 8 caracteres.");
    }

    setBusy(true);
    const auth = getAuth();
    const user = auth.currentUser;

    if (user && user.email) {
      try {
        await signInWithEmailAndPassword(auth, user.email, currentPassword);
        // Como el usuario acaba de iniciar sesión con su contraseña temporal,
        // la sesión es reciente y podemos actualizar la contraseña directamente.
        await updatePassword(user, newPassword);

        // Si es un acceso forzado, desactivamos el bloqueo en Firestore
        if (isForced) {
          await updateDoc(doc(db, "users", user.uid), {
            mustChangePassword: false
          });
          if (onSuccessChange) onSuccessChange(); // Desbloquea la PWA al instante
        } else {
          setMensaje("¡Contraseña actualizada con éxito!");
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
        }
      } catch (err: any) {
        console.error(err);
        setError("Error al actualizar la contraseña. Por favor, vuelve a iniciar sesión e inténtalo de nuevo.");
      } finally {
        setBusy(false);
      }
    } else {
      setBusy(false);
    }
  };

  if (!isForced) {
    return (
      <div className="panel-user-slate">
        <div className="pu-container">
          <h1 className="pu-title">Mi Perfil</h1>
          <p className="pu-subtitle">Información general de tu cuenta y configuración de seguridad</p>

          {/* Tarjeta principal con banner superior + fila de 4 columnas */}
          <div ref={profileCardRef} className="pu-card">
            <div className="pu-banner">
              <div className="pu-identity">
                <div className="pu-avatar">
                  {profile ? initials(profile.name) : "U"}
                </div>
                <div>
                  <h2 className="pu-name">{profile?.name || "Usuario"}</h2>
                  <p className="pu-muted" style={{ margin: "4px 0 0 0", fontSize: "0.95rem" }}>
                    {profile?.position || "Sin puesto asignado"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="pu-btn-toggle-section"
                onClick={toggleSecurityForm}
                aria-expanded={showSecurityForm}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <span>{showSecurityForm ? "Ocultar seguridad" : "Cambiar contraseña"}</span>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{
                    transform: showSecurityForm ? "rotate(180deg)" : "rotate(0deg)",
                    transition: "transform 0.2s ease"
                  }}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
            </div>

            {/* Fila horizontal de 4 datos */}
            <div className="pu-info-grid">
              <div className="pu-info-item">
                <span className="pu-info-label">Correo electrónico</span>
                <strong className="pu-value">{profile?.email || "—"}</strong>
              </div>

              <div className="pu-info-item">
                <span className="pu-info-label">Teléfono</span>
                <strong className="pu-value">{profile?.phone || "—"}</strong>
              </div>

              <div className="pu-info-item">
                <span className="pu-info-label">Rol en el sistema</span>
                <strong className="pu-value">{profile?.role || "—"}</strong>
              </div>

              <div className="pu-info-item">
                <span className="pu-info-label">Estado</span>
                <span className={"pu-pill " + (profile?.active ? "pu-pill-ok" : "pu-pill-off")}>
                  {profile?.active ? "Activo" : "Inactivo"}
                </span>
              </div>
            </div>

            {/* Panel desplegable de Seguridad y Contraseña */}
            {showSecurityForm && (
              <div className="pu-security-drawer">
                <h3 className="pu-section-title">Seguridad y Contraseña</h3>
                <p className="pu-muted" style={{ fontSize: "0.9rem", margin: "0 0 1.25rem 0" }}>
                  Si deseas actualizar tu contraseña actual por motivos de seguridad, ingresa los datos a continuación.
                </p>

                <form onSubmit={handleUpdatePassword}>
                  <div className="pu-form-grid">
                    <label className="pu-field">
                      <span className="pu-label">Contraseña actual</span>
                      <div className="pu-input-wrapper">
                        <input
                          className="pu-input"
                          type={showCurrent ? "text" : "password"}
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Contraseña actual"
                          required
                        />
                        <button
                          type="button"
                          className="pu-toggle-visibility"
                          onClick={() => setShowCurrent(!showCurrent)}
                          aria-label="Mostrar u ocultar contraseña actual"
                        >
                          <EyeIcon visible={showCurrent} />
                        </button>
                      </div>
                    </label>

                    <label className="pu-field">
                      <span className="pu-label">Nueva contraseña (mín. 8)</span>
                      <div className="pu-input-wrapper">
                        <input
                          className="pu-input"
                          type={showNew ? "text" : "password"}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Nueva contraseña"
                          required
                        />
                        <button
                          type="button"
                          className="pu-toggle-visibility"
                          onClick={() => setShowNew(!showNew)}
                          aria-label="Mostrar u ocultar nueva contraseña"
                        >
                          <EyeIcon visible={showNew} />
                        </button>
                      </div>
                    </label>

                    <label className="pu-field">
                      <span className="pu-label">Confirmar nueva contraseña</span>
                      <div className="pu-input-wrapper">
                        <input
                          className="pu-input"
                          type={showConfirm ? "text" : "password"}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repite la contraseña"
                          required
                        />
                        <button
                          type="button"
                          className="pu-toggle-visibility"
                          onClick={() => setShowConfirm(!showConfirm)}
                          aria-label="Mostrar u ocultar confirmación de contraseña"
                        >
                          <EyeIcon visible={showConfirm} />
                        </button>
                      </div>
                    </label>
                  </div>

                  {error && <div className="pu-alert-error">{error}</div>}
                  {mensaje && <div className="pu-alert-success">{mensaje}</div>}

                  <div style={{ marginTop: "1.25rem", display: "flex", justifyContent: "flex-end" }}>
                    <button className="pu-btn" type="submit" disabled={busy}>
                      {busy ? "Actualizando..." : "Actualizar contraseña"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel-user-slate" style={{ minHeight: "auto", borderRadius: "12px" }}>
      <div className="pu-card" style={{ padding: "2rem" }}>
        <h3 className="pu-section-title">Cambiar contraseña obligatoria</h3>
        <form onSubmit={handleUpdatePassword} style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "15px" }}>
          <label className="pu-field">
            <span className="pu-label">Contraseña actual (temporal asignada)</span>
            <input
              className="pu-input"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </label>

          <label className="pu-field">
            <span className="pu-label">Nueva contraseña</span>
            <input
              className="pu-input"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </label>

          <label className="pu-field">
            <span className="pu-label">Confirmar nueva contraseña</span>
            <input
              className="pu-input"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </label>

          {error && <div className="pu-alert-error">{error}</div>}
          {mensaje && <div className="pu-alert-success">{mensaje}</div>}

          <button className="pu-btn" type="submit">Guardar y desbloquear sistema</button>
        </form>
      </div>
    </div>
  );
}