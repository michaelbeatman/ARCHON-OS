#!/usr/bin/env python3
"""
ARCHON OS: NotebookLM Studio & Grounded Retrieval Engine
utils/notebook_engine.py

Verwaltet dynamische Projekt-Notebooks, extrahiert und indiziert Quellen (PDF/DOCX/TXT),
fuehrt abfragegestuetzte Retrieval-Synthesen (Grounded Deep Chat) mit exakten Seitenzitaten durch
und synchronisiert Erkenntnisse 1-Click in den Obsidian-Vault.
"""
import logging

_archon_exc_logger = logging.getLogger("notebook_engine")

import datetime
import json
import math
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from archon.core.paths import OBSIDIAN_VAULT, OPT_DATA_DIR

try:
    import httpx as _httpx
    httpx: Any = _httpx
except ImportError:
    httpx = None

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

try:
    from utils.batch_library_importer import (
        extract_docx,
        extract_pdf,
        extract_txt,
        resolve_raw_docs_dir,
        resolve_vault_path,
        slugify,
    )
except ImportError:
    from batch_library_importer import (  # type: ignore[no-redef]
        extract_docx,
        extract_pdf,
        extract_txt,
        resolve_raw_docs_dir,
        resolve_vault_path,
        slugify,
    )

try:
    from utils.path_jail import PathJailError, safe_filename, safe_path_within
except ImportError:
    from path_jail import PathJailError, safe_filename, safe_path_within  # type: ignore[no-redef]


def get_data_dir() -> str:
    """Ermittelt das Datenverzeichnis fuer persistente Notebook-Konfigurationen."""
    candidates = [
        "/app/data",
        OPT_DATA_DIR,
        "data",
        "agent_workspace"
    ]
    for c in candidates:
        if os.path.exists(c):
            return os.path.abspath(c)
    d = os.path.abspath("data")
    os.makedirs(d, exist_ok=True)
    return d


NOTEBOOKS_FILE = os.path.join(get_data_dir(), "notebooks.json")


def load_notebooks_data() -> Dict[str, dict]:
    """Laedt alle Notebooks aus der JSON-Datenbank."""
    if not os.path.exists(NOTEBOOKS_FILE):
        # Default starter notebook
        default_data = {
            "nb_default": {
                "id": "nb_default",
                "name": "General Research & Immobilien",
                "description": "Standard-Notebook fuer uebergeordnete Analysen und Modulbau-Recherchen.",
                "created_at": datetime.datetime.now().isoformat(),
                "sources": [],
                "chat_history": []
            }
        }
        save_notebooks_data(default_data)
        return default_data
    
    try:
        with open(NOTEBOOKS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"[NOTEBOOK_ENGINE] Load error: {e}", file=sys.stderr)
        return {}


def save_notebooks_data(data: Dict[str, dict]):
    """Speichert alle Notebooks persistent ab.

    D-19: Der Write ist atomar (tmp + os.replace). Ein Abbruch mitten im
    ``json.dump`` hinterliess previously eine kaputte Datei, die beim
    naechsten Laden still auf ``{}`` zurueckfiel.
    """
    os.makedirs(os.path.dirname(NOTEBOOKS_FILE), exist_ok=True)
    tmp_path = f"{NOTEBOOKS_FILE}.tmp.{os.getpid()}"
    try:
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, NOTEBOOKS_FILE)
    finally:
        if os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError as _exc:
                _archon_exc_logger.debug("[notebook_engine] Ignorierte Ausnahme (Z.119): %s", _exc)


def _append_chat_history(notebook_id: str, entries: List[dict]) -> None:
    """Haengt Chat-Eintraege an den AKTUELLEN Stand an (kein Snapshot).

    D-19: Read-Modify-Write auf dem frisch geladenen Zustand. Wer waehrend
    der LLM-Synthese eine Quelle hinzufuegt oder einen weiteren Turn
    speichert, geht hier nicht verloren.
    """
    data = load_notebooks_data()
    if notebook_id not in data:
        return
    data[notebook_id].setdefault("chat_history", []).extend(entries)
    save_notebooks_data(data)


def list_notebooks() -> List[dict]:
    """Liefert die Liste aller aktiven Notebooks inklusive Quellen-Counter."""
    data = load_notebooks_data()
    result = []
    for nb_id, nb in data.items():
        result.append({
            "id": nb_id,
            "name": nb.get("name", nb_id),
            "description": nb.get("description", ""),
            "created_at": nb.get("created_at", ""),
            "sources_count": len(nb.get("sources", [])),
            "messages_count": len(nb.get("chat_history", []))
        })
    return sorted(result, key=lambda x: x["created_at"], reverse=True)


def get_notebook(notebook_id: str) -> Optional[dict]:
    """Liefert die vollstaendigen Daten eines Notebooks."""
    data = load_notebooks_data()
    return data.get(notebook_id)


def create_notebook(name: str, description: str = "") -> dict:
    """Erstellt ein neues Projekt-Notebook."""
    data = load_notebooks_data()
    nb_slug = slugify(name)
    nb_id = f"nb_{nb_slug}_{int(time.time())}"
    
    new_nb = {
        "id": nb_id,
        "name": name.strip(),
        "description": description.strip(),
        "created_at": datetime.datetime.now().isoformat(),
        "sources": [],
        "chat_history": []
    }
    data[nb_id] = new_nb
    save_notebooks_data(data)
    return new_nb


def delete_notebook(notebook_id: str) -> bool:
    """Loescht ein Notebook."""
    data = load_notebooks_data()
    if notebook_id in data:
        del data[notebook_id]
        save_notebooks_data(data)
        return True
    return False


def list_sources(notebook_id: str) -> List[dict]:
    """Gibt alle Quellen eines Notebooks zurueck."""
    nb = get_notebook(notebook_id)
    if not nb:
        return []
    
    clean_sources = []
    for s in nb.get("sources", []):
        clean_sources.append({
            "id": s.get("id"),
            "title": s.get("title", s.get("filename", "Unbekannt")),
            "filename": s.get("filename", ""),
            "type": s.get("type", "doc"),
            "status": s.get("status", "Indexiert"),
            "pages_count": s.get("pages_count", 1),
            "ocr_used": s.get("ocr_used", False),
            "chunks_count": len(s.get("chunks", [])),
            "added_at": s.get("added_at", "")
        })
    return clean_sources


def add_source_file(notebook_id: str, file_bytes: bytes, filename: str) -> dict:
    """Extrahiert ein Dokument, indiziert Seiten & Chunks und haengt es an das Notebook an."""
    data = load_notebooks_data()
    if notebook_id not in data:
        raise ValueError(f"Notebook '{notebook_id}' existiert nicht.")

    raw_dir = resolve_raw_docs_dir()
    os.makedirs(raw_dir, exist_ok=True)

    # F19/M-03: Der Multipart-Filename ist Angreifer-Eingabe. Erst auf den
    # Basisnamen reduzieren (Backslash wie Separator), dann den Zielpfad durch
    # das Jail mit *nur* raw_dir schicken — wie beim Library-Upload in main.py.
    safe_name = safe_filename(filename)
    try:
        saved_file_path = safe_path_within(
            os.path.join(raw_dir, safe_name), [raw_dir],
            must_exist=False, allow_write=True, allow_dirs=False,
        )
    except PathJailError as exc:
        raise PathJailError(f"Dateiname nicht erlaubt: {exc}") from exc

    with open(saved_file_path, "wb") as f:
        f.write(file_bytes)

    # Extraktion
    ext = os.path.splitext(safe_name)[1].lower()
    doc_slug = slugify(os.path.splitext(safe_name)[0])
    vault_dir = resolve_vault_path()
    assets_dir = os.path.join(vault_dir, "02_Wissensbibliothek", "_assets")
    os.makedirs(assets_dir, exist_ok=True)

    if ext == ".pdf":
        extracted = extract_pdf(saved_file_path, assets_dir, doc_slug)
    elif ext in [".docx", ".doc"]:
        extracted = extract_docx(saved_file_path, assets_dir, doc_slug)
    else:
        extracted = extract_txt(saved_file_path)

    # Erzeuge Text-Chunks mit Seitenangaben fuer Grounded Retrieval
    chunks = []
    pages = extracted.get("pages", [])
    for p in pages:
        p_num = p.get("page_num", 1)
        p_text = p.get("content", "").strip()
        if not p_text:
            continue
        
        # Split large pages in sub-chunks of ~800 chars with overlap
        words = p_text.split()
        chunk_size = 150
        for i in range(0, len(words), 120):
            chunk_words = words[i:i + chunk_size]
            chunk_text = " ".join(chunk_words)
            if len(chunk_text) > 30:
                chunks.append({
                    "page": p_num,
                    "text": chunk_text
                })

    source_id = f"src_{doc_slug}_{int(time.time())}"
    source_entry = {
        "id": source_id,
        "title": os.path.splitext(safe_name)[0].replace("_", " ").replace("-", " ").title(),
        "filename": safe_name,
        "type": ext.lstrip("."),
        "status": "Bereit & Indexiert",
        "pages_count": extracted.get("total_pages", len(pages)),
        "ocr_used": extracted.get("ocr_used", False),
        "total_images": extracted.get("total_images", 0),
        "chunks": chunks,
        "raw_path": saved_file_path,
        "added_at": datetime.datetime.now().isoformat()
    }

    # An Notebook anhaengen
    data[notebook_id].setdefault("sources", []).append(source_entry)
    save_notebooks_data(data)

    return {
        "status": "success",
        "source_id": source_id,
        "title": source_entry["title"],
        "pages_count": source_entry["pages_count"],
        "chunks_indexed": len(chunks)
    }


def add_source_from_vault(notebook_id: str, rel_path: str) -> dict:
    """Verknuepft ein bereits im Vault (02_Wissensbibliothek) liegendes Dokument."""
    data = load_notebooks_data()
    if notebook_id not in data:
        raise ValueError(f"Notebook '{notebook_id}' existiert nicht.")

    vault_dir = resolve_vault_path()
    # M-02(c): `rel_path` kam ungefiltert in os.path.join — `../../` las ausserhalb
    # der Wissensbibliothek und legte den Inhalt als Chunks im Notebook ab.
    library_root = os.path.join(vault_dir, "02_Wissensbibliothek")
    try:
        full_path = safe_path_within(
            os.path.join(library_root, str(rel_path).lstrip("/\\")),
            [library_root], must_exist=False, allow_dirs=False,
        )
    except PathJailError as exc:
        raise PathJailError(
            f"Vault-Dokument ausserhalb der Wissensbibliothek: {rel_path!r}"
        ) from exc
    if not os.path.exists(full_path):
        raise FileNotFoundError(f"Vault-Dokument '{rel_path}' nicht gefunden.")

    with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
        content = f.read()

    filename = os.path.basename(full_path)
    doc_slug = slugify(filename.replace(".md", ""))
    
    # Chunks erzeugen
    chunks = []
    sections = re.split(r"(?:###?\s*Seite\s*(\d+)|##\s*)", content)
    current_page = 1
    for sec in sections:
        if not sec:
            continue
        if sec.isdigit():
            current_page = int(sec)
            continue
        if len(sec.strip()) > 30:
            chunks.append({
                "page": current_page,
                "text": sec.strip()
            })

    if not chunks:
        chunks.append({"page": 1, "text": content[:3000]})

    source_id = f"src_vault_{doc_slug}_{int(time.time())}"
    source_entry = {
        "id": source_id,
        "title": filename.replace(".md", "").replace("_", " ").title(),
        "filename": filename,
        "type": "vault_note",
        "status": "Bereit & Indexiert",
        "pages_count": max(1, len(chunks)),
        "ocr_used": "ocr_used: true" in content.lower(),
        "chunks": chunks,
        "raw_path": full_path,
        "added_at": datetime.datetime.now().isoformat()
    }

    data[notebook_id].setdefault("sources", []).append(source_entry)
    save_notebooks_data(data)
    return {"status": "success", "source_id": source_id, "title": source_entry["title"]}


def delete_source(notebook_id: str, source_id: str) -> bool:
    """Entfernt eine Quelle aus dem Notebook."""
    data = load_notebooks_data()
    if notebook_id in data:
        sources = data[notebook_id].get("sources", [])
        data[notebook_id]["sources"] = [s for s in sources if s.get("id") != source_id]
        save_notebooks_data(data)
        return True
    return False


def score_chunk_relevance(query_terms: list[str], chunk_text: str) -> float:
    """Berechnet einen Relevanz-Score fuer Text-Chunks basierend auf Term-Frequenz & Naehe."""
    text_lower = chunk_text.lower()
    score = 0.0
    for term in query_terms:
        if not term:
            continue
        count = text_lower.count(term)
        if count > 0:
            # Term match
            score += 2.0 * math.log(1 + count)
            # Exact phrase or heading bonus
            if f"# {term}" in text_lower or f"## {term}" in text_lower:
                score += 5.0
    return score


def perform_grounded_retrieval(notebook: dict, query: str, top_k: int = 5) -> Tuple[List[dict], List[str]]:
    """Findet die relevantesten Chunks aller Quellen im Notebook und liefert Quellennachweise."""
    sources = notebook.get("sources", [])
    if not sources:
        return [], []

    # Query zerlegen
    clean_q = re.sub(r"[^\w\s]", " ", query.lower())
    terms = [w.strip() for w in clean_q.split() if len(w.strip()) > 2]
    
    scored_chunks = []
    for s in sources:
        src_title = s.get("title", s.get("filename", "Dokument"))
        for ch in s.get("chunks", []):
            sc = score_chunk_relevance(terms, ch.get("text", ""))
            if sc > 0.1 or len(terms) == 0:
                scored_chunks.append({
                    "score": sc,
                    "source_title": src_title,
                    "filename": s.get("filename", ""),
                    "page": ch.get("page", 1),
                    "text": ch.get("text", "")
                })

    scored_chunks.sort(key=lambda x: x["score"], reverse=True)
    top_chunks = scored_chunks[:top_k]
    
    # N01-F01/F02: kein Fallback mit score=1.0 ohne echten Term-Treffer.

    citations = []
    seen_cits = set()
    for c in top_chunks:
        cit_key = f"{c['source_title']} (Seite {c['page']})"
        if cit_key not in seen_cits:
            citations.append(cit_key)
            seen_cits.add(cit_key)

    return top_chunks, citations


async def generate_grounded_llm_response(prompt: str, context_chunks: List[dict], citations: List[str]) -> str:
    """Generiert die finale Antwort ueber verfuegbare KI-Endpunkte (Omniroute/Hermes/Ollama/Fallback)."""
    context_text = "\n\n".join([
        f"--- QUELLE: {c['source_title']} (Seite {c['page']}) ---\n{c['text']}"
        for c in context_chunks
    ])

    system_instruction = (
        "Du bist das Archon OS NotebookLM Retrieval Cockpit. Du beantwortest Fachfragen "
        "AUSSCHLIESSLICH auf Basis der folgenden belegten Dokumenten-Auszuege.\n"
        "Regeln:\n"
        "1. Antworte praezise, strukturiert (mit Aufzaehlungspunkten oder Tabellen) und auf Deutsch.\n"
        "2. Zitiere konkrete Fakten immer mit Belegen im Text, z. B. [Dokumentname, S. X].\n"
        "3. Spekuliere nicht, wenn Fakten in den Quellen fehlen; nenne die belegten Grenzen.\n\n"
        f"VERFUEGBARE QUELLEN-AUSZUEGE:\n{context_text}"
    )

    # 1. Versuche Omniroute (Port 20128) oder Hermes (Port 9119)
    endpoints = [
        ("http://omniroute:20128/v1/chat/completions", {"model": "default"}),
        ("http://hermes-dashboard:9119/api/chat", {})
    ]

    if httpx:
        from backend.llm_egress_guard import (
            ZeroEgressBlockedError,
            audit_dispatch_async,
            enforce_egress_firewall_for_url,
            evaluate_and_gate_llm_dispatch,
            log_completed_llm_dispatch,
            sanitize_outbound_llm_payload,
        )
        for url, extra_payload in endpoints:
            try:
                prov_id = "omniroute" if "omniroute" in url else "hermes"
                mod_id = str(extra_payload.get("model") or "hermes-gateway")
                gate = evaluate_and_gate_llm_dispatch(
                    agent_id="notebook_engine",
                    provider=prov_id,
                    model=mod_id,
                    messages=[{"role": "user", "content": prompt}],
                    intended_url=url,
                )
                eff_url = gate["target_url"] if gate.get("routed_to_local") else url
                eff_prov = gate["provider"] if gate.get("routed_to_local") else prov_id
                eff_mod = gate["model"] if gate.get("routed_to_local") else mod_id
                payload = {
                    "messages": [
                        {"role": "system", "content": system_instruction},
                        {"role": "user", "content": prompt}
                    ],
                    **({"model": eff_mod} if gate.get("routed_to_local") else extra_payload),
                }
                # F-023 (S-4.9): Zero-Egress-URL-Firewall + DLP vor JEDEM
                # externen Dispatch. Beide Gates sind fail-closed;
                # ZeroEgressBlockedError wird unten abgefangen (break →
                # lokaler Fallback), alle anderen Fehler überspringt den Hop.
                enforce_egress_firewall_for_url(eff_url, agent_id="notebook_engine")
                payload = sanitize_outbound_llm_payload(  # type: ignore[assignment]
                    payload,
                    agent_id="notebook_engine",
                    is_local=bool(gate.get("routed_to_local")),
                )
                async with httpx.AsyncClient(timeout=25.0) as client:
                    resp = await client.post(eff_url, json=payload)
                    await audit_dispatch_async(
                        agent_id="notebook_engine",
                        provider=eff_prov,
                        model=eff_mod,
                        target_endpoint=eff_url,
                        http_status=resp.status_code,
                        data_category=gate["data_category"],
                        zero_egress_active=gate["zero_egress_active"],
                    )
                    if resp.status_code == 200:
                        res_json = resp.json()
                        content = res_json.get("choices", [{}])[0].get("message", {}).get("content", "")
                        if content:
                            return content
            except ZeroEgressBlockedError:
                # D12: Zero-Egress darf NIE durch eine lokal erfundene
                # „Fundierte Analyse" ersetzt werden.
                raise
            except Exception:
                continue

    # D12: keine echte LLM-Antwort -> harter Fehler, keine erfundenen Fakten.
    raise RuntimeError(
        "LLM_NOT_AVAILABLE: kein Provider lieferte eine echte Antwort; "
        "keine lokale Synthese ohne LLM-Ausfuehrung."
    )


async def query_notebook(notebook_id: str, prompt: str) -> dict:
    """Fuehrt eine vollstaendige Grounded-Query fuer ein Notebook aus und speichert den Verlauf."""
    data = load_notebooks_data()
    if notebook_id not in data:
        raise ValueError(f"Notebook '{notebook_id}' nicht gefunden.")

    nb = data[notebook_id]
    sources = nb.get("sources", [])
    if not sources:
        return {
            "response": "⚠️ Dieses Notebook enthaelt noch keine Quellen. Bitte lade links Dokumente (PDF, DOCX) hoch oder verknuepfe Notizen aus der Wissensbibliothek.",
            "citations": []
        }

    # Retrieval
    chunks, citations = perform_grounded_retrieval(nb, prompt)
    # N01-F01: ohne Treffer bleibt `chunks` leer. Es wird KEIN score=1.0
    # erfunden; eine echte LLM-Antwort ist moeglich, aber nicht belegt.

    # KI-Synthese — D12: bei Blockade/Fehler KEINE erfundene Antwort und
    # KEINE Assistant-History schreiben.
    from backend.llm_egress_guard import ZeroEgressBlockedError
    try:
        response_text = await generate_grounded_llm_response(prompt, chunks, citations)
    except ZeroEgressBlockedError as ze:
        return {
            "status": "blocked",
            "error_code": getattr(ze, "error_code", "ZERO_EGRESS_BLOCKED"),
            "response": "⚠️ Externe KI-Synthese durch Zero-Egress blockiert. Keine lokale Ersatzanalyse.",
            "citations": [],
        }
    except RuntimeError as exc:
        return {
            "status": "blocked",
            "error_code": "LLM_NOT_AVAILABLE",
            "response": f"⚠️ Keine echte KI-Antwort verfügbar: {exc}",
            "citations": [],
        }

    # D-19: Der Verlauf wird NICHT aus dem Snapshot vor dem LLM-Aufruf
    # gespeichert. Zwischen ``load_notebooks_data()`` und dem ``await`` der
    # Synthese koennen Quellen hinzugefuegt oder weitere Chat-Turns
    # abgespeichert worden sein — der alte Snapshot hat diese Aenderungen
    # beim Schreiben ueberschrieben (Lost Update).
    # Jetzt: frisch laden, nur die eigene Nachricht anhaengen, atomar
    # schreiben. Die Quellen-/Chat-Historie des frischen Stands bleibt.
    citations_str = ", ".join(citations) if citations else "Keine spezifischen Zitate"
    msg_entry_user = {
        "role": "user",
        "content": prompt,
        "timestamp": datetime.datetime.now().isoformat()
    }
    msg_entry_assistant = {
        "role": "assistant",
        "content": response_text,
        "sources": citations_str,
        "timestamp": datetime.datetime.now().isoformat()
    }

    _append_chat_history(notebook_id, [msg_entry_user, msg_entry_assistant])

    return {
        "response": response_text,
        "citations": citations,
        "citations_str": citations_str,
        "status": "success" if citations else "unverified",
        "verified": bool(citations),
        "checked": bool(citations),
        "data_sufficient": bool(citations),
    }


def save_to_obsidian(notebook_id: str, query: str, response_text: str, citations: str, *,
                     verified: Optional[bool] = None) -> dict:
    """Speichert eine NotebookLM-Synthese als Notiz.

    N01-F01: "verifiziert" wird NUR bei echten, geprüften Quellenbelegen
    geschrieben; ohne Treffer folgt `status=unverified` und ein sichtbares
    Negativsignal in der Notiz.
    """
    nb = get_notebook(notebook_id)
    nb_name = nb.get("name", notebook_id) if nb else notebook_id
    
    vault_dir = resolve_vault_path()
    target_dir = os.path.join(vault_dir, "02_Wissensbibliothek", "00_Notebook_Synthesen")
    os.makedirs(target_dir, exist_ok=True)

    timestamp_str = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    date_display = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    clean_citations = str(citations or "").strip()
    if verified is None:
        verified = bool(
            clean_citations
            and clean_citations.lower() not in ("keine spezifischen zitate", "none", "-")
        )
    verified = bool(verified)
    status_line = (
        "> **Status:** ✅ Quellenbasiert verifiziert (Grounded Retrieval)"
        if verified else
        "> **Status:** ⚠️ Nicht verifiziert (unverified; data_sufficient=false) — keine geprüften Quellenbelege"
    )

    clean_q_slug = slugify(query[:40])
    filename = f"Synthese_{clean_q_slug}_{timestamp_str}.md"
    file_path = os.path.join(target_dir, filename)

    note_content = f"""---
title: "NotebookLM Synthese: {query[:60]}"
notebook: "{nb_name}"
notebook_id: "{notebook_id}"
created_at: "{date_display}"
type: deep_docs_synthesis
domain: "4. Immobilien & Objektentwicklung"
tags: [notebooklm, synthese, deep_docs, grounded_retrieval]
citations: "{citations}"
---

# 🧠 NotebookLM Deep-Docs Erkenntnis

> **Projekt-Notebook:** `[[_Index_{slugify(nb_name)}|{nb_name}]]`  
> **Erstellt:** {date_display} | **Belege:** `{citations}`  
> {status_line}  

---

## ❓ Fragestellung / Auftrag
> {query}

---

## 📋 Fundierte Synthese & Auswertung

{response_text}

---

## 📌 Verwendete Quellen & Zitate
- **Belegstellen:** {citations}
- **Rücklink:** [[00_VAULT_KNOWLEDGE|🧠 Vault Knowledge Base]] | [[Archiv-Hubs|📂 Archiv-Hubs]]
"""

    # Alle bekannten Vault-Pfade aktualisieren
    vault_candidates = [
        vault_dir,
        r"./obsidian_vault",
        r"./obsidian_vault",
        OBSIDIAN_VAULT,
        os.path.abspath("agent_workspace/obsidian_vault"),
        "/app/agent_workspace/obsidian_vault"
    ]
    written_paths = []
    for v in set(vault_candidates):
        try:
            if os.path.exists(v):
                t_dir = os.path.join(v, "02_Wissensbibliothek", "00_Notebook_Synthesen")
                os.makedirs(t_dir, exist_ok=True)
                p = os.path.join(t_dir, filename)
                with open(p, "w", encoding="utf-8") as f:
                    f.write(note_content)
                written_paths.append(p)
        except Exception as _exc:
            _archon_exc_logger.debug("[notebook_engine] Ignorierte Ausnahme (Z.648): %s", _exc)

    return {
        "status": "success" if verified else "unverified",
        "verified": verified,
        "checked": verified,
        "filename": filename,
        "file_path": file_path,
        "vault_path": vault_dir,
        "all_written_paths": written_paths,
        "title": f"NotebookLM Synthese: {query[:60]}"
    }


if __name__ == "__main__":
    print("=" * 60)
    print("ARCHON OS — NOTEBOOKLM STUDIO & GROUNDED RETRIEVAL ENGINE")
    print("=" * 60)
    nbs = list_notebooks()
    print(f"Aktive Notebooks: {len(nbs)}")
    for nb in nbs:
        print(f" - [{nb['id']}] {nb['name']} ({nb['sources_count']} Quellen, {nb['messages_count']} Chats)")
