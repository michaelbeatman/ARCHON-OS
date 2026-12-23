"""Folgeaktionen nach einer Entscheidung und die Bewertung ihres Ergebnisses."""

from __future__ import annotations

import asyncio
import logging
import os
from typing import Any, Dict

from archon.core.permissions import load_permission_gates as _load_permission_gates

logger = logging.getLogger("archon.routers.decisions")


_FOLGE_OK = "Folgeaktion ausgeführt"


def _folge_nicht(aktion: str, grund: str) -> str:
    """Ehrliche Meldung: nichts ausgefuehrt, Grund aus der Antwort."""
    return f"Folgeaktion nicht ausgeführt: {aktion} — {grund}"


def _antwort_grund(antwort: Any) -> str:
    """Kurzgrund aus einer Fehlerantwort, ohne den Body zu verschlucken."""
    if not isinstance(antwort, dict):
        return f"Antwort ist kein JSON-Objekt ({type(antwort).__name__})"
    detail = antwort.get("error") or antwort.get("detail") or antwort.get("ergebnis")
    return str(detail or antwort.get("status") or "ohne Begründung")[:300]


def _pruefe_move_antwort(antwort: Any, ref: str) -> str:
    """Vertrag von POST /api/mission-control/tasks/move: {"status": "ok", "task": {...}}"""
    if not isinstance(antwort, dict) or antwort.get("status") != "ok":
        return _antwort_grund(antwort)
    task = antwort.get("task")
    if not isinstance(task, dict):
        return "Antwort ohne Task-Objekt"
    if str(task.get("id") or "") != str(ref):
        return f"Antwort betrifft Task '{task.get('id')}' statt '{ref}'"
    if task.get("status") != "in_progress":
        return f"Task-Status '{task.get('status')}' statt 'in_progress'"
    return ""


def _pruefe_gate_persistiert(ref: str) -> str:
    """Persistierter Gate-Status: nur ein 'approved'-Gate gilt als ausgefuehrt."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    fn_load_gates = getattr(app_main, "_load_permission_gates", _load_permission_gates)
    try:
        gates = fn_load_gates() or {}
    except Exception as e:
        return f"Gate-Status nicht lesbar ({e})"
    gate = next((g for g in gates.get("gates", []) if str(g.get("id")) == str(ref)), None)
    if gate is None:
        return f"Gate '{ref}' nicht im Gate-Store gefunden"
    if gate.get("status") != "approved":
        return f"Gate-Status '{gate.get('status')}' statt 'approved'"
    return ""


def _pruefe_gate_antwort(antwort: Any, ref: str) -> str:
    """Vertrag von POST /api/permission-gates/{id}/decide: status ok|error|already_decided."""
    if not isinstance(antwort, dict) or antwort.get("status") != "ok":
        return _antwort_grund(antwort)
    if str(antwort.get("gate_id") or "") != str(ref):
        return f"Antwort betrifft Gate '{antwort.get('gate_id')}' statt '{ref}'"
    if str(antwort.get("decision") or "").lower() != "approve":
        return f"Antwort meldet Entscheidung '{antwort.get('decision')}' statt 'approve'"
    return _pruefe_gate_persistiert(ref)


def _pruefe_synthese_beleg(task: Any) -> str:
    """Persistierter Parent-Task der Synthese: finalized UND completed."""
    if task is None:
        return "Parent-Task nicht in Mission Control gefunden"
    if not task.get("synthesis_finalized"):
        return "synthesis_finalized nicht gesetzt"
    if task.get("status") != "completed":
        return f"Parent-Status '{task.get('status')}' statt 'completed'"
    return ""


async def _synthese_parent(pid: str):
    """(lesbar, task) aus dem persistierten Mission-Control-Store."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    fn_load_mc = getattr(app_main, "_load_mission_control_data", None)
    try:
        if fn_load_mc:
            data = await asyncio.to_thread(fn_load_mc) or {}
        else:
            from archon.core.mission_control import _load_mission_control_data as _def_load_mc

            data = await asyncio.to_thread(_def_load_mc) or {}
    except Exception as e:
        logger.warning(f"[Decision] Mission-Control-Store nicht lesbar: {e}")
        return False, None
    task = next((t for t in data.get("tasks", []) if str(t.get("id")) == str(pid)), None)
    return True, task

DOSSIER_READ_CAP_CHARS = 64_000


def _read_dossier_capped(path: str, max_chars: int = DOSSIER_READ_CAP_CHARS) -> str:
    """N08-F08: Sync-Helfer, NUR via asyncio.to_thread aufrufen, hart gekappt."""
    limit = max(1, min(int(max_chars or DOSSIER_READ_CAP_CHARS), DOSSIER_READ_CAP_CHARS))
    if not path or not os.path.isfile(path):
        return ""
    try:
        total_bytes = os.path.getsize(path)
    except OSError:
        total_bytes = 0
    with open(path, "r", encoding="utf-8", errors="replace") as df:
        text = df.read(limit + 1)
    if len(text) > limit:
        return (
            text[:limit]
            + f"\n\n[… gekürzt: Dossier {os.path.basename(path)}, "
            f"mindestens {max(total_bytes, len(text))} Byte …]"
        )
    return text

# D14/HIGH: "Erfolg ohne Effekt" darf keine Quittung erzeugen. Die
# Folgeaktionen bleiben als String-Vertrag (alte Tests/Consumer), aber der
# Endpoint bewertet das Ergebnis strukturiert. Jeder Fehler-Marker ⇒ ok=False.
_FOLGE_FEHLER_MARKER = (
    "Folgeaktion nicht ausgeführt:",
    "FEHLER",
    "nicht gestartet",
    "übersprungen",
    "nicht verifizierbar",
)


def _folge_fehler_grund(text: Any) -> str:
    """Gibt den Grund zurück, wenn der Folgetext keinen Effekt belegt."""
    wert = str(text or "")
    for marker in _FOLGE_FEHLER_MARKER:
        if marker in wert:
            return wert[:500]
    return ""


def _decision_followup_ergebnis(ergebnis_text: Any) -> Dict[str, Any]:
    """Strukturierte Bewertung einer Folgeaktion (ok/effekt/grund)."""
    text = str(ergebnis_text or "")
    grund = _folge_fehler_grund(text)
    return {
        "ok": not grund,
        "ergebnis": text,
        "effekt": "" if grund else text[:300],
        "grund": grund,
    }
