"""Bring Hermes Desktop profiles in line with Archon (host-side, Windows).

The Desktop app keeps its own profile copies under %LOCALAPPDATA%\\hermes\\profiles.
Archon fills the .env only in its own profile dirs (~/.hermes/profiles, /opt/data),
and Hermes reads keys strictly per profile. Without this sync a new profile fails in the
Desktop app with "No LLM provider configured".

What it does (idempotent, never prints secret values):
  1. copies missing LLM provider keys from the root .env files into every profile .env
  2. registers the OmniRoute provider (host port 127.0.0.1:20128) in each profile
     config.yaml via `hermes config set` (only where it is missing)

Usage:  python scripts/sync_hermes_desktop_profiles.py [--dry] [profile ...]
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

DESKTOP = Path(os.environ.get("LOCALAPPDATA", "")) / "hermes"
ARCHON = Path(os.environ.get("ARCHON_HERMES_DIR") or Path.home() / ".hermes")
HERMES_EXE = DESKTOP / "bin" / "hermes.exe"
OMNIROUTE_URL = os.environ.get("OMNIROUTE_HOST_URL", "http://127.0.0.1:20128/v1")
KEYS = ["OPENROUTER_API_KEY", "OMNIROUTE_API_KEY", "OPENCODE_GO_API_KEY", "OPENCODE_ZEN_API_KEY",
        "GROQ_API_KEY", "ANTHROPIC_API_KEY", "GOOGLE_API_KEY", "NVIDIA_API_KEY"]
SKIP = {"default"}  # `hermes -p default` maps to the root home, not profiles/default
HEADER = ("# Per-profile secrets for this Hermes profile.\n"
          "# API keys and tokens set here override the shell environment.\n"
          "# Behavioral settings belong in config.yaml, not here.\n")


def parse_env(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.exists():
        return out
    for line in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, val = line.split("=", 1)
            val = val.strip().strip('"').strip("'")
            if val:
                out[key.strip()] = val
    return out


def sync_env(prof: Path, src: dict[str, str], stamp: str, dry: bool) -> list[str]:
    env = prof / ".env"
    have = parse_env(env)
    missing = {k: v for k, v in src.items() if k not in have}
    if missing and not dry:
        if env.exists():
            shutil.copy2(env, env.with_name(f".env.bak-{stamp}"))
            text = env.read_text(encoding="utf-8-sig", errors="replace")
        else:
            text = HEADER
        if text and not text.endswith("\n"):
            text += "\n"
        text += f"# synced from root .env {stamp}\n" + "".join(f"{k}={v}\n" for k, v in missing.items())
        env.write_text(text, encoding="utf-8", newline="\n")
    return sorted(missing)


def has_omniroute(prof: Path) -> bool:
    cfg = prof / "config.yaml"
    if not cfg.exists():
        return False
    text = cfg.read_text(encoding="utf-8", errors="replace")
    return "omniroute:" in text and "OMNIROUTE_API_KEY" in text


def sync_omniroute(prof: Path, dry: bool) -> bool:
    if has_omniroute(prof):
        return False
    if not dry:
        for key, val in (("providers.omniroute.api", OMNIROUTE_URL),
                         ("providers.omniroute.key_env", "OMNIROUTE_API_KEY"),
                         ("providers.omniroute.name", "OmniRoute")):
            subprocess.run(
                [str(HERMES_EXE), "-p", prof.name, "config", "set", key, val],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                timeout=180,
                check=False,
            )
    return True


def main(argv: list[str]) -> int:
    dry = "--dry" in argv
    only = [a for a in argv if not a.startswith("--")]
    profiles_dir = DESKTOP / "profiles"
    if not profiles_dir.is_dir():
        print(f"no Hermes Desktop profiles at {profiles_dir}")
        return 0
    src = parse_env(ARCHON / ".env")
    src.update(parse_env(DESKTOP / ".env"))
    src = {k: src[k] for k in KEYS if k in src}
    print("source keys:", ", ".join(sorted(src)) or "-")
    stamp = time.strftime("%Y%m%dT%H%M%S")
    for prof in sorted(profiles_dir.iterdir()):
        if (not prof.is_dir() or prof.name in SKIP or prof.name.startswith(".")
                or (only and prof.name not in only)):
            continue
        added = sync_env(prof, src, stamp, dry)
        omni = sync_omniroute(prof, dry) if HERMES_EXE.exists() else False
        if added or omni:
            print(f"{prof.name}: keys+{added or '-'} omniroute={'added' if omni else 'ok'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
