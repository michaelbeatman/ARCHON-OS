"""Pure dependency-injected n8n trigger and target-action detection."""
from __future__ import annotations

import datetime
import hashlib
import json
import logging
import re
from typing import Any, Awaitable, Callable, Dict, Optional

import httpx

logger = logging.getLogger("archon.core.dispatch_n8n_trigger")


def detect_target_action(text: str, frontmatter: str = "") -> str:
    """Erkennt operative Folgeaktionen aus Prompt-Payload oder Frontmatter."""
    try:
        import jev_router
        if jev_router.is_jev_enabled():
            c = jev_router.classify_prompt(text)
            if c.get("action") == "direct_command":
                return str(c.get("intent", "none"))
    except Exception as exc:
        logger.debug("[Dispatcher] JEV-Router-Klassifikation uebersprungen: %s", exc)

    combined = f"{frontmatter}\n{text}".upper()
    m = re.search(r"ACTION:\s*([A-Z0-9_\-]+)", combined)
    if m:
        action_val = m.group(1).strip().lower()
        if "linkedin" in action_val:
            return "publish_linkedin"
        if "crm" in action_val:
            return "webhook_crm"
        if "none" in action_val:
            return "none"
        return action_val
    if "POST_LINKEDIN" in combined or "PUBLISH_LINKEDIN" in combined:
        return "publish_linkedin"
    if "WEBHOOK_CRM" in combined:
        return "webhook_crm"
    return "none"


async def trigger_n8n_execution_impl(
    parent_project_id: str,
    title: str,
    final_report_path: str,
    content: str,
    target_action: str = "none",
    timeout: int = 10,
    *,
    n8n_url: str,
    emit_outbound_event_fn: Callable[..., Awaitable[Dict[str, Any]]],
    inject_child_trace_fn: Optional[Callable[[Dict[str, str]], Dict[str, str]]] = None,
    execution_id: str = "",
    idempotency_key: Optional[str] = None,
    httpx_client_cls: Any = httpx.AsyncClient,
) -> Dict[str, Any]:
    """Sendet einen Outbox-gesicherten Outbound-Webhook an n8n."""
    url = f"{n8n_url}/webhook/archon-execution"
    executed_at = datetime.datetime.now().isoformat()
    action = target_action or "none"
    payload: Dict[str, Any] = {
        "parent_project_id": parent_project_id,
        "title": title,
        "final_report_path": final_report_path,
        "content": content,
        "action": action,
        "executed_at": executed_at,
    }
    if idempotency_key and str(idempotency_key).strip():
        idem = str(idempotency_key).strip()
    else:
        key_source_dict: Dict[str, str] = {
            "parent_project_id": str(parent_project_id or ""),
            "action": action,
        }
        if str(final_report_path or "").strip():
            key_source_dict["final_report_path"] = str(final_report_path)
            key_source_dict["execution_id"] = str(execution_id or "")
        else:
            key_source_dict["executed_at"] = executed_at
        key_source = json.dumps(
            key_source_dict,
            sort_keys=True,
            ensure_ascii=False,
            separators=(",", ":"),
        )
        idem = hashlib.sha256(key_source.encode("utf-8")).hexdigest()
    payload["idempotency_key"] = idem
    if execution_id:
        payload["execution_id"] = str(execution_id)

    async def _httpx_transport(
        target: str,
        method: str,
        headers: Dict[str, str],
        body: bytes,
        request_timeout: float,
    ) -> tuple[int, Dict[str, str], bytes]:
        send_headers = dict(headers)
        try:
            has_traceparent = any(
                str(k).lower() == "traceparent" and bool(v)
                for k, v in (headers or {}).items()
            )
            if not has_traceparent and inject_child_trace_fn is not None:
                send_headers = inject_child_trace_fn(send_headers)
        except Exception as tr_exc:
            logger.warning(
                "[Dispatcher] Trace-Injektion im n8n-Transport fehlgeschlagen: %s",
                tr_exc,
            )
        async with httpx_client_cls(timeout=request_timeout) as client:
            resp = await client.post(target, content=body, headers=send_headers)
            return (
                int(resp.status_code),
                {
                    str(k).lower(): str(v)
                    for k, v in (getattr(resp, "headers", None) or {}).items()
                },
                getattr(resp, "content", None) or b"",
            )

    try:
        res = await emit_outbound_event_fn(
            url,
            "archon.execution",
            payload,
            timeout=float(timeout),
            ack_required=True,
            transport=_httpx_transport,
        )
    except Exception as exc:
        logger.error("[Dispatcher] n8n-Outbox nicht erreichbar: %s", exc)
        return {
            "status": "blocked",
            "blocked": True,
            "error_code": "N8N_OUTBOX_UNAVAILABLE",
            "idempotency_key": idem,
            "message": f"n8n outbox unavailable: {str(exc)[:300]}",
        }

    outbox_id = res.get("outbox_id")
    outbox_status = str(res.get("status") or "")
    http_status = int(res.get("http_status") or 0)
    if outbox_status == "delivered" and res.get("ack_confirmed"):
        ack: Any = {}
        try:
            ack = json.loads(str(res.get("response") or "") or "{}")
        except (ValueError, TypeError):
            ack = {}
        if not isinstance(ack, dict):
            ack = {}
        ack_exec_id = str(ack.get("executionId") or ack.get("execution_id") or "").strip()
        return {
            "status": "success",
            "code": http_status or 200,
            "execution_id": ack_exec_id,
            "idempotency_key": idem,
            "outbox_id": outbox_id,
            "message": "n8n execution acknowledged via outbox",
        }

    unconfirmed = http_status == 200 and not res.get("ack_confirmed")
    logger.warning(
        "[Dispatcher] n8n-Ausfuehrung nicht bestaetigt (action=%s, outbox=%s, status=%s).",
        action,
        outbox_id,
        outbox_status,
    )
    return {
        "status": "unconfirmed" if unconfirmed else "blocked",
        "blocked": True,
        "code": http_status,
        "error_code": "N8N_DELIVERY_UNCONFIRMED" if unconfirmed else "N8N_OUTBOX_PENDING",
        "idempotency_key": idem,
        "outbox_id": outbox_id,
        "outbox_status": outbox_status,
        "message": (
            "n8n HTTP 200 ohne executionId — Ausfuehrung nicht bestaetigt (Outbox "
            f"id={outbox_id}, status={outbox_status})."
        ),
    }
