# -*- coding: utf-8 -*-
"""Ansicht „Für dich": sammelt, was gerade auf den Menschen wartet.

Rein lesend bis auf zwei Ablagen, die der Mensch selbst ausloest: die
Aufnahme-Sitzung (ein Take je Szene) und die hochgeladenen Clips. Freigaben
laufen weiter ausschliesslich ueber `/api/decisions/decide`.
"""
from __future__ import annotations

import datetime
import json
import logging
import os
import re
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from backend.runtime_hooks import resolve_hook
from backend.workflow_gate_context import (
    check_workflow_gate_waiting,
    load_workflow_gate_context,
)

logger = logging.getLogger("archon.for_you")

GATE_TYP = "workflow_hitl_gate"
CLIP_EXTENSIONS = (".mp4", ".mov", ".webm")
MAX_CLIP_BYTES = 300 * 1024 * 1024
VIDEO_NAME = "fertig.mp4"
_CLIP_RE = re.compile(r"^szene_(\d{2})\.(mp4|mov|webm)$")

# Standardsatz je Aufgabenart, falls eine Vorlage keinen eigenen mitbringt.
_DEFAULT_INSTRUCTION = {
    "entscheiden": "Hier brauchen wir deine Entscheidung.",
    "freigeben": "Bitte ansehen und freigeben, dann geht es weiter.",
    "aufnehmen": "Bitte die Sprechtexte aufnehmen.",
    "clips": "Bitte die Clips erstellen und hochladen.",
    "abnehmen": "Bitte das Ergebnis ansehen und abnehmen.",
}


class ForYouError(ValueError):
    """Fachlicher Fehler mit fertigem deutschen Text fuer die Oberflaeche."""


# --------------------------------------------------------------------------
# Skript lesen
# --------------------------------------------------------------------------
def parse_script(node_out: Any) -> Dict[str, Any]:
    """Liest Einstiege und Szenen aus dem Skript-Ergebnis (leer, wenn unlesbar)."""
    empty: Dict[str, Any] = {"titel": "", "einstiege": [], "szenen": []}
    if not isinstance(node_out, dict):
        return empty
    data = node_out.get("parsed_output")
    if not isinstance(data, dict):
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", str(node_out.get("content") or "").strip())
        try:
            data = json.loads(raw)
        except ValueError:
            return empty
    if not isinstance(data, dict):
        return empty
    scenes = []
    for item in data.get("szenen") or []:
        if not isinstance(item, dict):
            continue
        scene = {k: str(item.get(k) or "").strip() for k in ("zeit", "sprechtext", "untertitel", "flow_prompt")}
        if scene["sprechtext"] or scene["flow_prompt"]:
            scenes.append(scene)
    return {
        "titel": str(data.get("titel") or "").strip(),
        "einstiege": [str(h).strip() for h in (data.get("einstiege") or []) if str(h or "").strip()],
        "szenen": scenes,
    }


def apply_hook(script: Dict[str, Any], hook_index: int) -> List[str]:
    """Sprechtexte je Szene; Szene 1 beginnt mit dem gewaehlten Einstieg."""
    texts = [s["sprechtext"] for s in script["szenen"]]
    hooks = script["einstiege"]
    if not texts or hook_index <= 0 or hook_index >= len(hooks):
        return texts
    first, chosen, start = texts[0], hooks[hook_index], hooks[0]
    if start and start in first:
        texts[0] = first.replace(start, chosen, 1)
    else:
        # Das Skript beginnt laut Vorgabe mit dem Start-Einstieg: ersten Satz tauschen.
        rest = re.split(r"(?<=[.!?…])\s+", first, maxsplit=1)
        texts[0] = f"{chosen} {rest[1]}".strip() if len(rest) > 1 else chosen
    return texts


# --------------------------------------------------------------------------
# Aufnahme und Clips je Lauf
# --------------------------------------------------------------------------
def _read_session(run_id: str) -> Optional[Dict[str, Any]]:
    """Vorhandene Aufnahme-Sitzung des Laufs, ohne eine neue anzulegen."""
    from backend import voiceover_studio as studio

    sid = studio.sanitize_slug(run_id, "session")
    meta = Path(studio.VOICEOVER_SESSIONS_DIR) / sid / "session.json"
    if not meta.is_file():
        return None
    try:
        data = json.loads(meta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def prepare_session(run_id: str, title: str, script: Dict[str, Any], hook_index: int = 0) -> Dict[str, Any]:
    """Legt die Aufnahme-Sitzung mit genau einem Take je Szene an.

    Gibt es schon Aufnahmen, bleibt die Sitzung unveraendert.
    """
    from backend import voiceover_studio as studio

    texts = apply_hook(script, hook_index)
    if not texts:
        raise ForYouError("Das Skript enthält keine lesbaren Szenen.")
    # Lauf-Kennung im Ordnernamen: zwei Laeufe mit gleichem Titel duerfen keine Clips teilen.
    slug = f"{datetime.date.today():%Y%m%d}-{title[:40]}-{run_id[-6:]}"
    session = studio.load_or_create_session(run_id, title=title, script="", project_slug=slug)
    takes = session.get("takes") or []
    if any(t.get("audio_file") for t in takes):
        return session
    if len(takes) == len(texts) and session.get("hook_index") == hook_index:
        return session
    session["takes"] = [
        {
            "id": f"take_{idx:02d}",
            "index": idx,
            "text": text,
            "audio_file": "",
            "duration_sec": 0.0,
            "trim_start_sec": 0.0,
            "trim_end_sec": 0.0,
            "pause_after_ms": 300,
            "recorded_at": "",
        }
        for idx, text in enumerate(texts, start=1)
    ]
    # hook_index haelt zugleich den Ordnernamen fest (update_session_meta), weil die Clips darin liegen.
    session["hook_index"] = hook_index
    session["updated_at"] = studio.now_iso()
    sdir = Path(studio.VOICEOVER_SESSIONS_DIR) / session["session_id"]
    studio.write_json_atomic(sdir / "session.json", session)
    return session


def clips_dir(session: Dict[str, Any]) -> Path:
    from backend import voiceover_render as render
    from backend.voiceover_studio import sanitize_slug

    base = Path(render.SHORTS_INBOX_DIR).resolve()
    slug = sanitize_slug(str(session.get("project_slug") or session["session_id"]), session["session_id"])
    target = (base / slug / "clips").resolve()
    if not target.is_relative_to(base):
        raise ForYouError("Ungültiger Projekt-Ordner.")
    return target


def video_path(session: Dict[str, Any]) -> Path:
    """Fertig geschnittenes Video; liegt neben dem Clip-Ordner."""
    return clips_dir(session).parent / VIDEO_NAME


def video_info(session: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    path = video_path(session) if session else None
    if path is None or not path.is_file():
        return None
    stat = path.stat()
    return {"file": path.name, "bytes": stat.st_size, "mtime": int(stat.st_mtime)}


def list_clips(session: Optional[Dict[str, Any]]) -> Dict[int, Dict[str, Any]]:
    if not session:
        return {}
    folder = clips_dir(session)
    out: Dict[int, Dict[str, Any]] = {}
    if folder.is_dir():
        for path in sorted(folder.iterdir()):
            match = _CLIP_RE.match(path.name)
            if match and path.is_file():
                stat = path.stat()
                out[int(match.group(1))] = {"file": path.name, "bytes": stat.st_size, "mtime": int(stat.st_mtime)}
    return out


def clip_header_ok(head: bytes, ext: str) -> bool:
    """Grobe Pruefung, ob der Inhalt wirklich ein Video ist."""
    if ext == ".webm":
        return head[:4] == b"\x1aE\xdf\xa3"
    return head[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip")


def clip_target(session: Dict[str, Any], scene: int, scenes_total: int, filename: str) -> Tuple[Path, Path]:
    """Liefert (Zwischendatei, Zieldatei) fuer den Clip einer Szene."""
    if not 1 <= scene <= min(scenes_total, 99):
        raise ForYouError("Diese Szene gibt es im Skript nicht.")
    ext = os.path.splitext(filename or "")[1].lower()
    if ext not in CLIP_EXTENSIONS:
        raise ForYouError("Bitte ein Video als MP4, MOV oder WEBM ablegen.")
    folder = clips_dir(session)
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f".upload_{uuid.uuid4().hex}.part", folder / f"szene_{scene:02d}{ext}"


def store_clip(tmp: Path, target: Path) -> None:
    """Uebernimmt die Zwischendatei und ersetzt einen frueheren Clip der Szene."""
    os.replace(tmp, target)
    for other in target.parent.glob(f"{target.stem}.*"):
        if other != target and _CLIP_RE.match(other.name):
            other.unlink()


def resolve_clip(session: Dict[str, Any], filename: str) -> Path:
    if filename == VIDEO_NAME:
        path = video_path(session)
    elif _CLIP_RE.match(filename or ""):
        path = clips_dir(session) / filename
    else:
        raise ForYouError("Ungültiger Clip-Name.")
    if not path.is_file():
        raise FileNotFoundError(filename)
    return path


# --------------------------------------------------------------------------
# Offene Aufgaben
# --------------------------------------------------------------------------
def _gate_definition(workflow_id: str, node_id: str) -> Dict[str, Any]:
    """Art, Satz und Position des Haltepunkts laut Vorlage."""
    from backend.workflow_templates import get_workflow_template

    nodes = (get_workflow_template(workflow_id) or {}).get("nodes") or []
    gates = [n for n in nodes if n.get("type") in ("gate", "price_check") or n.get("require_hitl")]
    node: Dict[str, Any] = next((n for n in gates if n.get("id") == node_id), {})
    actions = [a for a in (node.get("user_actions") or []) if a in _DEFAULT_INSTRUCTION] or ["freigeben"]
    return {
        "actions": actions,
        "instruction": str(node.get("user_instruction") or _DEFAULT_INSTRUCTION[actions[0]]),
        "step": gates.index(node) + 1 if node else 0,
        "steps_total": len(gates),
    }


def with_zone(value: Any) -> Any:
    """Zeiten ohne Zone stammen von der Uhr des Servers. Erst mit Zone zeigt der Browser die Ortszeit."""
    if not isinstance(value, str):
        return value
    try:
        return datetime.datetime.fromisoformat(value).astimezone().isoformat()
    except ValueError:
        return value


def _load_open_tasks() -> List[Dict[str, Any]]:
    """Karten mit offener Entscheidung oder Startfreigabe, aelteste zuerst."""
    from backend import operations_api as api

    meta = (api._load_kanban_meta() or {}).get("tasks") or {}
    conn = api._get_kanban_connection()
    try:
        rows = conn.execute(
            "SELECT id, title, status, block_kind, created_at FROM tasks "
            "WHERE LOWER(COALESCE(status, '')) NOT IN ('done', 'archived') ORDER BY created_at, id"
        ).fetchall()
    finally:
        conn.close()
    out = []
    for tid, title, _status, block_kind, created_at in rows:
        decision = (meta.get(tid) or {}).get("decision")
        is_open = isinstance(decision, dict) and str(decision.get("status") or "offen").strip().lower() == "offen"
        kind = str(block_kind or "")
        if is_open or (not decision and (kind == "approval" or kind.endswith("_hitl"))):
            out.append(
                {
                    "id": str(tid),
                    "title": str(title or ""),
                    "block_kind": kind,
                    "created_at": with_zone(created_at),
                    "decision": decision if is_open else None,
                }
            )
    return out


def _gate_card_details(ref_id: str, who: str, exact_text: str, where: str) -> Tuple[str, str, bool, str]:
    exact_is_code = False
    try:
        from archon.core.permissions import load_permission_gates

        gates = (load_permission_gates() or {}).get("gates") or []
        gate = next((g for g in gates if str(g.get("id") or "") == ref_id), None)
        if not isinstance(gate, dict):
            return who, exact_text, exact_is_code, where
        who = str(gate.get("requested_by") or who).strip()
        raw_payload = gate.get("payload")
        payload = raw_payload if isinstance(raw_payload, dict) else {}
        if gate.get("kind") == "paket_installation" and payload.get("permission_id"):
            from backend.tool_permission_manager import ToolPermissionManager

            prop = next(
                (p for p in ToolPermissionManager().list_proposals() if str(p.get("id") or "") == str(payload.get("permission_id"))),
                None,
            )
            if prop:
                exact_text = str(prop.get("command") or exact_text)
                exact_is_code = bool(prop.get("command"))
        elif payload:
            exact_text = exact_text or json.dumps(payload, indent=2, ensure_ascii=False)
        where = where or str(payload.get("profile_id") or payload.get("id") or "").strip()
    except Exception:
        pass
    return who, exact_text, exact_is_code, where


def _card_details(task: Dict[str, Any], decision: Dict[str, Any]) -> Dict[str, Any]:
    """Liest ehrliche Metadaten fuer Karten-Freigaben ohne KI-Zusammenfassung."""
    from backend.agent_authenticator import decision_needs_passkey
    from backend.approval_content_hash import resolve_decision_content_hash

    typ = str(decision.get("typ") or "").strip()
    ref_id = str(decision.get("ref_id") or "").strip()
    raw_extra = decision.get("extra")
    extra = raw_extra if isinstance(raw_extra, dict) else {}
    who = str(decision.get("created_by") or extra.get("requested_by") or "").strip()
    exact_text = str(decision.get("body") or "").strip()
    exact_is_code = False
    where = str(extra.get("wo") or extra.get("where") or "").strip()
    if typ == "permission_gate" and ref_id:
        who, exact_text, exact_is_code, where = _gate_card_details(ref_id, who, exact_text, where)
    return {
        "decision_typ": typ,
        "ref_id": ref_id,
        "who": who,
        "exact_text": exact_text,
        "exact_is_code": exact_is_code,
        "where": where,
        "cost": str(extra.get("kosten") or extra.get("cost") or "").strip(),
        "reversible": str(extra.get("rueckgaengig") or extra.get("reversible") or "").strip(),
        "requires_passkey": decision_needs_passkey(typ, ref_id),
        "content_hash": resolve_decision_content_hash(task["id"], decision) if decision else "",
    }


def _gate_item(task: Dict[str, Any], ref_id: str) -> Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
    from backend.agent_authenticator import decision_needs_passkey
    from backend.approval_content_hash import resolve_decision_content_hash

    run_id, _, node_id = ref_id.partition(":")
    context = load_workflow_gate_context(ref_id)
    gate = _gate_definition(context.get("workflow_id") or "", node_id)
    script = parse_script((context.get("upstream") or {}).get("kv_script"))
    scenes_total = len(script["szenen"])
    parts: List[Dict[str, Any]] = []
    session = None
    if {"aufnehmen", "clips", "abnehmen"} & set(gate["actions"]):
        session = _read_session(run_id)
        recorded = sum(1 for t in (session or {}).get("takes") or [] if t.get("audio_file"))
        takes_total = len((session or {}).get("takes") or []) or scenes_total
        if "aufnehmen" in gate["actions"]:
            parts.append({"action": "aufnehmen", "label": "Stimme", "done": recorded, "total": takes_total})
        if "clips" in gate["actions"]:
            clips = [n for n in list_clips(session) if n <= scenes_total]
            parts.append({"action": "clips", "label": "Clips", "done": len(clips), "total": scenes_total})
        parts.sort(key=lambda p: gate["actions"].index(p["action"]))
    decision = task.get("decision") or {}
    facts = context.get("facts") or []
    cost_fact = next((str(f.get("value") or "") for f in facts if "kosten" in str(f.get("label") or "").lower()), "")
    item = {
        "id": task["id"],
        "source": "workflow",
        "title": str(context.get("workflow_title") or "").strip() or task["title"],
        "run_id": run_id,
        "node_id": node_id,
        "created_at": task["created_at"],
        "parts": parts,
        "ready": all(p["total"] > 0 and p["done"] >= p["total"] for p in parts),
        "warnings": len(context.get("warnings") or []),
        "decision_typ": GATE_TYP,
        "ref_id": ref_id,
        "who": str(decision.get("created_by") or "").strip(),
        "cost": cost_fact,
        "requires_passkey": decision_needs_passkey(GATE_TYP, ref_id),
        "content_hash": resolve_decision_content_hash(task["id"], decision, gate_context=context),
        **gate,
    }
    price_text = next((str(f.get("value") or "") for f in facts if f.get("label") == "Preisvergleich"), "")
    if price_text:
        item["exact_text"] = price_text
    item["topic"] = script["titel"] or _topic_from_title(task["title"])
    if block := context.get("custom_block"):
        item["exact_text"] = block
    if order := context.get("order"):
        item.update(
            topic=order["title"], where=order["workspace_dir"], exact_text=order["prompt"],
            instruction=f"{order['program']} startet erst, wenn du freigibst, und arbeitet an einer Kopie des Ordners.",
        )
    return item, context, {"script": script, "session": session}


def _topic_from_title(title: str) -> str:
    """„Plan freigeben: Gebrannte Mandeln (wf-1)" -> „Gebrannte Mandeln"."""
    return re.sub(r"\s*\(wf(?:run)?-[^)]*\)\s*$", "", title).rsplit(": ", 1)[-1].strip()


def list_for_you() -> List[Dict[str, Any]]:
    """Genau ein Eintrag je Aufgabe, die gerade auf den Menschen wartet."""
    items: List[Dict[str, Any]] = []
    for task in _load_open_tasks():
        decision = task["decision"] or {}
        if decision.get("typ") == GATE_TYP:
            ref_id = str(decision.get("ref_id") or "")
            waiting, _ = check_workflow_gate_waiting(*ref_id.partition(":")[::2])
            if waiting:
                items.append(_gate_item(task, ref_id)[0])
            continue
        action = "entscheiden" if decision else "freigeben"
        details = _card_details(task, decision)
        items.append(
            {
                "id": task["id"],
                "source": "card",
                "title": task["title"],
                "topic": "",
                "run_id": "",
                "node_id": "",
                "created_at": task["created_at"],
                "actions": [action],
                "instruction": str(decision.get("kurzfassung") or "").strip()[:240] or _DEFAULT_INSTRUCTION[action],
                "step": 0,
                "steps_total": 0,
                "parts": [],
                "ready": True,
                "warnings": 0,
                **details,
            }
        )
    try:
        items.extend(resolve_hook("backend.harness_pending", "pending_items")())
    except Exception:
        # Die uebrigen Freigaben duerfen daran nicht scheitern.
        logger.exception("[ForYou] Offene Programm-Ergebnisse nicht lesbar")
    return items


def dismiss_failed_order(task_id: str) -> None:
    """Nimmt die Karte eines fehlgeschlagenen Auftrags vom Brett. Andere Karten bleiben unberuehrt."""
    from backend import operations_api as api

    conn = api._get_kanban_connection()
    try:
        changed = conn.execute("UPDATE tasks SET status = 'archived' WHERE id = ? AND block_kind = 'order_failed' AND status != 'archived'", (task_id,)).rowcount
        conn.commit()
    finally:
        conn.close()
    if not changed:
        raise ForYouError("Diese Meldung gibt es nicht mehr.")


def is_failed_order(task_id: str) -> bool:
    return (_task_details([task_id]).get(task_id) or {}).get("block_kind") == "order_failed" and _task_status(task_id) != "archived"


def _task_status(task_id: str) -> str:
    from backend import operations_api as api

    conn = api._get_kanban_connection()
    try:
        row = conn.execute("SELECT status FROM tasks WHERE id = ?", (task_id,)).fetchone()
    finally:
        conn.close()
    return str(row[0]) if row else ""


def _superseded(task_id: str) -> bool:
    """Derselbe Auftrag hat danach geklappt, die alte Fehlermeldung ist dann ueberholt."""
    from backend.kanban_sidecar import load_kanban_meta

    decision = (((load_kanban_meta() or {}).get("tasks") or {}).get(task_id) or {}).get("decision") or {}
    run_id = str(decision.get("ref_id") or "").partition(":")[0]
    try:
        return bool(run_id) and resolve_hook("backend.harness_pending", "succeeded_later")(run_id)
    except Exception:
        logger.exception("[ForYou] Nachfolger von '%s' nicht lesbar", run_id)
        return False


def list_decided(limit: int = 30) -> List[Dict[str, Any]]:
    """Zuletzt getroffene Entscheidungen, neueste zuerst."""
    from backend import operations_api as api

    out = []
    for tid, entry in ((api._load_kanban_meta() or {}).get("tasks") or {}).items():
        decision = (entry or {}).get("decision") if isinstance(entry, dict) else None
        if not isinstance(decision, dict) or not decision.get("entschieden_am"):
            continue
        if str(decision.get("status") or "") not in ("freigegeben", "abgelehnt"):
            continue
        out.append(
            {
                "id": str(tid),
                "title": _topic_from_title(str(decision.get("titel") or tid)),
                "typ": str(decision.get("typ") or ""),
                "outcome": "geaendert" if decision.get("wunsch") else decision["status"],
                "wish": str(decision.get("wunsch") or ""),
                "by": str(decision.get("entschieden_von") or ""),
                "at": with_zone(str(decision["entschieden_am"])),
            }
        )
    return sorted(out, key=lambda d: d["at"], reverse=True)[:limit]


def _can_change(run_id: str, node_id: str) -> bool:
    from backend.gate_change import GateChangeError, ensure_changeable

    try:
        ensure_changeable(run_id, node_id)
    except GateChangeError:
        return False
    return True


def _order_form(context: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Aenderbare Bedingungen, nur fuer Auftraege aus dem Chat."""
    from backend.arcx_chat_runs import MAX_COST_EUR, MAX_MINUTES, is_chat_order

    order = context.get("order")
    if not order or not is_chat_order(context["workflow_id"], context["run_id"]):
        return None
    return {**{key: order[key] for key in ("prompt", "model", "minutes")}, "max_cost_eur": float(order["max_cost_eur"]),
            "cost_limit": MAX_COST_EUR, "minutes_limit": MAX_MINUTES}


def _upload_meta(session: Optional[Dict[str, Any]], context: Dict[str, Any], script: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Titel, Beschreibung und Hashtags fuer YouTube; nur, wenn es ein Video gibt."""
    from backend.short_video_upload import load_meta

    if not session or video_info(session) is None:
        return None
    package = str(((context.get("upstream") or {}).get("kv_package") or {}).get("content") or "")
    meta = load_meta(session, package, script["titel"])
    return {key: meta.get(key) for key in ("title", "description", "hashtags", "enabled")}


def load_gate(task_id: str) -> Dict[str, Any]:
    """Alles fuer die Arbeitsflaeche eines offenen Haltepunkts."""
    for task in _load_open_tasks():
        decision = task["decision"] or {}
        if task["id"] != task_id or decision.get("typ") != GATE_TYP:
            continue
        ref_id = str(decision.get("ref_id") or "")
        waiting, reason = check_workflow_gate_waiting(*ref_id.partition(":")[::2])
        if not waiting:
            raise ForYouError(reason)
        item, context, extra = _gate_item(task, ref_id)
        session = extra["session"]
        clips = list_clips(session)
        takes = (session or {}).get("takes") or []
        scenes = [
            {
                **scene,
                "nr": nr,
                "text": takes[nr - 1].get("text") if nr <= len(takes) else scene["sprechtext"],
                "recorded": bool(nr <= len(takes) and takes[nr - 1].get("audio_file")),
                "clip": clips.get(nr),
            }
            for nr, scene in enumerate(extra["script"]["szenen"], start=1)
        ]
        return {
            "item": item,
            "can_change": _can_change(item["run_id"], item["node_id"]),
            "order_form": _order_form(context),
            "gate_context": context,
            "hooks": extra["script"]["einstiege"],
            "hook_index": (session or {}).get("hook_index"),
            "scenes": scenes,
            "video": video_info(session) if "abnehmen" in item["actions"] else None,
            "upload": _upload_meta(session, context, extra["script"]) if "abnehmen" in item["actions"] else None,
            "session_id": (session or {}).get("session_id") or "",
            "clips_folder": f"data/inbox/shorts/{session['project_slug']}/clips" if session else "",
            "script": extra["script"],
        }
    raise ForYouError("Diese Aufgabe ist nicht mehr offen.")


# ---------------------------------------------------------------------------
# Eine gemeinsame Zaehlung fuer "Jetzt" und Jarvis
# ---------------------------------------------------------------------------
_ATTENTION_REASONS = {
    "agent_question": "Ein Agent hat eine Frage an dich.",
    "unsafe_abort": "Ein Abbruch hat nicht geklappt.",
    "blocked": "Die Aufgabe hängt fest.",
    "order_failed": "Der freigegebene Auftrag ist fehlgeschlagen.",
    "review": "Das Ergebnis liegt zur Prüfung bereit.",
}


def _request_keys(request: Dict[str, Any]) -> set[str]:
    """Alle Kennungen, unter denen dieselbe Freigabe in einer anderen Quelle auftaucht."""
    rid = str(request.get("id") or "")
    keys = {rid, str(request.get("decision_task_id") or "")}
    for prefix in ("kanban:", "dec:"):
        if rid.startswith(prefix):
            keys.add(rid[len(prefix):])
    return keys - {""}


def _task_details(task_ids: List[str]) -> Dict[str, Dict[str, str]]:
    from backend import operations_api as api

    if not task_ids:
        return {}
    marks = ",".join("?" for _ in task_ids)
    conn = api._get_kanban_connection()
    try:
        rows = conn.execute(f"SELECT id, block_kind, result FROM tasks WHERE id IN ({marks})", task_ids).fetchall()
    finally:
        conn.close()
    return {str(r[0]): {"block_kind": str(r[1] or ""), "result": str(r[2] or "").strip()} for r in rows}


def human_inbox(actor: str, open_requests: List[Dict[str, Any]], tenant: str = "default") -> Dict[str, List[Dict[str, Any]]]:
    """Trennt echte Freigaben (``decisions``) von Aufgaben, die nur haengen (``attention``).

    ``decisions`` ist genau das, was die Seite "Jetzt" als Freigabe zeigt.
    ``attention`` ist der Rest aus dem Bedienfeld: sichtbar, aber ohne Freigabe-Knopf.
    """
    from backend.needs_me_panel import collect_needs_me

    items = list_for_you()
    known = {str(i["id"]) for i in items} | {str(i["ref_id"]) for i in items if i.get("ref_id")}
    decisions = [{"id": i["id"], "kind": "for_you", "title": i["topic"] or i["title"], "status": "offen"} for i in items]
    for request in open_requests:
        keys = _request_keys(request)
        if not keys & known:
            decisions.append(
                {"id": request["id"], "kind": "approval", "title": str(request.get("title") or request["id"]),
                 "status": str(request.get("status") or "pending")}
            )
        known |= keys

    rest = [i for i in collect_needs_me(actor, tenant).items if i.id not in known]
    details = _task_details([i.id for i in rest if i.kind == "mission"])
    waiting_nodes = {(i["run_id"], i["node_id"]) for i in items if i.get("run_id")}
    attention = []
    for item in rest:
        info = details.get(item.id) or {}
        # Schrittkarte eines Haltepunkts, der schon als Freigabe in der Liste steht.
        if info.get("block_kind") == "hitl_gate" and any(run == item.domain for run, _node in waiting_nodes):
            continue
        failed_order = info.get("block_kind") == "order_failed"
        if failed_order and _superseded(item.task_id or item.id):
            continue
        attention.append(
            {
                "id": item.id,
                "kind": item.kind,
                "title": _topic_from_title(item.title) if info.get("block_kind") == "order_failed" else item.title,
                "status": item.status,
                "task_id": item.task_id or item.id,
                "reason": _ATTENTION_REASONS.get(info.get("block_kind", ""))
                or _ATTENTION_REASONS.get(item.kind)
                or _ATTENTION_REASONS.get(item.status.lower(), "Die Aufgabe wartet, hat aber keine Freigabe."),
                "detail": (item.detail if item.detail != item.title else "") or info.get("result", "")[:1000],
                "agent": item.assigned_to,
                "created_at": item.created_at,
                "dismissable": failed_order,
            }
        )
    return {"decisions": decisions, "attention": attention}
