"""ARCX-Baustein "scrapling-fetch": holt eine Webseite durch Archons Adressprüfung und liest den Text mit Scrapling aus."""
from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, Dict
from urllib.parse import urlsplit

_MAX_BYTES = 5 * 1024 * 1024


def _text(html: str, selector: str) -> str:
    from scrapling.parser import Selector

    page = Selector(html)
    parts = page.css(selector) if selector else [page]
    return "\n\n".join(str(p.get_all_text(separator="\n", strip=True, ignore_tags=("script", "style", "noscript"))) for p in parts).strip()


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str) -> Dict[str, Any]:
    from backend.arcx_feed_reader import strict_privacy
    from utils.safe_http import safe_http_request

    url = str(inputs.get("url") or "").strip()
    if strict_privacy():
        return {"status": "blocked", "error": "Strenger Datenschutz ist aktiv. Es wurde nichts abgerufen.", "content": ""}
    if urlsplit(url).scheme != "https":
        return {"status": "error", "error": "Bitte eine Adresse angeben, die mit https:// beginnt.", "content": ""}
    try:
        import scrapling.parser  # noqa: F401
    except ImportError:
        return {"status": "error", "error_code": "PROGRAM_MISSING", "content": "",
                "error": "Das Python-Paket scrapling ist nicht installiert. Es wurde nichts abgerufen."}
    try:
        status, headers, raw = await asyncio.to_thread(safe_http_request, url, timeout=30.0, max_bytes=_MAX_BYTES, public_only=True)
        if not 200 <= status < 300:
            raise ValueError(f"Die Seite antwortet mit HTTP {status}.")
        if "html" not in str(headers.get("content-type") or "").lower():
            raise ValueError("Die Adresse liefert keine Webseite.")
        text = await asyncio.to_thread(_text, raw.decode("utf-8", errors="replace"), str(inputs.get("css_selector") or "").strip())
    except Exception as exc:  # Netz- und Parserfehler sind immer ein Fehlschlag
        return {"status": "error", "error": f"Abruf fehlgeschlagen: {exc}", "content": ""}
    if not text:
        return {"status": "error", "error": "Auf der Seite wurde kein Text gefunden.", "content": ""}
    target = Path(artifact_dir) / "scraped.txt"
    target.write_text(text, encoding="utf-8")
    return {"status": "ok", "content": text[: int(settings.get("max_chars") or 50000)], "extracted_path": str(target)}
