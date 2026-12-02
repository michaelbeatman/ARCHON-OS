# -*- coding: utf-8 -*-
"""
backend/free_tier_radar.py
==========================
Token-freier Free-Tier- & Promo-Radar fuer den Archon OS Internet-Watchdog.

Fragt parallel und SSRF-geschuetzt (`utils.safe_http`, public_only=True) 5 Live-Quellen ab:
  1. OpenCode Zen      (https://opencode.ai/zen/v1/models)
  2. Vercel AI Gateway (https://ai-gateway.vercel.sh/v1/models)
  3. Kilo Code Gateway (https://api.kilo.ai/api/gateway/models)
  4. AIPromoNow Live   (https://www.aipromonow.com/en)
  5. OpenRouter        (https://openrouter.ai/api/v1/models)

Klare, ehrliche 5-Stufen-Klassifikation (ohne irrefuehrendes Pauschal-"Stealth"):
  - `fresh_drop`        : Frische 0-$-Modelle (Release <= 14 Tage, z.B. Seaglass Alpha)
  - `curated_promo`     : Kuratierte zeitlich befristete Aktions-Deals (AIPromoNow, mit Ablaufdatum)
  - `codename_test`     : Laufende anonyme Codename-Tests > 14 Tage (z.B. Iceman, Glyph Cluster, Big Pickle)
  - `gateway_exclusive` : Benannte 0-$-Modelle exklusiv in OpenCode/Vercel/Kilo (z.B. Hy4 Flash, Beam, DeepSeek V4.1)
  - `shared_pool`       : Geteilte OpenRouter-:free-Pools (oft stark RPM/TPD-gedrosselt)

Persistiert Snapshot, Erst-Sichtung (`first_seen_at`) und kuerzlich beendete Promos
atomar in `data/free_tier_radar.json`.
"""

from __future__ import annotations

import datetime
import json
import logging
import os
import re
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

logger = logging.getLogger("archon.free_tier_radar")

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE_FILE = os.path.join(WORKSPACE_DIR, "data", "free_tier_radar.json")
_STATE_LOCK = threading.Lock()

OPENCODE_ZEN_URL = "https://opencode.ai/zen/v1/models"
VERCEL_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/models"
KILO_GATEWAY_URL = "https://api.kilo.ai/api/gateway/models"
AIPROMONOW_URL = "https://www.aipromonow.com/en"
OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"

ALL_SOURCE_KEYS = (
    "opencode_zen",
    "vercel_gateway",
    "kilo_gateway",
    "aipromonow",
    "openrouter",
)

HTTP_JSON_HEADERS = {
    "User-Agent": "ArchonWatchdog/2.0 (+https://archon-os.local)",
    "Accept": "application/json",
}

HTTP_HTML_HEADERS = {
    "User-Agent": "ArchonWatchdog/2.0 (+https://archon-os.local)",
    "Accept": "text/html,application/xhtml+xml,application/json",
}

DEFAULT_CONFIG: Dict[str, Any] = {
    "enabled": True,
    "auto_scan_with_watchdog": True,
    "interval_minutes": 60,
    "notify_on_new": True,
    "notify_exclude_shared_pool": True,
    "min_context_k": 64,
    "sources": {
        "opencode_zen": True,
        "vercel_gateway": True,
        "kilo_gateway": True,
        "aipromonow": True,
        "openrouter": True,
    },
}

TRACKER_LINKS: List[Dict[str, str]] = [
    {
        "id": "opencode_zen",
        "name": "OpenCode Zen API",
        "url": "https://opencode.ai/zen/v1/models",
        "kind": "Live-API",
        "note": "Direktkatalog fuer OpenCode Launch- & Codename-Modelle",
    },
    {
        "id": "vercel_gateway",
        "name": "Vercel AI Gateway",
        "url": "https://ai-gateway.vercel.sh/v1/models",
        "kind": "Live-API",
        "note": "Oft Vorreiter fuer neue Codenamen & 0-$-Partner-Modelle",
    },
    {
        "id": "kilo_gateway",
        "name": "Kilo Gateway API",
        "url": "https://api.kilo.ai/api/gateway/models",
        "kind": "Live-API",
        "note": "Kilo Auto-Free & exklusive Partner-Drops",
    },
    {
        "id": "aipromonow",
        "name": "AIPromoNow (EN)",
        "url": "https://www.aipromonow.com/en",
        "kind": "Live-Feed",
        "note": "Kuratierte 7- bis 14-Tage-Deals (WorkBuddy, Opper, ZCode, Cline)",
    },
    {
        "id": "freeaiapi",
        "name": "FreeAIAPI.org",
        "url": "https://freeaiapi.org/",
        "kind": "Verzeichnis",
        "note": "Community-Verzeichnis kostenloser Modell-APIs",
    },
    {
        "id": "openrouter_free",
        "name": "OpenRouter Free",
        "url": "https://openrouter.ai/models?max_price=0",
        "kind": "Shared Pool",
        "note": "Alle $0-Modelle (Achtung: enge Shared-Pool-Limits)",
    },
]

_CODENAME_HINTS = (
    "stealth",
    "anonymous",
    "big-pickle",
    "big pickle",
    "iceman",
    "seaglass",
    "glyph-cluster",
    "glyph cluster",
    "cloak",
    "optimus-alpha",
    "cypher-alpha",
    "quasar-alpha",
)

_PROMO_EXCLUDE_KEYWORDS = (
    "black friday",
    "% off",
    "half-off",
    "half off",
    "lifetime",
    "save $",
    "$30 for",
    "per seat",
    "laptop owners",
    "lenovo pcs",
    "asus laptop",
    "workshop in new york",
    "graduate students",
    "video api",
    "videos",
    "50% off",
    "40% off",
    "60% off",
)

_PROMO_POSITIVE_KEYWORDS = (
    "$0",
    "free",
    "no credits",
    "tokens",
    "api",
    "mcp",
    "model",
    "coding",
    "gateway",
    "reasoning",
    "flash",
    "credits",
)

FRESH_DROP_MAX_DAYS = 14


def _is_zero_price(val: Any) -> bool:
    if val is None or val == "" or isinstance(val, bool):
        return False
    try:
        return float(str(val).strip()) == 0.0
    except (ValueError, TypeError):
        return False


def _epoch_to_date(val: Any) -> Optional[str]:
    if not val:
        return None
    try:
        ts = float(val)
        if ts <= 0:
            return None
        if ts > 1e12:
            ts /= 1000.0
        return datetime.datetime.fromtimestamp(ts, tz=datetime.timezone.utc).strftime("%Y-%m-%d")
    except (ValueError, TypeError, OSError, OverflowError):
        return None


def _parse_iso_date_days_ago(date_str: Optional[str], now_dt: datetime.datetime) -> Optional[int]:
    if not date_str:
        return None
    try:
        cleaned = str(date_str).strip()[:10]
        dt = datetime.datetime.strptime(cleaned, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc)
        delta = (now_dt - dt).days
        return max(0, delta)
    except (ValueError, TypeError):
        return None


def _is_expired(expires_at: Optional[str], now_dt: datetime.datetime) -> bool:
    if not expires_at:
        return False
    try:
        cleaned = str(expires_at).strip()[:10]
        exp_dt = datetime.datetime.strptime(cleaned, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc)
        # Gueltig inkl. Ablaufdatum (bis Ende des Tages UTC)
        return now_dt.date() > exp_dt.date()
    except (ValueError, TypeError):
        return False


def _is_codename_model(model_id: str, name: str, description: str) -> bool:
    haystack = f"{model_id} {name} {description}".lower()
    return any(hint in haystack for hint in _CODENAME_HINTS)


def _classify_gateway_tier(
    *,
    is_codename: bool,
    days_since_release: Optional[int],
    is_shared_pool: bool = False,
) -> str:
    if is_shared_pool:
        return "shared_pool"
    if days_since_release is not None and days_since_release <= FRESH_DROP_MAX_DAYS:
        return "fresh_drop"
    if is_codename:
        return "codename_test"
    return "gateway_exclusive"


def _default_state() -> Dict[str, Any]:
    return {
        "schema_version": 2,
        "config": json.loads(json.dumps(DEFAULT_CONFIG)),
        "last_scan": None,
        "last_scan_ts": 0.0,
        "source_status": {},
        "models": [],
        "seen_models": {},
        "removed_recently": [],
        "dismissed_keys": [],
        "last_new_keys": [],
    }


def load_free_tier_state(state_file: Optional[str] = None) -> Dict[str, Any]:
    path = state_file or STATE_FILE
    state = _default_state()
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as fh:
                raw = json.load(fh)
            if isinstance(raw, dict):
                state.update(raw)
                merged_cfg = json.loads(json.dumps(DEFAULT_CONFIG))
                raw_cfg = raw.get("config")
                if isinstance(raw_cfg, dict):
                    merged_sources = dict(merged_cfg["sources"])
                    if isinstance(raw_cfg.get("sources"), dict):
                        merged_sources.update(raw_cfg["sources"])
                    merged_cfg.update(raw_cfg)
                    merged_cfg["sources"] = merged_sources
                state["config"] = merged_cfg
        except Exception as exc:
            logger.warning("[FreeTierRadar] State-Datei unlesbar, nutze Default: %s", exc)
    return state


def _atomic_write_json(path: str, payload: Dict[str, Any]) -> None:
    directory = os.path.dirname(os.path.abspath(path))
    os.makedirs(directory, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=directory, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=2)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, path)
    except BaseException:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise


def save_free_tier_state(state: Dict[str, Any], state_file: Optional[str] = None) -> bool:
    path = state_file or STATE_FILE
    try:
        with _STATE_LOCK:
            _atomic_write_json(path, state)
        return True
    except Exception as exc:
        logger.error("[FreeTierRadar] Speichern fehlgeschlagen: %s", exc)
        return False


def update_free_tier_config(updates: Dict[str, Any], state_file: Optional[str] = None) -> Dict[str, Any]:
    state = load_free_tier_state(state_file)
    cfg = state["config"]
    if "enabled" in updates:
        cfg["enabled"] = bool(updates["enabled"])
    if "auto_scan_with_watchdog" in updates:
        cfg["auto_scan_with_watchdog"] = bool(updates["auto_scan_with_watchdog"])
    if "interval_minutes" in updates:
        try:
            cfg["interval_minutes"] = max(15, min(1440, int(updates["interval_minutes"])))
        except (ValueError, TypeError):
            pass
    if "notify_on_new" in updates:
        cfg["notify_on_new"] = bool(updates["notify_on_new"])
    if "notify_exclude_shared_pool" in updates:
        cfg["notify_exclude_shared_pool"] = bool(updates["notify_exclude_shared_pool"])
    if "min_context_k" in updates:
        try:
            cfg["min_context_k"] = max(0, min(2048, int(updates["min_context_k"])))
        except (ValueError, TypeError):
            pass
    if "sources" in updates and isinstance(updates["sources"], dict):
        for k in ALL_SOURCE_KEYS:
            if k in updates["sources"]:
                cfg["sources"][k] = bool(updates["sources"][k])
    state["config"] = cfg
    save_free_tier_state(state, state_file)
    return get_free_tier_snapshot(state_file)


def dismiss_free_tier_item(key: str, state_file: Optional[str] = None) -> Dict[str, Any]:
    """Blendet ein Modell / einen Aktions-Deal dauerhaft aus der Liste aus."""
    clean_key = str(key or "").strip()
    state = load_free_tier_state(state_file)
    if clean_key:
        dismissed: List[str] = list(state.get("dismissed_keys") or [])
        if clean_key not in dismissed:
            dismissed.append(clean_key)
        state["dismissed_keys"] = dismissed[-500:]
        state["models"] = [
            m for m in (state.get("models") or [])
            if isinstance(m, dict) and m.get("key") != clean_key
        ]
        save_free_tier_state(state, state_file)
    return _build_snapshot_response(state)


def restore_dismissed_free_tier_items(
    key: Optional[str] = None,
    state_file: Optional[str] = None,
) -> Dict[str, Any]:
    """Stellt einen oder alle ausgeblendeten Eintraege wieder her (erscheinen beim naechsten Scan)."""
    state = load_free_tier_state(state_file)
    if key:
        clean_key = str(key).strip()
        state["dismissed_keys"] = [k for k in (state.get("dismissed_keys") or []) if k != clean_key]
    else:
        state["dismissed_keys"] = []
    save_free_tier_state(state, state_file)
    return _build_snapshot_response(state)


def _default_fetch_json(url: str, timeout: float = 15.0) -> Any:
    from utils.safe_http import safe_http_json

    return safe_http_json(
        url,
        headers=HTTP_JSON_HEADERS,
        timeout=timeout,
        max_bytes=8 * 1024 * 1024,
        public_only=True,
    )


def _default_fetch_text(url: str, timeout: float = 15.0) -> str:
    from utils.safe_http import safe_http_request

    _st, _hd, body = safe_http_request(
        url,
        headers=HTTP_HTML_HEADERS,
        timeout=timeout,
        max_bytes=4 * 1024 * 1024,
        public_only=True,
    )
    return body.decode("utf-8", errors="replace")


def parse_opencode_zen_models(payload: Any, now_dt: datetime.datetime) -> List[Dict[str, Any]]:
    rows = payload.get("data", []) if isinstance(payload, dict) else []
    results: List[Dict[str, Any]] = []
    for m in rows:
        if not isinstance(m, dict):
            continue
        model_id = str(m.get("id") or "").strip()
        if not model_id:
            continue
        cost_text = (m.get("cost") or {}).get("text") or {}
        in_price = (cost_text.get("input") or {}).get("price")
        out_price = (cost_text.get("output") or {}).get("price")
        if not (_is_zero_price(in_price) and _is_zero_price(out_price)):
            continue

        name = str(m.get("name") or model_id).strip()
        desc = str(m.get("description") or "").strip()
        limit = m.get("limit") or {}
        ctx = int(limit.get("context") or 0)
        max_out = int(limit.get("output") or 0)
        caps = m.get("capabilities") or {}
        tools_ok = bool((caps.get("tools") or {}).get("supported", False))
        reasoning_ok = bool((caps.get("reasoning") or {}).get("supported", False))
        modalities = (m.get("modalities") or {}).get("input") or ["text"]
        has_vision = any("image" in str(mod).lower() for mod in modalities)
        release_date = str(m.get("release_date") or "").strip() or _epoch_to_date(m.get("created"))
        days_since_release = _parse_iso_date_days_ago(release_date, now_dt)

        api_chat = ((m.get("api") or {}).get("chat-completions") or {})
        base_url = str(api_chat.get("base_url") or "https://opencode.ai/zen/v1").strip()

        is_codename = _is_codename_model(model_id, name, desc)
        tier = _classify_gateway_tier(
            is_codename=is_codename,
            days_since_release=days_since_release,
        )

        results.append({
            "key": f"opencode_zen::{model_id}",
            "provider": "opencode_zen",
            "provider_label": "OpenCode Zen",
            "model_id": model_id,
            "name": name,
            "description": desc,
            "tier": tier,
            "is_codename": is_codename,
            "context_length": ctx,
            "max_output": max_out,
            "release_date": release_date,
            "expires_at": None,
            "days_since_release": days_since_release,
            "fresh_drop": days_since_release is not None and days_since_release <= FRESH_DROP_MAX_DAYS,
            "tools_supported": tools_ok,
            "reasoning_supported": reasoning_ok,
            "vision_supported": has_vision,
            "open_weights": bool(m.get("open_weights", False)),
            "rate_limit_hint": "OpenCode Zen Fair-Use-Kontingent (kein gedrosselter OpenRouter-Pool)",
            "privacy_note": "Kostenlose Promo-/Codename-Endpunkte koennen Prompts fuers Training loggen",
            "base_url": base_url,
            "opencode_ref": f"opencode/{model_id}",
            "source_url": "https://opencode.ai/zen",
        })
    return results


def parse_vercel_gateway_models(payload: Any, now_dt: datetime.datetime) -> List[Dict[str, Any]]:
    rows = payload.get("data", []) if isinstance(payload, dict) else []
    results: List[Dict[str, Any]] = []
    for m in rows:
        if not isinstance(m, dict):
            continue
        model_id = str(m.get("id") or "").strip()
        if not model_id:
            continue
        pricing = m.get("pricing") or {}
        in_p = pricing.get("input", pricing.get("prompt"))
        out_p = pricing.get("output", pricing.get("completion"))
        if not (_is_zero_price(in_p) and _is_zero_price(out_p)):
            continue
        # Modelle mit "varies_by_provider" koennen je nach Upstream kostenpflichtig sein -> nur wenn eindeutig free/0
        if pricing.get("varies_by_provider") and "free" not in model_id.lower() and "stealth" not in model_id.lower():
            continue

        name = str(m.get("name") or model_id).strip()
        desc = str(m.get("description") or "").strip()
        ctx = int(m.get("context_window") or m.get("context_length") or 0)
        max_out = int(m.get("max_tokens") or 0)
        tags = [str(t).lower() for t in (m.get("tags") or [])]
        tools_ok = "tool-use" in tags or "tools" in tags
        reasoning_ok = "reasoning" in tags
        has_vision = "vision" in tags or "file-input" in tags
        release_date = _epoch_to_date(m.get("released") or m.get("created"))
        days_since_release = _parse_iso_date_days_ago(release_date, now_dt)

        is_codename = _is_codename_model(model_id, name, desc)
        tier = _classify_gateway_tier(
            is_codename=is_codename,
            days_since_release=days_since_release,
        )

        results.append({
            "key": f"vercel_gateway::{model_id}",
            "provider": "vercel_gateway",
            "provider_label": "Vercel AI Gateway",
            "model_id": model_id,
            "name": name,
            "description": desc[:260],
            "tier": tier,
            "is_codename": is_codename,
            "context_length": ctx,
            "max_output": max_out,
            "release_date": release_date,
            "expires_at": None,
            "days_since_release": days_since_release,
            "fresh_drop": days_since_release is not None and days_since_release <= FRESH_DROP_MAX_DAYS,
            "tools_supported": tools_ok,
            "reasoning_supported": reasoning_ok,
            "vision_supported": has_vision,
            "open_weights": False,
            "rate_limit_hint": "Vercel AI Gateway 0-$-Endpunkt (oft Fruehstart fuer neue Codenamen)",
            "privacy_note": "Kostenlose Preview-/Codename-Endpunkte koennen Prompts speichern",
            "base_url": "https://ai-gateway.vercel.sh/v1",
            "opencode_ref": f"vercel/{model_id}",
            "source_url": "https://vercel.com/ai-gateway",
        })
    return results


def parse_openrouter_models(payload: Any, now_dt: datetime.datetime) -> List[Dict[str, Any]]:
    rows = payload.get("data", []) if isinstance(payload, dict) else []
    results: List[Dict[str, Any]] = []
    for m in rows:
        if not isinstance(m, dict):
            continue
        model_id = str(m.get("id") or "").strip()
        if not model_id:
            continue
        pricing = m.get("pricing") or {}
        if not (_is_zero_price(pricing.get("prompt")) and _is_zero_price(pricing.get("completion"))):
            continue

        name = str(m.get("name") or model_id).strip()
        desc = str(m.get("description") or "").strip()
        ctx = int(m.get("context_length") or 0)
        top_prov = m.get("top_provider") or {}
        max_out = int(top_prov.get("max_completion_tokens") or 0)
        supported_params = m.get("supported_parameters") or []
        tools_ok = "tools" in supported_params
        reasoning_ok = "reasoning" in supported_params or "include_reasoning" in supported_params
        arch = m.get("architecture") or {}
        in_mods = arch.get("input_modalities") or ["text"]
        has_vision = any("image" in str(mod).lower() for mod in in_mods)
        release_date = _epoch_to_date(m.get("created"))
        days_since_release = _parse_iso_date_days_ago(release_date, now_dt)

        is_codename = (
            not model_id.endswith(":free")
            and model_id != "openrouter/free"
            and _is_codename_model(model_id, name, desc)
        )
        is_shared = not is_codename
        tier = _classify_gateway_tier(
            is_codename=is_codename,
            days_since_release=days_since_release,
            is_shared_pool=is_shared,
        )

        results.append({
            "key": f"openrouter::{model_id}",
            "provider": "openrouter",
            "provider_label": "OpenRouter",
            "model_id": model_id,
            "name": name,
            "description": desc[:260],
            "tier": tier,
            "is_codename": is_codename,
            "context_length": ctx,
            "max_output": max_out,
            "release_date": release_date,
            "expires_at": None,
            "days_since_release": days_since_release,
            "fresh_drop": (not is_shared) and days_since_release is not None and days_since_release <= FRESH_DROP_MAX_DAYS,
            "tools_supported": tools_ok,
            "reasoning_supported": reasoning_ok,
            "vision_supported": has_vision,
            "open_weights": False,
            "rate_limit_hint": (
                "Anonymer OpenRouter Codename-Test"
                if is_codename
                else "Shared Free-Pool (~20 RPM / 50–1000 RPD je nach Guthaben)"
            ),
            "privacy_note": "Free-Pool loggt Prompts laut OpenRouter-Provider-Policy",
            "base_url": "https://openrouter.ai/api/v1",
            "opencode_ref": f"openrouter/{model_id}",
            "source_url": f"https://openrouter.ai/{model_id}",
        })
    return results


def parse_kilo_gateway_models(
    payload: Any,
    now_dt: datetime.datetime,
    openrouter_free_ids: Optional[Set[str]] = None,
) -> List[Dict[str, Any]]:
    rows = payload.get("data", []) if isinstance(payload, dict) else []
    or_ids = openrouter_free_ids or set()
    results: List[Dict[str, Any]] = []
    for m in rows:
        if not isinstance(m, dict):
            continue
        model_id = str(m.get("id") or "").strip()
        if not model_id:
            continue
        pricing = m.get("pricing") or {}
        is_zero = _is_zero_price(pricing.get("prompt")) and _is_zero_price(pricing.get("completion"))
        is_free_tag = model_id.endswith(":free") or model_id.endswith("-free") or model_id == "kilo-auto/free"
        if not (is_zero or is_free_tag):
            continue

        is_mirrored_or = model_id in or_ids or model_id == "openrouter/free"
        if is_mirrored_or and or_ids:
            continue

        name = str(m.get("name") or model_id).strip()
        desc = str(m.get("description") or "").strip()
        ctx = int(m.get("context_length") or 0)
        top_prov = m.get("top_provider") or {}
        max_out = int(top_prov.get("max_completion_tokens") or 0)
        supported_params = m.get("supported_parameters") or []
        tools_ok = "tools" in supported_params
        reasoning_ok = "reasoning" in supported_params or "include_reasoning" in supported_params
        arch = m.get("architecture") or {}
        in_mods = arch.get("input_modalities") or ["text"]
        has_vision = any("image" in str(mod).lower() for mod in in_mods)
        release_date = _epoch_to_date(m.get("created"))
        days_since_release = _parse_iso_date_days_ago(release_date, now_dt)

        is_codename = _is_codename_model(model_id, name, desc)
        tier = _classify_gateway_tier(
            is_codename=is_codename,
            days_since_release=days_since_release,
            is_shared_pool=is_mirrored_or,
        )

        results.append({
            "key": f"kilo_gateway::{model_id}",
            "provider": "kilo_gateway",
            "provider_label": "Kilo Gateway",
            "model_id": model_id,
            "name": name,
            "description": desc[:260],
            "tier": tier,
            "is_codename": is_codename,
            "context_length": ctx,
            "max_output": max_out,
            "release_date": release_date,
            "expires_at": None,
            "days_since_release": days_since_release,
            "fresh_drop": days_since_release is not None and days_since_release <= FRESH_DROP_MAX_DAYS,
            "tools_supported": tools_ok,
            "reasoning_supported": reasoning_ok,
            "vision_supported": has_vision,
            "open_weights": False,
            "rate_limit_hint": (
                "Kilo Partner- / Codename-Kontingent (ohne OpenRouter-Pool)"
                if tier != "shared_pool"
                else "Gespiegelter OpenRouter Free-Pool"
            ),
            "privacy_note": "Kilo Free-Tiers koennen Prompts fuers Training nutzen",
            "base_url": "https://api.kilo.ai/api/gateway",
            "opencode_ref": f"kilo/{model_id}",
            "source_url": "https://kilo.ai/",
        })
    return results


def _extract_aipromonow_objects(html_text: str) -> List[Dict[str, Any]]:
    """Extrahiert strukturierte Promo- und Checkin-Objekte aus Next.js RSC-Chunks."""
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', html_text, re.S)
    joined = "".join(chunks).replace('\\"', '"').replace("\\\\", "\\")
    decoder = json.JSONDecoder()
    found: List[Dict[str, Any]] = []
    seen_slugs: Set[str] = set()

    # Suche nach eingebetteten JSON-Objekten mit slug + title
    last_end = 0
    for m in re.finditer(r'"id"\s*:\s*"(?:promo|checkin)_', joined):
        hit = m.start()
        if hit < last_end:
            continue
        # Finde die umschliessende oeffnende geschweifte Klammer (bis 3000 Zeichen rueckwaerts,
        # da seoTitle/seoDescription vor "id" stehen koennen)
        search_start = max(0, hit - 3000)
        brace = joined.rfind("{", search_start, hit + 1)
        obj = None
        while brace >= search_start:
            try:
                candidate, end = decoder.raw_decode(joined, brace)
                if isinstance(candidate, dict) and candidate.get("slug") and candidate.get("title"):
                    obj = candidate
                    last_end = end
                    break
            except Exception:
                pass
            brace = joined.rfind("{", search_start, brace)
        if obj is None:
            continue
        slug = str(obj.get("slug") or "").strip()
        if slug and slug not in seen_slugs:
            seen_slugs.add(slug)
            found.append(obj)

    # Ergaenze zusaetzlich Schema.org JSON-LD ItemList (Top-Featured-Promos, sehr stabil)
    lds = re.findall(
        r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        html_text,
        re.S | re.I,
    )
    for ld in lds:
        if "ItemList" not in ld:
            continue
        try:
            parsed = json.loads(ld)
            blocks = parsed if isinstance(parsed, list) else [parsed]
            for blk in blocks:
                if not isinstance(blk, dict) or blk.get("@type") != "ItemList":
                    continue
                for el in blk.get("itemListElement") or []:
                    if not isinstance(el, dict):
                        continue
                    url = str(el.get("url") or "").strip()
                    name = str(el.get("name") or "").strip()
                    slug = url.rstrip("/").split("/")[-1] if url else ""
                    if slug and name and slug not in seen_slugs:
                        seen_slugs.add(slug)
                        found.append({
                            "slug": slug,
                            "title": name,
                            "content": "",
                            "claimUrl": url,
                            "state": "live",
                        })
        except Exception:
            continue

    return found


def parse_aipromonow_html(html_text: str, now_dt: datetime.datetime) -> List[Dict[str, Any]]:
    if not isinstance(html_text, str) or not html_text.strip():
        return []
    raw_items = _extract_aipromonow_objects(html_text)
    results: List[Dict[str, Any]] = []

    for obj in raw_items:
        slug = str(obj.get("slug") or "").strip()
        title = str(obj.get("title") or "").strip()
        if not slug or not title:
            continue
        state = str(obj.get("state") or "live").lower()
        if state and state not in ("live", "active"):
            continue
        expires_at = str(obj.get("expiresAt") or "").strip()[:10] or None
        if _is_expired(expires_at, now_dt):
            continue

        content = str(obj.get("content") or obj.get("summary") or "").strip()
        reward = str(obj.get("rewardLabel") or "").strip()
        haystack = f"{title} {content} {reward}".lower()

        # Bezahlte Rabattaktionen/Hardware-Bundles herausfiltern
        if any(ex in haystack for ex in _PROMO_EXCLUDE_KEYWORDS):
            continue
        if not any(pos in haystack for pos in _PROMO_POSITIVE_KEYWORDS):
            continue

        # Kontextgroesse aus Text schaetzen falls genannt (z.B. "256K context" oder "1M context")
        ctx = 0
        m_ctx = re.search(r"(\d+(?:\.\d+)?)\s*([km])\s*(?:context|ctx)", haystack)
        if m_ctx:
            val = float(m_ctx.group(1))
            unit = m_ctx.group(2)
            ctx = int(val * (1024 * 1024 if unit == "m" else 1024))

        starts_at = (
            str(obj.get("startsAt") or "").strip()[:10]
            or str(obj.get("updatedAt") or "").strip()[:10]
            or None
        )
        days_since = _parse_iso_date_days_ago(starts_at, now_dt)
        claim_url = str(obj.get("claimUrl") or "").strip()
        promo_page = f"https://www.aipromonow.com/en/promos/{slug}"
        tool_name = str(obj.get("toolName") or "").strip()
        expiry_hint = f"Befristete Aktion bis {expires_at}" if expires_at else "Befristete Free-Tier- / Token-Aktion"
        if reward:
            expiry_hint = f"{reward} · {expiry_hint}"

        results.append({
            "key": f"aipromonow::{slug}",
            "provider": "aipromonow",
            "provider_label": f"AIPromoNow ({tool_name})" if tool_name else "AIPromoNow",
            "model_id": slug,
            "name": title,
            "description": content[:300] if content else reward,
            "tier": "curated_promo",
            "is_codename": False,
            "context_length": ctx,
            "max_output": 0,
            "release_date": starts_at,
            "expires_at": expires_at,
            "days_since_release": days_since,
            "fresh_drop": days_since is not None and days_since <= FRESH_DROP_MAX_DAYS,
            "tools_supported": any(k in haystack for k in ("mcp", "tool", "agent", "coding", "api", "flash", "reasoning")),
            "reasoning_supported": "reasoning" in haystack or "flash" in haystack,
            "vision_supported": "vision" in haystack or "multimodal" in haystack,
            "open_weights": False,
            "rate_limit_hint": expiry_hint,
            "privacy_note": "Externe Anbieter-Promo — Bedingungen & ggf. Zahlungskarte auf Zielseite pruefen",
            "base_url": claim_url or promo_page,
            "opencode_ref": claim_url or promo_page,
            "source_url": promo_page,
        })

    return results[:20]


def _tier_sort_rank(tier: str) -> int:
    return {
        "fresh_drop": 0,
        "curated_promo": 1,
        "codename_test": 2,
        "gateway_exclusive": 3,
        "shared_pool": 4,
    }.get(tier, 5)


def _sort_models(models: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return sorted(
        models,
        key=lambda m: (
            0 if m.get("is_new") else 1,
            _tier_sort_rank(str(m.get("tier") or "")),
            m.get("days_since_release") if m.get("days_since_release") is not None else 9999,
            -(int(m.get("context_length") or 0)),
        ),
    )


def _notify_new_free_tiers(new_models: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not new_models:
        return None
    try:
        from backend.runtime_hooks import resolve_hook
        _submit_ceo_briefing = resolve_hook("backend.internet_watchdog", "_submit_ceo_briefing")
    except Exception as exc:
        logger.warning("[FreeTierRadar] CEO-Briefing-Import fehlgeschlagen: %s", exc)
        return None
    tier_labels = {
        "fresh_drop": "FRISCHER DROP",
        "curated_promo": "AKTIONS-DEAL",
        "codename_test": "CODENAME-TEST",
        "gateway_exclusive": "GATEWAY-EXKLUSIV",
        "shared_pool": "SHARED-POOL",
    }
    lines = [
        f"🚀 <b>[Free-Tier-Radar]</b> {len(new_models)} neue 0-$-Modelle / Promos erkannt:\n"
    ]
    for m in new_models[:6]:
        ctx_k = int(m.get("context_length") or 0) // 1024
        ctx_str = f"{ctx_k}k" if ctx_k > 0 else "Promo"
        tier_lbl = tier_labels.get(str(m.get("tier") or ""), "FREE")
        clean_name = str(m.get("name") or m.get("model_id")).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        exp = f" · bis {m['expires_at']}" if m.get("expires_at") else ""
        lines.append(
            f"• <b>[{tier_lbl}]</b> {clean_name} (<code>{m['model_id']}</code>)\n"
            f"  Quelle: {m['provider_label']} · Kontext: {ctx_str}{exp}"
        )
    if len(new_models) > 6:
        lines.append(f"\n<i>... und {len(new_models) - 6} weitere im Watchdog-Tab Free-Tier.</i>")

    return _submit_ceo_briefing(
        "\n".join(lines),
        priority="P0",
        source="free_tier_radar",
        metadata={"new_count": len(new_models), "models": [m["key"] for m in new_models[:10]]},
    )


def run_free_tier_scan(
    force: bool = False,
    *,
    state_file: Optional[str] = None,
    fetcher: Optional[Callable[[str, float], Any]] = None,
    html_fetcher: Optional[Callable[[str, float], str]] = None,
) -> Dict[str, Any]:
    """
    Fragt alle aktivierten Free-Tier-Quellen parallel ab, berechnet Diffs (Neu / Beendet),
    speichert den Zustand atomar und schickt bei neuen Drops ggf. ein P0-Briefing.
    """
    state = load_free_tier_state(state_file)
    cfg = state["config"]
    now_ts = time.time()
    now_dt = datetime.datetime.now(tz=datetime.timezone.utc)
    now_iso = datetime.datetime.now().isoformat()

    if not force:
        if not cfg.get("enabled", True):
            return {"status": "paused", "skipped": True, **get_free_tier_snapshot(state_file)}
        interval_s = max(15, int(cfg.get("interval_minutes", 60))) * 60
        last_ts = float(state.get("last_scan_ts") or 0.0)
        if last_ts > 0 and (now_ts - last_ts) < interval_s:
            return {"status": "cached", "skipped": True, **get_free_tier_snapshot(state_file)}

    json_fetch_fn = fetcher or _default_fetch_json
    text_fetch_fn = html_fetcher or (fetcher if fetcher is not None else _default_fetch_text)
    sources_cfg = cfg.get("sources") or {}
    source_status: Dict[str, Dict[str, Any]] = {}
    scanned_providers: Set[str] = set()

    source_defs = [
        ("opencode_zen", "OpenCode Zen", OPENCODE_ZEN_URL, "json"),
        ("vercel_gateway", "Vercel AI Gateway", VERCEL_GATEWAY_URL, "json"),
        ("kilo_gateway", "Kilo Gateway", KILO_GATEWAY_URL, "json"),
        ("aipromonow", "AIPromoNow", AIPROMONOW_URL, "html"),
        ("openrouter", "OpenRouter", OPENROUTER_MODELS_URL, "json"),
    ]

    raw_results: Dict[str, Tuple[bool, Any, int, Optional[str]]] = {}

    def _fetch_one(src_key: str, url: str, kind: str) -> Tuple[str, bool, Any, int, Optional[str]]:
        t0 = time.perf_counter()
        try:
            payload = text_fetch_fn(url, 15.0) if kind == "html" else json_fetch_fn(url, 15.0)
            return src_key, True, payload, int((time.perf_counter() - t0) * 1000), None
        except Exception as exc:
            logger.warning("[FreeTierRadar] Fehler bei %s (%s): %s", src_key, url, exc)
            return src_key, False, None, int((time.perf_counter() - t0) * 1000), str(exc)[:90]

    active_defs = [(k, lbl, u, kind) for (k, lbl, u, kind) in source_defs if sources_cfg.get(k, True)]
    for k, lbl, u, _kind in source_defs:
        if not sources_cfg.get(k, True):
            source_status[k] = {
                "label": lbl,
                "url": u,
                "ok": True,
                "enabled": False,
                "count": 0,
                "latency_ms": 0,
                "checked_at": now_iso,
                "message": "Deaktiviert",
            }

    if active_defs:
        with ThreadPoolExecutor(max_workers=len(active_defs)) as pool:
            futs = [pool.submit(_fetch_one, k, u, kind) for (k, _lbl, u, kind) in active_defs]
            for fut in futs:
                k, ok, payload, dt_ms, err = fut.result()
                raw_results[k] = (ok, payload, dt_ms, err)

    def _finalize(
        src_key: str,
        label: str,
        url: str,
        parser: Callable[[Any], List[Dict[str, Any]]],
    ) -> List[Dict[str, Any]]:
        if src_key not in raw_results:
            return []
        ok, payload, dt_ms, err = raw_results[src_key]
        if not ok:
            source_status[src_key] = {
                "label": label,
                "url": url,
                "ok": False,
                "enabled": True,
                "count": 0,
                "latency_ms": dt_ms,
                "checked_at": now_iso,
                "message": f"Fehler: {err}",
            }
            return []
        try:
            parsed = parser(payload)
            scanned_providers.add(src_key)
            source_status[src_key] = {
                "label": label,
                "url": url,
                "ok": True,
                "enabled": True,
                "count": len(parsed),
                "latency_ms": dt_ms,
                "checked_at": now_iso,
                "message": f"OK ({len(parsed)} Eintraege)",
            }
            return parsed
        except Exception as exc:
            logger.warning("[FreeTierRadar] Parse-Fehler bei %s: %s", src_key, exc)
            source_status[src_key] = {
                "label": label,
                "url": url,
                "ok": False,
                "enabled": True,
                "count": 0,
                "latency_ms": dt_ms,
                "checked_at": now_iso,
                "message": f"Parse-Fehler: {str(exc)[:80]}",
            }
            return []

    opencode_models = _finalize(
        "opencode_zen",
        "OpenCode Zen",
        OPENCODE_ZEN_URL,
        lambda p: parse_opencode_zen_models(p, now_dt),
    )
    vercel_models = _finalize(
        "vercel_gateway",
        "Vercel AI Gateway",
        VERCEL_GATEWAY_URL,
        lambda p: parse_vercel_gateway_models(p, now_dt),
    )
    openrouter_models = _finalize(
        "openrouter",
        "OpenRouter",
        OPENROUTER_MODELS_URL,
        lambda p: parse_openrouter_models(p, now_dt),
    )
    openrouter_free_ids = {m["model_id"] for m in openrouter_models}
    kilo_models = _finalize(
        "kilo_gateway",
        "Kilo Gateway",
        KILO_GATEWAY_URL,
        lambda p: parse_kilo_gateway_models(p, now_dt, openrouter_free_ids),
    )
    aipromonow_items = _finalize(
        "aipromonow",
        "AIPromoNow",
        AIPROMONOW_URL,
        lambda p: parse_aipromonow_html(p, now_dt) if isinstance(p, str) else [],
    )

    prev_models_by_key: Dict[str, Dict[str, Any]] = {
        m["key"]: m for m in state.get("models", []) if isinstance(m, dict) and m.get("key")
    }
    combined: List[Dict[str, Any]] = []
    combined.extend(opencode_models)
    combined.extend(vercel_models)
    combined.extend(kilo_models)
    combined.extend(aipromonow_items)
    combined.extend(openrouter_models)

    for src_key in ALL_SOURCE_KEYS:
        if sources_cfg.get(src_key, True) and src_key not in scanned_providers:
            for prev_m in prev_models_by_key.values():
                if prev_m.get("provider") == src_key:
                    preserved = dict(prev_m)
                    preserved["stale"] = True
                    combined.append(preserved)

    dismissed_set: Set[str] = set(str(k) for k in (state.get("dismissed_keys") or []) if k)
    if dismissed_set:
        combined = [m for m in combined if m.get("key") not in dismissed_set]

    seen_models: Dict[str, str] = dict(state.get("seen_models") or {})
    is_initial_scan = len(seen_models) == 0
    new_models: List[Dict[str, Any]] = []
    active_keys: Set[str] = set()

    for m in combined:
        k = m["key"]
        active_keys.add(k)
        first_seen = seen_models.get(k)
        if not first_seen:
            seen_models[k] = now_iso
            first_seen = now_iso
            m["is_new"] = not is_initial_scan
            if not is_initial_scan:
                new_models.append(m)
        else:
            m["is_new"] = False
        m["first_seen_at"] = first_seen
        days_tracked = _parse_iso_date_days_ago(first_seen, now_dt)
        m["days_tracked"] = days_tracked if days_tracked is not None else 0

    removed_recently: List[Dict[str, Any]] = list(state.get("removed_recently") or [])
    for prev_k, prev_m in prev_models_by_key.items():
        if prev_m.get("provider") in scanned_providers and prev_k not in active_keys:
            removed_recently.insert(0, {
                "key": prev_k,
                "provider": prev_m.get("provider"),
                "provider_label": prev_m.get("provider_label"),
                "model_id": prev_m.get("model_id"),
                "name": prev_m.get("name"),
                "tier": prev_m.get("tier"),
                "context_length": prev_m.get("context_length", 0),
                "first_seen_at": prev_m.get("first_seen_at"),
                "removed_at": now_iso,
            })

    dedup_removed: List[Dict[str, Any]] = []
    seen_rem: Set[str] = set()
    for item in removed_recently:
        rk = str(item.get("key") or "")
        if rk and rk not in seen_rem and rk not in active_keys:
            seen_rem.add(rk)
            dedup_removed.append(item)
        if len(dedup_removed) >= 25:
            break

    sorted_models = _sort_models(combined)
    state["schema_version"] = 2
    state["models"] = sorted_models
    state["seen_models"] = seen_models
    state["removed_recently"] = dedup_removed
    state["source_status"] = source_status
    state["last_scan"] = now_iso
    state["last_scan_ts"] = now_ts
    state["last_new_keys"] = [m["key"] for m in new_models]

    save_free_tier_state(state, state_file)

    notified_count = 0
    if new_models and cfg.get("notify_on_new", True):
        min_ctx = int(cfg.get("min_context_k", 64)) * 1000
        excl_shared = bool(cfg.get("notify_exclude_shared_pool", True))
        alert_candidates = [
            m for m in new_models
            if (m.get("tier") == "curated_promo" or int(m.get("context_length") or 0) >= min_ctx)
            and (not excl_shared or m.get("tier") != "shared_pool")
        ]
        if alert_candidates:
            _notify_new_free_tiers(alert_candidates)
            notified_count = len(alert_candidates)

    snapshot = _build_snapshot_response(state)
    snapshot["status"] = "success"
    snapshot["new_drops_count"] = len(new_models)
    snapshot["notified_count"] = notified_count
    return snapshot


def _build_snapshot_response(state: Dict[str, Any]) -> Dict[str, Any]:
    models = state.get("models") or []
    fresh_count = sum(1 for m in models if m.get("tier") == "fresh_drop")
    curated_count = sum(1 for m in models if m.get("tier") == "curated_promo")
    codename_count = sum(1 for m in models if m.get("tier") == "codename_test")
    exclusive_count = sum(1 for m in models if m.get("tier") == "gateway_exclusive")
    shared_count = sum(1 for m in models if m.get("tier") == "shared_pool")
    new_count = sum(1 for m in models if m.get("is_new"))
    return {
        "never_scanned": not bool(state.get("last_scan")),
        "last_scan": state.get("last_scan"),
        "config": state.get("config", DEFAULT_CONFIG),
        "source_status": state.get("source_status") or {},
        "counts": {
            "total": len(models),
            "fresh_drop": fresh_count,
            "curated_promo": curated_count,
            "codename_test": codename_count,
            "gateway_exclusive": exclusive_count,
            "shared_pool": shared_count,
            "new_since_last": new_count,
            "removed_recently": len(state.get("removed_recently") or []),
            "dismissed": len(state.get("dismissed_keys") or []),
        },
        "models": models,
        "removed_recently": state.get("removed_recently") or [],
        "tracker_links": TRACKER_LINKS,
    }


def get_free_tier_snapshot(state_file: Optional[str] = None) -> Dict[str, Any]:
    state = load_free_tier_state(state_file)
    return _build_snapshot_response(state)
