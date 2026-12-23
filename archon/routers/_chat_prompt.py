"""Prompt eines Chats vorbereiten: Anhaenge, Verlauf, Skills, effektive Nachrichten."""

from __future__ import annotations

import asyncio
import base64
import os
import re
from typing import Any, Dict, List, Optional

from archon.core.runtime import OBSIDIAN_VAULT_DIR, WORKSPACE_DIR, logger
from archon.routers import _chat_store
from archon.routers.skills import build_skills_file_index, find_skill_file


def resolve_effective_prompt_messages(
    messages: List[Dict[str, Any]], agent_id: str, task_id: Optional[str]
) -> List[Dict[str, Any]]:
    """D11/S-11.2: Chat-Stream und LLM-Kernel teilen einen Registry-Chokepoint.

    Der Canary-Entscheid bestimmt den tatsaechlich an den Router gehenden
    System-Prompt — nicht nur Audit-Metadaten.
    """
    from backend import llm_kernel as _llm_kernel

    return _llm_kernel.apply_effective_prompt(messages, agent_id, task_id)

# D08/M10: harte Bytes-/Zeichen-Caps für Anhänge im Chat-Stream. Dateilesen
# und Base64 laufen ausschließlich im Threadpool (asyncio.to_thread).
MAX_ATTACHMENT_BYTES = 5_000_000

MAX_ATTACHMENT_TEXT_CHARS = 4_000

TRUNCATION_MARKER = "\n… [gekürzt: Dateianhang über dem Budget]"


def _read_attachment_capped(path: str, max_bytes: int = MAX_ATTACHMENT_BYTES) -> tuple[bytes, bool]:
    """Liest höchstens ``max_bytes`` + 1 Byte; Rückgabe (bytes, truncated)."""
    with open(path, "rb") as fh:
        raw = fh.read(max(0, int(max_bytes)) + 1)
    return (raw[:max(0, int(max_bytes))], len(raw) > max(0, int(max_bytes)))


def _read_text_attachment_capped(
    path: str, max_chars: int = MAX_ATTACHMENT_TEXT_CHARS
) -> tuple[str, bool]:
    with open(path, "r", encoding="utf-8", errors="ignore") as fh:
        text = fh.read(max(0, int(max_chars)) + 1)
    return (text[:max(0, int(max_chars))], len(text) > max(0, int(max_chars)))


def _effective_prompt_span_info(agent_id: str, task_id: str = "") -> Dict[str, Any]:
    """H19/H25: Registry-Version/Hash/Canary fuer den llm-Span (fail-closed)."""
    try:
        from backend.prompt_registry import prompt_registry

        return dict(prompt_registry.get_effective_prompt(agent_id, task_id or None) or {})
    except Exception:
        return {}


async def _auto_compact_history(session_id: str, model: str) -> Optional[Dict[str, Any]]:
    """M73 Teil 3 + M99: Auto-Kompaktierung gegen das modell-dynamische Kontextfenster."""
    try:
        from archon.routers.context_meter import maybe_auto_compact_session
        _auto = await asyncio.to_thread(maybe_auto_compact_session, session_id, model)
        if _auto.get("compacted"):
            logger.info(
                f"[Chat Stream] Auto-Kompaktierung: Session {session_id} "
                f"{_auto.get('original_tokens')} -> {_auto.get('compacted_tokens')} Tokens "
                f"({_auto.get('saved_pct')}% gespart)"
            )
            return _auto
    except Exception as auto_err:
        logger.warning(f"[Chat Stream] Auto-Kompaktierung uebersprungen: {auto_err}")
    return None


async def _image_attachment(f_path: str, image_blocks: List[Dict[str, Any]], text_attachments: List[str]) -> None:
    """Bettet ein Bild als Vision-Inhalt ein; gekappte Bilder werden im Text markiert."""
    lower_p = f_path.lower()
    try:
        raw_img, img_truncated = await asyncio.to_thread(
            _read_attachment_capped, f_path, MAX_ATTACHMENT_BYTES
        )
        img_b64_bytes = await asyncio.to_thread(base64.b64encode, raw_img)
        img_b64 = img_b64_bytes.decode("utf-8")
        if img_truncated:
            logger.warning(
                "[Chat Stream] Bild %s auf %s Bytes gekappt",
                os.path.basename(f_path), MAX_ATTACHMENT_BYTES,
            )
            text_attachments.append(
                f"\n--- DATEI-INHALT ({os.path.basename(f_path)}) ---"
                f"{TRUNCATION_MARKER}\n--- ENDE DATEI-INHALT ---"
            )
        mime = "image/png"
        if lower_p.endswith(('.jpg', '.jpeg')):
            mime = "image/jpeg"
        elif lower_p.endswith('.webp'):
            mime = "image/webp"
        elif lower_p.endswith('.gif'):
            mime = "image/gif"
        image_blocks.append({
            "type": "image_url",
            "image_url": {"url": f"data:{mime};base64,{img_b64}"}
        })
    except Exception as img_err:
        logger.warning(f"[Chat Stream] Konnte Bild nicht einbetten: {img_err}")


async def _text_attachment(f_path: str, text_attachments: List[str]) -> None:
    try:
        snippet, text_truncated = await asyncio.to_thread(
            _read_text_attachment_capped, f_path, MAX_ATTACHMENT_TEXT_CHARS
        )
        b_name = os.path.basename(f_path)
        suffix = TRUNCATION_MARKER if text_truncated else ""
        text_attachments.append(
            f"\n--- DATEI-INHALT ({b_name}) ---\n{snippet}{suffix}\n--- ENDE DATEI-INHALT ---"
        )
        if text_truncated:
            logger.warning(
                "[Chat Stream] Textdatei %s auf %s Zeichen gekappt",
                b_name, MAX_ATTACHMENT_TEXT_CHARS,
            )
    except Exception as tf_err:
        logger.warning(f"[Chat Stream] Konnte Textdatei nicht lesen: {tf_err}")


async def _message_with_attachments(content_val: str) -> Any:
    """Dateianhänge (bis zu 5 Dateien): Bilder als Vision-Inhalte, Text/Code als Prompt-Inhalt."""
    matches = list(re.finditer(r'\[Datei angehängt:\s*([^\]]+)\]', content_val))
    if not matches:
        return content_val
    clean_text = content_val
    for m in matches:
        clean_text = clean_text.replace(m.group(0), "")
    clean_text = clean_text.strip()

    image_blocks: List[Dict[str, Any]] = []
    text_attachments: List[str] = []
    from utils.path_jail import PathJailError, safe_path_within
    allowed_attach_roots = [
        r for r in (
            WORKSPACE_DIR,
            "/projects" if os.path.exists("/projects") else None,
            os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "static", "uploads"),
            os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "uploads"),
            OBSIDIAN_VAULT_DIR,
        ) if r
    ]
    for m in matches[:5]:
        raw_path = m.group(1).strip()
        f_path = None
        try:
            f_path = safe_path_within(raw_path, allowed_attach_roots, must_exist=True, allow_dirs=False)
        except PathJailError:
            f_path = None
        if f_path and os.path.isfile(f_path):
            lower_p = f_path.lower()
            if lower_p.endswith(('.png', '.jpg', '.jpeg', '.webp', '.gif')):
                await _image_attachment(f_path, image_blocks, text_attachments)
            elif lower_p.endswith(('.txt', '.md', '.json', '.csv', '.py', '.js', '.ts', '.html', '.css', '.yaml', '.yml', '.log')):
                await _text_attachment(f_path, text_attachments)

    if image_blocks:
        full_prompt = clean_text
        if text_attachments:
            full_prompt += "\n" + "\n".join(text_attachments)
        return [{"type": "text", "text": full_prompt or "Siehe angehängte Dateien."}] + image_blocks
    if text_attachments:
        return (clean_text + "\n" + "\n".join(text_attachments)).strip()
    return content_val


async def _load_prompt_history(session_id: str, user_msg: str) -> List[Dict[str, Any]]:
    """Lädt den letzten Kontext aus der DB (bis zu 50 Nachrichten für stabilen Sitzungsverlauf)."""
    recent_messages: List[Dict[str, Any]] = []
    sanitized_count = 0
    try:
        # D11/S-11.6: markierte History statt stiller 50er-Kappung.
        recent_history = await asyncio.to_thread(
            _chat_store.load_recent_chat_history_with_marker, session_id, 50
        )
        for r in recent_history:
            content_val = r["content"]
            role_val = r["role"]
            # Sanitize repetitive metadata footers and system checks from context history to prevent autoregressive feedback loops
            if role_val == "assistant" and isinstance(content_val, str):
                before_sanitize = content_val
                content_val = re.sub(r"(\n|\r\n)*\s*(\*?-?\s*Routed to:[^\n]+|\*?-?\s*🧠 Antwort generiert von[^\n]+)", "", content_val)
                content_val = re.sub(r'\(System-Check via mcp__[^\)]+\)\s*[🟢🔴🟡]?', '', content_val).strip()
                if content_val != before_sanitize:
                    sanitized_count += 1

            if role_val == "user" and "[Datei angehängt:" in content_val:
                content_val = await _message_with_attachments(content_val)
            recent_messages.append({"role": role_val, "content": content_val})
    except Exception as e:
        logger.warning(f"[Chat Stream] Konnte Kontext nicht laden: {e}")
        recent_messages = [{"role": "user", "content": user_msg}]

    # D11/S-11.6: still bereinigte Assistant-Footer werden sichtbar markiert
    # und im Log quittiert (kein Kontextverlust ohne Nachweis).
    if sanitized_count:
        sanitize_marker = (
            f"[CHAT-HISTORY BEREINIGT: {sanitized_count} Assistant-Nachricht(en) "
            f"um wiederholte Routing-/System-Check-Footer bereinigt — "
            f"Vollversion in state.db.messages:{session_id}]"
        )
        recent_messages.insert(0, {"role": "system", "content": sanitize_marker})
        logger.info("[Chat Stream] History-Sanitierung: %s", sanitize_marker)
    return recent_messages


def _resolve_chat_skills(
    session_id: str, user_msg: str, prof: Dict[str, Any]
) -> tuple[Optional[str], List[str], Optional[str]]:
    """Enterprise Skill Resolver (Dynamische Kontext-Injektion für Session)."""
    try:
        from scripts.skill_resolver import resolve_and_prepare_skill_context
        skills_idx = build_skills_file_index()
        return resolve_and_prepare_skill_context(
            session_id=session_id,
            user_msg=user_msg,
            find_skill_file_fn=find_skill_file,
            skills_index=skills_idx,
            agent_prof=prof
        )
    except Exception as sk_err:
        logger.error(f"[Chat Stream] Error resolving enterprise skills: {sk_err}")

    return None, [], None
