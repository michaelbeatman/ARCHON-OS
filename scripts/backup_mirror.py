#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
backup_mirror.py: versiegelte Kopie der fertigen Sicherungen an einen zweiten Ort.

Laeuft auf dem Rechner selbst, nicht im Container: so haelt ein nicht
erreichbares NAS Archon nicht vom Starten ab.

Braucht das Paket `cryptography`. Fehlt es, statt `python` verwenden:
  uv run --no-project --with cryptography python scripts/backup_mirror.py ...

Einrichten (einmalig):
  python scripts/backup_mirror.py --setup-key
  python scripts/backup_mirror.py --target "<Ordner auf dem NAS>" --init-target
Regelmaessig:
  python scripts/backup_mirror.py --target "<Ordner auf dem NAS>"
Wiederherstellen in einen leeren Ordner (nie in die echten Daten):
  python scripts/backup_mirror.py --target "<Ordner auf dem NAS>" --restore neueste --out "<leerer Ordner>"

Kopiert werden nur vollstaendige Laeufe (mit Manifest), jede Datei versiegelt.
Dazu kommt die .env des Projekts: Der Container sieht sie nicht und kann sie
deshalb nicht selbst sichern.
Aufbewahrung am Ziel: 7 Tage alles, 30 Tage taeglich, 365 Tage monatlich.
"""
from __future__ import annotations

import argparse
import datetime
import getpass
import gzip
import hashlib
import json
import os
import re
import shutil
import sqlite3
import sys
from typing import Any, Dict, List

PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_DIR not in sys.path:
    sys.path.insert(0, PROJECT_DIR)

from backend.backup_crypto import (  # noqa: E402
    PUBLIC_KEY_FILENAME,
    SEALED_SUFFIX,
    BackupKeyMissing,
    SealedFileError,
    generate_recovery_code,
    load_public_key,
    public_key_for_code,
    seal_file,
    unseal_file,
)

ENV_FILE = os.path.join(PROJECT_DIR, ".env")
ENV_NAME = "env.secret"
DEFAULT_SOURCE = os.path.join(PROJECT_DIR, ".hermes", "backups", "db")
TARGET_MARKER = ".archon_sicherungsziel"
SET_OK = "SET_OK.json"
_MANIFEST_RE = re.compile(r"^set_(\d{8}_\d{6})\.json$")
_SET_DIR_RE = re.compile(r"^archon_(\d{8}_\d{6})$")
_KEEP_NEWEST = 3


class MirrorError(RuntimeError):
    """Verstaendliche Abbruchmeldung fuer den Betreiber."""


def _sha256(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _read_json(path: str) -> Dict[str, Any]:
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def _write_json(path: str, data: Dict[str, Any]) -> None:
    tmp_path = path + ".part"
    with open(tmp_path, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=1)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp_path, path)


def setup_key(source: str) -> str:
    """Legt den oeffentlichen Schluessel ab und liefert den Code (nur einmal)."""
    os.makedirs(source, exist_ok=True)
    path = os.path.join(source, PUBLIC_KEY_FILENAME)
    if os.path.exists(path):
        raise MirrorError(
            f"Es gibt schon einen Schlüssel ({path}). Mit einem neuen ließen sich "
            "ältere Kopien nur noch mit dem alten Code öffnen."
        )
    code, public_key = generate_recovery_code()
    with open(path, "x", encoding="ascii") as handle:
        handle.write(public_key + "\n")
    return code


def init_target(target: str) -> None:
    if not os.path.isdir(target):
        raise MirrorError(f"Der Zielordner ist nicht erreichbar: {target}")
    with open(os.path.join(target, TARGET_MARKER), "w", encoding="utf-8") as handle:
        handle.write("Zweiter Ort fuer Archon-Sicherungen. Diese Datei bitte nicht loeschen.\n")


def _require_target(target: str) -> None:
    # Ohne Kennzeichen koennte ein nicht verbundenes Laufwerk als leerer
    # lokaler Ordner erscheinen und die "zweite Kopie" laege wieder hier.
    if not os.path.isfile(os.path.join(target, TARGET_MARKER)):
        raise MirrorError(
            f"{target} ist nicht erreichbar oder nicht als Sicherungsziel eingerichtet "
            "(einmalig mit --init-target)."
        )


def _target_sets(target: str) -> List[str]:
    """Vollstaendig kopierte Laeufe, neueste zuerst."""
    return sorted(
        (
            m.group(1)
            for m in map(_SET_DIR_RE.match, os.listdir(target))
            if m and os.path.isfile(os.path.join(target, m.group(0), SET_OK))
        ),
        reverse=True,
    )


def _copy_set(source: str, target: str, stamp: str, public_key: str) -> int:
    manifest = _read_json(os.path.join(source, f"set_{stamp}.json"))
    set_dir = os.path.join(target, f"archon_{stamp}")
    os.makedirs(set_dir, exist_ok=True)
    sealed: List[Dict[str, Any]] = []
    for entry in manifest["files"]:
        name = os.path.basename(entry["name"])
        src = os.path.join(source, name)
        if _sha256(src) != entry["sha256"]:
            raise MirrorError(f"{name} hat sich seit der Sicherung verändert, Kopie abgebrochen.")
        dst = os.path.join(set_dir, name + SEALED_SUFFIX)
        seal_file(src, dst, public_key)
        sealed.append({"name": name, "sha256": entry["sha256"], "sealed_sha256": _sha256(dst)})
    if os.path.isfile(ENV_FILE):
        # Ohne Pruefsumme des Klartexts; die Versiegelung erkennt Aenderungen selbst.
        dst = os.path.join(set_dir, ENV_NAME + SEALED_SUFFIX)
        seal_file(ENV_FILE, dst, public_key)
        sealed.append({"name": ENV_NAME, "sealed_sha256": _sha256(dst)})
    _write_json(os.path.join(set_dir, SET_OK), {"stamp": stamp, "files": sealed})
    return len(sealed)


def expired_sets(stamps: List[str], now: datetime.datetime) -> List[str]:
    """Welche Laeufe am Ziel weg duerfen: 7 Tage alles, dann taeglich, dann monatlich."""
    expired: List[str] = []
    seen_days, seen_months = set(), set()
    for position, stamp in enumerate(sorted(stamps, reverse=True)):
        age = (now - datetime.datetime.strptime(stamp, "%Y%m%d_%H%M%S")).days
        day, month = stamp[:8], stamp[:6]
        keep = (
            position < _KEEP_NEWEST
            or age <= 7
            or (age <= 30 and day not in seen_days)
            or (age <= 365 and month not in seen_months)
        )
        if keep:
            seen_days.add(day)
            seen_months.add(month)
        else:
            expired.append(stamp)
    return expired


def mirror(source: str, target: str) -> Dict[str, int]:
    public_key = load_public_key(source)
    if not public_key:
        raise BackupKeyMissing("Zuerst einmalig --setup-key ausführen. Ohne Schlüssel wird nichts kopiert.")
    _require_target(target)
    stamps = sorted(m.group(1) for m in map(_MANIFEST_RE.match, os.listdir(source)) if m)
    if not stamps:
        raise MirrorError(f"Keine vollständige Sicherung in {source} gefunden.")
    present = set(_target_sets(target))
    # Neueste zuerst, damit bei einem Abbruch die wichtigste Kopie schon da ist.
    missing = [s for s in reversed(stamps) if s not in present]
    files = sum(_copy_set(source, target, stamp, public_key) for stamp in missing)
    removed = expired_sets(_target_sets(target), datetime.datetime.now())
    for stamp in removed:
        shutil.rmtree(os.path.join(target, f"archon_{stamp}"))
    return {"sets": len(missing), "files": files, "removed": len(removed)}


def restore(target: str, stamp: str, out: str, code: str) -> Dict[str, Any]:
    """Oeffnet einen Lauf in einen leeren Ordner und prueft jede Datenbank."""
    _require_target(target)
    available = _target_sets(target)
    if not available:
        raise MirrorError("Am Ziel liegt keine vollständige Sicherung.")
    chosen = available[0] if stamp == "neueste" else stamp.removeprefix("archon_")
    if chosen not in available:
        raise MirrorError(f"Sicherung {stamp} gibt es am Ziel nicht. Vorhanden: {', '.join(available[:5])}")
    public_key_for_code(code)  # Tippfehler sofort melden
    os.makedirs(out, exist_ok=True)
    if os.listdir(out):
        raise MirrorError(f"{out} ist nicht leer. Bitte einen leeren Ordner angeben.")
    set_dir = os.path.join(target, f"archon_{chosen}")
    databases, others = 0, 0
    for entry in _read_json(os.path.join(set_dir, SET_OK))["files"]:
        name = os.path.basename(entry["name"])
        opened = os.path.join(out, name)
        unseal_file(os.path.join(set_dir, name + SEALED_SUFFIX), opened, code)
        if name == ENV_NAME:
            others += 1
            continue
        if _sha256(opened) != entry["sha256"]:
            raise MirrorError(f"{name}: Prüfsumme stimmt nicht.")
        plain = re.sub(rf"_{chosen}", "", name)
        if name.endswith(".secret.sealed"):
            unseal_file(opened, os.path.join(out, plain.removesuffix(".secret.sealed") + ".secret"), code)
        else:
            # "ops.db_<Stempel>.db.gz" heisst wieder "ops.db".
            final = os.path.join(out, plain.removesuffix(".gz").replace(".db.db", ".db"))
            with gzip.open(opened, "rb") as packed, open(final, "wb") as unpacked:
                shutil.copyfileobj(packed, unpacked)
            if final.endswith(".db"):
                _check_database(final)
        os.remove(opened)
        if name.endswith(".db.gz"):
            databases += 1
        else:
            others += 1
    return {"stamp": chosen, "databases": databases, "others": others}


def _check_database(path: str) -> None:
    conn = sqlite3.connect(path)
    try:
        result = conn.execute("PRAGMA integrity_check").fetchone()[0]
    finally:
        conn.close()
    if result != "ok":
        raise MirrorError(f"{os.path.basename(path)} ist beschädigt: {result}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Versiegelte Zweitkopie der Archon-Sicherungen")
    parser.add_argument("--source", default=DEFAULT_SOURCE)
    parser.add_argument("--target", default=os.environ.get("ARCHON_BACKUP_MIRROR_DIR", ""))
    parser.add_argument("--setup-key", action="store_true")
    parser.add_argument("--init-target", action="store_true")
    parser.add_argument("--restore", metavar="LAUF", help="'neueste' oder z. B. 20261223_120000")
    parser.add_argument("--out", help="leerer Ordner fuer --restore")
    args = parser.parse_args()
    try:
        if args.setup_key:
            code = setup_key(args.source)
            print("Dein Wiederherstellungs-Code (wird nur dieses eine Mal angezeigt):\n")
            print(f"    {code}\n")
            print("Aufschreiben oder in den Passwortmanager legen, nicht auf diesem Rechner speichern.")
            print("Ohne diesen Code lassen sich die Kopien am zweiten Ort nicht öffnen.")
            return 0
        if not args.target:
            raise MirrorError("Bitte mit --target den Ordner am zweiten Ort angeben.")
        if args.init_target:
            init_target(args.target)
            print(f"Eingerichtet: {args.target}")
            return 0
        if args.restore:
            if not args.out:
                raise MirrorError("Bitte mit --out einen leeren Ordner angeben.")
            code = getpass.getpass("Wiederherstellungs-Code: ")
            result = restore(args.target, args.restore, args.out, code)
            print(f"Lauf {result['stamp']}: {result['databases']} Datenbanken geprüft, "
                  f"{result['others']} weitere Dateien, alles in {args.out}")
            return 0
        result = mirror(args.source, args.target)
        print(f"Fertig: {result['sets']} Sicherungen kopiert, {result['removed']} abgelaufene entfernt.")
        return 0
    except (MirrorError, BackupKeyMissing, SealedFileError, OSError) as exc:
        print(f"FEHLER: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
