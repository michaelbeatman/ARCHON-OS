"""M139: Operations-Projekt-Index (SQLite WAL + FTS5 + serverseitige Pagination).

Ersetzt synchrone Obsidian-Vault-Verzeichnisscans durch einen indizierten
SQLite-Metadaten-Index in `data/ops.db` (skaliert problemlos auf 40.000+ Projekte).
Vault-Dateien werden erst beim gezielten Öffnen eines Projekts lazy geladen.
"""
from __future__ import annotations

import datetime
import os
import re
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

WORKSPACE_DIR = Path(__file__).resolve().parents[1]
try:
    from backend.db_paths import resolve_db as _resolve_db
    DEFAULT_OPS_DB = Path(_resolve_db("ops.db"))
except Exception:
    DEFAULT_OPS_DB = WORKSPACE_DIR / "data" / "ops.db"


def _sanitize_fts_query(raw: str) -> str:
    tokens = re.findall(r"[a-zA-Z0-9äöüÄÖÜß_-]+", (raw or "").strip())
    if not tokens:
        return ""
    return " ".join(f'"{t}"*' for t in tokens[:8])


class OperationsProjectIndex:
    def __init__(self, db_path: Optional[str | Path] = None):
        self.db_path = Path(db_path) if db_path else DEFAULT_OPS_DB
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS operations_projects_index (
                    project_id TEXT PRIMARY KEY,
                    tenant_id TEXT NOT NULL DEFAULT 'primary',
                    title TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'active',
                    summary TEXT NOT NULL DEFAULT '',
                    vault_path TEXT NOT NULL DEFAULT '',
                    deliverable_count INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL
                )
            """)
            conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_ops_proj_tenant_status
                ON operations_projects_index (tenant_id, status, updated_at DESC)
            """)
            conn.execute("""
                CREATE VIRTUAL TABLE IF NOT EXISTS operations_projects_fts USING fts5(
                    project_id UNINDEXED,
                    title,
                    summary,
                    status
                )
            """)
            conn.commit()

    def upsert_project(
        self,
        *,
        project_id: str,
        title: str,
        status: str = "active",
        summary: str = "",
        vault_path: str = "",
        deliverable_count: int = 0,
        tenant_id: str = "primary",
        updated_at: Optional[str] = None,
    ) -> Dict[str, Any]:
        ts = updated_at or datetime.datetime.now(datetime.timezone.utc).isoformat()
        pid = str(project_id).strip()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO operations_projects_index
                    (project_id, tenant_id, title, status, summary, vault_path, deliverable_count, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(project_id) DO UPDATE SET
                    tenant_id = excluded.tenant_id,
                    title = excluded.title,
                    status = excluded.status,
                    summary = excluded.summary,
                    vault_path = excluded.vault_path,
                    deliverable_count = excluded.deliverable_count,
                    updated_at = excluded.updated_at
                """,
                (pid, str(tenant_id or "primary"), title.strip(), status.strip().lower(), summary.strip(), str(vault_path), int(deliverable_count), ts),
            )
            conn.execute("DELETE FROM operations_projects_fts WHERE project_id = ?", (pid,))
            conn.execute(
                "INSERT INTO operations_projects_fts (project_id, title, summary, status) VALUES (?, ?, ?, ?)",
                (pid, title.strip(), summary.strip(), status.strip().lower()),
            )
            conn.commit()
        return {"project_id": pid, "title": title.strip(), "status": status.strip().lower(), "updated_at": ts}

    def sync_vault_projects(self, vault_dir: str | Path, *, tenant_id: str = "primary") -> Dict[str, Any]:
        """Indiziert Projektordner aus `<vault_dir>/01_PROJEKTE/` inkrementell in `ops.db`."""
        projects_root = Path(vault_dir) / "01_PROJEKTE"
        if not projects_root.exists():
            return {"status": "ok", "indexed": 0, "projects_root": str(projects_root)}

        indexed = 0
        for entry in sorted(projects_root.iterdir()):
            if not entry.is_dir() or entry.name.startswith("."):
                continue
            deliverables_dir = entry / "03_Endprodukte"
            deliv_count = (
                sum(1 for f in deliverables_dir.iterdir() if f.is_file())
                if deliverables_dir.exists() and deliverables_dir.is_dir()
                else 0
            )
            readme = entry / "README.md"
            summary = ""
            if readme.exists():
                try:
                    summary = readme.read_text(encoding="utf-8", errors="ignore")[:300].replace("\n", " ").strip()
                except Exception:
                    summary = ""
            mtime = datetime.datetime.fromtimestamp(entry.stat().st_mtime, tz=datetime.timezone.utc).isoformat()
            self.upsert_project(
                project_id=entry.name,
                title=entry.name.replace("_", " ").replace("-", " "),
                status="active",
                summary=summary,
                vault_path=str(entry),
                deliverable_count=deliv_count,
                tenant_id=tenant_id,
                updated_at=mtime,
            )
            indexed += 1
        return {"status": "ok", "indexed": indexed, "projects_root": str(projects_root)}

    def query_projects(
        self,
        *,
        q: str = "",
        status: str = "",
        tenant_id: str = "primary",
        limit: int = 50,
        offset: int = 0,
    ) -> Dict[str, Any]:
        """Serverseitige Pagination + FTS5-Suche über indizierte Operations-Projekte."""
        lim = max(1, min(200, int(limit)))
        off = max(0, int(offset))
        fts_q = _sanitize_fts_query(q)
        st = (status or "").strip().lower()
        ten = str(tenant_id or "primary")

        with self._connect() as conn:
            if fts_q:
                where = "p.tenant_id = ? AND operations_projects_fts MATCH ?"
                params: List[Any] = [ten, fts_q]
                if st:
                    where += " AND p.status = ?"
                    params.append(st)
                total = int(
                    conn.execute(
                        f"SELECT COUNT(*) FROM operations_projects_index p JOIN operations_projects_fts ON p.project_id = operations_projects_fts.project_id WHERE {where}",
                        params,
                    ).fetchone()[0]
                )
                rows = conn.execute(
                    f"""
                    SELECT p.* FROM operations_projects_index p
                    JOIN operations_projects_fts ON p.project_id = operations_projects_fts.project_id
                    WHERE {where}
                    ORDER BY bm25(operations_projects_fts), p.updated_at DESC
                    LIMIT ? OFFSET ?
                    """,
                    [*params, lim, off],
                ).fetchall()
            else:
                where = "tenant_id = ?"
                params = [ten]
                if st:
                    where += " AND status = ?"
                    params.append(st)
                total = int(
                    conn.execute(f"SELECT COUNT(*) FROM operations_projects_index WHERE {where}", params).fetchone()[0]
                )
                rows = conn.execute(
                    f"""
                    SELECT * FROM operations_projects_index
                    WHERE {where}
                    ORDER BY updated_at DESC
                    LIMIT ? OFFSET ?
                    """,
                    [*params, lim, off],
                ).fetchall()

        return {
            "status": "ok",
            "total": total,
            "limit": lim,
            "offset": off,
            "items": [dict(r) for r in rows],
        }


operations_project_index = OperationsProjectIndex()
