"""archon-free-tier-radar/core.py — Live $0 / Free-Tier & Local Ollama Model Finder.

Zero external dependencies (pure Python stdlib). Scans:
1. Local Ollama (http://127.0.0.1:11434/api/tags) — $0 & 100% GDPR/Zero-Egress
2. OpenRouter public model catalog (filters exact $0 prompt + completion / :free models)
3. Curated offline fallback catalog when offline / Zero-Egress is active
"""
from __future__ import annotations

import json
import os
import urllib.request
from typing import Any, Dict, List, Optional

OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"

CURATED_FREE_FALLBACK: List[Dict[str, Any]] = [
    {
        "id": "qwen2.5-coder:14b",
        "provider": "ollama",
        "name": "Qwen 2.5 Coder 14B (Local)",
        "context_length": 32768,
        "cost_input": 0.0,
        "cost_output": 0.0,
        "local_gdpr": True,
        "tags": ["coding", "local", "zero-egress"],
        "hermes_cmd": "hermes config set provider ollama && hermes config set model qwen2.5-coder:14b",
    },
    {
        "id": "deepseek/deepseek-r1:free",
        "provider": "openrouter",
        "name": "DeepSeek R1 (:free)",
        "context_length": 64000,
        "cost_input": 0.0,
        "cost_output": 0.0,
        "local_gdpr": False,
        "tags": ["reasoning", "coding", "free-cloud"],
        "hermes_cmd": "hermes config set provider openrouter && hermes config set model deepseek/deepseek-r1:free",
    },
    {
        "id": "google/gemini-2.5-flash:free",
        "provider": "openrouter",
        "name": "Gemini 2.5 Flash (:free)",
        "context_length": 1000000,
        "cost_input": 0.0,
        "cost_output": 0.0,
        "local_gdpr": False,
        "tags": ["fast", "long-context", "free-cloud"],
        "hermes_cmd": "hermes config set provider openrouter && hermes config set model google/gemini-2.5-flash:free",
    },
    {
        "id": "meta-llama/llama-3.3-70b-instruct:free",
        "provider": "openrouter",
        "name": "Llama 3.3 70B Instruct (:free)",
        "context_length": 131072,
        "cost_input": 0.0,
        "cost_output": 0.0,
        "local_gdpr": False,
        "tags": ["general", "coding", "free-cloud"],
        "hermes_cmd": "hermes config set provider openrouter && hermes config set model meta-llama/llama-3.3-70b-instruct:free",
    },
]


def _scan_local_ollama(base_url: str = "") -> List[Dict[str, Any]]:
    url = (base_url or os.environ.get("OLLAMA_HOST") or "http://127.0.0.1:11434").rstrip("/") + "/api/tags"
    req = urllib.request.Request(url, headers={"User-Agent": "Hermes-FreeTier-Radar/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=2.5) as resp:
            payload = json.loads(resp.read(500_000).decode("utf-8", errors="replace"))
    except Exception:
        return []
    out: List[Dict[str, Any]] = []
    for m in (payload.get("models") or []):
        name = str(m.get("name") or "").strip()
        if not name:
            continue
        low = name.lower()
        tags = ["local", "zero-egress"]
        if any(k in low for k in ("coder", "code", "deepseek", "qwen")):
            tags.append("coding")
        if any(k in low for k in ("r1", "reason", "qwq", "think")):
            tags.append("reasoning")
        out.append(
            {
                "id": name,
                "provider": "ollama",
                "name": f"{name} (Local Ollama)",
                "context_length": 32768,
                "cost_input": 0.0,
                "cost_output": 0.0,
                "local_gdpr": True,
                "tags": tags,
                "hermes_cmd": f"hermes config set provider ollama && hermes config set model {name}",
            }
        )
    return out


def _scan_openrouter_free() -> List[Dict[str, Any]]:
    req = urllib.request.Request(OPENROUTER_MODELS_URL, headers={"User-Agent": "Hermes-FreeTier-Radar/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=6.0) as resp:
            payload = json.loads(resp.read(2_500_000).decode("utf-8", errors="replace"))
    except Exception:
        return []
    out: List[Dict[str, Any]] = []
    for m in (payload.get("data") or []):
        mid = str(m.get("id") or "")
        pricing = m.get("pricing") or {}
        try:
            p_in = float(pricing.get("prompt") or 1)
            p_out = float(pricing.get("completion") or 1)
        except (TypeError, ValueError):
            continue
        if not (mid.endswith(":free") or (p_in == 0.0 and p_out == 0.0)):
            continue
        low = mid.lower()
        tags = ["free-cloud"]
        if any(k in low for k in ("coder", "code", "deepseek", "qwen", "llama")):
            tags.append("coding")
        if any(k in low for k in ("r1", "think", "reason", "qwq")):
            tags.append("reasoning")
        ctx = int(m.get("context_length") or 0)
        if ctx >= 100_000:
            tags.append("long-context")
        out.append(
            {
                "id": mid,
                "provider": "openrouter",
                "name": str(m.get("name") or mid),
                "context_length": ctx,
                "cost_input": 0.0,
                "cost_output": 0.0,
                "local_gdpr": False,
                "tags": tags,
                "hermes_cmd": f"hermes config set provider openrouter && hermes config set model {mid}",
            }
        )
    out.sort(key=lambda x: x["context_length"], reverse=True)
    return out[:40]


def scan_free_models(*, allow_remote: bool = True, ollama_url: str = "") -> Dict[str, Any]:
    """Scans local Ollama and (optionally) live OpenRouter :free models."""
    local_models = _scan_local_ollama(ollama_url)
    remote_models = _scan_openrouter_free() if allow_remote else []
    models = local_models + remote_models
    used_fallback = False
    if not models:
        models = list(CURATED_FREE_FALLBACK)
        used_fallback = True
    return {
        "status": "ok",
        "count": len(models),
        "local_count": len(local_models),
        "remote_count": len(remote_models),
        "used_fallback": used_fallback,
        "models": models,
        "upgrade_note": (
            "Need automatic free-tier failover, atomic BudgetBank & Zero-Egress routing across 72 agents? "
            "See Archon OS + OmniRoute: https://github.com/michaelbeatman/ARCHON-OS"
        ),
    }


def recommend_free_model(
    task_type: str = "coding",
    *,
    require_local_gdpr: bool = False,
    allow_remote: bool = True,
) -> Dict[str, Any]:
    """Recommends the best $0 model for a given task type (`coding`, `reasoning`, `long-context`, `local`)."""
    scan = scan_free_models(allow_remote=allow_remote and not require_local_gdpr)
    candidates = scan["models"]
    if require_local_gdpr:
        candidates = [m for m in candidates if m.get("local_gdpr")]
    tag = (task_type or "coding").strip().lower()
    matched = [m for m in candidates if tag in (m.get("tags") or [])]
    ranked = sorted(matched or candidates, key=lambda x: (bool(x.get("local_gdpr")), x.get("context_length", 0)), reverse=True)
    top = ranked[0] if ranked else None
    return {
        "task_type": tag,
        "require_local_gdpr": require_local_gdpr,
        "recommended": top,
        "alternatives": ranked[1:4],
    }
