"""Zentraler Dispatch-Chokepoint (Welle E: 13-01 / 13-06 / 02-01 / 14-05).

Unveraenderliche Reihenfolge fuer JEDEN Dispatch: Egress-Gate -> Hop-Reserve
(depth/cycle) -> Budget-Reserve (aus echtem ``max_tokens``) -> Execution ->
Settle/Release in genau EINEM ``finally``. Kein Pfad darf vor der Reserve mit
``return`` aussteigen; eine Profil-ID (auch ``hermes``) kann Guards nicht
abschalten. Nur Ports (Egress, Trajectory, Budget) — ohne HTTP testbar.
"""
from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, Mapping, Optional

logger = logging.getLogger(__name__)
MAX_RESERVATION_TOKENS = 32768  # 13-06: Deckel statt pauschal 4096
_LOCAL_MODELS = frozenset({"llama3.2", "llama3.1", "llama3", "qwen2.5", "qwen3", "phi3", "gemma2"})
_LOCAL_MODEL_PREFIXES = ("local/", "ollama/", "vllm/", "lmstudio/")
_LOCAL_PROVIDERS = frozenset({"local", "ollama", "vllm", "llamacpp", "lmstudio"})
_SUCCESS_STATES = ("success", "blocked")

def is_locally_allowed_model(model: str) -> bool:
    """02-01: Allowlist fuer Zero-Egress; alles andere gilt als Cloud (fail-closed)."""
    name = (model or "").strip().lower()
    return bool(name) and (name.endswith(".gguf") or name in _LOCAL_MODELS
                           or name.startswith(_LOCAL_MODEL_PREFIXES))

def is_local_provider(provider: str) -> bool:
    """Nur explizit lokale Provider gelten als lokal (Default ist Cloud)."""
    return (provider or "").strip().lower() in _LOCAL_PROVIDERS

def reservation_token_budget(max_tokens: int = 0, *, floor: int = 1024) -> int:
    """13-06: Reservierung dynamisch aus ``max_tokens``, hart gedeckelt."""
    try:
        wanted = int(max_tokens or 0)
    except (TypeError, ValueError):
        wanted = 0
    return max(1, min(MAX_RESERVATION_TOKENS, wanted or int(floor or 1)))

@dataclass(frozen=True)
class EgressDecision:
    """Ergebnis eines Egress-Gates (unveraenderlich: eine Entscheidung, ein Beleg)."""

    allowed: bool
    provider: str
    model: str
    error_code: str = ""
    reason: str = ""
    audit_event: Dict[str, Any] = field(default_factory=dict)

def _default_gate() -> Callable[..., Any]:
    """Sprach-Bindung im Aufruf, nicht beim Import (kein Zyklus, patchbar)."""
    from backend.llm_egress_guard import evaluate_and_gate_llm_dispatch
    return evaluate_and_gate_llm_dispatch

def recheck_after_model_change(*, previous: EgressDecision, candidate_provider: str,
                              candidate_model: str, intended_url: str = "", agent_id: str = "",
                              gate: Optional[Callable[..., Any]] = None) -> EgressDecision:
    """02-01: ein Modellwechsel (Bandit/Registry) muss erneut durchs Egress-Gate.

    Lokales Ziel -> uebernehmen; Cloud-Ziel unter Zero-Egress -> Wechsel
    verwerfen; Ablehnung -> beim geprueften Modell bleiben (fail-closed).
    """
    candidate = str(candidate_model or "").strip()
    provider = str(candidate_provider or previous.provider or "").strip()
    if not candidate or candidate == previous.model:
        return previous

    def keep(code: str, reason: str, event: Optional[Mapping[str, Any]] = None) -> EgressDecision:
        # Ablehnungscode bleibt sichtbar: altes Ziel behalten, Wechsel belegt.
        return EgressDecision(previous.allowed, previous.provider, previous.model,
                              code or previous.error_code, reason, dict(event or {}))

    try:
        verdict = (gate or _default_gate())(agent_id=agent_id, provider=provider, model=candidate,
                                            intended_url=intended_url)
    except BaseException as exc:  # ZeroEgressBlockedError + nicht auswertbares Gate
        code = str(getattr(exc, "error_code", "") or "EGRESS_RECHECK_BLOCKED")
        logger.error("[Chokepoint] Modellwechsel '%s'->'%s' abgelehnt (%s): %s",
                     previous.model, candidate, code, exc)
        return keep(code, str(exc), getattr(exc, "audit_event", {}))
    routed = str(verdict.get("provider") or provider)
    local_ok = is_local_provider(routed) and is_locally_allowed_model(candidate)
    if (bool(verdict.get("zero_egress_active")) or not previous.allowed) and not local_ok:
        logger.error("[Chokepoint] Cloud-Ziel '%s/%s' unter Zero-Egress verworfen.",
                     routed, candidate)
        return keep("ZERO_EGRESS_MODEL_SWITCH_BLOCKED",
                    "Modellwechsel auf Cloud-Ziel unter Zero-Egress verworfen.")
    return EgressDecision(allowed=True, provider=routed, model=candidate)

class DispatchBlockedError(RuntimeError):
    """Strukturiertes, hartes Block-Ergebnis des Chokepoints."""

    def __init__(self, reason: str, *, error_code: str, detail: Optional[dict] = None) -> None:
        super().__init__(reason)
        self.reason, self.error_code = reason, error_code
        self.detail: Dict[str, Any] = dict(detail or {})

    def as_result(self) -> Dict[str, Any]:
        """Form, die der Dispatcher unveraendert an den Aufrufer weiterreicht."""
        return {"status": "blocked", "error": self.reason, "error_code": self.error_code,
                "content": f"🛑 [{self.error_code}]: {self.reason}", **self.detail}

@dataclass
class GuardedReservation:
    """Ein offener Guard-Satz; wird genau einmal geschlossen."""

    agent_id: str
    trajectory_id: str = ""
    hop_reason: str = "llm_call"
    hop_counted: bool = False
    budget_reservation_id: str = ""
    token_reservation_id: str = ""
    token_source_key: str = ""
    reserved_tokens: int = 0
    estimated_cost_eur: float = 0.0
    settled: bool = False

async def reserve_guarded(*, agent_id: str, task_id: str = "", reason: str = "llm_call",
                          max_tokens: int = 0, estimated_input_tokens: int = 0, model: str = "",
                          provider: str = "", allow_repeat: bool = True) -> GuardedReservation:
    """13-01: Hop- und Budget-Reserve in EINER fail-closed Kette (Hop zuerst).

    Ein nicht verfuegbares Gate bricht ab statt ungeschuetzt weiterzulaufen; kein
    ``return`` vor der Reserve, damit auch ``hermes`` keinen Guard ueberspringen kann.
    """
    from backend.llm_kernel import estimate_model_cost_usd
    from backend.role_budget_engine import USD_TO_EUR_RATE, budget_bank
    from backend.trajectory_budget import normalize_trajectory_id, reserve_hop, reserve_tokens

    tid_raw = str(task_id or "").strip()
    if not tid_raw:  # ohne Ticket-Kontext existiert kein Cap — nicht ungeschuetzt laufen
        raise DispatchBlockedError("Dispatch ohne task_id hat keinen Trajectory-Kontext",
                                   error_code="TRAJECTORY_CONTEXT_MISSING")
    reserv = GuardedReservation(
        agent_id=agent_id, hop_reason=reason,
        trajectory_id=normalize_trajectory_id(
            tid_raw if tid_raw.startswith("traj-") else None, root_ticket_id=tid_raw))
    tid, aid = reserv.trajectory_id, agent_id or "default"
    reserv.reserved_tokens = reservation_token_budget(max_tokens)
    wanted = estimated_input_tokens + reserv.reserved_tokens

    async def _guard(label: str, code: str, fn: Callable[..., Any], *args: Any,
                     **kwargs: Any) -> Dict[str, Any]:
        """Ein Port-Aufruf, ein Block; Ablehnungs-Detail bleibt (Block-Beweis im Audit)."""
        try:
            verdict = await asyncio.to_thread(fn, *args, **kwargs)
        except Exception as exc:
            raise DispatchBlockedError(f"{label} nicht verfuegbar: {exc}", error_code=code) from exc
        view = dict(verdict) if isinstance(verdict, Mapping) else {}
        if not view.get("allowed", False):  # 13-01: kein Gate -> kein Dispatch
            raise DispatchBlockedError(
                str(view.get("detail") or view.get("reason") or code),
                error_code=str(view.get("reason") or view.get("error_code") or code),
                detail={"trajectory_id": tid, **{
                    k: view[k] for k in ("hops_used", "max_hops") if k in view}},
            )
        return view

    await _guard("Trajectory-Gate", "TRAJECTORY_CAP_BLOCKED", reserve_hop, tid, aid,
                 reason, allow_repeat=allow_repeat)
    reserv.hop_counted = True
    reserv.estimated_cost_eur = round(float(estimate_model_cost_usd(
        model, estimated_input_tokens, reserv.reserved_tokens, provider=provider
    )) * USD_TO_EUR_RATE, 6)
    bank = await _guard("Budget-Gate", "BUDGET_GATE_UNAVAILABLE", budget_bank.reserve,
                        agent_id=aid, task_id=tid, estimated_tokens=wanted,
                        estimated_cost_eur=reserv.estimated_cost_eur,
                        node_id=f"dispatch-chokepoint:{aid}", project_task_id=tid_raw)
    reserv.budget_reservation_id = str(bank.get("reservation_id") or "")
    try:
        tok = await _guard("Token-Reservierung", "TOKEN_CAP_REACHED", reserve_tokens, tid, wanted,
                           reason=f"llm_call:{aid}", agent_id=aid,
                           source_key=(f"chokepoint:{reserv.budget_reservation_id}"
                                       if reserv.budget_reservation_id else ""))
    except Exception:
        # Core-Hardening P1-4: Kein Reservation-Leak bei Fehler in reserve_tokens
        if reserv.budget_reservation_id:
            try:
                await asyncio.to_thread(budget_bank.release, reserv.budget_reservation_id, "token_cap_blocked")
            except Exception as rel_exc:
                logger.warning("[Chokepoint] Budget-Release nach Token-Cap-Fehler fehlgeschlagen: %s", rel_exc)
        raise
    reserv.token_reservation_id = str(tok.get("reservation_id") or "")
    reserv.token_source_key = str(tok.get("source_key") or "")
    return reserv

async def settle_guarded(reservation: Optional[GuardedReservation], *, actual_tokens: int = 0,
                         success: bool = True, reason: str = "") -> None:
    """13-06: genau EINE Abschlussbuchung — Settle bei Erfolg, Release sonst.

    Fehler werden geloggt, nicht still verschluckt.
    """
    if reservation is None or reservation.settled:
        return
    reservation.settled = True
    reason = reason or ("dispatch_settled" if success else "dispatch_failed")
    actual = max(0, int(actual_tokens or 0)) if success else None
    if reservation.token_reservation_id or reservation.token_source_key:
        from backend.trajectory_budget import finalize_tokens, release_tokens
        kw: Dict[str, Any] = {"reservation_id": reservation.token_reservation_id,
                              "source_key": reservation.token_source_key, "reason": reason}
        try:
            if actual is None:
                await asyncio.to_thread(release_tokens, reservation.trajectory_id, **kw)
            else:
                await asyncio.to_thread(finalize_tokens, reservation.trajectory_id,
                                        actual_tokens=actual, outcome="settled", **kw)
        except Exception as exc:
            logger.error("[Chokepoint] Token-Abschluss fehlgeschlagen (%s): %s", reason, exc)
    if reservation.budget_reservation_id:
        from backend.role_budget_engine import budget_bank
        rid = reservation.budget_reservation_id
        # Die Kostenreservierung folgte derselben Schaetzung: nur den Anteil des
        # echten Verbrauchs buchen, nicht die volle Vorabschaetzung.
        ratio = (min(1.0, actual / float(reservation.reserved_tokens or 1))
                 if reservation.reserved_tokens and actual is not None else 0.0)
        try:
            if actual is None:
                await asyncio.to_thread(budget_bank.release, rid, reason)
            else:
                await asyncio.to_thread(budget_bank.settle, rid, actual_tokens=actual,
                                        cost_eur=round(reservation.estimated_cost_eur * ratio, 6))
        except Exception as exc:
            logger.error("[Chokepoint] Budget-Abschluss fehlgeschlagen (%s): %s", reason, exc)

async def guarded_dispatch(
    execute: Callable[[GuardedReservation], Awaitable[Dict[str, Any]]],
    *, agent_id: str, task_id: str = "", reason: str = "llm_call", max_tokens: int = 0,
    estimated_input_tokens: int = 0, model: str = "", provider: str = "",
    tokens_from_result: Optional[Callable[[Mapping[str, Any]], int]] = None,
) -> Dict[str, Any]:
    """14-05: Der Chokepoint — Reserve -> Execution -> Abschluss im ``finally``.

    ``CancelledError`` propagiert (echte Cancellation), ``finally`` gibt trotzdem frei.
    """
    try:
        reservation = await reserve_guarded(
            agent_id=agent_id, task_id=task_id, reason=reason, max_tokens=max_tokens,
            estimated_input_tokens=estimated_input_tokens, model=model, provider=provider)
    except DispatchBlockedError as blocked:
        return blocked.as_result()
    result: Dict[str, Any] = {}
    success = False
    try:
        result = await execute(reservation)
        success = str(result.get("status") or "") in _SUCCESS_STATES
    finally:
        actual = reservation.reserved_tokens
        if success:
            try:
                actual = int(tokens_from_result(result) if tokens_from_result is not None else
                             int(result.get("input_tokens") or 0)
                             + int(result.get("output_tokens") or 0))
            except (TypeError, ValueError) as exc:
                logger.warning("[Chokepoint] Token-Extraktion fehlgeschlagen: %s", exc)
        await settle_guarded(reservation, actual_tokens=actual, success=success)
    return result

# Prompt 15 nennt den externen Vertrag `_guarded_dispatch`; identische Funktion.
_guarded_dispatch = guarded_dispatch
__all__ = [
    "MAX_RESERVATION_TOKENS", "DispatchBlockedError", "EgressDecision", "GuardedReservation",
    "_guarded_dispatch", "guarded_dispatch", "is_local_provider", "is_locally_allowed_model",
    "recheck_after_model_change", "reservation_token_budget", "reserve_guarded", "settle_guarded",
]
