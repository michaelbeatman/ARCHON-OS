"""ARCX-Baustein "unlimited-ocr": Texterkennung mit Baidus Modell Unlimited-OCR auf dem eigenen Rechner.

Ollama, llama.cpp und vLLM sprechen denselben Weg ``/v1/chat/completions``, brauchen aber etwas andere Angaben.
"""
from __future__ import annotations

import asyncio
import base64
import os
import re
from pathlib import Path
from typing import Any, Dict, Iterator, List, Mapping, Tuple

from backend.arcx_connectors import ConnectorError, Inputs, number
from backend.arcx_local import guarded, local_url, server

_IMAGES = {".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".webp": "webp"}
_TASK = "document parsing."
_EXTRA: Dict[str, Dict[str, Any]] = {
    "ollama": {},
    "llama.cpp": {},
    # Vorgabe von Baidu: Die Marken muessen im Text bleiben, die Sperre verhindert Endlosschleifen.
    "vllm": {"skip_special_tokens": False, "vllm_xargs": {"ngram_size": 35, "window_size": 128}},
}
_BOX = r"\[+\s*\d+(?:\s*,\s*\d+){3}\s*\]+"
_MARKED = re.compile(rf"<\|ref\|>\s*(\w*)\s*<\|/ref\|>\s*<\|det\|>\s*{_BOX}\s*<\|/det\|>\s*")
_PLAIN = re.compile(rf"^(title|text|table|image|figure|formula|equation|list|header|footer|caption|\w+_\w+)\s*{_BOX}\s*", re.M)
_HEADINGS = ("title", "doc_title", "paragraph_title")


def clean(raw: str) -> str:
    """Nimmt Lagemarken heraus, Ueberschriften bleiben als solche erkennbar."""
    def label(found: "re.Match[str]") -> str:
        return "\n## " if found[1] in _HEADINGS else "\n"

    text = re.sub(r"<\|[^|>]*\|>", "", _PLAIN.sub(label, _MARKED.sub(label, raw)))
    text = re.sub(r"^#+ (?=#+ )", "", text, flags=re.M)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _pages(source: Path, limit: int) -> Iterator[Tuple[str, bytes]]:
    if source.suffix.lower() in _IMAGES:
        yield _IMAGES[source.suffix.lower()], source.read_bytes()
        return
    if source.suffix.lower() != ".pdf":
        raise ConnectorError("INPUT_INVALID", "Möglich sind PDF, PNG, JPG und WebP.")
    import fitz

    try:
        with fitz.open(source) as pdf:
            if len(pdf) > limit:
                raise ConnectorError("INPUT_INVALID", f"Das PDF hat {len(pdf)} Seiten, erlaubt sind {limit} (Einstellung max_pages).")
            for page in pdf:
                yield "png", page.get_pixmap(dpi=144).tobytes("png")
    except (RuntimeError, ValueError) as exc:
        raise ConnectorError("INPUT_INVALID", f"Das PDF lässt sich nicht lesen: {exc}") from exc


async def _read(inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> Dict[str, Any]:
    source = Inputs({"file_path": inputs.get("file_path")}).file()
    engine = str(settings.get("engine") or "ollama")
    if engine not in _EXTRA:
        raise ConnectorError("INPUT_INVALID", f"engine kann nur {', '.join(_EXTRA)} sein.")
    base = local_url(settings.get("server_url") or (os.environ.get("OLLAMA_BASE_URL") if engine == "ollama" else ""))
    api = server("Der OCR-Server", base.removesuffix("/v1"), node)
    pages, found = _pages(source, int(number(settings.get("max_pages") or 50, "max_pages"))), []
    while page := await asyncio.to_thread(next, pages, None):
        image = {"type": "image_url", "image_url": {"url": f"data:image/{page[0]};base64,{base64.b64encode(page[1]).decode('ascii')}"}}
        task = {"type": "text", "text": f"<image>{_TASK}" if engine == "vllm" else _TASK}
        answer = await api.post_json("v1/chat/completions", {
            "model": str(settings.get("model") or ""), "messages": [{"role": "user", "content": [image, task]}],
            "temperature": 0, "max_tokens": 8192, "stream": False, **_EXTRA[engine]})
        choice = (answer.get("choices") or [{}])[0]
        text = clean(str((choice.get("message") or {}).get("content") or ""))
        if choice.get("finish_reason") == "length":
            text += "\n\n(Hier fehlt der Rest der Seite, das Modell hat abgebrochen.)"
        found.append(text)
    if not any(found):
        raise ConnectorError("NOTHING_FOUND", "In der Datei wurde kein Text erkannt.")
    return _save(found, Path(folder))


def _save(pages: List[str], folder: Path) -> Dict[str, Any]:
    text = pages[0] if len(pages) == 1 else "\n\n".join(f"<!-- Seite {i} -->\n{page}" for i, page in enumerate(pages, 1))
    target = folder / "ocr.md"
    target.write_text(text, encoding="utf-8")
    return {"markdown_path": str(target), "content": text}


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_read(inputs, settings, artifact_dir, node))
