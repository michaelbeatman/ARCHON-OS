import asyncio
import inspect
import json
import logging
import os
import random
import re
import threading
import time
import uuid
import weakref
from datetime import datetime
from typing import Any, AsyncGenerator, Dict, List, Optional

import httpx

from backend.llm_finish_guard import inspect_llm_completion

logger = logging.getLogger("agent_router")

def _audit_strict() -> bool:
    """D05/M: Schreibfehler im GoBD-Nachweis sind default fail-closed."""
    return str(os.environ.get("ARCHON_AUDIT_STRICT", "1") or "1").strip().lower() not in {
        "0", "false", "no", "off",
    }


def _provider_payload_has_content(body_text: Any) -> bool:
    """I3/H4a: echte LLM-Nutzlast — kein HTTP-200-Erfolg ohne Inhalt."""
    if not isinstance(body_text, str) or not body_text.strip():
        return False
    try:
        data = json.loads(body_text)
    except (TypeError, ValueError):
        return False
    if not isinstance(data, dict):
        return False
    choices = data.get("choices")
    if isinstance(choices, list) and choices:
        first = choices[0] if isinstance(choices[0], dict) else {}
        msg = m if isinstance(m := first.get("message"), dict) else {}
        if msg.get("content") or first.get("text") or first.get("content"):
            return True
    blocks = data.get("content")
    if isinstance(blocks, list):
        if any(isinstance(b, dict) and b.get("text") for b in blocks):
            return True
    elif isinstance(blocks, str) and blocks.strip():
        return True
    for key in ("output", "result"):
        if isinstance(data.get(key), str) and data[key].strip():
            return True
    return False


def _classify_router_provider_hop(status_code: Any, body_text: Any) -> tuple[str, str]:
    """I3/H4a: Breaker-Klasse + sichtbarer Grund, ohne Seiteneffekt."""
    try:
        code = int(status_code)
    except (TypeError, ValueError):
        code = 0
    if code in (401, 403, 404):
        return "neutral", ""
    if 200 <= code < 300:
        if _provider_payload_has_content(body_text):
            return "success", ""
        return "failure", "EMPTY_LLM_RESPONSE"
    if code >= 500 or code == 429:
        return "failure", "PROVIDER_UNAVAILABLE"
    return "failure", "PROVIDER_HTTP_ERROR"


def _record_router_provider_hop(
    breaker: Any, provider_id: str, status_code: Any, body_text: Any = ""
) -> tuple[str, str]:
    """I3/H4a: einziger Chokepoint fuer Router-Breaker-Updates.

    Vorher wurde bei jeder 2xx sofort ``record_success`` gerufen — noch bevor
    ``resp.json()`` und der Antworttext geprueft wurden. Ein leerer Provider-
    Hop machte den Breaker damit kuenstlich gesund. Jetzt gilt dieselbe
    Reihenfolge wie in ``core_dispatcher._record_provider_hop``: Klassifikation
    anhand der validierten Nutzlast, dann Breaker-Event.
    """
    outcome, reason = _classify_router_provider_hop(status_code, body_text)
    if outcome == "failure":
        breaker.record_failure(provider_id)
    elif outcome == "success":
        breaker.record_success(provider_id)
    return outcome, reason


def _resolved_context_window(model: str, policy: Dict[str, Any]) -> int:
    """D11-06/MED: modell-dynamisches Kontextfenster aus der SSOT.

    ``guardian_limits.json`` liefert nur den Override für unbekannte/lokale
    Modelle. Bekannte Modellfamilien (128k/200k/1M) werden von
    ``resolve_model_context_window()`` aus ``backend/context_compactor.py``
    bestimmt — der 32k-Wert darf sie nicht kappen. Fällt die SSOT aus, bleibt
    der sichere 32k-Fallback, aber mit sichtbarem Fehler im Log.
    """
    try:
        from backend.context_compactor import resolve_model_context_window

        try:
            override = int(policy.get("max_context_tokens", 32000))
        except (TypeError, ValueError):
            override = 32000
        return int(resolve_model_context_window(model, configured_override=override))
    except Exception as exc:
        logger.error(
            "[AgentRouter] Kontextfenster-SSOT nicht verfügbar — sicherer 32k-Fallback: %s",
            exc,
        )
        return 32000


def _issue_execution_receipt(**kwargs: Any) -> None:
    """D05/M: kein LLM-Erfolg ohne Execution-Receipt-Ketteneintrag.

    Vorher wurde ein fehlgeschlagener Receipt-Schreibvorgang nur gewarnt und
    der Antworttext trotzdem zurückgegeben. Bei ``ARCHON_AUDIT_STRICT=1``
    (Default) wird der Aufruf jetzt hart abgebrochen; nur der explizite
    Opt-out (``=0``) lässt den Fehler sichtbar markiert passieren.
    """
    try:
        from backend.execution_receipt_ledger import execution_receipt_ledger
        execution_receipt_ledger.issue_receipt(**kwargs)
    except Exception as exc:
        logger.error("[AgentRouter] Audit-Logging (execution receipt) fehlgeschlagen: %s", exc)
        if _audit_strict():
            raise RuntimeError("audit_write_failed") from exc


from backend.llm_kernel import AUTO_MODEL_MAP  # noqa: E402

# D13/MED (W3-D): gezählte Wiederholungen liegen persistiert in
# `backend.trajectory_budget.trajectory_repeat_budget`. `reserve_hop(...,
# allow_repeat=True)` konsumiert genau dieses repeat_budget und blockiert mit
# `CYCLE_DETECTED/REPEAT_BUDGET_EXCEEDED`, sobald es aufgebraucht ist. Ein
# eigener RAM-Zähler im Router würde die SSOT duplizieren und bei Restart
# verloren gehen — daher bewusst KEIN lokaler Zähler mehr.

OPENROUTER_FALLBACK_CHAIN = [
    "deepseek/deepseek-chat",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "openai/gpt-4o-mini"
]

BUDGET_WARN_MARKER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", ".budget_warn.json")


async def _router_provider_backoff(status_code: int = 0, headers: Optional[Dict[str, str]] = None) -> None:
    """H1: Jitter-Backoff nach fehlgeschlagenem Provider-Hop im Agent-Router."""
    delay = 0.2
    if status_code == 429:
        try:
            delay = max(delay, float(dict(headers or {}).get("Retry-After", "0")))
        except (TypeError, ValueError):
            pass
    await asyncio.sleep(min(3.0, delay) * (0.75 + random.random() * 0.5))


class BudgetExceededError(RuntimeError):
    """Wird geworfen, wenn das Tagesbudget zu 100% ausgeschöpft ist und kein Override aktiv ist."""


class SilentFailureBlockedError(BudgetExceededError):
    """Agent E: Flightlog-Flags -> status=blocked, needs_human, kein Erfolg."""

    def __init__(self, run_id: str, flags: List[str]):
        self.status = "blocked"
        self.needs_human = True
        self.failure_reason = "SILENT_FAILURE"
        self.run_id = run_id
        self.flags = list(flags or [])
        super().__init__(
            f"[SILENT_FAILURE] run={run_id} flags={','.join(self.flags)} — HITL erforderlich"
        )


def _audit_silent_failure(run_id: str, flags: List[str]) -> None:
    msg = f"SILENT_FAILURE im Agent-Router: run={run_id} flags={','.join(flags)}"
    logger.error("[AgentRouter] %s", msg)
    errors: List[str] = []
    try:
        from archon.core.mission_control import mc_append_audit_sqlite
        mc_append_audit_sqlite("agent_router", msg, run_id or "_system")
    except Exception as exc:
        errors.append(f"audit: {exc}")
        logger.error("[AgentRouter] Silent-Failure-Audit fehlgeschlagen: %s", exc)
    try:
        from archon.core.runtime import broadcast_event
        broadcast_event("hitl_required", {
            "run_id": run_id, "status": "blocked",
            "failure_reason": "SILENT_FAILURE", "flags": list(flags or []),
        })
    except Exception as exc:
        errors.append(f"broadcast: {exc}")
        logger.error("[AgentRouter] Silent-Failure-HITL-Broadcast fehlgeschlagen: %s", exc)
    # D07/MED: ein als HITL markierter Fehler darf nicht revisionslos oder
    # unsichtbar versanden — kein DEBUG, kein pass.
    if errors:
        raise RuntimeError(
            "SILENT_FAILURE-Eskalation unvollstaendig: " + "; ".join(errors)
        )


def _detect_chat_silent_failure(run_id: str, final_output: str) -> List[str]:
    """Agent E: detect_silent_failures() im Chat-/Stream-Abschluss."""
    if not run_id:
        return []
    try:
        from backend.flightlog_backtester import detect_silent_failures
        report = detect_silent_failures(
            run_id, final_status="success", final_output=str(final_output or "")
        )
        flags = [str(x) for x in (report.get("flags") or [])]
        # D12: der Tool-Chokepoint schreibt unter der aktiven Trace-ID, der
        # Chat-Konsument fragte bisher nur die Router-TID ab -> 0 Events,
        # Silent-Failure-Guard wirkungslos. Zweiten Namespace mitpruefen.
        if not flags:
            try:
                from backend.trace_context import current_trace_id
                trace_run = str(current_trace_id() or "").strip()
                if trace_run and trace_run != run_id:
                    alt = detect_silent_failures(
                        trace_run, final_status="success", final_output=str(final_output or "")
                    )
                    flags = [str(x) for x in (alt.get("flags") or [])]
            except Exception as alt_exc:
                logger.debug("[AgentRouter] Trace-ID-Flightlog-Fallback nicht verfuegbar: %s", alt_exc)
        if flags:
            _audit_silent_failure(run_id, flags)
        return flags
    except Exception as exc:
        # Fail-closed: Detektor nicht auswertbar -> kein Erfolg quittieren.
        logger.error("[AgentRouter] Silent-Failure-Detektor nicht verfuegbar: %s", exc)
        flags = ["detector_unavailable"]
        _audit_silent_failure(run_id, flags)
        return flags


class RoutePolicy:
    def __init__(self, requires_high_reasoning: bool = False, max_cost_per_1k: float = 1.0, data_residency_local_only: bool = False):
        self.requires_high_reasoning = requires_high_reasoning
        self.max_cost_per_1k = max_cost_per_1k
        self.data_residency_local_only = data_residency_local_only

class AgentRouter:
    """
    Hardware Abstraction Layer (HAL) for LLM routing.
    Routes tasks dynamically, enforces Token Guard budgets, and provides automatic provider fallback.
    """
    
    def __init__(self):
        self.active_tasks: Dict[str, Any] = {}
        # 12-01: finish_reason/truncated der letzten Completion — kein stiller "Erfolg".
        self.last_completion_meta: Dict[str, Any] = {}
        self._guardian_cache: Dict[str, Any] = {"ts": 0.0, "daily_budget": 2.0, "max_context_tokens": 32000}
        self._spend_cache: Dict[str, Any] = {"ts": 0.0, "spend": 0.0, "ok": False}
        self._guard_cache_lock = threading.Lock()
        # H12: id()-basierte Caches veralten nach GC eines Loops und halten
        # Connection-Pools ewig fest. WeakKeyDictionary wie in
        # core_dispatcher.py:321 — der Loop ist der richtige Schlüssel.
        self._http_clients: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, httpx.AsyncClient]" = weakref.WeakKeyDictionary()

    def _enforce_token_guard(self, messages: List[Dict], provider: str, model: str, reasoning_level: str) -> tuple:
        """F-056: gesperrter Einstieg — kein paralleler Cache-Rebuild.

        D13/HIGH: Guard-Ausfall ist fail-closed `blocked`, nie Debug-Log.
        """
        with self._guard_cache_lock:
            try:
                return self._enforce_token_guard_unlocked(messages, provider, model, reasoning_level)
            except BudgetExceededError:
                raise
            except Exception as exc:
                logger.error("[AgentRouter] Token-Guard nicht auswertbar — fail-closed: %s", exc)
                raise BudgetExceededError(f"[GUARD_UNAVAILABLE]: {exc}") from exc

    # --- Token Guard: Verbrauchsmessung -------------------------------------
    # Bewusst NICHT über /api/guardian/stats: dieser Endpunkt blockiert bei
    # 24h-Abfragen den Worker. Hier wird direkt und mit hartem Zeitlimit gelesen.
    def _daily_spend_usd(self) -> tuple:
        """Summe der LLM-Kosten der letzten 24h aus allen state.db (max. 2s, read-only)."""
        now = time.time()
        if self._spend_cache.get("ok") and (now - self._spend_cache.get("ts", 0.0)) < 60.0:
            return float(self._spend_cache["spend"]), True

        import glob
        import sqlite3

        total = 0.0
        ok = False
        db_errors = 0
        deadline = now + 2.0
        dbs = []
        try:
            from archon.core.paths import HERMES_PROFILES_BASE, STATE_DB_PATH
            dbs.extend(glob.glob(os.path.join(HERMES_PROFILES_BASE, "*", "state.db")))
            dbs.append(STATE_DB_PATH)
        except Exception as exc:
            logger.debug(f"[AgentRouter] Konnte Hermes-State-DB-Pfade nicht aufloesen: {exc}")
        dbs.extend(glob.glob("/opt/data/profiles/*/state.db"))
        dbs.append("/opt/data/state.db")
        dbs.append(os.path.expanduser("~/.hermes/state.db"))
        dbs = sorted({os.path.abspath(p) for p in dbs if p and os.path.exists(p)})
        for db in dbs:
            if time.time() > deadline:
                db_errors += 1
                break
            try:
                from backend.db_paths import DB_BUSY_TIMEOUT_S

                con = sqlite3.connect(
                    f"file:{db}?mode=ro", uri=True, timeout=DB_BUSY_TIMEOUT_S
                )
                try:
                    row = con.execute(
                        "SELECT COALESCE(SUM(estimated_cost_usd), 0) FROM session_model_usage "
                        "WHERE COALESCE(last_seen, first_seen, 0) >= ?",
                        (now - 86400,),
                    ).fetchone()
                    if row:
                        total += float(row[0] or 0.0)
                        ok = True
                finally:
                    con.close()
            except Exception:
                db_errors += 1
                continue

        # Der eigene Buchungsbeleg zaehlt immer mit. Er deckt auch den Fall ab, dass
        # keine Hermes-state.db lesbar ist ("inf von $2.00", Notschalter vom 05.12.).
        from backend.daily_budget import ledger_spend_usd
        booked = ledger_spend_usd()
        if booked is not None:
            total, ok = max(total, booked), True

        # P0-9: Frueher galt Fail-Closed nur, wenn DBs vorhanden, aber unlesbar
        # waren. Ohnestate.db (frische Installation / falscher Pfad) blieb
        # ``ok=False`` und der Budget-Check wurde komplett uebersprungen.
        if not ok and not self._budget_override():
            logger.error("[TokenGuard] Verbrauch nicht verifizierbar — Budget-Check fail-closed (Block).")
            total = float("inf")
            ok = True

        self._spend_cache = {"ts": now, "spend": total, "ok": ok}
        return total, ok

    def _budget_override(self) -> bool:
        """Notausstieg: Umgebungsvariable oder cost-budget.json -> "override": true."""
        if str(os.environ.get("ARCHON_BUDGET_OVERRIDE", "")).lower() in ("1", "true", "yes", "on"):
            return True
        cost_file = os.path.expanduser("~/.hermes/cost-budget.json")
        if not os.path.exists(cost_file):
            cost_file = "/opt/data/cost-budget.json"
        try:
            if os.path.exists(cost_file):
                with open(cost_file, "r", encoding="utf-8") as f:
                    return bool(json.load(f).get("override", False))
        except (OSError, ValueError) as exc:
            logger.warning(f"[AgentRouter] cost-budget.json Override nicht lesbar: {exc}")
        return False

    def _warn_budget_once(self, spend: float, budget: float) -> None:
        """Einmal pro Kalendertag Telegram-Warnung bei >= 80% Budget."""
        today = datetime.now().strftime("%Y-%m-%d")
        try:
            state = {}  # type: ignore[var-annotated]
            if os.path.exists(BUDGET_WARN_MARKER):
                with open(BUDGET_WARN_MARKER, "r", encoding="utf-8") as f:
                    state = json.load(f) or {}
            if state.get("date") == today:
                return
            import telegram_notify
            telegram_notify.send_telegram_message(
                f"⚠️ *Token Guard*: Tagesbudget zu {spend / budget * 100:.0f}% verbraucht.\n"
                f"Verbrauch: *${spend:.2f}* von *${budget:.2f}*.\n"
                f"Bei 100% werden LLM-Aufrufe blockiert."
            )
            os.makedirs(os.path.dirname(BUDGET_WARN_MARKER), exist_ok=True)
            with open(BUDGET_WARN_MARKER, "w", encoding="utf-8") as f:
                json.dump({"date": today, "spend": round(spend, 4)}, f)
        except Exception as e:
            logger.warning(f"[TokenGuard] Budget-Warnung nicht gesendet: {e}")

    def _get_shared_client(self) -> httpx.AsyncClient:
        loop = asyncio.get_running_loop()
        client = self._http_clients.get(loop)
        if client is None or client.is_closed:
            client = httpx.AsyncClient(
                timeout=90.0,
                limits=httpx.Limits(max_keepalive_connections=25, max_connections=100)
            )
            self._http_clients[loop] = client
        return client

    async def close_http_clients(self) -> None:
        """D08/MED: zentrale Schliesskette für die loop-keyed Client-Pools.

        `main.py` registriert den Hook (DELEGATED an A9); diese Methode ist der
        konsumentenseitige Teil und darf mehrfach/parallel gerufen werden.
        """
        clients = []
        try:
            clients = list(self._http_clients.values())
        except Exception as exc:
            logger.debug("[AgentRouter] HTTP-Client-Snapshot fehlgeschlagen: %s", exc)
        for client in clients:
            try:
                if not client.is_closed:
                    await client.aclose()
            except Exception as exc:
                logger.debug("[AgentRouter] HTTP-Client-Close fehlgeschlagen: %s", exc)
        try:
            self._http_clients.clear()
        except Exception as exc:
            logger.debug("[AgentRouter] HTTP-Client-Dict-Clear fehlgeschlagen: %s", exc)

    def _get_guardian_policy(self) -> Dict[str, Any]:
        now = time.time()
        if now - self._guardian_cache.get("ts", 0.0) < 15.0:
            return self._guardian_cache

        daily_budget = 2.0
        max_context_tokens = 32000
        try:
            cost_file = os.path.expanduser("~/.hermes/cost-budget.json")
            if not os.path.exists(cost_file):
                cost_file = "/opt/data/cost-budget.json"
            if os.path.exists(cost_file):
                with open(cost_file, "r", encoding="utf-8") as f:
                    bdata = json.load(f)
                    daily_budget = float(bdata.get("daily_budget", 2.0))
        except (OSError, ValueError, TypeError) as exc:
            logger.warning(f"[AgentRouter] cost-budget.json nicht lesbar, nutze Default-Budget: {exc}")

        try:
            # D13/MED: gemeinsamer Pfad mit der Guardian-UI statt eigener
            # `<workspace>/memory/`-Ableitung (Host/Container-Drift).
            from archon.core.paths import GUARDIAN_LIMITS_FILE
            limits_file = GUARDIAN_LIMITS_FILE
            if os.path.exists(limits_file):
                with open(limits_file, "r", encoding="utf-8") as f:
                    ldata = json.load(f)
                    max_context_tokens = int(ldata.get("max_context_tokens", 32000))
        except (OSError, ValueError, TypeError) as exc:
            logger.warning(f"[AgentRouter] guardian_limits.json nicht lesbar, nutze Default: {exc}")

        current_spend, spend_ok = self._daily_spend_usd()

        cb_cfg = {}
        try:
            from backend.autonomy_settings import get_module_config
            cb_cfg = get_module_config("circuit_breaker")
        except Exception as exc:
            logger.debug(f"[AgentRouter] Circuit-Breaker-Config Fallback auf Defaults: {exc}")

        # D13/HIGH: harte Code-Invarianten — Config darf den Guard nicht
        # abschalten oder die Schwellen ueber/clampen.
        def _clamp_int(value: Any, low: int, high: int, default: int) -> int:
            try:
                return max(low, min(high, int(value)))
            except (TypeError, ValueError):
                return default

        def _clamp_float(value: Any, low: float, high: float, default: float) -> float:
            try:
                return max(low, min(high, float(value)))
            except (TypeError, ValueError):
                return default

        _disable_requested = not bool(cb_cfg.get("loop_detection_enabled", True))
        _disable_allowed = os.environ.get("ARCHON_ALLOW_LOOP_DETECTION_OFF", "").strip() == "1"
        _loop_enabled = True
        if _disable_requested:
            if _disable_allowed:
                _loop_enabled = False
                logger.error(
                    "[AgentRouter] LOOP_DETECTION_OFF explizit erlaubt via "
                    "ARCHON_ALLOW_LOOP_DETECTION_OFF — Audit-Event."
                )
                try:
                    from archon.core.mission_control import mc_append_audit_sqlite
                    mc_append_audit_sqlite(
                        "agent_router", "LOOP_DETECTION_OFF via ENV-Override erlaubt",
                        "_system",
                    )
                except Exception:
                    pass
            else:
                logger.error(
                    "[AgentRouter] loop_detection_enabled=False ohne ARCHON_ALLOW_LOOP_DETECTION_OFF "
                    "ignoriert — Guard bleibt fail-closed aktiv."
                )

        self._guardian_cache = {
            "ts": now,
            "daily_budget": daily_budget,
            "current_spend": current_spend,
            "spend_ok": spend_ok,
            "max_context_tokens": max_context_tokens,
            "loop_detection_enabled": _loop_enabled,
            "max_identical_turns": _clamp_int(cb_cfg.get("max_identical_turns"), 2, 10, 3),
            "jaccard_similarity_threshold": _clamp_float(
                cb_cfg.get("jaccard_similarity_threshold"), 0.5, 0.99, 0.90),
            "max_steps_per_task": _clamp_int(cb_cfg.get("max_steps_per_task"), 5, 30, 15),
            "budget_downgrade_threshold_pct": _clamp_int(
                cb_cfg.get("budget_downgrade_threshold_pct"), 50, 95, 80),
            "token_clipper_enabled": bool(cb_cfg.get("token_clipper_enabled", True))
        }
        return self._guardian_cache

    @staticmethod
    def guard_window_size(policy: Optional[Dict[str, Any]] = None) -> int:
        """HANDOFF an core_dispatcher.py: Boardroom-Slice >= max_steps+1."""
        from backend.trajectory_budget import guard_window_size as _gws
        return _gws(policy or None)

    def _compress_conversation_window(self, messages: List[Dict], max_ctx_chars: int) -> List[Dict]:
        """
        Sliding Window Memory Compression (Pillar 4 / Transient Context Compression):
        Verhindert Datenverlust bei langen Sessions (> max_context_tokens).
        Extrahiert Beschlüsse, Rollen-Aussagen und Kontext aus überlaufenden Nachrichten
        und bindet sie als kompakte Zusammenfassung dauerhaft oben im Prompt ein.
        """
        if len(messages) <= 3:
            return messages

        # F011/B-11: Session-/Tenant-Kontext einmal ableiten (kein erfundenes
        # Korrelationsfeld) und als Artefakt-Ziel für Kürzungsmarker nutzen.
        try:
            from backend.lossless_session_dag import derive_session_id, derive_tenant_id
            _lcm_sid = derive_session_id(messages)
            _lcm_tid = derive_tenant_id(messages)
        except Exception as _lcm_ctx_exc:
            logger.error("[AgentRouter] Lossless-Kontext nicht ableitbar: %s", _lcm_ctx_exc)
            _lcm_sid, _lcm_tid = "router-unknown", "default"
        try:
            from backend.handoff_desk import mark_truncated
        except Exception as _mark_exc:
            logger.error("[AgentRouter] mark_truncated nicht verfuegbar: %s", _mark_exc)
            mark_truncated = None  # type: ignore[assignment]

        sys_msg = messages[0]
        recent_count = max(3, min(8, len(messages) // 3))
        recent_msgs = messages[-recent_count:]
        older_msgs = messages[1:-recent_count]

        if not older_msgs:
            return messages

        summary_lines = []
        for m in older_msgs:
            role = str(m.get("role", "unknown")).upper()
            content = str(m.get("content", "")).strip()
            if not content:
                continue
            # Audit D11/MED: nicht nur die erste Zeile behalten. Der Marker
            # nennt die tatsächlich verworfenen Zeichen und den Volltext-Ort.
            if mark_truncated is not None:
                preview = mark_truncated(
                    content, 160, artifact=f"lossless-session:{_lcm_sid}"
                )
            else:  # nur wenn der Marker-Import selbst fehlschlägt
                preview = content[:160] + f" … [GEKÜRZT: {len(content) - 160} Zeichen]"
            summary_lines.append(f"- [{role}]: {preview}")

        # Kopf (Aufgabenstellung, frühe Regeln) + Schwanz (letzte Entscheidungen)
        if len(summary_lines) > 18:
            head = "\n".join(summary_lines[:3])
            tail = "\n".join(summary_lines[-12:])
            if mark_truncated is not None:
                middle = mark_truncated(
                    "\n".join(summary_lines[3:-12]), 160,
                    artifact=f"lossless-session:{_lcm_sid}",
                )
            else:
                middle = (
                    f"… [gekürzt: {len(summary_lines) - 15} Zeilen; "
                    f"vollständig in lossless-session:{_lcm_sid}] …"
                )
            kept_lines = head + "\n" + middle + "\n" + tail
        else:
            kept_lines = "\n".join(summary_lines)
        # D11/MED: EIN kanonischer, maschinenlesbarer Marker mit Vollversion-Ort
        # — identisch mit dem Konsumenten-Prädikat in archon/routers/chat.py.
        compact_text = (
            "[kontext gekürzt: Konsolidierter Gesprächs- & Entscheidungskontext; "
            f"vollständig in lossless-session:{_lcm_sid}]\n" + kept_lines
        )

        # F011/B-11: ECHTER PRODUZENT — die komprimierten Turns werden mitsamt
        # dem Summary-Knoten in die konsolidierte memory.db geschrieben. Ohne
        # diesen Schritt wäre search_lossless_history() im Betrieb dauerhaft leer.
        try:
            from backend.lossless_session_dag import compact_conversation_turns
            compact_conversation_turns(_lcm_sid, older_msgs, compact_text, tenant_id=_lcm_tid)
        except Exception as _lcm_exc:
            logger.error(
                "[AgentRouter] Lossless-Compaction-Persistenz fehlgeschlagen "
                "(tenant=%s, session=%s): %s",
                _lcm_tid, _lcm_sid, _lcm_exc,
            )

        compact_msg = {
            "role": "system",
            "content": compact_text
        }

        # Erste Nutzernachricht unverändert voranstellen (Aufgabenanker), ohne aufeinanderfolgende user-Nachrichten zu erzeugen
        anchor = None
        for m in older_msgs:
            if m.get("role") == "user":
                original = str(m.get("content", ""))
                if len(original) > 1500:
                    if mark_truncated is not None:
                        anchor_text = mark_truncated(
                            original, 1500, artifact=f"lossless-session:{_lcm_sid}"
                        )
                    else:
                        anchor_text = (
                            original[:750]
                            + f"… [gekürzt: {len(original) - 1500} Zeichen; "
                            f"vollständig in lossless-session:{_lcm_sid}] …"
                            + original[-750:]
                        )
                else:
                    anchor_text = original
                anchor = {"role": "user", "content": anchor_text}
                break
        if anchor and recent_msgs and recent_msgs[0].get("role") == "user":
            compact_msg["content"] = f"{compact_text}\n\n### [URSPRÜNGLICHER AUFGABENANKER]:\n{anchor['content']}"
            anchor = None
        compressed = ([sys_msg, compact_msg] + ([anchor] if anchor else []) + recent_msgs)
        total_len = sum(len(str(m.get("content", ""))) for m in compressed)
        if total_len > max_ctx_chars:
            trimmed = [sys_msg, compact_msg] + ([anchor] if anchor else [])
            insert_idx = 3 if anchor else 2
            acc = len(str(sys_msg.get("content", ""))) + len(compact_text)
            if anchor:
                acc += len(str(anchor.get("content", "")))
            dropped = 0
            stopped = False
            for m in reversed(recent_msgs):
                m_len = len(str(m.get("content", "")))
                if not stopped and (acc + m_len <= max_ctx_chars or len(trimmed) < 3):
                    trimmed.insert(insert_idx, m)
                    acc += m_len
                else:
                    # D11: keine stille Kompression — verworfene Nachrichten
                    # werden als System-Streifen sichtbar gemacht.
                    stopped = True
                    dropped += 1
            if dropped:
                trimmed.insert(insert_idx, {
                    "role": "system",
                    "content": (
                        f"[KONTEXT GEKÜRZT: {dropped} ältere Nachricht(en) entfernt — "
                        f"Vollversion bleibt im Session-Store]"
                    ),
                })
            compressed = trimmed

        return compressed

    def check_loop_or_circuit_breaker(self, messages: List[Dict], max_identical_turns: int = 3) -> Dict[str, Any]:
        """
        Pillar 1 & 6: Loop-Detection & Runaway Circuit-Breaker
        Verhindert unendliche Argumentations- oder Tool-Schleifen.
        Prüft:
        1. Identische/wiederholte Modell-Antworten oder Tool-Aufrufe
        2. Ping-Pong-Muster zwischen Agenten
        3. Überschreitung des max_steps Limits
        """
        policy = self._get_guardian_policy()
        loop_enabled = policy.get("loop_detection_enabled", True)
        if not loop_enabled:
            return {"loop_detected": False, "tripped": False}

        max_identical_turns = int(policy.get("max_identical_turns", max_identical_turns))
        jaccard_thresh = float(policy.get("jaccard_similarity_threshold", 0.90))

        # 2. Schrittgrenzen-Prüfung (max_steps_per_task) laeuft VOR dem
        # Identitaets-Fenster: Boardroom-/Subagenten-Ketten bestehen aus
        # `role="agent"`-Aussagen. Vorher zaehlten nur `assistant`/`tool`,
        # deshalb ergaben >15 verschiedene Agent-Statements
        # `trailing_agent_steps=0` und der Loop-Breaker loeste nie aus
        # (C9: 13-02 Boardroom-Schrittgrenze).
        max_steps = int(policy.get("max_steps_per_task", 15))
        trailing_agent_steps = 0
        for m in reversed(messages):
            role = (m.get("role") or "").lower()
            if role in ("assistant", "tool", "agent"):
                trailing_agent_steps += 1
            elif role == "user":
                break
        if trailing_agent_steps > max_steps:
            logger.error(f"[CircuitBreaker] Maximale autonome Schrittanzahl ({max_steps}) überschritten ({trailing_agent_steps}).")
            return {
                "loop_detected": True,
                "tripped": True,
                "reason": f"Task-Limit erreicht: {trailing_agent_steps} autonome Folgeschritte überschreiten max_steps ({max_steps})."
            }

        if len(messages) < max_identical_turns * 2:
            return {"loop_detected": False, "tripped": False}

        # 1. Prüfe die letzten N Antworten der Assistenz/Agenten
        assistant_contents = []
        for m in reversed(messages):
            if m.get("role") in ("assistant", "agent"):
                c = str(m.get("content", "")).strip()
                if c:
                    assistant_contents.append(c)
                if len(assistant_contents) >= max_identical_turns + 1:
                    break

        if len(assistant_contents) >= max_identical_turns:
            # Exakte Wiederholung der letzten N Turns
            first = assistant_contents[0]
            if all(first == other for other in assistant_contents[1:max_identical_turns]):
                logger.error(f"[CircuitBreaker] Endlosschleife erkannt! {max_identical_turns} identische Ausgaben.")
                return {
                    "loop_detected": True,
                    "tripped": True,
                    "reason": f"Endlosschleife: Agent wiederholt exakt dieselbe Ausgabe ({max_identical_turns}-mal)."
                }

            # Semantische Wiederholung / Ping-Pong (Token-Jaccard-Ähnlichkeit > 90%)
            def _tokens(txt):
                return set(re.findall(r'\w+', txt.lower()))

            t0 = _tokens(assistant_contents[0])
            t1 = _tokens(assistant_contents[1])
            if t0 and t1:
                overlap = len(t0 & t1) / len(t0 | t1)
                if overlap > jaccard_thresh and len(t0) > 10:
                    logger.warning(f"[CircuitBreaker] Hohe semantische Redundanz ({overlap*100:.1f}%) zwischen den letzten Runden.")
                    if len(assistant_contents) > 2:
                        t2 = _tokens(assistant_contents[2])
                        if t2 and (len(t0 & t2) / len(t0 | t2) >= jaccard_thresh):
                            logger.error("[CircuitBreaker] Zirkulärer Argumentations-Kreis erkannt. Circuit Breaker ausgelöst.")
                            return {
                                "loop_detected": True,
                                "tripped": True,
                                "reason": f"Zirkuläre Konversation erkannt (Ähnlichkeit > 90% über {max_identical_turns} Runden)."
                            }

        return {"loop_detected": False, "tripped": False}

    def _enforce_token_guard_unlocked(self, messages: List[Dict], provider: str, model: str, reasoning_level: str) -> tuple:
        policy = self._get_guardian_policy()
        # 0. Loop-Detection & Circuit-Breaker Prüfung
        cb_res = self.check_loop_or_circuit_breaker(messages)
        if cb_res.get("tripped"):
            logger.critical(f"[AgentRouter] CIRCUIT BREAKER AUSGELÖST: {cb_res.get('reason')}")
            raise BudgetExceededError(f"[CIRCUIT BREAKER]: {cb_res.get('reason')}")

        daily_budget = float(policy.get("daily_budget", 2.0) or 0.0)
        current_spend = float(policy.get("current_spend", 0.0) or 0.0)
        # D11-06/MED: beide Caps (Zeichen-Fenster UND TokenClipper) kommen aus
        # EINEM modell-dynamisch aufgelösten Fenster — kein pauschales 32k mehr.
        context_window = _resolved_context_window(model, policy)
        max_ctx_chars = max(8000, context_window * 4)

        # F011/B-11: ECHTER PRODUZENT — jeder echte Session-Turn landet
        # idempotent in der verlustfreien Historie der konsolidierten memory.db.
        # Läuft im Worker-Thread (asyncio.to_thread), nie im Event-Loop.
        try:
            from backend.lossless_session_dag import (
                derive_session_id,
                derive_tenant_id,
                record_turns,
            )
            _lcm_sid = derive_session_id(messages)
            _lcm_tid = derive_tenant_id(messages)
            record_turns(_lcm_sid, messages, tenant_id=_lcm_tid)
        except Exception as _lcm_exc:
            logger.error("[AgentRouter] Lossless-Turn-Persistenz fehlgeschlagen: %s", _lcm_exc)

        # 1. Context-Window Cap mit intelligenter Rolling Summarization (Sliding Window Memory Compression)
        total_chars = sum(len(str(m.get("content", ""))) for m in messages)
        if total_chars > max_ctx_chars and len(messages) > 3:
            messages = self._compress_conversation_window(messages, max_ctx_chars)
        elif total_chars > max_ctx_chars and len(messages) > 2:
            trimmed = [messages[0]]
            acc = len(str(messages[0].get("content", "")))
            dropped = 0
            for m in reversed(messages[1:]):
                m_len = len(str(m.get("content", "")))
                if acc + m_len <= max_ctx_chars or len(trimmed) < 2:
                    trimmed.insert(1, m)
                    acc += m_len
                else:
                    # D11/MED: kein stilles break — verworfene Turns werden
                    # wie im 4+-Pfad als System-Streifen sichtbar gemacht.
                    dropped += 1
            if dropped:
                trimmed.insert(1, {
                    "role": "system",
                    "content": (
                        f"[KONTEXT GEKÜRZT: {dropped} ältere Nachricht(en) entfernt — "
                        f"Vollversion bleibt im Session-Store]"
                    ),
                })
            messages = trimmed

        # 1b. Dynamischer Token-Clipper (schützt kleine/lokale Modelle, Pillar 5)
        if policy.get("token_clipper_enabled", True):
            try:
                from backend.token_clipper import clip_messages_to_limit
                messages, was_clipped, tok_before, tok_after = clip_messages_to_limit(
                    messages, max_tokens=max(1000, context_window)
                )
                if was_clipped:
                    logger.info(
                        f"[TokenClipper] {tok_before} -> {tok_after} Tokens "
                        f"(modell-dynamisches Limit {context_window}, Modell {model})"
                    )
            except Exception as clip_err:
                logger.warning(f"[TokenClipper] nicht angewendet: {clip_err}")

        # 2. Budget-Stufenprüfung: 80% drosseln + warnen, 100% hart blockieren
        # P0-9: frueher `and spend_ok` — damit wurde bei nicht verifizierbarem
        # Verbrauch (keine state.db) der Budget-Check KOMPLETT uebersprungen.
        # Jetzt gilt: nur der explizite Override darf den Check abschalten.
        if daily_budget > 0 and not self._budget_override():
            ratio = current_spend / daily_budget
            if ratio >= 1.0:
                if self._budget_override():
                    logger.warning(
                        f"[TokenGuard] Budget überschritten (${current_spend:.2f}/${daily_budget:.2f}), "
                        f"Override aktiv — Aufruf wird zugelassen."
                    )
                else:
                    logger.error(
                        f"[TokenGuard] BLOCKIERT: ${current_spend:.2f} von ${daily_budget:.2f} verbraucht."
                    )
                    raise BudgetExceededError(
                        f"Tagesbudget ausgeschöpft: ${current_spend:.2f} von ${daily_budget:.2f} "
                        f"in den letzten 24 h. LLM-Aufrufe sind blockiert. "
                        f"Freigabe: in cost-budget.json \"override\": true setzen oder "
                        f"\"daily_budget\" erhöhen."
                    )
            else:
                downgrade_thresh = max(0.1, min(0.99, float(policy.get("budget_downgrade_threshold_pct", 80)) / 100.0))
                if ratio >= downgrade_thresh:
                    self._warn_budget_once(current_spend, daily_budget)
                    if reasoning_level in ("max", "deep", "high", "medium"):
                        logger.info(f"[TokenGuard] Budget bei {ratio*100:.0f}% (Schwelle {downgrade_thresh*100:.0f}%): Drossele Reasoning von '{reasoning_level}' auf 'low'.")
                        reasoning_level = "low"

        return messages, model, reasoning_level

    def _build_request_payload(self, messages: List[Dict], provider: str, model: str, api_keys: Dict[str, str], stream: bool = False, max_tokens: int = 4096, reasoning_level: str = "medium") -> tuple:
        target_url = "http://omniroute:20128/v1/chat/completions"
        request_headers = {"Content-Type": "application/json"}
        
        provider = provider.lower().strip()
        lvl = (reasoning_level or "medium").lower().strip()
        effort_map = {
            "off": "none",
            "none": "none",
            "minimal": "low",
            "low": "low",
            "medium": "medium",
            "high": "high",
            "max": "high",
            "deep": "high"
        }
        tokens_map = {
            "off": 0,
            "none": 0,
            "minimal": 1024,
            "low": 2048,
            "medium": 4096,
            "high": 8192,
            "max": 16384,
            "deep": 16384
        }
        or_effort = effort_map.get(lvl, "medium")
        or_tokens = tokens_map.get(lvl, 4096)
        
        if provider == "google":
            target_url = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
            g_key = api_keys.get("GEMINI_API_KEY") or api_keys.get("GOOGLE_API_KEY") or ""
            if not g_key:
                raise ValueError("Kein Google / Gemini API-Key gefunden.")
            request_headers["Authorization"] = f"Bearer {g_key}"

        elif provider == "openrouter":
            target_url = "https://openrouter.ai/api/v1/chat/completions"
            or_key = api_keys.get("OPENROUTER_API_KEY") or ""
            if not or_key:
                raise ValueError("Kein OpenRouter API-Key gefunden.")
            request_headers["Authorization"] = f"Bearer {or_key}"
            request_headers["HTTP-Referer"] = "http://localhost:8501"
            request_headers["X-Title"] = "Archon OS"

        elif provider == "groq":
            target_url = "https://api.groq.com/openai/v1/chat/completions"
            groq_key = api_keys.get("GROQ_API_KEY") or ""
            if not groq_key:
                raise ValueError("Kein Groq API-Key gefunden.")
            request_headers["Authorization"] = f"Bearer {groq_key}"

        elif provider == "openai":
            target_url = "https://api.openai.com/v1/chat/completions"
            oa_key = api_keys.get("OPENAI_API_KEY") or ""
            if not oa_key:
                raise ValueError("Kein OpenAI API-Key gefunden.")
            request_headers["Authorization"] = f"Bearer {oa_key}"

        elif provider == "nvidia":
            target_url = "https://integrate.api.nvidia.com/v1/chat/completions"
            nv_key = api_keys.get("NVIDIA_API_KEY") or ""
            if not nv_key:
                raise ValueError("Kein NVIDIA NIM API-Key gefunden.")
            request_headers["Authorization"] = f"Bearer {nv_key}"

        elif provider == "anthropic":
            target_url = "https://api.anthropic.com/v1/messages"
            ant_key = api_keys.get("ANTHROPIC_API_KEY") or ""
            if not ant_key:
                raise ValueError("Kein Anthropic API-Key gefunden.")
            request_headers["x-api-key"] = ant_key
            request_headers["anthropic-version"] = "2023-06-01"

        elif provider == "local":
            try:
                from backend.privacy_router import get_privacy_config
                cfg = get_privacy_config()
                raw_url = cfg.get("local_llm_url", "http://127.0.0.1:11434/v1").rstrip("/")
            except Exception:
                raw_url = os.environ.get("LOCAL_LLM_URL", "http://127.0.0.1:11434/v1").rstrip("/")
            target_url = f"{raw_url}/chat/completions"
            omni_key = api_keys.get("LOCAL_LLM_KEY") or ""
            if omni_key:
                request_headers["Authorization"] = f"Bearer {omni_key}"

        elif provider == "mistral":
            target_url = "https://api.mistral.ai/v1/chat/completions"
            m_key = api_keys.get("MISTRAL_API_KEY") or os.environ.get("MISTRAL_API_KEY", "")
            if not m_key:
                try:
                    from backend.privacy_router import get_privacy_config
                    m_key = get_privacy_config().get("mistral_api_key", "")
                except Exception as exc:
                    logger.debug(f"[AgentRouter] Mistral-Key aus Privacy-Config nicht lesbar: {exc}")
            if not m_key:
                raise ValueError("Kein Mistral API-Key hinterlegt.")
            request_headers["Authorization"] = f"Bearer {m_key}"

        else:
            target_url = "http://omniroute:20128/v1/chat/completions"
            omni_key = api_keys.get("OMNIROUTE_API_KEY") or ""
            if omni_key:
                request_headers["Authorization"] = f"Bearer {omni_key}"

        client_payload = {
            "model": model,
            "messages": messages,
            "stream": stream,
            "temperature": 0.6,
            "max_tokens": max_tokens
        }

        # Reasoning-Konfiguration
        if provider == "openrouter":
            if or_effort == "none" or or_tokens == 0:
                client_payload["reasoning"] = {"effort": "none"}
            elif model.lower().startswith("openai/o") or "/o1" in model.lower() or "/o3" in model.lower():
                client_payload["reasoning"] = {"effort": or_effort}
            else:
                client_payload["reasoning"] = {"max_tokens": or_tokens}
                if max_tokens <= or_tokens:
                    client_payload["max_tokens"] = or_tokens + 4096

        elif provider == "google":
            if lvl in ("off", "none"):
                client_payload["thinking_config"] = {"thinking_budget": 0}
            else:
                client_payload["thinking_config"] = {"thinking_budget": or_tokens}

        elif provider == "openai":
            m_low = model.lower().split("/")[-1]
            is_openai_reasoning = (
                m_low.startswith(("o1", "o3", "o4", "gpt-5"))
                and not m_low.startswith("gpt-4")
            )
            if is_openai_reasoning and lvl not in ("off", "none"):
                if lvl in ("minimal", "low"):
                    client_payload["reasoning_effort"] = "low"
                elif lvl == "medium":
                    client_payload["reasoning_effort"] = "medium"
                else:
                    client_payload["reasoning_effort"] = "high"

        if provider == "anthropic":
            sys_msg = [m["content"] for m in messages if m["role"] == "system"]
            user_msgs = [m for m in messages if m["role"] != "system"]
            client_payload = {
                "model": model,
                "messages": user_msgs,
                "stream": stream,
                "max_tokens": max_tokens
            }
            if sys_msg:
                client_payload["system"] = "\n\n".join(str(s) for s in sys_msg if s)
            m_low = model.lower()
            supports_thinking = any(tok in m_low for tok in ("claude-3-7", "claude-3.7", "claude-4", "sonnet-4", "opus-4", "haiku-4"))
            if supports_thinking and lvl not in ("off", "none"):
                ant_budget = max(1024, or_tokens)
                client_payload["thinking"] = {"type": "enabled", "budget_tokens": ant_budget}
                if max_tokens <= ant_budget:
                    client_payload["max_tokens"] = ant_budget + 4096
                
        return target_url, request_headers, client_payload

    @staticmethod
    def _run_compliance_and_classify(agent_id: str, messages: List[Dict], category: str) -> str:
        """Single Execution Gate Teil 1: EU AI Act Aktivierung + DataClassifier-Eskalation."""
        from backend.llm_egress_guard import ZeroEgressBlockedError
        sys_prompt = next(
            (str(m.get("content", "")) for m in (messages or []) if m.get("role") == "system"),
            "",
        )
        try:
            from backend.compliance_engine import compliance_engine
            chk = compliance_engine.check_activation_allowed(agent_id, system_prompt=sys_prompt)
            if not chk.get("allowed", True):
                error_code = chk.get("error_code") or "COMPLIANCE_BLOCKED"
                reason = chk.get("reason") or f"EU AI Act Guardrail blockiert '{agent_id}'."
                # F1b/HIGH: auch der Router-Block hinterlässt einen signierten
                # llm_dispatch-Proof statt nur status=blocked.
                proof = compliance_engine.record_blocked_proof(
                    agent_id=agent_id, reason=reason, error_code=error_code
                )
                raise ZeroEgressBlockedError(reason, error_code=error_code, audit_event=proof)
        except ZeroEgressBlockedError:
            raise
        except Exception as exc:
            # F-041: Ein nicht auswertbarer EU-AI-Act-Gate darf NIE fall-through
            # in den LLM-Dispatch erlauben (fail-closed, analog DataClassifier).
            logger.error(f"[AgentRouter] Compliance-Check fuer '{agent_id}' fehlgeschlagen — blockiert: {exc}")
            if isinstance(exc, RuntimeError) and str(exc) == "audit_write_failed":
                raise
            proof = compliance_engine.record_blocked_proof(
                agent_id=agent_id,
                reason=f"Compliance-Gate nicht verfuegbar: {exc}",
                error_code="COMPLIANCE_GATE_UNAVAILABLE",
            )
            raise ZeroEgressBlockedError(
                f"Compliance-Gate nicht verfuegbar: {exc}",
                error_code="COMPLIANCE_GATE_UNAVAILABLE",
                audit_event=proof,
            ) from exc

        # KRITISCH: der Aufrufer darf die Kategorie NIE abschwächen. Vorher
        # wurde der DataClassifier nur laufen gelassen, wenn `category` leer
        # war — mit category="general" ging vertraulicher Inhalt unerkannt
        # an die Cloud. Jetzt IMMER klassifizieren und die sensiblere Wahl
        # nehmen (fail-closed bei Klassifikationsfehler).
        eff_cat = (category or "").strip().lower() or "general"
        try:
            from backend.data_classifier import DataClassifier
            user_text = "\n".join(
                str(m.get("content", ""))
                for m in (messages or [])[-3:]
                if m.get("role") in ("user", "tool")
            )
            if user_text.strip():
                cls_res = DataClassifier.classify(user_text)
                if not cls_res.get("cloud_llm_allowed", True):
                    eff_cat = "confidential"
        except Exception as exc:
            logger.error(f"[AgentRouter] DataClassifier fehlgeschlagen — fail-closed: {exc}")
            eff_cat = "confidential"
        return eff_cat

    @staticmethod
    def _finalize_output_guard(raw_text: str, session_id: str, is_local_hop: bool) -> str:
        """Single Execution Gate Teil 2: PII Re-Hydration (Cloud) + Secret Masking + Output Policy Linter."""
        text = raw_text or ""
        if not text:
            return text
        if not is_local_hop:
            try:
                from backend.pii_scrubber import pii_scrubber
                rehyd = pii_scrubber.rehydrate_text(text, session_id=session_id)
                if isinstance(rehyd, dict) and "text" in rehyd:
                    text = rehyd["text"]
            except Exception as exc:
                logger.warning(f"[AgentRouter] PII-Rehydrierung fehlgeschlagen: {exc}")
        try:
            from backend.secret_masker import mask_sensitive_text
            masked, _ = mask_sensitive_text(text)
            if isinstance(masked, str):
                text = masked
        except Exception as exc:
            logger.warning(f"[AgentRouter] Secret-Masking fehlgeschlagen: {exc}")
        try:
            from backend.output_policy_linter import output_policy_linter
            linted = output_policy_linter.lint_and_clean(text)
            if isinstance(linted, dict) and linted.get("cleaned_text") is not None:
                text = linted["cleaned_text"]
        except Exception as exc:
            logger.warning(f"[AgentRouter] Output-Policy-Linter fehlgeschlagen: {exc}")
        return text

    async def _reserve_task_budget(
        self, agent_id: str, task_id: str, messages: List[Dict], model: str,
        provider: str, max_tokens: int = 4096, trajectory_key: str = "",
    ) -> tuple:
        """D13/HIGH: taskbezogenes Budget-Gate auch im Chat-/Stream-Pfad."""
        est_in = max(100, sum(
            max(1, len(str(m.get("content") or "")) // 4) for m in (messages or [])
        ))
        est_out = max(64, min(2048, int(max_tokens or 1024) // 2))
        est_eur = 0.0
        try:
            from backend.llm_kernel import estimate_model_cost_usd
            from backend.role_budget_engine import USD_TO_EUR_RATE, budget_bank
            est_eur = round(
                float(estimate_model_cost_usd(model, est_in, est_out, provider=provider))
                * USD_TO_EUR_RATE, 6,
            )
            check = await asyncio.to_thread(
                budget_bank.reserve,
                agent_id=agent_id or "default",
                task_id=task_id or None,
                estimated_tokens=est_in + est_out,
                estimated_cost_eur=est_eur,
                node_id=f"agent-router:{agent_id}",
            )
        except Exception as exc:
            logger.error("[AgentRouter] Budget-Bank nicht verfuegbar — fail-closed: %s", exc)
            raise BudgetExceededError(f"[BUDGET_GATE_UNAVAILABLE]: {exc}") from exc
        if not check.get("allowed", False):
            raise BudgetExceededError(
                f"[TASK_BUDGET]: {check.get('error_code') or check.get('reason') or 'blocked'}"
            )
        # D13: kein `traj-`-Praefix als Voraussetzung — aus dem echten
        # task_id/session-Kontext wird eine stabile Trajectory abgeleitet.
        _hop_tid = ""
        _traj_root = str(trajectory_key or "").strip() or str(task_id or "").strip()
        if _traj_root:
            try:
                from backend.trajectory_budget import normalize_trajectory_id, reserve_hop
                _hop_tid = normalize_trajectory_id(
                    _traj_root if _traj_root.startswith("traj-") else None,
                    root_ticket_id=_traj_root,
                )
                _hop_reason = f"llm_call:{agent_id or 'default'}"
                # W3-D-SSOT: allow_repeat=True ist kein Freibrief mehr, sondern
                # verbraucht das persistierte repeat_budget pro
                # (trajectory_id, agent_id, reason_key). Nach Ablauf liefert
                # reserve_hop CYCLE_DETECTED + REPEAT_BUDGET_EXCEEDED.
                hop = await asyncio.to_thread(
                    reserve_hop, _hop_tid, agent_id or "default", _hop_reason,
                    allow_repeat=True,
                )
                if not hop.get("allowed", False):
                    await asyncio.to_thread(
                        budget_bank.release, check.get("reservation_id"), "trajectory_hop_blocked"  # type: ignore[arg-type]
                    )
                    _detail = str(hop.get("detail") or "")
                    if _detail == "REPEAT_BUDGET_EXCEEDED":
                        logger.error(
                            "[AgentRouter] REPEAT_BUDGET_EXCEEDED: trajectory=%s agent=%s "
                            "%s/%s — HITL/Abbruch erforderlich",
                            _hop_tid, agent_id, hop.get("repeat_used"), hop.get("repeat_limit"),
                        )
                        raise BudgetExceededError(
                            f"[{_detail}]: {hop.get('repeat_used')}/{hop.get('repeat_limit')} "
                            f"Wiederholungen für {agent_id} in Trajectory {_hop_tid} aufgebraucht"
                        )
                    raise BudgetExceededError(
                        f"[{hop.get('reason')}]: Trajectory-Cap erreicht "
                        f"({hop.get('hops_used')}/{hop.get('max_hops')})"
                    )
            except BudgetExceededError:
                raise
            except Exception as exc:
                # Core-Hardening P1-4: Kein Reservation-Leak bei unerwarteter Exception in reserve_hop
                if check.get("reservation_id"):
                    try:
                        await asyncio.to_thread(
                            budget_bank.release, check.get("reservation_id"), "trajectory_gate_unavailable"  # type: ignore[arg-type]
                        )
                    except Exception:
                        pass
                logger.error("[AgentRouter] Trajectory-Hop nicht reservierbar — fail-closed: %s", exc)
                raise BudgetExceededError(f"[TRAJECTORY_GATE_UNAVAILABLE]: {exc}") from exc

        # D13/HIGH: ticketweites Token-Cap auch im Chat-/Stream-Pfad. Die
        # Reservierung läuft atomar VOR dem Provider-Call; `record_tokens`
        # rechnet danach mit `set_total=True` ab (keine Doppelbuchung).
        if _hop_tid:
            try:
                from backend.trajectory_budget import reserve_tokens
                # D13-01/C2: der Source-Key wird aus der eindeutigen
                # BudgetBank-Reservierungs-ID abgeleitet und in
                # `_settle_task_budget` reproduziert. So bucht der Abschluss
                # exakt die eigene Reservierung ab, nie die eines Parallel-Calls.
                _bank_rid = str(check.get("reservation_id") or "").strip()
                token_res = await asyncio.to_thread(
                    reserve_tokens, _hop_tid, est_in + est_out,
                    reason=f"llm_call:{agent_id or 'default'}",
                    source_key=(f"router:{_bank_rid}" if _bank_rid else ""),
                    agent_id=agent_id or "default",
                )
                if not token_res.get("allowed", False):
                    await asyncio.to_thread(
                        budget_bank.release, check.get("reservation_id"), "token_cap_reached"  # type: ignore[arg-type]
                    )
                    raise BudgetExceededError(
                        f"[{token_res.get('reason')}]: Ticket-Token-Cap erreicht"
                    )
            except BudgetExceededError:
                raise
            except Exception as exc:
                logger.error("[AgentRouter] Token-Reservierung nicht verfuegbar — fail-closed: %s", exc)
                await asyncio.to_thread(
                    budget_bank.release, check.get("reservation_id"), "token_gate_unavailable"  # type: ignore[arg-type]
                )
                raise BudgetExceededError(f"[TOKEN_GATE_UNAVAILABLE]: {exc}") from exc
        return str(check.get("reservation_id") or ""), est_in + est_out, est_eur, _hop_tid

    async def _settle_task_budget(
        self, reservation_id: str, tokens: int, eur: float,
        trajectory_id: str = "",
    ) -> None:
        if not reservation_id:
            return
        try:
            from backend.role_budget_engine import budget_bank
            await asyncio.to_thread(
                budget_bank.settle, reservation_id,
                actual_tokens=int(tokens or 0), cost_eur=float(eur or 0.0),
            )
        except Exception as exc:
            logger.warning("[AgentRouter] Budget-Settle fehlgeschlagen: %s", exc)
        # D13/HIGH: Abschlussbuchung auf der ticketweiten Trajectory. Die
        # Reservierung ist bereits gezählt; set_total=True verhindert die
        # Doppelbuchung und lässt den groesseren Wert gewinnen.
        if trajectory_id:
            try:
                from backend.trajectory_budget import record_tokens
                # D13-01/C2: denselben Source-Key wie in `_reserve_task_budget`
                # verwenden — der Abschluss trifft damit exakt die eigene
                # Reservierung (kein `ORDER BY created_at DESC LIMIT 1`-Zugriff
                # auf eine fremde Parallel-Reservierung).
                _bank_rid = str(reservation_id or "").strip()
                booked = await asyncio.to_thread(
                    record_tokens, trajectory_id, int(tokens or 0),
                    reason="llm_call_settle",
                    set_total=True,
                    source_key=(f"router:{_bank_rid}" if _bank_rid else ""),
                )
                if not booked.get("allowed", False):
                    raise BudgetExceededError(
                        f"[{booked.get('reason')}]: Ticket-Token-Cap am Abschluss erreicht"
                    )
            except BudgetExceededError:
                raise
            except Exception as exc:
                logger.error("[AgentRouter] Token-Abschlussbuchung fehlgeschlagen: %s", exc)
                raise BudgetExceededError(f"[TOKEN_SETTLE_UNAVAILABLE]: {exc}") from exc

    async def _release_task_budget(self, reservation_id: str) -> None:
        if not reservation_id:
            return
        try:
            from backend.role_budget_engine import budget_bank
            await asyncio.to_thread(budget_bank.release, reservation_id, "agent_router_final")
        except Exception as exc:
            logger.warning("[AgentRouter] Budget-Release fehlgeschlagen: %s", exc)

    async def _check_deterministic_execution_layer(
        self, messages: List[Dict], agent_id: str, tid: str
    ) -> Optional[Dict[str, Any]]:
        """D02: Gemeinsamer 0-Token-Deterministik-Check fuer Stream- und Non-Stream-Calls."""
        # D02/M2: kein lokales Fenster (messages[-4:], 160 Zeichen) mehr —
        # Router und Dispatcher klassifizieren ueber denselben kanonischen Helper.
        # `classify_execution_layer` wird bewusst nicht direkt gerufen: der
        # Chokepoint `classify_execution_request` baut den vollständigen
        # Auftragstext und delegiert erst dann an den Guard.
        from backend.execution_routing_guard import (
            canonical_routing_text,
            classify_execution_request,
        )

        _prompt_text = canonical_routing_text(messages=messages)
        _erg = classify_execution_request(messages=messages)
        if _erg.get("layer") not in ("deterministic_n8n", "deterministic_script"):
            return None
        if _erg.get("requires_hitl"):
            return {
                "blocked": True,
                "error_code": "DETERMINISTIC_HITL_REQUIRED",
                "text": "ERROR: DETERMINISTIC_HITL_REQUIRED — kein LLM-Dispatch ohne Freigabe.",
            }
        if _erg.get("layer") == "deterministic_n8n":
            from core_dispatcher import trigger_n8n_execution

            # 06-01 (D06/HIGH): trigger_n8n_execution ist async. Der frühere
            # asyncio.to_thread-Aufruf lieferte eine Coroutine, die nie
            # awaited wurde — kein Outbox-Dispatch, danach AttributeError und
            # EXECUTION_ROUTING_GUARD_UNAVAILABLE. Direkt awaiten.
            _dispatch = trigger_n8n_execution(
                parent_project_id=tid or f"det-{agent_id}",
                title=_prompt_text[:120],
                final_report_path="",
                content=_prompt_text[:2000],
                target_action=str(_erg.get("webhook_action") or "none"),
            )
            # Produktion liefert eine Coroutine — sie MUSS awaited werden.
            # Synchrone Test-Doubles bleiben kompatibel, ohne den echten
            # Outbox-Aufruf zu simulieren.
            _res = await _dispatch if inspect.isawaitable(_dispatch) else _dispatch
            # D02/H1: identisch zum kanonischen Dispatch-Pfad
            # (core_dispatcher.py:1640-1654). `unconfirmed`/`blocked` ist
            # kein Erfolg — nie `blocked=False` und nie "ausgeführt".
            n8n_ok = _res.get("status") == "success"
            if not n8n_ok:
                return {
                    "blocked": True,
                    "error_code": str(
                        _res.get("error_code") or "N8N_DELIVERY_UNCONFIRMED"
                    ),
                    "text": (
                        "ERROR: N8N_DELIVERY_UNCONFIRMED — n8n-Ausführung nicht "
                        "bestätigt, HITL/Outbox erforderlich."
                    ),
                }
            return {
                "blocked": False,
                "text": f"Deterministisch via n8n ausgeführt (0 Tokens): {_res.get('status')}",
            }
        # F22 (D02): Kein Schein-Erfolgstext ohne echten deterministischen Executor.
        return {
            "blocked": True,
            "error_code": "DETERMINISTIC_SCRIPT_NO_EXECUTOR",
            "text": "Deterministisches Skript blockiert (DETERMINISTIC_SCRIPT_NO_EXECUTOR): kein Executor konfiguriert.",
        }

    async def chat_completion(
        self,
        messages: List[Dict],
        provider: str,
        model: str,
        api_keys: Dict[str, str],
        max_tokens: int = 4096,
        reasoning_level: str = "medium",
        agent_id: str = "master_chat",
        role: str = "",
        category: str = "",
        task_id: str = "",
        verifier_fn: Optional[Any] = None,
    ) -> str:
        """D13: Budget-Gate + Flightlog-Guard + finally-release.

        M8a: mit ``verifier_fn`` ist dies der Produktiv-Einstieg für
        ``chat_with_verification_escalation``; ohne Verifier greifen die
        eingebauten Quota-/Silent-Failure-Eskalationen direkt.
        """
        tid = str(task_id or f"agent-router:{agent_id}")
        if verifier_fn is not None:
            verdict = await chat_with_verification_escalation(
                router_instance=self,
                messages=messages,
                provider=provider,
                primary_model=model,
                api_keys=api_keys,
                verifier_fn=verifier_fn,
                max_tokens=max_tokens,
                reasoning_level=reasoning_level,
                agent_id=agent_id,
                role=role,
                category=category,
                task_id=tid,
            )
            if str(verdict.get("status") or "") != "success":
                raise SilentFailureBlockedError(
                    tid, [str(verdict.get("verification") or "verification_failed")]
                )
            return str(verdict.get("content") or "")
        try:
            _det = await self._check_deterministic_execution_layer(messages, agent_id, tid)
        except Exception as _route_exc:
            logger.error(
                "[AgentRouter] Execution-Routing-Guard fehlgeschlagen (fail-closed): %s",
                _route_exc,
            )
            raise SilentFailureBlockedError(tid, ["EXECUTION_ROUTING_GUARD_UNAVAILABLE"]) from _route_exc
        if _det is not None:
            if _det.get("blocked"):
                code = str(_det.get("error_code") or "DETERMINISTIC_HITL_REQUIRED")
                raise SilentFailureBlockedError(tid, [code])
            return str(_det.get("text") or "")
        # M8a/02.11: die zuvor tote Quota-Eskalation wird im Produktivpfad
        # konsumiert. Rest-Quota aus dem echten Guardian-Budget (nicht geraten).
        try:
            _policy = self._get_guardian_policy()
            _daily = float(_policy.get("daily_budget") or 0.0)
            if _daily > 0 and not self._budget_override():
                _remaining = max(
                    0.0, 100.0 * (1.0 - float(_policy.get("current_spend") or 0.0) / _daily)
                )
                _pick = select_quota_and_escalation_route(
                    primary_model=model,
                    remaining_quota_pct=_remaining,
                    verification_passed=True,
                )
                if str(_pick.get("model") or "") and _pick["model"] != model:
                    logger.info(
                        "[AgentRouter] Quota-Route (%s, %.1f%% Rest) → '%s'",
                        _pick.get("reason"), _remaining, _pick["model"],
                    )
                    model = str(_pick["model"])
        except Exception as _quota_exc:
            logger.error("[AgentRouter] Quota-Route nicht pruefbar: %s", _quota_exc)

        reservation, tokens, eur, hop_tid = await self._reserve_task_budget(
            agent_id, task_id, messages, model, provider, max_tokens, trajectory_key=tid
        )
        try:
            text = await self._chat_completion_unreserved(
                messages, provider, model, api_keys,
                max_tokens=max_tokens, reasoning_level=reasoning_level,
                agent_id=agent_id, role=role, category=category,
                flightlog_run_id=tid,
            )
            flags = _detect_chat_silent_failure(tid, text)
            if flags:
                # M8a/02.11: ein fehlgeschlagener Verifikationslauf eskaliert
                # einmal auf frontier_model, statt sofort HITL zu erzwingen.
                _esc = select_quota_and_escalation_route(
                    primary_model=model,
                    remaining_quota_pct=100.0,
                    verification_passed=False,
                )
                _esc_model = str(_esc.get("model") or "")
                if _esc_model and _esc_model != model:
                    logger.warning(
                        "[AgentRouter] Verifikation fehlgeschlagen (%s) — Eskalation auf '%s'",
                        ",".join(str(f) for f in flags), _esc_model,
                    )
                    text = await self._chat_completion_unreserved(
                        messages, provider, _esc_model, api_keys,
                        max_tokens=max_tokens, reasoning_level=reasoning_level,
                        agent_id=agent_id, role=role, category=category,
                        flightlog_run_id=tid,
                    )
                    flags = _detect_chat_silent_failure(tid, text)
            if flags:
                raise SilentFailureBlockedError(tid, flags)
            await self._settle_task_budget(reservation, tokens, eur, hop_tid)
            return text
        finally:
            await self._release_task_budget(reservation)

    async def _chat_completion_unreserved(
        self,
        messages: List[Dict],
        provider: str,
        model: str,
        api_keys: Dict[str, str],
        max_tokens: int = 4096,
        reasoning_level: str = "medium",
        agent_id: str = "master_chat",
        role: str = "",
        category: str = "",
        flightlog_run_id: str = "",
    ) -> str:
        """
        Synchronous-style asynchronous chat completion via the HAL with Token Guard,
        Zero-Egress / Privacy-Router Hard-Block & SHA-256 Dispatch Audit.
        """
        from backend.llm_egress_guard import (
            AuditDispatchError,
            ZeroEgressBlockedError,
            audit_dispatch_async,
            evaluate_and_gate_llm_dispatch,
        )

        # F-056: bis zu 2 s SQLite/Glob-I/O im Worker-Thread, nicht im Loop.
        messages, model, reasoning_level = await asyncio.to_thread(
            self._enforce_token_guard, messages, provider, model, reasoning_level
        )
        category = self._run_compliance_and_classify(agent_id, messages, category)
        gate = evaluate_and_gate_llm_dispatch(
            agent_id=agent_id,
            provider=provider,
            model=model,
            messages=messages,
            role=role,
            explicit_category=category,
        )
        if gate.get("routed_to_local"):
            provider = "local"
            model = str(gate.get("model") or model)
        elif gate.get("provider"):
            provider = str(gate.get("provider"))
            model = str(gate.get("model") or model)

        prov_low = provider.lower().strip()
        if prov_low == "openrouter" and model in AUTO_MODEL_MAP:
            model = AUTO_MODEL_MAP[model]
        candidate_models = [model]
        if prov_low == "openrouter" and not gate.get("zero_egress_active"):
            for fb in OPENROUTER_FALLBACK_CHAIN:
                if fb != model and fb not in candidate_models:
                    candidate_models.append(fb)

        last_err = None
        client = self._get_shared_client()
        # D07/S-7.4: 90-s-Deadline für die GESAMTE Fallback-Kette, nicht 90 s
        # pro Hop. Sonst konnten N Kandidaten × 90 s + Backoff blockieren.
        chain_deadline = time.monotonic() + 90.0
        if True:
            for idx, m_try in enumerate(candidate_models):
                if time.monotonic() >= chain_deadline:
                    raise TimeoutError("FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten")
                try:
                    from backend.llm_egress_guard import (
                        enforce_egress_firewall_for_url,
                        sanitize_llm_endpoint,
                        sanitize_outbound_llm_payload,
                    )
                    hop_gate = evaluate_and_gate_llm_dispatch(
                        agent_id=agent_id,
                        provider=provider,
                        model=m_try,
                        messages=messages,
                        role=role,
                        explicit_category=category,
                    )
                    eff_provider = "local" if hop_gate.get("routed_to_local") and prov_low not in ("local", "ollama", "lmstudio", "vllm") else provider
                    # D06-03: allow() und record_*() teilen sich exakt diesen
                    # kanonischen Key des tatsächlichen Ziel-Hops.
                    eff_model = (hop_gate.get("model") or hop_gate.get("routed_model") or m_try) if hop_gate.get("routed_to_local") else m_try
                    target_url, request_headers, client_payload = self._build_request_payload(
                        messages, eff_provider, eff_model, api_keys, stream=False, max_tokens=max_tokens, reasoning_level=reasoning_level
                    )
                    enforce_egress_firewall_for_url(target_url, agent_id=agent_id)
                    _, _, ep_zone = sanitize_llm_endpoint(target_url)
                    is_local_hop = (
                        bool(hop_gate.get("routed_to_local"))
                        or ep_zone == "LOCAL_ON_PREM"
                        or (eff_provider or "").strip().lower() in ("local", "ollama", "lmstudio", "vllm")
                    )
                    hop_sid = str(flightlog_run_id or f"router-{agent_id}-{uuid.uuid4().hex[:8]}")
                    safe_payload = sanitize_outbound_llm_payload(
                        client_payload,
                        agent_id=agent_id,
                        session_id=hop_sid,
                        is_local=is_local_hop,
                    )
                    from backend.provider_circuit_breaker import (
                        normalize_provider_name,
                        provider_breaker,
                    )
                    breaker_key = normalize_provider_name(eff_provider)
                    if not provider_breaker.allow(breaker_key):
                        # A: auch der Circuit-Breaker-Skip ist ein Fehlerfall —
                        # ohne last_err wuerde die Kette still None zurueckgeben.
                        last_err = RuntimeError(f"Provider '{breaker_key}' circuit-open")
                        logger.warning(f"[AgentRouter] Provider '{breaker_key}' circuit-open — Fallback")
                        continue
                    active_trace_id = ""
                    active_span_id = ""
                    try:
                        from backend.trace_context import (
                            child_span,
                            current_trace_id,
                            inject_headers,
                        )
                        with child_span() as (_hop_ctid, _hop_csid, _hop_parent):
                            # D16/H2: NEUE Span-ID im traceparent — kein
                            # Self-Parenting. active_trace_id bleibt dieselbe
                            # Trace-ID (child_span() aendert nur die Span-ID).
                            request_headers = inject_headers(request_headers)
                            active_trace_id = current_trace_id()
                            # C1: die Kind-ID des tatsaechlich gesendeten
                            # Dispatch-Spans festhalten. Der with-Block stellt
                            # danach den Eltern-Span wieder her — ohne dieses
                            # Festhalten signierte der Audit den Eltern-Span.
                            active_span_id = str(_hop_csid or "")
                    except Exception as tr_exc:
                        logger.warning("[AgentRouter] Trace-Injektion am Provider-Hop fehlgeschlagen: %s", tr_exc)
                    _remaining = chain_deadline - time.monotonic()
                    if _remaining <= 0:
                        raise TimeoutError("FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten")
                    try:
                        resp = await client.post(
                            target_url, headers=request_headers, json=safe_payload,
                            timeout=min(90.0, max(1.0, _remaining)),
                        )
                    except Exception:
                        provider_breaker.record_failure(breaker_key)
                        await _router_provider_backoff()
                        raise
                    # I3/H4a: Breaker-Event NUR mit validierter Nutzlast —
                    # analog core_dispatcher._record_provider_hop. HTTP 200
                    # ohne choices/content ist ein Failure, kein Success.
                    _hop_body = ""
                    try:
                        _hop_body = str(resp.text or "")
                    except Exception:
                        _hop_body = ""
                    if not _hop_body:
                        try:
                            _hop_body = json.dumps(resp.json())
                        except Exception:
                            _hop_body = ""
                    _hop_outcome, _hop_reason = _record_router_provider_hop(
                        provider_breaker, breaker_key, resp.status_code, _hop_body
                    )
                    if _hop_outcome == "neutral":
                        logger.debug("[AgentRouter] Provider '%s' antwortete %s (kein Breaker-Event)", provider, resp.status_code)
                        # D13/HIGH: Flightlog-Namensraum vereinheitlichen. Der
                        # Dispatcher (A4) liest current_trace_id(); der Router
                        # schreibt unter `flightlog_run_id`. Das Event wird
                        # zusätzlich unter der Trace-ID gespiegelt.
                        try:
                            from backend.flightlog_backtester import mirror_flight_event_to_trace
                            mirror_flight_event_to_trace(
                                run_id=hop_sid, agent_id=agent_id,
                                tool_name="llm_dispatch",
                                args={"model": m_try, "provider": eff_provider,
                                      "flightlog_run_id": hop_sid},
                                tool_ok=True, tokens_used=0,
                            )
                        except Exception as fm_exc:
                            logger.debug("[AgentRouter] Flightlog-Trace-Mirror fehlgeschlagen: %s", fm_exc)
                    await audit_dispatch_async(
                        agent_id=agent_id,
                        provider=eff_provider,
                        model=m_try,
                        target_endpoint=target_url,
                        http_status=resp.status_code,
                        data_category=hop_gate["data_category"],
                        zero_egress_active=hop_gate["zero_egress_active"],
                        trace_id=active_trace_id,
                        span_id=active_span_id,
                    )
                    if resp.status_code in (429, 500, 502, 503, 504, 404) and idx < len(candidate_models) - 1:
                        logger.warning(f"[AgentRouter] Model '{m_try}' -> {resp.status_code}, fallback '{candidate_models[idx+1]}'...")
                        # D07: Backoff darf die Ketten-Deadline nicht sprengen.
                        _backoff_budget = chain_deadline - time.monotonic()
                        if _backoff_budget <= 0:
                            raise TimeoutError("FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten")
                        try:
                            await asyncio.wait_for(
                                _router_provider_backoff(resp.status_code, dict(resp.headers)),
                                timeout=min(_backoff_budget, 10.0),
                            )
                        except asyncio.TimeoutError:
                            raise TimeoutError("FALLBACK_CHAIN_DEADLINE: Backoff nicht innerhalb der Kette möglich")
                        continue
                    resp.raise_for_status()
                    data = resp.json()
                    if not isinstance(data, dict):
                        raise RuntimeError(f"Ungueltige LLM-Antwortstruktur von {eff_provider}/{m_try} (kein JSON-Objekt).")
                    if eff_provider == "anthropic":
                        blocks = data.get("content") or []
                        if not isinstance(blocks, list) or not blocks:
                            raise RuntimeError(f"Leere Anthropic-Antwort ohne content-Bloecke von {m_try}.")
                        raw_text = "".join(
                            b.get("text", "")
                            for b in blocks
                            if isinstance(b, dict) and b.get("type") == "text"
                        )
                    else:
                        choices = data.get("choices")
                        if not isinstance(choices, list) or not choices:
                            raise RuntimeError(f"Leere LLM-Antwort ohne choices von {eff_provider}/{m_try}.")
                        msg_obj = choices[0].get("message") if isinstance(choices[0], dict) else None
                        raw_text = msg_obj.get("content") if isinstance(msg_obj, dict) else None  # type: ignore[assignment]
                    if not isinstance(raw_text, str) or not raw_text.strip():
                        raise RuntimeError(f"Leerer LLM-Antworttext von {eff_provider}/{m_try} (HTTP 200 ohne Inhalt).")
                    # 12-01: Truncation darf nie still als sauberer Abschluss gelten.
                    self.last_completion_meta = {**inspect_llm_completion(data, raw_text), "provider": eff_provider, "model": m_try, "session_id": hop_sid}
                    raw_text = self._finalize_output_guard(raw_text, hop_sid, is_local_hop)
                    usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
                    p_toks = int(usage.get("prompt_tokens") or usage.get("input_tokens") or max(1, sum(len(str(m.get("content", ""))) for m in messages) // 4))  # type: ignore[union-attr]
                    c_toks = int(usage.get("completion_tokens") or usage.get("output_tokens") or max(1, len(raw_text) // 4))  # type: ignore[union-attr]
                    est_cost_unverified = True
                    est_cost = 0.0
                    try:
                        # R-B2 (Re-Audit D12): `estimate_cost_usd` existiert nicht —
                        # der Import schlug fehl und die Receipt enthielt dauerhaft 0.0.
                        from backend.llm_kernel import estimate_model_cost_usd
                        est_cost = float(estimate_model_cost_usd(m_try, p_toks, c_toks, provider=eff_provider))
                        est_cost_unverified = False
                    except Exception as cost_exc:
                        logger.error("[AgentRouter] Kostenberechnung fehlgeschlagen: %s", cost_exc)
                        # D12: nie 0.0 als realen Preis signieren — konservative
                        # Fallback-Schätzung und Unverifiziert-Marker in der Receipt.
                        est_cost = round((p_toks * 0.00000015) + (c_toks * 0.00000030), 6)
                    # D05/M: Receipt ist Pflicht — bei ARCHON_AUDIT_STRICT=1
                    # (Default) abbrechen, kein Erfolg ohne Ketteneintrag.
                    _issue_execution_receipt(
                        task_id=hop_sid,
                        agent_role=agent_id or "router",
                        model_used=m_try,
                        prompt_tokens=p_toks,
                        completion_tokens=c_toks,
                        cost_usd=est_cost,
                        tools_invoked=["agent_router.chat_completion"] + (
                            ["cost_unverified"] if est_cost_unverified else []
                        ),
                    )
                    return raw_text
                except (ZeroEgressBlockedError, AuditDispatchError):
                    # 05-01: Audit-Verstoesse niemals still ueber ein
                    # Fallback-Modell umgehen — sofort eskalieren.
                    raise
                except Exception as e:
                    last_err = e  # type: ignore[assignment]
                    if idx < len(candidate_models) - 1:
                        logger.warning(f"[AgentRouter] Call to '{m_try}' failed ({e}), trying fallback '{candidate_models[idx+1]}'...")
                        continue
                    raise last_err  # type: ignore[misc]
            # A: wenn jeder Kandidat per Circuit-Breaker uebersprungen wurde,
            # endet die Schleife ohne return/raise. Ein stilles None wird von
            # Konsumenten (z. B. context_help.py) als leerer Treffer gewertet.
            raise last_err or RuntimeError("all candidates circuit-open / unavailable")

    async def stream_chat_completion(
        self,
        messages: List[Dict],
        provider: str,
        model: str,
        api_keys: Dict[str, str],
        reasoning_level: str = "medium",
        agent_id: str = "master_chat",
        role: str = "",
        category: str = "",
        task_id: str = "",
        trajectory_key: str = "",
    ) -> AsyncGenerator[str, None]:
        """D13: Budget-Gate + Flightlog-Guard + finally-release (Stream)."""
        tid = str(task_id or f"agent-router:{agent_id}")
        # D02: 0-Token-Deterministikpfad im PRODUKTIVEN Master-Chat. Vorher
        # wurde `classify_execution_layer()` nur in core_dispatcher/Inspektion
        # gerufen — der Chat-Pfad baute direkt einen LLM-Request (Theater).
        try:
            _det = await self._check_deterministic_execution_layer(messages, agent_id, tid)
            if _det is not None:
                if _det.get("blocked"):
                    # D02/H1: ein blockierter Deterministik-Pfad darf im Stream
                    # nicht als normaler Antworttext quittiert werden. Der
                    # Chat-Konsument behandelt "ERROR: " als Provider-Fehler.
                    code = str(
                        _det.get("error_code") or "DETERMINISTIC_HITL_REQUIRED"
                    )
                    yield f"ERROR: {code} — deterministische Ausführung blockiert."
                    return
                yield str(_det.get("text") or "")
                return
        except Exception as _route_exc:
            logger.error(
                "[AgentRouter] Execution-Routing-Guard fehlgeschlagen (fail-closed): %s", _route_exc
            )
            yield "ERROR: EXECUTION_ROUTING_GUARD_UNAVAILABLE"
            return
        try:
            reservation, tokens, eur, hop_tid = await self._reserve_task_budget(
                agent_id, task_id, messages, model, provider, 4096,
                trajectory_key=trajectory_key or tid,
            )
        except BudgetExceededError as budget_err:
            yield f"ERROR: [Task Budget] {budget_err}"
            return
        stream_buf: List[str] = []
        try:
            async for piece in self._stream_chat_completion_unreserved(
                messages, provider, model, api_keys,
                reasoning_level=reasoning_level, agent_id=agent_id,
                role=role, category=category, flightlog_run_id=tid,
            ):
                stream_buf.append(piece)
                yield piece
            flags = _detect_chat_silent_failure(tid, "".join(stream_buf))
            if flags:
                yield f"ERROR: [SILENT_FAILURE] status=blocked needs_human=true flags={','.join(flags)}"
                return
            try:
                await self._settle_task_budget(reservation, tokens, eur, hop_tid)
            except BudgetExceededError as cap_err:
                yield f"ERROR: [{cap_err}]"
                return
        finally:
            await self._release_task_budget(reservation)

    async def _stream_chat_completion_unreserved(
        self,
        messages: List[Dict],
        provider: str,
        model: str,
        api_keys: Dict[str, str],
        reasoning_level: str = "medium",
        agent_id: str = "master_chat",
        role: str = "",
        category: str = "",
        flightlog_run_id: str = "",
    ) -> AsyncGenerator[str, None]:
        """
        Stream chat completion via the HAL with Token Guard,
        Zero-Egress / Privacy-Router Hard-Block & SHA-256 Dispatch Audit.
        """
        from backend.llm_egress_guard import (
            ZeroEgressBlockedError,
            audit_dispatch_async,
            evaluate_and_gate_llm_dispatch,
        )

        try:
            messages, model, reasoning_level = await asyncio.to_thread(
                self._enforce_token_guard, messages, provider, model, reasoning_level
            )
        except BudgetExceededError as budget_err:
            yield f"ERROR: [Token Guard] {budget_err}"
            return

        try:
            category = self._run_compliance_and_classify(agent_id, messages, category)
            gate = evaluate_and_gate_llm_dispatch(
                agent_id=agent_id,
                provider=provider,
                model=model,
                messages=messages,
                role=role,
                explicit_category=category,
            )
        except ZeroEgressBlockedError as ze_err:
            yield f"ERROR: [Zero-Egress Hard-Block] {ze_err}"
            return

        if gate.get("routed_to_local"):
            provider = "local"
            model = str(gate.get("model") or model)
        elif gate.get("provider"):
            provider = str(gate.get("provider"))
            model = str(gate.get("model") or model)

        prov_low = provider.lower().strip()
        if prov_low == "openrouter" and model in AUTO_MODEL_MAP:
            model = AUTO_MODEL_MAP[model]
        candidate_models = [model]
        if prov_low == "openrouter" and not gate.get("zero_egress_active"):
            for fb in OPENROUTER_FALLBACK_CHAIN:
                if fb != model and fb not in candidate_models:
                    candidate_models.append(fb)

        last_err = None
        # D07/S-7.4: 90-s-Kettendeadline auch im Stream-Pfad. Vorher konnte
        # jeder Fallback-Hop erneut 90 s plus Backoff verbrauchen.
        chain_deadline = time.monotonic() + 90.0
        for idx, m_try in enumerate(candidate_models):
            if time.monotonic() >= chain_deadline:
                yield "ERROR: FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten"
                return
            try:
                from backend.llm_egress_guard import (
                    enforce_egress_firewall_for_url,
                    sanitize_llm_endpoint,
                    sanitize_outbound_llm_payload,
                )
                hop_gate = evaluate_and_gate_llm_dispatch(
                    agent_id=agent_id,
                    provider=provider,
                    model=m_try,
                    messages=messages,
                    role=role,
                    explicit_category=category,
                )
                eff_provider = "local" if hop_gate.get("routed_to_local") and prov_low not in ("local", "ollama", "lmstudio", "vllm") else provider
                # D06-03: allow() und record_*() teilen sich exakt diesen
                # kanonischen Key des tatsächlichen Ziel-Hops.
                eff_model = (hop_gate.get("model") or hop_gate.get("routed_model") or m_try) if hop_gate.get("routed_to_local") else m_try
                target_url, request_headers, client_payload = self._build_request_payload(
                    messages, eff_provider, eff_model, api_keys, stream=True, reasoning_level=reasoning_level
                )
                enforce_egress_firewall_for_url(target_url, agent_id=agent_id)
                _, _, ep_zone = sanitize_llm_endpoint(target_url)
                is_local_hop = (
                    bool(hop_gate.get("routed_to_local"))
                    or ep_zone == "LOCAL_ON_PREM"
                    or (eff_provider or "").strip().lower() in ("local", "ollama", "lmstudio", "vllm")
                )
                hop_sid = str(flightlog_run_id or f"router-stream-{agent_id}-{uuid.uuid4().hex[:8]}")
                safe_payload = sanitize_outbound_llm_payload(
                    client_payload,
                    agent_id=agent_id,
                    session_id=hop_sid,
                    is_local=is_local_hop,
                )
            except ZeroEgressBlockedError as ze_err:
                yield f"ERROR: [Zero-Egress Hard-Block] {ze_err}"
                return
            except ValueError as ve:
                yield f"ERROR: {ve}"
                return

            try:
                client = self._get_shared_client()
                if True:
                    from backend.provider_circuit_breaker import (
                        normalize_provider_name,
                        provider_breaker,
                    )
                    breaker_key = normalize_provider_name(eff_provider)
                    if not provider_breaker.allow(breaker_key):
                        last_err = RuntimeError(f"Provider '{breaker_key}' circuit-open")
                        logger.warning(f"[AgentRouter Stream] Provider '{breaker_key}' circuit-open — Fallback")
                        continue
                    _remaining = chain_deadline - time.monotonic()
                    if _remaining <= 0:
                        raise TimeoutError("FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten")
                    # D16/HIGH: der Produktiv-Stream braucht dieselbe echte
                    # Kind-Kante wie der Nicht-Stream-Pfad. Ohne Injektion
                    # fehlt am Provider-Hop der W3C-traceparent (verification
                    # =missing) und der Chat-Span bleibt ohne Kind-Kante.
                    _stream_span_id = ""
                    _stream_trace_id = ""
                    try:
                        from backend.trace_context import (
                            child_span as _stream_child_span,
                        )
                        from backend.trace_context import (
                            current_trace_id as _stream_current_trace_id,
                        )
                        from backend.trace_context import (
                            inject_headers as _stream_inject_headers,
                        )
                        with _stream_child_span() as (_sctid, _scsid, _scparent):
                            request_headers = _stream_inject_headers(request_headers)
                            # C1: die gesendete Kind-Span-ID festhalten, damit
                            # Audit-Eintrag und otel-Span denselben Dispatch
                            # korrelieren (der with-Block restauriert danach
                            # den Eltern-Span).
                            _stream_span_id = str(_scsid or "")
                            _stream_trace_id = _stream_current_trace_id()
                    except Exception as tr_exc:
                        logger.warning(
                            "[AgentRouter Stream] Trace-Injektion am Provider-Hop fehlgeschlagen: %s",
                            tr_exc,
                        )
                    async with client.stream(
                        "POST", target_url, headers=request_headers, json=safe_payload,
                        timeout=min(90.0, max(1.0, _remaining)),
                    ) as response:
                        await audit_dispatch_async(
                            agent_id=agent_id,
                            provider=provider,
                            model=m_try,
                            target_endpoint=target_url,
                            http_status=response.status_code,
                            data_category=hop_gate["data_category"],
                            zero_egress_active=hop_gate["zero_egress_active"],
                            trace_id=_stream_trace_id,
                            span_id=_stream_span_id,
                        )
                        if response.status_code in (401, 403, 404):
                            # C: Auth-/Routing-Fehler zaehlen weder als Success
                            # noch als Failure (sonst wird ein downer Provider
                            # durch 404-Fallbacks kuenstlich "gesund" gemeldet).
                            logger.debug(
                                "[AgentRouter Stream] Provider '%s' antwortete %s (kein Breaker-Event)",
                                provider, response.status_code,
                            )
                        elif response.status_code >= 500 or response.status_code == 429:
                            provider_breaker.record_failure(breaker_key)
                        else:
                            # I3/H4a: Breaker-Success erst NACH der
                            # Payload-Validierung (siehe Ende des Stream-Blocks).
                            # D13/HIGH: Flight-Event zusätzlich unter der
                            # Trace-ID spiegeln (Konsument: core_dispatcher).
                            try:
                                from backend.flightlog_backtester import (
                                    mirror_flight_event_to_trace,
                                )
                                mirror_flight_event_to_trace(
                                    run_id=hop_sid, agent_id=agent_id,
                                    tool_name="llm_dispatch",
                                    args={"model": m_try, "provider": provider,
                                          "flightlog_run_id": hop_sid},
                                    tool_ok=True, tokens_used=0,
                                )
                            except Exception as fm_exc:
                                logger.debug("[AgentRouter Stream] Flightlog-Trace-Mirror fehlgeschlagen: %s", fm_exc)
                        if response.status_code != 200:
                            err_body = await response.aread()
                            if response.status_code in (429, 500, 502, 503, 504, 404) and idx < len(candidate_models) - 1:
                                logger.warning(f"[AgentRouter Stream] Model '{m_try}' returned {response.status_code}, falling back to '{candidate_models[idx+1]}'...")
                                _backoff_budget = chain_deadline - time.monotonic()
                                if _backoff_budget <= 0:
                                    raise TimeoutError("FALLBACK_CHAIN_DEADLINE: Backoff nicht innerhalb der Kette möglich")
                                try:
                                    await asyncio.wait_for(
                                        _router_provider_backoff(response.status_code, dict(response.headers)),
                                        timeout=min(_backoff_budget, 10.0),
                                    )
                                except asyncio.TimeoutError:
                                    raise TimeoutError("FALLBACK_CHAIN_DEADLINE: Backoff nicht innerhalb der Kette möglich")
                                continue
                            yield f"ERROR: {provider.capitalize()} Fehler (Status {response.status_code}): {err_body.decode('utf-8', errors='ignore')[:300]}"
                            return
                        else:
                            stream_buf = ""
                            total_chars = 0
                            received_payload_chunks = 0
                            async for line in response.aiter_lines():
                                if time.monotonic() >= chain_deadline:
                                    raise TimeoutError("FALLBACK_CHAIN_DEADLINE: Stream nicht innerhalb von 90 s beendet")
                                if not line:
                                    continue
                                if line.startswith("data: "):
                                    data_str = line[6:].strip()
                                    if data_str == "[DONE]":
                                        break
                                    try:
                                        chunk = json.loads(data_str)
                                        piece = ""
                                        if eff_provider == "anthropic":
                                            if chunk.get("type") == "content_block_delta":
                                                delta = chunk.get("delta", {})
                                                if delta.get("type") == "text_delta":
                                                    piece = delta.get("text", "")
                                        else:
                                            choices = chunk.get("choices") or []
                                            if not choices:
                                                continue
                                            choice = choices[0] or {}
                                            delta = choice.get("delta") or {}
                                            piece = delta.get("content", "")
                                        if piece:
                                            received_payload_chunks += 1
                                            stream_buf += piece
                                            total_chars += len(piece)
                                            # Unvollständigen [EMAIL_N] / [GESCHÜTZT...]-Tag am Pufferende zurückhalten
                                            open_idx = stream_buf.rfind("[")
                                            if open_idx != -1 and "]" not in stream_buf[open_idx:] and (len(stream_buf) - open_idx) < 32:
                                                ready = stream_buf[:open_idx]
                                                stream_buf = stream_buf[open_idx:]
                                            else:
                                                ready = stream_buf
                                                stream_buf = ""
                                            if ready:
                                                cleaned = self._finalize_output_guard(ready, hop_sid, is_local_hop)
                                                if cleaned:
                                                    yield cleaned
                                    except json.JSONDecodeError as dec_err:
                                        logger.debug(f"[AgentRouter] Ungueltiger SSE-Chunk uebersprungen: {dec_err}")
                            # D12: HTTP 200 ohne Nutzlast ist ein Fehler, kein Erfolg.
                            if received_payload_chunks == 0 and not stream_buf.strip():
                                provider_breaker.record_failure(breaker_key)
                                logger.error("[AgentRouter] Leere LLM-Antwort (HTTP 200 ohne Nutzlast)")
                                yield "ERROR: Leere LLM-Antwort (HTTP 200 ohne Nutzlast)"
                                return
                            if stream_buf:
                                cleaned_tail = self._finalize_output_guard(stream_buf, hop_sid, is_local_hop)
                                if cleaned_tail:
                                    yield cleaned_tail
                            _p_toks = max(1, sum(len(str(m.get("content", ""))) for m in messages) // 4)
                            _c_toks = max(1, total_chars // 4)
                            # D12: auch im Stream-Pfad echte Kosten schätzen.
                            _stream_cost_unverified = True
                            _stream_cost = 0.0
                            try:
                                from backend.llm_kernel import estimate_model_cost_usd
                                _stream_cost = float(
                                    estimate_model_cost_usd(m_try, _p_toks, _c_toks, provider=provider)
                                )
                                _stream_cost_unverified = False
                            except Exception as _cost_exc:
                                logger.error(
                                    "[AgentRouter] Stream-Kostenberechnung fehlgeschlagen: %s", _cost_exc
                                )
                                _stream_cost = round((_p_toks * 0.00000015) + (_c_toks * 0.00000030), 6)
                            # D05/M: auch im Stream-Pfad kein Erfolg ohne
                            # signierten Receipt (STRICT fail-closed).
                            _issue_execution_receipt(
                                task_id=hop_sid,
                                agent_role=agent_id or "router",
                                model_used=m_try,
                                prompt_tokens=_p_toks,
                                completion_tokens=_c_toks,
                                cost_usd=_stream_cost,
                                tools_invoked=["agent_router.stream_chat_completion"] + (
                                    ["cost_unverified"] if _stream_cost_unverified else []
                                ),
                            )
                            provider_breaker.record_success(breaker_key)
                            return
            except TimeoutError as timeout_err:
                # D07: Ketten-Deadline ist erreichte Obergrenze, kein Provider-
                # Ausfall — kein weiterer Fallback-Hop, kein false-healthy-Breaker.
                last_err = timeout_err  # type: ignore[assignment]
                logger.error("[AgentRouter Stream] %s", timeout_err)
                yield f"ERROR: {timeout_err}"
                return
            except Exception as e:
                last_err = e  # type: ignore[assignment]
                # B: der Half-Open-Probe muss bei Verbindungsfehlern als Failure
                # verbucht werden, sonst bleibt `probing=True` gesetzt und
                # allow() verweigert den Provider dauerhaft (gleiches Muster wie
                # im Non-Stream-Pfad bei client.post).
                try:
                    from backend.provider_circuit_breaker import (
                        normalize_provider_name,
                    )
                    from backend.provider_circuit_breaker import (
                        provider_breaker as _stream_breaker,
                    )
                    # D06-03: auch der Exception-Pfad zählt auf den
                    # effektiven Hop, nicht auf den Eingangsprovider.
                    _stream_breaker.record_failure(
                        normalize_provider_name(locals().get("eff_provider") or provider)
                    )
                except Exception as _pb_err:
                    logger.debug(f"[AgentRouter Stream] Breaker-Failure-Record fehlgeschlagen: {_pb_err}")
                if idx < len(candidate_models) - 1:
                    logger.warning(f"[AgentRouter Stream] Error with '{m_try}' ({e}), falling back to '{candidate_models[idx+1]}'...")
                    continue
                logger.error(f"[AgentRouter] Stream error: {e}")
                yield f"ERROR: Verbindungsfehler zum LLM-Provider ({e})"
                return

        # A: alle Kandidaten circuit-open/uebersprungen -> nie mit einem leeren
        # Stream enden. "ERROR: " wird von chat.py als Provider-Fehler erkannt.
        logger.error(f"[AgentRouter Stream]Alle Kandidaten nicht verfuegbar: {last_err}")
        yield f"ERROR: Alle LLM-Provider nicht verfuegbar ({last_err or 'circuit-open'})"
        return

    def suspend_task(self, task_id: str) -> bool:
        """D01/S-1.6: kein wirkungsloser Stub mehr.

        Ein prozesslokales Dict-Flag pausiert keine Coroutine und persistiert
        nichts. Die echte Suspension läuft über
        ``backend.durable_execution_kernel.suspend()`` (CAS + DB-Status
        ``suspended`` + Worker-Stopp), verdrahtet im ``workflow_dag_runner``.
        Diese Methode liefert bewusst keinen Fake-Erfolg mehr.
        """
        raise NotImplementedError(
            "suspend_task() ist kein echter Suspend-Pfad. "
            " Nutze backend.durable_execution_kernel.suspend() "
            "(CAS-DB-Status 'suspended' + Worker-Cancel)."
        )

# Global Singleton Router
router_instance = AgentRouter()


def check_task_budget(task_id: str, cost_usd: float, budget_usd: float = 0.25, task_title: str = "") -> dict:
    """
    Pillar 5 / TokenGuard: Prüft das Budget eines Tasks.
    Bei 100% Überschreitung wird der Task pausiert und eine Benachrichtigung per Telegram gesendet.
    """
    cost = float(cost_usd or 0.0)
    budget = float(budget_usd or 0.25)
    title = task_title or f"Task #{task_id}"

    if cost >= budget:
        try:
            import telegram_notify
            tg_text = (
                f"⚠️ *Archon OS Task-Budget Limit erreicht*\n"
                f"Aufgabe: *{title}*\n"
                f"Verbraucht: *${cost:.3f}* von *${budget:.3f}*\n\n"
                f"Der Task wurde pausiert. Bitte Budget im Dashboard freigeben oder erhöhen."
            )
            telegram_notify.send_telegram_message(tg_text)
        except Exception as e:
            print(f"[BudgetCheck] Telegram notice error: {e}")

        return {
            "status": "budget_exhausted",
            "task_id": task_id,
            "cost_usd": cost,
            "budget_usd": budget,
            "paused": True,
            "message": "Task-Budget erschöpft. Benachrichtigung an Telegram gesendet."
        }
    elif cost >= budget * 0.8:
        return {
            "status": "budget_warning",
            "task_id": task_id,
            "cost_usd": cost,
            "budget_usd": budget,
            "paused": False,
            "recommend_model": "deepseek/deepseek-chat"
        }
    return {"status": "ok", "task_id": task_id, "cost_usd": cost, "budget_usd": budget, "paused": False}

# --- M86: Quota-, Verification- & Quality-Escalation-Fallback ---
def select_quota_and_escalation_route(
    primary_model: str,
    remaining_quota_pct: float = 100.0,
    quota_threshold_pct: float = 51.0,
    cheap_model: str = "deepseek/deepseek-chat",
    frontier_model: str = "anthropic/claude-sonnet-4",
    verification_passed: bool = True,
) -> Dict[str, Any]:
    """
    Waehlt das Zielmodell anhand von Rest-Quota (vibe-relay) und
    Verifikationsergebnis (nvidia-switchyard / calling-mom).
    """
    if not verification_passed:
        return {"model": frontier_model, "reason": "verification_escalation", "escalated": True}
    if remaining_quota_pct < quota_threshold_pct:
        return {"model": cheap_model, "reason": "quota_threshold_fallback", "escalated": False}
    return {"model": primary_model, "reason": "primary", "escalated": False}

async def chat_with_verification_escalation(
    router_instance: "AgentRouter",
    messages: List[Dict],
    provider: str,
    primary_model: str,
    api_keys: Dict[str, str],
    verifier_fn: Optional[Any] = None,
    remaining_quota_pct: float = 100.0,
    quota_threshold_pct: float = 51.0,
    cheap_model: str = "deepseek/deepseek-chat",
    frontier_model: str = "anthropic/claude-sonnet-4",
    **kwargs: Any,
) -> Dict[str, Any]:
    """
    Fuehrt zuerst das ausgewaehlte (ggf. guenstige/lokale) Modell aus und
    eskaliert nur dann auf `frontier_model`, wenn `verifier_fn` False liefert.
    """
    first_pick = select_quota_and_escalation_route(
        primary_model=primary_model,
        remaining_quota_pct=remaining_quota_pct,
        quota_threshold_pct=quota_threshold_pct,
        cheap_model=cheap_model,
        frontier_model=frontier_model,
        verification_passed=True,
    )
    first_out = await router_instance.chat_completion(
        messages=messages,
        provider=provider,
        model=first_pick["model"],
        api_keys=api_keys,
        **kwargs,
    )
    # D07/S-7.4: ohne verifier_fn darf nicht "bestanden" behauptet werden;
    # ein leerer Text war früher ebenfalls ein Pass.
    has_verifier = callable(verifier_fn)
    passed = bool(verifier_fn(first_out)) if has_verifier else None  # type: ignore[misc]
    _verification = "passed" if passed is True else ("failed" if passed is False else "unverified")
    if passed is True or first_pick["model"] == frontier_model:
        return {
            "content": first_out,
            "model_used": first_pick["model"],
            "escalated": False,
            "route_reason": first_pick["reason"],
            "verification": _verification,
            "status": (
                "success" if passed is True
                else ("verification_failed" if passed is False else "unverified")
            ),
        }

    esc_pick = select_quota_and_escalation_route(
        primary_model=primary_model,
        remaining_quota_pct=remaining_quota_pct,
        quota_threshold_pct=quota_threshold_pct,
        cheap_model=cheap_model,
        frontier_model=frontier_model,
        verification_passed=False,
    )
    esc_out = await router_instance.chat_completion(
        messages=messages,
        provider=provider,
        model=esc_pick["model"],
        api_keys=api_keys,
        **kwargs,
    )
    # D07/S-7.4: auch die eskalierte Antwort muss reverifiziert werden. Ein
    # Fehlschlag ist kein Erfolg und braucht HITL-Kennzeichnung.
    esc_passed = bool(verifier_fn(esc_out)) if has_verifier else False  # type: ignore[misc]
    return {
        "content": esc_out,
        "model_used": esc_pick["model"],
        "escalated": True,
        "route_reason": esc_pick["reason"],
        "verification": "passed" if esc_passed else _verification,
        "status": (
            "success" if esc_passed
            else ("verification_failed" if has_verifier else "unverified")
        ),
        "needs_human": not esc_passed,
    }
