# -*- coding: utf-8 -*-
"""Eine Budgetpruefung fuer bezahlte Aufrufe ausserhalb von Dispatcher und Chat.

Benutzung::

    with paid_call("receipt_ocr_engine", model=model, input_text=prompt) as call:
        antwort = client.post(...)
        call.book_response(antwort.json())

Vor dem Aufruf reserviert die BudgetBank den geschaetzten Betrag. Ist ein Budget
erreicht, wird ``BudgetStop`` geworfen und der Block laeuft nicht. Danach wird der
echte Verbrauch gebucht. Ohne Angabe gilt die Schaetzung; scheitert der Aufruf,
bevor etwas gebucht wurde, wird die Reservierung freigegeben.

Agentenlimits gelten nur fuer Agenten, die es wirklich gibt. Interne Dienste
(Belegerkennung, Sprache ...) zaehlen zum Tages- und Projektbudget, bekommen aber
kein erfundenes eigenes Limit.
"""
from __future__ import annotations

import logging
from contextlib import contextmanager
from typing import Any, Dict, Iterator, Optional

logger = logging.getLogger("archon.budget_guard")

DEFAULT_OUTPUT_TOKENS = 1024


class BudgetStop(RuntimeError):
    """Ein Budget ist erreicht; der bezahlte Aufruf wurde nicht gestartet."""

    def __init__(self, message: str, error_code: str = "BUDGET_EXCEEDED") -> None:
        super().__init__(message)
        self.message, self.error_code = message, error_code

    def as_detail(self) -> Dict[str, str]:
        """Koerper fuer eine HTTP-429-Antwort."""
        return {"status": "blocked", "code": "BUDGET_EXCEEDED",
                "error_code": self.error_code, "message": self.message}


def estimate_tokens(text: Any) -> int:
    return max(1, len(str(text or "")) // 4)


def _model_cost_usd(model: str, tok_in: int, tok_out: int, provider: str) -> float:
    # Ueber den Hook statt Import: llm_kernel haengt am Dispatcher, der diese Pruefung nutzt.
    from backend.runtime_hooks import resolve_hook

    estimate = resolve_hook("backend.llm_kernel", "estimate_model_cost_usd")
    return float(estimate(model, tok_in, tok_out, provider=provider))


class PaidCall:
    """Offene Reservierung eines bezahlten Aufrufs."""

    def __init__(self, model: str, provider: str, tokens: int, cost_usd: float) -> None:
        self.model, self.provider = model, provider
        self.tokens, self.cost_usd = tokens, cost_usd
        self.booked = False

    def book(self, tokens: int = 0, cost_usd: Optional[float] = None) -> None:
        """Echter Verbrauch; wird auch bei einem spaeteren Fehler abgerechnet."""
        self.tokens = max(0, int(tokens or 0))
        if cost_usd is not None:
            self.cost_usd = max(0.0, float(cost_usd))
        self.booked = True

    def book_http_status(self, status: int) -> None:
        """Eine Fehlerantwort des Anbieters kostet nichts."""
        if int(status) != 200:
            self.book(0, 0.0)

    def book_response(self, data: Any) -> None:
        """Uebernimmt ``usage`` einer OpenAI-kompatiblen Antwort, sonst gilt die Schaetzung."""
        self.booked = True
        usage = data.get("usage") if isinstance(data, dict) else None
        if not isinstance(usage, dict):
            return
        try:
            tok_in = int(usage.get("prompt_tokens") or 0)
            tok_out = int(usage.get("completion_tokens") or 0)
            if tok_in + tok_out <= 0:
                return
            cost = usage.get("cost")
            if cost is None:
                cost = _model_cost_usd(self.model, tok_in, tok_out, provider=self.provider)
            self.book(tok_in + tok_out, float(cost))
        except (TypeError, ValueError) as exc:
            logger.warning("[BudgetGuard] usage nicht lesbar, Schaetzung gilt: %s", exc)


def _reserve(agent_id: str, tokens: int, cost_usd: float, task_id: str, source: str) -> str:
    from backend.role_budget_engine import USD_TO_EUR_RATE, budget_bank, has_own_budget

    verdict = budget_bank.reserve(
        agent_id=agent_id,
        estimated_tokens=tokens,
        estimated_cost_eur=round(cost_usd * USD_TO_EUR_RATE, 6),
        node_id=source or f"paid-call:{agent_id}",
        enforce_role_limits=has_own_budget(agent_id, db_path=budget_bank.db_path),
        project_task_id=task_id or None,
    )
    if not verdict.get("allowed", False):
        raise BudgetStop(
            str(verdict.get("reason") or "Budget erreicht."),
            str(verdict.get("error_code") or "BUDGET_EXCEEDED"),
        )
    return str(verdict["reservation_id"])


def _close(reservation_id: str, call: PaidCall, settle: bool) -> None:
    from backend.role_budget_engine import budget_bank

    if settle:
        result = budget_bank.settle(
            reservation_id, actual_tokens=call.tokens, actual_cost_usd=call.cost_usd
        )
        if result.get("status") != "settled":
            logger.error("[BudgetGuard] Verbrauch nicht gebucht: %s", result)
    else:
        budget_bank.release(reservation_id, "paid_call_failed")


@contextmanager
def paid_call(
    agent_id: str,
    *,
    model: str = "",
    provider: str = "",
    input_text: Any = "",
    input_tokens: int = 0,
    max_output_tokens: int = DEFAULT_OUTPUT_TOKENS,
    cost_usd: Optional[float] = None,
    task_id: str = "",
    source: str = "",
) -> Iterator[PaidCall]:
    """Reserviert, laesst den Aufruf laufen und rechnet genau einmal ab.

    ``cost_usd`` ersetzt die Schaetzung aus dem Modellpreis (Festpreis je Aufruf).
    ``task_id`` ordnet die Kosten dem Projekt der Aufgabe zu.
    """
    tok_in = int(input_tokens or 0) or estimate_tokens(input_text)
    tok_out = max(0, int(max_output_tokens or 0))
    usd = (float(cost_usd) if cost_usd is not None
           else float(_model_cost_usd(model, tok_in, tok_out, provider=provider)))
    agent = str(agent_id or "default").strip() or "default"
    reservation_id = _reserve(agent, tok_in + tok_out, usd, str(task_id or ""), source)
    call = PaidCall(model, provider, tok_in + tok_out, usd)
    try:
        yield call
    except BaseException:
        _close(reservation_id, call, settle=call.booked)
        raise
    _close(reservation_id, call, settle=True)


def stop_if_exhausted() -> None:
    """Wirft ``BudgetStop``, wenn das Tagesbudget schon verbraucht ist."""
    from backend.daily_budget import exhausted_message

    message = exhausted_message()
    if message:
        raise BudgetStop(message, "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED")
