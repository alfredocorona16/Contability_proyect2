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

BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "config.json"
DB_PATH = BASE_DIR / "tracker_local.db"
SERVICE_ACCOUNT_PATH = BASE_DIR / "despachocontable-8ad6a-firebase-adminsdk-fbsvc-874f96f99c.json"
USERS_COLLECTION = "users"
COLLECTION_NAME = "activities"

LOCAL_HOST = "127.0.0.1"
LOCAL_PORT = 8765

DEFAULT_CONFIG = {
    "user_id": "sin_asignar",
    "session_active": False,
    "interval_seconds": 2,
    "sync_every_seconds": 30,
    "idle_threshold_seconds": 300,
    "watch_users_listener": True,
}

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
                # active=True pero sin user_id válido: no activar sin usuario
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
            synced INTEGER NOT NULL DEFAULT 0
        )
        """
    )
    conn.commit()


def init_firestore(key_path: Path):
    if not key_path.exists():
        raise FileNotFoundError(f"No se encontró la credencial en: {key_path}")
    if not firebase_admin._apps:
        cred = credentials.Certificate(str(key_path))
        firebase_admin.initialize_app(cred)
    return firestore.client()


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


def build_event(user_id: str, interval_seconds: int, idle_threshold: int) -> dict:
    proc_name, window_title = get_active_window_info()
    idle_seconds = get_idle_seconds()
    return {
        "event_id": str(uuid.uuid4()),
        "user_id": user_id,
        "source": "desktop_agent",
        "os": "windows",
        "captured_at": datetime.now(timezone.utc).astimezone().isoformat(),
        "interval_seconds": interval_seconds,
        "process_name": proc_name,
        "window_title": window_title,
        "file_path": None,
        "browser_url": None,
        "is_idle": 1 if idle_seconds >= idle_threshold else 0,
        "idle_seconds": idle_seconds,
        "synced": 0,
    }


def save_event(conn: sqlite3.Connection, event: dict) -> None:
    conn.execute(
        """
        INSERT INTO activity_events (
            event_id, user_id, source, os, captured_at, interval_seconds,
            process_name, window_title, file_path, browser_url,
            is_idle, idle_seconds, synced
        ) VALUES (
            :event_id, :user_id, :source, :os, :captured_at, :interval_seconds,
            :process_name, :window_title, :file_path, :browser_url,
            :is_idle, :idle_seconds, :synced
        )
        """,
        event,
    )
    conn.commit()


def normalize_source(process_name: str | None) -> str:
    if not process_name:
        return "desktop_agent"
    return process_name.lower().removesuffix(".exe")


def consolidate_rows(rows: list[tuple], default_interval: int) -> list[tuple[str, dict, list[str]]]:
    if not rows:
        return []

    groups: list[list[tuple]] = [[rows[0]]]
    for row in rows[1:]:
        prev = groups[-1][-1]
        same_group = (
            row[1] == prev[1]
            and (row[4] or "") == (prev[4] or "")
            and (row[5] or "") == (prev[5] or "")
            and row[7] == prev[7]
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
        title = first[5] or source
        domain = first[6]

        raw_id = f"{user_id}|{start_ms}|{source}|{title}"
        doc_id = hashlib.sha256(raw_id.encode("utf-8")).hexdigest()[:28]

        payload = {
            "createdAt": now_ms,
            "domain": domain,
            "duration": duration_sec,
            "endTime": end_ms,
            "source": source,
            "startTime": start_ms,
            "title": title,
            "userId": user_id,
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
            process_name, window_title, browser_url, is_idle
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

    state = SessionState(user_id=initial_uid, session_active=initial_active)
    server = start_local_server(state, config, config_lock)

    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    init_db(conn)

    db = None
    users_watch = None
    first_snapshot_done = threading.Event()

    try:
        db = init_firestore(SERVICE_ACCOUNT_PATH)
        if watch_users:
            users_watch = start_users_listener(db, state, config, config_lock, first_snapshot_done)
            first_snapshot_done.wait(timeout=5)
    except Exception as exc:
        print(f"[Aviso] Firestore no disponible al inicio ({exc}). Seguirá guardando en SQLite.")

    last_sync = 0.0
    start_uid, start_active, _ = state.snapshot()
    print(f"Agente listo | user_id='{start_uid}' | active={start_active} | listener_users={watch_users}")

    try:
        while True:
            current_uid, session_active, force_sync = state.snapshot()

            if force_sync:
                db = run_sync_cycle(conn, db, interval_seconds)
                last_sync = time.monotonic()

            if session_active and current_uid and current_uid != "sin_asignar":
                event = build_event(current_uid, interval_seconds, idle_threshold)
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