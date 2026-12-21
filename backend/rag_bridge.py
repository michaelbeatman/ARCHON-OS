"""
backend/rag_bridge.py
Verbindet Archon OS und den Master-Orchestrator mit dem im Docker laufenden
AnythingLLM Vector-RAG-System (Port 3001).
Greift auf die 6.478 im Workspace 'ARCHON' (mein-workspace) indexierten
Dokumente aus dem Obsidian-Vault zu und liefert relevante Kontexte an die Agenten.
"""
import logging
_archon_exc_logger = logging.getLogger("rag_bridge")

import os
import sys
import json
import urllib.request
import urllib.parse
from typing import Dict, Any, List, Optional

ANYTHINGLLM_URL = os.environ.get("ANYTHINGLLM_URL", "http://anything-llm:3001/api/v1" if os.path.exists("/.dockerenv") else "http://127.0.0.1:3001/api/v1")
ANYTHINGLLM_API_KEY = os.environ.get("ANYTHINGLLM_API_KEY", "")
WORKSPACE_SLUG = os.environ.get("ANYTHINGLLM_WORKSPACE", "mein-workspace")

def _numeric_score(value: Any) -> Optional[float]:
    """N12-F04: ein fehlender Score ist `None`, nie 1.0/0.85/0.75."""
    if value is None or isinstance(value, bool):
        return None
    try:
        score = float(value)
    except (TypeError, ValueError):
        return None
    if not (0.0 <= score <= 1.0):
        return None
    return round(score, 4)


class RAGBridge:
    def __init__(self, base_url: str = ANYTHINGLLM_URL, api_key: str = ANYTHINGLLM_API_KEY, workspace: str = WORKSPACE_SLUG):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.workspace = workspace

    def is_alive(self) -> bool:
        """N12-F04/N01-F04: HTTP 200 ohne Nutzlast ist KEIN RAG-Nachweis."""
        try:
            ping_url = self.base_url.replace("/api/v1", "/api/ping")
            req = urllib.request.Request(ping_url)
            with urllib.request.urlopen(req, timeout=2.0) as resp:
                if int(getattr(resp, "status", 0)) != 200:
                    return False
                raw = resp.read().decode("utf-8", errors="replace")
                if not raw.strip():
                    return False
                data = json.loads(raw)
                if not isinstance(data, dict):
                    return False
                return bool(
                    str(data.get("status") or "").lower() in ("ok", "pong", "healthy")
                    or data.get("success") is True or data.get("alive") is True or data.get("online") is True
                )
        except Exception:
            return False

    def query_vault_rag(self, query_text: str, top_k: int = 4) -> Dict[str, Any]:
        """
        Fragt relevante Kontextabschnitte aus den 6.478 Vault-Dokumenten über AnythingLLM ab.
        Fallback auf lokale SQLite-Learnings, falls AnythingLLM unerreichbar sein sollte.
        """
        clean_query = query_text.strip()
        if not clean_query:
            return {"status": "empty_query", "context_chunks": [], "source_count": 0}

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }

        errors: List[Dict[str, str]] = []

        # 1. Versuch: Workspace Similarity Search
        try:
            url = f"{self.base_url}/workspace/{self.workspace}/similar-documents"
            payload = json.dumps({"text": clean_query}).encode("utf-8")
            req = urllib.request.Request(url, data=payload, headers=headers)
            with urllib.request.urlopen(req, timeout=5.0) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                if not raw.strip():
                    raise ValueError("RAG_EMPTY_HTTP_BODY")
                res_data = json.loads(raw)
                context = res_data.get("context", [])
                if not isinstance(context, list):
                    context = []
                chunks = []
                for item in context[:top_k]:
                    item = item if isinstance(item, dict) else {}
                    text = str(item.get("text") or item.get("content") or "")[:1200]
                    score = _numeric_score(item.get("score"))
                    chunks.append({
                        "title": item.get("title", "Dokument"),
                        "text": text,
                        "score": score,
                        "evidence_type": "text" if text else "metadata_only",
                        "verified": bool(text and score is not None),
                    })
                if chunks:
                    all_verified = all(c["verified"] for c in chunks)
                    result: Dict[str, Any] = {
                        "status": "success" if all_verified else "degraded",
                        "engine": "docker_anything_llm",
                        "context_chunks": chunks,
                        "source_count": len(chunks),
                        "verified": all_verified,
                        "errors": errors,
                    }
                    if not all_verified:
                        result["error_code"] = "RAG_SCORE_UNVERIFIED"
                        errors.append({
                            "code": "RAG_SCORE_UNVERIFIED",
                            "detail": "Kein verifizierter Score/Text fuer alle Chunks",
                        })
                    return result
        except Exception as _exc:
            _archon_exc_logger.warning("[rag_bridge] Similarity-Search fehlgeschlagen: %s", _exc)
            errors.append({"code": "RAG_SIMILARITY_ERROR", "detail": str(_exc)[:300]})

        # 2. Versuch: Workspace Dokumenten-Suche (nur Metadaten, kein Belegtext)
        try:
            url = f"{self.base_url}/workspace/{self.workspace}"
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=3.0) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                if not raw.strip():
                    raise ValueError("RAG_EMPTY_HTTP_BODY")
                ws_info = json.loads(raw)
                w = ws_info.get("workspace", [{}])[0] if isinstance(ws_info.get("workspace"), list) else ws_info.get("workspace", {})
                docs = w.get("documents", []) if isinstance(w, dict) else []
                matching_docs = []
                q_words = set(clean_query.lower().split())
                for d in docs:
                    d = d if isinstance(d, dict) else {}
                    title = d.get("title", "")
                    if any(word in str(title).lower() for word in q_words):
                        matching_docs.append({
                            "title": title,
                            "text": "",
                            "preview": f"Indexiertes Vault-Dokument in AnythingLLM: {title}",
                            "score": None,
                            "evidence_type": "metadata_only",
                            "verified": False,
                        })
                    if len(matching_docs) >= top_k:
                        break
                if matching_docs:
                    errors.append({
                        "code": "RAG_METADATA_ONLY",
                        "detail": "Nur Metadaten-Treffer ohne verifizierten Inhalt",
                    })
                    return {
                        "status": "degraded",
                        "engine": "docker_anything_llm_metadata",
                        "context_chunks": matching_docs,
                        "source_count": len(matching_docs),
                        "verified": False,
                        "error_code": "RAG_METADATA_ONLY",
                        "errors": errors,
                    }
        except Exception as _exc:
            _archon_exc_logger.warning("[rag_bridge] Workspace-Suche fehlgeschlagen: %s", _exc)
            errors.append({"code": "RAG_METADATA_ERROR", "detail": str(_exc)[:300]})

        # 3. Fallback: Lokale SQLite Learnings (kein erfundener Relevanz-Score)
        try:
            from local_memory_bridge import LocalMemoryBridge

            bridge = LocalMemoryBridge()
            local_results = bridge.search_learnings(clean_query, limit=top_k)
            chunks = [{
                "title": f"Learning #{r.get('id')}: {r.get('category')}",
                "text": str(r.get("summary") or ""),
                "score": None,
                "evidence_type": "local_learning",
                "verified": False,
            } for r in local_results]
        except Exception as _exc:
            _archon_exc_logger.warning("[rag_bridge] Lokaler Fallback fehlgeschlagen: %s", _exc)
            errors.append({"code": "RAG_LOCAL_FALLBACK_ERROR", "detail": str(_exc)[:300]})
            chunks = []

        result = {
            "status": "degraded" if chunks else "error",
            "engine": "sqlite_learnings",
            "context_chunks": chunks,
            "source_count": len(chunks),
            "verified": False,
            "errors": errors,
        }
        if errors:
            result["error_code"] = errors[0]["code"]
        return result

rag_bridge = RAGBridge()
