import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
import threading
import time
import uuid

import firebase_admin
from firebase_admin import credentials, firestore
import psutil
import win32gui
import win32process

from classification_enginine import (
    ActivityEvent,
    ClassificationResult,
    ClientProfile,
    HierarchicalClassificationEngine,
)

BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "config.json"
DB_PATH = BASE_DIR / "tracker_local.db"
SERVICE_ACCOUNT_PATH = BASE_DIR / "despachocontable-8ad6a-firebase-adminsdk-fbsvc-874f96f99c.json"
USERS_COLLECTION = "users"
CLIENTS_COLLECTION = "clients"
PROJECTS_COLLECTION = "projects"
REASSIGNMENTS_COLLECTION = "reassignments"
COLLECTION_NAME = "activities"

LOCAL_HOST = "127.0.0.1"
LOCAL_PORT = 8765

SUPERVISOR_ROLES = {"SUPERVISOR", "SUPERUSER"}

DEFAULT_CONFIG = {
    "user_id": "sin_asignar",
    "session_active": False,
    "interval_seconds": 2,
    "sync_every_seconds": 30,
    "idle_threshold_seconds": 300,
    "watch_users_listener": True,
    "client_refresh_seconds": 300,
    "role_cache_seconds": 15,
    "history_refresh_seconds": 300,
    "history_min_matches": 2,
    "inheritance_min_seconds": 60.0,
    "inheritance_max_seconds": 300.0,
}

MESSAGING_OR_MAIL_TOKENS = (
    "mail.google.com",
    "gmail",
    "outlook",
    "thunderbird",
    "whatsapp",
    "teams",
    "slack",
    "telegram",
    "mensajes",
    "correo",
)

SECTION_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("dashboard", ("dashboard", "inicio", "resumen", "panel")),
    ("tareas", ("tareas", "tarea", "tasks", "task", "pendientes")),
    ("historial", ("historial", "histial", "history", "bitacora", "bitácora", "registro")),
    ("clientes", ("clientes", "cliente", "clients", "client")),
    ("proyectos", ("proyectos", "proyecto", "projects", "project")),
    ("obligaciones", ("obligaciones", "obligacion", "obligación", "vencimientos")),
    ("reportes", ("reportes", "reporte", "reports", "report")),
    ("tiempos", ("tiempos", "tiempo", "cronometro", "cronómetro", "time")),
    ("facturacion", ("facturacion", "facturación", "factura", "facturas", "cfdi")),
    ("nominas", ("nominas", "nóminas", "nomina", "nómina", "imss", "sua")),
    ("configuracion", ("configuracion", "configuración", "ajustes", "settings")),
]

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32


class LASTINPUTINFO(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_uint), ("dwTime", ctypes.c_uint)]


class SessionState:
    def __init__(self, user_id: str, session_active: bool = False):
        self.lock = threading.Lock()
        self.user_id = user_id
        self.session_active = session_active
        self.force_sync_requested = False

    def update_session(self, new_user_id: str | None, active: bool) -> None:
        with self.lock:
            clean_uid = (new_user_id or "").strip()

            if active and clean_uid:
                if clean_uid != self.user_id:
                    self.force_sync_requested = True
                    self.user_id = clean_uid
                self.session_active = True
            elif not active:
                if self.session_active:
                    self.force_sync_requested = True
                self.session_active = False
                if clean_uid and clean_uid == self.user_id:
                    self.user_id = "sin_asignar"
            else:
                self.session_active = False

    def set_active_for_user(self, target_uid: str, active: bool) -> bool:
        with self.lock:
            if target_uid != self.user_id:
                return False
            if self.session_active != active:
                self.force_sync_requested = True
                self.session_active = active
                return True
            return False

    def snapshot(self) -> tuple[str, bool, bool]:
        with self.lock:
            force = self.force_sync_requested
            self.force_sync_requested = False
            return self.user_id, self.session_active, force


class RoleCache:
    def __init__(self, ttl_seconds: float = 15.0):
        self.ttl_seconds = ttl_seconds
        self._cache: dict[str, tuple[float, str]] = {}

    def get_role(self, db, uid: str) -> str:
        if db is None or not uid or uid == "sin_asignar":
            return ""
        now = time.monotonic()
        cached = self._cache.get(uid)
        if cached and (now - cached[0]) < self.ttl_seconds:
            return cached[1]

        role = ""
        try:
            snap = db.collection(USERS_COLLECTION).document(uid).get()
            if snap.exists:
                role = str((snap.to_dict() or {}).get("role") or "").strip().upper()
                self._cache[uid] = (now, role)
        except Exception:
            if cached:
                return cached[1]
        return role


class ReassignmentHistoryLearner:
    """Etapa 2: aprende de reasignaciones manuales previas para sugerir destino."""

    def __init__(self, min_matches: int = 2):
        self.min_matches = max(1, int(min_matches))
        self.lock = threading.Lock()
        self._by_user_key: dict[tuple[str, str], dict[tuple[str | None, str | None], int]] = {}
        self._global_key: dict[str, dict[tuple[str | None, str | None], int]] = {}

    @staticmethod
    def _context_key(source: str, window_title: str, process_name: str, domain: str) -> str:
        clean_title = (window_title or "").strip().lower()[:80]
        clean_proc = (process_name or "").strip().lower()
        clean_dom = (domain or "").strip().lower()
        clean_src = (source or "").strip().lower()
        return f"{clean_src}|{clean_proc}|{clean_dom}|{clean_title}"

    def rebuild_from_records(self, records: list[dict]) -> None:
        by_user: dict[tuple[str, str], dict[tuple[str | None, str | None], int]] = {}
        global_map: dict[str, dict[tuple[str | None, str | None], int]] = {}

        for rec in records:
            uid = str(rec.get("userId") or rec.get("user_id") or "").strip()
            target_client = rec.get("targetClientId") or rec.get("clientId") or None
            target_process = rec.get("targetProcess") or rec.get("process") or None
            if not target_client and not target_process:
                continue

            key = self._context_key(
                str(rec.get("source") or ""),
                str(rec.get("windowTitle") or rec.get("title") or ""),
                str(rec.get("processName") or rec.get("process") or ""),
                str(rec.get("domain") or ""),
            )
            dest = (
                str(target_client).strip() if target_client else None,
                str(target_process).strip() if target_process else None,
            )

            g_counts = global_map.setdefault(key, {})
            g_counts[dest] = g_counts.get(dest, 0) + 1

            if uid:
                u_counts = by_user.setdefault((uid, key), {})
                u_counts[dest] = u_counts.get(dest, 0) + 1

        with self.lock:
            self._by_user_key = by_user
            self._global_key = global_map

    def suggest(
        self,
        user_id: str,
        source: str,
        window_title: str,
        process_name: str,
        domain: str,
    ) -> tuple[str | None, str | None, int] | None:
        key = self._context_key(source, window_title, process_name, domain)
        with self.lock:
            candidates = self._by_user_key.get((user_id, key)) or self._global_key.get(key)
            if not candidates:
                return None
            best_dest, best_count = max(candidates.items(), key=lambda item: item[1])
            if best_count < self.min_matches:
                return None
            return best_dest[0], best_dest[1], best_count


def load_reassignment_records(db, limit: int = 500) -> list[dict]:
    if db is None:
        return []
    docs = db.collection(REASSIGNMENTS_COLLECTION).limit(limit).stream()
    return [d.to_dict() or {} for d in docs]


def load_config() -> dict:
    config = DEFAULT_CONFIG.copy()
    if CONFIG_PATH.exists():
        with CONFIG_PATH.open("r", encoding="utf-8") as file:
            data = json.load(file)
            if isinstance(data, dict):
                config.update(data)
    else:
        with CONFIG_PATH.open("w", encoding="utf-8") as file:
            json.dump(config, file, indent=2, ensure_ascii=False)
    return config


def save_config(config: dict) -> None:
    with CONFIG_PATH.open("w", encoding="utf-8") as file:
        json.dump(config, file, indent=2, ensure_ascii=False)


def init_db(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS activity_events (
            event_id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            source TEXT NOT NULL,
            os TEXT NOT NULL,
            captured_at TEXT NOT NULL,
            interval_seconds INTEGER NOT NULL,
            process_name TEXT,
            window_title TEXT,
            file_path TEXT,
            browser_url TEXT,
            is_idle INTEGER NOT NULL,
            idle_seconds INTEGER NOT NULL,
            client_id TEXT,
            client_match_level INTEGER,
            client_match_reason TEXT,
            processes_json TEXT NOT NULL DEFAULT '[]',
            primary_process TEXT,
            synced INTEGER NOT NULL DEFAULT 0
        )
        """
    )
    existing_cols = {
        row[1] for row in conn.execute("PRAGMA table_info(activity_events)").fetchall()
    }
    migrations = {
        "client_id": "ALTER TABLE activity_events ADD COLUMN client_id TEXT",
        "client_match_level": "ALTER TABLE activity_events ADD COLUMN client_match_level INTEGER",
        "client_match_reason": "ALTER TABLE activity_events ADD COLUMN client_match_reason TEXT",
        "processes_json": "ALTER TABLE activity_events ADD COLUMN processes_json TEXT NOT NULL DEFAULT '[]'",
        "primary_process": "ALTER TABLE activity_events ADD COLUMN primary_process TEXT",
    }
    for col, sql in migrations.items():
        if col not in existing_cols:
            conn.execute(sql)
    conn.commit()


def init_firestore(key_path: Path):
    if not key_path.exists():
        raise FileNotFoundError(f"No se encontró la credencial en: {key_path}")
    if not firebase_admin._apps:
        cred = credentials.Certificate(str(key_path))
        firebase_admin.initialize_app(cred)
    return firestore.client()


def load_client_profiles(db) -> list[ClientProfile]:
    if db is None:
        return []

    profiles_by_id: dict[str, ClientProfile] = {}

    for doc in db.collection(CLIENTS_COLLECTION).stream():
        data = doc.to_dict() or {}
        name = str(data.get("name") or data.get("businessName") or doc.id).strip()
        rfc = str(data.get("rfc") or "").strip()

        raw_paths = (
            data.get("exactPaths")
            or data.get("folderPaths")
            or data.get("paths")
            or []
        )
        exact_paths = [str(p).strip() for p in raw_paths if str(p).strip()]

        raw_aliases = data.get("aliases") or data.get("keywords") or []
        aliases = [str(a).strip() for a in raw_aliases if str(a).strip()]
        for extra_field in ("shortName", "alias", "code"):
            val = data.get(extra_field)
            if val and str(val).strip():
                aliases.append(str(val).strip())

        profiles_by_id[doc.id] = ClientProfile(
            client_id=doc.id,
            name=name,
            rfc=rfc,
            exact_paths=exact_paths,
            aliases=aliases,
        )

    for doc in db.collection(PROJECTS_COLLECTION).stream():
        pdata = doc.to_dict() or {}
        cid = str(pdata.get("clientId") or "").strip()
        if cid and cid in profiles_by_id:
            pname = str(pdata.get("name") or "").strip()
            if pname:
                profiles_by_id[cid].aliases.append(pname)

    return list(profiles_by_id.values())


def normalize_source(process_name: str | None) -> str:
    if not process_name:
        return "desktop_agent"
    return process_name.lower().removesuffix(".exe")


def format_system_title(window_title: str | None, process_name: str | None) -> str | None:
    if not window_title:
        return normalize_source(process_name)

    raw_lower = window_title.lower()
    is_contability = (
        "contability_proyect" in raw_lower
        or "proyecto contable" in raw_lower
        or "localhost:5173" in raw_lower
    )

    if is_contability:
        detected_section = None
        for section_name, keywords in SECTION_KEYWORDS:
            if any(kw in raw_lower for kw in keywords):
                detected_section = section_name
                break

        if not detected_section:
            cleaned_tmp = (
                window_title.replace("- Visual Studio Code", "")
                .replace("— Visual Studio Code", "")
                .replace("(localhost:5173)", "")
                .strip(" -|")
            )
            parts = [p.strip().lower() for p in cleaned_tmp.split("-") if p.strip()]
            for part in parts:
                if part not in (
                    "contability_proyect",
                    "proyecto contable plataforma de gestion",
                    "proyecto contable plataforma de gestión",
                ):
                    detected_section = part.replace(" ", "_")
                    break

        section_label = detected_section or "general"
        return f"contability_proyect - {section_label}"

    cleaned = window_title
    for suffix in (" - Visual Studio Code", " — Visual Studio Code"):
        if cleaned.endswith(suffix):
            cleaned = cleaned[: -len(suffix)].strip()
    return cleaned or normalize_source(process_name)


def is_messaging_or_mail_event(
    source: str,
    window_title: str | None,
    browser_url: str | None,
) -> bool:
    haystack = f"{source} {window_title or ''} {browser_url or ''}".lower()
    return any(token in haystack for token in MESSAGING_OR_MAIL_TOKENS)


def get_idle_seconds() -> int:
    last_input = LASTINPUTINFO()
    last_input.cbSize = ctypes.sizeof(LASTINPUTINFO)
    if not user32.GetLastInputInfo(ctypes.byref(last_input)):
        return 0
    tick_count = kernel32.GetTickCount()
    elapsed_ms = ctypes.c_uint(tick_count - last_input.dwTime).value
    return int(elapsed_ms / 1000)


def get_active_window_info() -> tuple[str | None, str | None]:
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None, None

    length = user32.GetWindowTextLengthW(hwnd)
    buf = ctypes.create_unicode_buffer(length + 1)
    user32.GetWindowTextW(hwnd, buf, length + 1)
    title = buf.value or None

    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))

    try:
        proc_name = psutil.Process(pid.value).name()
    except (psutil.NoSuchProcess, psutil.AccessDenied, ValueError):
        proc_name = None

    return proc_name, title


def build_event(
    user_id: str,
    interval_seconds: int,
    idle_threshold: int,
    classifier: HierarchicalClassificationEngine,
    history_learner: ReassignmentHistoryLearner | None = None,
    file_path: str | None = None,
    browser_url: str | None = None,
) -> dict:
    proc_name, raw_window_title = get_active_window_info()
    window_title = format_system_title(raw_window_title, proc_name)
    idle_seconds = get_idle_seconds()
    now_dt = datetime.now(timezone.utc).astimezone()
    norm_src = normalize_source(proc_name)

    event_input = ActivityEvent(
        timestamp_sec=now_dt.timestamp(),
        source=norm_src,
        file_path=file_path or "",
        window_title=window_title or "",
        url_or_domain=browser_url or "",
        text=raw_window_title or "",
        is_messaging_or_mail=is_messaging_or_mail_event(
            norm_src, raw_window_title or window_title, browser_url
        ),
    )
    classification: ClassificationResult = classifier.classify(event_input)

    client_id = classification.client_id
    match_level = classification.client_match_level
    match_reason = classification.client_match_reason
    primary_process = classification.primary_process
    processes = list(classification.processes or [])

    if history_learner is not None and (not client_id or (match_level is not None and match_level >= 3)):
        suggestion = history_learner.suggest(
            user_id=user_id,
            source=norm_src,
            window_title=window_title or "",
            process_name=proc_name or "",
            domain=browser_url or "",
        )
        if suggestion is not None:
            hist_client, hist_process, hist_count = suggestion
            if hist_client and not client_id:
                client_id = hist_client
                match_level = 5
                match_reason = f"history_reassignment(n={hist_count})"
            if hist_process and not primary_process:
                primary_process = hist_process
                if hist_process not in processes:
                    processes.insert(0, hist_process)

    return {
        "event_id": str(uuid.uuid4()),
        "user_id": user_id,
        "source": "desktop_agent",
        "os": "windows",
        "captured_at": now_dt.isoformat(),
        "interval_seconds": interval_seconds,
        "process_name": proc_name,
        "window_title": window_title,
        "file_path": file_path,
        "browser_url": browser_url,
        "is_idle": 1 if idle_seconds >= idle_threshold else 0,
        "idle_seconds": idle_seconds,
        "client_id": client_id,
        "client_match_level": match_level,
        "client_match_reason": match_reason,
        "processes_json": json.dumps(processes, ensure_ascii=False),
        "primary_process": primary_process,
        "synced": 0,
    }


def save_event(conn: sqlite3.Connection, event: dict) -> None:
    conn.execute(
        """
        INSERT INTO activity_events (
            event_id, user_id, source, os, captured_at, interval_seconds,
            process_name, window_title, file_path, browser_url,
            is_idle, idle_seconds, client_id, client_match_level,
            client_match_reason, processes_json, primary_process, synced
        ) VALUES (
            :event_id, :user_id, :source, :os, :captured_at, :interval_seconds,
            :process_name, :window_title, :file_path, :browser_url,
            :is_idle, :idle_seconds, :client_id, :client_match_level,
            :client_match_reason, :processes_json, :primary_process, :synced
        )
        """,
        event,
    )
    conn.commit()


def consolidate_rows(rows: list[tuple], default_interval: int) -> list[tuple[str, dict, list[str]]]:
    if not rows:
        return []

    groups: list[list[tuple]] = [[rows[0]]]
    for row in rows[1:]:
        prev = groups[-1][-1]
        same_group = (
            row[1] == prev[1]
            and (row[4] or "") == (prev[4] or "")
            and (format_system_title(row[5], row[4]) or "")
            == (format_system_title(prev[5], prev[4]) or "")
            and row[7] == prev[7]
            and (row[8] or "") == (prev[8] or "")
            and (row[10] or "") == (prev[10] or "")
        )
        if same_group:
            groups[-1].append(row)
        else:
            groups.append([row])

    mapped_blocks: list[tuple[str, dict, list[str]]] = []
    now_ms = int(datetime.now(timezone.utc).timestamp() * 1000)

    for group in groups:
        first = group[0]
        last = group[-1]

        user_id = first[1]
        start_dt = datetime.fromisoformat(first[2]).astimezone(timezone.utc)
        last_dt = datetime.fromisoformat(last[2]).astimezone(timezone.utc)
        last_interval = int(last[3] or default_interval)
        end_dt = datetime.fromtimestamp(last_dt.timestamp() + last_interval, tz=timezone.utc)

        start_ms = int(start_dt.timestamp() * 1000)
        end_ms = int(end_dt.timestamp() * 1000)
        duration_sec = max(last_interval, int(round((end_dt - start_dt).total_seconds())))

        source = normalize_source(first[4])
        title = format_system_title(first[5], first[4]) or source
        domain = first[6]
        is_idle = bool(first[7])
        client_id = first[8]
        client_match_level = first[9]
        primary_process = first[10]
        try:
            processes = json.loads(first[11]) if first[11] else []
        except Exception:
            processes = []

        raw_id = f"{user_id}|{start_ms}|{source}|{title}|{client_id or ''}|{primary_process or ''}|{int(is_idle)}"
        doc_id = hashlib.sha256(raw_id.encode("utf-8")).hexdigest()[:28]

        payload = {
            "createdAt": now_ms,
            "domain": domain,
            "duration": duration_sec,
            "endTime": end_ms,
            "isIdle": is_idle,
            "source": source,
            "startTime": start_ms,
            "title": title,
            "userId": user_id,
            "clientId": client_id,
            "clientMatchLevel": client_match_level,
            "process": primary_process,
            "processes": processes,
        }
        event_ids = [r[0] for r in group]
        mapped_blocks.append((doc_id, payload, event_ids))

    return mapped_blocks


def mark_synced(conn: sqlite3.Connection, event_ids: list[str]) -> None:
    if not event_ids:
        return
    placeholders = ",".join("?" for _ in event_ids)
    conn.execute(
        f"UPDATE activity_events SET synced = 1 WHERE event_id IN ({placeholders})",
        event_ids,
    )
    conn.commit()


def sync_pending_events(conn: sqlite3.Connection, db, default_interval: int) -> int:
    rows = conn.execute(
        """
        SELECT
            event_id, user_id, captured_at, interval_seconds,
            process_name, window_title, browser_url, is_idle,
            client_id, client_match_level, primary_process, processes_json
        FROM activity_events
        WHERE synced = 0
        ORDER BY user_id ASC, captured_at ASC
        """
    ).fetchall()

    if not rows:
        return 0

    blocks = consolidate_rows(rows, default_interval)
    batch = db.batch()
    pending_ids: list[str] = []
    ops_in_batch = 0
    total_synced_events = 0

    for doc_id, payload, event_ids in blocks:
        doc_ref = db.collection(COLLECTION_NAME).document(doc_id)
        batch.set(doc_ref, payload, merge=True)
        pending_ids.extend(event_ids)
        ops_in_batch += 1

        if ops_in_batch >= 400:
            batch.commit()
            mark_synced(conn, pending_ids)
            total_synced_events += len(pending_ids)
            batch = db.batch()
            pending_ids = []
            ops_in_batch = 0

    if ops_in_batch > 0:
        batch.commit()
        mark_synced(conn, pending_ids)
        total_synced_events += len(pending_ids)

    return total_synced_events


def apply_session_update(
    state: SessionState,
    config: dict,
    config_lock: threading.Lock,
    user_id: str | None,
    active: bool,
    source_label: str,
) -> tuple[str, bool]:
    state.update_session(user_id, active)
    current_uid, current_active, _ = state.snapshot()

    with config_lock:
        config["user_id"] = current_uid
        config["session_active"] = current_active
        save_config(config)

    print(f"[{source_label}] userId='{current_uid}' active={current_active}")
    return current_uid, current_active


def start_users_listener(
    db,
    state: SessionState,
    config: dict,
    config_lock: threading.Lock,
    first_snapshot_done: threading.Event,
):
    is_initial_snapshot = True

    def on_snapshot(col_snapshot, changes, read_time):
        nonlocal is_initial_snapshot
        try:
            if is_initial_snapshot:
                is_initial_snapshot = False
                first_snapshot_done.set()
                return

            for change in changes:
                if change.type.name in ("ADDED", "MODIFIED"):
                    uid = change.document.id
                    data = change.document.to_dict() or {}
                    if "agentActive" not in data:
                        continue

                    active = bool(data.get("agentActive") is True)
                    if state.set_active_for_user(uid, active):
                        current_uid, current_active, _ = state.snapshot()
                        with config_lock:
                            config["user_id"] = current_uid
                            config["session_active"] = current_active
                            save_config(config)
                        print(f"[Firestore] userId='{current_uid}' active={current_active}")
        except Exception as exc:
            print(f"[Firestore Listener] Error procesando cambio: {exc}")
        finally:
            first_snapshot_done.set()

    return db.collection(USERS_COLLECTION).on_snapshot(on_snapshot)


def make_session_handler(state: SessionState, config: dict, config_lock: threading.Lock):
    class SessionHandler(BaseHTTPRequestHandler):
        def _send_json(self, status_code: int, data: dict) -> None:
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_GET(self) -> None:
            if self.path == "/health":
                uid, active, _ = state.snapshot()
                self._send_json(200, {"ok": True, "userId": uid, "active": active})
                return
            self._send_json(404, {"ok": False, "error": "Not found"})

        def do_POST(self) -> None:
            if self.path != "/session":
                self._send_json(404, {"ok": False, "error": "Not found"})
                return

            length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw_body.decode("utf-8"))
            except json.JSONDecodeError:
                self._send_json(400, {"ok": False, "error": "Invalid JSON"})
                return

            raw_uid = payload.get("userId") or payload.get("user_id")
            user_id = str(raw_uid).strip() if raw_uid else None
            active = bool(payload.get("active", True))

            current_uid, current_active = apply_session_update(
                state,
                config,
                config_lock,
                user_id,
                active,
                "Session",
            )
            self._send_json(200, {"ok": True, "userId": current_uid, "active": current_active})

        def log_message(self, format: str, *args) -> None:
            return

    return SessionHandler


def start_local_server(state: SessionState, config: dict, config_lock: threading.Lock) -> ThreadingHTTPServer:
    server = ThreadingHTTPServer((LOCAL_HOST, LOCAL_PORT), make_session_handler(state, config, config_lock))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def run_sync_cycle(conn: sqlite3.Connection, db, default_interval: int):
    try:
        if db is None:
            db = init_firestore(SERVICE_ACCOUNT_PATH)
        synced_count = sync_pending_events(conn, db, default_interval)
        if synced_count > 0:
            print(f"[Sync] Subidos {synced_count} eventos a '{COLLECTION_NAME}'.")
    except Exception as exc:
        print(f"[Sync] Pendiente por error de conexión/Firestore: {exc}")
    return db


def main() -> None:
    config = load_config()
    config_lock = threading.Lock()

    initial_uid = str(config.get("user_id", "sin_asignar")).strip() or "sin_asignar"
    initial_active = bool(config.get("session_active", False))
    interval_seconds = int(config.get("interval_seconds", 2))
    sync_every_seconds = int(config.get("sync_every_seconds", 30))
    idle_threshold = int(config.get("idle_threshold_seconds", 300))
    watch_users = bool(config.get("watch_users_listener", True))
    client_refresh_seconds = float(config.get("client_refresh_seconds", 300))
    role_cache_seconds = float(config.get("role_cache_seconds", 15))
    history_refresh_seconds = float(config.get("history_refresh_seconds", 300))
    history_min_matches = int(config.get("history_min_matches", 2))
    inheritance_min_sec = float(config.get("inheritance_min_seconds", 60.0))
    inheritance_max_sec = float(config.get("inheritance_max_seconds", 300.0))

    state = SessionState(user_id=initial_uid, session_active=initial_active)
    server = start_local_server(state, config, config_lock)

    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    init_db(conn)

    role_cache = RoleCache(ttl_seconds=role_cache_seconds)
    history_learner = ReassignmentHistoryLearner(min_matches=history_min_matches)
    classifier = HierarchicalClassificationEngine(
        clients=[],
        inheritance_min_sec=inheritance_min_sec,
        inheritance_max_sec=inheritance_max_sec,
    )
    last_client_refresh = 0.0
    last_history_refresh = 0.0

    db = None
    users_watch = None
    first_snapshot_done = threading.Event()

    try:
        db = init_firestore(SERVICE_ACCOUNT_PATH)
        profiles = load_client_profiles(db)
        classifier.update_clients(profiles)
        last_client_refresh = time.monotonic()

        try:
            history_learner.rebuild_from_records(load_reassignment_records(db))
            last_history_refresh = time.monotonic()
        except Exception as exc:
            print(f"[HistoryLearner] No se pudo cargar historial de reasignaciones: {exc}")

        if watch_users:
            users_watch = start_users_listener(db, state, config, config_lock, first_snapshot_done)
            first_snapshot_done.wait(timeout=5)
    except Exception as exc:
        print(f"[Aviso] Firestore no disponible al inicio ({exc}). Seguirá guardando en SQLite.")

    last_sync = 0.0
    start_uid, start_active, _ = state.snapshot()
    print(
        f"Agente listo | user_id='{start_uid}' | active={start_active} "
        f"| listener_users={watch_users} | clientes={len(classifier.clients)}"
    )

    try:
        while True:
            current_uid, session_active, force_sync = state.snapshot()
            now = time.monotonic()

            if db is not None and (now - last_client_refresh >= client_refresh_seconds):
                try:
                    refreshed = load_client_profiles(db)
                    if refreshed:
                        classifier.update_clients(refreshed)
                    last_client_refresh = now
                except Exception as exc:
                    print(f"[Classifier] No se pudo refrescar clientes: {exc}")

            if db is not None and (now - last_history_refresh >= history_refresh_seconds):
                try:
                    history_learner.rebuild_from_records(load_reassignment_records(db))
                    last_history_refresh = now
                except Exception as exc:
                    print(f"[HistoryLearner] No se pudo refrescar historial: {exc}")

            user_role = role_cache.get_role(db, current_uid)
            if user_role in SUPERVISOR_ROLES:
                time.sleep(interval_seconds)
                continue

            if force_sync:
                db = run_sync_cycle(conn, db, interval_seconds)
                last_sync = time.monotonic()

            if session_active and current_uid and current_uid != "sin_asignar":
                event = build_event(
                    current_uid,
                    interval_seconds,
                    idle_threshold,
                    classifier,
                    history_learner=history_learner,
                )
                save_event(conn, event)
                print(json.dumps(event, ensure_ascii=False))

            now = time.monotonic()
            if now - last_sync >= sync_every_seconds:
                last_sync = now
                db = run_sync_cycle(conn, db, interval_seconds)

            time.sleep(interval_seconds)
    except KeyboardInterrupt:
        print("\nAgente detenido.")
    finally:
        if users_watch is not None:
            try:
                users_watch.unsubscribe()
            except Exception:
                pass
        server.shutdown()
        server.server_close()
        conn.close()


if __name__ == "__main__":
    main()