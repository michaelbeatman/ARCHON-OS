"""Bridge module for plugins/arcx/ceo-cadre-governance/handler.py (ARCX v1.1 python_module)."""
from __future__ import annotations

import importlib.util
import logging
import os
from typing import Any, Dict, Optional

_HANDLER_PATH = os.path.join(os.path.dirname(__file__), "ceo-cadre-governance", "handler.py")
_RAG_PATH = os.path.join(os.path.dirname(__file__), "ceo-cadre-governance", "library_rag.py")
_UNIFIER_PATH = os.path.join(os.path.dirname(__file__), "ceo-cadre-governance", "approval_unifier.py")
_MOD: Any = None
_RAG_MOD: Any = None
logger = logging.getLogger("archon.ceo_cadre_governance")
_UNIFIER_MOD: Any = None


def _load() -> Any:
    global _MOD
    if _MOD is None:
        spec = importlib.util.spec_from_file_location("_arcx_ceo_cadre_governance", _HANDLER_PATH)
        if spec is None or spec.loader is None:
            raise ImportError(f"Handler nicht gefunden: {_HANDLER_PATH}")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _MOD = mod
    return _MOD


def _load_rag() -> Any:
    global _RAG_MOD
    if _RAG_MOD is None:
        spec = importlib.util.spec_from_file_location("_arcx_library_rag", _RAG_PATH)
        if spec is None or spec.loader is None:
            raise ImportError(f"LibraryRAG nicht gefunden: {_RAG_PATH}")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _RAG_MOD = mod
    return _RAG_MOD


def _load_unifier() -> Any:
    global _UNIFIER_MOD
    if _UNIFIER_MOD is None:
        spec = importlib.util.spec_from_file_location("_arcx_approval_unifier", _UNIFIER_PATH)
        if spec is None or spec.loader is None:
            raise ImportError(f"ApprovalUnifier nicht gefunden: {_UNIFIER_PATH}")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _UNIFIER_MOD = mod
    return _UNIFIER_MOD


def list_unified_requests(base_requests: list, *, status: Optional[str] = None, domain: Optional[str] = None) -> list:
    return _load_unifier().list_unified_requests(base_requests, status=status, domain=domain)


def decide_unified_request(request_id: str, decision: str, actor: str = "operator", reason: str = "") -> Optional[Dict[str, Any]]:
    return _load_unifier().decide_unified_request(request_id, decision, actor=actor, reason=reason)


def get_ceo_cadre_prompt(agent_id: str) -> str:
    mod = _load()
    aid = str(agent_id or "").strip()
    apex = aid in mod._apex_ids()
    prompt = mod.CEO_CADRE_PROTOCOL_PROMPT if apex or aid in mod.AUTHORIZED_PROPOSERS else ""
    from backend.arcx_self_service import prompt_for

    return prompt + (mod.APEX_STATUS_PROMPT if apex else "") + prompt_for(aid)


def build_library_rag_context(user_msg: str = "") -> str:
    try:
        return str(_load_rag().build_library_rag_context(user_msg) or "")
    except Exception:
        return ""


def enrich_chat_system_prompt(
    system_prompt: str, agent_id: str, akte_content: Optional[str], user_msg: str = ""
) -> str:
    if not akte_content:
        try:
            from archon.routers.hr import _build_initial_personalakte_md
            akte_content = _build_initial_personalakte_md(agent_id)
        except Exception:
            akte_content = ""
    if akte_content:
        system_prompt += f"\n\n[OBSIDIAN PERSONALAKTE & STATUS]\n{akte_content}\n"
    try:
        system_prompt += _load_rag().build_library_rag_context(user_msg)
    except Exception:
        pass
    try:
        system_prompt += get_ceo_cadre_prompt(agent_id)
    except Exception:
        pass
    return system_prompt


def append_cadre_receipt(receipts: list, reply_text: str, agent_id: str) -> None:
    try:
        from backend.arcx_self_service import receipt_for

        switched = receipt_for(reply_text, agent_id)
        if switched:
            receipts.append(switched)
    except Exception as exc:
        logger.error("[ARCX] Aktivierung fehlgeschlagen: %s", exc)
        if "arcx_activate" in str(reply_text):
            receipts.append(f"❌ BAUSTEIN NICHT EINGESCHALTET: interner Fehler ({type(exc).__name__}).")
    try:
        notice = extract_and_propose_from_text(reply_text, agent_id)
        if notice:
            receipts.append(notice.strip())
    except Exception as exc:
        logger.error("[CEO-Cadre] Antwort nicht verarbeitet: %s", exc)
        if "cadre_proposal" in str(reply_text):
            receipts.append(f"❌ PROFILSTATUS NICHT GEÄNDERT: interner Fehler ({type(exc).__name__}).")


def extract_and_propose_from_text(reply_text: str, agent_id: str) -> Optional[str]:
    return _load().extract_and_propose_from_text(reply_text, agent_id)


def apply_approved_cadre_changes(dec: Dict[str, Any], approved_by: str = "operator") -> str:
    return _load().apply_approved_cadre_changes(dec, approved_by=approved_by)


def run_action(params: Dict[str, Any], **_kwargs: Any) -> Dict[str, Any]:
    return _load().propose_cadre_changes(
        changes=params.get("changes") or [],
        reason=str(params.get("reason") or ""),
        proposed_by=str(params.get("proposed_by") or "executive_decision_architect"),
    )
