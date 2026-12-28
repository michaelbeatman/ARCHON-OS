"""Kosten- und Schleifenschutz des Agent-Routers: Tagesbudget, Verlaufskuerzung, Notbremse."""

from __future__ import annotations

import json
import logging
import os
import re
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

from backend.router_failures import (
    BudgetExceededError,
)
from backend.router_failures import _audit_silent_failure as _audit_silent_failure
from backend.router_steps import _issue_execution_receipt as _issue_execution_receipt
from backend.router_steps import (
    _resolved_context_window,
)

logger = logging.getLogger("agent_router")

BUDGET_WARN_MARKER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", ".budget_warn.json")


class TokenGuardMixin:
    """Prueft vor jedem Modellaufruf Budget, Schleifen und Verlaufslaenge."""

    # Angelegt in AgentRouter.__init__.
    _guard_cache_lock: Any
    _spend_cache: Dict[str, Any]
    _guardian_cache: Dict[str, Any]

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
            try:
                from backend.notification_hub import get_notification_hub

                get_notification_hub().dispatch_notification(
                    title="Tagesbudget fast aufgebraucht",
                    message=f"Tagesbudget zu {spend / budget * 100:.0f}% verbraucht (${spend:.2f}/${budget:.2f}).",
                    severity="WARNING",
                    category="budget",
                    metadata={
                        "push_kind": "budget",
                        "who": "Kostenwächter",
                        "dedup_key": f"budget_warn:{today}",
                        "skip_telegram": True,
                    },
                )
            except Exception as nh_exc:
                logger.debug(f"[TokenGuard] NotificationHub-Warnung uebersprungen: {nh_exc}")
        except Exception as e:
            logger.warning(f"[TokenGuard] Budget-Warnung nicht gesendet: {e}")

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
