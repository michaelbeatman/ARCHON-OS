"""Ergebnis eines Agenten-Programms ansehen und in den echten Ordner uebernehmen.

Uebernommen wird nur, was der Mensch gesehen hat (``token`` aus der Vorschau), und nur, wenn die
betroffenen Dateien seit dem Lauf unveraendert sind. Vorher legt Archon eine Sicherung an.
"""
from __future__ import annotations

import json
import os
import shutil
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any, Dict, List, Optional, Tuple

from backend.arcx_harness import (
    RECORD_NAME,
    HarnessError,
    file_diff,
    file_sha,
    skipped_name,
    source_folder,
)

DONE_NAME = "uebernommen.json"
_BACKUP_NAME = "vorher"
_DIFF_LIMIT = 200_000
_KINDS = ("neu", "geändert", "gelöscht")
_lock = threading.Lock()


class ApplyError(Exception):
    """Meldung fuer den Menschen, ``status`` ist der HTTP-Code."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


def result_dir_of(run_id: str, node_id: str) -> Path:
    """Ergebnisordner eines Schritts. Der Pfad stammt aus dem gespeicherten Lauf, nie aus der Anfrage."""
    from backend.workflow_dag_runner import get_workflow_run

    state = ((get_workflow_run(run_id) or {}).get("nodes") or {}).get(node_id) or {}
    return result_dir_from_patch(str((state.get("output") or {}).get("patch_path") or ""))


def result_dir_from_patch(patch: str) -> Path:
    from backend.arcx_loader import WORKSPACE_DIR

    if not patch:
        raise ApplyError(404, "Zu diesem Schritt gibt es keine Änderungen.")
    folder = Path(patch).resolve().parent
    if not folder.is_relative_to((WORKSPACE_DIR / "agent_workspace").resolve()):
        raise ApplyError(409, "Der Ergebnisordner liegt nicht in Archons Arbeitsbereich.")
    return folder


def _load(result_dir: Path) -> Tuple[Path, List[Dict[str, str]]]:
    try:
        record = json.loads((result_dir / RECORD_NAME).read_text(encoding="utf-8"))
        files = [{key: str(item[key]) for key in ("path", "change", "before", "after")} for item in record["files"]]
        source = source_folder(record["source"])
    except FileNotFoundError as exc:
        raise ApplyError(409, "Dieses Ergebnis lässt sich nicht übernehmen, es fehlt der Stand vor dem Lauf. Bitte neu starten.") from exc
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise ApplyError(409, "Das gespeicherte Ergebnis ist nicht lesbar.") from exc
    except HarnessError as exc:
        raise ApplyError(409, f"Der Ordner ist nicht mehr erreichbar oder nicht mehr erlaubt. {exc}") from exc
    return source, files


def _target(source: Path, rel: str) -> Path:
    """Ziel im echten Ordner: kein Ausbruch, keine Verknuepfung, keine Geheimnisdatei."""
    parts = PurePosixPath(rel).parts
    target = source.joinpath(*parts) if parts else source
    unsafe = not parts or "\\" in rel or PurePosixPath(rel).is_absolute() or ".." in parts or any(skipped_name(p) for p in parts)
    if unsafe or target.is_symlink() or not target.parent.resolve().is_relative_to(source.resolve()):
        raise ApplyError(409, f"Diese Datei darf nicht übernommen werden: {rel}")
    return target


def _read(path: Path) -> Optional[bytes]:
    try:
        return path.read_bytes()
    except (FileNotFoundError, NotADirectoryError):
        return None
    except OSError as exc:
        raise ApplyError(409, f"Nicht lesbar: {path.name}") from exc


def _check(result_dir: Path, source: Path, item: Dict[str, str]) -> Tuple[bytes, bytes, bool]:
    """Jetziger Inhalt, neuer Inhalt, Konflikt."""
    rel, kind = item["path"], item["change"]
    current = _read(_target(source, rel))
    new = b"" if kind == "gelöscht" else _read(result_dir / "dateien" / rel)
    if kind not in _KINDS or new is None or (kind != "gelöscht" and file_sha(new) != item["after"]):
        raise ApplyError(409, f"Das Ergebnis wurde nach dem Lauf verändert: {rel}")
    unchanged = current is None if kind == "neu" else current is not None and file_sha(current) == item["before"]
    return current or b"", new, not unchanged


def _token(source: Path, files: List[Dict[str, str]]) -> str:
    return file_sha(json.dumps([str(source), files], sort_keys=True).encode("utf-8"))


def preview(result_dir: Path) -> Dict[str, Any]:
    done = _read(result_dir / DONE_NAME)
    source, files = _load(result_dir)
    shown: List[Dict[str, Any]] = []
    budget = _DIFF_LIMIT
    for item in files:
        entry: Dict[str, Any] = {"path": item["path"], "change": item["change"], "conflict": False, "diff": ""}
        if not done:
            old, new, entry["conflict"] = _check(result_dir, source, item)
            if not entry["conflict"]:
                diff = file_diff(item["path"], old, new, created=item["change"] == "neu", deleted=item["change"] == "gelöscht")
                entry["diff"], entry["cut"] = diff[:budget], len(diff) > budget
                budget -= len(entry["diff"])
        shown.append(entry)
    return {
        "folder": str(source), "files": shown, "token": _token(source, files),
        "applied_at": str(json.loads(done).get("at") or "") if done else "",
    }


def _write(target: Path, data: bytes) -> None:
    """Erst daneben schreiben, dann tauschen: Eine halbe Datei kann so nicht entstehen."""
    target.parent.mkdir(parents=True, exist_ok=True)
    handle, name = tempfile.mkstemp(prefix=".archon-", dir=target.parent)
    try:
        with os.fdopen(handle, "wb") as out:
            out.write(data)
        if target.exists():
            shutil.copymode(target, name)
        else:
            os.chmod(name, 0o644)
        os.replace(name, target)
    except BaseException:
        Path(name).unlink(missing_ok=True)
        raise


def _restore(written: List[Tuple[Path, str, bytes]]) -> List[str]:
    failed: List[str] = []
    for target, kind, old in reversed(written):
        try:
            if kind == "neu":
                target.unlink(missing_ok=True)
            else:
                _write(target, old)
        except OSError:
            failed.append(target.name)
    return failed


def _audit(actor: str, source: Path, files: List[str]) -> None:
    from backend.audit_log import chained_audit_log

    chained_audit_log.record_event("arcx_harness", "harness_changes_applied", str(source), {"actor": actor, "files": files[:100]})


def apply(result_dir: Path, token: str, actor: str) -> Dict[str, Any]:
    """Alles oder nichts. Bei einem Schreibfehler stellt Archon den alten Stand wieder her."""
    with _lock:
        if (result_dir / DONE_NAME).exists():
            raise ApplyError(409, "Diese Änderungen sind schon übernommen.")
        source, files = _load(result_dir)
        if token != _token(source, files):
            raise ApplyError(409, "Das Ergebnis hat sich seit der Vorschau geändert. Bitte neu laden.")
        if not files:
            raise ApplyError(409, "Es gibt keine Änderungen.")
        plan = [(item, *_check(result_dir, source, item)) for item in files]
        conflicts = [item["path"] for item, _old, _new, conflict in plan if conflict]
        if conflicts:
            raise ApplyError(409, f"Nichts übernommen. Im Ordner inzwischen anders: {', '.join(conflicts[:10])}")
        written: List[Tuple[Path, str, bytes]] = []
        names = [item["path"] for item in files]
        try:
            for item, old, _new, _conflict in plan:
                if item["change"] != "neu":
                    _write(result_dir / _BACKUP_NAME / item["path"], old)
            for item, old, new, _conflict in plan:
                target = _target(source, item["path"])
                written.append((target, item["change"], old))
                if item["change"] == "gelöscht":
                    target.unlink()
                else:
                    _write(target, new)
            _audit(actor, source, names)
            stamp = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "by": actor, "files": names}
            _write(result_dir / DONE_NAME, json.dumps(stamp, ensure_ascii=False).encode("utf-8"))
        except Exception as exc:
            failed = _restore(written)
            if failed:
                raise ApplyError(500, f"Abgebrochen. Nicht zurückgesetzt: {', '.join(failed)}. Die Sicherung liegt in {result_dir / _BACKUP_NAME}") from exc
            reason = "Archon darf in diesen Ordner nicht schreiben." if isinstance(exc, PermissionError) else f"Fehler: {type(exc).__name__}."
            raise ApplyError(409, f"Nichts übernommen. {reason}") from exc
    return {"status": "ok", "folder": str(source), "files": names, "backup": str(result_dir / _BACKUP_NAME)}
