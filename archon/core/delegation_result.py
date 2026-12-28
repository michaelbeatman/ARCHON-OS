"""Ergebnis eines Unterauftrags ablegen, belegen und melden."""

from __future__ import annotations

import asyncio
import datetime
import os
import re
import shutil
import tempfile
from typing import Any, Dict, Optional

from archon.core import delegation_store
from archon.core.delegation_context import _server_delegation_trace_context
from archon.core.mission_control import mc_get_parent_context_sqlite
from archon.core.paths import OPT_DATA_DIR
from archon.core.runtime import WORKSPACE_DIR, logger
from backend.handoff_desk import mark_truncated
from backend.platform_paths import PROJEKTE_DIR
from backend.supervisor_rollover import on_supervisor_failure, resolve_supervisor

_DELEGATION_RESULT_MAX_BYTES = int(
    os.environ.get("ARCHON_DELEGATION_RESULT_MAX_BYTES", str(2000))
)


def _atomic_write_text(path: str, text: str) -> None:
    """A04-B1/B2 (Suite 04): crash-sicherer Artefakt-Write.

    Tempfile im Zielverzeichnis + fsync + os.replace — ein Crash mitten im
    Write truncatiert NIE ein vorheriges Artefakt und hinterlaesst kein
    halbes Markdown (gleiche Invariante wie local_memory_bridge).
    """
    d = os.path.dirname(os.path.abspath(path)) or "."
    os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d, prefix=".archon_tmp_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _copy_delegation_attachments_sync(src_dir: str, medien_dir: str) -> None:
    """Anhangsverzeichnis lesen/kopieren — nur im Worker-Thread aufrufen."""
    from utils.path_jail import safe_filename, safe_path_within

    if not os.path.isdir(src_dir):
        return
    os.makedirs(medien_dir, exist_ok=True)
    for f in os.listdir(src_dir):
        src_f = os.path.join(src_dir, f)
        if os.path.isfile(src_f):
            sf_name = safe_filename(f)
            dst_f = safe_path_within(
                os.path.join(medien_dir, sf_name), [medien_dir],
                allow_write=True, allow_dirs=False,
            )
            shutil.copy2(src_f, dst_f)


def _capped_delegation_result(result: Any, limit: Optional[int] = None) -> str:
    """N08-F01: harte Obergrenze fuer das Obsidian-Ergebnis."""
    cap = max(1, int(limit or _DELEGATION_RESULT_MAX_BYTES))
    return mark_truncated(str(result or ""), cap, artifact="delegation_result")


def _write_capped_result_file(
    result_path: str, title: str, task_id: str, prof_id: str,
    status: str, result: Any, limit: Optional[int] = None,
) -> str:
    """Sync-Schreiber; ausschliesslich im Worker-Thread aufrufen."""
    text = _capped_delegation_result(result, limit)
    _atomic_write_text(
        result_path,
        f"# {str(title or 'Delegation')[:80]}\n\n"
        f"**Task:** `{task_id}` | **Ziel-Agent:** `@{prof_id}` "
        f"| **Status:** {str(status).upper()}\n\n{text}\n",
    )
    return text


async def _persist_delegation_result_async(
    *, result_path: str, title: str, task_id: str, prof_id: str,
    status: str, result: Any, limit: Optional[int] = None,
) -> str:
    """N08-F01: Obsidian-Schreibvorgang nie im Event-Loop."""
    return await asyncio.to_thread(
        _write_capped_result_file, result_path, title, task_id,
        prof_id, status, result, limit,
    )


def _delegation_watch_config() -> Dict[str, Any]:
    """Gespeicherte Delegations-Einstellungen; leer, wenn sie nicht lesbar sind."""
    try:
        from backend.autonomy_settings import get_module_config
        cfg = get_module_config("delegation") or {}
    except Exception:
        cfg = {}
    return cfg


def _positive_config_number(cfg: Dict[str, Any], key: str, default: float, cast: Any) -> float:
    try:
        value = cast(cfg.get(key, default))
    except (TypeError, ValueError):
        return default
    return value if value > 0 else default


def _supervisor_rollover_hint(status: str, prof_id: str) -> str:
    """Vertretung bei blockierten/fehlgeschlagenen Tasks ausloesen und beschreiben."""
    supervisor_hint = ""
    if status in ("blocked", "failed"):
        try:
            _current_supervisor = resolve_supervisor(str(prof_id))
            _rollover = on_supervisor_failure(
                str(prof_id), _current_supervisor, reason=str(status)
            )
            _new_supervisor = str(_rollover.get("new_supervisor") or _current_supervisor)
            _chain_val = _rollover.get("chain")
            _chain_str = ", ".join(str(x) for x in _chain_val) if isinstance(_chain_val, (list, tuple)) else _new_supervisor
            supervisor_hint = (
                f"\n\n**Supervisor-Rollover:** @{_new_supervisor} "
                f"(Kette: {_chain_str})"
            )
            logger.info(
                f"[Delegation] Rollover fuer {prof_id}: {_current_supervisor} -> {_new_supervisor} ({status})"
            )
        except Exception as rollover_exc:
            logger.debug(f"[Delegation] Supervisor-Rollover fehlgeschlagen: {rollover_exc}")
    return supervisor_hint


def _delegation_attachment_note(task_id: str, clean_tid: str) -> str:
    from utils.path_jail import safe_filename

    attach_note = ""
    try:
        attach_dir = os.path.join(OPT_DATA_DIR, "kanban", "attachments", clean_tid)
        if os.path.isdir(attach_dir):
            files = [safe_filename(f) for f in os.listdir(attach_dir) if os.path.isfile(os.path.join(attach_dir, f))]
            if files:
                attach_note = "\n\n**Angehängte Artefakte:**\n" + "\n".join(f"- {f}" for f in files)
    except OSError as att_exc:
        logger.debug(f"[Delegation] Anhangsverzeichnis fuer {task_id} nicht lesbar: {att_exc}")
    return attach_note


def _write_delegation_project_file(
    proj_folder: str, *, title: str, slug: str, clean_tid: str, task_id: str,
    prof_id: str, status: str, fan_parent: Any, fan_parent_title: Any,
) -> None:
    """PROJEKT.md einmalig anlegen; eine vorhandene Datei bleibt unveraendert."""
    proj_title = fan_parent_title if (fan_parent and fan_parent_title) else title
    p_herkunft = (f"Teilauftrag von Projekt `{fan_parent}`" if fan_parent
                  else f"Delegation über Archon OS (Task `{task_id}`)")
    p_parent_line = f'parent_project: "{fan_parent}"\n' if fan_parent else ""
    try:
        with open(os.path.join(proj_folder, "PROJEKT.md"), "x", encoding="utf-8") as fh:
            fh.write("---\nproject_folder: \"" + os.path.basename(proj_folder) + "\"\ncreated_at: \""
                    + str(datetime.datetime.now().timestamp()) + "\"\n"
                    "title: \"" + proj_title + "\"\nstatus: \"" + str(status)
                    + "\"\nsource_task: \"" + task_id + "\"\n"
                    "source: \"delegation_engine_v2\"\n" + p_parent_line + "---\n\n"
                    "# Projekt: " + str(proj_title) + "\n\n"
                    "- **Herkunft:** " + p_herkunft + "\n"
                    "- **Ziel-Agent:** `@" + str(prof_id) + "` | **Status:** " + str(status).upper() + "\n"
                    "- **Hauptdokument:** [[" + clean_tid + "-" + slug + "]]\n\n"
                    "### 📁 Projekt-Struktur:\n"
                    "- `01_Zwischenberichte/`: Entwürfe und Arbeitsprotokolle\n"
                    "- `02_Medien/`: Artefakte der Fachagenten\n"
                    "- `03_Endprodukte/`: [[" + clean_tid + "-" + slug + "]]"
                    + ("+ Lisa-Synthese + finale Beschlussvorlage" if fan_parent else "")
                    + "\n\n---\n[[00_VAULT_KNOWLEDGE]] | [[Archiv-Hubs]]\n")
    except FileExistsError:
        logger.debug(f"[Delegation] PROJEKT.md existiert bereits in {proj_folder}")


def _first_writable_projects_dir() -> Optional[str]:
    for cand in (os.path.join(delegation_store._get_obsidian_vault_dir(), "01_PROJEKTE"),
                  PROJEKTE_DIR,
                  os.path.join(WORKSPACE_DIR, "obsidian_vault", "01_PROJEKTE")):
        try:
            os.makedirs(cand, exist_ok=True)
            return cand
        except Exception:
            continue
    return None


async def _export_delegation_to_vault(
    *, task_id: str, clean_tid: str, prof_id: str, status: str, result: str,
    final_title: str, parent_pid: Optional[str],
) -> tuple[Optional[str], Optional[str]]:
    """Ergebnis im Obsidian-Vault ablegen: (Ordnername, Projektpfad).

    Scheitert der Export unterwegs, ist der Ordnername None. Der Projektpfad bleibt
    dann gesetzt, falls er schon feststand (Anhang des A2A-Envelopes).
    """
    from utils.path_jail import safe_filename, safe_path_within

    obsidian_rel = None
    proj_folder = None  # Batch D/1: Artefaktpfad fuer das A2A-Envelope.
    try:
        title = (final_title or "Delegation")[:80]
        slug = re.sub(r"[^a-zA-Z0-9]+", "-", title.lower()).strip("-")[:50] or "auftrag"
        obsidian_rel = _first_writable_projects_dir()
        if obsidian_rel:
            fan_parent = None
            fan_parent_title = None
            try:
                fan_parent, fan_parent_title = await asyncio.to_thread(
                    mc_get_parent_context_sqlite, task_id
                )
            except Exception as fp_exc:
                logger.debug(f"[Delegation] Parent-Kontext fuer {task_id} nicht ladbar: {fp_exc}")
            try:
                from backend.post_task_pipeline import project_folder_name
                proj_name = project_folder_name({
                    "id": clean_tid, "title": final_title or "Delegation",
                    "parent_project_id": fan_parent or "",
                    "parent_project_title": fan_parent_title or "",
                })
            except Exception:
                proj_name = f"{datetime.datetime.now().strftime('%Y%m%d')}-{clean_tid}-{slug}"
            proj_folder = safe_path_within(os.path.join(obsidian_rel, proj_name), [obsidian_rel], allow_dirs=True)
            target_sub = "01_Zwischenberichte" if parent_pid else "03_Endprodukte"
            dest_dir = os.path.join(proj_folder, target_sub)
            os.makedirs(dest_dir, exist_ok=True)
            for sub in ("01_Zwischenberichte", "02_Medien", "03_Endprodukte"):
                os.makedirs(os.path.join(proj_folder, sub), exist_ok=True)
            try:
                att_src = os.path.join(OPT_DATA_DIR, "kanban", "attachments", clean_tid)
                medien_dir = os.path.join(proj_folder, "02_Medien")
                await asyncio.to_thread(_copy_delegation_attachments_sync, att_src, medien_dir)
            except Exception as cp_exc:
                logger.warning(f"[Delegation] Medien-Kopie fuer {task_id} fehlgeschlagen: {cp_exc}")
            result_fn = safe_filename(f"{clean_tid}-{slug}.md")
            result_path = safe_path_within(os.path.join(dest_dir, result_fn), [dest_dir], allow_write=True, allow_dirs=False)
            # N08-F01: kein blockierendes FS-I/O im Event-Loop und keine
            # ungekappte Ergebnisdatei.
            await _persist_delegation_result_async(
                result_path=result_path, title=title, task_id=task_id,
                prof_id=prof_id, status=status, result=result,
            )
            _write_delegation_project_file(
                proj_folder, title=title, slug=slug, clean_tid=clean_tid, task_id=task_id,
                prof_id=prof_id, status=status, fan_parent=fan_parent,
                fan_parent_title=fan_parent_title,
            )
            obsidian_rel = os.path.basename(proj_folder)
    except Exception as oe:
        logger.warning(f"[Delegation] Obsidian-Export fehlgeschlagen: {oe}")
        obsidian_rel = None
    return obsidian_rel, proj_folder


def _delegation_result_message(
    *, task_id: str, status: str, result: str, attach_note: str, obsidian_rel: Optional[str],
) -> str:
    """Text fuer die Sub-Session; der Status entscheidet ueber die Fassung."""
    if status == "done":
        msg = ("✅ DELEGATION ABGESCHLOSSEN — Der Sub-Agent hat die Aufgabe erledigt.\n\n"
               f"**Zusammenfassung/Ergebnis:**\n{result or '(siehe Kanban-Task und Anhänge)'}{attach_note}\n\n"
               f"Task-ID: {task_id} | Status im Kanban: done"
               + (f"\n📁 Obsidian-Projekt: `01_PROJEKTE/{obsidian_rel}` (auch im Showroom sichtbar)" if obsidian_rel else ""))
    elif status == "review":
        msg = ("🔍 DELEGATION IN REVIEW — Das Ergebnis liegt zur Prüfung bereit.\n\n"
               f"**Ergebnis:**\n{result or '(siehe Kanban-Task)'}{attach_note}\n\nTask-ID: {task_id}")
    else:
        msg = ("⛔ DELEGATION BLOCKIERT — Der Sub-Agent konnte die Aufgabe nicht abschließen.\n\n"
               f"**Grund/Eskalation:**\n{result or 'Siehe Task-Events im Kanban (Kommentare des Agenten).'}{attach_note}\n\n"
               f"Task-ID: {task_id} | Ggf. Kontextdaten nachliefern oder Aufgabe umformulieren."
               + (f"\n📁 Dokumentation: `01_PROJEKTE/{obsidian_rel}`" if obsidian_rel else ""))
    return msg


async def _report_delegation_result(
    *, task_id: str, clean_tid: str, status: str, result: str, final_title: str,
    obsidian_rel: Optional[str],
) -> None:
    """Entscheidung registrieren (review/blocked) oder Statusmeldung verschicken."""
    try:
        _doss_dir = None
        vault_dir = delegation_store._get_obsidian_vault_dir()
        if obsidian_rel:
            try:
                _doss_dir = os.path.join(vault_dir, "01_PROJEKTE",
                                         obsidian_rel, "01_Zwischenberichte")
            except Exception:
                _doss_dir = None
        if status in ("review", "blocked"):
            # D16/M5: Vault ist die letzte Systemgrenze der Propagation.
            # Der Trace-Kontext kommt aus derselben SSOT wie die signierte
            # Übergabe — kein zweiter Root an der Dateisystemgrenze.
            _vault_trace = _server_delegation_trace_context({})
            _doss = None
            if _doss_dir and (result or "").strip():
                try:
                    from backend.dossier_builder import build_dossier_from_report
                    _doss = build_dossier_from_report(
                        f"{'Review' if status == 'review' else 'Blockiert'}: {final_title}",
                        result, _doss_dir, f"{clean_tid}_{status}",
                        ref_id=task_id, quelle="Archon-Delegation",
                        trace_id=_vault_trace["trace_id"],
                        span_id=_vault_trace["span_id"],
                        traceparent=_vault_trace["traceparent"])
                except Exception as _de:
                    logger.warning(f"[Delegation] Dossier fehlgeschlagen: {_de}")
            await asyncio.to_thread(
                delegation_store._register_decision, task_id, "delegation_review",
                final_title, result, task_id, _doss, "",
                {"agent_blocked": True} if status == "blocked" else None,
                f"01_PROJEKTE/{obsidian_rel}" if obsidian_rel else None,
                trace_id=_vault_trace["trace_id"],
                span_id=_vault_trace["span_id"],
                traceparent=_vault_trace["traceparent"])
        else:
            from telegram_notify import notify_task_status
            notify_task_status(task_id, status, final_title, result, obsidian_rel or "",
                               dossier_dir=_doss_dir or "")
    except Exception as tg_err:
        logger.warning(f"[Telegram] Delegations-Ping für Task {task_id} fehlgeschlagen: {tg_err}")
