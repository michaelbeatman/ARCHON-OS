import datetime
import json
import logging
import math
import os
import re
import secrets
import sqlite3
import sys
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("archon.local_memory_bridge")


def _frontmatter_scalar(value: Any) -> str:
    """R3-03-04: YAML-Scalars gequotet — sonst injizieren Titel/Agent neue Keys."""
    return json.dumps(str(value), ensure_ascii=False)


def _atomic_write_text(path: str, content: str) -> None:
    """R3-03-04: vault_write-Lock + mkstemp/fsync/os.replace — kein truncate."""
    from backend.process_lock import try_acquire_loop_lock

    lock = try_acquire_loop_lock("vault_write", timeout=5.0)
    if lock is None:
        raise RuntimeError("Vault-Schreiben verweigert: vault_write-Lock gehalten")
    tdir = os.path.dirname(os.path.abspath(path)) or "."
    os.makedirs(tdir, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=tdir, prefix=".note_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
        try:
            dir_fd = os.open(tdir, os.O_RDONLY)
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)
        except OSError:
            pass
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    finally:
        lock.release()


class _ClosingMemoryConn(sqlite3.Connection):
    """SQLite-Verbindung, die beim Verlassen eines `with`-Blocks automatisch schliesst."""
    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            return super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()


class LocalMemoryBridge:
    def __init__(self, db_path=None, vault_path=None):
        # R3-03-04: backend.tenant_context.resolve_vault_dir() ist der SSOT fuer
        # ALLE Vault-Schreiber (identisch mit /api/vault). Ein globaler Root
        # (z.B. OBSIDIAN_VAULT_DIR aus main.py) wird auf den Mandantenpfad
        # umgestellt. Fehlt ein Mandant, bleibt der Pfad leer — Notizschreiben
        # schlagen dann hart fehl statt still in einen globalen Vault zu laufen.
        try:
            from backend.tenant_context import resolve_vault_dir, resolve_vault_root

            if vault_path and os.path.realpath(str(vault_path)) == os.path.realpath(
                str(resolve_vault_root())
            ):
                vault_path = None
            if not vault_path:
                vault_path = resolve_vault_dir()
        except Exception as exc:
            logger.error("[MemoryBridge] Kein Mandanten-Vault aufloesbar: %s", exc)
            vault_path = None
        self.vault_path = vault_path

        if not db_path:
            env_db = os.environ.get("AGENTIC_MEMORY_DB")
            if env_db and os.path.exists(env_db):
                try:
                    test_conn = sqlite3.connect(env_db, timeout=1.0)
                    test_conn.execute("SELECT 1;")
                    test_conn.close()
                    db_path = env_db
                except Exception:
                    db_path = None
            if not db_path:
                try:
                    from backend.db_paths import resolve_db
                    db_path = resolve_db("agentic_memory.db")
                except Exception:
                    base_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
                    os.makedirs(base_dir, exist_ok=True)
                    db_path = os.path.join(base_dir, "agentic_memory.db")
        self.db_path = db_path

        self._init_db()

    def _get_conn(self):
        from backend.db_paths import DB_BUSY_TIMEOUT_MS
        conn = sqlite3.connect(
            self.db_path, timeout=DB_BUSY_TIMEOUT_MS / 1000.0, factory=_ClosingMemoryConn
        )
        conn.execute(f"PRAGMA busy_timeout={DB_BUSY_TIMEOUT_MS};")
        # D03/MED: synchronous ist verbindungsbezogen — nicht nur beim Init.
        if os.environ.get("ARCHON_DISABLE_WAL", "").strip().lower() not in ("1", "true", "yes"):
            conn.execute("PRAGMA synchronous=NORMAL;")
        # J (dieses Audits): SQLite schaltet FK standardmässig aus. Ohne dieses
        # PRAGMA wirken deklarierte Relations/ON DELETE-Actions nicht (siehe
        # db_paths.py:190).
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        with self._get_conn() as conn:
            if os.environ.get("ARCHON_DISABLE_WAL", "").strip().lower() not in ("1", "true", "yes"):
                conn.execute("PRAGMA journal_mode=WAL;")
                conn.execute("PRAGMA synchronous=NORMAL;")
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS user_profile (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS learnings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    agent_id TEXT NOT NULL,
                    category TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    obsidian_link TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS kv_store (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    role TEXT NOT NULL,
                    status TEXT NOT NULL,
                    result TEXT,
                    obsidian_note TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    finished_at TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS conversations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT,
                    agent_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                -- Pillar 6: Manipulationssicheres Audit-Log mit kryptografischer Hash-Kette
                                -- Pillar 4: Unterbrechbare Langzeit-Workflows mit State-Snapshotting
                CREATE TABLE IF NOT EXISTS workflow_checkpoints (
                    checkpoint_id TEXT PRIMARY KEY,
                    workflow_id TEXT NOT NULL,
                    agent_id TEXT NOT NULL,
                    current_step INTEGER NOT NULL,
                    total_steps INTEGER NOT NULL,
                    state_json TEXT NOT NULL,
                    status TEXT NOT NULL,
                    pause_reason TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    agent_id TEXT NOT NULL,
                    action TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    prev_hash TEXT NOT NULL,
                    hash TEXT NOT NULL,
                    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)

            # Ensure adaptive memory columns exist in conversations & learnings
            try:
                cur = conn.cursor()
                conv_cols = [c[1] for c in cur.execute("PRAGMA table_info(conversations)").fetchall()]
                if "session_id" not in conv_cols:
                    cur.execute("ALTER TABLE conversations ADD COLUMN session_id TEXT")
                if "importance" not in conv_cols:
                    cur.execute("ALTER TABLE conversations ADD COLUMN importance REAL DEFAULT 1.0")
                if "accesses" not in conv_cols:
                    cur.execute("ALTER TABLE conversations ADD COLUMN accesses INTEGER DEFAULT 1")
                if "last_accessed" not in conv_cols:
                    cur.execute("ALTER TABLE conversations ADD COLUMN last_accessed TIMESTAMP")
                    cur.execute("UPDATE conversations SET last_accessed = timestamp WHERE last_accessed IS NULL")

                learn_cols = [c[1] for c in cur.execute("PRAGMA table_info(learnings)").fetchall()]
                if "importance" not in learn_cols:
                    cur.execute("ALTER TABLE learnings ADD COLUMN importance REAL DEFAULT 1.0")
                if "accesses" not in learn_cols:
                    cur.execute("ALTER TABLE learnings ADD COLUMN accesses INTEGER DEFAULT 1")
                if "last_accessed" not in learn_cols:
                    cur.execute("ALTER TABLE learnings ADD COLUMN last_accessed TIMESTAMP")
                    cur.execute("UPDATE learnings SET last_accessed = created_at WHERE last_accessed IS NULL")
                # Punkt 3.2.5: dreistufiges hybrides Gedächtnis + strikte Mandanten-/Projekt-Isolation
                if "memory_tier" not in learn_cols:
                    cur.execute("ALTER TABLE learnings ADD COLUMN memory_tier TEXT NOT NULL DEFAULT 'semantic'")
                if "tenant_id" not in learn_cols:
                    cur.execute("ALTER TABLE learnings ADD COLUMN tenant_id TEXT NOT NULL DEFAULT ''")
                if "project_id" not in learn_cols:
                    cur.execute("ALTER TABLE learnings ADD COLUMN project_id TEXT NOT NULL DEFAULT ''")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_conversations_agent_session_id ON conversations(agent_id, session_id, id DESC)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_tasks_status_created ON tasks(status, created_at DESC)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_learnings_agent_id ON learnings(agent_id, id DESC)")
                # Punkt 3.2.5: hybrider FTS5-Volltextindex (fallback-loese Substring-Scans ab)
                conn.execute("""
                    CREATE VIRTUAL TABLE IF NOT EXISTS learnings_fts USING fts5(
                        summary, category, content='learnings', content_rowid='id'
                    )
                """)
                conn.execute("""CREATE TRIGGER IF NOT EXISTS learnings_fts_ai AFTER INSERT ON learnings BEGIN
                    INSERT INTO learnings_fts(rowid, summary, category) VALUES (new.id, new.summary, new.category);
                END;""")
                conn.execute("""CREATE TRIGGER IF NOT EXISTS learnings_fts_ad AFTER DELETE ON learnings BEGIN
                    DELETE FROM learnings_fts WHERE rowid = old.id;
                END;""")
                conn.execute("""CREATE TRIGGER IF NOT EXISTS learnings_fts_au AFTER UPDATE ON learnings BEGIN
                    DELETE FROM learnings_fts WHERE rowid = old.id;
                    INSERT INTO learnings_fts(rowid, summary, category) VALUES (new.id, new.summary, new.category);
                END;""")
                conn.commit()
            except Exception as e:
                print(f"[MemoryBridge] Migration notice: {e}", file=sys.stderr)

            cur = conn.cursor()
            cur.execute("SELECT COUNT(*) FROM user_profile")
            if cur.fetchone()[0] == 0:
                defaults = [
                    ("user_name", os.environ.get("ARCHON_USER_NAME", "Admin")),
                    ("os_environment", "Archon OS Runtime"),
                    ("obsidian_vault", self.vault_path),
                    ("communication_style", "Praezise, faktenbasiert, aktiv, keine Floskeln"),
                    ("active_project", "Archon OS / AgenticOS 2026")
                ]
                conn.executemany("INSERT OR REPLACE INTO user_profile (key, value) VALUES (?, ?)", defaults)
                conn.commit()

    def get_user_profile(self):
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT key, value FROM user_profile")
            return {row["key"]: row["value"] for row in cur.fetchall()}

    def set_user_fact(self, key, value):
        with self._get_conn() as conn:
            conn.execute("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)", (key, value))
            conn.commit()

    @staticmethod
    def _derive_memory_tier(category: str) -> str:
        cat = str(category or "").lower()
        if "napkin" in cat or "mistake" in cat or "anti_pattern" in cat:
            return "anti_pattern"
        if "voice" in cat or "brand" in cat or "stil" in cat or "style" in cat:
            return "procedural"
        if "run" in cat or "ergebnis" in cat or "result" in cat or "episod" in cat:
            return "episodic"
        return "semantic"

    def record_mistake(
        self,
        agent_id: str,
        pattern: str,
        root_cause: str,
        corrective_rule: str,
        *,
        severity: str = "medium",
        tenant_id: str = "",
        project_id: str = "",
    ) -> Dict[str, Any]:
        """Block 1A (Napkin-Fehlerlog): Speichert ein strukturiertes Anti-Pattern in `learnings`.

        Bei wiederholtem Auftreten desselben Musters wird der bestehende Eintrag
        dedupliziert und in `importance` & `accesses` hochgestuft.
        """
        sev = (severity or "medium").strip().lower()
        imp_map = {"low": 2.0, "medium": 4.0, "high": 7.0, "critical": 10.0}
        base_imp = imp_map.get(sev, 4.0)
        summary = f"[{sev.upper()}] {pattern.strip()} -> REGEL: {corrective_rule.strip()} (Ursache: {root_cause.strip()})"
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                SELECT id, importance, accesses FROM learnings
                WHERE agent_id = ? AND memory_tier = 'anti_pattern'
                  AND tenant_id = ? AND project_id = ?
                  AND summary LIKE ?
                LIMIT 1
                """,
                (agent_id, str(tenant_id or ""), str(project_id or ""), f"%{pattern.strip()}%"),
            )
            row = cur.fetchone()
            if row:
                new_imp = min(10.0, float(row["importance"] or base_imp) + 1.0)
                new_acc = int(row["accesses"] or 1) + 1
                cur.execute(
                    "UPDATE learnings SET importance = ?, accesses = ?, last_accessed = CURRENT_TIMESTAMP WHERE id = ?",
                    (new_imp, new_acc, row["id"]),
                )
                conn.commit()
                return {"id": row["id"], "deduplicated": True, "importance": new_imp, "recurrence": new_acc}

            cur.execute(
                """
                INSERT INTO learnings (agent_id, category, summary, obsidian_link, tenant_id, project_id, memory_tier, importance, accesses)
                VALUES (?, 'napkin_mistake', ?, NULL, ?, ?, 'anti_pattern', ?, 1)
                """,
                (agent_id, summary, str(tenant_id or ""), str(project_id or ""), base_imp),
            )
            lid = cur.lastrowid
            conn.commit()
            return {"id": lid, "deduplicated": False, "importance": base_imp, "recurrence": 1}

    def get_active_mistakes(
        self,
        agent_id: str,
        *,
        limit: int = 3,
        tenant_id: str = "",
        project_id: str = "",
    ) -> List[Dict[str, Any]]:
        """Liefert die wichtigsten Napkin-Anti-Patterns für den Agenten (priorisiert nach Importance)."""
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                SELECT id, agent_id, category, summary, importance, accesses, created_at
                FROM learnings
                WHERE agent_id = ? AND memory_tier = 'anti_pattern'
                  AND tenant_id = ? AND (? = '' OR project_id = ? OR project_id = '')
                ORDER BY importance DESC, accesses DESC, id DESC
                LIMIT ?
                """,
                (agent_id, str(tenant_id or ""), str(project_id or ""), str(project_id or ""), max(1, int(limit))),
            )
            return [dict(r) for r in cur.fetchall()]

    def record_learning(self, agent_id, category, summary, detailed_note=None, tenant_id: str = "", project_id: str = "", memory_tier: Optional[str] = None):
        # D03/MED: ERST der DB-Satz (mit vorbereitetem Link), DANN die Notiz.
        # Vorher erzeugte ein Notizfehler eine verwaiste .md-Datei, die Art.17
        # in memory.db nie erreichte; ein INSERT-Fehler liess die Notiz ohne
        # DB-Referenz zurueck.
        note_filename = None
        note_path = None
        md_content = None
        obsidian_link: Optional[str] = None
        if detailed_note:
            if not self.vault_path:
                raise RuntimeError(
                    "Vault-Notiz nicht geschrieben: kein mandantenguenstiger Vault-Pfad "
                    "(tenant_context.resolve_vault_dir); Schreiben verweigert."
                )
            safe_title = summary[:50].replace(" ", "_").replace("/", "_").replace("\\", "_").replace(":", "_")
            ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
            # C20: Zufallssuffix verhindert Ueberschreiben bei identischem
            # Summary und gleicher Sekunde (zwei Agenten parallel).
            note_filename = f"learning_{safe_title}_{ts}_{secrets.token_hex(3)}.md"
            note_path = os.path.join(self.vault_path, "memories", note_filename)
            obsidian_link = f"[[{note_filename[:-3]}]]"
            md_content = f"""---
title: {_frontmatter_scalar(str(summary)[:80])}
agent: {_frontmatter_scalar(agent_id)}
category: {_frontmatter_scalar(category)}
date: {_frontmatter_scalar(datetime.datetime.now().isoformat())}
tags: [{_frontmatter_scalar("learning")}, {_frontmatter_scalar("memory")}, {_frontmatter_scalar(agent_id)}]
---

# Learning: {summary}

**Agent:** `{agent_id}`  
**Kategorie:** `{category}`  
**Zeitpunkt:** {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}

## Inhalt & Details
{detailed_note}

---
[[00_VAULT_KNOWLEDGE]] | [[Archiv-Hubs]]
"""

        with self._get_conn() as conn:
            cur = conn.cursor()
            tier = memory_tier or self._derive_memory_tier(category)
            cur.execute("""
                INSERT INTO learnings (agent_id, category, summary, obsidian_link, tenant_id, project_id, memory_tier)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (agent_id, category, summary, obsidian_link, str(tenant_id or ""), str(project_id or ""), tier))
            learning_id = cur.lastrowid
            conn.commit()

        note_error: Optional[str] = None
        if note_path is not None and md_content is not None:
            try:
                os.makedirs(os.path.dirname(note_path), exist_ok=True)
                _atomic_write_text(note_path, md_content)
            except Exception as e:
                note_error = str(e)
                # R3-03-04: kein Scheinerfolg mehr. Der DB-Satz bleibt ohne
                # Link (kein verwaistes Learning), aber der Fehler wird als
                # auditierter Hard Failure protokolliert und geworfen.
                with self._get_conn() as conn:
                    conn.execute(
                        "UPDATE learnings SET obsidian_link = NULL WHERE id = ?",
                        (learning_id,),
                    )
                    conn.commit()
                logger.error(
                    "[MemoryBridge] Vault-Notiz konnte nicht geschrieben werden "
                    "(learning_id=%s): %s",
                    learning_id,
                    note_error,
                )
                raise RuntimeError(f"Vault-Notiz konnte nicht geschrieben werden: {note_error}") from e

        return {
            "status": "success",
            "learning_id": learning_id,
            "obsidian_link": obsidian_link if not note_error else None,
            "note_error": note_error,
        }

    def record_conversation(self, agent_id: str, role: str, content: str, session_id: Optional[str] = None):
        """Speichert einen Chat-Turn (user/assistant) persistent in agentic_memory.db."""
        if not content:
            return
        sess_id = session_id or f"quickchat_{agent_id}"
        with self._get_conn() as conn:
            try:
                conn.execute("""
                    INSERT INTO conversations (session_id, agent_id, role, content, timestamp)
                    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                """, (sess_id, agent_id, role, content))
                conn.commit()
            except sqlite3.OperationalError:
                # Fallback if session_id column does not exist
                conn.execute("""
                    INSERT INTO conversations (agent_id, role, content, timestamp)
                    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                """, (agent_id, role, content))
                conn.commit()

    def get_conversation_history(self, agent_id: str, limit: int = 20, session_id: Optional[str] = None) -> List[Dict[str, str]]:
        """Holt die chronologische Chat-Historie fuer einen Agenten oder eine Session."""
        sess_id = session_id or f"quickchat_{agent_id}"
        with self._get_conn() as conn:
            cur = conn.cursor()
            rows = []
            try:
                if session_id:
                    cur.execute("""
                        SELECT role, content, timestamp FROM (
                            SELECT id, role, content, timestamp 
                            FROM conversations 
                            WHERE agent_id = ? AND session_id = ?
                            ORDER BY id DESC LIMIT ?
                        ) ORDER BY id ASC
                    """, (agent_id, sess_id, limit))
                else:
                    cur.execute("""
                        SELECT role, content, timestamp FROM (
                            SELECT id, role, content, timestamp 
                            FROM conversations 
                            WHERE agent_id = ? AND (session_id = ? OR session_id IS NULL)
                            ORDER BY id DESC LIMIT ?
                        ) ORDER BY id ASC
                    """, (agent_id, sess_id, limit))
                rows = cur.fetchall()
            except sqlite3.OperationalError:
                cur.execute("""
                    SELECT role, content, timestamp FROM (
                        SELECT id, role, content, timestamp 
                        FROM conversations 
                        WHERE agent_id = ?
                        ORDER BY id DESC LIMIT ?
                    ) ORDER BY id ASC
                """, (agent_id, limit))
                rows = cur.fetchall()
                
            return [{"role": r["role"], "content": r["content"], "timestamp": str(r["timestamp"])} for r in rows]

    def clear_conversation_history(self, agent_id: str, session_id: Optional[str] = None):
        """Loescht die Chat-Historie fuer einen Agenten."""
        sess_id = session_id or f"quickchat_{agent_id}"
        with self._get_conn() as conn:
            try:
                conn.execute("DELETE FROM conversations WHERE agent_id = ? AND session_id = ?", (agent_id, sess_id))
            except sqlite3.OperationalError:
                conn.execute("DELETE FROM conversations WHERE agent_id = ?", (agent_id,))
            conn.commit()

    def get_agent_context_injection(self, agent_id, limit=5, tenant_id: str = "", project_id: str = ""):
        """Kontext-Injection mit Scope-Filter (F dieses Audits).

        Ohne übergebenen Scope bleibt das Verhalten kompatibel zu Legacy-
        Einträgen (tenant_id=''), aber ein gesetzter Tenant/Projekt darf nie
        mehr Einträge eines anderen Scopes in den Prompt einspeisen.
        """
        profile = self.get_user_profile()

        recent_learnings = self.search_learnings(
            "", limit=limit, agent_id=agent_id,
            tenant_id=tenant_id, project_id=project_id,
        )

        context_lines = [
            "### [SYSTEM MEMORY & USER CONTEXT]",
            f"- Benutzer: {profile.get('user_name', os.environ.get('ARCHON_USER_NAME', 'Admin'))}",
            f"- System: {profile.get('os_environment', 'Windows 11')}",
            f"- Obsidian Second Brain: `{self.vault_path}`",
            f"- Aktuelles Projekt: {profile.get('active_project', 'Archon OS')}"
        ]

        if recent_learnings:
            context_lines.append("\n### [ADAPTIVES GEDAECHTNIS & RELEVANTE ERKENNTNISSE]")
            for item in recent_learnings:
                link_str = f" ({item['obsidian_link']})" if item.get('obsidian_link') else ""
                score_str = f" [Score: {item.get('decayed_score', 1.0)}]" if 'decayed_score' in item else ""
                context_lines.append(f"- [{item['category']}] {item['summary']}{link_str}{score_str}")

        return "\n".join(context_lines)

    def scan_vault_summary(self):
        if not self.vault_path or not os.path.exists(self.vault_path):
            return {
                "status": "error",
                "message": f"Kein mandantengebundener Vault-Pfad verfügbar: {self.vault_path}",
            }

        notes_count = 0
        categories: Dict[str, int] = {}
        for root, dirs, files in os.walk(self.vault_path):
            dirs[:] = [d for d in dirs if not d.startswith(".")]
            for f in files:
                if f.endswith(".md"):
                    notes_count += 1
                    rel_dir = os.path.relpath(root, self.vault_path)
                    folder_name = rel_dir if rel_dir != "." else "Stammverzeichnis"
                    categories[folder_name] = categories.get(folder_name, 0) + 1

        return {
            "status": "success",
            "vault_path": self.vault_path,
            "total_notes": notes_count,
            "structure": categories
        }

    # =========================================================================
    # PILLAR 4: ADAPTIVE MEMORY, EXPONENTIAL DECAY & LRU-K EVICTION
    # =========================================================================

    @staticmethod
    def calculate_decay_score(importance: float, last_accessed_ts: Any, half_life_days: float = 14.0) -> float:
        """Berechnet exponentiellen Zerfall: score = importance * e^(-0.693 * days / half_life)."""
        import time
        if importance is None:
            importance = 1.0
        importance = float(importance)

        if not last_accessed_ts:
            return round(importance, 4)

        if isinstance(last_accessed_ts, (int, float)):
            ts = float(last_accessed_ts)
        else:
            try:
                s = str(last_accessed_ts).strip()
                if " " in s and "T" not in s:
                    s = s.replace(" ", "T")
                dt = datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    # SQLite CURRENT_TIMESTAMP liefert UTC ohne Zeitzonen-Suffix
                    dt = dt.replace(tzinfo=datetime.timezone.utc)
                ts = dt.timestamp()
            except Exception:
                ts = time.time()

        days_since = max(0.0, (time.time() - ts) / 86400.0)
        return round(importance * math.exp(-0.693 * days_since / half_life_days), 4)

    def get_adaptive_context(self, agent_id: str, limit: int = 10, session_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Holt Chat-Nachrichten adaptiv bewertet nach Relevanz, Aktualitaet und Wichtigkeit.
        Aktualisiert 'accesses' und 'last_accessed' fuer gewaehlte Eintraege.
        """
        sess_id = session_id or f"quickchat_{agent_id}"
        with self._get_conn() as conn:
            cur = conn.cursor()
            try:
                cur.execute("""
                    SELECT id, role, content, timestamp, importance, accesses, last_accessed
                    FROM conversations
                    WHERE agent_id = ? AND session_id = ?
                    ORDER BY id DESC LIMIT 50
                """, (agent_id, sess_id))
            except sqlite3.OperationalError:
                cur.execute("""
                    SELECT id, role, content, timestamp, 1.0 as importance, 1 as accesses, timestamp as last_accessed
                    FROM conversations
                    WHERE agent_id = ?
                    ORDER BY id DESC LIMIT 50
                """, (agent_id,))

            rows = cur.fetchall()
            scored = []
            for r in rows:
                imp = r["importance"] if "importance" in r.keys() and r["importance"] is not None else 1.0
                last_acc = r["last_accessed"] if "last_accessed" in r.keys() and r["last_accessed"] is not None else r["timestamp"]
                decayed = self.calculate_decay_score(imp, last_acc)
                scored.append({
                    "id": r["id"],
                    "role": r["role"],
                    "content": r["content"],
                    "timestamp": str(r["timestamp"]),
                    "importance": imp,
                    "decayed_score": decayed
                })

            # Sortiere nach decayed_score absteigend und nimm Top-Limit
            scored.sort(key=lambda x: x["decayed_score"], reverse=True)
            top_items = scored[:limit]

            # In chronologischer Reihenfolge fuer LLM zurueckgeben
            top_items.sort(key=lambda x: x["id"])

            # Touch: Markiere die abgerufenen Items als genutzt (gedrosselt pro ID-Set auf 30s)
            if top_items:
                now_m = time.monotonic()
                cooldown = getattr(self, "_touch_cooldown", None)
                if cooldown is None:
                    cooldown = {}
                    self._touch_cooldown = cooldown
                ids = [item["id"] for item in top_items if (now_m - cooldown.get(("conv", item["id"]), 0.0)) >= 30.0]
                if ids:
                    try:
                        cur.execute(f"""
                            UPDATE conversations 
                            SET accesses = accesses + 1, last_accessed = CURRENT_TIMESTAMP
                            WHERE id IN ({','.join(['?']*len(ids))})
                        """, ids)
                        conn.commit()
                        for mid in ids:
                            cooldown[("conv", mid)] = now_m
                    except Exception as touch_exc:
                        logger.debug(f"[LocalMemoryBridge] Touch-Update auf conversations fehlgeschlagen: {touch_exc}")

            return top_items

    def boost_memory(self, memory_id: int, table: str = "learnings", boost_amount: float = 0.5) -> Dict[str, Any]:
        """Erhoeht die Wichtigkeit eines Memory-Eintrags und setzt last_accessed neu."""
        if table not in ("learnings", "conversations"):
            return {"status": "error", "message": "Invalid table name"}

        with self._get_conn() as conn:
            cur = conn.cursor()
            try:
                cur.execute(f"SELECT importance FROM {table} WHERE id = ?", (memory_id,))
                row = cur.fetchone()
                if not row:
                    return {"status": "error", "message": f"Entry {memory_id} not found in {table}"}
                current_imp = row[0] if row[0] is not None else 1.0
                new_imp = min(5.0, current_imp + boost_amount)
                cur.execute(f"""
                    UPDATE {table}
                    SET importance = ?, accesses = accesses + 1, last_accessed = CURRENT_TIMESTAMP
                    WHERE id = ?
                """, (new_imp, memory_id))
                conn.commit()
                return {"status": "boosted", "id": memory_id, "new_importance": new_imp}
            except Exception as e:
                return {"status": "error", "message": str(e)}

    def evict_stale_memories(self, threshold: float = 0.1, table: str = "conversations", dry_run: bool = False) -> Dict[str, Any]:
        """
        Pillar 4 LRU-K / Decay Eviction:
        Findet Eintraege unterhalb der Relevanz-Schwelle und entfernt sie aus der aktiven DB.
        """
        if table not in ("learnings", "conversations"):
            return {"status": "error", "message": "Invalid table name"}
        # GoBD: 'learnings' steht in tenant_db_registry.protected_tables —
        # automatische Eviction darf diese Eintraege nicht physisch loeschen.
        if table == "learnings" and not dry_run:
            return {
                "status": "blocked",
                "message": "Learnings sind GoBD-geschuetzt — Eviction nur als dry_run (Anonymisierung ueber DSGVO-Pfad).",
            }
        time_col = "timestamp" if table == "conversations" else "created_at"
        with self._get_conn() as conn:
            cur = conn.cursor()
            try:
                cur.execute(f"SELECT id, importance, accesses, last_accessed, {time_col} FROM {table}")
                rows = cur.fetchall()
            except sqlite3.OperationalError:
                cur.execute(f"SELECT id, importance, 1 AS accesses, last_accessed, {time_col} FROM {table}")
                rows = cur.fetchall()
            except Exception as e:
                return {"status": "error", "message": str(e)}

            stale_ids = []
            for r in rows:
                imp = float(r["importance"] if "importance" in r.keys() and r["importance"] is not None else 1.0)
                acc = int(r["accesses"] if "accesses" in r.keys() and r["accesses"] is not None else 1)
                # LRU-K Faktor: häufig abgerufene Erinnerungen (K >= 2) zerfallen langsamer
                effective_imp = imp * (1.0 + 0.15 * min(max(acc - 1, 0), 20))
                last_acc = r["last_accessed"] if "last_accessed" in r.keys() and r["last_accessed"] is not None else r[time_col]
                decayed = self.calculate_decay_score(effective_imp, last_acc)
                if decayed < threshold:
                    stale_ids.append(r["id"])

            if not dry_run and stale_ids:
                for i in range(0, len(stale_ids), 500):
                    chunk = stale_ids[i:i + 500]
                    cur.execute(f"DELETE FROM {table} WHERE id IN ({','.join(['?']*len(chunk))})", chunk)
                conn.commit()

            return {
                "status": "success",
                "table": table,
                "threshold": threshold,
                "stale_count": len(stale_ids),
                "evicted_ids": stale_ids if dry_run else len(stale_ids),
                "dry_run": dry_run
            }

    def search_learnings(self, query: str, limit: int = 5, agent_id: Optional[str] = None,
                         tenant_id: Optional[str] = None, project_id: Optional[str] = None,
                         memory_tier: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Punkt 3.2.5: Hybride Suche — SQLite FTS5-Volltextindex (BM25) + Decay-Score,
        strikt nach agent_id isoliert (Cross-Agent-Leakage: ohne agent_id NUR bei
        explizit leerer Suche). Episodisch/semantisch/prozedural via memory_tier-Filter.
        """
        tokens = [t.strip().lower() for t in re.split(r"[^\w]+", query or "") if len(t.strip()) > 2]
        with self._get_conn() as conn:
            cur = conn.cursor()
            candidate_ids: Optional[List[int]] = None

            # 1) FTS5-Kandidaten holen (fallback-frei auf Substring, wenn FTS fehlt)
            if tokens:
                try:
                    fts_query = " OR ".join(f'"{t}"*' for t in tokens)
                    rows = cur.execute(
                        "SELECT rowid FROM learnings_fts WHERE learnings_fts MATCH ? ORDER BY bm25(learnings_fts) LIMIT 200",
                        (fts_query,),
                    ).fetchall()
                    candidate_ids = [r[0] for r in rows]
                except sqlite3.OperationalError:
                    candidate_ids = None  # FTS-Tabelle fehlt -> alter Substring-Pfad

            # 2) Kandidaten unter strikter Isolation laden
            where = ["1=1"]
            params: List[Any] = []
            if agent_id:
                where.append("agent_id = ?")
                params.append(agent_id)
            # 'None' bedeutet "bewusst kein Scope-Filter"; '' ist ein
            # expliziter Scope (Legacy-Einträge) und MUSS gefiltert werden.
            if tenant_id is not None:
                where.append("tenant_id = ?")
                params.append(str(tenant_id or ""))
            if project_id is not None:
                where.append("project_id = ?")
                params.append(str(project_id or ""))
            if memory_tier:
                where.append("memory_tier = ?")
                params.append(memory_tier)

            try:
                if candidate_ids is not None:
                    if not candidate_ids:
                        return []
                    marks = ",".join("?" * len(candidate_ids))
                    where_sql = " AND ".join(where)
                    cur.execute(
                        f"""SELECT id, agent_id, category, summary, obsidian_link, created_at,
                                   importance, accesses, last_accessed
                            FROM learnings
                            WHERE id IN ({marks}) AND {where_sql}""",
                        candidate_ids + params,
                    )
                else:
                    where_sql = " AND ".join(where)
                    cur.execute(
                        f"""SELECT id, agent_id, category, summary, obsidian_link, created_at,
                                   importance, accesses, last_accessed
                            FROM learnings
                            WHERE {where_sql}
                            ORDER BY id DESC LIMIT 100""",
                        params,
                    )
                rows = cur.fetchall()
            except sqlite3.OperationalError:
                return []

            scored = []
            for r in rows:
                text = f"{r['category']} {r['summary']} {r['obsidian_link'] or ''}".lower()
                match_count = sum(1 for tok in tokens if tok in text) if tokens else 1
                if not tokens or match_count > 0:
                    imp = r["importance"] if "importance" in r.keys() and r["importance"] is not None else 1.0
                    last_acc = r["last_accessed"] if "last_accessed" in r.keys() and r["last_accessed"] is not None else r["created_at"]
                    decay = self.calculate_decay_score(imp, last_acc)
                    total_score = (match_count + 1) * decay
                    scored.append({
                        "id": r["id"],
                        "agent_id": r["agent_id"],
                        "category": r["category"],
                        "summary": r["summary"],
                        "obsidian_link": r["obsidian_link"],
                        "importance": imp,
                        "decayed_score": decay,
                        "match_score": total_score
                    })

            scored.sort(key=lambda x: x["match_score"], reverse=True)
            top = scored[:limit]

            # Touch: Markiere gefundene Learnings als aktiv abgerufen (gedrosselt auf 30s)
            if top:
                now_m = time.monotonic()
                cooldown = getattr(self, "_touch_cooldown", None)
                if cooldown is None:
                    cooldown = {}
                    self._touch_cooldown = cooldown
                top_ids = [t["id"] for t in top if (now_m - cooldown.get(("learn", t["id"]), 0.0)) >= 30.0]
                for lid in top_ids:
                    cooldown[("learn", lid)] = now_m
                    try:
                        cur.execute("UPDATE learnings SET accesses = accesses + 1, last_accessed = CURRENT_TIMESTAMP WHERE id = ?", (lid,))
                    except sqlite3.OperationalError:
                        pass
                if top_ids:
                    conn.commit()

            return top

    def log_audit_event(self, agent_id: str, action: str, payload: dict) -> dict:
        """
        Pillar 6 (Zero-Trust Governance): Delegiert an das zentrale revisionssichere
        GoBD/ISO 27001 Audit-Log (backend.audit_log.chained_audit_log).
        """
        from backend.audit_log import chained_audit_log
        res = chained_audit_log.record_event(category="operations", action=action, agent_id=agent_id, payload=payload)
        return {
            "status": "success",
            "hash": res["current_hash"],
            "prev_hash": res["prev_hash"],
            "timestamp": res["timestamp"]
        }

    def verify_audit_chain(self) -> dict:
        """
        Prueft die kryptografische Integritaet der gesamten Hash-Kette ueber chained_audit_log.
        """
        from backend.audit_log import chained_audit_log
        return chained_audit_log.verify_integrity()

    def sync_task(self, task_id: str, title: str, role: str, status: str, result: Optional[str] = None, obsidian_note: Optional[str] = None) -> dict:
        """
        Synchronisiert einen Task-Eintrag zwischen Operations-Kanban (kanban.db)
        und dem zentralen Agentengedächtnis (agentic_memory.db -> tasks).
        """
        self.sync_tasks([(task_id, title, role, status, result, obsidian_note)])
        return {"status": "synced", "task_id": task_id, "task_status": status}

    def sync_tasks(self, items: List[Tuple[str, str, str, str, Optional[str], Optional[str]]]) -> None:
        """Wie ``sync_task`` fuer viele Aufgaben ``(id, titel, rolle, status, ergebnis, notiz)`` in einer Transaktion."""
        now_iso = datetime.datetime.now().isoformat()
        with self._get_conn() as conn:
            cur = conn.cursor()
            for task_id, title, role, status, result, obsidian_note in items:
                finished_at = now_iso if str(status).lower() in ("done", "completed", "archived") else None
                cur.execute("SELECT id, title, role, result, obsidian_note, created_at FROM tasks WHERE id = ?", (task_id,))
                existing = cur.fetchone()
                if existing:
                    cur.execute("""
                        UPDATE tasks
                        SET title = COALESCE(?, title),
                            role = COALESCE(?, role),
                            status = ?,
                            result = COALESCE(?, result),
                            obsidian_note = COALESCE(?, obsidian_note),
                            finished_at = COALESCE(?, finished_at)
                        WHERE id = ?
                    """, (
                        title or existing["title"],
                        role or existing["role"],
                        status,
                        result,
                        obsidian_note,
                        finished_at,
                        task_id
                    ))
                else:
                    cur.execute("""
                        INSERT INTO tasks (id, title, role, status, result, obsidian_note, created_at, finished_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """, (
                        task_id,
                        title or task_id,
                        role or "unassigned",
                        status,
                        result,
                        obsidian_note,
                        now_iso,
                        finished_at
                    ))
            conn.commit()



    def deduplicate_and_record_learning(self, agent_id: str, category: str, summary: str, detailed_note: str = None, similarity_threshold: float = 0.85, tenant_id: str = "", project_id: str = "") -> Dict[str, Any]:  # type: ignore[assignment]
        """
        Pillar 4: Semantic Memory Deduplication
        Prüft vor dem Speichern, ob eine inhaltlich identische Lektion bereits existiert.
        Aktualisiert bestehende Lektionen statt Duplikate anzuhäufen.
        """
        import re
        def _get_words(t):
            return set(re.findall(r'\w+', str(t).lower()))

        new_words = _get_words(summary)
        with self._get_conn() as conn:
            cur = conn.cursor()
            # Scope-Filter (F dieses Audits): vorher wurde mandanten- und
            # projektuebergreifend dedupliziert — eine neue Learning von A
            # wurde durch B unterdrueckt und ging samt Verlinkung verloren.
            cur.execute(
                "SELECT id, summary, obsidian_link FROM learnings "
                "WHERE agent_id = ? AND tenant_id = ? AND project_id = ? "
                "ORDER BY id DESC LIMIT 50",
                (str(agent_id or ""), str(tenant_id or ""), str(project_id or "")),
            )
            existing = cur.fetchall()
            for row in existing:
                ex_words = _get_words(row["summary"])
                if new_words and ex_words:
                    overlap = len(new_words & ex_words) / len(new_words | ex_words)
                    if overlap >= similarity_threshold:
                        # Duplikat gefunden -> Timestamp auffrischen und zurückgeben
                        conn.execute("UPDATE learnings SET created_at = CURRENT_TIMESTAMP WHERE id = ?", (row["id"],))
                        conn.commit()
                        return {
                            "status": "deduplicated",
                            "message": f"Aehnliche Lerneinheit (ID {row['id']}, Uebereinstimmung {overlap*100:.0f}%) existiert bereits.",
                            "learning_id": row["id"],
                            "existing_summary": row["summary"]
                        }

        # Kein Duplikat gefunden -> regulär speichern, Scope unverändert
        # durchreichen (sonst landete der Eintrag mit ''/'' in der Scope-Spalte).
        res = self.record_learning(
            agent_id, category, summary, detailed_note,
            tenant_id=tenant_id, project_id=project_id,
        )
        res["status"] = "created"
        return res

    def harvest_facts_and_preferences(self, text_corpus: str, agent_id: str = "orchestrator") -> Dict[str, Any]:
        """
        Pillar 4: Autonomes Fact-Harvesting & Memory Enrichment
        Extrahiert Fakten, Benutzerpräferenzen und Systemkonfigurationen
        aus Konversationen und aktualisiert user_profile und learnings automatisch.
        """
        import re
        extracted_facts = {}
        extracted_learnings = []

        # 1. Bekannte Schlüssel-Muster für Benutzer-Präferenzen
        patterns = [
            (r"(?:bevorzuge|nutze am liebsten|nutze bitte immer|standard[ -]?modell ist)\s+([a-zA-Z0-9_\-\./]+)", "preferred_model"),
            (r"(?:datenbank|db)[ -]modus\s+ist\s+([a-zA-Z0-9_\-]+)", "database_mode"),
            (r"(?:arbeite auf|betriebssystem ist|os ist)\s+([a-zA-Z0-9_\- ]+)", "os_environment"),
            (r"(?:stil|tonfall|kommunikation soll)\s+([a-zA-Z0-9_\- ,]+)\s+sein", "communication_style"),
            (r"(?:aktives projekt|fokus-projekt ist)\s+([a-zA-Z0-9_\- ]+)", "active_project")
        ]

        lower_text = text_corpus.lower()
        for pat, key in patterns:
            match = re.search(pat, lower_text)
            if match:
                val = match.group(1).strip()
                extracted_facts[key] = val
                self.set_user_fact(key, val)

        # 2. Extrahierte Beschlüsse als dedizierte Learnings erfassen
        decision_matches = re.findall(r"(?:beschluss|entscheidung|regel|architektur-entscheidung):\s*([^\n\.]+)", text_corpus, re.IGNORECASE)
        for dec in decision_matches:
            dec_clean = dec.strip()
            if len(dec_clean) > 10:
                rec = self.deduplicate_and_record_learning(
                    agent_id=agent_id,
                    category="System-Beschluss",
                    summary=f"Beschluss: {dec_clean[:80]}",
                    detailed_note=f"Automatisch extrahierter Beschluss aus Unterhaltung:\n{dec_clean}"
                )
                extracted_learnings.append(rec)

        return {
            "status": "success",
            "facts_updated": extracted_facts,
            "learnings_captured": len(extracted_learnings),
            "learnings": extracted_learnings
        }

    @staticmethod
    def _decode_checkpoint_state(entry: Dict[str, Any]) -> None:
        """F-046: state_json fail-closed dekodieren.

        Ein korruptes/unvollstaendiges ``state_json`` darf nicht still durch
        ``{}`` ersetzt werden — sonst kann der Aufrufer einen beschaedigten
        Checkpoint nicht von einem leeren State unterscheiden und ein Resume
        laeuft ins Leere. Bei Decode-Fehler: ``state=None``,
        ``checkpoint_error="corrupt_state_json"``, ``resume_blocked=True``.
        """
        try:
            entry["state"] = json.loads(entry.get("state_json") or "")
            entry["checkpoint_error"] = None
            entry["resume_blocked"] = False
        except (json.JSONDecodeError, TypeError, ValueError) as exc:
            entry["state"] = None
            entry["checkpoint_error"] = "corrupt_state_json"
            entry["resume_blocked"] = True
            logger.error(
                "[MemoryBridge] Checkpoint '%s' hat korruptes state_json (%s); Resume blockiert.",
                entry.get("checkpoint_id"), exc,
            )

    def save_workflow_checkpoint(self, checkpoint_id: str, workflow_id: str, agent_id: str, current_step: int, total_steps: int, state_data: dict, status: str = "running", pause_reason: str = None) -> bool:  # type: ignore[assignment]
        # F-046: Ein beschaedigter Checkpoint darf nicht ueber einen Resume
        # still mit leerem State ueberschrieben werden (fail-closed).
        if status == "resumed":
            existing = self.get_workflow_checkpoint(checkpoint_id)
            if existing and existing.get("resume_blocked"):
                logger.error(
                    "[MemoryBridge] Resume fuer Checkpoint '%s' blockiert: %s.",
                    checkpoint_id, existing.get("checkpoint_error"),
                )
                return False
        with self._get_conn() as conn:
            # J (dieses Audits): INSERT OR REPLACE löschte die Zeile und setzte
            # dadurch created_at (DEFAULT CURRENT_TIMESTAMP) bei jedem Save
            # zurück. Upsert erhält die ursprüngliche Erstellzeit.
            conn.execute("""
                INSERT INTO workflow_checkpoints
                    (checkpoint_id, workflow_id, agent_id, current_step, total_steps,
                     state_json, status, pause_reason, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                ON CONFLICT(checkpoint_id) DO UPDATE SET
                    workflow_id = excluded.workflow_id,
                    agent_id = excluded.agent_id,
                    current_step = excluded.current_step,
                    total_steps = excluded.total_steps,
                    state_json = excluded.state_json,
                    status = excluded.status,
                    pause_reason = excluded.pause_reason,
                    updated_at = CURRENT_TIMESTAMP
            """, (checkpoint_id, workflow_id, agent_id, current_step, total_steps, json.dumps(state_data, ensure_ascii=False), status, pause_reason))
            conn.commit()
            return True

    def get_workflow_checkpoint(self, checkpoint_id: str) -> Optional[dict]:
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM workflow_checkpoints WHERE checkpoint_id = ?", (checkpoint_id,))
            row = cur.fetchone()
            if not row:
                return None
            d = dict(row)
            self._decode_checkpoint_state(d)
            return d

    def list_workflow_checkpoints(self, status: str = None, limit: int = 50) -> list:  # type: ignore[assignment]
        with self._get_conn() as conn:
            cur = conn.cursor()
            if status:
                cur.execute("SELECT * FROM workflow_checkpoints WHERE status = ? ORDER BY updated_at DESC LIMIT ?", (status, limit))
            else:
                cur.execute("SELECT * FROM workflow_checkpoints ORDER BY updated_at DESC LIMIT ?", (limit,))
            rows = [dict(r) for r in cur.fetchall()]
            for r in rows:
                self._decode_checkpoint_state(r)
            return rows


# Singleton Bridge-Instanz und Modul-Export-Helper
memory_bridge = LocalMemoryBridge()

def save_workflow_checkpoint(checkpoint_id: str, workflow_id: str = '', agent_id: str = '', current_step: int = 0, total_steps: int = 0, state_data: dict = None, status: str = 'running', pause_reason: str = None) -> bool:  # type: ignore[assignment]
    if state_data is None:
        state_data = {}
    return memory_bridge.save_workflow_checkpoint(checkpoint_id, workflow_id, agent_id, current_step, total_steps, state_data, status, pause_reason)

def get_workflow_checkpoint(checkpoint_id: str):
    return memory_bridge.get_workflow_checkpoint(checkpoint_id)

def list_workflow_checkpoints(status: str = None, limit: int = 50):  # type: ignore[assignment]
    return memory_bridge.list_workflow_checkpoints(status, limit)
