"""Verfasser eines Berichts aus dem Kopf der Datei, ohne sie ganz zu lesen."""
from __future__ import annotations

import re
from pathlib import Path

_PATTERNS = (
    re.compile(r"^agent:\s*[\"']?([^\"'\n]+)", re.IGNORECASE | re.MULTILINE),
    re.compile(r"\*\*(?:Lead-|Ziel-)?Agent:\*\*\s*`?@?([^`|(\n]+)", re.IGNORECASE),
    re.compile(r"^-?\s*Agent:\s*([^\n|]+)", re.IGNORECASE | re.MULTILINE),
)
_HEAD_BYTES = 2000


def report_author(path: Path) -> str | None:
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as handle:
            head = handle.read(_HEAD_BYTES)
    except OSError:
        return None
    for pattern in _PATTERNS:
        hit = pattern.search(head)
        if hit and hit.group(1).strip():
            return hit.group(1).strip()[:80]
    return None
