"""Uebernimmt den YouTube-Schluessel aus einem anderen Projekt in die .env von Archon.

Aufruf: python scripts/uebernehme_youtube_schluessel.py <Pfad zur alten .env>
Zeigt den Schluessel nie an und ueberschreibt keinen vorhandenen.
"""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

NAME = "YOUTUBE_API_KEY"
TARGET = Path(__file__).resolve().parent.parent / ".env"


def read_key(text: str) -> str:
    match = re.search(rf"^[ \t]*{NAME}[ \t]*=([^\r\n]*)", text, re.MULTILINE)
    return match.group(1).strip().strip("\"'") if match else ""


def main(source: Path, target: Path = TARGET) -> str:
    key = read_key(source.read_text(encoding="utf-8-sig"))
    if not re.fullmatch(r"[A-Za-z0-9_-]{20,}", key):
        raise SystemExit("FEHLER: In der alten Datei steht kein brauchbarer Schluessel.")
    raw = target.read_bytes()
    text = raw.decode("utf-8")
    if read_key(text):
        return "OK: Archon hat schon einen YouTube-Schluessel, nichts geaendert."
    newline = "\r\n" if "\r\n" in text else "\n"
    text = re.sub(rf"^[ \t]*{NAME}[ \t]*=[^\r\n]*(\r?\n|$)", "", text, flags=re.MULTILINE)
    if text and not text.endswith("\n"):
        text += newline
    tmp = target.with_name(".env.neu")
    try:
        tmp.write_bytes(f"{text}{NAME}={key}{newline}".encode("utf-8"))
        os.replace(tmp, target)
    except PermissionError as exc:
        raise SystemExit("FEHLER: Die .env von Archon ist schreibgeschuetzt, nichts geaendert.") from exc
    finally:
        tmp.unlink(missing_ok=True)
    return "OK: YouTube-Schluessel uebernommen."


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    print(main(Path(sys.argv[1])))
