"""Bausteine fuer Betriebsablaeufe: Preisvergleich mit der Freigabe und E-Mail-Entwurf.

Beide rufen kein Sprachmodell auf. Der Preisvergleich haelt den Lauf ueber den normalen
Haltepunkt an (``dag_run``), der Entwurf geht durch die vorhandene E-Mail-Freigabe.
"""

from __future__ import annotations

import asyncio
import logging
import re
from typing import Any, Dict

from backend.price_tolerance import EUR_KEY, PERCENT_KEY, evaluate_surcharge

logger = logging.getLogger("archon.workflow_dag")

_NO = frozenset({"nein", "no", "false", "0"})
_ADDRESS_RE = re.compile(r"[^@\s,;<>\"]+@[^@\s,;<>\"]+\.[A-Za-z]{2,}")

BUSINESS_NODE_PLUGINS: Dict[str, Dict[str, Any]] = {
    "price_check": {
        "plugin_id": "price_check",
        "label": "Preis mit Freigabe vergleichen",
        "category": "business",
        "icon": "⚖️",
        "adapter": "local",
        "description": "Läuft weiter, solange der Aufschlag unter den eingestellten Grenzen bleibt (ab Werk 2 Prozent, "
        "höchstens 100 Euro). Darüber oder bei unklaren Beträgen fragt Archon dich.",
        "outputs_schema": ["needs_human", "approved", "actual", "surcharge", "limit", "content"],
        "params_schema": [
            {"key": "approved_amount", "label": "Freigegebener Betrag (EUR)", "type": "text", "default": ""},
            {"key": "actual_amount", "label": "Neuer Betrag (EUR)", "type": "text", "default": "", "placeholder": "{{upstream.step_1.parsed_output.bruttobetrag}}"},
            {"key": "source_text", "label": "Beleg, in dem der Betrag stehen muss (optional)", "type": "textarea", "default": ""},
            {"key": "currency", "label": "Währung laut Beleg (optional)", "type": "text", "default": ""},
            {"key": "check_1_name", "label": "Name der ersten Prüfung (optional)", "type": "text", "default": ""},
            {"key": "check_1", "label": "Ergebnis der ersten Prüfung (ja/nein)", "type": "text", "default": ""},
            {"key": "check_2_name", "label": "Name der zweiten Prüfung (optional)", "type": "text", "default": ""},
            {"key": "check_2", "label": "Ergebnis der zweiten Prüfung (ja/nein)", "type": "text", "default": ""},
        ],
    },
    "email_draft": {
        "plugin_id": "email_draft",
        "label": "E-Mail-Entwurf ablegen",
        "category": "business",
        "icon": "✉️",
        "adapter": "local",
        "description": "Legt eine Mail als Entwurf in den Posteingang. Verschickt wird sie erst, wenn du sie dort freigibst.",
        "outputs_schema": ["record_id", "content"],
        "params_schema": [
            {"key": "recipient", "label": "Empfänger", "type": "text", "default": ""},
            {"key": "subject", "label": "Betreff", "type": "text", "default": ""},
            {"key": "body", "label": "Text", "type": "textarea", "default": ""},
            {"key": "only_if", "label": "Nur wenn (ja/nein, leer = immer)", "type": "text", "default": ""},
        ],
    },
}


def _surcharge_limits() -> Dict[str, str]:
    from backend.approval_policy_engine import approval_engine

    return approval_engine.get_surcharge_limits()


def check_price(params: Dict[str, Any]) -> Dict[str, Any]:
    """Wendet die Preiszuschlag-Regel mit den eingestellten Grenzen an."""
    try:
        limits = _surcharge_limits()
    except Exception as exc:
        logger.error("[PriceCheck] Grenzen nicht lesbar, es gilt 0: %s", exc)
        limits = {PERCENT_KEY: "", EUR_KEY: ""}
    checks = {
        str(params.get(f"check_{n}_name")): params.get(f"check_{n}")
        for n in (1, 2) if str(params.get(f"check_{n}_name") or "").strip()
    }
    return evaluate_surcharge(
        params.get("approved_amount"), params.get("actual_amount"),
        percent=limits[PERCENT_KEY], max_eur=limits[EUR_KEY], checks=checks,
        source_text=str(params.get("source_text") or ""), currency=str(params.get("currency") or ""),
    )


async def run_price_check(params: Dict[str, Any], node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
    """Direktaufruf ausserhalb eines Laufs: Ohne Haltepunkt ist ein zu hoher Preis ein Fehler."""
    verdict = await asyncio.to_thread(check_price, params)
    if verdict["needs_human"]:
        return {"status": "error", "error": verdict["text"], "content": ""}
    return {"status": "success", "content": verdict["text"]}


def _notify_draft(draft_id: str, recipient: str, subject: str) -> None:
    try:
        from backend.notification_hub import get_notification_hub

        get_notification_hub().dispatch_notification(
            title="E-Mail-Entwurf wartet auf dich",
            message=f"An {recipient}: {subject[:120]}",
            severity="WARNING",
            category="approval",
            metadata={"push_kind": "approval", "who": "Workflow", "task_id": draft_id, "dedup_key": f"email-draft:{draft_id}"},
        )
    except Exception as exc:
        logger.debug("[EmailDraft] Meldung uebersprungen: %s", exc)


async def run_email_draft(params: Dict[str, Any], node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
    if str(params.get("only_if") or "").strip().lower() in _NO:
        return {"status": "success", "content": "Keine Antwort nötig, es wurde kein Entwurf angelegt."}
    recipient = str(params.get("recipient") or "").strip()
    subject = " ".join(str(params.get("subject") or "").split())
    body = str(params.get("body") or "").strip()
    if not _ADDRESS_RE.fullmatch(recipient):
        return {"status": "error", "error": "Es fehlt genau eine gültige E-Mail-Adresse.", "content": ""}
    if not subject or not body or "{{" in subject or "{{upstream." in body:
        return {"status": "error", "error": "Betreff oder Text der E-Mail fehlt.", "content": ""}

    from backend.email_draft_engine import email_draft_engine

    draft = await asyncio.to_thread(
        email_draft_engine.create_draft,
        subject=subject, recipient=recipient, body_text=body,
        agent_id=str(node.get("agent_id") or "default"), agent_name="Workflow",
        source_task_id=None, created_by="workflow-dag-service",
    )
    draft_id = str(draft.get("draft_id") or "")
    await asyncio.to_thread(_notify_draft, draft_id, recipient, subject)
    return {
        "status": "success",
        "record_id": draft_id,
        "content": f"Entwurf an {recipient} liegt zur Freigabe bereit, verschickt ist noch nichts.\n\nBetreff: {subject}\n\n{body}",
    }
