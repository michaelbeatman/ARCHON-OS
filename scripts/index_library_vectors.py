"""Stufe 2: Schnelle OpenRouter Batch-Vektorisierung für die Zentralbibliothek (`library_fts.db`).

Verwendet `openai/text-embedding-3-small` (~$0,02 / 1 Mio. Tokens) mit parallelen
Batches (64 Chunks/Request) und ist vollständig wiederaufsetzbar (bereits
vektorisierte Chunks werden übersprungen).

Aufruf im Container:
  python3 scripts/index_library_vectors.py [--folder 10_Medizin_Gesundheit] [--limit 0]
"""
from __future__ import annotations

import argparse
import array
import concurrent.futures
import json
import math
import os
import sqlite3
import sys
import time
import urllib.request
from typing import Any, Dict, List, Tuple

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from plugins.arcx.ceo_cadre_governance_bridge import _load_rag  # noqa: E402


def _get_openrouter_key() -> str:
    key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if key:
        return key
    try:
        import api_provider
        return str(api_provider.collect_keys().get("OPENROUTER_API_KEY") or "").strip()
    except Exception:
        return ""


def _embed_batch(
    batch: List[Tuple[int, str]], api_key: str, model: str
) -> List[Tuple[int, int, float, bytes]]:
    texts = [txt[:2000] for _cid, txt in batch]
    payload = json.dumps({"model": model, "input": texts}).encode("utf-8")
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/embeddings",
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://github.com/michaelbeatman/ARCHON-OS",
            "X-Title": "Archon OS Library Vectorizer",
        },
    )
    with urllib.request.urlopen(req, timeout=30.0) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    items = data.get("data") or []
    items.sort(key=lambda x: int(x.get("index", 0)))
    out: List[Tuple[int, int, float, bytes]] = []
    for (cid, _txt), item in zip(batch, items):
        emb = item.get("embedding")
        if not isinstance(emb, list) or not emb:
            continue
        arr = array.array("f", (float(x) for x in emb))
        norm = math.sqrt(sum(x * x for x in arr)) or 1.0
        out.append((cid, len(arr), norm, arr.tobytes()))
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="OpenRouter Batch-Vektorisierung für library_fts.db")
    parser.add_argument("--folder", default="", help="Optional: nur einen bestimmten Ordner vektorisieren")
    parser.add_argument("--model", default="openai/text-embedding-3-small")
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--limit", type=int, default=0, help="Optional: max. Chunks (0 = alle)")
    args = parser.parse_args()

    api_key = _get_openrouter_key()
    if not api_key:
        print("ERROR: OPENROUTER_API_KEY nicht gefunden.", file=sys.stderr)
        return 1

    rag = _load_rag()
    sync_info = rag.sync_library_fts(force=True)
    print("FTS5 SYNC:", sync_info, flush=True)

    db_path = rag._resolve_db_path()
    conn = sqlite3.connect(db_path, timeout=30.0)
    conn.execute("PRAGMA busy_timeout=30000")
    conn.execute("PRAGMA journal_mode=WAL")

    sql = (
        "SELECT c.chunk_id, c.rel_path || ' | ' || c.heading || '\n' || c.content "
        "FROM library_chunks c LEFT JOIN chunk_vectors v ON c.chunk_id = v.chunk_id "
        "WHERE v.chunk_id IS NULL"
    )
    params: List[Any] = []
    if args.folder:
        sql += " AND c.folder = ?"
        params.append(args.folder)
    sql += " ORDER BY c.chunk_id"
    if args.limit > 0:
        sql += f" LIMIT {int(args.limit)}"

    pending = conn.execute(sql, params).fetchall()
    total = len(pending)
    if total == 0:
        print("Alle Chunks sind bereits vektorisiert.", flush=True)
        return 0

    est_tokens = sum(len(t) // 4 for _cid, t in pending)
    print(f"Starte Vektorisierung: {total:,} Chunks (~{est_tokens:,} Tokens, ~${est_tokens * 0.02 / 1_000_000:.4f}) via {args.model}", flush=True)

    batches = [pending[i : i + args.batch_size] for i in range(0, total, args.batch_size)]
    t0 = time.monotonic()
    done_chunks = 0
    failed_batches = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        futs = {pool.submit(_embed_batch, b, api_key, args.model): b for b in batches}
        for idx, fut in enumerate(concurrent.futures.as_completed(futs), start=1):
            try:
                rows = fut.result()
                conn.executemany(
                    "INSERT OR REPLACE INTO chunk_vectors(chunk_id, model, dim, norm, vec) VALUES (?,?,?,?,?)",
                    [(cid, args.model, dim, norm, blob) for cid, dim, norm, blob in rows],
                )
                done_chunks += len(rows)
                if idx % 10 == 0 or idx == len(batches):
                    conn.commit()
                    elapsed = time.monotonic() - t0
                    pct = 100.0 * done_chunks / total
                    print(f"  [{idx}/{len(batches)}] {done_chunks:,}/{total:,} Chunks ({pct:.1f}%) in {elapsed:.1f}s", flush=True)
            except Exception as exc:
                failed_batches += 1
                print(f"  [WARN] Batch fehlgeschlagen: {exc}", file=sys.stderr, flush=True)

    conn.commit()
    total_vecs = conn.execute("SELECT COUNT(*) FROM chunk_vectors").fetchone()[0]
    conn.close()
    print(f"FERTIG: {done_chunks:,} neu vektorisiert | Gesamt-Vektoren: {total_vecs:,} | Fehler-Batches: {failed_batches} | Dauer: {time.monotonic() - t0:.1f}s", flush=True)
    return 0 if failed_batches == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
