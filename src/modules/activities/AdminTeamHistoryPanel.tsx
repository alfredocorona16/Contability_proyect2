import React, { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase/config";

interface AdminTeamHistoryPanelProps {
  adminUid: string;
}

interface Collaborator {
  id: string;
  name?: string;
  email?: string;
  active?: boolean;
}

interface ActivityItem {
  id: string;
  userId?: string;
  title?: string;
  source?: string;
  domain?: string | null;
  duration?: number;
  startTime?: number;
  endTime?: number;
  process?: string | null;
  processes?: string[] | null;
  clientId?: string | null;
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

function toDateInputValue(ms?: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTodayInputValue(): string {
  return toDateInputValue(Date.now());
}

export const AdminTeamHistoryPanel: React.FC<AdminTeamHistoryPanelProps> = ({ adminUid }) => {
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [selectedCollaborator, setSelectedCollaborator] = useState<Collaborator | null>(null);
  const [history, setHistory] = useState<ActivityItem[]>([]);
  const [selectedDay, setSelectedDay] = useState<string>(getTodayInputValue());
  const [showAllDays, setShowAllDays] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const fetchTeam = async () => {
      if (!adminUid) {
        setCollaborators([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      try {
        const q = query(
          collection(db, "users"),
          where("role", "==", "OPERATOR"),
          where("assignedAdminId", "==", adminUid)
        );
        const snap = await getDocs(q);
        const list: Collaborator[] = [];
        snap.forEach((d) => {
          list.push({ id: d.id, ...(d.data() as Omit<Collaborator, "id">) });
        });
        list.sort((a, b) =>
          (a.name || a.email || a.id).localeCompare(b.name || b.email || b.id, "es")
        );
        setCollaborators(list);
      } catch (err) {
        console.error("Error al cargar colaboradores asignados:", err);
        setErrorMsg("No se pudieron cargar los colaboradores asignados.");
      } finally {
        setLoading(false);
      }
    };

    void fetchTeam();
  }, [adminUid]);

  const openCollaboratorHistory = async (collab: Collaborator) => {
    setSelectedCollaborator(collab);
    setSelectedDay(getTodayInputValue());
    setShowAllDays(false);
    setHistory([]);
    setLoading(true);
    setErrorMsg(null);
    try {
      const q = query(collection(db, "activities"), where("userId", "==", collab.id));
      const snap = await getDocs(q);
      const items: ActivityItem[] = [];
      snap.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<ActivityItem, "id">) });
      });
      items.sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0));
      setHistory(items);
    } catch (err) {
      console.error("Error al cargar historial del colaborador:", err);
      setErrorMsg("No se pudo cargar el historial de este colaborador.");
    } finally {
      setLoading(false);
    }
  };

  const handleBackToTeam = () => {
    setSelectedCollaborator(null);
    setHistory([]);
    setErrorMsg(null);
  };

  const filteredHistory = useMemo(() => {
    if (showAllDays || !selectedDay) return history;
    return history.filter((item) => toDateInputValue(item.startTime) === selectedDay);
  }, [history, selectedDay, showAllDays]);

  const appSummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of filteredHistory) {
      const label = item.domain || item.source || "otros";
      map.set(label, (map.get(label) ?? 0) + (Number(item.duration) || 0));
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [filteredHistory]);

  if (selectedCollaborator) {
    const collabName =
      selectedCollaborator.name || selectedCollaborator.email || selectedCollaborator.id;
    const totalSeconds = filteredHistory.reduce(
      (acc, item) => acc + (Number(item.duration) || 0),
      0
    );

    return (
      <div className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Historial de {collabName}</h2>
            <p className="text-sm opacity-75">
              {filteredHistory.length} registro(s) · Tiempo acumulado: {formatDuration(totalSeconds)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleBackToTeam}
            className="px-4 py-2 rounded bg-slate-700 hover:bg-slate-600 text-white text-sm"
          >
            Volver a mis colaboradores
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDay}
            disabled={showAllDays}
            onChange={(e) => {
              if (e.target.value) setSelectedDay(e.target.value);
            }}
            className="px-3 py-1.5 rounded bg-slate-800 border border-slate-700 text-sm"
          />
          <button
            type="button"
            onClick={() => {
              setShowAllDays(false);
              setSelectedDay(getTodayInputValue());
            }}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-sm"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={() => setShowAllDays((prev) => !prev)}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-sm"
          >
            {showAllDays ? "Filtrar por día" : "Ver todo"}
          </button>
        </div>

        {appSummary.length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs">
            {appSummary.map(([appName, secs]) => (
              <span
                key={appName}
                className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900/60"
              >
                <strong>{appName}</strong>: {formatDuration(secs)}
              </span>
            ))}
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded border border-red-500/40 bg-red-500/10 text-sm">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <p className="text-sm opacity-70">Cargando historial...</p>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-700">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="p-3">Fecha / Hora</th>
                  <th className="p-3">Actividad</th>
                  <th className="p-3">Aplicación</th>
                  <th className="p-3">Proceso</th>
                  <th className="p-3 text-right">Duración</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.map((item) => {
                  const secs = Number(item.duration) || 0;
                  const extraProcesses =
                    Array.isArray(item.processes) && item.processes.length > 1
                      ? ` (${item.processes.join(", ")})`
                      : "";
                  return (
                    <tr key={item.id} className="border-b border-slate-800">
                      <td className="p-3 whitespace-nowrap">{formatStartDate(item.startTime)}</td>
                      <td className="p-3">{item.title || "Sin título"}</td>
                      <td className="p-3">{item.domain || item.source || "—"}</td>
                      <td className="p-3">
                        {item.process ? `${item.process}${extraProcesses}` : "—"}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {formatDuration(secs)} <span className="opacity-65">({secs}s)</span>
                      </td>
                    </tr>
                  );
                })}
                {filteredHistory.length === 0 && !errorMsg && (
                  <tr>
                    <td colSpan={5} className="p-4 text-center opacity-70">
                      Sin registros para este filtro.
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
    <div className="p-6 space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Mis Colaboradores Asignados</h2>
        <p className="text-sm opacity-75">
          Selecciona un colaborador para revisar su historial y vuelve aquí para consultar otro.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-red-500/40 bg-red-500/10 text-sm">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <p className="text-sm opacity-70">Cargando colaboradores...</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {collaborators.map((collab) => (
            <div
              key={collab.id}
              className="p-4 rounded border border-slate-700 flex items-center justify-between gap-3"
            >
              <div>
                <p className="font-medium">{collab.name || collab.email || collab.id}</p>
                <p className="text-xs opacity-70">
                  Colaborador{collab.active === false ? " · Inactivo" : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCollaboratorHistory(collab)}
                className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-sm shrink-0"
              >
                Ver historial
              </button>
            </div>
          ))}
          {collaborators.length === 0 && !errorMsg && (
            <p className="text-sm opacity-70">No tienes colaboradores asignados.</p>
          )}
        </div>
      )}
    </div>
  );
};