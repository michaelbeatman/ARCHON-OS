# -*- coding: utf-8 -*-
"""
backend/role_budget_engine.py
=============================
Paperclip-inspired Hard Token & Euro Budget Governance + Complexity-Weighted
Subagent Budget Allocation + Autonomous CEO Hiring for Archon OS.

Capabilities:
1. Per-Role Daily & Monthly Token / EUR Budgets:
   - Enforces hard daily token and Euro limits per agent role in `core_dispatcher`.
   - Tracks daily consumption in SQLite WAL (`agentic_memory.db` -> `role_daily_budget_ledger`).
   - Auto-pauses roles (`status = 'paused_budget'`) when their daily hard cap is reached.
2. Complexity-Weighted Task Budget Splitting:
   - Splits a task's `token_budget` and `cost_limit_eur` (or `cost_limit_usd`) across
     subagents proportional to each subtask's complexity weight, reserving an
     orchestrator/synthesis buffer (15%).
3. Autonomous CEO Hiring (`allow_autonomous_hiring`):
   - Allows the CEO (`executive_decision_architect`) or Orchestrator to dynamically
     spawn and register temporary project specialists with dedicated token/EUR budgets
     and matching skills from `.agents/skills/`.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import logging
import os
import re
import sqlite3
import threading
import uuid
from contextlib import nullcontext
from typing import Any, ContextManager, Dict, List, Optional, Tuple

logger = logging.getLogger("archon.role_budget_engine")

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILES_FILE = os.path.join(WORKSPACE_DIR, "agent_profiles.json")
ORG_HIERARCHY_FILE = os.path.join(WORKSPACE_DIR, "config", "org_hierarchy.json")
USD_TO_EUR_RATE = 0.92

# D13-M1: globale Ceilings als einzige Wahrheit fuer Pydantic-Grenzen UND
# serverseitige Pruefung. Es gibt keinen legitimen Weg, darüber ein Budget zu
# "minten" — auch nicht ueber den Admin-Endpoint.
TASK_BUDGET_TOKEN_CEILING = 2_000_000
TASK_BUDGET_COST_CEILING_EUR = 1_000.0

try:
    from backend.db_paths import resolve_db
    BUDGET_DB_PATH = resolve_db("agentic_memory.db")
except Exception:
    BUDGET_DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")

# D08-M9: ausschliesslich fuer die einmalige Schema-Init (init_budget_tables).
# Alle Lese-/Schreibpfade (check/get_role_usage_today/reserve/settle/Hiring)
# verlassen sich auf SQLite WAL + busy_timeout (SSOT 5000 ms) bzw. BEGIN IMMEDIATE.
_BUDGET_LOCK = threading.RLock()

_AUTHORITY_CACHE: Dict[str, Any] = {"mtime": 0.0, "exec": frozenset(), "lead": frozenset(), "aliases": {}}


def load_authority_registry() -> Dict[str, Any]:
    """D14/D15/MED: EINZIGE SSOT für Autoritäts-Tier ist org_hierarchy.json.

    Frueher standen hier hart codierte String-Sets, die dem Organigramm
    widersprachen (z.B. `labor_law_hr_governance` Tier 3 im Chart, aber
    `executive` im Konsens). Delegation, Konsens-Gewichte und Budget-Tier
    lesen jetzt alle diese Datei. Fail-closed: ohne lesbares Chart gibt es
    keine Executive-/Lead-Rechte.
    """
    try:
        mtime = os.path.getmtime(ORG_HIERARCHY_FILE)
        if _AUTHORITY_CACHE["mtime"] != mtime:
            with open(ORG_HIERARCHY_FILE, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            nodes = data.get("nodes") or []
            exec_ids = frozenset(
                str(n.get("id") or "").strip().lower()
                for n in nodes if int(n.get("tier") or 3) == 1 and n.get("id")
            )
            lead_ids = frozenset(
                str(n.get("id") or "").strip().lower()
                for n in nodes if int(n.get("tier") or 3) == 2 and n.get("id")
            )
            aliases = {
                str(k).strip().lower(): str(v).strip().lower()
                for k, v in (data.get("aliases") or {}).items()
                if str(k or "").strip() and str(v or "").strip()
            }
            # Alias-Handles erben den Tier ihres kanonischen Ziels, damit
            # z.B. 'robert' im Boardroom nicht als Spezialist zaehlt.
            exec_ids = frozenset(set(exec_ids) | {a for a, t in aliases.items() if t in exec_ids})
            lead_ids = frozenset(set(lead_ids) | {a for a, t in aliases.items() if t in lead_ids})
            _AUTHORITY_CACHE.update({"mtime": mtime, "exec": exec_ids, "lead": lead_ids, "aliases": aliases})
    except Exception as exc:
        logger.error(
            "[RoleBudget] Autoritäts-SSOT %s nicht lesbar — fail-closed ohne Tier-Rechte: %s",
            ORG_HIERARCHY_FILE, exc,
        )
        return {"exec": frozenset(), "lead": frozenset(), "aliases": {}}
    return {
        "exec": _AUTHORITY_CACHE["exec"],
        "lead": _AUTHORITY_CACHE["lead"],
        "aliases": _AUTHORITY_CACHE["aliases"],
    }


def canonical_tool_name(raw: str) -> str:
    """D15/MED: zentrale Legacy-Tool-Normalisierung aus der SSOT.

    `agent_profiles.json`/`roles.json` sind bereits migriert; dieser Resolver
    funktioniert fuer verbleibende externe/legacy Payloads (z.B. HERMES).
    """
    value = str(raw or "").strip()
    try:
        with open(ORG_HIERARCHY_FILE, "r", encoding="utf-8") as fh:
            aliases = (json.load(fh).get("tool_aliases") or {})
    except Exception:
        aliases = {"FileSystem_MCP": "filesystem", "Calculator": "execute_code", "WebSearch": "web_search"}
    return str(aliases.get(value, value))


def canonical_agent_id(raw: str, known_ids: Optional[set] = None) -> str:
    """Zentrale Alias-Auflösung (SSOT org_hierarchy.json) für alle Pfade."""
    value = str(raw or "").strip()
    if not value:
        return ""
    if value in (known_ids or set()):
        return value
    aliases = load_authority_registry()["aliases"]
    mapped = aliases.get(value.lower()) or aliases.get(value.lower().replace("-", "_"))
    mapped = str(mapped or "").strip()
    if not mapped:
        return value
    if known_ids and mapped not in known_ids:
        logger.warning("[RoleBudget] Alias '%s' zeigt auf unbekanntes Profil '%s'.", value, mapped)
        return value
    return mapped


def authority_tier(agent_id: str) -> str:
    """ executive | lead | specialist — aus der einzigen Autoritäts-SSOT."""
    registry = load_authority_registry()
    aid = str(agent_id or "").strip().lower()
    canonical = registry["aliases"].get(aid, aid)
    if canonical in registry["exec"] or aid in registry["exec"]:
        return "executive"
    if canonical in registry["lead"] or aid in registry["lead"]:
        return "lead"
    return "specialist"


# Rueckwaerts-kompatible Modulebene-Symbole (consensus_gate importiert sie).
_REGISTRY = load_authority_registry()
EXECUTIVE_ROLE_IDS = frozenset(_REGISTRY["exec"])
LEAD_ROLE_IDS = frozenset(_REGISTRY["lead"])

COMPLEXITY_KEYWORDS_HIGH = (
    "architektur", "architecture", "security", "audit", "refactor", "steuer", "tax",
    "vertrag", "contract", "legal", "haftung", "dcf", "valuation", "finanzmodell",
    "migration", "compliance", "dsgvo", "gdpr", "ai-act", "code", "fullstack",
    "datenbank", "database", "penetration", "red-team", "baugb", "medtech", "fda",
)

COMPLEXITY_KEYWORDS_MEDIUM = (
    "analyse", "analysis", "recherche", "research", "strategie", "strategy",
    "konzept", "concept", "wettbewerb", "competitor", "seo", "kampagne", "campaign",
    "outreach", "funnel", "copywriting", "linkedin", "carousel", "skript", "script",
)


def _today_str() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d")


def _month_str() -> str:
    return datetime.datetime.now().strftime("%Y-%m")


class _ClosingBudgetConn(sqlite3.Connection):
    def __enter__(self):
        super().__enter__()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()


def _get_conn(db_path: Optional[str] = None) -> sqlite3.Connection:
    target = db_path or BUDGET_DB_PATH
    os.makedirs(os.path.dirname(target), exist_ok=True)
    conn = sqlite3.connect(target, timeout=15.0, factory=_ClosingBudgetConn)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    return conn


def _borrow_conn(conn: Optional[sqlite3.Connection], db_path: Optional[str]) -> ContextManager[sqlite3.Connection]:
    """Eine uebergebene Verbindung mitbenutzen (bleibt offen), sonst eine eigene oeffnen und schliessen."""
    return _get_conn(db_path) if conn is None else nullcontext(conn)


def budget_read_conn(db_path: Optional[str] = None) -> sqlite3.Connection:
    """Verbindung fuer Listen ueber viele Rollen: einmal oeffnen statt zweimal je Rolle."""
    init_budget_tables(db_path)
    return _get_conn(db_path)


_INITIALIZED_BUDGET_DBS: set = set()
_PROFILES_BUDGET_CACHE: Dict[str, Any] = {"path": "", "mtime": -1, "by_id": {}}


def _get_profile_budget_entry(aid: str) -> Optional[Dict[str, Any]]:
    if not os.path.exists(PROFILES_FILE):
        return None
    try:
        mtime = os.stat(PROFILES_FILE).st_mtime_ns
        if _PROFILES_BUDGET_CACHE["path"] != PROFILES_FILE or _PROFILES_BUDGET_CACHE["mtime"] != mtime:
            with open(PROFILES_FILE, "r", encoding="utf-8") as f:
                by_id = {p.get("id"): p for p in json.load(f) if isinstance(p, dict) and p.get("id")}
            _PROFILES_BUDGET_CACHE.update({"path": PROFILES_FILE, "mtime": mtime, "by_id": by_id})
        return _PROFILES_BUDGET_CACHE["by_id"].get(aid)
    except Exception as exc:
        logger.debug(f"[RoleBudget] Konnte agent_profiles.json nicht lesen: {exc}")
        return None


def init_budget_tables(db_path: Optional[str] = None) -> None:
    # Vorher wurde bei FAST JEDEM Aufruf (check/reserve/settle/usage) ein
    # executescript mit 5 CREATE TABLE + 2 CREATE INDEX ausgefuehrt — ein
    # Dispatch triggert das 5-8x und serialisiert alle Writer. Das Schema
    # aendert sich zur Laufzeit nicht, daher einmal pro DB-Pfad.
    target = db_path or BUDGET_DB_PATH
    if target in _INITIALIZED_BUDGET_DBS:
        return
    with _BUDGET_LOCK:
        if target in _INITIALIZED_BUDGET_DBS:
            return
        with _get_conn(db_path) as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS role_daily_budget_ledger (
                    agent_id TEXT NOT NULL,
                    usage_date TEXT NOT NULL,
                    tokens_used INTEGER NOT NULL DEFAULT 0,
                    cost_eur REAL NOT NULL DEFAULT 0.0,
                    cost_usd REAL NOT NULL DEFAULT 0.0,
                    dispatch_count INTEGER NOT NULL DEFAULT 0,
                    paused_at TEXT DEFAULT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (agent_id, usage_date)
                );

                CREATE TABLE IF NOT EXISTS role_budget_policies (
                    agent_id TEXT PRIMARY KEY,
                    daily_token_budget INTEGER NOT NULL DEFAULT 150000,
                    daily_cost_limit_eur REAL NOT NULL DEFAULT 1.50,
                    monthly_cost_limit_eur REAL NOT NULL DEFAULT 30.00,
                    hard_cap_enabled INTEGER NOT NULL DEFAULT 1,
                    auto_pause_on_exceed INTEGER NOT NULL DEFAULT 1,
                    status TEXT NOT NULL DEFAULT 'active',
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS task_budget_allocations (
                    task_id TEXT PRIMARY KEY,
                    parent_task_id TEXT DEFAULT NULL,
                    agent_id TEXT NOT NULL,
                    token_budget INTEGER NOT NULL DEFAULT 0,
                    tokens_used INTEGER NOT NULL DEFAULT 0,
                    cost_limit_eur REAL NOT NULL DEFAULT 0.0,
                    cost_used_eur REAL NOT NULL DEFAULT 0.0,
                    complexity_weight REAL NOT NULL DEFAULT 1.0,
                    budget_share_pct REAL NOT NULL DEFAULT 100.0,
                    allow_autonomous_hiring INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'active',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                -- Atomare Reservierungen für parallele DAG-Nodes: Reserve → Settle/Release.
                -- Ohne Reservierung passieren N Dispatches das Gate und buchen
                -- danach → hartes Cap wird überschritten.
                CREATE TABLE IF NOT EXISTS budget_reservations (
                    reservation_id TEXT PRIMARY KEY,
                    agent_id TEXT NOT NULL,
                    task_id TEXT,
                    node_id TEXT,
                    trajectory_id TEXT NOT NULL DEFAULT '',
                    tokens_reserved INTEGER NOT NULL DEFAULT 0,
                    cost_eur_reserved REAL NOT NULL DEFAULT 0.0,
                    status TEXT NOT NULL DEFAULT 'reserved',
                    created_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    settled_at TEXT
                );
                CREATE INDEX IF NOT EXISTS idx_budget_res_agent ON budget_reservations(agent_id, status);
                CREATE INDEX IF NOT EXISTS idx_budget_res_expiry ON budget_reservations(expires_at);

                -- B3 (Suite 02): Replay-/Dedup-Schutz fuer Direktbuchungen
                -- (record_budget_usage) — der Key ist caller-seitig stabil
                -- zu liefern (z. B. request_id des Webhooks).
                CREATE TABLE IF NOT EXISTS budget_idempotency (
                    idempotency_key TEXT PRIMARY KEY,
                    result_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS autonomous_hired_agents (
                    agent_id TEXT PRIMARY KEY,
                    parent_task_id TEXT NOT NULL,
                    subtask_id TEXT DEFAULT '',
                    person_name TEXT NOT NULL,
                    role_title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    skills_json TEXT NOT NULL DEFAULT '[]',
                    token_budget INTEGER NOT NULL DEFAULT 50000,
                    cost_limit_eur REAL NOT NULL DEFAULT 0.50,
                    status TEXT NOT NULL DEFAULT 'active',
                    hired_by TEXT NOT NULL DEFAULT 'executive_decision_architect',
                    created_at TEXT NOT NULL,
                    dissolved_at TEXT DEFAULT NULL
                );
                """
            )
            # Additive Migration: bestehende DBs ohne trajectory_id haben
            # historysche Reservierungen mit leerem Root (kein Replay noetig).
            cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(budget_reservations)").fetchall()}
            if "trajectory_id" not in cols:
                conn.execute(
                    "ALTER TABLE budget_reservations ADD COLUMN trajectory_id TEXT NOT NULL DEFAULT ''"
                )
            # V05: additive Migration des persistenten Rollenstatus.
            policy_cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(role_budget_policies)").fetchall()}
            if "status" not in policy_cols:
                conn.execute(
                    "ALTER TABLE role_budget_policies ADD COLUMN status TEXT NOT NULL DEFAULT 'active'"
                )
            if "project_path" not in cols:
                conn.execute(
                    "ALTER TABLE budget_reservations ADD COLUMN project_path TEXT NOT NULL DEFAULT ''"
                )
            from backend.project_budget import SCHEMA_SQL
            conn.executescript(SCHEMA_SQL)
            conn.commit()
            _INITIALIZED_BUDGET_DBS.add(target)


def get_default_role_budget(agent_id: str) -> Dict[str, Any]:
    aid = (agent_id or "default").strip().lower()
    tier = authority_tier(aid)
    if tier == "executive":
        return {
            "tier": "executive",
            "daily_token_budget": 500_000,
            "daily_cost_limit_eur": 5.00,
            "monthly_cost_limit_eur": 100.00,
            "hard_cap_enabled": True,
            "auto_pause_on_exceed": True,
        }
    if tier == "lead":
        return {
            "tier": "lead",
            "daily_token_budget": 250_000,
            "daily_cost_limit_eur": 2.50,
            "monthly_cost_limit_eur": 50.00,
            "hard_cap_enabled": True,
            "auto_pause_on_exceed": True,
        }
    return {
        "tier": "specialist",
        "daily_token_budget": 150_000,
        "daily_cost_limit_eur": 1.50,
        "monthly_cost_limit_eur": 30.00,
        "hard_cap_enabled": True,
        "auto_pause_on_exceed": True,
        "status": "active",
    }


def get_role_budget_policy(
    agent_id: str, db_path: Optional[str] = None, *, conn: Optional[sqlite3.Connection] = None
) -> Dict[str, Any]:
    init_budget_tables(db_path)
    aid = (agent_id or "default").strip()
    defaults = get_default_role_budget(aid)

    # 1. Check explicit DB policy override
    with _borrow_conn(conn, db_path) as db:
        row = db.execute(
            "SELECT * FROM role_budget_policies WHERE agent_id = ?",
            (aid,),
        ).fetchone()
        if row:
            return {
                "agent_id": aid,
                "tier": defaults["tier"],
                "daily_token_budget": int(row["daily_token_budget"]),
                "daily_cost_limit_eur": float(row["daily_cost_limit_eur"]),
                "monthly_cost_limit_eur": float(row["monthly_cost_limit_eur"]),
                "hard_cap_enabled": bool(row["hard_cap_enabled"]),
                "auto_pause_on_exceed": bool(row["auto_pause_on_exceed"]),
                "status": str(row["status"] or "active"),
            }

    # 2. Check agent_profiles.json fields if present (mtime-cached)
    prof = _get_profile_budget_entry(aid)
    if prof:
        return {
            "agent_id": aid,
            "tier": defaults["tier"],
            "daily_token_budget": int(prof.get("daily_token_budget") or defaults["daily_token_budget"]),
            "daily_cost_limit_eur": float(prof["daily_cost_limit_eur"] if prof.get("daily_cost_limit_eur") is not None else defaults["daily_cost_limit_eur"]),
            "monthly_cost_limit_eur": float(prof["monthly_cost_limit_eur"] if prof.get("monthly_cost_limit_eur") is not None else defaults["monthly_cost_limit_eur"]),
            "hard_cap_enabled": bool(prof.get("hard_cap_enabled", True)),
            "auto_pause_on_exceed": bool(prof.get("auto_pause_on_exceed", True)),
        }

    return {"agent_id": aid, **defaults}


def has_own_budget(agent_id: str, db_path: Optional[str] = None) -> bool:
    """True, wenn der Agent ein Profil oder eine eigene Budgetzeile hat."""
    aid = (agent_id or "").strip()
    if not aid:
        return False
    if _get_profile_budget_entry(aid):
        return True
    init_budget_tables(db_path)
    with _get_conn(db_path) as conn:
        return conn.execute(
            "SELECT 1 FROM role_budget_policies WHERE agent_id = ?", (aid,)
        ).fetchone() is not None


def set_role_budget_policy(
    agent_id: str,
    daily_token_budget: Optional[int] = None,
    daily_cost_limit_eur: Optional[float] = None,
    monthly_cost_limit_eur: Optional[float] = None,
    hard_cap_enabled: Optional[bool] = None,
    auto_pause_on_exceed: Optional[bool] = None,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    init_budget_tables(db_path)
    aid = (agent_id or "").strip()
    if not aid:
        raise ValueError("agent_id_required")

    current = get_role_budget_policy(aid, db_path=db_path)
    new_tok = max(1000, int(daily_token_budget)) if daily_token_budget is not None else current["daily_token_budget"]
    new_eur = max(0.01, float(daily_cost_limit_eur)) if daily_cost_limit_eur is not None else current["daily_cost_limit_eur"]
    new_month = max(0.10, float(monthly_cost_limit_eur)) if monthly_cost_limit_eur is not None else current["monthly_cost_limit_eur"]
    new_hard = bool(hard_cap_enabled) if hard_cap_enabled is not None else current["hard_cap_enabled"]
    # M05: kein stilles Cap-Opt-out ueber die API — nur mit Test-ENV-Flag.
    if not new_hard and os.environ.get("ARCHON_ALLOW_HARD_CAP_OFF", "").strip() != "1":
        new_hard = True
    new_pause = bool(auto_pause_on_exceed) if auto_pause_on_exceed is not None else current["auto_pause_on_exceed"]
    now_iso = datetime.datetime.now().isoformat()

    # D08-M9: kein globales Lock im Schreibpfad — die UPSERTs sind bereits
    # atomar und SQLite WAL + busy_timeout regeln die Contention.
    with _get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO role_budget_policies (
                agent_id, daily_token_budget, daily_cost_limit_eur,
                monthly_cost_limit_eur, hard_cap_enabled, auto_pause_on_exceed, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(agent_id) DO UPDATE SET
                daily_token_budget = excluded.daily_token_budget,
                daily_cost_limit_eur = excluded.daily_cost_limit_eur,
                monthly_cost_limit_eur = excluded.monthly_cost_limit_eur,
                hard_cap_enabled = excluded.hard_cap_enabled,
                auto_pause_on_exceed = excluded.auto_pause_on_exceed,
                updated_at = excluded.updated_at
            """,
            (aid, new_tok, new_eur, new_month, int(new_hard), int(new_pause), now_iso),
        )
        # Clear paused_at for today if budget was raised
        today = _today_str()
        conn.execute(
            """
            UPDATE role_daily_budget_ledger
            SET paused_at = NULL, updated_at = ?
            WHERE agent_id = ? AND usage_date = ? AND tokens_used < ? AND cost_eur < ?
            """,
            (now_iso, aid, today, new_tok, new_eur),
        )
        conn.commit()

    return get_role_budget_policy(aid, db_path=db_path)


# V05/M05: harte Caps sind default an. Abschalten NUR mit dokumentiertem
# Test-ENV-Flag (analog ARCHON_ALLOW_LOOP_DETECTION_OFF).
HARD_CAP_TEST_ENV = "ARCHON_ALLOW_HARD_CAP_OFF"


def _hard_caps_enforced(policy: Dict[str, Any]) -> bool:
    # Ohne Test-Flag ist ein (z. B. per DB manipuliertes) hard_cap_enabled=0
    # wirkungslos — die Caps bleiben hart. Nur mit explizitem Flag darf die
    # Testumgebung sie abschalten.
    if bool(policy.get("hard_cap_enabled", True)):
        return True
    return os.environ.get(HARD_CAP_TEST_ENV, "").strip() != "1"


def set_role_budget_status(
    agent_id: str, status: str, *, db_path: Optional[str] = None
) -> Dict[str, Any]:
    """V05: persistenten Rollenstatus setzen (paused_budget/active).

    Pausieren ist hart: `BudgetBank.check()`/`reserve()` verweigern danach
    jeden Dispatch. Freigabe erfolgt bewusst ueber einen zweiten, auditierbaren
    Aufruf (HITL), nie automatisch durch einen Lauf.
    """
    if status not in ("active", "paused_budget"):
        raise ValueError(f"unbekannter Rollen-Budgetstatus: {status}")
    init_budget_tables(db_path)
    aid = (agent_id or "").strip()
    if not aid:
        raise ValueError("agent_id_required")
    set_role_budget_policy(agent_id=aid, db_path=db_path)  # Policy-Zeile guarantee
    with _get_conn(db_path) as conn:
        conn.execute(
            "UPDATE role_budget_policies SET status = ?, updated_at = ? WHERE agent_id = ?",
            (status, datetime.datetime.now().isoformat(), aid),
        )
        conn.commit()
    logger.warning("[RoleBudget] Rollenstatus %s = %s (HITL-Freigabe erforderlich)", aid, status)
    return get_role_budget_policy(aid, db_path=db_path)


def get_role_usage_today(
    agent_id: str, db_path: Optional[str] = None, *, conn: Optional[sqlite3.Connection] = None
) -> Dict[str, Any]:
    init_budget_tables(db_path)
    aid = (agent_id or "default").strip()
    today = _today_str()
    month_prefix = _month_str()

    with _borrow_conn(conn, db_path) as db:
        row = db.execute(
            "SELECT * FROM role_daily_budget_ledger WHERE agent_id = ? AND usage_date = ?",
            (aid, today),
        ).fetchone()
        month_row = db.execute(
            "SELECT COALESCE(SUM(tokens_used), 0) AS m_tok, COALESCE(SUM(cost_eur), 0.0) AS m_eur "
            "FROM role_daily_budget_ledger WHERE agent_id = ? AND usage_date LIKE ?",
            (aid, f"{month_prefix}%"),
        ).fetchone()

    tokens_today = int(row["tokens_used"]) if row else 0
    cost_eur_today = round(float(row["cost_eur"]), 4) if row else 0.0
    dispatches_today = int(row["dispatch_count"]) if row else 0
    paused_at = row["paused_at"] if row else None

    policy = get_role_budget_policy(aid, db_path=db_path, conn=conn)
    tok_limit = max(1, policy["daily_token_budget"])
    eur_limit = max(0.0001, policy["daily_cost_limit_eur"])

    tok_pct = round(min(100.0, (tokens_today / tok_limit) * 100.0), 1)
    eur_pct = round(min(100.0, (cost_eur_today / eur_limit) * 100.0), 1)
    # F-010: das Monatslimit ist kein Anzeigewert mehr, sondern hart.
    month_eur = float(month_row["m_eur"]) if month_row else 0.0
    exceeded = (
        (tokens_today >= tok_limit)
        or (cost_eur_today >= eur_limit)
        or (month_eur >= float(policy["monthly_cost_limit_eur"]))
    )

    return {
        "agent_id": aid,
        "date": today,
        "tier": policy["tier"],
        "tokens_used_today": tokens_today,
        "daily_token_budget": policy["daily_token_budget"],
        "token_utilization_pct": tok_pct,
        "cost_eur_today": cost_eur_today,
        "daily_cost_limit_eur": policy["daily_cost_limit_eur"],
        "cost_utilization_pct": eur_pct,
        "tokens_used_month": int(month_row["m_tok"]) if month_row else tokens_today,
        "cost_eur_month": round(float(month_row["m_eur"]), 4) if month_row else cost_eur_today,
        "monthly_cost_limit_eur": policy["monthly_cost_limit_eur"],
        "dispatches_today": dispatches_today,
        "hard_cap_enabled": policy["hard_cap_enabled"],
        "is_exceeded": exceeded,
        "paused_at": paused_at,
        "budget_status": "paused_budget" if (
            str(policy.get("status") or "active") == "paused_budget"
            or (exceeded and policy["hard_cap_enabled"])
        ) else (
            "warning" if max(tok_pct, eur_pct) >= 80.0 else "ok"
        ),
    }


def check_budget_gate(
    agent_id: str,
    task_id: Optional[str] = None,
    estimated_tokens: int = 500,
    estimated_cost_eur: float = 0.001,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Pre-Flight Gate for `core_dispatcher`:
    Checks both the role's daily hard token/EUR budget AND any task-level budget allocation.
    """
    # Zentrale BudgetBank: eine einzige Entscheidungsstelle, die auch aktive
    # Reservierungen paralleler DAG-Nodes berücksichtigt (kein TOCTOU mehr).
    bank = BudgetBank(db_path=db_path) if db_path else budget_bank
    return bank.check(
        agent_id=agent_id,
        task_id=task_id,
        estimated_tokens=estimated_tokens,
        estimated_cost_eur=estimated_cost_eur,
    )


def record_budget_usage(
    agent_id: str,
    tokens_used: int,
    cost_usd: float = 0.0,
    cost_eur: Optional[float] = None,
    task_id: Optional[str] = None,
    db_path: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    project_task_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Duenner Alias auf ``BudgetBank.settle()``.

    Beide Gate-Funktionen gehen jetzt ueber die zentrale BudgetBank. Eine
    zweite, abweichende Ledger-Schreiblogik ausserhalb der Bank gab es frueher
    hier — genau das machte die Funktion tot und das Cap inkonsistent.
    """
    bank = BudgetBank(db_path=db_path) if db_path else budget_bank
    eur = max(0.0, float(cost_eur)) if cost_eur is not None else None
    return bank.settle(
        None,  # keine Reservierung -> Direktbuchung des echten Verbrauchs
        actual_tokens=tokens_used,
        actual_cost_usd=cost_usd,
        cost_eur=eur,
        agent_id=agent_id,
        task_id=task_id,
        idempotency_key=idempotency_key,
        project_task_id=project_task_id,
    )


# =========================================================================
# 2. COMPLEXITY-WEIGHTED SUBTASK BUDGET SPLITTING
# =========================================================================

def score_subtask_complexity(
    role_or_agent_id: str,
    mandate_text: str,
    explicit_complexity: Optional[str] = None,
) -> float:
    """
    Calculates a complexity weight (0.7 .. 2.0) for a subtask based on explicit
    complexity labels, specialist domain, and mandate keywords.
    """
    if explicit_complexity:
        low_c = str(explicit_complexity).strip().lower()
        if low_c in ("critical", "very_high", "sehr_hoch"):
            return 1.8
        if low_c in ("high", "hoch", "complex"):
            return 1.45
        if low_c in ("low", "niedrig", "simple"):
            return 0.8
        if low_c in ("medium", "mittel", "normal"):
            return 1.0

    combined = f"{role_or_agent_id} {mandate_text}".lower()
    high_hits = sum(1 for kw in COMPLEXITY_KEYWORDS_HIGH if kw in combined)
    med_hits = sum(1 for kw in COMPLEXITY_KEYWORDS_MEDIUM if kw in combined)

    weight = 1.0 + min(0.75, high_hits * 0.18) + min(0.25, med_hits * 0.08)
    if len(mandate_text or "") > 400:
        weight += 0.15
    elif len(mandate_text or "") < 80:
        weight -= 0.10

    return round(max(0.7, min(2.0, weight)), 2)


def _resolve_parent_budget(
    parent_task_id: str,
    trajectory_id: Optional[str] = None,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Elternbudget NUR aus Root-Intake/Trajectory — niemals neu erfinden."""
    try:
        if trajectory_id:
            from backend.trajectory_budget import get_trajectory
            row = get_trajectory(trajectory_id, db_path=db_path) if db_path else get_trajectory(trajectory_id)
            if row and int(row.get("max_tokens") or 0) > 0:
                return {"token_budget": int(row["max_tokens"]), "cost_limit_eur": None,
                        "source": "trajectory_budgets"}
    except Exception:
        pass
    try:
        with _get_conn(db_path) as conn:
            row = conn.execute(
                "SELECT token_budget, cost_limit_eur FROM task_budget_allocations WHERE task_id = ?",
                (parent_task_id,),
            ).fetchone()
            if row and int(row["token_budget"] or 0) > 0:
                return {"token_budget": int(row["token_budget"]),
                        "cost_limit_eur": float(row["cost_limit_eur"] or 0.0) or None,
                        "source": "task_budget_allocations"}
    except Exception:
        pass
    return {}


def _no_parent_budget_result(parent_task_id: str) -> Dict[str, Any]:
    result = {
        "status": "blocked", "block_kind": "no_parent_budget",
        "failure_reason": "NO_PARENT_BUDGET", "parent_task_id": parent_task_id,
        "reason": "Kein Elternbudget vorhanden — Budget-Minting pro Hop ist untersagt.",
        "total_token_budget": 0, "total_cost_limit_eur": 0.0,
        "orchestrator_reserve_tokens": 0, "orchestrator_reserve_eur": 0.0,
        "allocations": [],
    }
    try:
        from backend.trajectory_budget import _audit
        _audit(str(parent_task_id), "NO_PARENT_BUDGET — Subagent-Allokation blockiert", str(parent_task_id))
    except Exception:
        pass
    return result


def _budget_ceiling_block(parent_task_id: str, reason: str) -> Dict[str, Any]:
    try:
        from backend.trajectory_budget import _audit
        _audit(str(parent_task_id), f"BUDGET_CEILING_EXCEEDED: {reason}", str(parent_task_id))
    except Exception:
        pass
    return {
        "status": "blocked", "block_kind": "budget_ceiling_exceeded",
        "failure_reason": "BUDGET_CEILING_EXCEEDED", "parent_task_id": parent_task_id,
        "reason": reason, "total_token_budget": 0, "total_cost_limit_eur": 0.0,
        "orchestrator_reserve_tokens": 0, "orchestrator_reserve_eur": 0.0,
        "allocations": [],
    }


def _hiring_not_configured_result(
    agent_id: str, parent_task_id: str, reason: str
) -> Dict[str, Any]:
    """D15-H7: Hiring ohne registriertes/ausfuehrbares Profil.

    Kein Budget, kein Profil, kein Dispatch. Status/Reason sind explizit und
    werden auditiert — nicht nur als internes `blocked` verschluckt.
    """
    try:
        from backend.trajectory_budget import _audit

        _audit(str(parent_task_id), f"HIRING_NOT_CONFIGURED: {reason}", str(parent_task_id))
    except Exception:
        pass
    return {
        "agent_id": agent_id,
        "person_name": "",
        "name": "",
        "role": "",
        "category": "",
        "skills": [],
        "model": "",
        "system_prompt": "",
        "token_budget": 0,
        "cost_limit_eur": 0.0,
        "parent_task_id": parent_task_id,
        "subtask_id": "",
        "hired_by": "executive_decision_architect",
        "ephemeral": True,
        "status": "not_configured",
        "error_code": "COMPLIANCE_BLOCKED",
        "block_kind": "hiring_not_configured",
        "failure_reason": "HIRING_NOT_CONFIGURED",
        "reason": reason,
        "hired_specialist": None,
        "subtasks": [],
        "allocations": [],
        "created_at": "",
    }


def _finalize_bank_trajectory_tokens(
    reservation_row: Any,
    actual_tokens: int,
    outcome: str,
    reason: str,
) -> Optional[Dict[str, Any]]:
    """D13-M3: BudgetBank-Settle/Release schliesst die Trajectory-Reservierung ab.

    `core_dispatcher.py` (gehoert einem anderen Agenten) ruft settle/release
    bereits im Erfolgs- bzw. finally-Pfad auf; der Abschluss der Trajectory-
    Reservierung haengt hier — damit gibt es keinen dead code und keine
    fremde Datei muss angefasst werden.
    """
    traj = str(reservation_row["trajectory_id"] or "").strip() if reservation_row else ""
    if not traj:
        return None
    try:
        from backend.trajectory_budget import finalize_tokens
        source_key = f"{str(reservation_row['agent_id'] or '').strip()}:{int(reservation_row['tokens_reserved'] or 0)}"
        return finalize_tokens(
            traj, source_key=source_key, actual_tokens=int(actual_tokens or 0),
            outcome=outcome, reason=reason,
        )
    except Exception as exc:
        # Kein stilles Verlieren: der Audit-Pfad in finalize_tokens ist
        # bereits gefail-closed; hier nur sichtbar machen.
        logger.error("[BudgetBank] Trajectory-Token-Abschluss fehlgeschlagen: %s", exc)
        return None


def allocate_task_budget_to_subagents(
    parent_task_id: str,
    total_token_budget: int,
    subtasks: List[Dict[str, Any]],
    total_cost_limit_eur: Optional[float] = None,
    orchestrator_reserve_pct: float = 0.15,
    db_path: Optional[str] = None,
    trajectory_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Splits a parent task's token & EUR budget across its subagents weighted by
    task complexity. Reserves `orchestrator_reserve_pct` (default 15%) for the
    Orchestrator triage & Lisa synthesis loop.

    D13/HIGH: fehlendes Elternbudget ist `blocked/NO_PARENT_BUDGET`, kein
    Fallback-Minting. Nur der Root-Intake darf ein Budget setzen.
    """
    init_budget_tables(db_path)
    tot_tokens = max(0, int(total_token_budget or 0))
    tot_eur_given = float(total_cost_limit_eur or 0.0)
    if tot_tokens <= 0:
        parent = _resolve_parent_budget(parent_task_id, trajectory_id, db_path)
        if not parent:
            return _no_parent_budget_result(parent_task_id)
        tot_tokens = int(parent["token_budget"])
        if tot_eur_given <= 0 and parent.get("cost_limit_eur"):
            tot_eur_given = float(parent["cost_limit_eur"])

    if tot_eur_given <= 0:
        # EUR-Wert ist eine Umrechnung des BESTEHENDEN Root-Budgets, kein neues
        # Budget: 1.25 EUR pro 100k Tokens (blended).
        tot_eur = round((tot_tokens / 100_000.0) * 1.25, 2)
    else:
        tot_eur = round(tot_eur_given, 2)

    # D13-M1: harte Obergrenze — auch direkte Python-Aufrufer duerfen das
    # Budget nicht ueber den globalen Ceiling anheben.
    if tot_tokens > TASK_BUDGET_TOKEN_CEILING:
        return _budget_ceiling_block(
            parent_task_id,
            f"token_budget={tot_tokens} > ceiling={TASK_BUDGET_TOKEN_CEILING}",
        )
    if tot_eur > TASK_BUDGET_COST_CEILING_EUR:
        return _budget_ceiling_block(
            parent_task_id,
            f"cost_limit_eur={tot_eur} > ceiling={TASK_BUDGET_COST_CEILING_EUR}",
        )

    if not subtasks:
        now_iso = datetime.datetime.now().isoformat()
        # D08-M9: atomarer UPSERT, kein globales Lock noetig.
        with _get_conn(db_path) as conn:
            conn.execute(
                """
                INSERT INTO task_budget_allocations (
                    task_id, parent_task_id, agent_id, token_budget, cost_limit_eur,
                    complexity_weight, budget_share_pct, status, created_at, updated_at
                )
                VALUES (?, NULL, ?, ?, ?, 1.0, 100.0, 'active', ?, ?)
                ON CONFLICT(task_id) DO UPDATE SET
                    token_budget = excluded.token_budget,
                    cost_limit_eur = excluded.cost_limit_eur,
                    updated_at = excluded.updated_at
                """,
                (parent_task_id, "default", tot_tokens, tot_eur, now_iso, now_iso),
            )
            conn.commit()
        return {
            "parent_task_id": parent_task_id,
            "total_token_budget": tot_tokens,
            "total_cost_limit_eur": tot_eur,
            "orchestrator_reserve_tokens": tot_tokens,
            "orchestrator_reserve_eur": tot_eur,
            "allocations": [
                {
                    "task_id": parent_task_id,
                    "agent_id": "default",
                    "token_budget": tot_tokens,
                    "cost_limit_eur": tot_eur,
                    "budget_share_pct": 100.0,
                }
            ],
        }

    reserve_pct = max(0.0, min(0.40, float(orchestrator_reserve_pct)))
    orch_tokens = int(round(tot_tokens * reserve_pct))
    orch_eur = round(tot_eur * reserve_pct, 4)

    pool_tokens = max(1000, tot_tokens - orch_tokens)
    pool_eur = max(0.01, tot_eur - orch_eur)

    weights: List[float] = []
    for sub in subtasks:
        w = sub.get("complexity_weight")
        if isinstance(w, (int, float)) and w > 0:
            # M01: explizite Gewichte muessen in die dokumentierte Spanne 0.7–2.0;
            # ein Wert wie 1000 wuerde den 85%-Pool absorbieren.
            weights.append(max(0.7, min(2.0, float(w))))
        else:
            weights.append(
                score_subtask_complexity(
                    role_or_agent_id=str(sub.get("agent_id") or sub.get("role") or ""),
                    mandate_text=str(sub.get("mandate") or sub.get("body") or sub.get("title") or ""),
                    explicit_complexity=sub.get("complexity"),
                )
            )

    weight_sum = sum(weights) or 1.0
    n_sub = len(subtasks)
    # N02-F04: das 2000er-Minimum darf nie groesser sein als der anteilige
    # verfuegbare Pool. Bei vielen Kindern sonst mintet die Splittung Budget.
    floor_tokens = min(2000, pool_tokens // n_sub) if n_sub else 0
    floor_eur = min(0.01, round(pool_eur / n_sub, 4)) if n_sub else 0.0
    now_iso = datetime.datetime.now().isoformat()
    allocations: List[Dict[str, Any]] = []
    planned: List[Dict[str, Any]] = []
    used_tokens = 0
    used_eur = 0.0

    for idx, (sub, w) in enumerate(zip(subtasks, weights)):
        share = w / weight_sum
        # Der letzte Slot bekommt den Rundungsrest; keiner darf den
        # verbleibenden Pool (inkl. aller nachfolgenden Minima) uebersteigen.
        remaining_children = n_sub - idx - 1
        tok_ceiling = pool_tokens - used_tokens - remaining_children * floor_tokens
        eur_ceiling = round(pool_eur - used_eur - remaining_children * floor_eur, 4)
        sub_tok = max(0, min(max(floor_tokens, int(round(pool_tokens * share))), tok_ceiling))
        sub_eur = max(0.0, min(max(floor_eur, round(pool_eur * share, 4)), eur_ceiling))
        used_tokens += sub_tok
        used_eur = round(used_eur + sub_eur, 4)
        share_pct = round(share * (1.0 - reserve_pct) * 100.0, 1)
        sub_id = str(sub.get("id") or sub.get("task_id") or f"{parent_task_id}-sub{idx+1}")
        sub_agent = str(sub.get("agent_id") or sub.get("assignee") or "default")
        planned.append({
            "sub": sub, "sub_id": sub_id, "sub_agent": sub_agent,
            "sub_tok": sub_tok, "sub_eur": sub_eur, "share_pct": share_pct, "w": w,
        })
        allocations.append({
            "subtask_id": sub_id,
            "agent_id": sub_agent,
            "role": sub.get("role") or sub_agent,
            "complexity_weight": w,
            "budget_share_pct": share_pct,
            "token_budget": sub_tok,
            "cost_limit_eur": round(sub_eur, 2),
        })

    # Harte Invariante: Orchestrator-Reserve + alle Kindbudgets duerfen das
    # Elternbudget NIE ueberschreiten — auch nicht durch Rundung/Pool-Minima.
    child_tokens = sum(int(row["sub_tok"]) for row in planned)
    child_eur = round(sum(float(row["sub_eur"]) for row in planned), 4)
    if (
        child_tokens + orch_tokens > tot_tokens
        or child_eur + orch_eur > tot_eur + 1e-4
    ):
        return _budget_ceiling_block(parent_task_id, "ALLOCATION_POOL_OVERFLOW")

    # D08-M9: alle Buchungen laufen in EINER Transaktion; das globale Lock
    # wurde auf die Schema-Init reduziert (siehe init_budget_tables).
    with _get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO task_budget_allocations (
                task_id, parent_task_id, agent_id, token_budget, cost_limit_eur,
                complexity_weight, budget_share_pct, status, created_at, updated_at
            )
            VALUES (?, NULL, 'orchestrator', ?, ?, 1.0, ?, 'active', ?, ?)
            ON CONFLICT(task_id) DO UPDATE SET
                token_budget = excluded.token_budget,
                cost_limit_eur = excluded.cost_limit_eur,
                updated_at = excluded.updated_at
            """,
            (parent_task_id, tot_tokens, tot_eur, round(reserve_pct * 100.0, 1), now_iso, now_iso),
        )
        for row in planned:
            sub, sub_tok, sub_eur = row["sub"], row["sub_tok"], row["sub_eur"]
            sub["token_budget"] = sub_tok
            sub["estimated_tokens"] = sub_tok
            sub["cost_limit_eur"] = round(sub_eur, 2)
            sub["estimated_cost_eur"] = round(sub_eur, 2)
            sub["cost_limit_usd"] = round(sub_eur / USD_TO_EUR_RATE, 2)
            sub["complexity_weight"] = row["w"]
            sub["budget_share_pct"] = row["share_pct"]
            conn.execute(
                """
                INSERT INTO task_budget_allocations (
                    task_id, parent_task_id, agent_id, token_budget, cost_limit_eur,
                    complexity_weight, budget_share_pct, status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
                ON CONFLICT(task_id) DO UPDATE SET
                    parent_task_id = excluded.parent_task_id,
                    agent_id = excluded.agent_id,
                    token_budget = excluded.token_budget,
                    cost_limit_eur = excluded.cost_limit_eur,
                    complexity_weight = excluded.complexity_weight,
                    budget_share_pct = excluded.budget_share_pct,
                    updated_at = excluded.updated_at
                """,
                (row["sub_id"], parent_task_id, row["sub_agent"], sub_tok, sub_eur,
                 row["w"], row["share_pct"], now_iso, now_iso),
            )
        conn.commit()

    return {
        "parent_task_id": parent_task_id,
        "total_token_budget": tot_tokens,
        "total_cost_limit_eur": tot_eur,
        "orchestrator_reserve_tokens": orch_tokens,
        "orchestrator_reserve_eur": round(orch_eur, 2),
        "allocations": allocations,
    }


# =========================================================================
# 3. AUTONOMOUS CEO HIRING (DYNAMIC SPECIALIST RECRUITMENT FOR TASKS)
# =========================================================================

def _discover_matching_skills(text: str, max_skills: int = 8) -> List[str]:
    """Matches installed skills in `.agents/skills/` to a task description."""
    skills_dir = os.path.join(WORKSPACE_DIR, ".agents", "skills")
    low = (text or "").lower()
    matched: List[str] = []

    keyword_skill_map = [
        (("linkedin", "social", "hook", "post", "feed", "ghostwrit"), ["li-post", "li-human", "li-carousel", "li-comment", "li-plan", "anti-ai-slop"]),
        (("outreach", "dm", "akquise", "lead", "inbox"), ["li-dm", "li-inbox", "li-profile", "li-reply"]),
        (("seo", "geo", "keyword", "ranking", "schema"), ["seo", "seo-audit", "seo-geo", "seo-schema", "seo-content"]),
        (("video", "short", "tiktok", "youtube", "reel", "clip"), ["kinocut", "kinocut-repurpose", "li-repurpose"]),
        (("n8n", "webhook", "workflow", "automat"), ["n8n-automation-mesh", "agent-skills-hub"]),
        (("patent", "ip", "prior art", "marke"), ["patsnap-search"]),
        (("steuer", "ust", "mwst", "buchhaltung", "finanz"), ["auto-calculate-vat-split"]),
        (("browser", "scrape", "web", "formular"), ["agent-browser-navigator", "frontend-reverse-engineer"]),
        (("code", "python", "refactor", "test", "review"), ["simplify-code", "sdlc-review", "claude-code"]),
    ]

    for kws, skill_ids in keyword_skill_map:
        if any(k in low for k in kws):
            for sid in skill_ids:
                if sid not in matched:
                    matched.append(sid)

    if os.path.isdir(skills_dir):
        try:
            for entry in os.listdir(skills_dir):
                if len(matched) >= max_skills:
                    break
                if entry in matched:
                    continue
                tokens = [t for t in re.split(r"[-_]+", entry.lower()) if len(t) >= 4]
                if any(t in low for t in tokens):
                    matched.append(entry)
        except Exception as _exc:
            logger.debug("[role_budget_engine] Ignorierte Ausnahme (Z.713): %s", _exc)

    if "anti-ai-slop" not in matched:
        matched.append("anti-ai-slop")
    return matched[:max_skills]


def ceo_autonomous_hire_specialist(
    parent_task_id: str,
    role_title: str,
    mandate: str,
    person_name: Optional[str] = None,
    category: str = "1. Strategy, Leadership & Life Architecture",
    token_budget: int = 45_000,
    cost_limit_eur: float = 0.55,
    subtask_id: str = "",
    model: str = "deepseek/deepseek-chat",
    register_in_profiles_json: bool = False,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Spawns a temporary specialist agent hired by the CEO (`executive_decision_architect`)
    for a specific task, complete with tailored skills, system prompt, and hard token/EUR budget.

    D15-H7: ohne Registrierung in der Rollen-/Compliance-SSOT ist das Profil
    nicht ausfuehrbar (Dispatcher-Default-Deny). Dann wird VOR jeder
    Tabellen-/Policy-Buchung fail-closed abgebrochen.
    """
    clean_role = (role_title or "Project Task-Force Specialist").strip()
    slug = re.sub(r"[^a-z0-9]+", "_", clean_role.lower()).strip("_")[:24] or "specialist"
    short_hash = hashlib.sha256(f"{parent_task_id}:{clean_role}:{uuid.uuid4().hex[:6]}".encode()).hexdigest()[:6]
    agent_id = f"hired_{slug}_{short_hash}"

    # Fail-closed VOR init_budget_tables / INSERT / set_role_budget_policy.
    if not register_in_profiles_json:
        reason = (
            "hired profile is not registered in agent_profiles.json / "
            "EU-AI-Act-Inventar (register_in_profiles_json=False) — "
            "Dispatcher-Default-Deny; kein ausfuehrbares Profil"
        )
        logger.error("[Budget] CEO-Hiring verweigert (not_configured): %s", reason)
        return _hiring_not_configured_result(agent_id, parent_task_id, reason)

    init_budget_tables(db_path)

    first_names = ["Dr. Lukas", "Maya", "Jonas", "Elena", "Rafael", "Nora", "Leonard", "Viktor"]
    last_names = ["Vance", "Berg", "Keller", "Lindqvist", "Sterling", "Moreau", "Falk", "Novak"]
    h_idx = int(short_hash, 16)
    p_name = (person_name or f"{first_names[h_idx % len(first_names)]} {last_names[(h_idx // 8) % len(last_names)]}").strip()

    skills = _discover_matching_skills(f"{clean_role} {mandate}")
    now_iso = datetime.datetime.now().isoformat()

    sys_prompt = (
        f"# {p_name} — {clean_role} (`@{agent_id}`)\n"
        f"**Rekrutiert durch:** Robert (CEO — Autonomous Hiring) | **Projekt-Task:** `{parent_task_id}`\n"
        f"**Token-Budget:** {token_budget:,} Tokens | **Kosten-Limit:** {cost_limit_eur:.2f} €\n\n"
        f"Du wurdest als spezialisierter Ad-hoc-Experte für folgendes Mandat eingestellt:\n"
        f"{mandate}\n\n"
        f"Arbeite präzise, faktenbasiert, ohne KI-Floskeln und liefere ein direkt verwertbares Ergebnis."
    )

    # D08-M9: Fail-closed (register_in_profiles_json) steht VOR jeder Buchung;
    # das globale Lock wurde auf die Schema-Init reduziert.
    with _get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO autonomous_hired_agents (
                agent_id, parent_task_id, subtask_id, person_name, role_title,
                category, skills_json, token_budget, cost_limit_eur, status,
                hired_by, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'executive_decision_architect', ?)
            """,
            (
                agent_id,
                parent_task_id,
                subtask_id,
                p_name,
                clean_role,
                category,
                json.dumps(skills, ensure_ascii=False),
                int(token_budget),
                float(cost_limit_eur),
                now_iso,
            ),
        )
        conn.commit()

    set_role_budget_policy(
        agent_id=agent_id,
        daily_token_budget=int(token_budget),
        daily_cost_limit_eur=float(cost_limit_eur),
        monthly_cost_limit_eur=float(cost_limit_eur) * 5.0,
        hard_cap_enabled=True,
        auto_pause_on_exceed=True,
        db_path=db_path,
    )

    return {
        "agent_id": agent_id,
        "person_name": p_name,
        "name": clean_role,
        "role": clean_role,
        "category": category,
        "skills": skills,
        "model": model,
        "system_prompt": sys_prompt,
        "token_budget": int(token_budget),
        "cost_limit_eur": round(float(cost_limit_eur), 2),
        "parent_task_id": parent_task_id,
        "subtask_id": subtask_id,
        "hired_by": "executive_decision_architect",
        "ephemeral": True,
        "status": "active",
        "created_at": now_iso,
    }


def revoke_autonomous_hire(
    agent_id: str,
    parent_task_id: str = "",
    db_path: Optional[str] = None,
) -> bool:
    """D13-M1: transaktionaler Rollback eines temporären Hire-Profils.

    Markiert den Eintrag `revoked` und setzt die Tages-/Monatspolicies auf 0,
    damit kein verwaistes `hired_*`-Profil mit aktivem Budget zurueckbleibt.
    """
    aid = str(agent_id or "").strip()
    if not aid:
        return False
    init_budget_tables(db_path)
    # D08-M9: atomares UPDATE + Policy-Reset (UPSERT); kein globales Lock.
    with _get_conn(db_path) as conn:
        now_iso = datetime.datetime.now().isoformat()
        if parent_task_id:
            cur = conn.execute(
                "UPDATE autonomous_hired_agents SET status = 'revoked', dissolved_at = ? "
                "WHERE agent_id = ? AND parent_task_id = ?",
                (now_iso, aid, parent_task_id),
            )
        else:
            cur = conn.execute(
                "UPDATE autonomous_hired_agents SET status = 'revoked', dissolved_at = ? "
                "WHERE agent_id = ?",
                (now_iso, aid),
            )
        conn.commit()
        if not int(cur.rowcount or 0):
            return False
    set_role_budget_policy(
        agent_id=aid,
        daily_token_budget=0,
        daily_cost_limit_eur=0.0,
        monthly_cost_limit_eur=0.0,
        hard_cap_enabled=True,
        auto_pause_on_exceed=True,
        db_path=db_path,
    )
    return True


def plan_and_decompose_task_with_budgets(
    parent_task_id: str,
    title: str,
    body: str,
    total_token_budget: Optional[int] = None,
    total_cost_limit_eur: Optional[float] = None,
    allow_autonomous_hiring: bool = False,
    db_path: Optional[str] = None,
    trajectory_id: Optional[str] = None,
    register_in_profiles_json: bool = False,
) -> Dict[str, Any]:
    """
    Analyzes a task, selects the optimal 2-3 existing roster specialists,
    optionally hires an ad-hoc specialist via CEO Autonomous Hiring if
    `allow_autonomous_hiring` is enabled, and splits the task's token/EUR
    budget across all subtasks by complexity.
    """
    init_budget_tables(db_path)
    text_low = f"{title} {body}".lower()

    nominated: List[Dict[str, Any]] = []

    # Domain routing rules to select best roster agents
    routing_rules = [
        (("linkedin", "social media", "hook", "carousel", "post", "thought leadership"), "linkedin_social_media_specialist", "LinkedIn & Social Media Growth Specialist", "Erstelle den LinkedIn-/Social-Media-Content nach voice.md mit Hook-Varianten und Human-Score-Prüfung."),
        (("ghostwrit", "story", "essay", "newsletter"), "storyteller_ghostwriter", "Executive Ghostwriter", "Verfasse den redaktionellen Haupttext mit starker Story-Struktur und Zahlenbelegen."),
        (("repurpos", "short", "tiktok", "youtube", "multi-channel"), "content_repurposing_specialist", "Multi-Channel Repurposing Strategist", "Adaptiere den Kerninhalt für Kurzvideo-, Thread- und Multi-Channel-Formate."),
        (("seo", "keyword", "geo", "ranking", "suchmaschine"), "seo_geo_specialist", "Technical SEO & GEO Lead", "Optimiere Struktur, Entitäten, Schema.org und Suchintention."),
        (("wettbewerb", "competitor", "markt", "radar", "recherche", "studie"), "research_scout", "Primary Market & Intelligence Scout", "Führe eine belastbare Quellen-, Markt- und Wettbewerbsanalyse mit Primärzitaten durch."),
        (("code", "python", "api", "frontend", "backend", "bug", "feature", "ui"), "senior_fullstack_engineer", "Staff Fullstack Software Engineer", "Implementiere und verifiziere die technische Lösung sauber im Code."),
        (("architektur", "system", "docker", "n8n", "orchestr"), "system_architect_orchestrator", "Chief Distributed Systems Architect", "Entwirf die System- und Schnittstellenarchitektur sowie die Governance-Grenzen."),
        (("vertrag", "recht", "agb", "haftung", "jurist"), "commercial_jurist_contracts", "Commercial Contracts Counsel", "Prüfe die vertraglichen und haftungsrechtlichen Rahmenbedingungen."),
        (("steuer", "holding", "ust", "finanz", "budget", "dcf", "kalkulation"), "finance_lead", "VP of Finance & Treasury", "Erstelle die kaufmännische Kalkulation, Budget- und Wirtschaftlichkeitsprüfung."),
        (("immobilie", "bau", "baugb", "kfw", "objekt"), "construction_project_manager", "Senior Construction & Delivery Director", "Bewerte Bau-, Genehmigungs- und Projektentwicklungsaspekte."),
    ]

    for kws, aid, role_label, default_mandate in routing_rules:
        if any(k in text_low for k in kws) and len(nominated) < 3:
            nominated.append({
                "agent_id": aid,
                "role": role_label,
                "mandate": f"{default_mandate}\n\nKontext: {title}\n{body}".strip(),
            })

    if not nominated:
        nominated.append({
            "agent_id": "research_scout",
            "role": "Primary Market & Intelligence Scout",
            "mandate": f"Recherchiere Fakten, Grundlagen und Lösungsoptionen für: {title}\n{body}".strip(),
        })
        nominated.append({
            "agent_id": "executive_decision_architect",
            "role": "CEO — Chief Executive Officer",
            "mandate": f"Erstelle die strategische Entscheidungsvorlage und Maßnahmenmatrix für: {title}".strip(),
        })

    hired_specialist: Optional[Dict[str, Any]] = None
    custom_role_title = ""
    custom_mandate = ""
    placeholder_id = ""

    # D15-H7: kein registriertes Profil -> kein ausfuehrbarer Agent. Der
    # Platzhalter darf deshalb gar nicht erst alloziert werden (kein
    # `hired_*`-Budget ohne Dispatch-Möglichkeit = Rollen-Theater mit Kosten).
    if allow_autonomous_hiring and not register_in_profiles_json:
        reason = (
            "autonomes Hiring ist nicht konfiguriert: kein registriertes "
            "agent_profiles.json-/Inventar-Profil -> Dispatcher-Default-Deny; "
            "es darf kein Budget gebucht werden"
        )
        logger.error("[Budget] %s", reason)
        return _hiring_not_configured_result("", parent_task_id, reason)

    if allow_autonomous_hiring:
        custom_role_title = f"Ad-hoc Task-Force Specialist: {title[:42]}"
        custom_mandate = (
            f"Spezialmandat (CEO Autonomous Hiring) für Aufgabe '{title}':\n"
            f"Bearbeite die spezifischen Fach- und Qualitätsanforderungen von '{body or title}' "
            f"und liefere ein direkt umsetzbares Spezial-Artefakt für die Endsynthese."
        )
        # Der spaetere Hire bekommt seinen exakten, bereits allokierten Anteil.
        # Bis dahin steht nur ein Platzhalter in der Allokation — es gibt
        # damit KEIN `hired_*`-Profil ohne Elternbudget.
        placeholder_id = "hired_placeholder_" + hashlib.sha256(
            f"{parent_task_id}:{title}".encode("utf-8")
        ).hexdigest()[:8]
        nominated.append({
            "id": placeholder_id,
            "agent_id": placeholder_id,
            "role": custom_role_title,
            "mandate": custom_mandate,
            "complexity": "high",
            "is_autonomously_hired": True,
        })

    eff_tokens = int(total_token_budget) if (total_token_budget and total_token_budget > 0) else 0
    budget_plan = allocate_task_budget_to_subagents(
        parent_task_id=parent_task_id,
        total_token_budget=eff_tokens,
        subtasks=nominated,
        total_cost_limit_eur=total_cost_limit_eur,
        db_path=db_path,
        trajectory_id=trajectory_id,
    )
    if str(budget_plan.get("status") or "") == "blocked":
        # Kein Hiring, kein Profil, keine Policy — transaktional sauber.
        return {
            "status": "blocked",
            "block_kind": budget_plan.get("block_kind") or "no_parent_budget",
            "failure_reason": budget_plan.get("failure_reason") or "NO_PARENT_BUDGET",
            "parent_task_id": parent_task_id,
            "subtasks": [], "hired_specialist": None, "budget_plan": budget_plan,
        }

    # Erst NACH erfolgreicher Parent-Allokation wird der temporäre Spezialist
    # angelegt — mit exakt dem Anteil, den die Allokation bereits reserviert.
    if placeholder_id:
        alloc = next(
            (a for a in budget_plan.get("allocations", []) if a.get("agent_id") == placeholder_id),
            None,
        )
        if not alloc:
            return {
                "status": "blocked", "block_kind": "hiring_allocation_missing",
                "failure_reason": "HIRING_ALLOCATION_MISSING", "parent_task_id": parent_task_id,
                "subtasks": [], "hired_specialist": None, "budget_plan": budget_plan,
            }
        try:
            hired_specialist = ceo_autonomous_hire_specialist(
                parent_task_id=parent_task_id,
                role_title=custom_role_title,
                mandate=custom_mandate,
                token_budget=int(alloc["token_budget"]),
                cost_limit_eur=float(alloc["cost_limit_eur"]),
                subtask_id=str(alloc.get("subtask_id") or ""),
                register_in_profiles_json=register_in_profiles_json,
                db_path=db_path,
            )
            now_iso = datetime.datetime.now().isoformat()
            # D08-M9: CAS-UPDATE in einer Transaktion, kein globales Lock.
            with _get_conn(db_path) as conn:
                conn.execute(
                    "UPDATE task_budget_allocations SET agent_id = ?, updated_at = ? "
                    "WHERE task_id = ? AND agent_id = ?",
                    (hired_specialist["agent_id"], now_iso,
                     alloc.get("subtask_id") or parent_task_id, placeholder_id),
                )
                conn.commit()
            placeholder_entry = next(
                (s for s in nominated if s.get("agent_id") == placeholder_id), None
            )
            if placeholder_entry:
                nominated.remove(placeholder_entry)
                hired_entry = dict(placeholder_entry)
                hired_entry.update({
                    "agent_id": hired_specialist["agent_id"],
                    "person_name": hired_specialist["person_name"],
                    "role": hired_specialist["role"],
                    "mandate": custom_mandate,
                    "is_autonomously_hired": True,
                })
                nominated.append(hired_entry)
            for a in budget_plan.get("allocations", []):
                if a.get("agent_id") == placeholder_id:
                    a["agent_id"] = hired_specialist["agent_id"]
                    a["role"] = custom_role_title
        except Exception as hire_exc:
            if hired_specialist:
                revoke_autonomous_hire(
                    str(hired_specialist["agent_id"]), parent_task_id, db_path=db_path
                )
            logger.error("[Budget] CEO-Hiring nach Allokationsfehler zurueckgerollt: %s", hire_exc)
            return {
                "status": "blocked", "block_kind": "hiring_rolled_back",
                "failure_reason": "HIRING_ROLLED_BACK", "parent_task_id": parent_task_id,
                "reason": str(hire_exc)[:300], "subtasks": [],
                "hired_specialist": None, "budget_plan": budget_plan,
            }

    return {
        "parent_task_id": parent_task_id,
        "allow_autonomous_hiring": allow_autonomous_hiring,
        "hired_specialist": hired_specialist,
        "subtasks": nominated,
        "budget_plan": budget_plan,
    }


def list_all_role_budgets(
    profiles: Optional[List[Dict[str, Any]]] = None,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Returns budget policies and today's live token/EUR consumption across all roles."""
    init_budget_tables(db_path)
    if profiles is None:
        if os.path.exists(PROFILES_FILE):
            try:
                with open(PROFILES_FILE, "r", encoding="utf-8") as f:
                    profiles = json.load(f)
            except Exception:
                profiles = []
        else:
            profiles = []

    items: List[Dict[str, Any]] = []
    seen_ids = set()
    with _get_conn(db_path) as conn:
        for p in profiles:
            aid = p.get("id")
            if not aid:
                continue
            seen_ids.add(aid)
            u = get_role_usage_today(aid, db_path=db_path, conn=conn)
            u["person_name"] = p.get("person_name") or p.get("name") or aid
            u["role_name"] = p.get("name") or aid
            u["category"] = p.get("category") or "Spezialist"
            items.append(u)

        # Include any active autonomously hired agents
        hired_rows = conn.execute(
            "SELECT * FROM autonomous_hired_agents WHERE status = 'active' ORDER BY created_at DESC"
        ).fetchall()
        for hr in hired_rows:
            aid = hr["agent_id"]
            if aid in seen_ids:
                continue
            u = get_role_usage_today(aid, db_path=db_path, conn=conn)
            u["person_name"] = hr["person_name"]
            u["role_name"] = hr["role_title"]
            u["category"] = hr["category"]
            u["ephemeral"] = True
            u["parent_task_id"] = hr["parent_task_id"]
            items.append(u)

    total_tokens_today = sum(i["tokens_used_today"] for i in items)
    total_eur_today = round(sum(i["cost_eur_today"] for i in items), 4)
    paused_count = sum(1 for i in items if i["budget_status"] == "paused_budget")

    return {
        "date": _today_str(),
        "total_roles": len(items),
        "total_tokens_today": total_tokens_today,
        "total_cost_eur_today": total_eur_today,
        "paused_roles_count": paused_count,
        "roles": items,
    }


# =========================================================================
# ZENTRALE BUDGET-BANK — Reserve → Settle/Release (atomar)
# =========================================================================

class BudgetBank:
    """Einzige Instanz, die Budget-Entscheidungen trifft.

    statt "check then use" (TOCTOU): jede side-effektive Ausführung reserviert
    ihr Budget unter BEGIN IMMEDIATE und settet/release danach. Parallele
    DAG-Nodes können damit das harte Cap nicht überschreiten.
    """

    # D13/MED: 30 min waren kuerzer als Delegations-Watcher (1200 s) + DAG
    # (900 s). Verlaengerter TTL + Heartbeat verhindert unterzählten Verbrauch.
    RESERVATION_TTL_SECONDS = 7200

    def __init__(self, db_path: Optional[str] = None):
        self.db_path = db_path or BUDGET_DB_PATH

    def _policy(self, conn: sqlite3.Connection, aid: str) -> Dict[str, Any]:
        row = conn.execute(
            "SELECT * FROM role_budget_policies WHERE agent_id = ?", (aid,)
        ).fetchone()
        defaults = get_default_role_budget(aid)
        if not row:
            return defaults
        return {
            **defaults,
            "daily_token_budget": int(row["daily_token_budget"]),
            "daily_cost_limit_eur": float(row["daily_cost_limit_eur"]),
            # F-03-2 (Suite 03): das persistierte Monatslimit muss in den
            # atomaren Reserve-Pfad einfliessen — vorher fiel _policy auf den
            # Tier-Default zurueck und der F-010-Monats-Cap war unwirksam.
            "monthly_cost_limit_eur": (
                float(row["monthly_cost_limit_eur"])
                if "monthly_cost_limit_eur" in row.keys()
                else float(defaults.get("monthly_cost_limit_eur") or 0.0)
            ),
            "hard_cap_enabled": bool(row["hard_cap_enabled"]),
            "auto_pause_on_exceed": bool(row["auto_pause_on_exceed"]),
            "status": str(row["status"] or "active"),
        }

    @staticmethod
    def _usage(conn: sqlite3.Connection, aid: str) -> Tuple[int, float]:
        row = conn.execute(
            "SELECT tokens_used, cost_eur FROM role_daily_budget_ledger "
            "WHERE agent_id = ? AND usage_date = ?",
            (aid, _today_str()),
        ).fetchone()
        return (
            int(row["tokens_used"] or 0) if row else 0,
            float(row["cost_eur"] or 0.0) if row else 0.0,
        )

    @staticmethod
    def _reserved(conn: sqlite3.Connection, aid: str, task_id: Optional[str], now: str) -> Tuple[int, float]:
        sql = (
            "SELECT COALESCE(SUM(tokens_reserved), 0), COALESCE(SUM(cost_eur_reserved), 0.0) "
            "FROM budget_reservations "
            "WHERE agent_id = ? AND status = 'reserved' AND expires_at > ?"
        )
        params: List[Any] = [aid, now]
        if task_id:
            sql += " AND task_id = ?"
            params.append(task_id)
        row = conn.execute(sql, tuple(params)).fetchone()
        return int(row[0] or 0), float(row[1] or 0.0)

    def check(
        self,
        agent_id: str,
        task_id: Optional[str] = None,
        estimated_tokens: int = 0,
        estimated_cost_eur: float = 0.0,
    ) -> Dict[str, Any]:
        """Pre-Flight-Prüfung inklusive aktiver Reservierungen (read-only)."""
        init_budget_tables(self.db_path)
        aid = (agent_id or "default").strip()
        now = datetime.datetime.now().isoformat()
        est_tok = max(0, int(estimated_tokens or 0))
        est_eur = max(0.0, float(estimated_cost_eur or 0.0))
        # D08-M9: Preflight ist read-only. Das globale _BUDGET_LOCK war hier
        # der Serialisierungspunkt fuer alle parallelen Dispatch-Slots — ein
        # zweiter Connection-Aufbau (usage) lief sogar unter diesem Lock.
        # reserve/settle verlassen sich bereits auf BEGIN IMMEDIATE +
        # busy_timeout; der Check tut das jetzt ebenfalls. usage wird VOR der
        # Connection und ohne globales Lock geholt.
        usage = get_role_usage_today(aid, db_path=self.db_path)
        with _get_conn(self.db_path) as conn:
            policy = self._policy(conn, aid)
            # V05: persistenter Pause-Status ist ein HARTES Gate — vor allen
            # Cap-Pruefungen, auch bei freiem Cap (HITL zum Freigeben).
            if str(policy.get("status") or "active") == "paused_budget":
                return {
                    "allowed": False, "agent_id": aid, "task_id": task_id,
                    "error_code": "ROLE_PAUSED_BUDGET", "usage": usage,
                    "reason": f"Rolle '{aid}' ist im Budget-Status paused_budget (HITL-Freigabe erforderlich).",
                }
            used_tok, used_eur = self._usage(conn, aid)
            # FRUEHER: nur Reservierungen DESSELBEN task_id -> parallele
            # Tasks desselben Agenten reservierten sich gegenseitig nicht
            # und das harte Tages-Cap war wirkungslos.
            res_tok, res_eur = self._reserved(conn, aid, None, now)
            # BUG-08-01: das Ticket-Cap zaehlt NUR Reservierungen desselben
            # Tasks (so wie reserve()) — die agent-weite Summe oben gehoert
            # ausschliesslich zum Rollen-Cap.
            t_res_tok, t_res_eur = 0, 0.0
            if task_id:
                t_res_tok, t_res_eur = self._reserved(conn, aid, task_id, now)

            if _hard_caps_enforced(policy):
                if used_tok + res_tok + est_tok > policy["daily_token_budget"]:
                    return {
                        "allowed": False, "agent_id": aid, "task_id": task_id,
                        "error_code": "ROLE_TOKEN_BUDGET_EXCEEDED", "usage": usage,
                        "reason": f"Tages-Tokenbudget für Rolle '{aid}' einschließlich Reservierungen überschritten.",
                    }
                if used_eur + res_eur + est_eur > policy["daily_cost_limit_eur"]:
                    return {
                        "allowed": False, "agent_id": aid, "task_id": task_id,
                        "error_code": "ROLE_EUR_BUDGET_EXCEEDED", "usage": usage,
                        "reason": f"Tages-Kostenbudget für Rolle '{aid}' einschließlich Reservierungen überschritten.",
                    }

            if task_id:
                t = conn.execute(
                    "SELECT token_budget, cost_limit_eur, tokens_used, cost_used_eur "
                    "FROM task_budget_allocations WHERE task_id = ?",
                    (task_id,),
                ).fetchone()
                if t:
                    # BUG-08-01: task-lokale Reservierungen statt der
                    # agent-weiten Summe (align mit reserve()).
                    if int(t["token_budget"] or 0) > 0 and int(t["tokens_used"] or 0) + t_res_tok + est_tok > int(t["token_budget"]):
                        return {
                            "allowed": False, "agent_id": aid, "task_id": task_id,
                            "error_code": "TASK_TOKEN_BUDGET_EXCEEDED", "usage": usage,
                            "reason": f"Aufgaben-Tokenlimit für Task '{task_id}' überschritten.",
                        }
                    if float(t["cost_limit_eur"] or 0) > 0.0 and float(t["cost_used_eur"] or 0.0) + t_res_eur + est_eur > float(t["cost_limit_eur"]):
                        return {
                            "allowed": False, "agent_id": aid, "task_id": task_id,
                            "error_code": "TASK_EUR_BUDGET_EXCEEDED", "usage": usage,
                            "reason": f"Aufgaben-Kostenlimit für Task '{task_id}' überschritten.",
                        }
        return {"allowed": True, "agent_id": aid, "task_id": task_id, "usage": usage}

    def reserve(
        self,
        agent_id: str,
        task_id: Optional[str] = None,
        estimated_tokens: int = 0,
        estimated_cost_eur: float = 0.0,
        node_id: Optional[str] = None,
        ttl_seconds: Optional[int] = None,
        enforce_role_limits: bool = True,
        project_task_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Atomare Reservierung: prüft und bucht in EINER BEGIN-IMMEDIATE-Transaktion.

        ``enforce_role_limits=False`` ist fuer interne Dienste ohne eigenes Budget
        (siehe ``backend.budget_guard``); Tages-, Projekt- und Aufgabenlimits gelten weiter.
        ``project_task_id`` ist die Kanban-Aufgabe fuer das Projektbudget, wenn sie
        von ``task_id`` abweicht (z. B. Trajectory-Kennung).
        """
        init_budget_tables(self.db_path)
        aid = (agent_id or "default").strip()
        est_tok = max(0, int(estimated_tokens or 0))
        est_eur = max(0.0, float(estimated_cost_eur or 0.0))
        now_dt = datetime.datetime.now()
        now = now_dt.isoformat()
        expires = (
            now_dt + datetime.timedelta(seconds=int(
                self.RESERVATION_TTL_SECONDS if ttl_seconds is None else ttl_seconds
            ))
        ).isoformat()
        from backend.project_budget import lookup_project, project_block
        project = lookup_project(project_task_id, task_id)

        conn = _get_conn(self.db_path)
        expired_rows: List[sqlite3.Row] = []
        try:
            conn.execute("BEGIN IMMEDIATE")
            # D13-M3: vor dem Expiry die Zeilen mit Trajectory-Korrelation
            # sichern, damit deren Token-Reservierung gegengebucht wird.
            expired_rows = conn.execute(
                "SELECT * FROM budget_reservations "
                "WHERE status = 'reserved' AND expires_at <= ? AND trajectory_id != ''",
                (now,),
            ).fetchall()
            conn.execute(
                "UPDATE budget_reservations SET status = 'expired', settled_at = ? "
                "WHERE status = 'reserved' AND expires_at <= ?",
                (now, now),
            )
            policy = self._policy(conn, aid)
            # V05: pausierte Rolle blockiert auch die atomare Reservierung.
            if enforce_role_limits and str(policy.get("status") or "active") == "paused_budget":
                conn.rollback()
                return {
                    "allowed": False, "agent_id": aid, "task_id": task_id,
                    "error_code": "ROLE_PAUSED_BUDGET",
                    "reason": f"Rolle '{aid}' ist im Budget-Status paused_budget (HITL-Freigabe erforderlich).",
                }
            used_tok, used_eur = self._usage(conn, aid)
            # FRUEHER: nur Reservierungen DESSELBEN task_id -> parallele
            # Tasks desselben Agenten reservierten sich gegenseitig nicht
            # und das harte Tages-Cap war wirkungslos.
            res_tok, res_eur = self._reserved(conn, aid, None, now)
            # FUND P0#10: Der Preflight prueft Task-Limits, reserve() aber
            # nur das Rollen-Cap -> parallele Reservierungen konnten das
            # Task-Budget umgehen. Gleiche Pruefung atomar in der Reserve.
            if task_id:
                # F-03-1 (Suite 03): das Ticket-Cap zaehlt NUR Live-Reservierungen
                # DESSELBEN Task — agent-weite Reservierungen anderer Tickets
                # (Rollen-Cap oben) durften das Ticket-Cap nicht ueberblocken.
                t_res_tok, t_res_eur = self._reserved(conn, aid, task_id, now)
                t = conn.execute(
                    "SELECT token_budget, cost_limit_eur, tokens_used, cost_used_eur "
                    "FROM task_budget_allocations WHERE task_id = ?",
                    (task_id,),
                ).fetchone()
                if t:
                    if int(t["token_budget"] or 0) > 0 and int(t["tokens_used"] or 0) + t_res_tok + est_tok > int(t["token_budget"]):
                        conn.rollback()
                        return {"allowed": False, "agent_id": aid, "task_id": task_id,
                                "error_code": "TASK_TOKEN_BUDGET_EXCEEDED",
                                "reason": f"Aufgaben-Tokenlimit für Task '{task_id}' überschritten."}
                    if float(t["cost_limit_eur"] or 0) > 0.0 and float(t["cost_used_eur"] or 0) + t_res_eur + est_eur > float(t["cost_limit_eur"]):
                        conn.rollback()
                        return {"allowed": False, "agent_id": aid, "task_id": task_id,
                                "error_code": "TASK_EUR_BUDGET_EXCEEDED",
                                "reason": f"Aufgaben-Kostenlimit für Task '{task_id}' überschritten."}
                else:
                    # D13/F032-MED (Querschnitt mit W3-B operations_api.py):
                    # task_id OHNE Allokationszeile == kein hartes Ticket-Cap.
                    # Frueher griff nur das Rollen-Tagesbudget; fail-closed.
                    conn.rollback()
                    return {
                        "allowed": False, "agent_id": aid, "task_id": task_id,
                        "error_code": "TASK_BUDGET_NOT_REGISTERED",
                        "reason": f"Keine task_budget_allocations-Zeile für Task '{task_id}' — "
                                  "Reservierung ohne hartes Ticket-Cap verweigert.",
                    }
            if enforce_role_limits and _hard_caps_enforced(policy):
                if used_tok + res_tok + est_tok > policy["daily_token_budget"]:
                    conn.rollback()
                    return {"allowed": False, "agent_id": aid, "task_id": task_id,
                            "error_code": "ROLE_TOKEN_BUDGET_EXCEEDED",
                            "reason": "Budget inklusive aktiver Reservierungen überschritten."}
                if used_eur + res_eur + est_eur > policy["daily_cost_limit_eur"]:
                    conn.rollback()
                    return {"allowed": False, "agent_id": aid, "task_id": task_id,
                            "error_code": "ROLE_EUR_BUDGET_EXCEEDED",
                            "reason": "Budget inklusive aktiver Reservierungen überschritten."}
                # F-010: Monatslimit atomar im selben BEGIN IMMEDIATE
                # erzwingen (vorher nur Schema/Report/API-Setter).
                m_row = conn.execute(
                    "SELECT COALESCE(SUM(cost_eur), 0.0) AS m_eur "
                    "FROM role_daily_budget_ledger WHERE agent_id = ? AND usage_date LIKE ?",
                    (aid, f"{_month_str()}%"),
                ).fetchone()
                m_eur = float(m_row["m_eur"]) if m_row else 0.0
                m_limit = float(policy["monthly_cost_limit_eur"] or 0.0)
                if m_limit > 0 and m_eur + res_eur + est_eur > m_limit:
                    conn.rollback()
                    return {"allowed": False, "agent_id": aid, "task_id": task_id,
                            "error_code": "ROLE_MONTHLY_EUR_BUDGET_EXCEEDED",
                            "reason": f"Monatsbudget von {m_limit:.2f} EUR überschritten."}
            # d02/d08: Optionales globales Tages-Kosten-Cap ueber alle Agenten
            # (verhindert unbegrenzte Summenkosten bei vielen parallelen Rollen).
            global_cap_raw = os.environ.get("ARCHON_GLOBAL_DAILY_COST_CAP_EUR", "").strip()
            if global_cap_raw:
                try:
                    global_cap_eur = float(global_cap_raw)
                except ValueError:
                    global_cap_eur = 0.0
                if global_cap_eur > 0.0:
                    g_led = conn.execute(
                        "SELECT COALESCE(SUM(cost_eur), 0.0) AS g_eur "
                        "FROM role_daily_budget_ledger WHERE usage_date = ?",
                        (_today_str(),),
                    ).fetchone()
                    g_res = conn.execute(
                        "SELECT COALESCE(SUM(cost_eur_reserved), 0.0) AS r_eur "
                        "FROM budget_reservations WHERE status = 'reserved' AND expires_at > ?",
                        (now,),
                    ).fetchone()
                    g_total = float(g_led["g_eur"] if g_led else 0.0) + float(g_res["r_eur"] if g_res else 0.0) + est_eur
                    if g_total > global_cap_eur:
                        conn.rollback()
                        return {
                            "allowed": False, "agent_id": aid, "task_id": task_id,
                            "error_code": "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED",
                            "reason": f"Globales Tagesbudget von {global_cap_eur:.2f} EUR überschritten.",
                        }
            # Guardian-Tagesbudget (USD) ueber alle Agenten, Chat und Workflows.
            from backend.daily_budget import daily_block
            day_msg = daily_block(conn, now, est_eur)
            if day_msg:
                conn.rollback()
                return {
                    "allowed": False, "agent_id": aid, "task_id": task_id,
                    "error_code": "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED", "reason": day_msg,
                }
            # Projektbudget (Tag/Monat); ohne eingetragenes Limit wird nur gebucht.
            blocked = project_block(conn, project, now, est_eur)
            if blocked:
                conn.rollback()
                return {"allowed": False, "agent_id": aid, "task_id": task_id,
                        "error_code": blocked[0], "reason": blocked[1]}
            # D13-M3/H1: dieselbe stabile Trajectory-Korrelation wie der
            # zentrale Gate-Helfer. Sie wird am Reservierungszeugnis
            # mitgefuehrt, damit settle/release die Token-Reservierung
            # exakt gegen den echten Verbrauch abschliessen koennen.
            try:
                from backend.trajectory_budget import normalize_trajectory_id
                traj_id = normalize_trajectory_id(None, root_ticket_id=str(task_id or ""))
            except Exception as traj_exc:
                logger.error("[BudgetBank] Trajectory-Korrelation nicht verfuegbar: %s", traj_exc)
                traj_id = ""
            reservation_id = f"res-{uuid.uuid4().hex[:12]}"
            conn.execute(
                "INSERT INTO budget_reservations "
                "(reservation_id, agent_id, task_id, node_id, trajectory_id, tokens_reserved, "
                " cost_eur_reserved, status, created_at, expires_at, project_path) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, 'reserved', ?, ?, ?)",
                (reservation_id, aid, task_id or None, node_id or None, traj_id,
                 est_tok, est_eur, now, expires, project.path),
            )
            conn.commit()
            # D13-M3: TTL-Expiry der Trajectory-Reservierung, wenn auch die
            # BudgetBank-Reservierung ablaeuft (kein residualer Schätzwert).
            for expired in expired_rows:
                _finalize_bank_trajectory_tokens(expired, 0, "expired", "reservation_ttl")
            return {
                "allowed": True, "reservation_id": reservation_id,
                "agent_id": aid, "task_id": task_id, "trajectory_id": traj_id,
                "tokens_reserved": est_tok, "cost_eur_reserved": est_eur,
            }
        except Exception as exc:
            try:
                conn.rollback()
            except Exception:
                pass
            return {"allowed": False, "agent_id": aid, "task_id": task_id,
                    "error_code": "BUDGET_RESERVATION_ERROR", "reason": str(exc)}
        finally:
            conn.close()

    def settle(
        self,
        reservation_id: Optional[str],
        actual_tokens: int = 0,
        actual_cost_usd: float = 0.0,
        cost_eur: Optional[float] = None,
        *,
        agent_id: Optional[str] = None,
        task_id: Optional[str] = None,
        idempotency_key: Optional[str] = None,
        project_task_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Bucht Verbrauch als echte Ledger-Zeile — alles in EINER Transaktion.

        Mit ``reservation_id`` wird eine bestehende Reservierung abgerechnet.
        Ohne Reservierung (``None``) wird direkt gebucht — das ist der Pfad fuer
        ``record_budget_usage`` und verhindert eine zweite, abweichende
        Ledger-Schreiblogik ausserhalb der BudgetBank.
        """
        init_budget_tables(self.db_path)
        tok = max(0, int(actual_tokens or 0))
        usd = max(0.0, float(actual_cost_usd or 0.0))
        eur = max(0.0, float(cost_eur)) if cost_eur is not None else round(usd * USD_TO_EUR_RATE, 6)
        now = datetime.datetime.now().isoformat()
        from backend.project_budget import book_project, lookup_project
        # Mit Reservierung steht das Projekt schon an der Reservierung.
        project_path = "" if reservation_id else lookup_project(project_task_id, task_id).path
        conn = _get_conn(self.db_path)
        try:
            conn.execute("BEGIN IMMEDIATE")
            # B3 (Suite 02): Replay-Schutz für Direktbuchungen — mit
            # idempotency_key wird ein wiederholter Webhook/Request
            # deterministisch das CACHED-Ergebnis geliefert statt erneut
            # Budget abzubuchen (Key-lose Buchung bleibt bewusst erlaubt:
            # echter Verbrauch MUSS gebucht werden).
            idem = str(idempotency_key or "").strip()
            if idem:
                prior = conn.execute(
                    "SELECT result_json FROM budget_idempotency WHERE idempotency_key = ?",
                    (idem,),
                ).fetchone()
                if prior:
                    conn.rollback()
                    try:
                        cached = json.loads(prior["result_json"])
                        cached["idempotent_replay"] = True
                        return cached
                    except Exception:
                        return {"status": "duplicate_rejected", "idempotency_key": idem}
            # D13/MED: Direktbuchungen haben keine Reservierung; ohne
            # Initialisierung schlaegt `if late_settlement:` mit
            # UnboundLocalError fehl (record_budget_usage war damit tot).
            late_settlement = False
            if reservation_id:
                row = conn.execute(
                    "SELECT * FROM budget_reservations WHERE reservation_id = ? "
                    "AND status IN ('reserved', 'expired')",
                    (reservation_id,),
                ).fetchone()
                if not row:
                    conn.rollback()
                    return {"status": "not_found", "reservation_id": reservation_id}
                late_settlement = str(row["status"]) == "expired"
                aid = str(row["agent_id"] or "default")
                tid = row["task_id"] or None
                project_path = str(row["project_path"] or "")
            else:
                # Direktbuchung (record_budget_usage): kein Cap-Check,
                # tatsaechlich angefallener Verbrauch MUSS gebucht werden.
                aid = (agent_id or "default").strip()
                tid = task_id or None
            # Vor der Kappung unten: das Projekt traegt den echten Verbrauch.
            book_project(conn, project_path, tok, eur)
            policy = self._policy(conn, aid)
            if late_settlement and bool(policy.get("hard_cap_enabled")):
                # BUG-03-001: TTL-Expiry gab die Reservierung frei; ein
                # spaetes settle() darf das harte Tages-Cap nicht erneut
                # ueberschreiben. Real angefallener Verbrauch wird bis zum
                # Cap gebucht, der gekappte Rest explizit protokolliert.
                used_tok, used_eur = self._usage(conn, aid)
                # Neben laufenden Reservierungen zaehlen: frische Tickets koennen
                # parallel genau das Budget reservieren, das der Expiry-Sweep
                # freigegeben hat (TOCTOU). Sonst uebersteigt die Summe aus
                # Late-Settlements und spaeteren Settles das harte Cap erneut.
                res_tok, res_eur = self._reserved(
                    conn, aid, None, datetime.datetime.now().isoformat()
                )
                allowed_tok = max(
                    0, int(policy.get("daily_token_budget") or 0) - used_tok - res_tok
                )
                allowed_eur = max(
                    0.0,
                    float(policy.get("daily_cost_limit_eur") or 0.0) - used_eur - res_eur,
                )
                if tok > allowed_tok or eur > allowed_eur:
                    logger.warning(
                        "[BudgetBank] late_settlement %s am harten Cap gekappt: "
                        "tokens %s->%s, eur %.4f->%.4f (agent=%s task=%s)",
                        reservation_id, tok, min(tok, allowed_tok), eur,
                        min(eur, allowed_eur), aid, tid,
                    )
                    tok = min(tok, allowed_tok)
                    eur = min(eur, allowed_eur)
            conn.execute(
                "INSERT INTO role_daily_budget_ledger "
                "(agent_id, usage_date, tokens_used, cost_eur, cost_usd, dispatch_count, updated_at) "
                "VALUES (?, ?, ?, ?, ?, 1, ?) "
                "ON CONFLICT(agent_id, usage_date) DO UPDATE SET "
                "tokens_used = role_daily_budget_ledger.tokens_used + excluded.tokens_used, "
                "cost_eur = role_daily_budget_ledger.cost_eur + excluded.cost_eur, "
                "cost_usd = role_daily_budget_ledger.cost_usd + excluded.cost_usd, "
                "dispatch_count = role_daily_budget_ledger.dispatch_count + 1, "
                "updated_at = excluded.updated_at",
                (aid, _today_str(), tok, eur, usd, now),
            )
            if policy["hard_cap_enabled"] and policy["auto_pause_on_exceed"]:
                led = conn.execute(
                    "SELECT tokens_used, cost_eur, paused_at FROM role_daily_budget_ledger "
                    "WHERE agent_id = ? AND usage_date = ?",
                    (aid, _today_str()),
                ).fetchone()
                if led and not led["paused_at"] and (
                    int(led["tokens_used"] or 0) >= policy["daily_token_budget"]
                    or float(led["cost_eur"] or 0.0) >= policy["daily_cost_limit_eur"]
                ):
                    conn.execute(
                        "UPDATE role_daily_budget_ledger SET paused_at = ? "
                        "WHERE agent_id = ? AND usage_date = ?",
                        (now, aid, _today_str()),
                    )
            if tid:
                conn.execute(
                    "UPDATE task_budget_allocations "
                    "SET tokens_used = tokens_used + ?, cost_used_eur = cost_used_eur + ?, updated_at = ? "
                    "WHERE task_id = ?",
                    (tok, eur, now, tid),
                )
            if reservation_id:
                conn.execute(
                    "UPDATE budget_reservations SET status = 'settled', settled_at = ? WHERE reservation_id = ?",
                    (now, reservation_id),
                )
            if idem:
                conn.execute(
                    "INSERT OR IGNORE INTO budget_idempotency "
                    "(idempotency_key, result_json, created_at) VALUES (?, ?, ?)",
                    (idem, json.dumps({
                        "status": "settled", "reservation_id": reservation_id,
                        "agent_id": aid, "task_id": tid, "tokens_used": tok,
                        "cost_eur": eur, "late_settlement": late_settlement,
                    }), now),
                )
            conn.commit()
            # D13-M3: Actual-Token-Abschluss auf der Trajectory. Der
            # Dispatcher ruft settle() im Erfolgspfad — damit wird hier der
            # geschaetzte Wert durch den echten ersetzt (kein Doppelbuchung).
            if reservation_id:
                _finalize_bank_trajectory_tokens(
                    row, tok, "settled", "dispatch_success"
                )
            if late_settlement:
                # D13/MED: trotz Ablauf REAL gebuchten Verbrauch melden.
                logger.warning("[BudgetBank] late_settlement %s agent=%s task=%s tokens=%s",
                               reservation_id, aid, tid, tok)
            return {"status": "settled", "reservation_id": reservation_id,
                    "agent_id": aid, "task_id": tid, "tokens_used": tok, "cost_eur": eur,
                    "late_settlement": late_settlement}
        except Exception as exc:
            try:
                conn.rollback()
            except Exception:
                pass
            if reservation_id:
                # BUG-04-02: nach einem Abrechnungsfehler darf keine
                # Geister-Reservierung bis 7200-s-TTL blockieren.
                try:
                    conn.execute(
                        "UPDATE budget_reservations SET status = 'released', settled_at = ? "
                        "WHERE reservation_id = ? AND status IN ('reserved', 'expired')",
                        (now, reservation_id),
                    )
                    conn.commit()
                except Exception:
                    try:
                        conn.rollback()
                    except Exception:
                        pass
            return {"status": "error", "reservation_id": reservation_id, "reason": str(exc)}
        finally:
            conn.close()

    def extend_reservation(
        self, reservation_id: str, extra_seconds: int = 600
    ) -> Dict[str, Any]:
        """Heartbeat: verlaengert eine noch aktive Reservierung (D13/MED)."""
        init_budget_tables(self.db_path)
        conn = _get_conn(self.db_path)
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT expires_at FROM budget_reservations WHERE reservation_id = ? "
                "AND status = 'reserved'", (reservation_id,),
            ).fetchone()
            if not row:
                conn.rollback()
                return {"status": "not_found", "reservation_id": reservation_id}
            extra = max(0, int(extra_seconds or 0))
            if extra:
                from datetime import timedelta
                new_exp = (
                    datetime.datetime.fromisoformat(str(row["expires_at"]))
                    + timedelta(seconds=extra)
                ).isoformat()
                conn.execute(
                    "UPDATE budget_reservations SET expires_at = ? WHERE reservation_id = ?",
                    (new_exp, reservation_id),
                )
            conn.commit()
            return {"status": "extended", "reservation_id": reservation_id}
        except Exception as exc:
            try:
                conn.rollback()
            except Exception:
                pass
            return {"status": "error", "reservation_id": reservation_id, "reason": str(exc)}
        finally:
            conn.close()

    def release(self, reservation_id: str, reason: str = "") -> Dict[str, Any]:
        """Gibt eine nicht ausgeführte Reservierung frei (z. B. bei Dispatch-Fehler).

        D13-M3: die zugehoerige Trajectory-Token-Reservierung wird
        gegengebucht, damit `blocked`/`error` keine Restlast hinterlaesst.
        """
        init_budget_tables(self.db_path)
        conn = _get_conn(self.db_path)
        row: Optional[sqlite3.Row] = None
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT * FROM budget_reservations WHERE reservation_id = ? AND status = 'reserved'",
                (reservation_id,),
            ).fetchone()
            cur = conn.execute(
                "UPDATE budget_reservations SET status = 'released', settled_at = ? "
                "WHERE reservation_id = ? AND status = 'reserved'",
                (datetime.datetime.now().isoformat(), reservation_id),
            )
            released = bool(int(cur.rowcount or 0))
            conn.commit()
            if released and row is not None:
                _finalize_bank_trajectory_tokens(row, 0, "released", reason or "dispatch_failed")
            return {"status": "released" if released else "not_found",
                    "reservation_id": reservation_id, "reason": reason}
        finally:
            conn.close()


budget_bank = BudgetBank()


# =========================================================================
# 4. M72 — ADDITIVES TASK-SIZING (KEINE BUDGET-LOGIK, KEINE CEILING-AENDERUNG)
# =========================================================================

def estimate_task_sizing(
    text: str,
    model: Optional[str] = None,
    *,
    token_budget: Optional[int] = None,
    overlap: Optional[int] = None,
    provider_metadata: Optional[Dict[str, Any]] = None,
    configured_override: Optional[int] = None,
    max_chunk_tokens: Optional[int] = None,
) -> Dict[str, Any]:
    """M72: reine Vorschau der modellgerechten Zerlegung ohne Buchung.

    Die Funktion liest ausschließlich ``backend.task_sizing`` und berührt
    weder ``init_budget_tables`` noch Reservierungen/Ledger. Vorhandene
    Budget-SSOT (``TASK_BUDGET_*_CEILING``, Allokation, Gate) bleibt exakt wie
    sie ist; ``token_budget`` wird nur als Vergleichswert annotiert.
    """
    from backend.task_sizing import size_chunks

    kwargs: Dict[str, Any] = {
        "provider_metadata": provider_metadata,
        "configured_override": configured_override,
        "max_chunk_tokens": max_chunk_tokens,
    }
    if overlap is not None:
        kwargs["overlap"] = int(overlap)

    sizing: Dict[str, Any] = dict(size_chunks(text, model, **kwargs))
    estimated = int(sizing.get("total_estimated_tokens") or 0)

    if token_budget is None:
        sizing.update({"token_budget": None, "fits_budget": None, "budget_utilization_pct": None})
    else:
        budget = max(0, int(token_budget))
        sizing.update({
            "token_budget": budget,
            "fits_budget": estimated <= budget,
            "budget_utilization_pct": round((estimated / budget) * 100.0, 1) if budget else 100.0,
        })
    return sizing
