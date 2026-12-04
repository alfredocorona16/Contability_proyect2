from dataclasses import dataclass, field
import re
import unicodedata
from typing import Optional


PROCESS_RULES: dict[str, list[str]] = {
    "Nóminas y Seguridad Social": [
        "nomina", "nominas", "imss", "sua", "idse", "infonavit",
        "aguinaldo", "ptu", "finiquito", "liquidacion", "incidencia",
        "incidencias", "sdi", "fonacot", "timbrado nomina",
    ],
    "Contabilidad e Impuestos": [
        "contabilidad", "impuestos", "poliza", "polizas", "balanza",
        "libro mayor", "diot", "iva", "isr", "declaracion", "declaraciones",
        "cierre mensual", "cierre anual", "conciliacion", "sat", "estado financiero",
    ],
    "Facturación": [
        "facturacion", "factura", "facturas", "cfdi", "timbrar", "timbrado",
        "folio", "nota de credito", "complemento de pago", "cobranza", "xml", "pdf",
    ],
    "Envío/Gestión de Información": [
        "envio", "enviar", "correo", "email", "adjunto", "expediente",
        "carpeta", "documento", "documentos", "reporte", "compartir",
        "subir", "descargar", "respaldo", "drive", "whatsapp", "teams",
    ],
}


def normalize_text(value: Optional[str]) -> str:
    if not value:
        return ""
    decomposed = unicodedata.normalize("NFD", value.lower())
    without_accents = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", without_accents).strip()


def normalize_path(path: Optional[str]) -> str:
    if not path:
        return ""
    clean = path.replace("\\", "/").lower()
    clean = re.sub(r"/+", "/", clean).strip("/")
    return clean


@dataclass
class ClientProfile:
    client_id: str
    name: str
    rfc: str = ""
    exact_paths: list[str] = field(default_factory=list)
    aliases: list[str] = field(default_factory=list)


@dataclass
class ActivityEvent:
    timestamp_sec: float
    source: str  # e.g. "desktop", "chrome", "mail", "chat"
    file_path: str = ""
    window_title: str = ""
    url_or_domain: str = ""
    text: str = ""
    is_messaging_or_mail: bool = False


@dataclass
class ClassificationResult:
    client_id: Optional[str]
    client_match_level: Optional[int]  # 1, 2, 3, 4 or None
    client_match_reason: str
    processes: list[str]
    primary_process: Optional[str]


class HierarchicalClassificationEngine:
    def __init__(
        self,
        clients: list[ClientProfile],
        inheritance_min_sec: float = 60.0,
        inheritance_max_sec: float = 300.0,
    ) -> None:
        self.clients = clients
        self.inheritance_min_sec = inheritance_min_sec
        self.inheritance_max_sec = inheritance_max_sec
        self._recent_client_events: list[tuple[float, str]] = []

    def update_clients(self, clients: list[ClientProfile]) -> None:
        self.clients = clients

    def record_resolved_client(self, timestamp_sec: float, client_id: str) -> None:
        self._recent_client_events.append((timestamp_sec, client_id))
        # Mantener solo eventos recientes relevantes
        cutoff = timestamp_sec - max(self.inheritance_max_sec * 2, 900.0)
        self._recent_client_events = [
            (ts, cid) for ts, cid in self._recent_client_events if ts >= cutoff
        ]

    def _resolve_client(self, event: ActivityEvent) -> tuple[Optional[str], Optional[int], str]:
        # Nivel 1: Ruta de carpeta exacta
        norm_path = normalize_path(event.file_path)
        if norm_path:
            for client in self.clients:
                for p in client.exact_paths:
                    np = normalize_path(p)
                    if np and (norm_path == np or norm_path.startswith(np + "/")):
                        return client.client_id, 1, f"exact_path:{np}"

        # Nivel 2: Encabezado de software contable / portal
        header_blob = normalize_text(f"{event.window_title} {event.url_or_domain}")
        if header_blob:
            for client in self.clients:
                if client.rfc and normalize_text(client.rfc) in header_blob:
                    return client.client_id, 2, f"header_rfc:{client.rfc}"
                norm_name = normalize_text(client.name)
                if norm_name and len(norm_name) >= 3 and norm_name in header_blob:
                    return client.client_id, 2, f"header_name:{client.name}"

        # Nivel 3: Diccionario de alias / palabras clave
        search_blob = normalize_text(
            f"{event.file_path} {event.window_title} {event.url_or_domain} {event.text}"
        )
        if search_blob:
            for client in self.clients:
                candidates = [client.name, *client.aliases]
                for alias in candidates:
                    na = normalize_text(alias)
                    if na and re.search(rf"(?<!\w){re.escape(na)}(?!\w)", search_blob):
                        return client.client_id, 3, f"alias:{alias}"

        # Nivel 4: Herencia temporal de 1–5 min en mensajería/correo
        if event.is_messaging_or_mail or normalize_text(event.source) in {"mail", "email", "chat", "messaging", "whatsapp", "teams"}:
            for ts, cid in reversed(self._recent_client_events):
                delta = event.timestamp_sec - ts
                if self.inheritance_min_sec <= delta <= self.inheritance_max_sec:
                    return cid, 4, f"temporal_inheritance:{round(delta, 1)}s"
                if delta > self.inheritance_max_sec:
                    break

        return None, None, "unmatched"

    def _classify_processes(self, event: ActivityEvent) -> list[str]:
        blob = normalize_text(
            f"{event.file_path} {event.window_title} {event.url_or_domain} {event.text}"
        )
        matched: list[str] = []
        for process_name, keywords in PROCESS_RULES.items():
            for kw in keywords:
                nkw = normalize_text(kw)
                if nkw and re.search(rf"(?<!\w){re.escape(nkw)}(?!\w)", blob):
                    matched.append(process_name)
                    break

        if not matched and (
            event.is_messaging_or_mail
            or normalize_text(event.source) in {"mail", "email", "chat", "messaging"}
        ):
            matched.append("Envío/Gestión de Información")

        return matched

    def classify(self, event: ActivityEvent) -> ClassificationResult:
        client_id, level, reason = self._resolve_client(event)
        if client_id and level in (1, 2, 3):
            self.record_resolved_client(event.timestamp_sec, client_id)

        processes = self._classify_processes(event)
        primary_process = processes[0] if processes else None

        return ClassificationResult(
            client_id=client_id,
            client_match_level=level,
            client_match_reason=reason,
            processes=processes,
            primary_process=primary_process,
        )