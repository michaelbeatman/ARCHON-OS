"""Router fuer Container Execution & Agent Kill-Switch."""
from __future__ import annotations

import logging
import os
import shlex
import subprocess
import sys
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from pydantic import BaseModel, ConfigDict, Field

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes

logger = logging.getLogger("archon.routers.container_ops")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["container_ops"])


def _require_admin(request: Request):
    # Zentraler Rollenzaun: eine Pruefung, ein Injectionspunkt, fail-closed.
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


class BlockedDispatch(str):
    """Typisierter Rueckgabewert einer blockierten Dispatch-Entscheidung.

    D12/HIGH: Ein Zero-Egress-Block darf niemals als normaler Agenten-Text
    (und damit als Erfolg mit exit_code 0) durchgereicht werden. Die Klasse
    bleibt str-kompatibel fuer vorhandene Aufrufer, traegt aber `status:
    blocked` und den echten `error_code`, den der Endpunkt auswertet.
    """

    status: str
    error_code: str

    def __new__(cls, message: str, *, error_code: str = "ZERO_EGRESS_BLOCKED"):
        obj = super().__new__(cls, message)
        obj.status = "blocked"
        obj.error_code = error_code
        return obj


def _book_console_response(call: Any, res: Any) -> None:
    """Bucht den Verbrauch einer Antwort; ein abgelehnter Aufruf kostet nichts."""
    if res.status_code != 200:
        call.book(0, 0.0)
        return
    try:
        data = res.json()
    except ValueError:
        data = None
    call.book_response(data)


def send_prompt_to_agent(
    agent_name: str,
    agent_config: dict,
    user_input: str,
    history: Optional[List[Dict[str, str]]] = None,
    session_id: Optional[str] = None,
) -> str:
    """Sendet eine echte HTTP-Anfrage an den lokalen OmniRoute LLM Router (Non-Streaming) mit kontinuierlichem Chat-Kontext."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    role_name = (
        agent_config.get("role", "Orchestrator & System-Architekt")
        if isinstance(agent_config, dict)
        else "Orchestrator & System-Architekt"
    )

    system_prompt = "Du bist ein hilfreicher KI-Assistent."
    all_roles = []
    if hasattr(app_main, "load_roles"):
        try:
            all_roles = app_main.load_roles()
        except Exception:
            all_roles = []
    if not all_roles and hasattr(app_main, "DEFAULT_ROLES"):
        all_roles = app_main.DEFAULT_ROLES

    for r in all_roles:
        if r.get("name") == role_name or r.get("id") == role_name:
            system_prompt = r.get("prompt", system_prompt)
            break

    memory_bridge = getattr(app_main, "memory_bridge", None)
    if memory_bridge:
        try:
            ctx_inj = memory_bridge.get_agent_context_injection(agent_name, limit=3)
            if ctx_inj:
                system_prompt = f"{system_prompt}\n\n{ctx_inj}"
        except Exception as exc:
            logger.debug(f"Context-Injektion fuer Agent {agent_name} fehlgeschlagen: {exc}: {exc}")

    model_name = agent_config.get("model", "auto/best-free") if isinstance(agent_config, dict) else "auto/best-free"
    if model_name == "free-forever":
        model_name = "auto/best-free"

    messages = [{"role": "system", "content": system_prompt}]

    prior_messages = []
    if history and isinstance(history, list):
        for msg in history:
            r = msg.get("role")
            c = msg.get("content")
            if r in ["user", "assistant"] and c:
                prior_messages.append({"role": r, "content": c})
    elif memory_bridge:
        try:
            db_hist = memory_bridge.get_conversation_history(agent_name, limit=16, session_id=session_id)
            for msg in db_hist:
                r = msg.get("role")
                c = msg.get("content")
                if r in ["user", "assistant"] and c:
                    prior_messages.append({"role": r, "content": c})
        except Exception as exc:
            logger.debug(f"Konversationshistorie fuer Agent {agent_name} konnte nicht geladen werden: {exc}: {exc}")

    if len(prior_messages) > 14:
        prior_messages = prior_messages[-14:]
    messages.extend(prior_messages)

    if not messages or messages[-1].get("role") != "user" or messages[-1].get("content") != user_input:
        messages.append({"role": "user", "content": user_input})

    from backend.llm_egress_guard import (
        ZeroEgressBlockedError,
        audit_dispatch_sync,
        enforce_egress_firewall_for_url,
        evaluate_and_gate_llm_dispatch,
        log_completed_llm_dispatch,
        sanitize_outbound_llm_payload,
    )

    try:
        gate = evaluate_and_gate_llm_dispatch(
            agent_id=agent_name,
            provider="omniroute",
            model=model_name,
            messages=messages,
            role=role_name,
        )
    except ZeroEgressBlockedError as ze_err:
        # Nicht schlucken: typisiert als `status: blocked` mit echtem code.
        return BlockedDispatch(
            f"🛑 [ZERO-EGRESS HARD-BLOCK]: {ze_err}",
            error_code=getattr(ze_err, "error_code", "ZERO_EGRESS_BLOCKED"),
        )

    from backend.budget_guard import BudgetStop, paid_call

    target_model = str(gate.get("model") or model_name)
    _omni_key = os.environ.get("OMNIROUTE_API_KEY", "").strip()
    headers = {"Content-Type": "application/json"}
    if _omni_key:
        headers["Authorization"] = f"Bearer {_omni_key}"

    if gate.get("routed_to_local"):
        raw_target = str(gate.get("target_url") or gate.get("local_url") or "http://localhost:11434/v1/chat/completions").rstrip("/")
        urls = [raw_target if raw_target.endswith("/chat/completions") else f"{raw_target}/chat/completions"]
    else:
        urls = [
            "http://omniroute:20128/v1/chat/completions",
            "http://localhost:20128/v1/chat/completions",
            "http://127.0.0.1:20128/v1/chat/completions",
            "http://host.docker.internal:20128/v1/chat/completions",
        ]

    last_err = ""
    ai_resp = None
    hop_tid = hop_sid = ""
    parent_sid: Optional[str] = ""
    for url in urls:
        try:
            # P0-4/PII: falsche Keyword-Argumente fuehrten zu TypeError; die
            # nackte Messages-Liste umging das PII-Scrubbing.
            enforce_egress_firewall_for_url(url, agent_id=agent_name)
            _scrubbed = sanitize_outbound_llm_payload(
                {"messages": messages},
                agent_id=agent_name,
                session_id=f"container_{agent_name}",
            )
            clean_msgs = (
                _scrubbed["messages"] if isinstance(_scrubbed, dict) and "messages" in _scrubbed
                else messages
            )
            payload = {
                "model": target_model,
                "messages": clean_msgs,
                "stream": False,
            }
            req_headers = dict(headers)
            # D16-H1 (Re-Audit): inject_headers() ausserhalb eines Child-Spans
            # traegt die Span-ID des Senders in den traceparent (Self-Parenting).
            # Fork wie in api_provider.py:256-258; HTTP-Call und Audit laufen im
            # Child-Kontext, danach stellt child_span() den Parent wieder her.
            from backend.trace_context import child_span, inject_headers

            with child_span() as (hop_tid, hop_sid, parent_sid):
                req_headers = inject_headers(req_headers)
                with paid_call(
                    agent_name, model=target_model, provider=str(gate.get("provider") or "omniroute"),
                    input_text=clean_msgs,
                ) as call, httpx.Client(timeout=40.0) as client:
                    res = client.post(url, json=payload, headers=req_headers)
                    _book_console_response(call, res)
                    log_completed_llm_dispatch(
                        agent_id=agent_name,
                        provider=str(gate.get("provider") or "omniroute"),
                        model=target_model,
                        target_endpoint=url,
                        http_status=res.status_code,
                        data_category=gate.get("data_category", "general"),
                        zero_egress_active=bool(gate.get("zero_egress_active")),
                        trace_id=hop_tid,
                        extra={"span_id": hop_sid, "parent_span_id": parent_sid or ""},
                    )
                if res.status_code == 200:
                    try:
                        data = res.json()
                        if isinstance(data, dict) and "choices" in data and len(data["choices"]) > 0:
                            choice = data["choices"][0]
                            if isinstance(choice, dict) and "message" in choice and "content" in choice["message"]:
                                ai_resp = choice["message"]["content"]
                                break
                        elif isinstance(data, dict) and "response" in data:
                            ai_resp = data["response"]
                            break
                    except Exception:
                        raw_text = res.text
                        lines = [
                            line.replace("data: ", "").strip()
                            for line in raw_text.splitlines()
                            if line.strip() and not line.startswith("event:") and "x-omniroute" not in line
                        ]
                        cleaned = "\n".join(lines)
                        if cleaned:
                            ai_resp = cleaned
                            break
                else:
                    last_err = f"[SYSTEM FEHLER {res.status_code}]: {res.text}"
        except BudgetStop as stop:
            return BlockedDispatch(f"🛑 {stop.message}", error_code=stop.error_code)
        except ZeroEgressBlockedError:
            # d04/d12: Zero-Egress-Blockade niemals schlucken oder in Fake-Text umwandeln.
            raise
        except Exception as e:
            last_err = f"[VERBINDUNGSFEHLER]: {e}"
            # FINAL-HIGH-05-01: ein Transportfehler ist ein ausgefuehrter und
            # fehlgeschlagener Dispatch und gehoert lückenlos in die GoBD-Kette.
            audit_dispatch_sync(
                agent_id=agent_name,
                provider=str(gate.get("provider") or "omniroute"),
                model=target_model,
                target_endpoint=url,
                http_status=0,
                data_category=gate.get("data_category", "general"),
                zero_egress_active=bool(gate.get("zero_egress_active")),
                completed=False,
                error_code="LLM_TRANSPORT_ERROR",
                reason=str(e),
                trace_id=hop_tid,
                extra={"span_id": hop_sid, "parent_span_id": parent_sid or ""},
            )

    # D12/HIGH: HTTP 200 ohne Nutzlast ist ein Fehler, kein erfundener
    # Fehlertext, der als normale Agenten-Antwort mit exit_code 0 zurueckgeht.
    if ai_resp is None or (isinstance(ai_resp, str) and not ai_resp.strip()):
        raise RuntimeError(f"Leere Antwort von Agent '{agent_name}' (HTTP 200 ohne Nutzlast). {last_err}")

    final_output = ai_resp

    if memory_bridge:
        try:
            memory_bridge.record_conversation(agent_name, "user", user_input, session_id=session_id)
            if ai_resp:
                memory_bridge.record_conversation(agent_name, "assistant", ai_resp, session_id=session_id)
        except Exception as e:
            print(f"[QuickChat] Failed to record conversation to DB: {e}", file=sys.stderr)

    return final_output


class ContainerExecRequest(BaseModel):
    container_name: str
    command: str
    history: Optional[List[Dict[str, Any]]] = None
    session_id: Optional[str] = None


@router.post("/api/v1/container/exec")
def exec_container_command_api(req: ContainerExecRequest, request: Request):
    _require_admin(request)
    from archon.core.provider_registry import get_provider
    from backend.llm_egress_guard import ZeroEgressBlockedError

    app_main = get_provider("app_main")

    load_agent_configs_fn = getattr(app_main, "load_agent_configs", None)
    configs = load_agent_configs_fn() if load_agent_configs_fn else {}
    agent_cfg = configs.get(req.container_name, {})

    if not agent_cfg and hasattr(app_main, "load_agents"):
        try:
            all_a = app_main.load_agents()
            for a in all_a:
                if a.get("id") == req.container_name:
                    agent_cfg = a
                    break
        except Exception as exc:
            logger.debug(f"Agent-Konfiguration fuer {req.container_name} konnte nicht geladen werden: {exc}: {exc}")

    try:
        import jev_router

        if jev_router.is_jev_enabled():
            classification = jev_router.classify_prompt(req.command)
            if classification.get("action") == "direct_command":
                cmd = classification.get("command")
                desc = classification.get("description", "System-Befehl")
                cmd_args = shlex.split(cmd) if isinstance(cmd, str) else cmd
                if isinstance(cmd_args, list) and cmd_args:
                    proc = subprocess.run(cmd_args, shell=False, capture_output=True, text=True, timeout=30)
                    out = proc.stdout if proc.stdout else proc.stderr
                    return {
                        "exit_code": proc.returncode,
                        "stdout": f"[⚡ JEV Fast-Path: {desc}]\n\n{out.strip() if out else '(Befehl erfolgreich ohne Ausgabe ausgeführt)'}",
                        "stderr": proc.stderr,
                    }
    except Exception as e_jev:
        logger.warning(f"JEV Fast-Path Fehler (Fallback auf LLM): {e_jev}")

    send_prompt_fn = getattr(app_main, "send_prompt_to_agent", send_prompt_to_agent)
    try:
        output = send_prompt_fn(
            agent_name=req.container_name,
            agent_config=agent_cfg,
            user_input=req.command,
            history=req.history,
            session_id=req.session_id,
        )
    except ZeroEgressBlockedError as ze_err:
        raise HTTPException(status_code=403, detail={
            "status": "blocked",
            "error_code": getattr(ze_err, "error_code", "ZERO_EGRESS_BLOCKED"),
            "exit_code": 403,
            "message": str(ze_err),
        })
    except RuntimeError as rt_err:
        raise HTTPException(status_code=502, detail={
            "status": "error",
            "error_code": "EMPTY_RESPONSE",
            "exit_code": 502,
            "message": str(rt_err),
        })

    if getattr(output, "status", None) == "blocked":
        raise HTTPException(status_code=403, detail={
            "status": "blocked",
            "error_code": getattr(output, "error_code", "ZERO_EGRESS_BLOCKED"),
            "exit_code": 403,
            "message": str(output),
        })
    if not isinstance(output, str) or not output.strip():
        raise HTTPException(status_code=502, detail={
            "status": "error", "error_code": "EMPTY_RESPONSE", "exit_code": 502,
        })

    return {
        "exit_code": 0,
        "stdout": output,
        "stderr": "",
    }


class AbortAgentRequest(BaseModel):
    """D06/M11: striktes Body-Schema fuer den Kill-Switch (422 vor dem Handler)."""

    model_config = ConfigDict(extra="forbid")
    agent_id: str = Field(default="", max_length=200)
    profile: str = Field(default="", max_length=200)
    profile_handle: str = Field(default="", max_length=200)
    reason: str = Field(default="Manual Kill-Switch Triggered", max_length=1000)


@router.post("/api/v1/agent/abort")
def abort_agent_endpoint(request: Request, payload: AbortAgentRequest = Body(...)):
    _require_admin(request)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    agent_id = (
        payload.agent_id or payload.profile or payload.profile_handle or "unknown"
    )
    reason = payload.reason
    watchdog = getattr(app_main, "watchdog_runner", None)
    if watchdog:
        watchdog.abort_agent_thread(agent_id, reason, {"manual": True, "source": "UI_KILLSWITCH"})
    return {"status": "aborted", "agent": agent_id, "reason": reason}
