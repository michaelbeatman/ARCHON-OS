"""Zwischenstand und Abbruch laufender Recherchen, je Lauf-Kennung im Speicher."""

from __future__ import annotations

import threading
import time
from contextvars import ContextVar
from typing import Any, Dict, List, Optional

STEPS = (("search", "Quellen suchen"), ("check", "Quellen prüfen"), ("write", "Auswerten und schreiben"), ("save", "Dossier speichern"))
_KEEP_SECONDS = 3600
_LOCK = threading.Lock()
_RUNS: Dict[str, Dict[str, Any]] = {}
_CURRENT: ContextVar[str] = ContextVar("archon_research_run", default="")


class ResearchCancelled(Exception):
    """Der Mensch hat die Recherche abgebrochen."""


def begin(run_id: str) -> None:
    now = time.time()
    with _LOCK:
        for key in [k for k, run in _RUNS.items() if now - run["at"] > _KEEP_SECONDS]:
            del _RUNS[key]
        if run_id:
            early = _RUNS.get(run_id, {}).get("cancelled", False)
            _RUNS[run_id] = {"at": now, "step": "search", "details": {}, "sources": [], "cancelled": early, "done": False}
    _CURRENT.set(run_id)


def step(name: str, detail: str = "") -> None:
    """Meldet den laufenden Schritt und hält hier an, wenn abgebrochen wurde."""
    run_id = _CURRENT.get()
    with _LOCK:
        run = _RUNS.get(run_id)
        if run is None:
            return
        if run["cancelled"]:
            raise ResearchCancelled
        run["step"] = name
        if detail:
            run["details"][name] = detail


def sources(found: List[Dict[str, Any]]) -> None:
    """Gelesene Quellen, sobald sie da sind, mit ihrer Einstufung."""
    from backend.research_sources import get_domain_reputation

    with _LOCK:
        run = _RUNS.get(_CURRENT.get())
        if run is None:
            return
        known = {s["url"] for s in run["sources"]}
        for item in found:
            url = str(item.get("url") or "")
            if url.startswith(("http://", "https://")) and url not in known:
                known.add(url)
                rating = get_domain_reputation(str(item.get("domain") or "")).get("name", "Web")
                run["sources"].append({"url": url, "title": str(item.get("title") or url)[:200], "rating": rating})
        del run["sources"][100:]


def finish() -> None:
    with _LOCK:
        run = _RUNS.get(_CURRENT.get())
        if run is not None:
            run["done"] = True
    _CURRENT.set("")


def cancel(run_id: str) -> bool:
    with _LOCK:
        run = _RUNS.get(run_id)
        if run is None or run["done"]:
            return False
        run["cancelled"] = True
    return True


def snapshot(run_id: str) -> Optional[Dict[str, Any]]:
    with _LOCK:
        run = _RUNS.get(run_id)
        if run is None:
            return None
        keys = [key for key, _ in STEPS]
        current = keys.index(run["step"])
        steps = [
            {"id": key, "label": label, "detail": run["details"].get(key, ""), "state": "done" if run["done"] or i < current else "running" if i == current else "open"}
            for i, (key, label) in enumerate(STEPS)
        ]
        return {"steps": steps, "sources": list(run["sources"]), "cancelled": run["cancelled"], "done": run["done"]}
