import asyncio
import inspect
import json
import logging
import os
import threading
import time
import uuid
import weakref
from typing import Any, AsyncGenerator, Dict, List, Optional

import httpx

from backend import router_failures, router_steps
from backend.llm_finish_guard import inspect_llm_completion
from backend.router_failures import (
    BudgetExceededError,
    SilentFailureBlockedError,
    _backoff_within_deadline,
    _record_router_provider_hop,
)
from backend.router_failures import _audit_silent_failure as _audit_silent_failure
from backend.router_steps import (
    OPENROUTER_FALLBACK_CHAIN,
    _DispatchRequest,
    _extract_completion_text,
    _inject_hop_trace,
    _mirror_hop_to_trace,
    _ProviderHop,
    _record_stream_exception,
    _record_stream_hop_status,
    _response_body_text,
    _split_incomplete_tag,
    _sse_piece,
    free_candidates,
)
from backend.router_steps import _issue_execution_receipt as _issue_execution_receipt
from backend.router_token_guard import TokenGuardMixin

logger = logging.getLogger("agent_router")


from backend.llm_kernel import AUTO_MODEL_MAP  # noqa: E402

# D13/MED (W3-D): gezählte Wiederholungen liegen persistiert in
# `backend.trajectory_budget.trajectory_repeat_budget`. `reserve_hop(...,
# allow_repeat=True)` konsumiert genau dieses repeat_budget und blockiert mit
# `CYCLE_DETECTED/REPEAT_BUDGET_EXCEEDED`, sobald es aufgebraucht ist. Ein
# eigener RAM-Zähler im Router würde die SSOT duplizieren und bei Restart
# verloren gehen — daher bewusst KEIN lokaler Zähler mehr.




def _resolve_gate_and_candidates(
    gate: Dict[str, Any], provider: str, model: str
) -> tuple[str, List[str]]:
    """Übernimmt die Gate-Umleitung und baut die Fallback-Kette."""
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
    return provider, candidate_models


def _issue_completion_receipt(
    hop: _ProviderHop, agent_id: str, messages: List[Dict], usage: Dict[str, Any], raw_text: str
) -> None:
    m_try = hop.model
    p_toks = int(usage.get("prompt_tokens") or usage.get("input_tokens") or max(1, sum(len(str(m.get("content", ""))) for m in messages) // 4))
    c_toks = int(usage.get("completion_tokens") or usage.get("output_tokens") or max(1, len(raw_text) // 4))
    est_cost_unverified = True
    est_cost = 0.0
    try:
        # R-B2 (Re-Audit D12): `estimate_cost_usd` existiert nicht —
        # der Import schlug fehl und die Receipt enthielt dauerhaft 0.0.
        from backend.llm_kernel import estimate_model_cost_usd
        est_cost = float(estimate_model_cost_usd(m_try, p_toks, c_toks, provider=hop.provider))
        est_cost_unverified = False
    except Exception as cost_exc:
        logger.error("[AgentRouter] Kostenberechnung fehlgeschlagen: %s", cost_exc)
        # D12: nie 0.0 als realen Preis signieren — konservative
        # Fallback-Schätzung und Unverifiziert-Marker in der Receipt.
        est_cost = round((p_toks * 0.00000015) + (c_toks * 0.00000030), 6)
    # D05/M: Receipt ist Pflicht — bei ARCHON_AUDIT_STRICT=1
    # (Default) abbrechen, kein Erfolg ohne Ketteneintrag.
    router_steps._issue_execution_receipt(
        task_id=hop.session_id,
        agent_role=agent_id or "router",
        model_used=m_try,
        prompt_tokens=p_toks,
        completion_tokens=c_toks,
        cost_usd=est_cost,
        tools_invoked=["agent_router.chat_completion"] + (
            ["cost_unverified"] if est_cost_unverified else []
        ),
    )


def _issue_stream_receipt(
    hop: _ProviderHop, agent_id: str, messages: List[Dict], provider: str, total_chars: int
) -> None:
    m_try = hop.model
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
    router_steps._issue_execution_receipt(
        task_id=hop.session_id,
        agent_role=agent_id or "router",
        model_used=m_try,
        prompt_tokens=_p_toks,
        completion_tokens=_c_toks,
        cost_usd=_stream_cost,
        tools_invoked=["agent_router.stream_chat_completion"] + (
            ["cost_unverified"] if _stream_cost_unverified else []
        ),
    )


class RoutePolicy:
    def __init__(self, requires_high_reasoning: bool = False, max_cost_per_1k: float = 1.0, data_residency_local_only: bool = False):
        self.requires_high_reasoning = requires_high_reasoning
        self.max_cost_per_1k = max_cost_per_1k
        self.data_residency_local_only = data_residency_local_only

_DIRECT_PROVIDERS = frozenset({
    "google", "openrouter", "groq", "openai", "nvidia", "anthropic", "mistral",
})


def solo_route(provider: str, model: str) -> tuple[str, str]:
    """Desktop-App: Was sonst über OmniRoute liefe, geht an das lokale Modell."""
    name = str(provider or "").strip().lower()
    if os.environ.get("ARCHON_SOLO_MODE") != "1" or name in _DIRECT_PROVIDERS:
        return provider, model
    if name in ("local", "ollama") and model:
        return "local", model
    from backend.privacy_router import get_privacy_config

    return "local", str(get_privacy_config().get("local_llm_model") or "llama3.2")


class AgentRouter(TokenGuardMixin):
    """
    Hardware Abstraction Layer (HAL) for LLM routing.
    Routes tasks dynamically, enforces Token Guard budgets, and provides automatic provider fallback.
    """
    
    def __init__(self):
        self.active_tasks: Dict[str, Any] = {}
        # 12-01: finish_reason/truncated der letzten Completion — kein stiller "Erfolg".
        self.last_completion_meta: Dict[str, Any] = {}
        self._closing_budgets: set = set()
        self._guardian_cache: Dict[str, Any] = {"ts": 0.0, "daily_budget": 2.0, "max_context_tokens": 32000}
        self._spend_cache: Dict[str, Any] = {"ts": 0.0, "spend": 0.0, "ok": False}
        self._guard_cache_lock = threading.Lock()
        # H12: id()-basierte Caches veralten nach GC eines Loops und halten
        # Connection-Pools ewig fest. WeakKeyDictionary wie in
        # core_dispatcher.py:321 — der Loop ist der richtige Schlüssel.
        self._http_clients: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, httpx.AsyncClient]" = weakref.WeakKeyDictionary()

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

    async def _close_stream_budget(
        self, reservation_id: str, messages: List[Dict], text: str,
        model: str, provider: str, trajectory_id: str = "",
    ) -> None:
        """Bucht den gelieferten Teil einer abgebrochenen Antwort, gibt den Rest frei.

        Der Anbieter berechnet Eingabe und bereits erzeugten Text auch dann, wenn
        der Nutzer abbricht. ``text`` ist leer, wenn schon abgerechnet ist oder
        nichts geliefert wurde.
        """
        if not text:
            await self._release_task_budget(reservation_id)
            return
        try:
            from backend.llm_kernel import estimate_model_cost_usd
            from backend.role_budget_engine import USD_TO_EUR_RATE
            tok_in = sum(max(1, len(str(m.get("content") or "")) // 4) for m in (messages or []))
            tok_out = max(1, len(text) // 4)
            usd = float(estimate_model_cost_usd(model, tok_in, tok_out, provider=provider))
            await self._settle_task_budget(
                reservation_id, tok_in + tok_out, round(usd * USD_TO_EUR_RATE, 6), trajectory_id
            )
        except Exception as exc:
            logger.error("[AgentRouter] Abgebrochene Antwort nicht gebucht: %s", exc)
        finally:
            await self._release_task_budget(reservation_id)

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
        provider, model = solo_route(provider, model)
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
            flags = router_failures._detect_chat_silent_failure(tid, text)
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
                    flags = router_failures._detect_chat_silent_failure(tid, text)
            if flags:
                # Verworfen, aber vom Anbieter berechnet: trotzdem buchen.
                await self._settle_task_budget(reservation, tokens, eur, hop_tid)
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
        provider, candidate_models = _resolve_gate_and_candidates(gate, provider, model)
        candidate_models = free_candidates(provider, candidate_models)
        request = _DispatchRequest(
            messages, provider, api_keys, agent_id, role, category, flightlog_run_id
        )

        last_err = None
        client = self._get_shared_client()
        # D07/S-7.4: 90-s-Deadline für die GESAMTE Fallback-Kette, nicht 90 s
        # pro Hop. Sonst konnten N Kandidaten × 90 s + Backoff blockieren.
        chain_deadline = time.monotonic() + 90.0
        for idx, m_try in enumerate(candidate_models):
            if time.monotonic() >= chain_deadline:
                raise TimeoutError("FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten")
            try:
                hop = self._prepare_hop(
                    request, m_try, "router", stream=False,
                    max_tokens=max_tokens, reasoning_level=reasoning_level,
                )
                eff_provider = hop.provider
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
                resp = await self._post_hop(
                    client, hop, request, provider_breaker, breaker_key, chain_deadline
                )
                if resp.status_code in (429, 500, 502, 503, 504, 404) and idx < len(candidate_models) - 1:
                    logger.warning(f"[AgentRouter] Model '{m_try}' -> {resp.status_code}, fallback '{candidate_models[idx+1]}'...")
                    await _backoff_within_deadline(
                        chain_deadline, resp.status_code, resp.headers,
                        "FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten",
                    )
                    continue
                resp.raise_for_status()
                data = resp.json()
                raw_text = _extract_completion_text(data, eff_provider, m_try)
                # 12-01: Truncation darf nie still als sauberer Abschluss gelten.
                self.last_completion_meta = {**inspect_llm_completion(data, raw_text), "provider": eff_provider, "model": m_try, "session_id": hop.session_id}
                raw_text = self._finalize_output_guard(raw_text, hop.session_id, hop.is_local)
                usage = data["usage"] if isinstance(data.get("usage"), dict) else {}
                _issue_completion_receipt(hop, agent_id, messages, usage, raw_text)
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

    def _prepare_hop(
        self, request: _DispatchRequest, m_try: str, sid_prefix: str, **build_options: Any
    ) -> _ProviderHop:
        """Gate, Egress-Firewall und Payload-Bereinigung für einen Kandidaten."""
        from backend.llm_egress_guard import (
            enforce_egress_firewall_for_url,
            evaluate_and_gate_llm_dispatch,
            sanitize_llm_endpoint,
            sanitize_outbound_llm_payload,
        )

        provider, agent_id = request.provider, request.agent_id
        prov_low = provider.lower().strip()
        hop_gate = evaluate_and_gate_llm_dispatch(
            agent_id=agent_id,
            provider=provider,
            model=m_try,
            messages=request.messages,
            role=request.role,
            explicit_category=request.category,
        )
        eff_provider = "local" if hop_gate.get("routed_to_local") and prov_low not in ("local", "ollama", "lmstudio", "vllm") else provider
        # D06-03: allow() und record_*() teilen sich exakt diesen
        # kanonischen Key des tatsächlichen Ziel-Hops.
        eff_model = (hop_gate.get("model") or hop_gate.get("routed_model") or m_try) if hop_gate.get("routed_to_local") else m_try
        target_url, request_headers, client_payload = self._build_request_payload(
            request.messages, eff_provider, eff_model, request.api_keys, **build_options
        )
        enforce_egress_firewall_for_url(target_url, agent_id=agent_id)
        _, _, ep_zone = sanitize_llm_endpoint(target_url)
        is_local_hop = (
            bool(hop_gate.get("routed_to_local"))
            or ep_zone == "LOCAL_ON_PREM"
            or (eff_provider or "").strip().lower() in ("local", "ollama", "lmstudio", "vllm")
        )
        hop_sid = str(request.flightlog_run_id or f"{sid_prefix}-{agent_id}-{uuid.uuid4().hex[:8]}")
        safe_payload = sanitize_outbound_llm_payload(
            client_payload,
            agent_id=agent_id,
            session_id=hop_sid,
            is_local=is_local_hop,
        )
        return _ProviderHop(
            model=m_try, provider=eff_provider, target_url=target_url,
            headers=request_headers, payload=safe_payload, is_local=is_local_hop,
            session_id=hop_sid, gate=hop_gate,
        )

    async def _post_hop(
        self, client: Any, hop: _ProviderHop, request: _DispatchRequest,
        provider_breaker: Any, breaker_key: str, chain_deadline: float,
    ) -> Any:
        """Sendet einen Hop, verbucht ihn beim Breaker und schreibt den Audit-Eintrag."""
        from backend.llm_egress_guard import audit_dispatch_async

        request_headers, active_trace_id, active_span_id = _inject_hop_trace(hop.headers, "AgentRouter")
        _remaining = chain_deadline - time.monotonic()
        if _remaining <= 0:
            raise TimeoutError("FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten")
        try:
            resp = await client.post(
                hop.target_url, headers=request_headers, json=hop.payload,
                timeout=min(90.0, max(1.0, _remaining)),
            )
        except Exception:
            provider_breaker.record_failure(breaker_key)
            await router_failures._router_provider_backoff()
            raise
        # I3/H4a: Breaker-Event NUR mit validierter Nutzlast —
        # analog core_dispatcher._record_provider_hop. HTTP 200
        # ohne choices/content ist ein Failure, kein Success.
        _hop_outcome, _hop_reason = _record_router_provider_hop(
            provider_breaker, breaker_key, resp.status_code, _response_body_text(resp)
        )
        if _hop_outcome == "neutral":
            logger.debug("[AgentRouter] Provider '%s' antwortete %s (kein Breaker-Event)", request.provider, resp.status_code)
            _mirror_hop_to_trace(hop, request.agent_id, hop.provider, "AgentRouter")
        await audit_dispatch_async(
            agent_id=request.agent_id,
            provider=hop.provider,
            model=hop.model,
            target_endpoint=hop.target_url,
            http_status=resp.status_code,
            data_category=hop.gate["data_category"],
            zero_egress_active=hop.gate["zero_egress_active"],
            trace_id=active_trace_id,
            span_id=active_span_id,
        )
        return resp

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
        provider, model = solo_route(provider, model)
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
        delivered: List[str] = []
        failed = settled = False
        try:
            async for piece in self._stream_chat_completion_unreserved(
                messages, provider, model, api_keys,
                reasoning_level=reasoning_level, agent_id=agent_id,
                role=role, category=category, flightlog_run_id=tid,
            ):
                stream_buf.append(piece)
                if piece.startswith("ERROR: "):
                    failed = True
                else:
                    delivered.append(piece)
                yield piece
            flags = router_failures._detect_chat_silent_failure(tid, "".join(stream_buf))
            if flags:
                yield f"ERROR: [SILENT_FAILURE] status=blocked needs_human=true flags={','.join(flags)}"
                return
            if failed:
                return  # Abrechnung nur des gelieferten Teils, siehe finally.
            try:
                settled = True
                await self._settle_task_budget(reservation, tokens, eur, hop_tid)
            except BudgetExceededError as cap_err:
                yield f"ERROR: [{cap_err}]"
                return
        finally:
            # shield: beim Verbindungsabbruch wird jedes await hier sofort wieder
            # abgebrochen, die Buchung muss trotzdem zu Ende laufen.
            text = "" if settled else "".join(delivered)
            closing = asyncio.ensure_future(self._close_stream_budget(
                reservation, messages, text, model, provider, hop_tid
            ))
            self._closing_budgets.add(closing)
            closing.add_done_callback(self._closing_budgets.discard)
            await asyncio.shield(closing)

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

        provider, candidate_models = _resolve_gate_and_candidates(gate, provider, model)
        request = _DispatchRequest(
            messages, provider, api_keys, agent_id, role, category, flightlog_run_id
        )

        last_err = None
        # D07/S-7.4: 90-s-Kettendeadline auch im Stream-Pfad. Vorher konnte
        # jeder Fallback-Hop erneut 90 s plus Backoff verbrauchen.
        chain_deadline = time.monotonic() + 90.0
        for idx, m_try in enumerate(candidate_models):
            if time.monotonic() >= chain_deadline:
                yield "ERROR: FALLBACK_CHAIN_DEADLINE: 90 s der Provider-Kette überschritten"
                return
            try:
                hop = self._prepare_hop(
                    request, m_try, "router-stream", stream=True, reasoning_level=reasoning_level
                )
            except ZeroEgressBlockedError as ze_err:
                yield f"ERROR: [Zero-Egress Hard-Block] {ze_err}"
                return
            except ValueError as ve:
                yield f"ERROR: {ve}"
                return

            try:
                client = self._get_shared_client()
                from backend.provider_circuit_breaker import (
                    normalize_provider_name,
                    provider_breaker,
                )
                breaker_key = normalize_provider_name(hop.provider)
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
                request_headers, _stream_trace_id, _stream_span_id = _inject_hop_trace(
                    hop.headers, "AgentRouter Stream"
                )
                async with client.stream(
                    "POST", hop.target_url, headers=request_headers, json=hop.payload,
                    timeout=min(90.0, max(1.0, _remaining)),
                ) as response:
                    await audit_dispatch_async(
                        agent_id=agent_id,
                        provider=provider,
                        model=m_try,
                        target_endpoint=hop.target_url,
                        http_status=response.status_code,
                        data_category=hop.gate["data_category"],
                        zero_egress_active=hop.gate["zero_egress_active"],
                        trace_id=_stream_trace_id,
                        span_id=_stream_span_id,
                    )
                    _record_stream_hop_status(
                        hop, agent_id, provider, provider_breaker, breaker_key, response.status_code
                    )
                    if response.status_code != 200:
                        err_body = await response.aread()
                        if response.status_code in (429, 500, 502, 503, 504, 404) and idx < len(candidate_models) - 1:
                            logger.warning(f"[AgentRouter Stream] Model '{m_try}' returned {response.status_code}, falling back to '{candidate_models[idx+1]}'...")
                            await _backoff_within_deadline(
                                chain_deadline, response.status_code, response.headers,
                                "FALLBACK_CHAIN_DEADLINE: Backoff nicht innerhalb der Kette möglich",
                            )
                            continue
                        yield f"ERROR: {provider.capitalize()} Fehler (Status {response.status_code}): {err_body.decode('utf-8', errors='ignore')[:300]}"
                        return
                    async for cleaned in self._relay_stream_body(
                        response, hop, request, provider_breaker, breaker_key, chain_deadline
                    ):
                        yield cleaned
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
                _record_stream_exception(hop.provider or provider)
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

    async def _relay_stream_body(
        self, response: Any, hop: _ProviderHop, request: _DispatchRequest,
        provider_breaker: Any, breaker_key: str, chain_deadline: float,
    ) -> AsyncGenerator[str, None]:
        """Reicht den SSE-Text bereinigt weiter und schließt den Hop mit Receipt ab."""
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
                    piece = _sse_piece(json.loads(data_str), hop.provider)
                    if piece:
                        received_payload_chunks += 1
                        total_chars += len(piece)
                        ready, stream_buf = _split_incomplete_tag(stream_buf + piece)
                        if ready:
                            cleaned = self._finalize_output_guard(ready, hop.session_id, hop.is_local)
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
            cleaned_tail = self._finalize_output_guard(stream_buf, hop.session_id, hop.is_local)
            if cleaned_tail:
                yield cleaned_tail
        _issue_stream_receipt(hop, request.agent_id, request.messages, request.provider, total_chars)
        provider_breaker.record_success(breaker_key)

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
