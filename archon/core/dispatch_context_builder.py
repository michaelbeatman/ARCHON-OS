# -*- coding: utf-8 -*-
"""Blocking dispatch context assembly and chat-history truncation helpers.

Pure dependency-injected leaf module: zero ``backend.*`` or ``archon.routers.*``
imports, zero import cycles. All runtime ports are supplied via ``cd``.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
from typing import Any, Dict, List

logger = logging.getLogger("archon.core_dispatcher")


def build_dispatch_context_sync_impl(
    cd: Any,
    prompt: str,
    agent_id: str,
    task_id: str,
    system_prompt: str,
    model: str,
    *,
    profiles_dir: str,
) -> Dict[str, Any]:
    """D08/H-08-1: gather all blocking context sources in a single worker thread."""
    result: Dict[str, Any] = {
        "prefetch_addon": "",
        "effective_prompt_info": None,
        "prompt_version_info": None,
        "core_mem_addon": "",
        "system_prompt": system_prompt,
        "model": model,
        "soul_tier_info": {
            "tier": "compact",
            "chars": 0,
            "injected": False,
            "pin_ok": False,
            "error_code": "",
        },
    }

    # 1. Speculative prefetching (CRM/ERP/Learnings)
    try:
        p_res = cd._ctx_prefetch_for_task(prompt, agent_id=agent_id)
        p_items = p_res.get("cached_items", {}) if isinstance(p_res, dict) else {}
        p_lines: List[str] = []
        if "crm_contact" in p_items:
            c = p_items["crm_contact"]
            p_lines.append(
                f"- CRM-Kontakt: {c.get('first_name', '')} {c.get('last_name', '')} "
                f"({c.get('email', '')}) [Firma: {c.get('company', 'Unbekannt')}]"
            )
        if "erp_doc" in p_items:
            d = p_items["erp_doc"]
            p_lines.append(
                f"- ERP-Dokument: {d.get('doc_number', '')} ({d.get('type', '')}) "
                f"[Status: {d.get('status', '')}]"
            )
        if p_lines:
            result["prefetch_addon"] = (
                "\n\n### [SPEKULATIV VORGELADENE KONTEXT-DATEN]:\n" + "\n".join(p_lines)
            )
    except Exception as pf_err:
        logger.debug("[Dispatcher] Spekulatives Prefetching uebersprungen: %s", pf_err)

    # 2. Prompt-Registry & Canary-Routing
    try:
        eff = cd._ctx_get_effective_prompt(agent_id, task_id)
        if eff and eff.get("prompt"):
            registry_prompt = eff["prompt"]
            if registry_prompt not in result["system_prompt"]:
                result["system_prompt"] = f"{registry_prompt}\n\n{result['system_prompt']}"
            result["effective_prompt_info"] = eff
            result["prompt_version_info"] = {
                "agent_id": agent_id,
                "version": str(
                    eff.get("version_num")
                    or eff.get("version")
                    or eff.get("prompt_version")
                    or ""
                ),
                "canary": bool(eff.get("is_canary") or eff.get("canary") or False),
                "canary_percentage": eff.get("canary_percentage"),
                "prompt_hash": hashlib.sha256(
                    str(eff.get("prompt") or "").encode("utf-8")
                ).hexdigest(),
                "prompt_chars": len(str(eff.get("prompt") or "")),
                "model": eff.get("model") or "",
                "resolved": True,
            }
            if eff.get("model") and not result["model"]:
                result["model"] = eff["model"]
    except Exception as pr_err:
        logger.debug("[Dispatcher] Prompt-Registry Lookup uebersprungen: %s", pr_err)

    # 3. Core Working Memory
    try:
        cm_xml = cd._ctx_compile_core_memory(agent_id=agent_id)
        if cm_xml:
            result["core_mem_addon"] = f"\n\n{cm_xml}"
    except Exception as cm_err:
        logger.debug("[Dispatcher] Core-Memory-Injection uebersprungen: %s", cm_err)

    # 4. Bandit Model Router (opt-in via auto/bandit)
    if result["model"] in ("auto/bandit", "auto/best-bandit"):
        try:
            b_res = cd._ctx_select_bandit_model()
            if b_res.get("enabled") and b_res.get("selected_model"):
                result["model"], result["bandit_model_recheck"] = cd._recheck_bandit_model(
                    agent_id, str(result["model"]), b_res
                )
        except Exception as bn_err:
            logger.debug("[Dispatcher] Bandit-Router Auswahl uebersprungen: %s", bn_err)

    # 5. 3-Tier-SOUL context injection
    try:
        soul, format_block_fn, already_injected_fn = cd._ctx_soul_helpers(agent_id)
        result["soul_tier_info"] = {
            "tier": str(soul.get("tier") or "compact"),
            "chars": len(str(soul.get("text") or "")),
            "pin_ok": bool(soul.get("pin_ok")),
            "error_code": str(soul.get("error_code") or ""),
            "injected": False,
        }
        if soul.get("pin_ok"):
            soul_block = format_block_fn(soul.get("tier"), soul.get("text"))
            if soul_block and not already_injected_fn(result["system_prompt"]):
                result["system_prompt"] = f"{result['system_prompt']}\n\n{soul_block}"
                result["soul_tier_info"]["injected"] = True
    except Exception as soul_err:
        logger.debug("[Dispatcher] SOUL-Tier-Kontext nicht verfuegbar: %s", soul_err)

    # 6. Dedupe negative scope against role SSOT
    try:
        profiles_path = os.path.join(profiles_dir, "agent_profiles.json")
        with open(profiles_path, "r", encoding="utf-8") as fh:
            profiles = json.load(fh)
        prof = next((p for p in profiles if p.get("id") == agent_id), None)
        if prof:
            result["system_prompt"] = cd._dedupe_negative_scope(result["system_prompt"], prof)
    except Exception as neg_err:
        logger.debug("[Dispatcher] Negativscope-Normalisierung uebersprungen: %s", neg_err)

    return result


def chat_history_with_marker_impl(
    cd: Any, history: Any, limit: int, *, artifact: str
) -> List[Dict[str, Any]]:
    """C12 (11-03): ensure truncated chat history always carries a visible marker."""
    cap = max(1, int(limit))
    try:
        return list(cd._chat_history_marker_port(history, cap, artifact=artifact))
    except Exception as hist_exc:
        logger.warning(
            "[Dispatcher] History-Dropped-Marker nicht verfuegbar (%s) — inline-Marker wird gesetzt",
            hist_exc,
        )
        regular = [m for m in (history or []) if isinstance(m, dict)]
        dropped = max(0, len(regular) - cap)
        kept: List[Dict[str, Any]] = [
            {
                "role": str(m.get("role") or ""),
                "content": cd._mark_truncated(m.get("content", ""), 8000, artifact=artifact),
            }
            for m in regular[-cap:]
        ]
        if dropped:
            kept.insert(
                0,
                {
                    "role": "system",
                    "content": (
                        f"[CHAT-HISTORY GEKÜRZT: {dropped} ältere Turns entfernt — "
                        f"Vollversion im Session-Store ({artifact})]"
                    ),
                },
            )
        return kept


def build_chat_history_turns_impl(
    cd: Any, history: Any, limit: int, *, artifact: str
) -> List[Dict[str, str]]:
    """C12 (11-03): convert truncated history into safe chat turns."""
    turns: List[Dict[str, str]] = []
    for h in cd._chat_history_with_marker(history, limit, artifact=artifact):
        if not isinstance(h, dict):
            continue
        r = str(h.get("role", "")).strip().lower()
        c = str(h.get("content", "") or "").strip()
        if r == "system" and (cd._is_compaction_summary_turn(h) or "GEKÜRZT" in c):
            turns.append({"role": "system", "content": c})
        elif r in ("user", "assistant") and c:
            turns.append({"role": r, "content": c})
    return turns
