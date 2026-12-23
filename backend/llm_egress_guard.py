"""
backend/llm_egress_guard.py — Zero-Egress-Gate & SHA-256-Dispatch-Auditor für alle LLM-Aufrufe.

1. Kategorisiert jeden LLM-Call (Finanzen, Verträge, CRM, HR, DSGVO, Allgemein).
2. Erzwingt vor dem ersten Netzwerk-Byte: `zero_egress_strict` blockt jeden Cloud-Host
   (`EXTERNAL_CLOUD`) und Cloud-Modelle über `omniroute`; `sensitive_local_routing` schickt
   sensible Kategorien zwingend on-premise und wirft bei Offline-Modell `ZeroEgressBlockedError`.
3. Schreibt für jeden Call (auch geblockte Versuche) einen SHA-256-Block (`category="llm_dispatch"`)
   mit `provider`, `model`, `target_endpoint`, `target_host`, `egress_zone`, `http_status`.
4. Prüft live die Worker-Netzwerk-Isolation (`archon-worker-zero-egress_net`, `Internal: true`).
"""

from __future__ import annotations

import asyncio
import json
import logging
import subprocess
import threading
import time
from typing import Any, Dict, List, NamedTuple, Optional, Tuple
from urllib.parse import urlsplit

logger = logging.getLogger(__name__)

from backend.runtime_hooks import LazyModuleProxy, make_lazy_callable, resolve_hook  # noqa: E402

chained_audit_log: Any = LazyModuleProxy("backend.audit_log", "chained_audit_log")
sanitize_llm_endpoint = make_lazy_callable("backend.audit_log", "sanitize_llm_endpoint")
check_local_llm_status = make_lazy_callable("backend.privacy_router", "check_local_llm_status")
get_privacy_config = make_lazy_callable("backend.privacy_router", "get_privacy_config")
is_sensitive_category = make_lazy_callable("backend.privacy_router", "is_sensitive_category")
route_sensitive_payload = make_lazy_callable("backend.privacy_router", "route_sensitive_payload")
verify_zero_egress_config = make_lazy_callable("backend.privacy_router", "verify_zero_egress_config")

ZERO_EGRESS_WORKER_NET = "archon-worker-zero-egress_net"

# Zuordnung von Spezialisten-IDs und Rollenbezeichnungen zu sensiblen Datenkategorien
_SENSITIVE_AGENT_CATEGORY_MAP = {
    "finance": (
        "finance", "finanzen", "buchhaltung", "accounting", "bi_controller",
        "tax_holding_advisor", "dunning", "mahnwesen", "receipt", "beleg",
        "realestate_dcf_calculator", "pricing", "invoice", "rechnung", "erp",
    ),
    "contracts": (
        "commercial_jurist_contracts", "contract", "vertrag", "verträge",
        "legal", "rechtsanwalt", "jurist", "nda", "baugb", "ip_licensing",
    ),
    "crm": (
        "crm", "sales_closer", "customer_success", "b2b_outreach",
        "lead", "kunde", "debitoren", "kontakt",
    ),
    "hr": (
        "hr_recruiter", "labor_law_hr_governance", "personalakte",
        "recruiting", "bewerber", "chro", "mitarbeiter",
    ),
    "gdpr": (
        "compliance_gdpr_auditor", "gdpr", "dsgvo", "datenschutz",
    ),
}

# 04-03: bekannte Cloud-Provider (Zusatzbeweis; Freigabelogik = _is_cloud_provider).
_CLOUD_PROVIDERS = frozenset({
    "openrouter", "openai", "anthropic", "nvidia", "groq", "together",
    "fireworks", "mistral", "cohere", "perplexity", "xai", "grok", "deepseek",
    "bedrock", "vertex", "azure", "google", "gemini",
})

# 04-03 / Block 3A: Allowlist rein lokaler Provider — alles andere gilt als Cloud (Fail-Closed).
_LOCAL_PROVIDERS = frozenset({
    "ollama", "local", "lmstudio", "vllm", "llamacpp", "llama.cpp", "omniroute_local",
    "llama_cpp", "lm-studio", "lm_studio", "llama-cpp",  # Schreibvarianten
    "bitnet", "bitnet.cpp", "bitnet_cpp", "magnitude", "bonsai",  # Lokale 1-Bit / MoE-Tiers
})


class ZeroEgressBlockedError(RuntimeError):
    """Wird geworfen, wenn der Privacy-Router oder Zero-Egress einen ausgehenden LLM-Call hart blockiert."""

    def __init__(self, message: str, *, audit_event: Optional[Dict[str, Any]] = None, error_code: str = "ZERO_EGRESS_BLOCKED"):
        super().__init__(message)
        self.error_code = error_code
        self.audit_event = audit_event or {}


class AuditDispatchError(RuntimeError):
    """D05-M1: Audit-Schreibfehler beim Dispatch-Proof — hart fail-closed.

    Erbt bewusst von ``RuntimeError``, damit bestehende Fail-Closed-Pfade, die
    bereits ``RuntimeError`` erwarten, unverändert greifen. Wird ausschließlich
    von ``audit_dispatch_sync`` geworfen und darf NIE nur geloggt werden.
    """


class PromptProvenance(NamedTuple):
    """Strukturierte Prompt-Provenienz fuer signierte Block-Proofs (F10a/D12)."""

    version: Optional[str]
    canary: Optional[str]
    verified: bool
    error: Optional[str] = None


def _proof_prompt_versions(agent_id: str = "") -> PromptProvenance:
    """Prompt-/Canary-Version des aktiven Prompts fuer den signierten Block-Proof (d05 F-04 / F10a).

    Erfindet niemals eine statische Version (`v1-static`), wenn kein aktiver
    Registry-Eintrag vorliegt oder die Registry fehlschlaegt.
    """
    try:
        for v in resolve_hook("backend.prompt_registry", "prompt_registry").list_versions(agent_id or "default"):
            if v.get("is_active"):
                pv = str(v.get("version") or v.get("version_num") or "").strip()
                if not pv:
                    continue
                cv_raw = v.get("canary")
                if cv_raw is None:
                    cv_raw = v.get("canary_version")
                if cv_raw is None:
                    cv_raw = v.get("canary_percentage")
                if cv_raw is None or str(cv_raw).strip() in ("", "0"):
                    cv = "stable"
                else:
                    cv = str(cv_raw).strip()
                return PromptProvenance(version=pv, canary=cv, verified=True, error=None)
    except Exception as exc:
        logger.warning("[EgressGuard] Prompt-Registry nicht lesbar (unverified proof): %s", exc)
        return PromptProvenance(
            version=None, canary=None, verified=False, error=f"{type(exc).__name__}: {exc}"
        )
    return PromptProvenance(version=None, canary=None, verified=False, error="no_active_prompt_version")


def _record_blocked_proof(
    *,
    alog: Any,
    agent_id: str,
    provider: str,
    model: str,
    target_endpoint: str,
    action: str,
    error_code: str,
    reason: str,
    extra: Optional[Dict[str, Any]] = None,
    data_category: str = "egress_firewall",
    intended_url: str = "",
) -> Dict[str, Any]:
    """Schreibt einen lueckenlosen, signierten Proof fuer einen geblockten Dispatch.

    d05 F-02: auch Fail-Closed-Blockpfade ohne Netzwerk-Byte brauchen einen
    Beweis. d05 F-05: ein Schreibfehler wird nie verschluckt (ERROR + Eskalation).
    F10a: keine erfundene `v1-static`-Provenienz im signierten Payload.
    """
    # M3/HIGH: mehrere Bestandsaufrufer (tabu in dieser Welle) liefern
    # markerhafte Endpunkte wie "(outbound-payload)" oder
    # "egress-firewall://proof.local". Der signierte Proof darf das NICHT
    # übernehmen: echtes Ziel aus extra, Aufrufer-Parameter oder der
    # konfigurierten lokalen Route. Ohne jedes reale Ziel -> harter Fehler.
    _is_synthetic_egress_endpoint = resolve_hook("backend.audit_log", "_is_synthetic_egress_endpoint")

    real_intended = str(intended_url or "").strip()
    if _is_synthetic_egress_endpoint(target_endpoint) or (
        real_intended and _is_synthetic_egress_endpoint(real_intended)
    ):
        for key in ("intended_url", "target_url", "url", "endpoint"):
            candidate = str((extra or {}).get(key) or "").strip()
            if candidate and not _is_synthetic_egress_endpoint(candidate):
                real_intended = candidate
                break
        if not real_intended or _is_synthetic_egress_endpoint(real_intended):
            try:
                base = str(get_privacy_config().get("local_llm_url") or "").rstrip("/")
                if base and not _is_synthetic_egress_endpoint(base):
                    real_intended = (
                        base if base.endswith("/chat/completions") else f"{base}/chat/completions"
                    )
            except Exception as exc:
                logger.error("[EgressGuard] Echtes Ziel nicht bestimmbar: %s", exc)
        if not real_intended or _is_synthetic_egress_endpoint(real_intended):
            raise RuntimeError(
                "audit_write_failed: kein realer Ziel-Endpunkt für Block-Proof "
                f"({action}) — synthetische Marker sind kein Nachweis."
            )
        target_endpoint = real_intended

    prov = _proof_prompt_versions(agent_id)
    effective_prompt_info: Dict[str, Any] = {
        "version": prov.version,
        "canary": prov.canary,
        "verified": prov.verified,
        "agent_id": agent_id,
    }
    if prov.error:
        effective_prompt_info["error"] = prov.error
    proof_extra: Dict[str, Any] = {
        "error_code": error_code,
        "reason": str(reason),
        "prompt_provenance_verified": prov.verified,
        "effective_prompt_info": effective_prompt_info,
    }
    if extra:
        proof_extra.update(extra)
    pv_arg = prov.version if prov.verified and prov.version else "unverified"
    cv_arg = prov.canary if prov.verified and prov.canary else "unverified"
    # M3/HIGH: kein synthetischer Endpunkt im signierten Nachweis. Der echte
    # Ziel-Endpunkt kommt aus dem Aufrufer; audit_log.record_llm_dispatch()
    # lehnt Marker wie "egress-firewall://*" ohne echte URL hart ab.
    clean_ep = str(target_endpoint or "").strip()
    try:
        return alog.record_llm_dispatch(
            agent_id=agent_id or "system",
            provider=provider or "egress-firewall",
            model=model or "egress-proof",
            target_endpoint=clean_ep,
            action=action,
            data_category=data_category,
            http_status=0,
            zero_egress_active=True,
            prompt_version=pv_arg,
            canary_version=cv_arg,
            extra=proof_extra,
            blocked_proof=True,
            intended_url=str(intended_url or target_endpoint or ""),
        )
    except Exception as exc:
        logger.error("[EgressGuard] Audit-Proof %s nicht schreibbar: %s", action, exc)
        raise RuntimeError(f"audit_write_failed: {action} ({type(exc).__name__})") from exc


def infer_data_category(
    agent_id: str = "",
    role: str = "",
    explicit_category: str = "",
) -> str:
    haystack = f"{agent_id} {role}".lower()
    inferred = "general"
    for cat, markers in _SENSITIVE_AGENT_CATEGORY_MAP.items():
        if any(m in haystack for m in markers):
            inferred = cat
            break
    want = str(explicit_category or "").strip().lower()
    if not want:
        return inferred
    # KRITISCH (Audit 23.11.2026): explicit_category darf die serverseitige
    # Klassifikation NIE abschwächen. Eine sensibel klassifizierte Rolle bleibt
    # sensibel, egal was der Client behauptet.
    if want in _SENSITIVE_AGENT_CATEGORY_MAP or want == "confidential":
        return want
    if inferred in _SENSITIVE_AGENT_CATEGORY_MAP:
        return inferred
    return want


def _is_local_provider(provider: str) -> bool:
    """04-03: Nur die explizite Allowlist _LOCAL_PROVIDERS gilt als lokal."""
    return (provider or "").strip().lower() in _LOCAL_PROVIDERS


def _is_cloud_provider(provider: str) -> bool:
    """04-03: Default-Cloud — alles, was nicht explizit lokal ist, ist Cloud."""
    return not _is_local_provider(provider)


def _is_local_model_name(model: str) -> bool:
    m = (model or "").lower().strip()
    if m.startswith(("ollama/", "local/", "vllm/", "lmstudio/", "bitnet/", "magnitude/", "bonsai/")):
        return True
    # Cloud-Präfixe ausschließen
    if any(m.startswith(pfx) for pfx in ("openai/", "anthropic/", "google/", "deepseek/", "openrouter/", "mistralai/", "meta-llama/", "auto/", "strict-free-tier")):
        return False
    # 04-03: ein unbekannter Modellname ist NICHT automatisch lokal (Fail-Closed);
    # lokal erlauben nur Allowlist-Namen oder ./model.gguf (llamacpp-Dateipfad).
    return (
        m in ("llama3.2", "llama3.1", "llama3", "qwen2.5", "qwen3", "phi3", "gemma2", "bitnet-b1.58", "bonsai-2")
        or m.endswith(".gguf")
    )


def is_free_tier_target(provider: str, model: str) -> bool:
    """Erkennt externe Free-Tier- / Promo-Cloud-Routen (z. B. :free, free-forever, strict-free-tier)."""
    if _is_local_provider(provider):
        return False
    m = (model or "").strip().lower()
    p = (provider or "").strip().lower()
    return (
        m.endswith(":free")
        or "free-forever" in m
        or m.startswith("strict-free-tier")
        or p in ("free_tier", "omniroute_free")
    )


def enforce_free_tier_sandbox(
    *,
    provider: str,
    model: str,
    data_category: str,
    agent_id: str = "",
    intended_url: str = "",
    cfg: Optional[Dict[str, Any]] = None,
    audit_logger: Any = None,
) -> None:
    """Block 3A: Harte Free-Tier-Sandbox.

    Externe Gratis-Modelle (`:free`, `omniroute/free-forever`, Promo-Endpoints)
    dürfen NIEMALS sensible oder interne Datenkategorien verarbeiten — unabhängig
    von `sensitive_local_routing` oder Provider-Failover.
    """
    if not is_free_tier_target(provider, model):
        return
    if not is_sensitive_category(data_category, cfg):
        return
    reason = (
        f"Free-Tier-Sandbox blockiert externen Gratis-Endpunkt ({provider}/{model}) "
        f"für sensible Datenkategorie '{data_category}'."
    )
    alog = audit_logger or chained_audit_log
    proof = _record_blocked_proof(
        alog=alog,
        agent_id=agent_id or "system",
        provider=provider,
        model=model,
        target_endpoint=intended_url or f"https://free-tier-sandbox.blocked/{provider}",
        action="blocked_free_tier_sandbox",
        data_category=data_category,
        error_code="FREE_TIER_SANDBOX_VIOLATION",
        reason=reason,
    )
    raise ZeroEgressBlockedError(reason, audit_event=proof, error_code="FREE_TIER_SANDBOX_VIOLATION")


def _is_zero_egress_violation(provider: str, model: str, intended_url: str) -> bool:
    """04-03: Fail-Closed — True heißt blockieren.

    Cloud gilt bei unbekanntem (nicht lokal gelistetem) Provider, bei lokalem
    Provider ohne Ziel-URL mit Cloud-Modellnamen, und bei nicht-On-Premise-Zone.
    """
    prov = (provider or "").strip().lower()
    if prov in _CLOUD_PROVIDERS or not _is_local_provider(prov):
        return True
    if not intended_url:
        # Lokaler Provider ohne Ziel-URL: der Modellname entscheidet (kein Cloud-Name).
        return not _is_local_model_name(model)
    return sanitize_llm_endpoint(intended_url)[2] not in ("LOCAL_ON_PREM", "INTERNAL_GATEWAY")


def _targets_eu_fallback(route_decision: Dict[str, Any], provider: str, intended_url: str) -> bool:
    """Geht der Aufruf bereits an genau den freigegebenen EU-Anbieter?

    Die Aufrufer uebernehmen ein umgeleitetes Ziel nur bei ``routed_to_local``.
    Eine Freigabe fuer ein ANDERES Ziel liesse den Aufruf also zum urspruenglichen
    Anbieter durch, deshalb zaehlt hier das tatsaechliche Ziel.
    """
    allowed = urlsplit(str(route_decision.get("base_url") or ""))
    target = urlsplit(str(intended_url or ""))
    return (
        str(provider or "").strip().lower() == str(route_decision.get("provider") or "").strip().lower()
        and target.scheme == "https"
        and bool(target.hostname)
        and target.hostname == allowed.hostname
        and target.port in (None, 443)
    )


def _gate_eu_fallback(
    route_decision: Dict[str, Any],
    *,
    agent_id: str,
    provider: str,
    model: str,
    category: str,
    intended_url: str,
    alog: Any,
) -> Dict[str, Any]:
    """Lokales Modell offline: nur der freigegebene EU-Anbieter darf ran."""
    if _targets_eu_fallback(route_decision, provider, intended_url):
        return {
            "allowed": True,
            "routed_to_local": False,
            "provider": provider,
            "model": model,
            "target_url": intended_url,
            "data_category": category,
            "zero_egress_active": True,
        }
    reason = (
        f"Lokales Modell offline: Kategorie '{category}' darf nur an den freigegebenen "
        f"EU-Anbieter '{route_decision.get('provider')}', angefragt war '{provider or 'unbekannt'}'."
    )
    ev = _record_blocked_proof(
        alog=alog,
        agent_id=agent_id or "system",
        provider=provider or "egress-policy",
        model=model or "egress-policy",
        target_endpoint=sanitize_llm_endpoint(intended_url)[0] if intended_url else "egress-firewall://no-target",
        action="llm_dispatch_blocked_eu_fallback_target",
        error_code="EU_FALLBACK_TARGET_MISMATCH",
        reason=reason,
        data_category=category,
    )
    raise ZeroEgressBlockedError(reason, audit_event=ev, error_code="EU_FALLBACK_TARGET_MISMATCH")


def evaluate_and_gate_llm_dispatch(
    *,
    agent_id: str,
    provider: str,
    model: str,
    messages: Optional[List[Dict[str, Any]]] = None,
    role: str = "",
    explicit_category: str = "",
    intended_url: str = "",
    audit_logger: Any = None,
) -> Dict[str, Any]:
    """
    Zentrales Pre-Flight-Gate vor jedem LLM-Aufruf:
    - Gibt bei Freigabe bzw. lokalem Rerouting zurück:
      `{"allowed": True, "routed_to_local": bool, "provider": str, "model": str, "target_url": str, "data_category": str, "zero_egress_active": bool}`
    - Wirft bei Verstoß oder Offline-Lokalmodell sofort `ZeroEgressBlockedError` und schreibt
      den Block-Beweis unveränderbar in die SHA-256-Hashkette!
    """
    alog = audit_logger or chained_audit_log
    cfg = get_privacy_config()
    zero_strict = bool(cfg.get("zero_egress_strict", False))
    sens_routing = bool(cfg.get("sensitive_local_routing", False))
    category = infer_data_category(agent_id=agent_id, role=role, explicit_category=explicit_category)
    sens = is_sensitive_category(category, cfg)
    zero_active = zero_strict or (sens_routing and sens)

    route_decision = route_sensitive_payload(
        category=category,
        messages=messages or [],
        default_provider=provider,
        default_model=model,
    )

    if route_decision.get("blocked"):
        blocked_ep = intended_url or str(cfg.get("local_llm_url", "http://127.0.0.1:11434/v1")) + "/chat/completions"
        ev = _record_blocked_proof(
            alog=alog,
            agent_id=agent_id or "system",
            provider=provider or "local",
            model=model or str(cfg.get("local_llm_model", "llama3.2")),
            target_endpoint=blocked_ep,
            action="llm_dispatch_blocked_local_offline",
            error_code=route_decision.get("error_code", "LOCAL_LLM_OFFLINE_HARD_BLOCK"),
            reason=str(route_decision.get("reason") or "Lokales Modell ist offline."),
            data_category=category,
        )
        raise ZeroEgressBlockedError(
            route_decision.get("reason") or "Zero-Egress Hard-Block: Lokales Modell ist offline.",
            audit_event=ev,
            error_code=route_decision.get("error_code", "LOCAL_LLM_OFFLINE_HARD_BLOCK"),
        )

    if route_decision.get("routed") and route_decision.get("provider") != "local":
        return _gate_eu_fallback(
            route_decision, agent_id=agent_id, provider=provider, model=model,
            category=category, intended_url=intended_url, alog=alog,
        )

    if route_decision.get("routed"):
        base_url = str(route_decision.get("base_url") or cfg.get("local_llm_url", "http://127.0.0.1:11434/v1")).rstrip("/")
        local_ep = base_url if base_url.endswith("/chat/completions") else f"{base_url}/chat/completions"
        _, _, zone = sanitize_llm_endpoint(local_ep)
        if zero_strict and zone != "LOCAL_ON_PREM":
            ev = _record_blocked_proof(
                alog=alog,
                agent_id=agent_id or "system",
                provider=str(route_decision.get("provider") or provider),
                model=str(route_decision.get("model") or model),
                target_endpoint=local_ep,
                action="llm_dispatch_blocked_egress_zone",
                error_code="STRICT_ZERO_EGRESS_EXTERNAL_FORBIDDEN",
                reason="Strict Zero-Egress verbietet jeden Nicht-On-Premise-Endpunkt.",
                data_category=category,
            )
            raise ZeroEgressBlockedError(
                f"Strict Zero-Egress: Ziel '{local_ep}' liegt außerhalb von LOCAL_ON_PREM ({zone}).",
                audit_event=ev,
                error_code="STRICT_ZERO_EGRESS_EXTERNAL_FORBIDDEN",
            )
        return {
            "allowed": True,
            "routed_to_local": route_decision.get("provider") == "local",
            "provider": str(route_decision.get("provider") or "local"),
            "model": str(route_decision.get("model") or model),
            "target_url": local_ep,
            "data_category": category,
            "zero_egress_active": True,
        }

    # 04-03: Sicherheitsnetz — bei aktivem Zero-Egress gilt EINE Default-Deny-Regel:
    # alles, was nicht explizit lokal (Allowlist) und nicht Loopback/On-Prem ist,
    # wird als Cloud geblockt (auch leerer intended_url und "new_cloud_2027").
    if zero_active and _is_zero_egress_violation(provider, model, intended_url):
        no_target = not intended_url
        clean_ep = "egress-firewall://no-target" if no_target else sanitize_llm_endpoint(intended_url)[0]
        ev = _record_blocked_proof(
            alog=audit_logger or chained_audit_log,
            agent_id=agent_id or "system",
            provider=provider or "egress-policy",
            model=model or "egress-policy",
            target_endpoint=clean_ep,
            action="llm_dispatch_blocked_egress_policy",
            error_code="ZERO_EGRESS_CLOUD_ENDPOINT_BLOCKED",
            reason=(
                "Cloud-Provider ohne Ziel-URL durch Zero-Egress-Policy unterbunden (Fail-Closed)."
                if no_target else "Direkter Cloud-Aufruf durch Zero-Egress-Policy unterbunden."
            ),
            data_category=category,
        )
        raise ZeroEgressBlockedError(
            (
                f"Zero-Egress Policy blockiert Cloud-Provider '{provider}' ohne Ziel-URL (Modell: {model})."
                if no_target else
                f"Zero-Egress Policy blockiert externen Aufruf an '{clean_ep}' (Provider: {provider}, Modell: {model})."
            ),
            audit_event=ev,
            error_code="ZERO_EGRESS_CLOUD_ENDPOINT_BLOCKED",
        )

    # Block 3A: Harte Free-Tier-Sandbox — externe :free / free-forever Modelle
    # dürfen niemals sensible Datenkategorien verarbeiten.
    enforce_free_tier_sandbox(
        provider=provider,
        model=model,
        data_category=category,
        agent_id=agent_id,
        intended_url=intended_url,
        cfg=cfg,
        audit_logger=alog,
    )

    return {
        "allowed": True,
        "routed_to_local": False,
        "provider": provider,
        "model": model,
        "target_url": intended_url,
        "data_category": category,
        "zero_egress_active": zero_active,
    }


def log_completed_llm_dispatch(
    *,
    agent_id: str,
    provider: str,
    model: str,
    target_endpoint: str,
    http_status: int = 200,
    data_category: str = "general",
    zero_egress_active: bool = False,
    task_id: str = "",
    trace_id: str = "",
    span_id: str = "",
    extra: Optional[Dict[str, Any]] = None,
    audit_logger: Any = None,
) -> Dict[str, Any]:
    """Schreibt den Nachweis eines real ausgeführten LLM-Calls in die SHA-256-Hashkette."""
    alog = audit_logger or chained_audit_log
    resolved_tid = (trace_id or "").strip()
    if not resolved_tid:
        try:
            from backend.trace_context import current_trace_id
            resolved_tid = current_trace_id()
        except Exception:
            resolved_tid = ""
    # D16-M3: der Hop-Span muss explizit mitgehen, sonst korreliert der Audit
    # den Eltern- statt den tatsaechlich ausgeführten LLM-Span.
    resolved_sid = (span_id or "").strip()
    if not resolved_sid:
        try:
            from backend.trace_context import current_span_id
            resolved_sid = current_span_id()
        except Exception:
            resolved_sid = ""
    merged_extra: Dict[str, Any] = dict(extra) if isinstance(extra, dict) else {}
    if task_id:
        merged_extra["task_id"] = task_id
    return alog.record_llm_dispatch(
        agent_id=agent_id or "system",
        provider=provider or "unspecified-provider",
        model=model or "unspecified-model",
        target_endpoint=target_endpoint,
        action="llm_call_dispatched" if 200 <= int(http_status) < 400 else "llm_call_http_error",
        data_category=data_category,
        http_status=int(http_status),
        zero_egress_active=zero_egress_active,
        trace_id=resolved_tid,
        span_id=resolved_sid,
        extra=merged_extra,
    )


def audit_dispatch_sync(
    *,
    provider: str,
    model: str,
    target_endpoint: str,
    agent_id: str = "system",
    http_status: int = 200,
    data_category: str = "general",
    zero_egress_active: bool = False,
    completed: bool = True,
    error_code: str = "",
    reason: str = "",
    task_id: str = "",
    trace_id: str = "",
    span_id: str = "",
    extra: Optional[Dict[str, Any]] = None,
    audit_logger: Any = None,
) -> Dict[str, Any]:
    """Zentraler, hart fail-closed ``llm_dispatch``-Proof für JEDEN echten Call.

    D05-H1: Jeder Erfolgspfad ruft diesen Helper direkt nach der HTTP-Response.
    Die Pflichtfelder ``provider``, ``model``, ``target_endpoint``/``target_host``,
    ``egress_zone`` und ``data_category`` landen atomar im signierten Ledger
    (Host/Zone deterministisch aus dem Endpunkt abgeleitet).

    D05-M1: Ein Audit-Schreibfehler wird nie verschluckt, sondern als
    ``AuditDispatchError`` (RuntimeError) eskaliert.

    ``completed=True`` (HTTP 2xx/3xx + verwertbarer Body) → ``llm_call_dispatched``.
    ``completed=False`` (HTTP-Fehler, Transportfehler, leerer Body) → signierter
    Block-Proof mit ``error_code``. Damit bleibt auch ein fehlgeschlagener
    Dispatch im GoBD-Nachweis („ausgeführt und blockiert").
    """
    alog = audit_logger or chained_audit_log
    clean_ep, target_host, egress_zone = sanitize_llm_endpoint(target_endpoint)
    proof_extra: Dict[str, Any] = {
        "target_host": target_host,
        "egress_zone": egress_zone,
        "provider": provider,
        "model": model,
        "data_category": data_category,
        "http_status_observed": int(http_status or 0),
    }
    if extra:
        proof_extra.update(extra)
    # D16/B3+C1: der echt gesendete Dispatch-Span traegt eine eigene Kind-ID.
    # Ohne expliziten `span_id` wuerde der Audit faelschlich den Eltern-Span
    # (current_span_id()) statt der im traceparent gesendeten Kind-ID signieren.
    resolved_span_id = str(span_id or "").strip()
    if resolved_span_id:
        proof_extra.setdefault("span_id", resolved_span_id)
    status = int(http_status or 0)
    try:
        if completed and 200 <= status < 400:
            return log_completed_llm_dispatch(
                agent_id=agent_id,
                provider=provider,
                model=model,
                target_endpoint=clean_ep,
                http_status=status,
                data_category=data_category,
                zero_egress_active=zero_egress_active,
                task_id=task_id,
                trace_id=trace_id,
                span_id=resolved_span_id,
                extra=proof_extra,
                audit_logger=alog,
            )
        code = (error_code or "").strip() or (
            "LLM_EMPTY_RESPONSE" if 200 <= status < 400 else f"LLM_HTTP_{status}"
        )
        detail = (reason or "").strip() or (
            f"LLM-Dispatch ohne verwertbare Antwort (http={status})."
        )
        return _record_blocked_proof(
            alog=alog,
            agent_id=agent_id or "system",
            provider=provider or "unspecified-provider",
            model=model or "unspecified-model",
            target_endpoint=clean_ep,
            action=(
                "llm_dispatch_empty_response" if 200 <= status < 400
                else "llm_dispatch_failed"
            ),
            error_code=code,
            reason=detail,
            extra=proof_extra,
            data_category=data_category,
        )
    except AuditDispatchError:
        raise
    except Exception as exc:
        logger.error(
            "[EgressGuard] Audit-Dispatch-Proof nicht schreibbar (%s/%s): %s",
            provider, clean_ep, exc,
        )
        raise AuditDispatchError(
            f"audit_write_failed: llm_dispatch ({provider}, {type(exc).__name__})"
        ) from exc


# D08/HIGH: synchrone SQLite-Schreibtransaktionen (BEGIN IMMEDIATE, timeout=30)
# duerfen nicht direkt im Event-Loop laufen. Ein eigener Lock erhaelt die
# Reihenfolge der HMAC-Hashkette (threading.Lock, kein Coroutine-Replay).
_AUDIT_DISPATCH_LOCK = threading.Lock()


async def audit_dispatch_async(**kwargs: Any) -> Dict[str, Any]:
    """Async Variante von `audit_dispatch_sync` fuer alle async Caller.

    D05-M1: delegated the audit write to the zentralen Helper, damit auch
    asynchrone Pfade bei Auditfehlern hart eskalieren (RuntimeError).
    """
    def _write() -> Dict[str, Any]:
        with _AUDIT_DISPATCH_LOCK:
            return audit_dispatch_sync(**kwargs)
    return await asyncio.to_thread(_write)


def inspect_worker_network_isolation(network_name: str = ZERO_EGRESS_WORKER_NET) -> Dict[str, Any]:
    """
    Prüft über die Docker-Engine, ob das Worker-Netzwerk mit `Internal: true`
    (keine Internet-Route / kein NAT-Masquerading) existiert und aktiv erzwungen wird.
    """
    try:
        from utils.docker_client import docker_cli_host_args
        cmd = ["docker", *docker_cli_host_args(), "network", "inspect", network_name]
    except Exception:
        cmd = ["docker", "network", "inspect", network_name]

    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
        if proc.returncode != 0:
            from backend.docker_network_probe import inspect_network_via_list
            return inspect_network_via_list(network_name) or {
                "network_name": network_name,
                "exists": False,
                "internal_no_internet_route": False,
                "driver": None,
                "error": (proc.stderr or "Netzwerk nicht gefunden").strip(),
            }
        info_list = json.loads(proc.stdout)
        info = info_list[0] if info_list else {}
        is_internal = bool(info.get("Internal", False))
        opts = info.get("Options") or {}
        containers = list((info.get("Containers") or {}).keys())
        return {
            "network_name": info.get("Name", network_name),
            "network_id": str(info.get("Id", ""))[:12],
            "exists": True,
            "internal_no_internet_route": is_internal,
            "driver": info.get("Driver", "bridge"),
            "attached_containers_count": len(containers),
            "options": opts,
        }
    except Exception as exc:
        return {
            "network_name": network_name,
            "exists": False,
            "internal_no_internet_route": False,
            "driver": None,
            "error": str(exc),
        }


def ensure_worker_zero_egress_network(network_name: str = ZERO_EGRESS_WORKER_NET) -> Dict[str, Any]:
    """Legt das isolierte Worker-Docker-Netzwerk (`--internal`, ohne Internet-Route) idempotent an."""
    status = inspect_worker_network_isolation(network_name)
    if status.get("exists"):
        if not status.get("internal_no_internet_route"):
            raise RuntimeError(
                f"worker_zero_egress_network_not_internal: {network_name} ({status})"
            )
        return status
    try:
        from utils.docker_client import docker_cli_host_args
        cmd = ["docker", *docker_cli_host_args(), "network", "create", "--internal", network_name]
    except Exception:
        cmd = ["docker", "network", "create", "--internal", network_name]
    try:
        subprocess.run(cmd, capture_output=True, text=True, timeout=10)
    except Exception as _exc:
        logger.debug("[llm_egress_guard] Ignorierte Ausnahme (Z.316): %s", _exc)
    status = inspect_worker_network_isolation(network_name)
    # D10-M8: fehlendes oder nicht-internes Netz ist KEIN „erfolgreicher Hook" —
    # der Startup-Hook bekommt einen harten Fehler und /readyz wird 503.
    if not status.get("exists") or not status.get("internal_no_internet_route"):
        raise RuntimeError(
            f"worker_zero_egress_network_unavailable: {network_name} ({status})"
        )
    return status


def audit_zero_egress_posture(
    audit_logger: Any = None, company_id: Optional[str] = None
) -> Dict[str, Any]:
    """
    Gesamt-Prüfbericht der Zero-Egress-Konfiguration (für Governance-API, UI & Prüfer):
    1. Privacy-Router-Konfiguration (`zero_egress_strict`, `sensitive_local_routing`, `hard_block_on_local_offline`, `fallback_to_eu=False`)
    2. Lokales On-Premise-Modell Status
    3. Docker-Worker-Netzwerk-Isolation (`Internal: true` = keine Internet-Route)
    4. SHA-256-Hashketten-Beweis über alle bisherigen `llm_dispatch`-Einträge
    """
    alog = audit_logger or chained_audit_log
    cfg = get_privacy_config()
    local_llm = check_local_llm_status(force=False)
    worker_net = inspect_worker_network_isolation(cfg.get("worker_isolation_network", ZERO_EGRESS_WORKER_NET))
    sandbox_net = inspect_worker_network_isolation("archon-sandbox_net")
    chain = alog.verify_integrity()
    # M3/HIGH: der Governance-Audit darf niemals mandantenübergreifende
    # Dispatches ausgeben. company_id kommt aus dem aktiven Request-Kontext.
    active_tenant = str(company_id or "").strip() or None
    recent_dispatches = alog.list_llm_dispatches(limit=20, company_id=active_tenant)

    zone_counts = {"LOCAL_ON_PREM": 0, "INTERNAL_GATEWAY": 0, "EXTERNAL_CLOUD": 0, "BLOCKED": 0}
    for d in recent_dispatches:
        act = str(d.get("action") or "")
        z = str(d.get("egress_zone") or "")
        if "blocked" in act:
            zone_counts["BLOCKED"] += 1
        elif z in zone_counts:
            zone_counts[z] += 1

    # P1: Eine "gueltige" Kette ohne HMAC-Key darf nicht als verifiziert gelten.
    no_cloud_leak_ready = (
        bool(cfg.get("hard_block_on_local_offline", True))
        and not bool(cfg.get("fallback_to_eu", False))
        and bool(chain.get("valid", False))
        and bool(chain.get("hmac_active", False))
    )
    cfg_check = verify_zero_egress_config(cfg)

    return {
        "zero_egress_strict": bool(cfg.get("zero_egress_strict", False)),
        "sensitive_local_routing": bool(cfg.get("sensitive_local_routing", False)),
        "hard_block_on_local_offline": bool(cfg.get("hard_block_on_local_offline", True)),
        "fallback_to_eu": bool(cfg.get("fallback_to_eu", False)),
        "sensitive_categories": cfg.get("sensitive_categories", []),
        "config_verification": cfg_check,
        "local_llm_status": local_llm,
        "docker_worker_network": worker_net,
        "docker_sandbox_network": sandbox_net,
        "audit_chain": {
            "valid": chain.get("valid", False),
            "hmac_active": chain.get("hmac_active", False),
            "hmac_blocks": chain.get("hmac_blocks", 0),
            "total_records": chain.get("total_records", 0),
            "llm_dispatch_records": chain.get("llm_dispatch_records", 0),
            "latest_hash": chain.get("latest_hash", ""),
        },
        "scope": {"company_id": active_tenant or "", "filtered": bool(active_tenant)},
        "recent_dispatch_zone_summary": zone_counts,
        "recent_dispatches": recent_dispatches[:10],
        "fail_closed_verified": no_cloud_leak_ready and bool(cfg_check.get("zero_egress_verified", False)),
    }


_INTERNAL_EGRESS_HOSTS = frozenset({
    "localhost", "127.0.0.1", "::1", "[::1]",
    "omniroute", "ollama", "hermes", "hermes-agent", "hermes-dashboard",
    "odysseus", "openclaw", "host.docker.internal", "vllm", "lmstudio",
})


def enforce_egress_firewall_for_url(
    url: str,
    *,
    agent_id: str = "agent-worker",
    audit_logger: Any = None,
) -> Dict[str, Any]:
    """
    Prüft ausgehende LLM-Endpunkte gegen `egress_firewall.check_url(...)`.
    Interne Docker-Service-Namen und LOCAL_ON_PREM-Hosts bleiben zulässig;
    unautorisierte externe Cloud-Hosts lösen `ZeroEgressBlockedError` aus.
    """
    if not url or not str(url).strip():
        alog = audit_logger or chained_audit_log
        ev = _record_blocked_proof(
            alog=alog,
            agent_id=agent_id or "system",
            provider="egress-firewall",
            model="egress-firewall",
            target_endpoint="egress-firewall://empty",
            action="llm_dispatch_blocked_empty_url",
            error_code="EGRESS_EMPTY_URL_BLOCKED",
            reason="Leere Ziel-URL durch Fail-Closed Egress-Guard blockiert.",
        )
        raise ZeroEgressBlockedError(
            "Leere Ziel-URL für ausgehenden LLM-Aufruf blockiert (Fail-Closed).",
            audit_event=ev,
            error_code="EGRESS_EMPTY_URL_BLOCKED",
        )

    clean_ep, host, zone = sanitize_llm_endpoint(url)
    host_low = (host or "").strip().lower()
    # IPv6-sicher extrahieren: [fe80::254]:8080, bare fe80::254 und IPv4:port
    if host_low.startswith("["):
        host_ip_raw = host_low[1:].split("]")[0]
    elif host_low.count(":") >= 2:
        host_ip_raw = host_low
    elif host_low.count(":") == 1:
        # Bugfix: sanitize_llm_endpoint liefert 'host:port' (nicht-default-Port).
        # getaddrinfo('host:port') scheitert unabhaengig vom DNS -> fail-closed.
        # Port abtrennen, nur der reine Hostname ist DNS-relevant.
        host_low = host_low.split(":")[0]
        host_ip_raw = host_low
    else:
        host_ip_raw = host_low.split(":")[0]
    import ipaddress as _ipaddr
    import socket as _socket
    _ip_obj = None
    try:
        _ip_obj = _ipaddr.ip_address(host_ip_raw)
    except ValueError:
        try:
            # Hex/Oktal/Integer-IPv4 wie 0xa9fea9fe oder 2852039166 abfangen
            _packed = _socket.inet_aton(host_ip_raw)
            _ip_obj = _ipaddr.ip_address(_socket.inet_ntoa(_packed))
        except OSError:
            _ip_obj = None
    if _ip_obj is not None:
        # IPv4-mapped IPv6 (::ffff:169.254.169.254) auf die gemappte IPv4 pruefen
        _check_obj = _ip_obj
        try:
            _mapped = getattr(_ip_obj, "ipv4_mapped", None)
            if _mapped is not None:
                _check_obj = _mapped
        except Exception:
            _check_obj = _ip_obj
        if _check_obj.is_link_local or _check_obj.is_multicast or _check_obj.is_unspecified or str(_check_obj) == "169.254.169.254" or str(_ip_obj) == "fd00:ec2::254":
            alog = audit_logger or chained_audit_log
            ev = _record_blocked_proof(
                alog=alog,
                agent_id=agent_id or "system",
                provider=host_low or "external",
                model="egress-firewall",
                target_endpoint=clean_ep,
                action="llm_dispatch_blocked_metadata_ip",
                error_code="EGRESS_METADATA_BLOCKED",
                reason=f"Link-Local / Cloud-Metadata IP blockiert: {_ip_obj}",
                extra={"url": clean_ep},
            )
            raise ZeroEgressBlockedError(
                f"Link-Local / Cloud-Metadata-Adresse blockiert: '{clean_ep}'",
                audit_event=ev,
                error_code="EGRESS_METADATA_BLOCKED",
            )
    if zone == "LOCAL_ON_PREM" or host_low in _INTERNAL_EGRESS_HOSTS or (zone == "INTERNAL_GATEWAY" and "." not in host_low and not host_low.endswith(".local")):
        # KRITISCH: die Zonenklassifikation allein darf nie freigeben. Ein
        # interner Service-Name kann per DNS-Search/Rebinding auf eine
        # oeffentliche IP zeigen. Vor der Freigabe JEDES aufgeloeste Ziel
        # gegen private/link-locale Adressen pruefen (auch IPv6).
        import ipaddress
        import socket
        resolved_ok = True
        try:
            infos = socket.getaddrinfo(host_low, None)
            for info in infos:
                addr = str(info[4][0])
                try:
                    ip = ipaddress.ip_address(addr.split("%")[0])
                except ValueError:
                    resolved_ok = False
                    break
                mapped = getattr(ip, "ipv4_mapped", None)
                if mapped is not None:
                    ip = mapped
                if not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast):
                    resolved_ok = False
                    break
        except (OSError, ValueError):
            resolved_ok = False  # DNS nicht aufloesbar -> fail-closed
        if not resolved_ok:
            # F-030: auch der DNS-/Rebinding-Fail-Closed-Block braucht einen
            # signierten Dispatch-Proof — alle anderen Blockpfade dieser
            # Funktion schreiben ebenfalls einen (S-5.2 „auch geblockte").
            alog = audit_logger or chained_audit_log
            reason = (
                f"Zero-Egress: '{host_low}' ({zone}) liefert keine rein lokale/private "
                "Adresse — blockiert."
            )
            ev = _record_blocked_proof(
                alog=alog,
                agent_id=agent_id or "system",
                provider=host_low or "external",
                model="egress-firewall",
                target_endpoint=clean_ep,
                action="llm_dispatch_blocked_dns_not_local",
                error_code="EGRESS_DNS_NOT_LOCAL",
                reason=reason,
                extra={"egress_zone": zone},
            )
            raise ZeroEgressBlockedError(
                reason,
                audit_event=ev,
                error_code="EGRESS_DNS_NOT_LOCAL",
            )
        return {"allowed": True, "blocked": False, "zone": zone, "reason": "local_or_internal_gateway"}

    try:
        fw_res = resolve_hook("backend.egress_firewall", "egress_firewall").check_url(url, agent_id=agent_id or "agent-worker")
    except Exception as exc:
        # d05 F-02: auch dieser Fail-Closed-Block braucht einen signierten Proof.
        logger.error("[EgressGuard] Firewall-Check fehlgeschlagen (%s): %s", clean_ep, exc)
        ev = _record_blocked_proof(
            alog=audit_logger or chained_audit_log,
            agent_id=agent_id or "agent-worker",
            provider=host_low or "external",
            model="egress-firewall",
            target_endpoint=clean_ep,
            action="llm_dispatch_blocked_firewall_error",
            error_code="EGRESS_FIREWALL_ERROR",
            reason=f"{exc}",
            extra={"url": clean_ep},
        )
        raise ZeroEgressBlockedError(
            f"Egress-Firewall-Prüfung fehlgeschlagen (Fail-Closed) für '{clean_ep}': {exc}",
            audit_event=ev,
            error_code="EGRESS_FIREWALL_ERROR",
        )

    # D04/MED (A6): eine deaktivierte Egress-Firewall meldet `bypassed=True`.
    # Das Flag darf niemals als Positivprüfung (`allowed=True`) durchgewinkt
    # werden — es ist hier explizit fail-closed zu blockieren.
    if fw_res.get("bypassed") is True:
        reason = str(
            fw_res.get("reason")
            or f"Egress-Firewall für '{clean_ep}' ist bypassed (fail-closed)."
        )
        alog = audit_logger or chained_audit_log
        ev = _record_blocked_proof(
            alog=alog,
            agent_id=agent_id or "system",
            provider=host_low or "external",
            model="egress-firewall",
            target_endpoint=clean_ep,
            action="llm_dispatch_blocked_egress_bypassed",
            error_code="EGRESS_FIREWALL_BYPASSED",
            reason=reason,
            extra={"url": clean_ep, "bypassed": True},
        )
        raise ZeroEgressBlockedError(
            reason,
            audit_event=ev,
            error_code="EGRESS_FIREWALL_BYPASSED",
        )

    if fw_res.get("blocked") or not fw_res.get("allowed", True):
        reason = str(fw_res.get("reason") or f"Egress-Firewall blockiert '{clean_ep}'")
        alog = audit_logger or chained_audit_log
        ev = _record_blocked_proof(
            alog=alog,
            agent_id=agent_id or "system",
            provider=host_low or "external",
            model="egress-firewall",
            target_endpoint=clean_ep,
            action="llm_dispatch_blocked_egress_firewall",
            error_code="EGRESS_FIREWALL_BLOCKED",
            reason=reason,
            extra={"url": clean_ep, "bypassed": bool(fw_res.get("bypassed", False))},
        )
        raise ZeroEgressBlockedError(
            reason,
            audit_event=ev,
            error_code="EGRESS_FIREWALL_BLOCKED",
        )

    return {
        "allowed": True,
        "blocked": False,
        "bypassed": bool(fw_res.get("bypassed", False)),
        "zone": zone,
        "reason": str(fw_res.get("reason", "allowed")),
    }


def _sanitize_text_for_egress(
    text: str, session_id: str = "", agent_id: str = ""
) -> Tuple[str, bool]:
    """Wendet Secret-Masking und PII-Scrubbing nacheinander auf einen Textblock an (Fail-Closed)."""
    if not isinstance(text, str) or not text:
        return text, False
    current = text
    changed = False
    actor = agent_id or "system"
    try:
        from backend.secret_masker import mask_sensitive_text
        masked, count = mask_sensitive_text(current)
        if count:
            current = masked
            changed = True
    except Exception as exc:
        logger.error("[EgressGuard] Secret-Masking fehlgeschlagen (Fail-Closed): %s", exc)
        ev = _record_blocked_proof(
            alog=chained_audit_log,
            agent_id=actor,
            provider="egress-sanitizer",
            model="secret-masker",
            target_endpoint="(outbound-payload)",
            action="llm_dispatch_blocked_sanitization_error",
            error_code="EGRESS_SANITIZATION_ERROR",
            reason=f"secret_masking: {exc}",
            extra={"stage": "secret_masking", "session_id": session_id},
        )
        raise ZeroEgressBlockedError(
            f"Secret-Masking für ausgehenden Cloud-Call fehlgeschlagen (Fail-Closed): {exc}",
            audit_event=ev,
            error_code="EGRESS_SANITIZATION_ERROR",
        )
    try:
        scrub_res = resolve_hook("backend.pii_scrubber", "pii_scrubber").scrub_text(current, session_id=session_id or "")
        if isinstance(scrub_res, dict):
            scrubbed = scrub_res.get("scrubbed_text") or scrub_res.get("text")
            if scrubbed and (scrub_res.get("scrubbed") or scrub_res.get("redactions_count", 0) > 0 or scrubbed != current):
                current = scrubbed
                changed = True
    except Exception as exc:
        logger.error("[EgressGuard] PII-Scrubbing fehlgeschlagen (Fail-Closed): %s", exc)
        ev = _record_blocked_proof(
            alog=chained_audit_log,
            agent_id=actor,
            provider="egress-sanitizer",
            model="pii-scrubber",
            target_endpoint="(outbound-payload)",
            action="llm_dispatch_blocked_pii_scrub_error",
            error_code="EGRESS_SANITIZATION_ERROR",
            reason=f"pii_scrubbing: {exc}",
            extra={"stage": "pii_scrubbing", "session_id": session_id},
        )
        raise ZeroEgressBlockedError(
            f"PII-Scrubbing für ausgehenden Cloud-Call fehlgeschlagen (Fail-Closed): {exc}",
            audit_event=ev,
            error_code="EGRESS_SANITIZATION_ERROR",
        )
    return current, changed


def sanitize_outbound_llm_payload(
    payload: Optional[Dict[str, Any]],
    *,
    agent_id: str = "agent-worker",
    session_id: str = "",
    is_local: bool = False,
) -> Optional[Dict[str, Any]]:
    """
    Bereinigt ausgehende Cloud-LLM-Payloads (Secrets + PII) ohne Mutation der Eingabe-Dicts.
    Für lokale On-Premise-Modelle (`is_local=True`) bleiben die Payloads unverändert.
    """
    if not isinstance(payload, dict) or is_local:
        return payload

    sid = session_id or f"{agent_id or 'agent'}-{int(time.time() // 3600)}"
    out = dict(payload)

    for key in ("system", "prompt", "input"):
        if isinstance(out.get(key), str):
            sanitized, _ = _sanitize_text_for_egress(out[key], session_id=sid, agent_id=agent_id)
            out[key] = sanitized

    if isinstance(out.get("messages"), list):
        clean_msgs: List[Any] = []
        for msg in out["messages"]:
            if not isinstance(msg, dict):
                clean_msgs.append(msg)
                continue
            m_copy = dict(msg)
            content = m_copy.get("content")
            if isinstance(content, str):
                sanitized, _ = _sanitize_text_for_egress(content, session_id=sid, agent_id=agent_id)
                m_copy["content"] = sanitized
            elif isinstance(content, list):
                clean_blocks: List[Any] = []
                for blk in content:
                    if isinstance(blk, dict) and isinstance(blk.get("text"), str):
                        b_copy = dict(blk)
                        sanitized, _ = _sanitize_text_for_egress(b_copy["text"], session_id=sid, agent_id=agent_id)
                        b_copy["text"] = sanitized
                        clean_blocks.append(b_copy)
                    else:
                        clean_blocks.append(blk)
                m_copy["content"] = clean_blocks
            if isinstance(m_copy.get("tool_calls"), list):
                clean_tcs: List[Any] = []
                for tc in m_copy["tool_calls"]:
                    if isinstance(tc, dict) and isinstance(tc.get("function"), dict):
                        tc_copy = dict(tc)
                        fn_copy = dict(tc_copy["function"])
                        if isinstance(fn_copy.get("arguments"), str):
                            sanitized_args, _ = _sanitize_text_for_egress(fn_copy["arguments"], session_id=sid, agent_id=agent_id)
                            fn_copy["arguments"] = sanitized_args
                        tc_copy["function"] = fn_copy
                        clean_tcs.append(tc_copy)
                    else:
                        clean_tcs.append(tc)
                m_copy["tool_calls"] = clean_tcs
            clean_msgs.append(m_copy)
        out["messages"] = clean_msgs

    if isinstance(out.get("contents"), list):
        clean_contents: List[Any] = []
        for item in out["contents"]:
            if not isinstance(item, dict) or not isinstance(item.get("parts"), list):
                clean_contents.append(item)
                continue
            item_copy = dict(item)
            clean_parts: List[Any] = []
            for part in item_copy["parts"]:
                if isinstance(part, dict) and isinstance(part.get("text"), str):
                    p_copy = dict(part)
                    sanitized, _ = _sanitize_text_for_egress(p_copy["text"], session_id=sid, agent_id=agent_id)
                    p_copy["text"] = sanitized
                    clean_parts.append(p_copy)
                else:
                    clean_parts.append(part)
            item_copy["parts"] = clean_parts
            clean_contents.append(item_copy)
        out["contents"] = clean_contents

    return out

