"""
backend/semantic_cache.py
Paket 1 (Feature 1): Semantisches Prompt- & Response-Caching mit Vektor-/Cosine-Distanz.
Speichert normalisierte Prompts, Wort-/Bigramm-Frequenzvektoren und LLM-Antworten in SQLite (`semantic_response_cache`).
Treffer mit Cosine-Ähnlichkeit >= similarity_threshold (Standard: 0.95) liefern Antworten in < 10 ms ohne API-Kosten.
"""

import os
import re
import json
import math
import time
import hashlib
import sqlite3

class _ArchonClosingConn(sqlite3.Connection):
    def __enter__(self):
        super().__enter__()
        return self
    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()
from collections import Counter
from datetime import datetime, timedelta
from typing import Dict, Any, Optional, List

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import (
        DB_BUSY_TIMEOUT_S as _BUSY_TIMEOUT_S,
        resolve_db as _resolve_db,
    )
    DB_PATH = _resolve_db("agentic_memory.db")
except Exception:
    DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")
    _BUSY_TIMEOUT_S = 5.0  # SSOT: DB_BUSY_TIMEOUT_MS = 5000


def _get_cfg() -> Dict[str, Any]:
    try:
        from backend.autonomy_settings import get_module_config
        return get_module_config("semantic_cache")
    except Exception:
        return {
            "enabled": True,
            "similarity_threshold": 0.95,
            "ttl_hours": 24,
            "max_entries": 500
        }


def _init_db() -> None:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with sqlite3.connect(DB_PATH, timeout=15.0, factory=_ArchonClosingConn) as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous = NORMAL;")
        conn.execute("""
            CREATE TABLE IF NOT EXISTS semantic_response_cache (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                exact_hash TEXT UNIQUE,
                model TEXT,
                prompt_text TEXT,
                vector_json TEXT,
                response_text TEXT,
                tokens_saved_estimate INTEGER DEFAULT 0,
                hit_count INTEGER DEFAULT 0,
                created_at TEXT,
                expires_at TEXT,
                last_hit_at TEXT
            )
        """)
        # Tenant-/User-Scope: ohne diese Spalte lieferte der Cache die Antwort
        # eines anderen Mandanten auf denselben Prompt (Cross-Tenant-Leak).
        try:
            conn.execute("ALTER TABLE semantic_response_cache ADD COLUMN scope_key TEXT DEFAULT ''")
        except Exception:
            pass
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sem_cache_hash ON semantic_response_cache(exact_hash)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sem_cache_scope ON semantic_response_cache(scope_key)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sem_cache_expires ON semantic_response_cache(expires_at)")
        conn.commit()


def _normalize_text(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "").strip().lower())
    return cleaned


def _build_sparse_vector(text: str) -> Dict[str, float]:
    """Erzeugt einen L2-normalisierten Wort- und Charakter-3-Gramm-Vektor für schnelle Cosine-Distanz."""
    norm = _normalize_text(text)
    words = re.findall(r"[a-zA-Z0-9äöüßÄÖÜ_]{2,}", norm)
    ngrams = [norm[i:i+3] for i in range(max(0, len(norm) - 2)) if " " not in norm[i:i+3]]
    counts: dict[str, float] = {w: float(c) for w, c in Counter(words).items()}
    for ng in ngrams[:150]:
        key = f"#{ng}"
        counts[key] = counts.get(key, 0.0) + 0.5

    norm_factor = math.sqrt(sum(v * v for v in counts.values())) or 1.0
    return {k: round(v / norm_factor, 5) for k, v in counts.items()}


def _cosine_similarity(vec_a: Dict[str, float], vec_b: Dict[str, float]) -> float:
    if not vec_a or not vec_b:
        return 0.0
    if len(vec_a) > len(vec_b):
        vec_a, vec_b = vec_b, vec_a
    dot = sum(val * vec_b.get(k, 0.0) for k, val in vec_a.items())
    return round(min(1.0, max(0.0, dot)), 4)


def _response_usable(value: Any) -> bool:
    """D12/110: leerer String, Whitespace und abgeschnittene Code-Fences sind keine Cache-Nutzlast."""
    return isinstance(value, str) and bool(value.strip()) and value.count("```") % 2 == 0


def _current_scope() -> str:
    """Aktueller Mandanten-/User-Scope aus dem Request-Kontext (falls gesetzt)."""
    tenant = ""
    try:
        from backend import tenant_context as _tc
        tenant = str(_tc._REQUEST_TENANT_VAR.get() or "")
    except Exception:
        pass
    return tenant or "default"


class SemanticCacheManager:
    def __init__(self):
        _init_db()

    def lookup(
        self,
        prompt: str,
        model: str = "any",
        threshold_override: Optional[float] = None,
        scope_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        cfg = _get_cfg()
        if not bool(cfg.get("enabled", True)):
            return {
                "hit": False,
                "bypassed": True,
                "reason": "Semantic Cache in settings.json deaktiviert.",
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2)
            }

        threshold = float(threshold_override if threshold_override is not None else cfg.get("similarity_threshold", 0.95))
        scope = str(scope_key or _current_scope())
        norm_prompt = _normalize_text(prompt)
        exact_hash = hashlib.sha256(f"{scope}::{model}::{norm_prompt}".encode("utf-8")).hexdigest()
        now_iso = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        with sqlite3.connect(DB_PATH, timeout=15.0, factory=_ArchonClosingConn) as conn:
            conn.row_factory = sqlite3.Row
            # Abgelaufene Einträge bereinigen
            conn.execute("DELETE FROM semantic_response_cache WHERE expires_at < ?", (now_iso,))
            # D12/110: Einträge ohne Nutzlast sind keine Treffer. Alteinträge
            # und manipulierte Zeilen werden hier Invalidiert statt als
            # `status=success, content=''` ausgeliefert.
            conn.execute(
                "DELETE FROM semantic_response_cache WHERE scope_key = ? "
                "AND (response_text IS NULL OR TRIM(response_text) = '')",
                (scope,),
            )

            # 1. Exakter Hash-Match (O(1))
            row = conn.execute(
                "SELECT * FROM semantic_response_cache WHERE exact_hash = ? AND scope_key = ?",
                (exact_hash, scope)
            ).fetchone()
            if row:
                conn.execute(
                    "UPDATE semantic_response_cache SET hit_count = hit_count + 1, last_hit_at = ? WHERE id = ?",
                    (now_iso, row["id"])
                )
                conn.commit()
                return {
                    "hit": True,
                    "match_type": "exact_hash",
                    "similarity": 1.0,
                    "threshold": threshold,
                    "response": row["response_text"],
                    "cached_model": row["model"],
                    "hit_count": row["hit_count"] + 1,
                    "tokens_saved": row["tokens_saved_estimate"],
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2)
                }

            # 2. Semantischer Cosine-Scan über aktive Cache-Einträge
            query_vec = _build_sparse_vector(norm_prompt)
            rows = conn.execute(
                "SELECT id, model, prompt_text, vector_json, response_text, hit_count, tokens_saved_estimate "
                "FROM semantic_response_cache WHERE scope_key = ? ORDER BY id DESC LIMIT ?",
                (scope, int(cfg.get("max_entries", 500)))
            ).fetchall()

            best_score = 0.0
            best_row = None
            for r in rows:
                if model not in ("any", "*", "") and r["model"] not in ("any", "*", model):
                    continue
                try:
                    cand_vec = json.loads(r["vector_json"] or "{}")
                except Exception:
                    continue
                sim = _cosine_similarity(query_vec, cand_vec)
                if sim > best_score:
                    best_score = sim
                    best_row = r

            if best_row and best_score >= threshold:
                conn.execute(
                    "UPDATE semantic_response_cache SET hit_count = hit_count + 1, last_hit_at = ? WHERE id = ?",
                    (now_iso, best_row["id"])
                )
                conn.commit()
                return {
                    "hit": True,
                    "match_type": "semantic_cosine",
                    "similarity": best_score,
                    "threshold": threshold,
                    "matched_prompt": best_row["prompt_text"],
                    "response": best_row["response_text"],
                    "cached_model": best_row["model"],
                    "hit_count": best_row["hit_count"] + 1,
                    "tokens_saved": best_row["tokens_saved_estimate"],
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2)
                }

        return {
            "hit": False,
            "best_similarity": best_score,
            "threshold": threshold,
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2)
        }

    def store(self, prompt: str, response: str, model: str = "any", scope_key: Optional[str] = None) -> Dict[str, Any]:
        cfg = _get_cfg()
        if not bool(cfg.get("enabled", True)):
            return {"stored": False, "bypassed": True}
        if not _response_usable(response):
            # D12/110: HTTP 200 ohne Nutzlast ist kein Cache-Erfolg.
            return {"stored": False, "reason": "empty_response"}

        scope = str(scope_key or _current_scope())
        norm_prompt = _normalize_text(prompt)
        exact_hash = hashlib.sha256(f"{scope}::{model}::{norm_prompt}".encode("utf-8")).hexdigest()
        vec = _build_sparse_vector(norm_prompt)
        ttl_hours = int(cfg.get("ttl_hours", 24))
        max_entries = int(cfg.get("max_entries", 500))
        now = datetime.now()
        now_iso = now.strftime("%Y-%m-%d %H:%M:%S")
        exp_iso = (now + timedelta(hours=ttl_hours)).strftime("%Y-%m-%d %H:%M:%S")
        tokens_est = max(1, (len(prompt) + len(response)) // 4)

        with sqlite3.connect(DB_PATH, timeout=15.0, factory=_ArchonClosingConn) as conn:
            conn.execute("""
                INSERT INTO semantic_response_cache
                (exact_hash, scope_key, model, prompt_text, vector_json, response_text, tokens_saved_estimate, hit_count, created_at, expires_at, last_hit_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL)
                ON CONFLICT(exact_hash) DO UPDATE SET
                    response_text = excluded.response_text,
                    vector_json = excluded.vector_json,
                    expires_at = excluded.expires_at
            """, (exact_hash, scope, model, prompt.strip(), json.dumps(vec), response, tokens_est, now_iso, exp_iso))

            # Max-Entries Quota einhalten (älteste löschen)
            conn.execute("""
                DELETE FROM semantic_response_cache
                WHERE id NOT IN (
                    SELECT id FROM semantic_response_cache ORDER BY id DESC LIMIT ?
                )
            """, (max_entries,))
            conn.commit()

        return {
            "stored": True,
            "exact_hash": exact_hash[:16],
            "model": model,
            "tokens_saved_estimate": tokens_est,
            "expires_at": exp_iso
        }

    def invalidate(
        self, prompt: str, model: str = "any", scope_key: Optional[str] = None
    ) -> Dict[str, Any]:
        """D12/110: unbrauchbaren Treffer aus dem Cache entfernen (Cache-Miss)."""
        scope = str(scope_key or _current_scope())
        exact_hash = hashlib.sha256(
            f"{scope}::{model}::{_normalize_text(prompt)}".encode("utf-8")
        ).hexdigest()
        with sqlite3.connect(DB_PATH, timeout=_BUSY_TIMEOUT_S, factory=_ArchonClosingConn) as conn:
            cur = conn.execute(
                "DELETE FROM semantic_response_cache WHERE exact_hash = ? AND scope_key = ?",
                (exact_hash, scope),
            )
            conn.commit()
            removed = int(cur.rowcount or 0)
        return {"invalidated": removed > 0, "removed": removed}

    def get_stats(self) -> Dict[str, Any]:
        cfg = _get_cfg()
        with sqlite3.connect(DB_PATH, timeout=15.0, factory=_ArchonClosingConn) as conn:
            row = conn.execute("""
                SELECT
                    COUNT(*) AS total_entries,
                    COALESCE(SUM(hit_count), 0) AS total_hits,
                    COALESCE(SUM(hit_count * tokens_saved_estimate), 0) AS total_tokens_saved
                FROM semantic_response_cache
            """).fetchone()
        return {
            "enabled": bool(cfg.get("enabled", True)),
            "similarity_threshold": float(cfg.get("similarity_threshold", 0.95)),
            "ttl_hours": int(cfg.get("ttl_hours", 24)),
            "max_entries": int(cfg.get("max_entries", 500)),
            "total_entries": row[0] if row else 0,
            "total_hits": row[1] if row else 0,
            "total_tokens_saved": row[2] if row else 0
        }

    def clear(self) -> Dict[str, Any]:
        with sqlite3.connect(DB_PATH, timeout=15.0, factory=_ArchonClosingConn) as conn:
            cur = conn.execute("DELETE FROM semantic_response_cache")
            deleted = cur.rowcount
            conn.commit()
        return {"cleared": True, "deleted_entries": deleted}


semantic_cache_manager = SemanticCacheManager()
