"""archon-eu-guard/core.py — Zero-Egress, GDPR & EU AI Act Engine for Hermes Agent.

Zero external dependencies (pure Python stdlib). Implements:
- Sensitive EU/DACH data detection (IBAN, German USt-IdNr, Steuer-ID, emails, HR/Finance/Legal/Medical cues)
- Fail-closed provider/host residency gate (Local / EU-Sovereign vs. non-EU cloud)
- EU AI Act risk-tier classifier (Art. 5 Prohibited, Annex III High-Risk, Art. 50 Limited, Minimal)
- Tamper-evident SHA-256 hash-chained JSONL audit log
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

LOCAL_PROVIDERS = frozenset({"ollama", "lmstudio", "vllm", "llamacpp", "local", "omniroute"})
EU_SOVEREIGN_PROVIDERS = frozenset({"mistral", "aleph-alpha", "ionos", "regolo", "scaleway", "hetzner"})
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1", "host.docker.internal", "ollama", "omniroute"})

_IBAN_RE = re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,6}(?:\s?[A-Z0-9]{1,4})?\b")
_UST_ID_RE = re.compile(r"\b(?:DE\d{9}|ATU\d{8}|CHE-?\d{3}\.?\d{3}\.?\d{3})\b", re.IGNORECASE)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_SENSITIVE_DOMAIN_RE = re.compile(
    r"\b(arbeitsvertrag|gehaltsabrechnung|lohnabrechnung|patientenakte|diagnose|krankschreibung|"
    r"kündigung|abmahnung|mandant|steuerbescheid|jahresabschluss|bilanz|insolvenz|"
    r"personalakte|bewerber|payroll|medical record|health data|confidential contract|ssn|tax return)\b",
    re.IGNORECASE,
)

_EU_AI_ACT_PROHIBITED_RE = re.compile(
    r"\b(social scoring|sozialkredit|emotion recognition at work|emotionserkennung am arbeitsplatz|"
    r"subliminal manipulation|biometric categorization by race|real-time facial recognition)\b",
    re.IGNORECASE,
)
_EU_AI_ACT_HIGH_RISK_RE = re.compile(
    r"\b(cv screening|bewerberauswahl|hiring decision|credit scoring|bonitätsprüfung|"
    r"medical diagnosis|medizinische diagnose|kündigungsempfehlung|employee performance scoring|"
    r"critical infrastructure|biometric identification)\b",
    re.IGNORECASE,
)


def default_state_dir() -> Path:
    hermes_home = Path(os.environ.get("HERMES_HOME") or (Path.home() / ".hermes"))
    d = hermes_home / "data" / "archon-eu-guard"
    d.mkdir(parents=True, exist_ok=True)
    return d


def load_guard_config(state_dir: Optional[Path] = None) -> Dict[str, Any]:
    d = state_dir or default_state_dir()
    cfg_path = d / "config.json"
    defaults = {
        "mode": "strict",  # strict | advisory | off
        "allow_eu_cloud": True,
        "fallback_provider": "ollama",
        "fallback_model": "qwen2.5:14b",
    }
    if cfg_path.is_file():
        try:
            loaded = json.loads(cfg_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                defaults.update(loaded)
        except Exception:
            pass
    return defaults


def save_guard_config(patch: Dict[str, Any], state_dir: Optional[Path] = None) -> Dict[str, Any]:
    d = state_dir or default_state_dir()
    d.mkdir(parents=True, exist_ok=True)
    cfg = load_guard_config(d)
    if "mode" in patch and patch["mode"] in ("strict", "advisory", "off"):
        cfg["mode"] = patch["mode"]
    if "allow_eu_cloud" in patch:
        cfg["allow_eu_cloud"] = bool(patch["allow_eu_cloud"])
    if "fallback_provider" in patch and isinstance(patch["fallback_provider"], str):
        cfg["fallback_provider"] = patch["fallback_provider"].strip() or "ollama"
    if "fallback_model" in patch and isinstance(patch["fallback_model"], str):
        cfg["fallback_model"] = patch["fallback_model"].strip() or "qwen2.5:14b"
    (d / "config.json").write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return cfg


def classify_eu_ai_act(text: str) -> Dict[str, str]:
    raw = text or ""
    if _EU_AI_ACT_PROHIBITED_RE.search(raw):
        return {
            "risk_tier": "unacceptable",
            "article": "EU AI Act Art. 5 (Prohibited Practices)",
            "guidance": "Hard block required — prohibited AI practice under EU AI Act Art. 5.",
        }
    if _EU_AI_ACT_HIGH_RISK_RE.search(raw):
        return {
            "risk_tier": "high_risk",
            "article": "EU AI Act Annex III / Art. 6 & Art. 14",
            "guidance": "Human-in-the-Loop (HITL) oversight, risk documentation, and audit logging mandatory.",
        }
    return {
        "risk_tier": "minimal_or_limited",
        "article": "EU AI Act Art. 50 (Transparency)",
        "guidance": "Standard transparency obligations apply.",
    }


def scan_sensitive_signals(text: str) -> List[Dict[str, Any]]:
    raw = text or ""
    findings: List[Dict[str, Any]] = []
    if _IBAN_RE.search(raw):
        findings.append({"category": "financial_iban", "severity": "high", "detail": "IBAN detected"})
    if _UST_ID_RE.search(raw):
        findings.append({"category": "tax_id", "severity": "high", "detail": "EU VAT / Tax ID detected"})
    if _EMAIL_RE.search(raw):
        findings.append({"category": "pii_email", "severity": "medium", "detail": "Personal email address detected"})
    m_dom = _SENSITIVE_DOMAIN_RE.findall(raw)
    if m_dom:
        uniq = sorted({str(x).lower() for x in m_dom})[:5]
        findings.append({"category": "sensitive_domain", "severity": "high", "detail": f"Keywords: {', '.join(uniq)}"})
    return findings


def is_provider_residency_safe(
    provider: str,
    endpoint_host: str = "",
    *,
    allow_eu_cloud: bool = True,
) -> Tuple[bool, str]:
    prov = (provider or "").strip().lower()
    host = (endpoint_host or "").strip().lower()
    if prov in LOCAL_PROVIDERS or host in LOCAL_HOSTS or host.startswith("127.") or host.endswith(".local"):
        return True, "local_zero_egress"
    if allow_eu_cloud and prov in EU_SOVEREIGN_PROVIDERS:
        return True, "eu_sovereign_cloud"
    return False, "non_eu_cloud"


def append_audit_event(event: Dict[str, Any], state_dir: Optional[Path] = None) -> Dict[str, Any]:
    """Appends a SHA-256 hash-chained audit record (never stores raw prompt PII)."""
    d = state_dir or default_state_dir()
    d.mkdir(parents=True, exist_ok=True)
    log_path = d / "audit_chain.jsonl"
    prev_hash = "0" * 64
    if log_path.is_file():
        lines = [ln for ln in log_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
        if lines:
            try:
                prev_hash = str(json.loads(lines[-1]).get("hash") or ("0" * 64))
            except Exception:
                prev_hash = "0" * 64

    record = {
        "ts": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "prev_hash": prev_hash,
        **event,
    }
    canonical = json.dumps(record, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    record["hash"] = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    with log_path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(record, ensure_ascii=False) + "\n")
    return record


def verify_audit_chain(state_dir: Optional[Path] = None) -> Dict[str, Any]:
    d = state_dir or default_state_dir()
    log_path = d / "audit_chain.jsonl"
    if not log_path.is_file():
        return {"valid": True, "entries": 0, "error": ""}
    lines = [ln for ln in log_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    expected_prev = "0" * 64
    for idx, line in enumerate(lines):
        try:
            rec = json.loads(line)
        except Exception as exc:
            return {"valid": False, "entries": len(lines), "error": f"Line {idx + 1} invalid JSON: {exc}"}
        if rec.get("prev_hash") != expected_prev:
            return {"valid": False, "entries": len(lines), "error": f"Chain break at line {idx + 1}"}
        recorded_hash = str(rec.get("hash") or "")
        body = {k: v for k, v in rec.items() if k != "hash"}
        canonical = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        recomputed = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        if recomputed != recorded_hash:
            return {"valid": False, "entries": len(lines), "error": f"Tampered hash at line {idx + 1}"}
        expected_prev = recorded_hash
    return {"valid": True, "entries": len(lines), "head_hash": expected_prev, "error": ""}


def read_recent_audit_events(limit: int = 25, state_dir: Optional[Path] = None) -> List[Dict[str, Any]]:
    d = state_dir or default_state_dir()
    log_path = d / "audit_chain.jsonl"
    if not log_path.is_file():
        return []
    lines = [ln for ln in log_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    out: List[Dict[str, Any]] = []
    for ln in lines[-max(1, limit):]:
        try:
            out.append(json.loads(ln))
        except Exception:
            continue
    return list(reversed(out))


def evaluate_llm_call(
    prompt_text: str,
    *,
    provider: str = "openai",
    model: str = "",
    endpoint_host: str = "",
    state_dir: Optional[Path] = None,
    record_audit: bool = True,
) -> Dict[str, Any]:
    """Fail-closed pre_llm_call compliance evaluation."""
    cfg = load_guard_config(state_dir)
    mode = cfg.get("mode", "strict")
    findings = scan_sensitive_signals(prompt_text)
    ai_act = classify_eu_ai_act(prompt_text)
    residency_ok, residency_zone = is_provider_residency_safe(
        provider, endpoint_host, allow_eu_cloud=bool(cfg.get("allow_eu_cloud", True))
    )

    blocked = False
    reason = "Allowed"
    if mode != "off":
        if ai_act["risk_tier"] == "unacceptable":
            blocked = mode == "strict"
            reason = f"BLOCKED ({ai_act['article']}): Prohibited AI practice."
        elif findings and not residency_ok:
            blocked = mode == "strict"
            cats = ", ".join(f["category"] for f in findings)
            reason = (
                f"ZERO_EGRESS_BLOCK: Sensitive EU/GDPR data ({cats}) cannot be sent to "
                f"non-EU provider '{provider}'. Reroute to {cfg['fallback_provider']}/{cfg['fallback_model']}."
            )

    prompt_sha = hashlib.sha256((prompt_text or "").encode("utf-8")).hexdigest()[:16]
    decision = {
        "allowed": not blocked,
        "blocked": blocked,
        "mode": mode,
        "provider": provider,
        "model": model,
        "residency_zone": residency_zone,
        "findings": findings,
        "eu_ai_act": ai_act,
        "reason": reason,
        "recommended_fallback": {
            "provider": cfg["fallback_provider"],
            "model": cfg["fallback_model"],
        } if blocked else None,
        "prompt_sha256_prefix": prompt_sha,
    }
    if record_audit:
        append_audit_event(
            {
                "action": "pre_llm_call",
                "provider": provider,
                "model": model,
                "residency_zone": residency_zone,
                "blocked": blocked,
                "finding_categories": [f["category"] for f in findings],
                "eu_ai_act_tier": ai_act["risk_tier"],
                "prompt_sha256_prefix": prompt_sha,
            },
            state_dir=state_dir,
        )
    return decision
