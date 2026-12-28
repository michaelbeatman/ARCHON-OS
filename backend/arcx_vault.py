"""ARCX-Baustein "core-obsidian-vault": durchsucht die Notizen der Zentralbibliothek. Nur lesend, ohne Netz."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, Iterator, List

_MAX_BYTES = 200_000


def _notes(vault: Path) -> Iterator[Path]:
    for folder, names, files in os.walk(vault):
        names[:] = sorted(n for n in names if not n.startswith("."))
        for name in sorted(files):
            path = Path(folder, name)
            # Verweise aus dem Vault heraus werden nicht gelesen.
            if name.endswith(".md") and path.resolve().is_relative_to(vault):
                yield path


def _search(vault: Path, query: str, limit: int) -> List[Dict[str, str]]:
    wanted, hits = query.lower(), []
    for path in _notes(vault):
        rel = path.relative_to(vault).as_posix()
        with path.open(encoding="utf-8", errors="replace") as handle:
            text = handle.read(_MAX_BYTES)
        at = text.lower().find(wanted)
        if at < 0 and wanted not in rel.lower():
            continue
        start = max(0, at - 200)
        hits.append({"path": rel, "excerpt": " ".join(text[start:start + 600].split())})
        if len(hits) >= limit:
            break
    return hits


def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str) -> Dict[str, Any]:
    from backend.post_task_pipeline import get_vault_dir

    query = str(inputs.get("query") or "").strip()
    vault = Path(get_vault_dir()).resolve()
    if len(query) < 3:
        return {"status": "error", "error": "Der Suchbegriff braucht mindestens drei Zeichen.", "content": ""}
    if not vault.is_dir():
        return {"status": "error", "error": "Die Zentralbibliothek ist nicht eingebunden.", "content": ""}
    hits = _search(vault, query, max(1, min(int(settings.get("max_hits") or 8), 30)))
    if not hits:
        return {"status": "error", "error_code": "NOTHING_FOUND", "error": f"Keine Notiz enthält „{query}“.", "content": ""}
    text = "\n\n".join(f"## {hit['path']}\n{hit['excerpt']}" for hit in hits)
    return {"status": "ok", "content": f"{len(hits)} Notizen gefunden.\n\n{text}", "hits": hits}
