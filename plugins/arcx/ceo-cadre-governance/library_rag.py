"""Zentralbibliothek Hybrid-RAG (Stufe 1: SQLite FTS5 BM25 + Stufe 2: OpenRouter Embeddings).

Indexiert alle MD/TXT-Dateien in `02_Wissensbibliothek` (und `00_Notebook_Synthesen`)
aus dem gemounteten Obsidian-Vault abschnittsweise in `/app/data/library_fts.db`.
- Stufe 1 (FTS5 BM25): ~3s Erstindexierung über 4.375+ Dateien, <5ms Suche, 100% lokal.
- Stufe 2 (Vektoren): Wenn `chunk_vectors` via `scripts/index_library_vectors.py`
  (OpenRouter `openai/text-embedding-3-small`) befüllt ist, kombiniert die Suche
  BM25 + semantische Kosinus-Ähnlichkeit via Reciprocal Rank Fusion (RRF).
"""
from __future__ import annotations

import array
import json
import logging
import math
import os
import re
import sqlite3
import threading
import time
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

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
    # Missions- / Orchestrierungs-Metawörter (verhindern False Positives wie "Apollo-Missionen")
    "mission", "start", "station", "pilot", "short", "arbeite", "strikt", "sequenziell",
    "parallele", "agenten", "projektordner", "name", "harte", "kostengrenze", "api", "kosten",
    "protokolliere", "jeden", "kostenpflichtigen", "schritt", "finale", "freigabe", "liegt",
    "ausschließlich", "beim", "operator", "hitl", "prüfe", "zuerst", "liefere", "quellen",
    "quelle", "gate", "exaktem", "dateipfad", "seitenzahl", "jede", "verwendete", "sowie",
    "zuordnung", "inhalte", "nutze", "beleg", "stopp", "fehlen", "erstelle", "skript",
    "starte", "produktion", "titel", "auftrag", "details", "archon", "projektaufgabe",
    "folgende", "führe", "workflow", "template", "übergabe", "research", "scout",
})

_SYNC_LOCK = threading.Lock()
_LAST_SYNC_TS = 0.0
_SYNC_TTL_S = 3600.0
# Ab so vielen geaenderten Dateien ist ein kompletter Neuaufbau guenstiger.
_FTS_REBUILD_FILES = 500
_EMBED_MODEL = os.environ.get("ARCHON_EMBED_MODEL", "openai/text-embedding-3-small")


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


def _resolve_db_path() -> str:
    data_dir = os.environ.get("ARCHON_DATA_DIR", "").strip()
    if not data_dir:
        data_dir = "/app/data" if os.path.isdir("/app/data") else os.path.join(os.getcwd(), "data")
    os.makedirs(data_dir, exist_ok=True)
    return os.path.join(data_dir, "library_fts.db")


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(_resolve_db_path(), timeout=5.0)
    conn.execute("PRAGMA busy_timeout=5000")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS library_files (
            rel_path TEXT PRIMARY KEY,
            folder TEXT NOT NULL,
            mtime REAL NOT NULL,
            chunk_count INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS library_chunks (
            chunk_id INTEGER PRIMARY KEY AUTOINCREMENT,
            rel_path TEXT NOT NULL,
            folder TEXT NOT NULL,
            heading TEXT NOT NULL DEFAULT '',
            content TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_chunks_path ON library_chunks(rel_path);
        CREATE VIRTUAL TABLE IF NOT EXISTS library_fts USING fts5(
            rel_path, heading, content,
            content='library_chunks', content_rowid='chunk_id',
            tokenize='unicode61 remove_diacritics 2'
        );
        CREATE TABLE IF NOT EXISTS chunk_vectors (
            chunk_id INTEGER PRIMARY KEY,
            model TEXT NOT NULL,
            dim INTEGER NOT NULL,
            norm REAL NOT NULL,
            vec BLOB NOT NULL
        );
        """
    )
    try:
        # Zaehlt Vektoren ueber einen kleinen Index statt ueber hunderte MB Vektordaten.
        conn.execute("CREATE INDEX IF NOT EXISTS idx_vectors_dim ON chunk_vectors(dim)")
    except sqlite3.OperationalError as exc:
        # Ein anderer Vorgang legt ihn gerade an oder schreibt: Suche geht auch ohne.
        logger.info("[LibraryRAG] Vektor-Index spaeter: %s", exc)
    return conn


def _drop_chunks(conn: sqlite3.Connection, rel_path: str, *, update_fts: bool) -> None:
    """Entfernt die Abschnitte einer Datei samt Vektoren und Volltexteintraegen."""
    rows = conn.execute(
        "SELECT chunk_id, rel_path, heading, content FROM library_chunks WHERE rel_path=?", (rel_path,)
    ).fetchall()
    if not rows:
        return
    if update_fts:
        # FTS5 mit externem Inhalt braucht zum Loeschen die exakten alten Werte.
        conn.executemany(
            "INSERT INTO library_fts(library_fts, rowid, rel_path, heading, content) "
            "VALUES('delete', ?, ?, ?, ?)",
            rows,
        )
    conn.execute("DELETE FROM library_chunks WHERE rel_path=?", (rel_path,))
    conn.executemany("DELETE FROM chunk_vectors WHERE chunk_id=?", [(r[0],) for r in rows])


def _add_chunks(
    conn: sqlite3.Connection, rel_path: str, folder: str, chunks: List[Tuple[str, str]], *, update_fts: bool
) -> None:
    for heading, body in chunks:
        cur = conn.execute(
            "INSERT INTO library_chunks(rel_path, folder, heading, content) VALUES (?,?,?,?)",
            (rel_path, folder, heading, body),
        )
        if update_fts:
            conn.execute(
                "INSERT INTO library_fts(rowid, rel_path, heading, content) VALUES (?,?,?,?)",
                (cur.lastrowid, rel_path, heading, body),
            )


def _split_markdown_chunks(text: str, max_chars: int = 950) -> List[Tuple[str, str]]:
    """Zerlegt Markdown sauber an Überschriften/Absätzen in ~950-Zeichen-Chunks."""
    chunks: List[Tuple[str, str]] = []
    heading = ""
    buf: List[str] = []
    buf_len = 0

    def _flush() -> None:
        nonlocal buf, buf_len
        body = "\n".join(buf).strip()
        if len(body) >= 35:
            chunks.append((heading, body[: max_chars + 200]))
        buf = []
        buf_len = 0

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith("#"):
            _flush()
            heading = line.lstrip("#").strip()[:120]
            continue
        if not line:
            if buf_len >= max_chars * 0.7:
                _flush()
            continue
        buf.append(line)
        buf_len += len(line) + 1
        if buf_len >= max_chars:
            _flush()
    _flush()
    return chunks[:40]  # Schutz vor extremen Einzeldateien


def sync_library_fts(force: bool = False) -> Dict[str, Any]:
    """Inkrementelle FTS5-Synchronisation aller MD/TXT-Dateien im Vault."""
    global _LAST_SYNC_TS
    now = time.monotonic()
    db_path = _resolve_db_path()
    if not force and os.path.isfile(db_path):
        if _LAST_SYNC_TS == 0.0 and os.path.getsize(db_path) > 65536:
            _LAST_SYNC_TS = now
            return {"skipped": True}
        if (now - _LAST_SYNC_TS) < _SYNC_TTL_S:
            return {"skipped": True}

    vault_root = _resolve_vault_root()
    if not vault_root:
        return {"error": "vault_not_found"}

    with _SYNC_LOCK:
        now = time.monotonic()
        if not force and (now - _LAST_SYNC_TS) < _SYNC_TTL_S and os.path.isfile(_resolve_db_path()):
            return {"skipped": True}

        t0 = time.monotonic()
        conn = _connect()
        try:
            existing: Dict[str, float] = {
                r[0]: float(r[1]) for r in conn.execute("SELECT rel_path, mtime FROM library_files")
            }
            initial = not existing
            seen: set[str] = set()
            indexed = 0
            scan_roots: List[Tuple[str, str]] = []

            lib_dir = os.path.join(vault_root, "02_Wissensbibliothek")
            if os.path.isdir(lib_dir):
                for entry in sorted(os.listdir(lib_dir)):
                    if entry.startswith(".") or entry.startswith("_"):
                        continue
                    full = os.path.join(lib_dir, entry)
                    if os.path.isdir(full):
                        scan_roots.append((entry, full))
            synth_dir = os.path.join(vault_root, "00_Notebook_Synthesen")
            if os.path.isdir(synth_dir):
                scan_roots.append(("00_Notebook_Synthesen", synth_dir))

            for folder, root_path in scan_roots:
                for r, _ds, fs in os.walk(root_path):
                    for fn in fs:
                        if not fn.lower().endswith((".md", ".txt")):
                            continue
                        fp = os.path.join(r, fn)
                        rel = os.path.relpath(fp, vault_root).replace("\\", "/")
                        seen.add(rel)
                        try:
                            st = os.stat(fp)
                        except OSError:
                            continue
                        if st.st_size > 2_000_000:
                            continue
                        if rel in existing and abs(existing[rel] - st.st_mtime) < 1.0:
                            continue
                        try:
                            with open(fp, "r", encoding="utf-8", errors="ignore") as fh:
                                raw = fh.read(120_000)
                        except OSError:
                            continue
                        chunks = _split_markdown_chunks(raw)
                        update_fts = not initial and indexed < _FTS_REBUILD_FILES
                        _drop_chunks(conn, rel, update_fts=update_fts)
                        _add_chunks(conn, rel, folder, chunks, update_fts=update_fts)
                        conn.execute(
                            "INSERT OR REPLACE INTO library_files(rel_path, folder, mtime, chunk_count) VALUES (?,?,?,?)",
                            (rel, folder, st.st_mtime, len(chunks)),
                        )
                        indexed += 1

            if existing and not seen:
                # Vault gerade nicht eingebunden: sonst waere der ganze Index samt
                # bezahlter Vektoren weg.
                conn.rollback()
                _LAST_SYNC_TS = time.monotonic()
                return {"error": "vault_empty"}

            # Gelöschte Dateien entfernen
            gone = set(existing) - seen
            rebuild = initial or indexed + len(gone) > _FTS_REBUILD_FILES
            for old_rel in gone:
                _drop_chunks(conn, old_rel, update_fts=not rebuild)
                conn.execute("DELETE FROM library_files WHERE rel_path=?", (old_rel,))
            removed = len(gone)

            if rebuild and (indexed or removed):
                conn.execute("INSERT INTO library_fts(library_fts) VALUES('rebuild')")
            conn.commit()
            total_files = conn.execute("SELECT COUNT(*) FROM library_files").fetchone()[0]
            total_chunks = conn.execute("SELECT COUNT(*) FROM library_chunks").fetchone()[0]
            total_vecs = conn.execute("SELECT COUNT(*) FROM chunk_vectors").fetchone()[0]
            _LAST_SYNC_TS = time.monotonic()
            return {
                "indexed": indexed,
                "removed": removed,
                "total_files": total_files,
                "total_chunks": total_chunks,
                "total_vectors": total_vecs,
                "elapsed_s": round(time.monotonic() - t0, 2),
            }
        finally:
            conn.close()


def _sync_for_search() -> None:
    """Haelt den Index aktuell, ohne dass eine Suche darauf wartet.

    Nur wenn es noch keinen Index gibt, laeuft der erste Aufbau vor der Suche.
    """
    db_path = _resolve_db_path()
    if not os.path.isfile(db_path) or os.path.getsize(db_path) <= 65536 or _LAST_SYNC_TS == 0.0:
        sync_library_fts(force=False)
        return
    if time.monotonic() - _LAST_SYNC_TS < _SYNC_TTL_S or _SYNC_LOCK.locked():
        return

    def _run() -> None:
        try:
            sync_library_fts(force=False)
        except Exception as exc:
            logger.warning("[LibraryRAG] Abgleich im Hintergrund fehlgeschlagen: %s", exc)

    threading.Thread(target=_run, name="library-rag-sync", daemon=True).start()


def _extract_keywords(query_text: str) -> List[str]:
    # Bindestriche & Unterstriche aufteilen, damit z.B. "Winter-Rezepte" -> ["winter", "rezepte"]
    tokens = re.findall(r"[A-Za-zÄÖÜäöüß]{3,}", (query_text or "").lower())
    seen: set[str] = set()
    out: List[str] = []
    for tok in tokens:
        if tok in _STOPWORDS or tok in seen:
            continue
        seen.add(tok)
        out.append(tok)
        if len(out) >= 16:
            break
    return out


def _embed_query_openrouter(query_text: str) -> Optional[Tuple[array.array, float]]:
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        try:
            import api_provider
            api_key = str(api_provider.collect_keys().get("OPENROUTER_API_KEY") or "").strip()
        except Exception:
            api_key = ""
    if not api_key:
        return None
    payload = json.dumps({"model": _EMBED_MODEL, "input": [query_text[:1500]]}).encode("utf-8")
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/embeddings",
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://github.com/michaelbeatman/ARCHON-OS",
            "X-Title": "Archon OS Library RAG",
        },
    )
    try:
        # Der Suchtext verlaesst das Haus: gleiche Sperre wie bei Modell-Aufrufen.
        # Blockiert sie, sucht die Bibliothek nur mit der lokalen Volltextsuche.
        from backend.llm_egress_guard import enforce_egress_firewall_for_url

        enforce_egress_firewall_for_url(req.full_url, agent_id="library_rag")
        with urllib.request.urlopen(req, timeout=6.0) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            vec_list = data.get("data", [{}])[0].get("embedding")
            if not isinstance(vec_list, list) or not vec_list:
                return None
            arr = array.array("f", (float(x) for x in vec_list))
            norm = math.sqrt(sum(x * x for x in arr)) or 1.0
            return arr, norm
    except Exception as exc:
        logger.debug("[LibraryRAG] Query-Embedding übersprungen: %s", exc)
        return None


def _fts_term(kw: str) -> str:
    clean = re.sub(r"[^A-Za-zÄÖÜäöüß0-9]", "", kw or "").lower()
    if not clean:
        return ""
    # Deutsche Komposita & Flexionen für FTS5-Präfixsuche aufbrechen (z.B. kräuterwissen -> kräuter*, rezepte -> rezept*)
    if clean.endswith("wissen") and len(clean) >= 9:
        return f"{clean[:-6]}*"
    for suf in ("ischen", "ische", "liches", "liche", "ungen", "ende", "ende", "en", "er", "es", "e"):
        if len(clean) >= len(suf) + 5 and clean.endswith(suf):
            return f"{clean[:-len(suf)]}*"
    return f"{clean}*" if len(clean) >= 5 else f'"{clean}"'


def _is_ocr_garbage(text: str) -> bool:
    if not text or len(text) < 40:
        return True
    return (text.count(" ") / len(text)) < 0.08


def search_library_hybrid(query_text: str, top_k: int = 5) -> Dict[str, Any]:
    """Hybrid-Suche: SQLite FTS5 BM25 + optionale OpenRouter-Vektor-RRF."""
    _sync_for_search()
    conn = _connect()
    try:
        folders = conn.execute(
            "SELECT folder, COUNT(*) FROM library_files GROUP BY folder ORDER BY folder"
        ).fetchall()
        total_files = sum(int(r[1]) for r in folders)
        total_chunks = int(
            conn.execute("SELECT COALESCE(SUM(chunk_count), 0) FROM library_files").fetchone()[0]
        )
        total_vecs = int(conn.execute("SELECT COUNT(*) FROM chunk_vectors").fetchone()[0])

        keywords = _extract_keywords(query_text)
        rrf_scores: Dict[int, float] = {}
        chunk_meta: Dict[int, Tuple[str, str, str]] = {}

        # Explizit genannte Wissensordner & Buch-Unterordner aus dem Prompt erkennen
        q_low = (query_text or "").lower()
        mentioned_folders: List[Tuple[int, str]] = []
        for f_name, _cnt in folders:
            pos = q_low.find(str(f_name).lower())
            if pos >= 0:
                mentioned_folders.append((pos, str(f_name)))
        mentioned_folders.sort(key=lambda x: x[0])
        primary_folder = mentioned_folders[0][1] if mentioned_folders else ""

        # Konkreten Buch-Unterordner (z.B. `codex_humanus_band_1_3`) aus dem Prompt erkennen
        primary_book = ""
        m_path = re.search(r"02_wissensbibliothek/[^/\s\"']+/([a-z0-9_äöüß-]{4,})", q_low)
        if m_path:
            cand = m_path.group(1).rstrip("/.,;:)")
            if conn.execute("SELECT 1 FROM library_files WHERE rel_path LIKE ? LIMIT 1", (f"%/{cand}/%",)).fetchone():
                primary_book = cand
        if not primary_book:
            for (rel_p,) in conn.execute(
                "SELECT DISTINCT rel_path FROM library_files" + (" WHERE folder = ?" if primary_folder else ""),
                (primary_folder,) if primary_folder else (),
            ):
                parts = str(rel_p).split("/")
                if len(parts) >= 4:
                    slug = parts[2].lower()
                    if len(slug) >= 6 and slug in q_low:
                        primary_book = parts[2]
                        break

        # 1. FTS5 BM25-Kandidaten über alle 140k+ Chunks (<50 ms)
        candidate_ids: List[int] = []
        if keywords:
            _scope_words = set(re.findall(r"[a-zäöüß]{3,}", f"{primary_folder} {primary_book}".lower()))
            _filtered_kws = [kw for kw in keywords if kw not in _scope_words and kw not in ("wissensbibliothek", "nils", "bergmann")]
            _terms = [_fts_term(kw) for kw in (_filtered_kws or keywords)]
            fts_q = " OR ".join(dict.fromkeys(t for t in _terms if t))
            try:
                rows: List[Tuple[int, str, str, str]] = []
                if primary_book:
                    rows = conn.execute(
                        """
                        SELECT c.chunk_id, c.rel_path, c.heading, c.content
                        FROM library_fts f
                        JOIN library_chunks c ON c.chunk_id = f.rowid
                        WHERE library_fts MATCH ? AND c.rel_path LIKE ?
                          AND c.rel_path NOT LIKE '%/_Index_%' AND length(c.content) >= 220
                        ORDER BY bm25(library_fts)
                        LIMIT 300
                        """,
                        (fts_q, f"%/{primary_book}/%"),
                    ).fetchall()
                if not rows and primary_folder:
                    rows = conn.execute(
                        """
                        SELECT c.chunk_id, c.rel_path, c.heading, c.content
                        FROM library_fts f
                        JOIN library_chunks c ON c.chunk_id = f.rowid
                        WHERE library_fts MATCH ? AND c.rel_path LIKE ?
                          AND c.rel_path NOT LIKE '%/_Index_%' AND length(c.content) >= 220
                        ORDER BY bm25(library_fts)
                        LIMIT 300
                        """,
                        (fts_q, f"%/{primary_folder}/%"),
                    ).fetchall()
                if not rows:
                    rows = conn.execute(
                        """
                        SELECT c.chunk_id, c.rel_path, c.heading, c.content
                        FROM library_fts f
                        JOIN library_chunks c ON c.chunk_id = f.rowid
                        WHERE library_fts MATCH ?
                          AND c.rel_path NOT LIKE '%/_Index_%' AND length(c.content) >= 220
                        ORDER BY bm25(library_fts)
                        LIMIT 300
                        """,
                        (fts_q,),
                    ).fetchall()
                _kept = 0
                for cid, rel, heading, content in rows:
                    if _is_ocr_garbage(content):
                        continue
                    _kept += 1
                    candidate_ids.append(cid)
                    if _kept <= 30:
                        rrf_scores[cid] = rrf_scores.get(cid, 0.0) + 1.0 / (60.0 + _kept)
                    chunk_meta[cid] = (rel, heading, content)
            except sqlite3.OperationalError as exc:
                logger.debug("[LibraryRAG] FTS5 Query-Fehler: %s", exc)

        # 2. Semantisches Vektor-Reranking über die Top-Kandidaten (<50 ms ohne numpy)
        vector_used = False
        if total_vecs > 0 and candidate_ids and query_text and len(query_text.strip()) >= 6:
            q_emb = _embed_query_openrouter(query_text.strip())
            if q_emb is not None:
                q_arr, q_norm = q_emb
                q_dim = len(q_arr)
                vec_scored: List[Tuple[float, int]] = []
                placeholders = ",".join("?" for _ in candidate_ids)
                for cid, dim, c_norm, blob in conn.execute(
                    f"SELECT chunk_id, dim, norm, vec FROM chunk_vectors WHERE dim = ? AND chunk_id IN ({placeholders})",
                    [q_dim, *candidate_ids],
                ):
                    c_arr = array.array("f")
                    c_arr.frombytes(blob)
                    dot = sum(a * b for a, b in zip(q_arr, c_arr))
                    sim = dot / (q_norm * (c_norm or 1.0))
                    if sim > 0.25:
                        vec_scored.append((sim, cid))
                vec_scored.sort(key=lambda x: x[0], reverse=True)
                for rank, (_sim, cid) in enumerate(vec_scored[:25], start=1):
                    rrf_scores[cid] = rrf_scores.get(cid, 0.0) + 1.4 / (60.0 + rank)
                vector_used = bool(vec_scored)

        # Bibliografie-/Verzeichnis-Chunks abwerten, damit echte Inhaltskapitel vorn liegen
        _BIB_MARKERS = (
            "literaturverzeichnis",
            "bücher, die weiterhelfen",
            "weiterführende literatur",
            "inhaltsverzeichnis",
            "stichwortverzeichnis",
            "quellenverzeichnis",
            "isbn ",
        )
        for cid in list(rrf_scores.keys()):
            _rel, _hdg, _cnt = chunk_meta[cid]
            _blob = f"{_hdg}\n{_cnt[:400]}".lower()
            if any(m in _blob for m in _BIB_MARKERS):
                rrf_scores[cid] *= 0.20

        ranked_ids = sorted(rrf_scores.keys(), key=lambda cid: rrf_scores[cid], reverse=True)
        hits: List[Dict[str, str]] = []
        seen_paths: Dict[str, int] = {}
        for cid in ranked_ids:
            rel, heading, content = chunk_meta[cid]
            if seen_paths.get(rel, 0) >= 2:
                continue
            seen_paths[rel] = seen_paths.get(rel, 0) + 1
            snippet = re.sub(r"\s+", " ", content).strip()[:750]
            hits.append({"path": rel, "heading": heading, "snippet": snippet})
            if len(hits) >= top_k:
                break

        return {
            "folders": folders,
            "total_files": total_files,
            "total_chunks": total_chunks,
            "total_vectors": total_vecs,
            "vector_used": vector_used,
            "hits": hits,
        }
    finally:
        conn.close()


def build_library_rag_context(query_text: str = "") -> str:
    """Erzeugt den kompakten [ZENTRALBIBLIOTHEK / RAG-KONTEXT]-Block für den System-Prompt."""
    try:
        res = search_library_hybrid(query_text, top_k=5)
    except Exception as exc:
        logger.warning("[LibraryRAG] Hybrid-Suche fehlgeschlagen: %s", exc)
        return ""

    folders = res.get("folders") or []
    total_files = int(res.get("total_files") or 0)
    total_chunks = int(res.get("total_chunks") or 0)
    total_vecs = int(res.get("total_vectors") or 0)
    if total_files == 0:
        return ""

    mode_label = (
        f"Hybrid-RAG aktiv: FTS5 BM25 + {total_vecs:,} OpenRouter-Vektoren"
        if total_vecs > 0
        else f"FTS5 BM25 Volltext-Index aktiv ({total_chunks:,} Abschnitte)"
    )
    folder_summary = ", ".join(f"{name} ({cnt})" for name, cnt in folders[:18])
    lines: List[str] = [
        f"\n\n[ZENTRALBIBLIOTHEK / RAG-KONTEXT ({mode_label})]",
        f"- **Verfügbare Wissensordner ({total_files:,} MD/TXT-Dateien indexiert):** {folder_summary}",
        "- **Hinweis:** Archon durchsucht automatisch den gesamten Bestand zu jeder Nutzeranfrage und liefert dir die besten Auszüge hier mit. Nenne bei Nutzung immer den exakten Dateipfad als Quelle.",
    ]

    hits = res.get("hits") or []
    if hits:
        lines.append("- **Relevante Treffer aus der Zentralbibliothek zur aktuellen Anfrage:**")
        for hit in hits:
            h_suffix = f" § {hit['heading']}" if hit.get("heading") else ""
            lines.append(f"  - Quelle `{hit['path']}`{h_suffix}: {hit['snippet']}")

    return "\n".join(lines) + "\n"
