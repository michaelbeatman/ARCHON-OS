"""Zentralbibliothek / RAG-Kontext-Builder für alle Archon-Profile im Chat.

Kombiniert:
1. Live-Ordnerübersicht & Volltext-Suche in `02_Wissensbibliothek` (und `00_Notebook_Synthesen`)
   im gemounteten Obsidian-Vault (`/app/obsidian_vault` bzw. `OBSIDIAN_VAULT_PATH`).
2. Optionale Vektor-Suche über `backend.rag_bridge` (AnythingLLM), sofern dort
   ein gültiger API-Key und indexierte Dokumente vorliegen.
"""
from __future__ import annotations

import logging
import os
import re
import time
from typing import Any, Dict, List, Tuple

logger = logging.getLogger("archon.library_rag")

_STOPWORDS = frozenset({
    "aber", "alle", "als", "also", "auch", "auf", "aus", "bei", "bin", "bis", "bist",
    "bitte", "damit", "dann", "das", "dass", "dein", "deine", "dem", "den", "der", "des",
    "dich", "die", "dies", "diese", "dieser", "dir", "doch", "dort", "durch", "ein", "eine",
    "einem", "einen", "einer", "eines", "für", "fuer", "gibt", "habe", "haben", "hat", "hier",
    "ich", "ihm", "ihn", "ihr", "ihre", "ist", "jetzt", "kann", "kein", "keine", "mal",
    "mein", "meine", "mit", "muss", "nach", "nicht", "noch", "nur", "oder", "ohne", "schon",
    "sehr", "sein", "seine", "sich", "sie", "sind", "soll", "über", "ueber", "und", "uns",
    "unser", "unter", "vom", "von", "vor", "war", "was", "weil", "wenn", "wer", "wie", "wir",
    "wird", "wo", "zum", "zur", "about", "and", "are", "for", "from", "have", "that", "the",
    "this", "with", "you", "your",
})

_CACHE_TTL_S = 60.0
_INDEX_CACHE: Dict[str, Any] = {"ts": 0.0, "vault": "", "folders": [], "files": []}


def _resolve_vault_root() -> str:
    for cand in (
        "/app/obsidian_vault",
        os.environ.get("OBSIDIAN_VAULT_PATH", ""),
        "/opt/data/obsidian",
        os.path.join(os.getcwd(), "obsidian_vault"),
    ):
        if cand and os.path.isdir(cand):
            return cand
    return ""


def _get_library_index(vault_root: str) -> Tuple[List[Tuple[str, int]], List[Tuple[str, str]]]:
    now = time.monotonic()
    if (
        _INDEX_CACHE["vault"] == vault_root
        and (now - float(_INDEX_CACHE["ts"])) < _CACHE_TTL_S
        and _INDEX_CACHE["folders"]
    ):
        return _INDEX_CACHE["folders"], _INDEX_CACHE["files"]

    folders: List[Tuple[str, int]] = []
    files: List[Tuple[str, str]] = []
    lib_dir = os.path.join(vault_root, "02_Wissensbibliothek")

    if os.path.isdir(lib_dir):
        for entry in sorted(os.listdir(lib_dir)):
            if entry.startswith(".") or entry.startswith("_"):
                continue
            full = os.path.join(lib_dir, entry)
            if os.path.isdir(full):
                cnt = 0
                for r, _ds, fs in os.walk(full):
                    for fn in fs:
                        if fn.lower().endswith((".md", ".txt")):
                            cnt += 1
                            if len(files) < 10000:
                                fp = os.path.join(r, fn)
                                files.append((os.path.relpath(fp, vault_root).replace("\\", "/"), fp))
                folders.append((entry, cnt))
            elif entry.lower().endswith((".md", ".txt")):
                files.append((f"02_Wissensbibliothek/{entry}", full))

    synth_dir = os.path.join(vault_root, "00_Notebook_Synthesen")
    if os.path.isdir(synth_dir):
        cnt = 0
        for r, _ds, fs in os.walk(synth_dir):
            for fn in fs:
                if fn.lower().endswith((".md", ".txt")):
                    cnt += 1
                    if len(files) < 10500:
                        fp = os.path.join(r, fn)
                        files.append((os.path.relpath(fp, vault_root).replace("\\", "/"), fp))
        if cnt:
            folders.append(("00_Notebook_Synthesen", cnt))

    _INDEX_CACHE.update({"ts": now, "vault": vault_root, "folders": folders, "files": files})
    return folders, files


def _extract_keywords(query_text: str) -> List[str]:
    tokens = re.findall(r"[A-Za-zÄÖÜäöüß0-9_-]{3,}", (query_text or "").lower())
    seen = set()
    out: List[str] = []
    for tok in tokens:
        if tok in _STOPWORDS or tok in seen:
            continue
        seen.add(tok)
        out.append(tok)
        if len(out) >= 12:
            break
    return out


def _search_vault_files(files: List[Tuple[str, str]], keywords: List[str], top_k: int = 4) -> List[Dict[str, str]]:
    if not keywords or not files:
        return []
    name_matched: List[Tuple[int, str, str]] = []
    other_files: List[Tuple[str, str]] = []
    for rel, fp in files:
        rel_low = rel.lower()
        nh = sum(4 for kw in keywords if kw in rel_low)
        if nh > 0:
            name_matched.append((nh, rel, fp))
        else:
            other_files.append((rel, fp))
    name_matched.sort(key=lambda x: x[0], reverse=True)
    candidates: List[Tuple[int, str, str]] = name_matched[:120] + [(0, r, f) for r, f in other_files[:180]]

    scored: List[Tuple[int, str, str, str]] = []
    for name_hits, rel, fp in candidates:
        try:
            if os.path.getsize(fp) > 512_000:
                continue
            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                content = fh.read(16_000)
        except OSError:
            continue
        low = content.lower()
        body_hits = sum(min(4, low.count(kw)) for kw in keywords if kw in low)
        score = name_hits + body_hits
        if score <= 0:
            continue
        pos = -1
        for kw in keywords:
            idx = low.find(kw)
            if idx >= 0:
                pos = idx
                break
        start = max(0, pos - 120) if pos >= 0 else 0
        snippet = re.sub(r"\s+", " ", content[start : start + 520]).strip()
        scored.append((score, rel, fp, snippet))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [{"path": rel, "snippet": snip} for _sc, rel, _fp, snip in scored[:top_k]]


def build_library_rag_context(query_text: str = "") -> str:
    """Erzeugt den kompakten [ZENTRALBIBLIOTHEK / RAG-KONTEXT]-Block für den System-Prompt."""
    vault_root = _resolve_vault_root()
    if not vault_root:
        return ""

    folders, files = _get_library_index(vault_root)
    if not folders and not files:
        return ""

    folder_summary = ", ".join(f"{name} ({cnt})" for name, cnt in folders[:18])
    lines: List[str] = [
        "\n\n[ZENTRALBIBLIOTHEK / RAG-KONTEXT (Obsidian Vault live verbunden)]",
        f"- **Verfügbare Wissensordner ({len(files)} MD/TXT-Dateien indexiert):** {folder_summary}",
        "- **Hinweis:** Du hast Lesezugriff auf diese Zentralbibliothek über die hier bereitgestellten Auszüge. Nenne bei Nutzung immer den exakten Dateipfad als Quelle.",
    ]

    keywords = _extract_keywords(query_text)
    vault_hits = _search_vault_files(files, keywords, top_k=4)
    if vault_hits:
        lines.append("- **Relevante Treffer aus der Zentralbibliothek zur aktuellen Anfrage:**")
        for hit in vault_hits:
            lines.append(f"  - Quelle `{hit['path']}`: {hit['snippet']}")

    # Optional: AnythingLLM Vektor-RAG (fail-soft, nur wenn erreichbar & authentifiziert)
    if query_text and len(query_text.strip()) >= 8 and os.environ.get("ANYTHINGLLM_API_KEY", "").strip():
        try:
            from backend.rag_bridge import rag_bridge
            rag_res = rag_bridge.query_vault_rag(query_text, top_k=3)
            chunks = rag_res.get("context_chunks") or []
            if rag_res.get("engine") == "docker_anything_llm" and chunks:
                lines.append("- **Zusätzliche AnythingLLM-Vektor-Treffer:**")
                for ch in chunks[:3]:
                    title = str(ch.get("title") or "Dokument")
                    txt = re.sub(r"\s+", " ", str(ch.get("text") or ""))[:450].strip()
                    if txt:
                        lines.append(f"  - Vektor-Quelle `{title}`: {txt}")
        except Exception as exc:
            logger.debug("[LibraryRAG] AnythingLLM-Zusatzabfrage übersprungen: %s", exc)

    return "\n".join(lines) + "\n"
