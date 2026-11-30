"""
backend/prompt_registry.py
Zentrale Prompt-Registry mit Versionierung, 1-Click Rollback,
Unified Diff und Canary-Rollout (Canary Testing) für alle Archon OS Agenten.
Ersetzt unstrukturierte .bak.N Dateien durch versionierte SQLite-Snapshots.
"""
import logging
_archon_exc_logger = logging.getLogger("prompt_registry")

import os
import sys
import json
import sqlite3
import difflib
import hashlib
import math
from typing import Dict, Any, List, Optional

# D11/S-11.11: Die Soll-Spec fordert ein Eval-Gate, nennt aber keine Zahl.
# Schwelle daher explizit konfigurierbar; Default 0.0 bedeutet: ein
# verifizierter Score im offenen Intervall (0, 1] muss vorhanden sein.
MIN_EVAL_SCORE_ENV = "ARCHON_PROMPT_MIN_EVAL_SCORE"
DEFAULT_MIN_EVAL_SCORE = 0.0

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILES_FILE = os.path.join(WORKSPACE_DIR, "agent_profiles.json")


def _resolve_db_path() -> str:
    """Delegiert an die zentrale, validierende Auflösung (backend/db_paths.py)."""
    from backend.db_paths import resolve_db
    return resolve_db("agentic_memory.db")


def _profile_snapshot() -> Optional[bytes]:
    """Byte-Snapshot der Prompt-SSOT fuer den Fail-Closed-Rollback."""
    try:
        with open(PROFILES_FILE, "rb") as fh:
            return fh.read()
    except OSError:
        return None


def _restore_profile_snapshot(snapshot: Optional[bytes]) -> None:
    if snapshot is None:
        return
    tmp = f"{PROFILES_FILE}.rollback.{os.getpid()}"
    try:
        with open(tmp, "wb") as fh:
            fh.write(snapshot)
        os.replace(tmp, PROFILES_FILE)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def _refresh_pin_for_registry_prompt(agent_id: str, prompt: str) -> Dict[str, Any]:
    """M8: Pin-Refresh ausschliesslich ueber die SOUL-Generatoren.

    Die Registry schreibt nie direkt in ``souls/**``: erst wird die
    Prompt-SSOT aktualisiert, dann bauen ``build_souls_ssot`` und
    ``refresh_soul_pin_for_agents`` Artefakte + Inventar-Pin neu auf.
    Alternative Profil-Dateien (Tests) und unbekannte Agenten haben keinen
    kanonischen Pin und werden deshalb nicht in das Workspace-Inventar
    geschrieben.
    """
    workspace_profiles = os.path.abspath(os.path.join(WORKSPACE_DIR, "agent_profiles.json"))
    if os.path.abspath(PROFILES_FILE) != workspace_profiles:
        return {"pin_refreshed": False, "reason": "alternate_profiles_file"}
    try:
        with open(PROFILES_FILE, "r", encoding="utf-8") as fh:
            profiles = json.load(fh)
    except (OSError, ValueError):
        return {"pin_refreshed": False, "reason": "profiles_unreadable"}
    if not any(isinstance(p, dict) and p.get("id") == agent_id for p in profiles):
        return {"pin_refreshed": False, "reason": "unknown_agent"}

    import scripts.build_souls_ssot as generator

    old_argv = list(sys.argv)
    try:
        sys.argv = ["build_souls_ssot.py"]
        rc = generator.main()
    finally:
        sys.argv = old_argv
    if rc != 0:
        raise RuntimeError(f"SOUL_SSOT_BUILD_FAILED: {agent_id}")

    from scripts.sync_soul_modes import refresh_soul_pin_for_agents
    from backend.eu_ai_act_inventory import compute_live_soul_sha256

    info = refresh_soul_pin_for_agents(target_agent_id=agent_id)
    live = compute_live_soul_sha256(agent_id)
    if not live:
        raise RuntimeError(f"SOUL_PIN_MISSING: {agent_id}")
    _archon_exc_logger.info(
        "[prompt_registry] Soul-Pin nach Registry-Schreibpfad erneuert: %s (%s)", agent_id, live[:12]
    )
    return {
        "pin_refreshed": bool(info.get("pin_refreshed")),
        "soul_sha256": live,
        "registry_prompt_sha256": hashlib.sha256(str(prompt or "").encode("utf-8")).hexdigest(),
    }


_GERMAN_MARKERS = ("\u00e4", "\u00f6", "\u00fc", "\u00c4", "\u00d6", "\u00dc", "\u00df", "Dom\u00e4ne", "Rolle:", "F\u00fchrung")


def _looks_english(text: str) -> bool:
    """True, wenn der Text wie eine englische Fassung aussieht (keine DE-Marker)."""
    s = str(text or "")
    return bool(s.strip()) and not any(m in s for m in _GERMAN_MARKERS)

class PromptRegistry:
    """Verwaltet Prompt-Versionen, Rollbacks und Canary-Verteilungen."""

    def __init__(self, db_path: Optional[str] = None):
        self.db_path = db_path or _resolve_db_path()
        try:
            os.makedirs(os.path.dirname(os.path.abspath(self.db_path)), exist_ok=True)
        except Exception as _exc:
            _archon_exc_logger.debug("[prompt_registry] Ignorierte Ausnahme (Z.33): %s", _exc)
        self._init_db()

    def _get_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=5.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        return conn

    def _init_db(self):
        """Erstellt die Tabelle prompt_versions und Indizes."""
        with self._get_conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS prompt_versions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    agent_id TEXT NOT NULL,
                    version_num INTEGER NOT NULL,
                    prompt TEXT NOT NULL,
                    model TEXT,
                    temperature REAL DEFAULT 0.7,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    created_by TEXT DEFAULT 'manual',
                    commit_message TEXT,
                    is_active INTEGER DEFAULT 0,
                    canary_percentage INTEGER DEFAULT 0,
                    performance_score REAL DEFAULT 0.0,
                    UNIQUE(agent_id, version_num)
                )
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_prompt_versions_agent ON prompt_versions(agent_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_prompt_versions_active ON prompt_versions(agent_id, is_active)")
            conn.commit()

    def _sync_profiles_json(self, agent_id: str, new_prompt: str, model: Optional[str] = None):
        """Aktualisiert synchron agent_profiles.json zur Rückwärtskompatibilität."""
        if not os.path.exists(PROFILES_FILE):
            return
        try:
            with open(PROFILES_FILE, "r", encoding="utf-8") as f:
                profiles = json.load(f)
            updated = False
            for p in profiles:
                if p.get("id") == agent_id:
                    # N15-F03: chat.py liest `prompt` zuerst, agent_chat.py
                    # `system_prompt` — beide Dispatch-Pfade MUESSEN denselben
                    # Registry-Text bekommen. Die _en-Varianten sind der
                    # zweite Pavillon und duerfen nicht auf einem alten Stand
                    # zurueckbleiben. Alles in EINEM atomaren Schreibvorgang.
                    p["prompt"] = new_prompt
                    p["system_prompt"] = new_prompt
                    # D15/LANG-GUARD: Die _en-Felder duerfen NICHT mit einem
                    # deutschen Registry-Text ueberschrieben werden. Belegt
                    # 30.11.2026: dieser Pfad setzte `default.prompt_en` auf
                    # Deutsch (Senior-Fassung), wodurch test_fix_all_m8_roles /
                    # test_p1_profile_ssot_is_consistent / test_r3_f6 nach jedem
                    # Lauf rot wurden und die SSOT schmutzig blieb.
                    if _looks_english(new_prompt):
                        p["prompt_en"] = new_prompt
                        p["system_prompt_en"] = new_prompt
                    if model:
                        p["model"] = model
                    updated = True
                    break
            if updated:
                import tempfile
                target_dir = os.path.dirname(os.path.abspath(PROFILES_FILE))
                fd, tmp_path = tempfile.mkstemp(
                    prefix=".agent_profiles.", suffix=".tmp", dir=target_dir
                )
                try:
                    with os.fdopen(fd, "w", encoding="utf-8") as f:
                        json.dump(profiles, f, indent=2, ensure_ascii=False)
                        f.flush()
                        os.fsync(f.fileno())
                    os.replace(tmp_path, PROFILES_FILE)
                except Exception:
                    try:
                        os.remove(tmp_path)
                    except OSError:
                        pass
                    raise
                # Der Import-Prewarm-Cache der Profile sonst haelt den alten
                # Prompttext noch bis zum naechsten Reload vor.
                try:
                    from archon.core.profiles import invalidate_hermes_profiles_cache
                    invalidate_hermes_profiles_cache()
                except Exception as exc:
                    _archon_exc_logger.warning(
                        "[prompt_registry] Profil-Cache nicht invalidiert: %s", exc
                    )
        except Exception as e:
            print(f"[PromptRegistry] Fehler beim Abgleich mit agent_profiles.json: {e}", file=sys.stderr)

    def import_baseline_if_missing(self, agent_id: str) -> Optional[int]:
        """Importiert den aktuellen Prompt aus agent_profiles.json als v1, falls noch kein Eintrag vorliegt."""
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT COUNT(*) FROM prompt_versions WHERE agent_id = ?", (agent_id,))
            if cur.fetchone()[0] > 0:
                return None

        # Aus agent_profiles.json laden
        if os.path.exists(PROFILES_FILE):
            try:
                with open(PROFILES_FILE, "r", encoding="utf-8") as f:
                    profiles = json.load(f)
                for p in profiles:
                    if p.get("id") == agent_id:
                        prompt_text = p.get("prompt") or ""
                        model = p.get("model")
                        res = self.save_version(
                            agent_id=agent_id,
                            prompt=prompt_text,
                            commit_message="Initialer Baseline-Import aus agent_profiles.json",
                            created_by="system_baseline",
                            model=model,
                            make_active=True
                        )
                        return res["version_num"]
            except Exception as e:
                print(f"[PromptRegistry] Baseline-Import fehlgeschlagen: {e}", file=sys.stderr)
        return None

    def save_version(
        self,
        agent_id: str,
        prompt: str,
        commit_message: str = "",
        created_by: str = "manual",
        model: Optional[str] = None,
        make_active: bool = True,
        canary_percentage: int = 0
    ) -> Dict[str, Any]:
        """Speichert eine neue Prompt-Version und schaltet diese optional als aktiv."""
        snapshot = _profile_snapshot()
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT COALESCE(MAX(version_num), 0) FROM prompt_versions WHERE agent_id = ?", (agent_id,))
            next_v = cur.fetchone()[0] + 1

            if make_active:
                # Bisherige aktive Versionen für diesen Agenten deaktivieren
                cur.execute("UPDATE prompt_versions SET is_active = 0 WHERE agent_id = ?", (agent_id,))

            cur.execute("""
                INSERT INTO prompt_versions (
                    agent_id, version_num, prompt, model, created_by,
                    commit_message, is_active, canary_percentage
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                agent_id, next_v, prompt, model, created_by,
                commit_message or f"Version {next_v}",
                1 if make_active else 0,
                canary_percentage
            ))
            if make_active:
                try:
                    self._sync_profiles_json(agent_id, prompt, model)
                    _refresh_pin_for_registry_prompt(agent_id, prompt)
                except Exception:
                    _restore_profile_snapshot(snapshot)
                    raise
            conn.commit()

        return {
            "status": "success",
            "agent_id": agent_id,
            "version_num": next_v,
            "version": str(next_v),
            "is_active": make_active,
            "canary_percentage": canary_percentage
        }

    def list_versions(self, agent_id: str) -> List[Dict[str, Any]]:
        """Listet alle Prompt-Versionen eines Agenten auf."""
        self.import_baseline_if_missing(agent_id)
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("""
                SELECT id, agent_id, version_num, model, created_at, created_by,
                       commit_message, is_active, canary_percentage, performance_score,
                       LENGTH(prompt) as prompt_length
                FROM prompt_versions
                WHERE agent_id = ?
                ORDER BY version_num DESC
            """, (agent_id,))
            return [dict(r) for r in cur.fetchall()]

    def get_version(self, agent_id: str, version_num: int) -> Optional[Dict[str, Any]]:
        """Liefert eine spezifische Version eines Agenten-Prompts."""
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("""
                SELECT * FROM prompt_versions
                WHERE agent_id = ? AND version_num = ?
            """, (agent_id, version_num))
            row = cur.fetchone()
            return dict(row) if row else None

    def rollback_to_version(self, agent_id: str, target_version_num: int, reason: str = "Rollback") -> Dict[str, Any]:
        """Führt einen 1-Click-Rollback auf eine frühere Version durch und stoppt alle Canaries."""
        target = self.get_version(agent_id, target_version_num)
        if not target:
            raise ValueError(f"Version {target_version_num} für Agent {agent_id} nicht gefunden.")

        # Bestehende Canaries für diesen Agenten sofort stoppen
        with self._get_conn() as conn:
            conn.execute("UPDATE prompt_versions SET canary_percentage = 0 WHERE agent_id = ?", (agent_id,))
            conn.commit()

        # Neue Version anlegen, die den Stand der Zielversion spiegelt
        msg = f"Rollback auf v{target_version_num}: {reason}"
        res = self.save_version(
            agent_id=agent_id,
            prompt=target["prompt"],
            commit_message=msg,
            created_by="rollback_action",
            model=target.get("model"),
            make_active=True,
            canary_percentage=0
        )
        return {
            "status": "success",
            "action": "rollback",
            "agent_id": agent_id,
            "reverted_from_version": target_version_num,
            "new_active_version": res["version_num"]
        }

    def diff_versions(self, agent_id: str, v1: int, v2: int) -> str:
        """Erzeugt ein Unified Diff zwischen zwei Prompt-Versionen."""
        ver1 = self.get_version(agent_id, v1)
        ver2 = self.get_version(agent_id, v2)
        if not ver1 or not ver2:
            return f"Fehler: Version v{v1} oder v{v2} für Agent '{agent_id}' existiert nicht."

        lines1 = ver1["prompt"].splitlines(keepends=True)
        lines2 = ver2["prompt"].splitlines(keepends=True)

        diff = difflib.unified_diff(
            lines1,
            lines2,
            fromfile=f"{agent_id}_v{v1}",
            tofile=f"{agent_id}_v{v2}",
            lineterm=""
        )
        return "".join(diff)

    def _eval_gate(
        self,
        agent_id: str,
        version_num: int,
        ver: Any,
        min_eval_score: Optional[float] = None,
    ) -> float:
        """M9: einzige Gate-SSOT für Canary-Beförderung und 100 %-Routing.

        Ein verifizierter Score im Intervall (0, 1] muss vorliegen; ein
        selbst gesetzter Default (0.0) ist niemals ein Beweis. Bei Verstoß
        wird ``ValueError('eval_gate_failed: ...')`` geworfen.
        """
        raw_threshold = (
            min_eval_score
            if min_eval_score is not None
            else os.environ.get(MIN_EVAL_SCORE_ENV, str(DEFAULT_MIN_EVAL_SCORE))
        )
        try:
            threshold = float(raw_threshold)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"eval_gate_failed: ungueltige Schwelle {raw_threshold!r}") from exc
        data = dict(ver) if ver is not None else {}
        try:
            score = float(data.get("performance_score") or 0.0)
        except (TypeError, ValueError):
            score = 0.0
        if (
            not math.isfinite(score)
            or not math.isfinite(threshold)
            or score <= 0.0
            or score < threshold
            or score > 1.0
        ):
            raise ValueError(
                f"eval_gate_failed: Version {version_num} von {agent_id} hat keinen "
                f"verifizierten Eval-Score (score={score}, minimum={threshold})"
            )
        return score

    def set_canary(self, agent_id: str, version_num: int, percentage: int) -> Dict[str, Any]:
        """Definiert eine Version als Canary mit konfigurierter Verkehrsweiterleitung (1–99%).

        M9/F7: 100 % ist keine Canary-Konfiguration, sondern eine Beförderung.
        Sie darf nicht per UPDATE am Eval-Gate vorbei gesetzt werden — der
        Aufrufer muss ``promote_canary()`` verwenden.
        """
        if not (0 <= percentage <= 100):
            raise ValueError("Canary-Prozentsatz muss zwischen 0 und 100 liegen.")

        ver = self.get_version(agent_id, version_num)
        if not ver:
            raise ValueError(f"Version {version_num} nicht gefunden.")
        if percentage >= 100:
            self._eval_gate(agent_id, version_num, ver)
            raise ValueError(
                "eval_gate_failed: 100% ist keine Canary-Konfiguration — "
                "bitte promote_canary() nach bestandenem Eval-Gate aufrufen."
            )

        with self._get_conn() as conn:
            cur = conn.cursor()
            # Andere Canary-Flags für diesen Agenten zurücksetzen
            cur.execute("UPDATE prompt_versions SET canary_percentage = 0 WHERE agent_id = ?", (agent_id,))
            cur.execute("""
                UPDATE prompt_versions 
                SET canary_percentage = ? 
                WHERE agent_id = ? AND version_num = ?
            """, (percentage, agent_id, version_num))
            conn.commit()

        # H25: ein Canary ist nur ueber Version + Hash des tatsaechlich
        # ausgelieferten Textes nachweisbar — nicht ueber den Prozentwert
        # allein (derselbe Beleg wie in `_effective_ref`/llm-Span).
        return {
            "status": "success",
            "agent_id": agent_id,
            "canary_version": version_num,
            "version": str(version_num),
            "is_canary": True,
            "prompt_hash": hashlib.sha256(str(ver.get("prompt") or "").encode("utf-8")).hexdigest(),
            "canary_percentage": percentage
        }

    def promote_canary(
        self,
        agent_id: str,
        version_num: int,
        *,
        min_eval_score: Optional[float] = None,
    ) -> Dict[str, Any]:
        """Befördert eine Canary-Version erst nach bestandenem Eval-Gate.

        D11/S-11.11: vorher reine UPDATEs ohne Score-Prüfung — Promotion war
        damit eine Formalie. Ohne verifiziertes Eval-Ergebnis wird
        ``ValueError`` mit dem Code ``eval_gate_failed`` geworfen (der
        tabu Endpoint in ``operations_prompts.py`` muss ihn zu 400 mappen,
        Handoff an den Other-Agent).
        """
        ver = self.get_version(agent_id, version_num)
        if not ver:
            raise ValueError(f"Version {version_num} nicht gefunden.")

        try:
            score = self._eval_gate(agent_id, version_num, ver, min_eval_score)
        except ValueError as exc:
            reason = str(exc)
            if "eval_gate_failed" not in reason:
                reason = f"eval_gate_failed: {reason}"
            raise ValueError(reason) from exc

        threshold_raw = (
            min_eval_score
            if min_eval_score is not None
            else os.environ.get(MIN_EVAL_SCORE_ENV, str(DEFAULT_MIN_EVAL_SCORE))
        )
        threshold = float(threshold_raw)

        snapshot = _profile_snapshot()
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("UPDATE prompt_versions SET is_active = 0, canary_percentage = 0 WHERE agent_id = ?", (agent_id,))
            cur.execute("""
                UPDATE prompt_versions 
                SET is_active = 1, canary_percentage = 0,
                    commit_message = commit_message || ?
                WHERE agent_id = ? AND version_num = ?
            """, (
                f" [PROMOTED TO STABLE; eval_score={score:.3f}; minimum={threshold:.3f}]",
                agent_id, version_num,
            ))
            try:
                self._sync_profiles_json(agent_id, ver["prompt"], ver.get("model"))
                _refresh_pin_for_registry_prompt(agent_id, ver["prompt"])
            except Exception:
                _restore_profile_snapshot(snapshot)
                raise
            conn.commit()

        _archon_exc_logger.info(
            "[prompt_registry] Promotion %s v%s nach Eval-Gate (score=%s, minimum=%s) mit Pin-Refresh",
            agent_id, version_num, score, threshold,
        )

        return {
            "status": "success",
            "action": "promote_canary",
            "agent_id": agent_id,
            "active_version": version_num,
            "eval_score": score,
            "eval_minimum": threshold,
        }

    @staticmethod
    def _effective_ref(
        agent_id: str,
        prompt: str,
        version_num: int,
        model: Optional[str],
        is_canary: bool,
        canary_percentage: int,
    ) -> Dict[str, Any]:
        """Einheitliche, normalisierte Prompt-Referenz fuer Dispatcher/Proof.

        D11/S-11.2: Die Registry liefert ``version_num``, der Dispatcher liest
        ``version``/``prompt_version``. Beide Schreibweisen werden hier
        erzeugt, damit die Version im signierten Proof nicht mehr leer bleibt.
        ``prompt_hash`` macht den tatsaechlich ausgelieferten Text nachweisbar.
        """
        version = str(version_num)
        return {
            "prompt": prompt,
            # Rueckwaertskompatible Schreibweise (DB-Spalte).
            "version_num": version_num,
            # Kanonische Schreibweise fuer Dispatch-Ergebnisse und Audit-Proof.
            "version": version,
            "prompt_version": version,
            "prompt_hash": hashlib.sha256(str(prompt or "").encode("utf-8")).hexdigest(),
            "model": model,
            "is_canary": bool(is_canary),
            "canary": bool(is_canary),
            "canary_percentage": int(canary_percentage),
            "agent_id": agent_id,
        }

    def get_effective_prompt(self, agent_id: str, task_id: Optional[str] = None) -> Dict[str, Any]:
        """
        Ermittelt den aktuell anzuwendenden Prompt.
        Falls ein Canary aktiv ist, wird deterministisch anhand des Task-Hashes entschieden.
        """
        self.import_baseline_if_missing(agent_id)
        with self._get_conn() as conn:
            cur = conn.cursor()
            # 1. Canary prüfen
            cur.execute("""
                SELECT * FROM prompt_versions 
                WHERE agent_id = ? AND canary_percentage > 0
                ORDER BY version_num DESC LIMIT 1
            """, (agent_id,))
            canary = cur.fetchone()

            if canary:
                canary_pct = int(canary["canary_percentage"] or 0)
                # M9/F7: eine 100%-Zeile ist eine Befoerderung. Ohne
                # Eval-Gate (z. B. aus einer alten Datenbank) darf sie
                # nicht ausgeliefert werden - fail-closed auf die stabile
                # Version, kein stilles "Promoted by accident".
                if canary_pct >= 100:
                    try:
                        self._eval_gate(agent_id, int(canary["version_num"]), canary)
                    except ValueError:
                        canary = None
                        canary_pct = 0
                # D11/S-11.10: deterministisches MD5(task_id) mod 100. Ohne
                # task_id gab es frueher `os.urandom(8)` als Routing-Key —
                # wiederholte Calls desselben Agenten wechselten zwischen
                # Canary und stabiler Version. Fail-closed: ohne Task-ID
                # wird die stabile Version ausgeliefert.
                route_key = str(task_id or "").strip()
                if route_key:
                    hash_val = int(
                        hashlib.md5(route_key.encode("utf-8"), usedforsecurity=False).hexdigest(), 16
                    ) % 100
                    if hash_val < canary_pct:
                        return self._effective_ref(
                            agent_id, canary["prompt"], canary["version_num"],
                            canary["model"], True, canary_pct,
                        )

            # 2. Standardmäßig aktive Version zurückgeben
            cur.execute("""
                SELECT * FROM prompt_versions 
                WHERE agent_id = ? AND is_active = 1
                ORDER BY version_num DESC LIMIT 1
            """, (agent_id,))
            active = cur.fetchone()
            if active:
                return self._effective_ref(
                    agent_id, active["prompt"], active["version_num"],
                    active["model"], False, 0,
                )

        # Fallback: Direkt aus agent_profiles.json
        return self._effective_ref(agent_id, "", 0, None, False, 0)


# Globales Singleton
prompt_registry = PromptRegistry()
