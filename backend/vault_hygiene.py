"""
backend/vault_hygiene.py
Obsidian-Vault Indexierer & Graph-Hygiene (Pillar 4 / 2nd Brain).
Scannt 01_PROJEKTE, generiert eine saubere Map of Content (_MOC_Projekt_Index.md)
und identifiziert verwaiste Notizen ohne Querverlinkung.
"""
import logging
_archon_exc_logger = logging.getLogger("vault_hygiene")

import os
import sys
import re
import tempfile
import datetime
from pathlib import Path
from typing import Dict, Any, List

def get_vault_path() -> str:
    from local_memory_bridge import LocalMemoryBridge
    bridge = LocalMemoryBridge()
    return bridge.vault_path

def _atomic_write_locked(path: str, content: str) -> None:
    """D03/MED: vault_write-Lock + mkstemp/fsync/os.replace fuer Vault-Notizen."""
    from backend.process_lock import try_acquire_loop_lock

    lock = try_acquire_loop_lock("vault_write", timeout=5.0)
    if lock is None:
        raise RuntimeError("Vault-Write verweigert: vault_write-Lock gehalten")
    try:
        directory = os.path.dirname(os.path.abspath(path)) or "."
        os.makedirs(directory, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=directory, prefix=".vault_", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(content)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, path)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise
    finally:
        lock.release()


def generate_vault_index_and_hygiene() -> Dict[str, Any]:
    try:
        from backend.tenant_context import resolve_vault_dir
        vpath = resolve_vault_dir()
    except Exception as exc:
        return {"status": "error", "message": f"Mandanten-Vault nicht erreichbar: {exc}"}

    projects_dir = os.path.join(vpath, "01_PROJEKTE")
    indexed_reports = []
    orphan_files = []

    if os.path.exists(projects_dir):
        for root, dirs, files in os.walk(projects_dir):
            for f in files:
                if f.endswith(".md"):
                    full_p = os.path.join(root, f)
                    rel_p = os.path.relpath(full_p, vpath)
                    stem = Path(f).stem
                    
                    if "endprodukt" in root.lower() or "bericht" in f.lower() or "briefing" in f.lower():
                        indexed_reports.append({"title": stem, "rel_path": rel_p})
                    else:
                        # Prüfe auf Wikilinks im Text
                        try:
                            with open(full_p, "r", encoding="utf-8", errors="ignore") as n_f:
                                txt = n_f.read()
                                if "[[" not in txt:
                                    orphan_files.append(rel_p)
                        except Exception as _exc:
                            _archon_exc_logger.debug("[vault_hygiene] Ignorierte Ausnahme (Z.46): %s", _exc)

    # Generiere _MOC_Projekt_Index.md
    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    moc_lines = [
        f"# 🧭 Map of Content — Projekt- & Berichts-Index",
        f"*Automatisch generiert von Archon OS Vault-Hygiene am {now_str}*",
        "",
        "## 📑 Zentral archivierte Endberichte & Ausarbeitungen",
        ""
    ]
    if indexed_reports:
        for r in indexed_reports:
            moc_lines.append(f"- [[{r['title']}]] — *`{r['rel_path']}`*")
    else:
        moc_lines.append("*Noch keine archivierten Endberichte erfasst.*")

    moc_lines.append("")
    moc_lines.append("## 🔍 Verwaiste Dokumente (ohne Querverlinkung)")
    if orphan_files:
        for o in orphan_files[:20]:
            moc_lines.append(f"- ⚠️ `{o}`")
    else:
        moc_lines.append("*Alle Dokumente im Projektordner sind vernetzt.*")

    moc_content = "\n".join(moc_lines)
    moc_file = os.path.join(projects_dir, "_MOC_Projekt_Index.md")
    try:
        _atomic_write_locked(moc_file, moc_content)
    except Exception as e:
        return {"status": "error", "message": f"Konnte Index nicht schreiben: {e}"}

    return {
        "status": "success",
        "index_file": moc_file,
        "indexed_reports_count": len(indexed_reports),
        "orphan_count": len(orphan_files),
        "message": f"Map of Content mit {len(indexed_reports)} Berichten generiert. {len(orphan_files)} verwaiste Notizen erkannt."
    }
