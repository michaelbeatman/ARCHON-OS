"""HITL-geschützte Kader- & Modell-Governance für den CEO-Agenten (Jenson).

Profile der Stufe 1 im Organigramm dürfen andere Profile direkt aktivieren und
deaktivieren. Modell-Konfigurationen ändert KEIN Agent direkt: solche Vorschläge
werden als `cadre_model_change`-Entscheidung im HITL-Gate (Autonomie & Freigaben)
angelegt und erst nach menschlicher Freigabe atomar in `profile.yaml` + Audit-Log
übernommen. Das gilt auch für Statuswechsel von Profilen unterhalb der Stufe 1.
"""
from __future__ import annotations

import json
import logging
import os
import re
import tempfile
from typing import Any, Dict, List, Optional

import yaml

logger = logging.getLogger("archon.ceo_cadre_governance")

AUTHORIZED_PROPOSERS = frozenset({"executive_decision_architect", "robert", "default"})
ALLOWED_STATUSES = frozenset({"active", "inactive", "work", "zzz"})
ALLOWED_REASONING = frozenset({"off", "none", "minimal", "low", "medium", "high", "max"})

_PROPOSAL_RE = re.compile(r"```(?:cadre_proposal|json)\s*\n(.*?)\n```", re.DOTALL | re.IGNORECASE)

CEO_CADRE_PROTOCOL_PROMPT = (
    "\n\n=== CEO KADER- & MODELL-GOVERNANCE (HITL-FREIGABE) ===\n"
    "Du kannst Profil-Aktivierungen und LLM-Modell-Zuweisungen NICHT direkt ändern, "
    "aber du kannst jederzeit einen offiziellen Freigabe-Antrag für den Operator erzeugen.\n"
    "Standard-Modellrichtlinie des Operators: Erste Wahl für ALLE Profile (auch delegierte, solange sie sequenziell arbeiten) "
    "ist `openrouter` / `mistralai/mistral-5-flash`. NUR wenn mehrere Agenten gleichzeitig parallel über OpenRouter arbeiten "
    "müssen, auf `z-ai/glm-5.3-flash` und `deepseek/deepseek-v4.1-flash` ausweichen.\n"
    "Wenn du Profile aktivieren/deaktivieren oder Modelle zuweisen möchtest, hänge exakt diesen Block an:\n"
    "```cadre_proposal\n"
    '{"reason": "<kurze Begründung>", "changes": [{"agent_id": "<profil_id>", "status": "active", '
    '"provider": "openrouter", "model": "mistralai/mistral-5-flash", "reasoning_level": "medium"}]}\n'
    "```\n"
    "Archon legt daraus sofort eine 1-Klick-Freigabe unter 'Autonomie & Freigaben' an.\n"
)

APEX_STATUS_PROMPT = (
    "\n=== STATUS DIREKT ÄNDERN (NUR STUFE 1) ===\n"
    "Du stehst auf Stufe 1. Abweichend von oben gilt für dich: Enthält eine Änderung NUR `status` "
    "(\"active\" oder \"inactive\"), führt Archon sie sofort aus und quittiert sie im Chat. Beispiel:\n"
    "```cadre_proposal\n"
    '{"reason": "<kurze Begründung>", "changes": [{"agent_id": "<profil_id>", "status": "inactive"}]}\n'
    "```\n"
    "Änderungen an `provider`, `model` oder `reasoning_level` brauchen weiter die Freigabe.\n"
    "Aktiviere nur, was der Plan braucht, und deaktiviere Profile wieder, wenn ihre Arbeit fertig ist. "
    "Stufe-1-Profile und Profile mit laufendem Auftrag lassen sich nicht deaktivieren. "
    "Schreibe die Quittung nie selbst.\n"
)
_BUSY_STATUSES = ("in_progress", "running", "ready")


def _load_profile_map() -> Dict[str, Dict[str, Any]]:
    from archon.core.profiles import api_get_hermes_profiles

    out: Dict[str, Dict[str, Any]] = {}
    for p in api_get_hermes_profiles() or []:
        if isinstance(p, dict) and p.get("id"):
            out[str(p["id"])] = p
    return out


def _apex_ids() -> frozenset:
    from archon.core.delegation import _apex_ids as apex_ids

    return apex_ids()


def _busy_agent_ids() -> set:
    """Profile mit laufendem Auftrag im Kanban. Lesefehler gehen an den Aufrufer."""
    from backend.operations_api import _get_kanban_connection

    conn = _get_kanban_connection()
    try:
        marks = ",".join("?" for _ in _BUSY_STATUSES)
        rows = conn.execute(f"SELECT DISTINCT assignee FROM tasks WHERE status IN ({marks})", _BUSY_STATUSES)
        return {str(row[0] or "") for row in rows}
    finally:
        conn.close()


def _status_refusal(prof: Optional[Dict[str, Any]], new_status: str, apex: frozenset, busy: Optional[set]) -> str:
    """Grund, warum der Statuswechsel nicht erlaubt ist. Leer = erlaubt."""
    if prof is None:
        return "unbekanntes Profil"
    pid, current = str(prof["id"]), str(prof.get("status") or "active").strip().lower()
    if current == "deprecated":
        return "veraltetes Profil"
    if new_status == "active":
        from archon.core.delegation import _check_delegation_eval_gate

        passed, reason = _check_delegation_eval_gate(pid, prof)
        return "" if passed else reason
    if pid == "default" or pid in apex:
        return "Stufe-1-Profile bleiben immer aktiv"
    if busy is None:
        return "laufende Aufträge waren nicht prüfbar"
    return "hat noch einen laufenden Auftrag" if pid in busy else ""


def _write_statuses(wanted: Dict[str, str]) -> None:
    """Schreibt alle Statuswechsel in einem Zug, danach die profile.yaml der Profile."""
    from archon.core.profile_files import patch_profile_yaml
    from archon.core.profiles import (
        create_rolling_backup,
        get_hermes_profiles_base_dirs,
        invalidate_hermes_profiles_cache,
    )
    from archon.core.profiles_ssot import mutate_agent_profiles_ssot

    def _mutate(profiles: List[Dict[str, Any]]) -> bool:
        hits = [p for p in profiles if p.get("id") in wanted]
        for prof in hits:
            prof["status"] = wanted[prof["id"]]
        return bool(hits)

    if not mutate_agent_profiles_ssot(_mutate, backup_fn=create_rolling_backup):
        raise RuntimeError("Profilliste nicht beschreibbar")
    for pid, status in wanted.items():
        try:
            patch_profile_yaml(
                get_hermes_profiles_base_dirs(), pid, "profile.yaml",
                lambda data, status=status: data.update(status=status),
            )
        except Exception as exc:  # Status liest zuerst die SSOT, daher kein harter Fehler
            logger.warning("[CEO-Cadre] profile.yaml von %s nicht abgeglichen: %s", pid, exc)
    invalidate_hermes_profiles_cache()


def _record_status_changes(actor: str, reason: str, wanted: Dict[str, str]) -> None:
    try:
        from archon.core.runtime import add_ticker
        from backend.audit_log import chained_audit_log

        add_ticker("Agenten-Kader", f"{actor}: " + ", ".join(f"{pid} -> {st}" for pid, st in wanted.items()))
        chained_audit_log.record_event(
            category="ceo_cadre_governance", action="cadre_status_changed", agent_id=actor,
            payload={"changes": wanted, "reason": reason[:240]},
        )
    except Exception as exc:
        logger.error("[CEO-Cadre] Audit-Log-Eintrag fehlgeschlagen: %s", exc)


def apply_status_changes(changes: List[Dict[str, Any]], reason: str, actor: str) -> str:
    """Aktiviert/deaktiviert Profile direkt fuer ein Stufe-1-Profil; liefert die Quittung fuer den Chat."""
    apex = _apex_ids()
    if actor not in apex:
        return "❌ PROFILSTATUS NICHT GEÄNDERT: Nur Stufe-1-Profile dürfen direkt aktivieren und deaktivieren."
    profiles = _load_profile_map()
    try:
        busy: Optional[set] = _busy_agent_ids()
    except Exception as exc:
        logger.error("[CEO-Cadre] Laufende Aufträge nicht lesbar: %s", exc)
        busy = None
    wanted: Dict[str, str] = {}
    lines: List[str] = []
    for item in changes:
        pid = str(item.get("agent_id") or "").strip()
        status = str(item["status"]).strip().lower()
        status = {"work": "active", "zzz": "inactive"}.get(status, status)
        prof = profiles.get(pid)
        name = str((prof or {}).get("person_name") or (prof or {}).get("name") or pid)
        refusal = _status_refusal(prof, status, apex, busy) if status in ("active", "inactive") else "unbekannter Status"
        if refusal:
            lines.append(f"- ❌ {name} (`{pid}`) unverändert: {refusal}")
        elif str((prof or {}).get("status") or "active").strip().lower() == status:
            lines.append(f"- {name} (`{pid}`) war schon {'aktiv' if status == 'active' else 'inaktiv'}")
        else:
            wanted[pid] = status
            lines.append(f"- ✅ {name} (`{pid}`) {'aktiviert' if status == 'active' else 'deaktiviert'}")
    if wanted:
        try:
            _write_statuses(wanted)
        except Exception as exc:
            logger.error("[CEO-Cadre] Statuswechsel nicht gespeichert: %s", exc)
            return f"❌ PROFILSTATUS NICHT GEÄNDERT: Speichern fehlgeschlagen ({exc})."
        _record_status_changes(actor, reason, wanted)
    return "👥 **Profilstatus**\n" + "\n".join(lines)


def _is_status_only(item: Any) -> bool:
    return isinstance(item, dict) and bool(item.get("status")) and not any(
        item.get(key) for key in ("provider", "model", "reasoning_level")
    )


def propose_cadre_changes(
    changes: List[Dict[str, Any]],
    reason: str = "",
    proposed_by: str = "executive_decision_architect",
) -> Dict[str, Any]:
    """Validiert Vorschläge und legt eine HITL-Entscheidung (`cadre_model_change`) an."""
    proposer = str(proposed_by or "").strip()
    if proposer not in AUTHORIZED_PROPOSERS:
        return {"ok": False, "error": f"Agent '{proposer}' ist nicht zu Kader-Vorschlägen berechtigt."}
    if not isinstance(changes, list) or not changes:
        return {"ok": False, "error": "Keine Änderungen in 'changes' angegeben."}

    profiles = _load_profile_map()
    normalized: List[Dict[str, Any]] = []
    lines: List[str] = []

    for item in changes[:20]:
        if not isinstance(item, dict):
            continue
        aid = str(item.get("agent_id") or "").strip()
        if not aid or aid not in profiles:
            continue
        cur = profiles[aid]
        entry: Dict[str, Any] = {
            "agent_id": aid,
            "person_name": str(cur.get("person_name") or cur.get("name") or aid),
        }
        diffs: List[str] = []

        if item.get("status"):
            st = str(item["status"]).strip().lower()
            if st in ALLOWED_STATUSES:
                norm_st = "inactive" if st == "zzz" else ("active" if st == "work" else st)
                entry["status"] = norm_st
                diffs.append(f"Status: {cur.get('status') or 'inactive'} -> {norm_st}")
        if item.get("provider"):
            prov = str(item["provider"]).strip().lower()
            entry["provider"] = prov
            diffs.append(f"Provider: {cur.get('provider') or '-'} -> {prov}")
        if item.get("model"):
            mod = str(item["model"]).strip()
            entry["model"] = mod
            diffs.append(f"Modell: {cur.get('model') or '-'} -> {mod}")
        if item.get("reasoning_level"):
            rl = str(item["reasoning_level"]).strip().lower()
            if rl in ALLOWED_REASONING:
                entry["reasoning_level"] = rl
                diffs.append(f"Reasoning: {cur.get('reasoning_level') or 'medium'} -> {rl}")

        if diffs:
            normalized.append(entry)
            lines.append(f"- **{entry['person_name']}** (`{aid}`): " + " | ".join(diffs))

    if not normalized:
        return {"ok": False, "error": "Keine gültigen Profil-Änderungen gefunden."}

    summary_reason = str(reason or "CEO Kader- & Modell-Anpassung").strip()[:240]
    detail_line = f"{summary_reason} ({', '.join(e['person_name'] for e in normalized)})"
    import datetime, uuid as _uuid
    from archon.routers.decisions import _load_permission_gates, _save_permission_gates

    gate_id = f"gate-cadre-{datetime.datetime.now().strftime('%Y%m%d%H%M%S')}-{_uuid.uuid4().hex[:4]}"
    gate_entry = {
        "id": gate_id,
        "kind": "cadre_model_change",
        "detail": detail_line,
        "requested_by": proposer,
        "payload": {"changes": normalized, "reason": summary_reason, "proposed_by": proposer},
        "status": "pending",
        "created_at": datetime.datetime.now().isoformat(),
    }
    gates_data = _load_permission_gates()
    gates_list = gates_data.setdefault("gates", [])
    gates_list.append(gate_entry)
    _save_permission_gates(gates_data)
    return {"ok": True, "decision_id": gate_id, "count": len(normalized), "summary_lines": lines}


def extract_and_propose_from_text(reply_text: str, agent_id: str) -> Optional[str]:
    """Parst `cadre_proposal`-Blöcke: Statuswechsel der Stufe 1 direkt, alles andere als HITL-Freigabe."""
    actor = str(agent_id or "").strip()
    if not reply_text or (actor not in AUTHORIZED_PROPOSERS and actor not in _apex_ids()):
        return None
    matches = _PROPOSAL_RE.findall(reply_text)
    if not matches:
        return None
    notices: List[str] = []
    for raw in matches:
        try:
            data = json.loads(raw.strip())
        except Exception as exc:
            logger.warning("[CEO-Cadre] Ungültiges JSON in cadre_proposal: %s", exc)
            continue
        if not isinstance(data, dict) or not isinstance(data.get("changes"), list):
            continue
        changes = data["changes"]
        if actor in _apex_ids():
            direct = [item for item in changes if _is_status_only(item)]
            changes = [item for item in changes if not _is_status_only(item)]
            if direct:
                notices.append("\n\n---\n" + apply_status_changes(direct, str(data.get("reason") or ""), actor))
            if not changes:
                continue
        res = propose_cadre_changes(
            changes=changes,
            reason=str(data.get("reason") or ""),
            proposed_by=agent_id,
        )
        if res.get("ok"):
            notices.append(
                f"\n\n---\n🛡️ **HITL-Freigabe angelegt (`{res.get('decision_id')}`):** "
                f"{res.get('count')} Kader-/Modell-Änderung(en) warten unter **Autonomie & Freigaben** auf dein 1-Klick-Go."
            )
    return "".join(notices) if notices else None


def _write_profile_yaml_atomic(yaml_path: str, updates: Dict[str, Any]) -> bool:
    existing: Dict[str, Any] = {}
    if os.path.isfile(yaml_path):
        try:
            with open(yaml_path, "r", encoding="utf-8") as fh:
                loaded = yaml.safe_load(fh)
                if isinstance(loaded, dict):
                    existing = loaded
        except Exception:
            existing = {}
    existing.update(updates)
    parent = os.path.dirname(yaml_path)
    os.makedirs(parent, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".profile_", suffix=".yaml", dir=parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            yaml.safe_dump(existing, fh, allow_unicode=True, sort_keys=False)
        os.replace(tmp, yaml_path)
        return True
    except Exception as exc:
        logger.warning("[CEO-Cadre] Schreiben fehlgeschlagen (%s): %s", yaml_path, exc)
        try:
            os.unlink(tmp)
        except OSError:
            pass
        return False


def apply_approved_cadre_changes(dec: Dict[str, Any], approved_by: str = "operator") -> str:
    """Wendet eine vom Menschen freigegebene `cadre_model_change`-Entscheidung atomar an."""
    extra = dec.get("extra") or {}
    changes = extra.get("changes") or []
    if not isinstance(changes, list) or not changes:
        return "Folgeaktion nicht ausgeführt: Keine Änderungen im Freigabe-Payload."

    opt_profiles = os.environ.get("ARCHON_PROFILES_DIR", "/opt/data/profiles")
    applied: List[str] = []
    errors: List[str] = []

    for item in changes:
        if not isinstance(item, dict):
            continue
        aid = str(item.get("agent_id") or "").strip()
        if not aid or ".." in aid or "/" in aid or "\\" in aid:
            continue
        updates: Dict[str, Any] = {}
        for key in ("status", "provider", "model", "reasoning_level"):
            if item.get(key):
                updates[key] = item[key]
        if not updates:
            continue
        yaml_path = os.path.join(opt_profiles, aid, "profile.yaml")
        if _write_profile_yaml_atomic(yaml_path, updates):
            applied.append(f"{aid} ({', '.join(f'{k}={v}' for k, v in updates.items())})")
        else:
            errors.append(aid)

    try:
        from archon.core.profiles import api_get_hermes_profiles, invalidate_hermes_profiles_cache, save_all_agent_profiles
        by_id = {str(item.get("agent_id") or "").strip(): item for item in changes if isinstance(item, dict) and item.get("agent_id")}
        all_profs = api_get_hermes_profiles()
        changed_ssot = False
        for p in all_profs:
            upd = by_id.get(str(p.get("id") or ""))
            if upd:
                for key in ("status", "provider", "model", "reasoning_level"):
                    if upd.get(key):
                        p[key] = upd[key]
                        changed_ssot = True
        if changed_ssot:
            save_all_agent_profiles(all_profs)
        invalidate_hermes_profiles_cache()
    except Exception as exc:
        logger.warning("[CEO-Cadre] SSOT-Sync fehlgeschlagen: %s", exc)

    try:
        from backend.audit_log import chained_audit_log
        chained_audit_log.record_event(
            category="ceo_cadre_governance",
            action="cadre_model_change_approved",
            agent_id=str(approved_by or "operator"),
            payload={
                "decision_id": dec.get("task_id") or dec.get("id") or "",
                "proposed_by": extra.get("proposed_by") or "executive_decision_architect",
                "applied": applied,
                "errors": errors,
            },
        )
    except Exception as exc:
        logger.warning("[CEO-Cadre] Audit-Log-Eintrag fehlgeschlagen: %s", exc)

    if errors and not applied:
        return f"Folgeaktion nicht ausgeführt: Schreibfehler bei {', '.join(errors)}."
    msg = f"Folgeaktion ausgeführt: {len(applied)} Profil(e) aktualisiert ({'; '.join(applied[:5])})."
    if errors:
        msg += f" Fehler bei: {', '.join(errors)}."
    return msg
