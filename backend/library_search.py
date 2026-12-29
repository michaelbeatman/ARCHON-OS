"""Suche, Verweise und Fragen über die Notizen im Obsidian-Vault."""

from __future__ import annotations

import os
import re
import threading
import time
from typing import Any, Dict, List, NamedTuple, Optional, Tuple

SKIP_DIRS = {"node_modules", "AgenticOS-2026", "_assets", "_raw_docs"}
# Namen, hinter denen Zugangsdaten liegen: weder durchsuchen noch an ein Modell geben.
_SECRET = re.compile(r"(?i)(api[-_ ]?keys?|passw[oö]rt|password|passwd|secret|token|zugangsdaten|credential)")
_WIKILINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")
_STOP = frozenset(
    "der die das den dem des ein eine einer einem einen und oder aber ist sind war wie was wer wo wann warum "
    "ich du er sie es wir ihr mein dein habe hast hat haben für von zu zum zur mit bei auf aus an im in am um "
    "über unter nach vor nicht kein keine gibt the and for with what how about".split()
)
_MAX_FILES = 20000
_MAX_CHARS = 40000
_TTL = 120.0

_lock = threading.Lock()
_index: Dict[str, Tuple[float, List["Note"]]] = {}


class Note(NamedTuple):
    path: str
    title: str
    mtime: float
    text: str
    low: str


def note_title(path: str) -> str:
    stem = os.path.splitext(os.path.basename(path))[0]
    return re.sub(r"\s+", " ", stem.removeprefix("_Index_").replace("_", " ")).strip() or stem


def area_of(path: str) -> str:
    return path.split("/", 1)[0] if "/" in path else ""


def _readable(name: str) -> bool:
    return name.lower().endswith((".md", ".txt")) and not name.startswith(".")


def _load(root: str, abs_path: str) -> Optional[Note]:
    try:
        if os.path.islink(abs_path):
            return None
        mtime = os.path.getmtime(abs_path)
        with open(abs_path, "r", encoding="utf-8", errors="ignore") as fh:
            text = fh.read(_MAX_CHARS)
    except OSError:
        return None
    rel = os.path.relpath(abs_path, root).replace(os.sep, "/")
    return Note(rel, note_title(rel), mtime, text, text.lower())


def _scan(root: str) -> List[Note]:
    notes: List[Note] = []
    for folder, dirs, files in os.walk(root):
        dirs[:] = sorted(d for d in dirs if not d.startswith(".") and d not in SKIP_DIRS and not _SECRET.search(d))
        for name in sorted(files):
            if not _readable(name) or _SECRET.search(name):
                continue
            note = _load(root, os.path.join(folder, name))
            if note is not None:
                notes.append(note)
            if len(notes) >= _MAX_FILES:
                return notes
    return notes


def notes_of(root: str, fresh: bool = False) -> List[Note]:
    now = time.monotonic()
    with _lock:
        cached = _index.get(root)
        if cached and not fresh and now - cached[0] < _TTL:
            return cached[1]
        notes = _scan(root)
        _index[root] = (now, notes)
        return notes


def terms_of(query: str) -> List[str]:
    words = re.findall(r"[\wäöüÄÖÜß-]+", str(query or "").lower())
    kept = [w for w in words if len(w) > 2 and w not in _STOP]
    return list(dict.fromkeys(kept or [w for w in words if w]))[:12]


def _snippet(note: Note, terms: List[str], width: int) -> str:
    hits = [i for i in (note.low.find(t) for t in terms) if i >= 0]
    start = max(0, (min(hits) if hits else 0) - width // 3)
    return re.sub(r"\s+", " ", note.text[start:start + width]).strip()


def _score(note: Note, terms: List[str]) -> int:
    title = note.title.lower()
    found = 0
    points = 0
    for term in terms:
        in_title, count = term in title, note.low.count(term)
        if in_title or count:
            found += 1
            points += (8 if in_title else 0) + min(count, 5)
    return points + found * found * 3 if found else 0


def _entry(note: Note, **extra: Any) -> Dict[str, Any]:
    return {"path": note.path, "title": note.title, "area": area_of(note.path), "mtime": note.mtime, **extra}


def _ranked(root: str, query: str, scope: str) -> List[Tuple[int, Note]]:
    terms = terms_of(query)
    prefix = scope.strip("/")
    pool = (n for n in notes_of(root) if not prefix or n.path == prefix or n.path.startswith(prefix + "/"))
    ranked = [(s, n) for s, n in ((_score(n, terms), n) for n in pool) if s > 0]
    ranked.sort(key=lambda pair: (-pair[0], -pair[1].mtime))
    return ranked


def search(root: str, query: str, scope: str = "", limit: int = 40) -> List[Dict[str, Any]]:
    terms = terms_of(query)
    return [_entry(n, snippet=_snippet(n, terms, 160)) for _s, n in _ranked(root, query, scope)[:limit]]


def passages(root: str, question: str, scope: str = "", limit: int = 6) -> List[Dict[str, Any]]:
    terms = terms_of(question)
    return [_entry(n, n=i + 1, text=_snippet(n, terms, 1500)) for i, (_s, n) in enumerate(_ranked(root, question, scope)[:limit])]


def recent(root: str, limit: int = 30) -> List[Dict[str, Any]]:
    return [_entry(n) for n in sorted(notes_of(root), key=lambda n: -n.mtime)[:limit]]


def _resolver(notes: List[Note]) -> Dict[str, str]:
    by_name: Dict[str, str] = {}
    for note in sorted(notes, key=lambda n: n.path.count("/")):
        stem = os.path.splitext(note.path)[0].lower()
        by_name.setdefault(stem, note.path)
        by_name.setdefault(stem.rsplit("/", 1)[-1], note.path)
        by_name.setdefault(note.title.lower(), note.path)
    return by_name


def _targets(note: Note, by_name: Dict[str, str]) -> Dict[str, str]:
    found: Dict[str, str] = {}
    for raw in _WIKILINK.findall(note.text):
        name = raw.strip()
        hit = by_name.get(name.lower().removesuffix(".md"))
        if hit:
            found[name] = hit
    return found


def links(root: str, path: str) -> Dict[str, Any]:
    notes = notes_of(root)
    by_name = _resolver(notes)
    current = next((n for n in notes if n.path == path), None)
    back = [_entry(n) for n in notes if n.path != path and path in _targets(n, by_name).values()]
    return {"targets": _targets(current, by_name) if current else {}, "backlinks": back[:50]}
