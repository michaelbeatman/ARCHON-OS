"""Bereitet die Bedeutungssuche (sqlite-vec) vor: Texte einlesen, zerlegen und beim eigenen Server einbetten."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping

from backend.arcx_connectors import ConnectorError

_SUFFIXES = {".md", ".txt", ".rst", ".csv", ".json", ".py", ".ts", ".html"}
_CHUNK = 1500
_MAX_CHUNKS = 2000
_BATCH = 32


def chunks(folder: Path, checked: Callable[[str], Path]) -> List[Dict[str, Any]]:
    """Textstuecke aller lesbaren Dateien. ``checked`` weist Pfade ab, die aus dem Arbeitsbereich fuehren."""
    found: List[Dict[str, Any]] = []
    for path in sorted(folder.rglob("*")):
        hidden = any(part.startswith(".") for part in path.relative_to(folder).parts)
        if hidden or path.suffix.lower() not in _SUFFIXES or not path.is_file() or path.stat().st_size > 1_000_000:
            continue
        try:
            real = checked(str(path))
        except ConnectorError:
            continue
        text = real.read_text(encoding="utf-8", errors="replace")
        found += [{"path": str(real), "text": text[i:i + _CHUNK]} for i in range(0, len(text), _CHUNK) if text[i:i + _CHUNK].strip()]
        if len(found) > _MAX_CHUNKS:
            raise ConnectorError("INPUT_INVALID", f"Der Ordner ist zu groß (mehr als {_MAX_CHUNKS} Textstücke). Bitte einen Unterordner wählen.")
    if not found:
        raise ConnectorError("INPUT_INVALID", "Im Ordner liegen keine lesbaren Texte.")
    return found


async def embed(texts: List[str], settings: Mapping[str, Any], node: Mapping[str, Any]) -> List[List[float]]:
    from backend.arcx_local import local_url, server

    model = str(settings.get("embed_model") or "").strip()
    if not model:
        raise ConnectorError("MODEL_MISSING", "In den Einstellungen des Bausteins fehlt embed_model.")
    api = server("Einbettungs-Server", local_url(settings.get("server_url")), node)
    vectors: List[List[float]] = []
    for start in range(0, len(texts), _BATCH):
        batch = texts[start:start + _BATCH]
        answer = await api.post_json("/api/embed", {"model": model, "input": batch}, reads=True)
        got = answer.get("embeddings") if isinstance(answer, dict) else None
        if not isinstance(got, list) or len(got) != len(batch):
            raise ConnectorError("CONNECTOR_FAILED", "Der Einbettungs-Server hat keine passende Antwort geliefert.")
        vectors += got
    return vectors
