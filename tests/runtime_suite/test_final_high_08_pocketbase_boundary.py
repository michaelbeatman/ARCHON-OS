"""Archon-Grenze: PocketBase ist ein fremdes Tool und KEIN Archon-Backup-Ziel.

Entscheidung (2026-11-30, Nutzer): PocketBase (LinkedIn-Tool) verwahrt seine
Daten selbst (PB-eigenes Backup) bzw. wird von der Infrastruktur repliziert.
Archon hat keine Verwahrungspflicht — die frühere Kopplung erzeugte wiederkehrende
Stoermeldungen im CEO-Inbox ueber eine fremde, defekte Datei und liess einen
Archon-Test am Live-Zustand eines fremden Systems scheitern.

Diese Tests frieren die Grenze ein: keine PocketBase-Pfade in den Backup-Zielen,
keine PocketBase-Ziel-/Restore-Branches, keine PocketBase-Eintraege in den
Backup-Skripten.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _code_lines(path: Path) -> list[str]:
    """Nur Code-Zeilen (Kommentare/Blanke raus) — die Grenze darf dokumentiert werden."""
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        out.append(stripped)
    return out


def test_backup_targets_exclude_pocketbase():
    from backend import db_backup_manager as bm

    targets = [str(p).lower() for p in bm._collect_db_targets()]
    targets += [str(p).lower() for p in bm.DB_TARGETS]
    pocketbase = [p for p in targets if "pocketbase" in p or "pb_data" in p or "auxiliary.db" in p]
    assert pocketbase == [], f"PocketBase ist noch Backup-Ziel: {pocketbase}"


def test_backup_manager_has_no_pocketbase_coupling():
    from backend import db_backup_manager as bm

    for attr in ("POCKETBASE_DB_PATH", "POCKETBASE_AUX_DB_PATH", "POCKETBASE_DATA_DIR"):
        assert not hasattr(bm, attr), f"{attr} existiert noch (Kopplung nicht entfernt)"
    source = (ROOT / "backend" / "db_backup_manager.py").read_text(encoding="utf-8")
    code = "\n".join(_code_lines(ROOT / "backend" / "db_backup_manager.py")).lower()
    assert "pocketbase" not in code, "db_backup_manager greift noch auf PocketBase zu"
    assert "pb_data.db" not in code and "pb_auxiliary.db" not in code
    # Die Entscheidung selbst darf (und soll) dokumentiert bleiben.
    assert "PocketBase" in source


def test_backup_script_excludes_pocketbase():
    code = "\n".join(_code_lines(ROOT / "backup_archon.py")).lower()
    assert "pocketbase" not in code, "backup_archon.py sichert PocketBase noch"
    assert "pb_data.db" not in code


def test_restore_tester_does_not_require_pocketbase():
    code = "\n".join(_code_lines(ROOT / "scripts" / "automated_restore_test.py")).lower()
    assert "pocketbase" not in code, "Restore-Tester verlangt PocketBase weiterhin"


def test_backup_manager_source_consistent():
    """Der Restore-Zweig darf keine pb_*-Namen mehr aufloesen."""
    source = (ROOT / "backend" / "db_backup_manager.py").read_text(encoding="utf-8")
    assert not re.search(r'elif\s+db_name\s*==\s*"pb_', source), "Restore-Zweig kennt pb_* noch"
