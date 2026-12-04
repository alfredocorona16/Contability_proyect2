import React, { useEffect, useMemo, useState } from "react";
import { collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { db } from "../../firebase/config";

interface RawUserDoc {
  name?: string;
  fullName?: string;
  displayName?: string;
  email?: string;
  role?: string;
  userRole?: string;
  roles?: string[];
  active?: boolean;
  isActive?: boolean;
  assignedAdminId?: string | null;
  adminId?: string | null;
}

interface UserRecord {
  id: string;
  name: string;
  email?: string;
  role: string;
  rawRole: string;
  active: boolean;
  assignedAdminId: string | null;
}

interface ActivityRecord {
  id: string;
  userId: string;
  title: string;
  source: string;
  domain?: string | null;
  duration: number;
  startTime: number;
  clientId?: string | null;
  process?: string | null;
  processes?: string[] | null;
}

function normalizeText(value?: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

function resolveCanonicalRole(data: RawUserDoc): { canonical: string; raw: string } {
  const candidates = [
    data.role,
    data.userRole,
    ...(Array.isArray(data.roles) ? data.roles : []),
  ].filter(Boolean) as string[];

  const raw = candidates[0] || "";
  const upperCandidates = candidates.map(normalizeText);

  if (
    upperCandidates.some((r) =>
      ["ADMIN", "ADMINISTRADOR", "ADMIN_GENERAL", "ADMINISTRATOR"].includes(r)
    )
  ) {
    return { canonical: "ADMIN", raw };
  }

  if (
    upperCandidates.some((r) =>
      ["SUPERUSER", "SUPER_USER", "SUPERADMIN", "SUPER_ADMIN"].includes(r)
    )
  ) {
    return { canonical: "SUPERUSER", raw };
  }

  if (
    upperCandidates.some((r) =>
      ["SUPERVISOR", "SUPERVISORA"].includes(r)
    )
  ) {
    return { canonical: "SUPERVISOR", raw };
  }

  if (
    upperCandidates.some((r) =>
      ["OPERATOR", "OPERADOR", "OPERADORA", "COLABORADOR", "COLABORADORA", "USER"].includes(r)
    )
  ) {
    return { canonical: "OPERATOR", raw };
  }

  return { canonical: normalizeText(raw) || "SIN_ROL", raw };
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatStartDate(startTime?: number): string {
  if (!startTime) return "—";
  const date = new Date(startTime);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("es-MX", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const SuperuserHierarchyPanel: React.FC = () => {
  const [allUsers, setAllUsers] = useState<UserRecord[]>([]);
  const [admins, setAdmins] = useState<UserRecord[]>([]);
  const [operators, setOperators] = useState<UserRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedUser, setSelectedUser] = useState<UserRecord | null>(null);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(true);
  const [loadingActivities, setLoadingActivities] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadUsers = async () => {
    setLoadingUsers(true);
    setErrorMsg(null);
    try {
      const snap = await getDocs(collection(db, "users"));
      const combined: UserRecord[] = [];
      const adminList: UserRecord[] = [];
      const opList: UserRecord[] = [];

      snap.forEach((d) => {
        const data = d.data() as RawUserDoc;
        const { canonical, raw } = resolveCanonicalRole(data);
        const displayName =
          data.name || data.fullName || data.displayName || data.email || d.id;
        const isActive =
          typeof data.active === "boolean"
            ? data.active
            : typeof data.isActive === "boolean"
              ? data.isActive
              : true;

        const record: UserRecord = {
          id: d.id,
          name: displayName,
          email: data.email,
          role: canonical,
          rawRole: raw,
          active: isActive,
          assignedAdminId: data.assignedAdminId ?? data.adminId ?? null,
        };

        combined.push(record);
        if (canonical === "ADMIN") adminList.push(record);
        if (canonical === "OPERATOR") opList.push(record);
      });

      const byLabel = (a: UserRecord, b: UserRecord) =>
        a.name.localeCompare(b.name, "es", { sensitivity: "base" });

      combined.sort(byLabel);
      adminList.sort(byLabel);
      opList.sort(byLabel);

      setAllUsers(combined);
      setAdmins(adminList);
      setOperators(opList);
    } catch (err) {
      console.error("Error al cargar usuarios:", err);
      setErrorMsg(
        "No se pudieron cargar los usuarios desde Firestore. Revisa permisos o conexión."
      );
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const filteredAdmins = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return admins;
    return admins.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.email || "").toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q)
    );
  }, [admins, searchTerm]);

  const filteredOperators = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return operators;
    return operators.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.email || "").toLowerCase().includes(q) ||
        o.id.toLowerCase().includes(q)
    );
  }, [operators, searchTerm]);

  const handleAssignAdmin = async (operatorId: string, newAdminId: string) => {
    setSavingId(operatorId);
    setSavedId(null);
    setErrorMsg(null);
    try {
      const nextAdminId = newAdminId || null;
      await updateDoc(doc(db, "users", operatorId), {
        assignedAdminId: nextAdminId,
      });
      setOperators((prev) =>
        prev.map((op) =>
          op.id === operatorId ? { ...op, assignedAdminId: nextAdminId } : op
        )
      );
      setSavedId(operatorId);
      setTimeout(() => {
        setSavedId((curr) => (curr === operatorId ? null : curr));
      }, 2000);
    } catch (err) {
      console.error("Error al asignar colaborador:", err);
      setErrorMsg("No se pudo guardar la asignación del colaborador.");
    } finally {
      setSavingId(null);
    }
  };

  const handleViewHistory = async (user: UserRecord) => {
    setSelectedUser(user);
    setActivities([]);
    setLoadingActivities(true);
    setErrorMsg(null);
    try {
      const q = query(collection(db, "activities"), where("userId", "==", user.id));
      const snap = await getDocs(q);
      const list: ActivityRecord[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<ActivityRecord, "id">) });
      });
      list.sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0));
      setActivities(list);
    } catch (err) {
      console.error("Error al cargar historial:", err);
      setErrorMsg("No se pudo cargar el historial de este usuario.");
    } finally {
      setLoadingActivities(false);
    }
  };

  if (selectedUser) {
    const totalSeconds = activities.reduce(
      (acc, act) => acc + (Number(act.duration) || 0),
      0
    );

    return (
      <div className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">
              Historial de: {selectedUser.name}
            </h2>
            <p className="text-sm opacity-75">
              {activities.length} registro(s) · Tiempo acumulado:{" "}
              {formatDuration(totalSeconds)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedUser(null);
              setActivities([]);
              setErrorMsg(null);
            }}
            className="px-4 py-2 rounded bg-slate-700 hover:bg-slate-600 text-white text-sm"
          >
            Volver al panel general
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded border border-red-500/40 bg-red-500/10 text-sm">
            {errorMsg}
          </div>
        )}

        {loadingActivities ? (
          <p className="text-sm opacity-70">Cargando historial...</p>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-700">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="p-3">Fecha / Hora</th>
                  <th className="p-3">Actividad</th>
                  <th className="p-3">Origen</th>
                  <th className="p-3">Proceso</th>
                  <th className="p-3 text-right">Duración</th>
                </tr>
              </thead>
              <tbody>
                {activities.map((act) => {
                  const secs = Number(act.duration) || 0;
                  const extraProcesses =
                    Array.isArray(act.processes) && act.processes.length > 1
                      ? ` (${act.processes.join(", ")})`
                      : "";
                  return (
                    <tr key={act.id} className="border-b border-slate-800">
                      <td className="p-3 whitespace-nowrap">
                        {formatStartDate(act.startTime)}
                      </td>
                      <td className="p-3">{act.title || "Sin título"}</td>
                      <td className="p-3">{act.domain || act.source || "—"}</td>
                      <td className="p-3">
                        {act.process ? `${act.process}${extraProcesses}` : "—"}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {formatDuration(secs)}{" "}
                        <span className="opacity-65">({secs}s)</span>
                      </td>
                    </tr>
                  );
                })}
                {activities.length === 0 && !errorMsg && (
                  <tr>
                    <td colSpan={5} className="p-4 text-center opacity-70">
                      Sin registros de actividad.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Administradores y Colaboradores</h2>
          <p className="text-sm opacity-75">
            Visualiza a todos los administradores ({admins.length}), asigna
            colaboradores ({operators.length}) y consulta cualquier historial.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nombre o correo..."
            className="px-3 py-1.5 rounded bg-slate-800 border border-slate-600 text-sm"
          />
          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={loadingUsers}
            className="px-3 py-1.5 rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white text-sm"
          >
            {loadingUsers ? "Actualizando..." : "Actualizar"}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-red-500/40 bg-red-500/10 text-sm">
          {errorMsg}
        </div>
      )}

      {loadingUsers ? (
        <p className="text-sm opacity-70">Cargando usuarios...</p>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {filteredAdmins.map((admin) => {
              const team = operators.filter(
                (op) => op.assignedAdminId === admin.id
              );
              return (
                <div
                  key={admin.id}
                  className="p-4 rounded border border-slate-700 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold">{admin.name}</p>
                        {!admin.active && (
                          <span className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                            Inactivo
                          </span>
                        )}
                      </div>
                      <p className="text-xs opacity-70">
                        {admin.email ? `${admin.email} · ` : ""}
                        Administrador ({team.length} colaborador
                        {team.length === 1 ? "" : "es"})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleViewHistory(admin)}
                      className="px-3 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white text-sm"
                    >
                      Ver historial
                    </button>
                  </div>

                  <ul className="space-y-2">
                    {team.map((op) => (
                      <li
                        key={op.id}
                        className="flex items-center justify-between text-sm border-t border-slate-800 pt-2"
                      >
                        <span>{op.name}</span>
                        <button
                          type="button"
                          onClick={() => void handleViewHistory(op)}
                          className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs"
                        >
                          Ver historial
                        </button>
                      </li>
                    ))}
                    {team.length === 0 && (
                      <li className="text-xs opacity-60">
                        Sin colaboradores asignados
                      </li>
                    )}
                  </ul>
                </div>
              );
            })}

            {filteredAdmins.length === 0 && (
              <div className="p-4 rounded border border-slate-700 md:col-span-2 space-y-2">
                <p className="text-sm opacity-80">
                  No se encontraron administradores con rol normalizado{" "}
                  <code>ADMIN</code>.
                </p>
                {allUsers.length > 0 && (
                  <p className="text-xs opacity-65">
                    Usuarios encontrados en <code>users</code> ({allUsers.length}):{" "}
                    {allUsers
                      .map((u) => `${u.name} [${u.rawRole || u.role}]`)
                      .join(", ")}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="p-4 rounded border border-slate-700 space-y-3">
            <h3 className="font-semibold">
              Asignar colaboradores a administradores
            </h3>
            <div className="space-y-2">
              {filteredOperators.map((op) => (
                <div
                  key={op.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2"
                >
                  <div className="text-sm">
                    <span>{op.name}</span>
                    {op.email && (
                      <span className="text-xs opacity-65 ml-2">({op.email})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {savedId === op.id && (
                      <span className="text-xs text-emerald-400">Guardado</span>
                    )}
                    <select
                      value={op.assignedAdminId || ""}
                      disabled={savingId === op.id}
                      onChange={(e) =>
                        void handleAssignAdmin(op.id, e.target.value)
                      }
                      className="px-3 py-1.5 rounded bg-slate-800 border border-slate-600 text-sm"
                    >
                      <option value="">Sin asignar</option>
                      {admins.map((adm) => (
                        <option key={adm.id} value={adm.id}>
                          {adm.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
              {filteredOperators.length === 0 && (
                <p className="text-sm opacity-70">
                  No hay colaboradores registrados.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};