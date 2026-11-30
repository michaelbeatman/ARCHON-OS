"""
backend/handoff_desk.py
Standardisierter Agent-to-Agent Handoff-Desk (Pillar 2).
Erstellt bei Rollenübergaben (z. B. Researcher an Coder) ein formales Übergabe-Dokument
mit Prüfsumme, Annahmen und Akzeptanzkriterien gegen Informationsverlust.

Batch D/1+D/2: Vollständiges, typisiertes A2A-Envelope (message_id, reply_to,
correlation_id, confidence, attachments) und validierte Annahme mit
deterministischer Ergebnis-Kompression. Das *vollständige* Ergebnis bleibt
immer in ``deliverables_json`` — die Kompression betrifft nur die Ansicht.
"""

import contextlib
import contextvars
import datetime
import hashlib
import hmac
import json
import logging
import math
import os
import re
import secrets
import sqlite3
from typing import Any, Dict, Iterator, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError

logger = logging.getLogger("archon.handoff_desk")

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import resolve_db as _resolve_db
    DB_PATH = _resolve_db("agentic_memory.db")
except Exception:
    DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")

# Rueckwaertskompatible Defaults fuer die A2A-Envelope-Spalten (Migration in
# _init_db). Bestehende Zeilen behalten damit gueltige Werte.
_A2A_COLUMNS = (
    ("message_id", "TEXT DEFAULT ''"),
    ("reply_to", "TEXT DEFAULT ''"),
    ("correlation_id", "TEXT DEFAULT ''"),
    ("confidence", "REAL DEFAULT 1.0"),
    ("attachments_json", "TEXT DEFAULT '[]'"),
    ("trace_id", "TEXT DEFAULT ''"),
    ("session_id", "TEXT DEFAULT ''"),
    # M6/B5: Legacy-Zeilen waren immer Ergebnis-Envelopes. Der Produzent setzt
    # ab jetzt explizit `dispatched`; Bestandszeilen bleiben damit quittierbar.
    ("phase", "TEXT DEFAULT 'result'"),
)

# D11/S-11.3: ein einziger, fester Marker fuer alle Kuerzungen in der Handoff-Kette.
TRUNCATION_MARKER_TEMPLATE = "… [gekürzt: {n} Zeichen; vollständig in {artifact}] …"
HANDOFF_HMAC_PREFIX = "hmac-sha256:"
HANDOFF_HMAC_ENV = "ARCHON_HANDOFF_HMAC_KEY"
HANDOFF_HMAC_FALLBACK_ENV = "ARCHON_AUDIT_HMAC_KEY"

# D11/S-11.4 (MED): Korrelationsfelder duerfen nicht erfunden werden. Der
# Produzent einer Übergabe bindet hier die *echte* Trace-/Session-ID seiner
# Kante. `create_handoff()` uebernimmt diese Werte, wenn der Aufrufer keine
# expliziten Argumente liefert — statt `session_id=""` und einer synthetischen
# `correlation_id`. Die ContextVars werden beim Verlassen zurueckgesetzt.
_HANDOFF_TRACE_ID: contextvars.ContextVar[str] = contextvars.ContextVar(
    "archon_handoff_trace_id", default=""
)
_HANDOFF_SESSION_ID: contextvars.ContextVar[str] = contextvars.ContextVar(
    "archon_handoff_session_id", default=""
)


@contextlib.contextmanager
def bind_handoff_context(*, trace_id: str = "", session_id: str = "") -> Iterator[None]:
    """D11/S-11.4: echten Trace-/Session-Kontext an eine Übergabe binden.

    Explizite Argumente an ``create_handoff()`` haben weiterhin Vorrang. Der
    Kontextmanager ist fuer Produzenten gedacht, die `create_handoff()` ohne
    Korrelationsargumente aufrufen (z. B. Delegations-Watcher, API-Routen).
    """
    t_token = _HANDOFF_TRACE_ID.set(str(trace_id or ""))
    s_token = _HANDOFF_SESSION_ID.set(str(session_id or ""))
    try:
        yield
    finally:
        _HANDOFF_SESSION_ID.reset(s_token)
        _HANDOFF_TRACE_ID.reset(t_token)


def _prior_artifact(text: str) -> str:
    """Artefakt einer bereits gesetzten Kürzungsmarkierung (verschachtelte Kürzung)."""
    match = re.search(r"vollständig in ([^\]]+)\] …", text)
    return str(match.group(1)).strip() if match else ""


def mark_truncated(text: Any, limit: int, *, artifact: str = "Vollversion in Datenbank/Artefakt") -> str:
    """Kuerzt nie still: jeder Schnitt traegt einen festen, maschinenlesbaren Marker.

    Kopf und Ende bleiben erhalten (deterministisch, offline). Der Marker nennt
    die Anzahl verworfener Zeichen und den Ort der vollstaendigen Fassung.
    ``limit`` ist die maximale Gesamtlaenge INKLUSIVE Marker — sonst waechst
    eine markierte Kuerzung ueber das Budget des Konsumenten hinaus. Der Marker
    nennt weiterhin die TATSAECHLICH verworfenen Zeichen: weil der Marker selbst
    Budget verbraucht, ist das `len(raw) - cap` nicht mehr die verworfene Menge.
    """
    raw = str(text or "")
    cap = int(limit)
    if cap <= 0 or len(raw) <= cap:
        return raw
    # Bei mehrfach hintereinander gekuerzten Texten darf die aelteste,
    # autoritative Vollversion nicht durch die spaetere Ansichtsmarkierung
    # verdeckt werden (z. B. Boardroom: Debatte -> Panel).
    prior = _prior_artifact(raw)
    if prior and prior != artifact:
        artifact = f"{prior} | {artifact}"
    # Zwei Durchlaeufe: die Ziffernanzahl von `n` aendert die Markerlaenge und
    # damit das Inhaltsbudget. Die Iteration konvergiert sofort (hoechstens ein
    # zusaetzlicher Durchlauf beim Ziffernwechsel).
    n = len(raw) - cap
    marker = TRUNCATION_MARKER_TEMPLATE.format(n=n, artifact=artifact)
    budget = max(0, cap - len(marker))
    for _ in range(3):
        dropped = len(raw) - budget
        if dropped == n:
            break
        n = dropped
        marker = TRUNCATION_MARKER_TEMPLATE.format(n=n, artifact=artifact)
        budget = max(0, cap - len(marker))
    head = budget // 2
    tail = budget - head
    return raw[:head] + marker + (raw[-tail:] if tail else "")


class HandoffEnvelope(BaseModel):
    """D11/S-11.1: schema-validierter A2A-Envelope (Pydantic v2, extra=forbid)."""

    model_config = ConfigDict(extra="forbid")

    task_id: str = Field(..., min_length=1)
    from_agent: str = Field(..., min_length=1)
    to_agent: str = Field(..., min_length=1)
    deliverables: Dict[str, Any]
    acceptance_criteria: str
    # Pflichtfelder: der Aufrufer muss sie explizit setzen (Create-Helfer
    # befuellt sie aus Trace-Kontext bzw. task_id, falls nicht uebergeben).
    message_id: str = Field(..., min_length=1)
    reply_to: str
    # M6/D11-B5: kein erfundenes Korrelationsfeld. Ohne echten Trace bleibt
    # die Korrelation leer; `task_id` ist ein eigenes Feld der Envelope.
    correlation_id: str = ""
    trace_id: str
    session_id: str
    # Signierte Phasen-Kennung: der Auftrag vor dem Dispatch ist kein Ergebnis.
    phase: Literal["dispatched", "result"] = "result"
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    attachments: List[str] = Field(default_factory=list)


# D11-HIGH + 11-03/MED: blocked/failed/error/cancelled sind harte Ablehnungen.
# `delegated` ist der Platzhalter-Status des vor dem Dispatch angelegten
# Auftrags (archon/core/delegation.py) und daher KEIN Ergebnis.
_ACCEPTABLE_RESULT_STATUSES = frozenset({"done", "completed", "review", "ok"})


class HandoffDeliverables(BaseModel):
    """Minimal-Schema der Ergebnisdaten, die eine Annahme erlauben."""

    model_config = ConfigDict(extra="allow")

    result: str = ""
    status: str = ""


class StrictHandoffDeliverables(BaseModel):
    """D11/S-11.12: getyptes Deliverables-Schema ohne Schattenfelder.

    Bereitgestellt als Import-Vertrag für ``archon/routers/mesh.py``; die
    Verdrahtung des HTTP-Request-Modells liegt ausserhalb der Schreibrechte
    dieser Welle (Handoff an den Other-Agent).
    """

    model_config = ConfigDict(extra="forbid")

    result: str = Field(..., min_length=1)
    status: str = Field(..., min_length=1)


class StrictHandoffRequest(BaseModel):
    """Striktes Create-Request-Modell (400 statt späterem 500)."""

    model_config = ConfigDict(extra="forbid")

    task_id: str = Field(..., min_length=1)
    from_agent: str = Field(..., min_length=1)
    to_agent: str = Field(..., min_length=1)
    deliverables: StrictHandoffDeliverables
    acceptance_criteria: str = Field(..., min_length=1)


def _handoff_hmac_key() -> bytes:
    """HMAC-Key ausschliesslich aus der ENV (analog zur Audit-Kette)."""
    key = os.environ.get(HANDOFF_HMAC_ENV, "").strip().encode("utf-8")
    if not key:
        key = os.environ.get(HANDOFF_HMAC_FALLBACK_ENV, "").strip().encode("utf-8")
    if not key:
        raise RuntimeError(
            "[HandoffDesk] HMAC-Key fehlt: ARCHON_HANDOFF_HMAC_KEY bzw. "
            "ARCHON_AUDIT_HMAC_KEY muss gesetzt sein (kein nacktes SHA-256)."
        )
    return key


def _sign_envelope(envelope: HandoffEnvelope) -> str:
    """HMAC-SHA256 ueber die kanonische Envelope ( manipulationsevident )."""
    canonical = envelope.model_dump(mode="json")
    raw = json.dumps(canonical, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    digest = hmac.new(_handoff_hmac_key(), raw.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{HANDOFF_HMAC_PREFIX}{digest}"


def _coerce_confidence(value: Any) -> float:
    """Confidence ist immer eine Zahl in [0.0, 1.0]; Default 1.0.

    Nur fuer die *Eingabe* an ``create_handoff`` (Rueckwaertskompatibilitaet).
    SQLite-Rohwerte werden dagegen strikt validiert (siehe
    ``_confidence_from_row``): ein stilles Defaulten auf 1.0 wuerde den HMAC
    eines manipulierten Envelopes ungueltigerweise bestehen lassen.
    """
    try:
        conf = float(value)
    except (TypeError, ValueError):
        return 1.0
    return max(0.0, min(1.0, conf))


def _confidence_from_row(value: Any) -> float:
    """D11/S-11.8: strikte Validierung des signierten Rohwerts aus SQLite."""
    if value is None or isinstance(value, bool):
        raise ValueError("confidence ist kein gueltiger Zahlenwert")
    try:
        conf = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError("confidence ist kein gueltiger Zahlenwert") from exc
    if not math.isfinite(conf) or conf < 0.0 or conf > 1.0:
        raise ValueError(f"confidence out of range: {value!r}")
    return conf


def _attachments_from_row(value: Any) -> List[str]:
    """D11/S-11.8: ungueltiges attachments_json darf nicht zu [] werden."""
    if value is None or value == "":
        raise ValueError("attachments_json fehlt")
    try:
        parsed = json.loads(str(value))
    except (TypeError, ValueError) as exc:
        raise ValueError("attachments_json ist kein JSON-Array") from exc
    if not isinstance(parsed, list) or any(not isinstance(item, str) for item in parsed):
        raise ValueError("attachments_json ist kein JSON-Array von Strings")
    return list(parsed)


# D11/S-11.1: der vor dem Dispatch angelegte Envelope traegt den Auftragstext
# als `result`; genau dieser Text darf nie als Quittierung gelten. Er wird
# ueber den Vergleich mit den Akzeptanzkriterien erkannt (siehe Helper).
def _is_placeholder_result(result: str, status: str, criteria: str) -> bool:
    """Erkennt den konkreten Auftrags-Platzhalter (result == Kriterium).

    Ein reiner Platzhalter-Status reicht nicht: der Producer legt den
    Delegations-Envelope bewusst mit ``status=delegated`` vor dem Dispatch an.
    Die Echtheit der Übergabe wird über HMAC + Empfängeridentität geprüft, nicht
    über einen Status, der im Produktionspfad zwingend ein Platzhalter ist.
    """
    normalized = str(result or "").strip()
    if not normalized:
        return True
    # `result == auftrag`/Kriterium ist der im Audit verifizierte konkrete
    # Platzhalter — Auftragstext darf nie als Ergebnis durchgewinkt werden.
    if criteria and normalized == str(criteria).strip():
        return True
    return False


def summarize_for_handoff(text: Any, limit: int = 2000, *, artifact: str = "deliverables_json") -> str:
    """Deterministische Kompression eines einzelnen Ergebnistextes.

    ``backend/context_compactor.py`` verdichtet Konversationslisten
    (``ContextCompactor.compact_messages``), bietet aber keinen Helfer für
    einen einzelnen Ergebnistext. Diese Variante behält Kopf und Ende und
    markiert die Auslassung explizit. Sie ist rein deterministisch, offline
    und verliert nie die vollständige Fassung in der Datenbank: Aufrufer
    speichern immer den ganzen Text in ``deliverables_json``.
    """
    return mark_truncated(text, limit, artifact=artifact)


class HandoffDesk:
    def __init__(self, db_path: str = DB_PATH):
        self.db_path = db_path
        self._init_db()

    def _get_conn(self):
        parent = os.path.dirname(self.db_path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        with self._get_conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS agent_handoffs (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL,
                    from_agent TEXT NOT NULL,
                    to_agent TEXT NOT NULL,
                    deliverables_json TEXT NOT NULL,
                    acceptance_criteria TEXT NOT NULL,
                    payload_hash TEXT NOT NULL,
                    status TEXT DEFAULT 'pending_acceptance',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    accepted_at TIMESTAMP,
                    message_id TEXT DEFAULT '',
                    reply_to TEXT DEFAULT '',
                    correlation_id TEXT DEFAULT '',
                    confidence REAL DEFAULT 1.0,
                    attachments_json TEXT DEFAULT '[]',
                    trace_id TEXT DEFAULT '',
                    session_id TEXT DEFAULT ''
                )
            """)
            # Batch D/1: additive Migration — keine Zerstoerung bestehender Zeilen.
            cols = {r[1] for r in conn.execute("PRAGMA table_info(agent_handoffs)").fetchall()}
            for col_name, col_decl in _A2A_COLUMNS:
                if col_name not in cols:
                    conn.execute(f"ALTER TABLE agent_handoffs ADD COLUMN {col_name} {col_decl}")
            conn.commit()

    def create_handoff(
        self,
        task_id: str,
        from_agent: str,
        to_agent: str,
        deliverables: Any,
        acceptance_criteria: str,
        *,
        message_id: Optional[str] = None,
        reply_to: Optional[str] = None,
        correlation_id: Optional[str] = None,
        confidence: float = 1.0,
        attachments: Optional[List[str]] = None,
        trace_id: Optional[str] = None,
        session_id: Optional[str] = None,
        phase: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Erzeugt ein manipulationssicheres, Pydantic-validiertes A2A-Dokument."""
        # Sekunden-Stempel allein kollidiert bei mehreren Übergaben pro Sekunde.
        h_id = f"handoff-{datetime.datetime.now().strftime('%m%d%H%M%S')}-{secrets.token_hex(3)}"
        # Rueckwaertskompatibel: Dict *oder* HandoffEnvelope werden akzeptiert.
        if isinstance(deliverables, HandoffEnvelope):
            source = deliverables.model_dump()
            deliv = dict(source.get("deliverables") or {})
            acceptance_criteria = acceptance_criteria or source.get("acceptance_criteria", "")
            message_id = message_id or source.get("message_id")
            reply_to = reply_to if reply_to is not None else source.get("reply_to")
            correlation_id = correlation_id or source.get("correlation_id")
            trace_id = trace_id or source.get("trace_id")
            session_id = session_id or source.get("session_id")
            confidence = source.get("confidence", confidence)
            attachments = attachments if attachments is not None else source.get("attachments")
            phase = phase or source.get("phase") or "result"
        else:
            deliv = dict(deliverables or {})
        raw_phase = str(phase or "").strip().lower()
        if raw_phase and raw_phase not in ("dispatched", "result"):
            raise ValueError(f"handoff_phase_unknown: {phase!r}")
        resolved_phase = "dispatched" if raw_phase == "dispatched" else "result"
        # Kopie statt Mutation des Aufrufers; altes Format hatte kein 'status'.
        deliv.setdefault("status", "unknown")
        deliv["result"] = str(deliv.get("result") or "")
        result_text = deliv["result"]

        # D11/S-11.4 (MED): Korrelation NUR aus der signierten Kante. Der ambient
        # OTel-Trace-Kontext darf nicht in einen Handoff sickern — in kombinierten
        # Läufen stammt er sonst von einem fremden Test/Request.
        resolved_trace = str(trace_id or _HANDOFF_TRACE_ID.get() or "")
        resolved_session = str(session_id or _HANDOFF_SESSION_ID.get() or "")
        # M6/B5: NUR eine explizit übergebene Korrelation. Ein aus der Trace-ID
        # abgeleitetes "trace:<id>" ist ein synthetisches Format und würde in
        # kombinierten Läufen aus einem fremden aktiven Trace-Kontext entstehen.
        # Die echte trace_id steht separat im signierten Envelope.
        resolved_correlation = str(correlation_id or "")
        # H4a/I3: synthetische Korrelationen der Form "trace:<id>" / "task:<id>"
        # duerfen nie in die signierte Kante — sie entstehen aus fremdem
        # ambienten Trace-Kontext und sind keine echte A2A-Korrelation.
        if any(
            re.match(r"^(trace|task):", value.strip(), re.IGNORECASE)
            for value in (resolved_correlation, resolved_trace)
        ):
            raise ValueError("synthetic_correlation_id_rejected")
        envelope = HandoffEnvelope.model_validate({
            "task_id": str(task_id or ""),
            "from_agent": str(from_agent or ""),
            "to_agent": str(to_agent or ""),
            "deliverables": deliv,
            "acceptance_criteria": str(acceptance_criteria or ""),
            "message_id": str(message_id or f"msg-{secrets.token_hex(6)}"),
            "reply_to": str(reply_to or ""),
            "correlation_id": resolved_correlation,
            "trace_id": resolved_trace,
            "session_id": resolved_session,
            "phase": resolved_phase,
            "confidence": _coerce_confidence(confidence),
            "attachments": [str(x) for x in (attachments or [])],
        })
        env_data = envelope.model_dump()
        deliv_str = json.dumps(env_data["deliverables"], sort_keys=True, ensure_ascii=False)
        att_json = json.dumps(env_data["attachments"], sort_keys=True, ensure_ascii=False)
        p_hash = _sign_envelope(envelope)

        with self._get_conn() as conn:
            conn.execute("""
                INSERT INTO agent_handoffs (
                    id, task_id, from_agent, to_agent, deliverables_json,
                    acceptance_criteria, payload_hash, status, created_at,
                    message_id, reply_to, correlation_id, confidence, attachments_json,
                    trace_id, session_id, phase
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_acceptance', CURRENT_TIMESTAMP, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (h_id, envelope.task_id, envelope.from_agent, envelope.to_agent,
                  deliv_str, envelope.acceptance_criteria, p_hash, envelope.message_id,
                  envelope.reply_to, envelope.correlation_id, envelope.confidence,
                  att_json, envelope.trace_id, envelope.session_id, envelope.phase))
            conn.commit()

        return {
            "status": "pending_acceptance",
            "handoff_id": h_id,
            "task_id": envelope.task_id,
            "from_agent": envelope.from_agent,
            "to_agent": envelope.to_agent,
            "payload_hash": p_hash,
            "message_id": envelope.message_id,
            "reply_to": envelope.reply_to,
            "correlation_id": envelope.correlation_id,
            "trace_id": envelope.trace_id,
            "session_id": envelope.session_id,
            "phase": envelope.phase,
            "confidence": envelope.confidence,
            "attachments": envelope.attachments,
            "envelope": env_data,
            # Batch D/2: kompakte Ansicht; das volle Ergebnis liegt in der DB.
            "summary": summarize_for_handoff(result_text, artifact="deliverables_json"),
            "message": f"Übergabe von '{envelope.from_agent}' an '{envelope.to_agent}' protokolliert. Quittung ausstehend."
        }

    @staticmethod
    def _envelope_from_row(item: Dict[str, Any]) -> HandoffEnvelope:
        """Rekonstruiert den validierten Envelope aus einer SQLite-Zeile."""
        try:
            deliverables = json.loads(item.get("deliverables_json") or "{}")
        except (TypeError, ValueError) as exc:
            raise ValueError("deliverables_json ist kein JSON-Objekt") from exc
        if not isinstance(deliverables, dict):
            raise ValueError("deliverables_json ist kein JSON-Objekt")
        # D11/S-11.8: Rohwerte strikt validieren. Ein stilles Defaulten auf
        # 1.0 / [] liess den HMAC manipulierter Zeilen bestehen.
        attachments = _attachments_from_row(item.get("attachments_json"))
        return HandoffEnvelope.model_validate({
            "task_id": str(item.get("task_id") or ""),
            "from_agent": str(item.get("from_agent") or ""),
            "to_agent": str(item.get("to_agent") or ""),
            "deliverables": deliverables,
            "acceptance_criteria": str(item.get("acceptance_criteria") or ""),
            "message_id": str(item.get("message_id") or ""),
            "reply_to": str(item.get("reply_to") or ""),
            "correlation_id": str(item.get("correlation_id") or ""),
            "trace_id": str(item.get("trace_id") or ""),
            "session_id": str(item.get("session_id") or ""),
            "phase": str(item.get("phase") or "result"),
            "confidence": _confidence_from_row(item.get("confidence")),
            "attachments": [str(x) for x in attachments],
        })

    @staticmethod
    def verify_envelope(envelope: HandoffEnvelope, stored_hash: str) -> bool:
        """Constant-time Vergleich des HMAC gegen die gespeicherte Envelope."""
        stored = str(stored_hash or "")
        if not stored.startswith(HANDOFF_HMAC_PREFIX):
            return False  # alters SHA-256-Format ist nicht mehr vertrauenswuerdig
        return hmac.compare_digest(_sign_envelope(envelope), stored)

    def verify_payload_hash(self, handoff_id: str) -> bool:
        """Oeffentlicher Pruefpfad fuer Manipulationen an einer Übergabe.

        D11/S-11.8: Schema-invalide Rohwerte sind ein Verifikationsfehler,
        kein Grund, den defaulteten Envelope gegen den HMAC zu pruefen.
        """
        with self._get_conn() as conn:
            row = conn.execute(
                "SELECT * FROM agent_handoffs WHERE id = ?", (handoff_id,)
            ).fetchone()
            if not row:
                return False
            item = dict(row)
            try:
                envelope = self._envelope_from_row(item)
            except (ValidationError, ValueError, RuntimeError) as exc:
                logger.warning("[HandoffDesk] Envelope-Schema ungueltig: %s", exc)
                return False
            return self.verify_envelope(envelope, str(item.get("payload_hash") or ""))

    def accept_handoff(self, handoff_id: str, receiving_agent: str) -> Dict[str, Any]:
        """Der Folge-Agent quittiert die fehlerfreie Übernahme (validiert)."""
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM agent_handoffs WHERE id = ?", (handoff_id,))
            row = cur.fetchone()
            if not row:
                return {"status": "error", "message": f"Übergabe {handoff_id} nicht gefunden."}

            item = dict(row)
            # D11/MED: keine Self-Attestation und keine hermes-orchestrator-
            # Ausnahme mehr. Der Empfänger muss EXAKT mit dem signierten
            # Envelope übereinstimmen (Identität aus dem echten Executor).
            if item["to_agent"] != receiving_agent:
                return {"status": "error", "message": f"Agent {receiving_agent} ist nicht der autorisierte Empfänger."}

            # D11: HMAC vor jeder Annahme pruefen — manipulierte Envelopes
            # duerfen nie als "accepted" durchgewinkt werden.
            try:
                envelope = self._envelope_from_row(item)
                if not self.verify_envelope(envelope, str(item.get("payload_hash") or "")):
                    return {"status": "error", "message": f"Übergabe {handoff_id}: payload_hash ungueltig (Manipulation oder fehlender HMAC-Key)."}
                deliverables = HandoffDeliverables.model_validate(envelope.deliverables)
                result = deliverables.result.strip()
                status = deliverables.status.strip()
            except (ValidationError, ValueError, RuntimeError) as exc:
                return {"status": "error", "message": f"Übergabe {handoff_id}: Envelope-Schema ungueltig ({exc})."}
            if not result:
                return {"status": "error", "message": f"Übergabe {handoff_id} enthält kein Ergebnis (deliverables.result leer)."}
            if not status:
                return {"status": "error", "message": f"Übergabe {handoff_id} enthält keinen Status (deliverables.status leer)."}
            criteria = str(item.get("acceptance_criteria") or "").strip()
            if not criteria:
                return {"status": "error", "message": f"Übergabe {handoff_id} hat keine Akzeptanzkriterien."}
            # M6/B5: ein signierter Auftrag (phase=dispatched) ist kein Ergebnis —
            # auch dann nicht, wenn Text und Status inhaltlich plausible Werte haben.
            phase = str(item.get("phase") or envelope.phase or "result").strip().lower()
            if phase != "result":
                return {
                    "status": "error",
                    "message": (
                        f"Übergabe {handoff_id}: phase='{phase}' ist kein Ergebnis "
                        "(dispatched — echte Empfänger-Quittierung erforderlich)."
                    ),
                }
            if status.lower() not in _ACCEPTABLE_RESULT_STATUSES:
                return {
                    "status": "error",
                    "message": (
                        f"Übergabe {handoff_id}: Status '{status}' ist kein "
                        "erfolgreiches Ergebnis (handoff_status_not_acceptable)."
                    ),
                }
            # D11/S-11.1: Nicht-Leerheit ist keine Erfuellung. Der vor dem
            # Dispatch angelegte Envelope traegt den Auftrag als `result`
            # und `status=delegated` — das darf nie als Annahme gelten.
            if _is_placeholder_result(result, status, criteria):
                return {
                    "status": "error",
                    "message": (
                        f"Übergabe {handoff_id}: Platzhalter-Ergebnis "
                        f"(placeholder_result) — echte Empfänger-Quittierung erforderlich."
                    ),
                }

            conn.execute("""
                UPDATE agent_handoffs
                SET status = 'accepted', accepted_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """, (handoff_id,))
            conn.commit()

            return {
                "status": "accepted",
                "handoff_id": handoff_id,
                # D11/S-11.9: der verifizierte Entscheidungskontext aus dem
                # signierten Envelope wandert in die Annahme-Antwort, damit
                # nachgelagerte task_events ihn nicht verlieren.
                "deliverables": dict(envelope.deliverables),
                "acceptance_criteria": criteria,
                "confidence": float(envelope.confidence),
                "result": result,
                "result_status": status,
                # D11 (A8): verifizierte Korrelationsfakten aus dem signierten
                # Envelope an den automatischen Konsumenten durchreichen
                # (task_events.payload / mc_task_meta).Nie erfunden.
                "receiving_agent": str(item.get("to_agent") or receiving_agent),
                "trace_id": str(item.get("trace_id") or ""),
                "session_id": str(item.get("session_id") or ""),
                "correlation_id": str(item.get("correlation_id") or ""),
                "message": f"Übergabe von '{receiving_agent}' quittiert. Bearbeitung freigegeben."
            }

    def latest_handoff_id_for_task(
        self, task_id: Optional[str], *, to_agent: Optional[str] = None
    ) -> str:
        """D11/MED: reply_to-Kette aus SQLite lesen (SSOT), nicht aus einem RAM-Dict.

        Der Key ist immer dieselbe Aufgabe-/Projekt-ID, unter der auch
        ``create_handoff`` den Envelope ablegt. Ein Prozess-Reload verliert
        damit keine Kante mehr. ``to_agent`` erlaubt die gezielte Auswahl des
        Annahme-Envelope einer bestimmten Empfaengerkante (z. B. wenn der
        Ruecklauf-Envelope spaeter unter derselben task_id liegt).
        """
        key = str(task_id or "").strip()
        if not key:
            return ""
        try:
            with self._get_conn() as conn:
                if to_agent:
                    row = conn.execute(
                        "SELECT id FROM agent_handoffs WHERE task_id = ? AND to_agent = ? "
                        "ORDER BY created_at DESC, rowid DESC LIMIT 1",
                        (key, str(to_agent).strip()),
                    ).fetchone()
                else:
                    row = conn.execute(
                        "SELECT id FROM agent_handoffs WHERE task_id = ? "
                        "ORDER BY created_at DESC, rowid DESC LIMIT 1",
                        (key,),
                    ).fetchone()
                return str(row[0]) if row else ""
        except Exception as exc:
            logger.warning("[HandoffDesk] reply_to-Lookup fehlgeschlagen: %s", exc)
            return ""

    def get_handoff(self, handoff_id: str) -> Optional[Dict[str, Any]]:
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM agent_handoffs WHERE id = ?", (handoff_id,))
            row = cur.fetchone()
            if not row:
                return None
            d = dict(row)
            try:
                d["deliverables"] = json.loads(d["deliverables_json"])
            except Exception:
                d["deliverables"] = {}
            # Batch D/1: Anhaenge als Liste, nicht als rohen JSON-String.
            try:
                d["attachments"] = json.loads(d.get("attachments_json") or "[]")
            except Exception:
                d["attachments"] = []
            if not isinstance(d["attachments"], list):
                d["attachments"] = []
            d["confidence"] = _coerce_confidence(d.get("confidence"))
            d["message_id"] = str(d.get("message_id") or "")
            d["reply_to"] = str(d.get("reply_to") or "")
            d["correlation_id"] = str(d.get("correlation_id") or "")
            d["trace_id"] = str(d.get("trace_id") or "")
            d["session_id"] = str(d.get("session_id") or "")
            d["phase"] = str(d.get("phase") or "result")
            try:
                d["envelope"] = self._envelope_from_row(d).model_dump()
                d["envelope_schema_invalid"] = False
            except (ValidationError, ValueError):
                d["envelope"] = None
                d["envelope_schema_invalid"] = True
            # Batch D/2: kompakte Ansicht on demand, voller Text in deliverables.
            d["summary"] = summarize_for_handoff(
                d["deliverables"].get("result", "") if isinstance(d.get("deliverables"), dict) else "",
                artifact="deliverables_json",
            )
            return d

handoff_desk = HandoffDesk()


def require_accepted_handoff(
    task_id: str,
    executor_agent: str,
    *,
    desk: Optional[HandoffDesk] = None,
    require_envelope: bool = False,
    allow_dispatched_order: bool = False,
) -> Dict[str, Any]:
    """D11/MED + P0/B1/B9: HARD GATE vor jedem kostenpflichtigen Dispatch.

    Der bisherige Konsument `accept_handoff` schrieb nur ein Event und liess
    die Ausführung unabhängig davon weiterlaufen (§0: Produzent + Konsument,
    aber kein Effekt). Diese Funktion liefert eine verbindliche Entscheidung:

    * Empfängeridentität kommt vom **eigentlichen Executor**, nicht aus dem
      signierten Envelope (keine Self-Attestation);
    * HMAC/Schema werden erneut geprüft;
    * ohne gültige, akzeptierte Übergabe → ``allowed=False`` (Task muss
      `blocked` + HITL/DLQ werden, kein LLM-Call);
    * ``require_envelope=True`` (Delegations-Kinder): fehlender Envelope ist
      ein harter Block, kein ``no_handoff_for_task``-Freischein;
    * ``allow_dispatched_order=True`` (P0/B1/B9, nur zusammen mit
      ``require_envelope``): der signierte Auftrag ``phase="dispatched"``
      passiert den Vor-Dispatch-Gate als ``active_order``. Er wird dadurch
      **nicht** quittiert — ``accept_handoff()`` bleibt auf ``phase="result"``
      beschraenkt. Ohne dieses Flag bleibt dispatched eine harte Ablehnung.

    Für `backend/operations_api.py` (W3-B) bereitgestellt: direkt vor
    `dispatch_to_omniroute_or_container()` aufrufen und bei ``allowed=False``
    den Task blockieren.
    """
    desk = desk or handoff_desk
    tid = str(task_id or "").strip()
    executor = str(executor_agent or "").strip()
    if not tid or not executor:
        return {"allowed": False, "reason": "task_id/executor_agent fehlt"}
    # Bevorzugt den Annahme-Envelope dieser Empfaengerkante: nach Abschluss
    # legt der Watcher einen Ruecklauf-Envelope unter derselben task_id an.
    handoff_id = desk.latest_handoff_id_for_task(tid, to_agent=executor) or desk.latest_handoff_id_for_task(tid)
    if not handoff_id:
        # D11-H3: fuer Delegations-Kinder ist der Envelope Pflicht. Ohne
        # vor dem Dispatch angelegten, signierten Envelope darf kein
        # kostenpflichtiger LLM-Call stattfinden.
        if require_envelope:
            return {
                "allowed": False, "handoff_id": "",
                "reason": "missing_handoff_envelope",
            }
        # Direkte Kanban-Tasks ohne Delegation bleiben erlaubt (kein erfundener
        # Envelope). Diese Einstellung ist NUR fuer Nicht-Delegationen gedacht.
        return {"allowed": True, "handoff_id": "", "reason": "no_handoff_for_task"}
    with desk._get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM agent_handoffs WHERE id = ?", (handoff_id,)
        ).fetchone()
    if not row:
        return {"allowed": False, "handoff_id": handoff_id, "reason": "handoff_missing"}
    item = dict(row)
    if str(item.get("to_agent") or "") != executor:
        return {
            "allowed": False, "handoff_id": handoff_id,
            "reason": f"executor_mismatch: {executor} != {item.get('to_agent')}",
        }
    try:
        envelope = desk._envelope_from_row(item)
        if not desk.verify_envelope(envelope, str(item.get("payload_hash") or "")):
            return {"allowed": False, "handoff_id": handoff_id, "reason": "handoff_hmac_invalid"}
    except Exception as exc:
        return {"allowed": False, "handoff_id": handoff_id, "reason": f"handoff_schema_invalid: {exc}"}
    # P0/B1/B9: Phase ist Teil der signierten Kante. `dispatched` ist ein
    # Auftrag VOR dem Dispatch — am expliziten Vor-Dispatch-Gate zulaessig,
    # aber niemals eine Quittierung. Der Regel-Gate (ohne Flag) lehnt ihn
    # weiterhin ab; `accept_handoff()` akzeptiert nur `phase="result"`.
    phase = str(item.get("phase") or envelope.phase or "result").strip().lower()
    order_allowed = (
        phase == "dispatched"
        and bool(require_envelope)
        and bool(allow_dispatched_order)
    )
    if phase != "result" and not order_allowed:
        return {
            "allowed": False, "handoff_id": handoff_id,
            "reason": "handoff_phase_dispatched: Auftrag ist kein Ergebnis",
        }
    # Auch ein noch nicht quittierter Envelope wird nach Inhalt geprüft:
    # der Auftragstext darf nicht als Ergebnis durchgewinkt werden.
    try:
        payload = HandoffDeliverables.model_validate(envelope.deliverables)
        result_text = str(payload.result or "").strip()
        status_text = str(payload.status or "").strip()
    except (ValidationError, ValueError) as exc:
        return {
            "allowed": False, "handoff_id": handoff_id,
            "reason": f"handoff_schema_invalid: {exc}",
        }
    criteria_text = str(item.get("acceptance_criteria") or "").strip()
    if _is_placeholder_result(result_text, status_text, criteria_text):
        return {
            "allowed": False, "handoff_id": handoff_id,
            "reason": "handoff_placeholder_result: Auftrag ist kein Ergebnis",
        }
    if order_allowed and not criteria_text:
        # D11-MED: der Vor-Dispatch-Zweig darf niemals ohne echte
        # Akzeptanzkriterien passieren — sonst wird ein signierter Auftrag
        # ohne geprüfte Kriterien zum kostenpflichtigen Dispatch freigegeben.
        return {
            "allowed": False, "handoff_id": handoff_id,
            "reason": "handoff_criteria_missing",
        }
    if order_allowed:
        # HMAC, Empfängeridentität und Schema sind oben verified. Der Auftrag
        # bleibt pending_acceptance: keine Quittierung, kein SQL-Phasen-Toggle.
        return {
            "allowed": True,
            "handoff_id": handoff_id,
            "reason": "active_order",
            "phase": "dispatched",
            "trace_id": str(item.get("trace_id") or ""),
            "session_id": str(item.get("session_id") or ""),
            "correlation_id": str(item.get("correlation_id") or ""),
        }
    # Nur echte, HMAC-verifizierte Envelopes werden vom Gate quittiert;
    # Platzhalter sind oben bereits zurueckgewiesen und bleiben unveraendert.
    if str(item.get("status") or "") != "accepted":
        result = desk.accept_handoff(handoff_id, executor)
        if str(result.get("status") or "") != "accepted":
            return {
                "allowed": False, "handoff_id": handoff_id,
                "reason": f"handoff_not_accepted: {result.get('message')}",
            }
    return {
        "allowed": True,
        "handoff_id": handoff_id,
        "reason": "accepted",
        "trace_id": str(item.get("trace_id") or ""),
        "session_id": str(item.get("session_id") or ""),
        "correlation_id": str(item.get("correlation_id") or ""),
    }

