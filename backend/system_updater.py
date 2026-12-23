# -*- coding: utf-8 -*-
"""
backend/system_updater.py
=========================
Archon OS Updatesystem & Git-Sync (Meilenstein 1: Release-Lifecycle & Datenintegrität).

Verbindet den Entwicklungsrechner und den Homeserver:
- Prüft Git-Remote auf neue Commits (Status, Commit-Liste, Version)
- Erstellt vor jedem Update einen konsistenten SQLite- & Config-Snapshot
- Führt atomaren Git-Pull & Schema-Prüfung durch
- Bietet Rollback-Fähigkeit bei Fehlern
"""

import datetime
import glob
import json
import logging
import os
import shutil
import signal
import sqlite3
import subprocess
import sys
from typing import Any, Dict, List, Optional, Tuple

from archon.core.cache import invalidate, ttl_cache  # noqa: E402
from utils.runtime_files import keep_runtime_files  # noqa: E402

logger = logging.getLogger(__name__)

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SNAPSHOT_DIR = os.path.join(WORKSPACE_DIR, "data", "snapshots")
os.makedirs(SNAPSHOT_DIR, exist_ok=True)

# Zu sichernde Datenbanken (Relativ zum Workspace oder Home via SSOT)
def _resolve_updater_db(filename: str, legacy_subpath: str) -> str:
    try:
        from backend.db_paths import resolve_db
        return resolve_db(filename)
    except Exception:
        ws_path = os.path.join(WORKSPACE_DIR, "data", filename)
        return ws_path if os.path.exists(ws_path) else os.path.expanduser(legacy_subpath)


DB_TARGETS = [
    os.path.join(WORKSPACE_DIR, "agent_os.db"),
    _resolve_updater_db("agentic_memory.db", "~/.hermes/agentic_memory.db"),
    _resolve_updater_db("kanban.db", "~/.hermes/kanban.db"),
    _resolve_updater_db("state.db", "~/.hermes/state.db"),
]


def all_db_targets() -> list:
    """D03/HIGH: Snapshot MUSS alle produktiven DBs enthalten — konsolidierte
    DBs und jede `data/tenants/<id>/*.db` (früher fehlten beide)."""
    targets = list(DB_TARGETS)
    try:
        from backend.db_paths import APP_DATA_DIR, CONSOLIDATED_DB_FILENAMES
        for name in CONSOLIDATED_DB_FILENAMES:
            path = os.path.join(APP_DATA_DIR, name)
            if os.path.isfile(path) and path not in targets:
                targets.append(path)
        for path in sorted(glob.glob(os.path.join(APP_DATA_DIR, "tenants", "*", "*.db"))):
            if path not in targets:
                targets.append(path)
    except Exception as exc:
        logger.warning("[SystemUpdater] DB-Ziel-Aufzaehlung unvollstaendig: %s", exc)
    return targets

# Zu sichernde Konfigurationsdateien
CONFIG_TARGETS = [
    os.path.join(WORKSPACE_DIR, "settings.json"),
    os.path.join(WORKSPACE_DIR, "agent_profiles.json"),
    os.path.join(WORKSPACE_DIR, "roles.json"),
    os.path.join(WORKSPACE_DIR, ".env"),
]


def _run_git(args: List[str], timeout: int = 60) -> Dict[str, Any]:
    """Führt einen Git-Befehl sicher im Workspace-Verzeichnis aus."""
    try:
        env = os.environ.copy()
        env["GIT_TERMINAL_PROMPT"] = "0"
        env["GIT_ASKPASS"] = ""
        # Sicherstellen, dass Git-Hooks den laufenden Python-Interpreter priorisieren
        if sys.executable:
            env["ARCHON_PYTHON"] = sys.executable
            env["PYTHON_EXE"] = sys.executable
            py_dir = os.path.dirname(sys.executable)
            if py_dir:
                env["PATH"] = py_dir + os.pathsep + env.get("PATH", "")
        base_cmd = [
            "git",
            "-c", "safe.directory=*",
            "-c", "core.fileMode=false",
            "-c", "core.checkstat=minimal",
            "-c", "core.trustctime=false",
            "-c", "core.autocrlf=" + ("true" if sys.platform == "win32" else "input"),
            "-c", "core.fsmonitor=false",
            "-c", "gc.auto=0",
            "-c", "credential.helper=",
            "-c", "user.name=ArchonOS",
            "-c", "user.email=archon@local.internal"
        ]

        gh_token = env.get("GITHUB_TOKEN") or env.get("GH_TOKEN")
        if not gh_token:
            env_path = os.path.join(WORKSPACE_DIR, ".env")
            if os.path.exists(env_path):
                try:
                    with open(env_path, "r", encoding="utf-8") as f:
                        for line in f:
                            if line.startswith("GITHUB_TOKEN=") or line.startswith("GH_TOKEN="):
                                gh_token = line.strip().split("=", 1)[1].strip().strip('"').strip("'")
                                break
                except Exception as exc:
                    logger.error(f"[SystemUpdater] .env-Token-Lesefehler in _run_git — Git-Auth ggf. nicht nutzbar: {exc}")

        if gh_token:
            import base64
            auth_token = base64.b64encode(f"x-access-token:{gh_token}".encode()).decode()
            base_cmd.extend(["-c", f"http.extraHeader=AUTHORIZATION: basic {auth_token}"])

        is_posix = sys.platform != "win32"
        proc = subprocess.Popen(
            base_cmd + args,
            cwd=WORKSPACE_DIR,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
            start_new_session=is_posix,
        )
        try:
            stdout, stderr = proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            if is_posix:
                try:
                    # POSIX-only APIs; die Windows-Stubs deklarieren killpg/SIGKILL nicht.
                    posix_os: Any = os
                    posix_signal: Any = signal
                    posix_os.killpg(proc.pid, posix_signal.SIGKILL)
                except ProcessLookupError as exc:
                    logger.debug(f"[SystemUpdater] killpg: Prozessgruppe bereits beendet: {exc}")
            else:
                proc.kill()
            proc.communicate()
            return {"success": False, "stdout": "", "stderr": f"Git-Timeout nach {timeout}s.", "returncode": -2}
        return {
            "success": proc.returncode == 0,
            "stdout": (stdout or "").strip(),
            "stderr": (stderr or "").strip(),
            "returncode": proc.returncode
        }
    except FileNotFoundError:
        return {"success": False, "stdout": "", "stderr": "Git-Befehl nicht im PATH gefunden.", "returncode": -1}
    except Exception as e:
        return {"success": False, "stdout": "", "stderr": str(e), "returncode": -3}


def _read_git_head_native() -> Dict[str, str]:
    """Liest den aktuellen Git-Commit direkt aus dem .git-Ordner (funktioniert ohne git-Binary)."""
    git_dir = os.path.join(WORKSPACE_DIR, ".git")
    if not os.path.isdir(git_dir):
        return {"commit": "unknown", "branch": "unknown"}
    
    try:
        head_path = os.path.join(git_dir, "HEAD")
        with open(head_path, "r", encoding="utf-8") as f:
            ref = f.read().strip()
        
        branch = "detached"
        commit = ref
        if ref.startswith("ref: "):
            ref_rel = ref.split("ref: ")[1].strip()
            branch = os.path.basename(ref_rel)
            ref_file = os.path.join(git_dir, ref_rel.replace("/", os.sep))
            if os.path.exists(ref_file):
                with open(ref_file, "r", encoding="utf-8") as f:
                    commit = f.read().strip()
            else:
                # Packed refs prüfen
                packed = os.path.join(git_dir, "packed-refs")
                if os.path.exists(packed):
                    with open(packed, "r", encoding="utf-8") as f:
                        for line in f:
                            parts = line.strip().split()
                            if len(parts) == 2 and parts[1] == ref_rel:
                                commit = parts[0]
                                break
        return {"commit": commit[:12] if len(commit) >= 12 else commit, "full_commit": commit, "branch": branch}
    except Exception as e:
        return {"commit": "unknown", "branch": "unknown", "error": str(e)}


def parse_porcelain_status(stdout: str) -> List[Dict[str, str]]:
    """Parst die Ausgabe von `git status --porcelain` in strukturierte Datei-Objekte."""
    import re
    files = []
    for line in (stdout or "").splitlines():
        if not line.strip():
            continue
        m = re.match(r"^([ MADRCU?!]{1,2})\s+(.+)$", line)
        if m:
            code = m.group(1).strip()
            path = m.group(2).strip()
        else:
            parts = line.split(maxsplit=1)
            code = parts[0] if parts else "M"
            path = parts[1] if len(parts) > 1 else line.strip()

        if path.startswith('"') and path.endswith('"'):
            path = path[1:-1]
        
        label = "Geändert"
        color = "amber"
        if "??" in code:
            label = "Neu / Ungetrackt"
            color = "sky"
        elif "A" in code:
            label = "Hinzugefügt"
            color = "emerald"
        elif "D" in code:
            label = "Gelöscht"
            color = "rose"
        elif "R" in code:
            label = "Umbenannt"
            color = "purple"
        elif "M" in code:
            label = "Geändert"
            color = "amber"
            
        files.append({
            "code": code,
            "path": path,
            "label": label,
            "color": color
        })
    return files


@ttl_cache(seconds=120)
def get_local_changes() -> Dict[str, Any]:
    """Gibt detaillierte Informationen zu allen ungespeicherten lokalen Änderungen zurück."""
    status_check = _run_git(["status", "--porcelain"])
    dirty = bool(status_check["stdout"].strip()) if status_check["success"] else False
    changed_files = parse_porcelain_status(status_check["stdout"]) if dirty and status_check["success"] else []
    return {
        "status": "success",
        "has_local_changes": dirty,
        "total": len(changed_files),
        "files": changed_files
    }


def get_system_version_info() -> Dict[str, Any]:
    """Liest Versionsdaten aus config/version.json."""
    vpath = os.path.join(WORKSPACE_DIR, "config", "version.json")
    if os.path.exists(vpath):
        try:
            with open(vpath, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as exc:
            logger.debug(f"[SystemUpdater] Versionsdatei nicht lesbar, Fallback 'unbekannt': {exc}")
    return {"version": "unbekannt", "codename": ""}


def get_github_auth_info() -> Dict[str, Any]:
    """Prüft, ob auf dieser Instanz ein autorisierter GitHub Master-Push-Token vorliegt."""
    env = os.environ.copy()
    gh_token = env.get("GITHUB_TOKEN") or env.get("GH_TOKEN")
    if not gh_token:
        env_path = os.path.join(WORKSPACE_DIR, ".env")
        if os.path.exists(env_path):
            try:
                with open(env_path, "r", encoding="utf-8") as f:
                    for line in f:
                        if line.startswith("GITHUB_TOKEN=") or line.startswith("GH_TOKEN="):
                            gh_token = line.strip().split("=", 1)[1].strip().strip('"').strip("'")
                            break
            except Exception as exc:
                logger.error(f"[SystemUpdater] .env-Token-Lesefehler — GitHub-Auth ggf. nicht nutzbar: {exc}")

    settings_path = os.path.join(WORKSPACE_DIR, "settings.json")
    is_master = False
    allow_push = True
    owner = "michaelbeatman"
    if os.path.exists(settings_path):
        try:
            with open(settings_path, "r", encoding="utf-8") as sf:
                sdata = json.load(sf)
                gh_conf = sdata.get("github_sync", {})
                is_master = gh_conf.get("is_master", False)
                allow_push = gh_conf.get("allow_push", True)
                owner = gh_conf.get("owner", "michaelbeatman")
        except Exception as exc:
            logger.debug(f"[SystemUpdater] settings.json (github_sync) nicht lesbar, Defaults übernommen: {exc}")

    has_token = bool(gh_token and len(gh_token) > 8)
    can_push = bool(has_token and is_master and allow_push)
    
    masked = None
    if gh_token and has_token:
        masked = gh_token[:4] + "..." + gh_token[-4:]

    role_label = "👑 Michael (Master: Push autorisiert)" if can_push else "🔒 Read-Only Client (Push gesperrt)"
    return {
        "is_master": is_master,
        "can_push": can_push,
        "has_token": has_token,
        "token_masked": masked,
        "owner": owner,
        "role_label": role_label
    }


def calculate_next_version(current_ver: str, step: str = "subpatch") -> str:
    """
    Berechnet die nächste Version basierend auf dem gewählten Step:
    - 'none': Aktuelle Version bleibt unverändert
    - 'subpatch': +0.0.0.1 (z. B. v0.3.8 -> v0.3.8.1, v0.3.8.1 -> v0.3.8.2)
    - 'patch': +0.0.1 (z. B. v0.3.8 -> v0.3.9)
    - 'minor': +0.1.0 (z. B. v0.3.8 -> v0.4.0)
    """
    import re
    cur = (current_ver or "v0.3.8").strip()
    if not cur.startswith("v"):
        cur = f"v{cur}"

    if step == "none":
        return cur

    m4 = re.match(r"^v?(\d+)\.(\d+)\.(\d+)\.(\d+)$", cur)
    m3 = re.match(r"^v?(\d+)\.(\d+)\.(\d+)$", cur)

    if step == "subpatch":
        if m4:
            maj, minr, patch, sub = int(m4.group(1)), int(m4.group(2)), int(m4.group(3)), int(m4.group(4))
            return f"v{maj}.{minr}.{patch}.{sub + 1}"
        elif m3:
            maj, minr, patch = int(m3.group(1)), int(m3.group(2)), int(m3.group(3))
            return f"v{maj}.{minr}.{patch}.1"
        return f"{cur}.1"

    if step == "patch":
        if m4:
            maj, minr, patch, _ = int(m4.group(1)), int(m4.group(2)), int(m4.group(3)), int(m4.group(4))
            return f"v{maj}.{minr}.{patch + 1}"
        elif m3:
            maj, minr, patch = int(m3.group(1)), int(m3.group(2)), int(m3.group(3))
            return f"v{maj}.{minr}.{patch + 1}"
        return "v0.3.9"

    if step == "minor":
        m = m4 or m3
        if m:
            maj, minr = int(m.group(1)), int(m.group(2))
            return f"v{maj}.{minr + 1}.0"
        return "v0.4.0"

    return cur


def set_custom_version(target_version: Optional[str] = None, step: str = "custom", reason: str = "") -> Tuple[str, str]:
    """Setzt oder berechnet die Zielversion in config/version.json."""
    vpath = os.path.join(WORKSPACE_DIR, "config", "version.json")
    vdata = {}
    if os.path.exists(vpath):
        try:
            with open(vpath, "r", encoding="utf-8") as f:
                vdata = json.load(f)
        except Exception as exc:
            logger.debug(f"[SystemUpdater] Versionsdatei nicht lesbar, Bestandswerte übernommen: {exc}")

    cur_version = vdata.get("version", "v0.3.8")

    if target_version and target_version.strip():
        new_version = target_version.strip()
        if not new_version.startswith("v"):
            new_version = f"v{new_version}"
    elif step == "none":
        new_version = cur_version
    else:
        new_version = calculate_next_version(cur_version, step=step)

    vdata["previous_version"] = cur_version
    vdata["version"] = new_version
    vdata["released_at"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    if reason:
        vdata["last_bump_reason"] = reason

    os.makedirs(os.path.dirname(vpath), exist_ok=True)
    with open(vpath, "w", encoding="utf-8") as f:
        json.dump(vdata, f, indent=2, ensure_ascii=False)

    return cur_version, new_version


def _build_version_steps(sys_version: str) -> Dict[str, str]:
    """Berechnet alle Release-Schritt-Varianten fuer eine aktuelle Systemversion."""
    return {
        "none": sys_version,
        "subpatch": calculate_next_version(sys_version, "subpatch"),
        "patch": calculate_next_version(sys_version, "patch"),
        "minor": calculate_next_version(sys_version, "minor")
    }


def get_local_update_status() -> Dict[str, Any]:
    """Liefert lokale Versions-, Commit- und Berechtigungsdaten sofort ohne langsamen Git-Status/Fetch."""
    vinfo = get_system_version_info()
    sys_version = vinfo.get("version", "unbekannt")
    sys_codename = vinfo.get("codename", "")
    version_steps = _build_version_steps(sys_version)
    next_version = version_steps["subpatch"]
    auth = get_github_auth_info()

    native = _read_git_head_native()
    raw_commit = native.get("commit", "unknown")
    current_commit = raw_commit[:7] if raw_commit and raw_commit != "unknown" else "unknown"
    branch = native.get("branch", "main")

    last_commit_info = ""
    last_log = _run_git(["log", "-1", "--format=%cd (%cr) · %s", "--date=short"], timeout=3)
    if last_log["success"] and last_log["stdout"]:
        last_commit_info = last_log["stdout"]

    return {
        "status": "local_only",
        "local_only": True,
        "version": sys_version,
        "version_codename": sys_codename,
        "next_version": next_version,
        "version_steps": version_steps,
        "auth": auth,
        "current_commit": current_commit,
        "branch": branch,
        "last_commit_info": last_commit_info,
        "message": "Lokale Versionsdaten geladen. GitHub-Abgleich läuft..."
    }


def _parse_version_tuple(ver_str: str) -> Tuple[int, ...]:
    """Wandelt z. B. 'v0.5.2.3' in (0, 5, 2, 3) für sauberen Semver-Vergleich um."""
    cleaned = (ver_str or "").strip().lstrip("vV")
    parts: List[int] = []
    for token in cleaned.split("."):
        digits = "".join(ch for ch in token if ch.isdigit())
        if digits:
            parts.append(int(digits))
        else:
            break
    return tuple(parts) if parts else (0,)


def _read_remote_version_from_origin(branch: str = "main") -> Optional[str]:
    """Liest die auf GitHub (origin/<branch>) liegende Archon-Version aus config/version.json."""
    show_res = _run_git(["show", f"origin/{branch}:config/version.json"], timeout=5)
    if show_res["success"] and show_res["stdout"]:
        try:
            rdata = json.loads(show_res["stdout"])
            rver = str(rdata.get("version") or "").strip()
            if rver:
                return rver
        except Exception as exc:
            logger.debug(f"[SystemUpdater] Remote-Version nicht lesbar (origin): {exc}")
    return None


GITHUB_API_BASE = "https://api.github.com"
_CONTAINER_NO_GIT_HINT = (
    "Dieser Archon-Container laeuft aus dem gebauten Image ohne .git "
    "(P0-11: kein ./:/app-Mount, read_only). Git-Pull und Release-Push "
    "laufen auf dem Host im Projektverzeichnis; danach "
    "`docker compose up -d --build archon-os`."
)


def _has_git_repo() -> bool:
    """True, wenn WORKSPACE_DIR ein Git-Arbeitsverzeichnis ist (.git Ordner oder Datei)."""
    return os.path.exists(os.path.join(WORKSPACE_DIR, ".git"))


def _get_github_token() -> str:
    """GitHub-Token aus ENV (GITHUB_TOKEN/GH_TOKEN), Fallback .env im Workspace."""
    tok = (os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or "").strip()
    if tok:
        return tok
    env_path = os.path.join(WORKSPACE_DIR, ".env")
    if os.path.exists(env_path):
        try:
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    if line.startswith("GITHUB_TOKEN=") or line.startswith("GH_TOKEN="):
                        return line.strip().split("=", 1)[1].strip().strip('"').strip("'")
        except Exception as exc:
            logger.error(f"[SystemUpdater] .env-Token-Lesefehler (GitHub-API): {exc}")
    return ""


def _github_repo_slug() -> str:
    """owner/repo fuer die GitHub-API: ENV ARCHON_GITHUB_REPO > settings.github_sync > Default."""
    env_slug = (os.environ.get("ARCHON_GITHUB_REPO") or "").strip()
    if env_slug and "/" in env_slug:
        return env_slug
    owner, repo = "michaelbeatman", "ARCHON-OS"
    settings_path = os.path.join(WORKSPACE_DIR, "settings.json")
    if os.path.exists(settings_path):
        try:
            with open(settings_path, "r", encoding="utf-8") as sf:
                gh_conf = (json.load(sf) or {}).get("github_sync", {}) or {}
            owner = str(gh_conf.get("owner") or owner)
            repo = str(gh_conf.get("repo") or repo)
        except Exception as exc:
            logger.debug(f"[SystemUpdater] settings.json (github_sync) nicht lesbar: {exc}")
    return f"{owner}/{repo}"


def _github_api_get(path: str, raw: bool = False, timeout: int = 8) -> Tuple[bool, Any, str]:
    """GET gegen die GitHub-REST-API. Rueckgabe: (ok, daten, fehlertext). Token wird nie geloggt."""
    import urllib.error
    import urllib.request

    headers = {
        "User-Agent": "ArchonOS-SystemUpdater",
        "Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    token = _get_github_token()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{GITHUB_API_BASE}{path}", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # nosec B310
            body = resp.read().decode("utf-8", errors="replace")
        return True, (body if raw else json.loads(body)), ""
    except urllib.error.HTTPError as exc:
        hint = {401: "Token ungueltig", 403: "Rate-Limit oder fehlende Rechte", 404: "Repo/Ref nicht gefunden"}.get(exc.code, "")
        return False, None, f"GitHub-API HTTP {exc.code} {exc.reason}" + (f" ({hint})" if hint else "")
    except Exception as exc:
        return False, None, f"GitHub-API nicht erreichbar: {type(exc).__name__}: {exc}"


def _get_update_status_via_api(
    sys_version: str,
    sys_codename: str,
    version_steps: Dict[str, str],
    next_version: str,
    auth: Dict[str, Any],
    branch: str = "main",
) -> Dict[str, Any]:
    """Option A: Update-Check ohne lokales .git ueber die GitHub-REST-API (Container-Betrieb)."""
    slug = _github_repo_slug()
    build_commit = (os.environ.get("ARCHON_BUILD_COMMIT") or "").strip()
    current_commit = build_commit[:7] if build_commit else "Image-Build"
    base = {
        "source": "github_api",
        "git_available": False,
        "version": sys_version,
        "version_codename": sys_codename,
        "next_version": next_version,
        "version_steps": version_steps,
        "auth": auth,
        "current_commit": current_commit,
        "branch": f"{branch} · Remote: {slug}",
        "last_commit_info": f"Container-Image {sys_version} (kein lokales .git)",
        "has_local_changes": False,
        "changed_files_count": 0,
        "changed_files": [],
        "push_hint": _CONTAINER_NO_GIT_HINT,
    }

    ok, head, err_head = _github_api_get(f"/repos/{slug}/commits/{branch}")
    if not ok or not isinstance(head, dict):
        return {
            **base,
            "status": "offline_or_error",
            "update_available": None,
            "commits_behind": None,
            "incoming_commits": [],
            "remote_commit": None,
            "remote_version": None,
            "verification": {"version": False, "compare": False},
            "message": f"Konnte GitHub nicht abfragen: {err_head or 'unerwartete API-Antwort'}",
        }

    remote_sha = str(head.get("sha") or "")
    remote_commit: Optional[str] = remote_sha[:7] if remote_sha else None

    # D12-H4: Jeden Teilabruf einzeln auswerten. Ein fehlgeschlagener Abruf
    # darf nie als "auf dem neuesten Stand" (update_available=False) quittiert
    # werden — dann ist der Status unbekannt (None).
    verification_errors: List[str] = []
    ok_v, vtext, err_v = _github_api_get(
        f"/repos/{slug}/contents/config/version.json?ref={branch}", raw=True,
    )
    remote_version: Optional[str] = None
    version_newer: Optional[bool] = None
    if not ok_v or not vtext:
        verification_errors.append(f"version.json: {err_v or 'leere Antwort'}")
    else:
        try:
            rver = str((json.loads(vtext) or {}).get("version") or "").strip()
            if rver:
                remote_version = rver
            else:
                verification_errors.append("version.json: kein version-Feld")
        except Exception as exc:
            verification_errors.append(f"version.json: {type(exc).__name__}: {exc}")
    if remote_version is not None:
        version_newer = _parse_version_tuple(remote_version) > _parse_version_tuple(sys_version)
        if version_newer:
            logger.debug(f"[SystemUpdater] Remote-Version (API): {remote_version}")

    # Commits seit lokalem Build: bevorzugt exakter Build-Commit, sonst Release-Tag der lokalen Version.
    commits_behind: Optional[int] = None
    incoming: List[str] = []
    compare_ok = False
    compare_base = build_commit or (sys_version if sys_version.startswith("v") else "")
    if not compare_base:
        verification_errors.append("compare: kein lokaler Build-Commit/Release-Tag als Basis")
    else:
        ok_c, cmp_data, err_c = _github_api_get(f"/repos/{slug}/compare/{compare_base}...{branch}")
        if not ok_c or not isinstance(cmp_data, dict):
            verification_errors.append(f"compare: {err_c or 'unerwartete API-Antwort'}")
        else:
            compare_ok = True
            commits_behind = int(cmp_data.get("ahead_by") or 0)
            for c in list(cmp_data.get("commits") or [])[-10:][::-1]:
                msg = str(((c.get("commit") or {}).get("message") or "")).splitlines()[0][:120]
                incoming.append(f"{str(c.get('sha') or '')[:7]} {msg}".strip())

    verification = {"version": remote_version is not None, "compare": compare_ok}
    if verification_errors:
        return {
            **base,
            "status": "partial",
            "remote_version": remote_version,
            "version_newer": version_newer,
            "update_available": None,
            "remote_commit": remote_commit,
            "commits_behind": commits_behind,
            "incoming_commits": incoming,
            "verification": verification,
            "verification_errors": verification_errors,
            "message": "Update-Status nicht verifiziert: " + "; ".join(verification_errors),
        }

    has_update = bool(version_newer) or int(commits_behind or 0) > 0
    if version_newer:
        message = f"Neue Archon-Version {remote_version} auf GitHub verfügbar (via GitHub-API)."
    elif int(commits_behind or 0) > 0:
        message = f"{commits_behind} neue Commits auf GitHub verfügbar (via GitHub-API)."
    else:
        message = "System ist auf dem neuesten Stand (via GitHub-API)."

    return {
        **base,
        "status": "success",
        "remote_version": remote_version,
        "version_newer": version_newer,
        "update_available": has_update,
        "remote_commit": remote_commit,
        "commits_behind": commits_behind,
        "incoming_commits": incoming,
        "verification": verification,
        "message": message,
    }


@ttl_cache(seconds=60)
def get_update_status() -> Dict[str, Any]:
    """Prüft, ob auf dem Remote-Repository (GitHub) neue Commits vorliegen."""
    vinfo = get_system_version_info()
    sys_version = vinfo.get("version", "unbekannt")
    sys_codename = vinfo.get("codename", "")
    version_steps = _build_version_steps(sys_version)
    next_version = version_steps["subpatch"]
    auth = get_github_auth_info()

    # Option A: Container ohne .git (P0-11) -> GitHub-REST-API statt `git fetch`.
    if not _has_git_repo():
        return _get_update_status_via_api(sys_version, sys_codename, version_steps, next_version, auth)

    native = _read_git_head_native()
    current_commit = native.get("commit", "unknown")
    branch = native.get("branch", "main")

    git_check = _run_git(["rev-parse", "--short", "HEAD"])
    if git_check["success"] and git_check["stdout"]:
        current_commit = git_check["stdout"]

    # Letzter Commit Text
    last_log = _run_git(["log", "-1", "--format=%cd (%cr) · %s", "--date=short"])
    last_commit_info = last_log["stdout"] if last_log["success"] else "Keine Commit-Details"

    # Git Status (Ungespeicherte lokale Änderungen?)
    status_check = _run_git(["status", "--porcelain"])
    dirty = bool(status_check["stdout"].strip()) if status_check["success"] else False
    changed_files = parse_porcelain_status(status_check["stdout"]) if dirty and status_check["success"] else []
    changed_files_count = len(changed_files)

    # Remote Fetch ausführen
    fetch_res = _run_git(["fetch", "origin", "main"], timeout=30)
    if not fetch_res["success"]:
        return {
            "status": "offline_or_error",
            "version": sys_version,
            "version_codename": sys_codename,
            "next_version": next_version,
            "version_steps": version_steps,
            "auth": auth,
            "update_available": False,
            "current_commit": current_commit,
            "branch": branch,
            "last_commit_info": last_commit_info,
            "has_local_changes": dirty,
            "changed_files_count": changed_files_count,
            "changed_files": changed_files,
            "commits_behind": 0,
            "incoming_commits": [],
            "message": f"Konnte GitHub nicht abfragen: {fetch_res['stderr'] or 'Netzwerk/Auth-Problem'}"
        }

    # Commits Behind berechnen
    behind_res = _run_git(["rev-list", "--count", "HEAD..origin/main"])
    commits_behind = 0
    if behind_res["success"] and behind_res["stdout"].isdigit():
        commits_behind = int(behind_res["stdout"])

    incoming = []
    if commits_behind > 0:
        log_res = _run_git(["log", "HEAD..origin/main", "--oneline", "-n", "10"])
        if log_res["success"] and log_res["stdout"]:
            incoming = log_res["stdout"].splitlines()

    remote_head_res = _run_git(["rev-parse", "--short", "origin/main"])
    remote_commit = remote_head_res["stdout"] if remote_head_res["success"] else "unknown"

    remote_version = _read_remote_version_from_origin("main") or sys_version
    version_newer = _parse_version_tuple(remote_version) > _parse_version_tuple(sys_version)
    has_update = (commits_behind > 0) or version_newer

    return {
        "status": "success",
        "version": sys_version,
        "remote_version": remote_version,
        "version_newer": version_newer,
        "version_codename": sys_codename,
        "next_version": next_version,
        "version_steps": version_steps,
        "auth": auth,
        "update_available": has_update,
        "current_commit": current_commit,
        "remote_commit": remote_commit,
        "branch": branch,
        "last_commit_info": last_commit_info,
        "commits_behind": commits_behind,
        "incoming_commits": incoming,
        "has_local_changes": dirty,
        "changed_files_count": changed_files_count,
        "changed_files": changed_files,
        "message": (
            f"Neue Archon-Version {remote_version} ({commits_behind} Commits) auf GitHub verfügbar."
            if version_newer
            else (f"{commits_behind} neue Commits verfügbar." if commits_behind > 0 else "System ist auf dem neuesten Stand.")
        ),
    }


def backup_sqlite_safe(src_path: str, dst_path: str) -> bool:
    """Konsistentes SQLite Online-Backup via Backup-API (auch bei WAL und aktiven Schreibern)."""
    src = dst = None
    try:
        src = sqlite3.connect(f"file:{src_path}?mode=ro", uri=True, timeout=15.0)
        dst = sqlite3.connect(dst_path)
        with dst:
            src.backup(dst, pages=100, sleep=0.01)
        return True
    except Exception as e:
        print(f"[SystemUpdater] Backup-Fehler bei {src_path}: {e}", file=sys.stderr)
        return False
    finally:
        if dst:
            try:
                dst.close()
            except Exception as e:
                logger.warning("Fehler beim Schliessen der Ziel-Datenbankverbindung: %s", e, exc_info=True)
        if src:
            try:
                src.close()
            except Exception as e:
                logger.warning("Fehler beim Schliessen der Quell-Datenbankverbindung: %s", e, exc_info=True)


def create_snapshot(tag: str = "pre_update") -> Dict[str, Any]:
    """Erstellt einen vollständigen Snapshot aller Datenbanken und Konfigurationsdateien."""
    ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    snapshot_id = f"{tag}_{ts}"
    target_dir = os.path.join(SNAPSHOT_DIR, snapshot_id)
    os.makedirs(target_dir, exist_ok=True)

    backed_dbs = []
    backed_configs = []

    # 1. Datenbanken sichern
    for db_path in all_db_targets():
        if not os.path.exists(db_path):
            continue
        db_name = os.path.basename(db_path)
        dst_path = os.path.join(target_dir, db_name)
        ok = backup_sqlite_safe(db_path, dst_path)
        if ok and os.path.exists(dst_path):
            backed_dbs.append({"name": db_name, "size_bytes": os.path.getsize(dst_path)})

    # 2. Configs sichern
    for cfg_path in CONFIG_TARGETS:
        if not os.path.exists(cfg_path):
            continue
        cfg_name = os.path.basename(cfg_path)
        dst_path = os.path.join(target_dir, cfg_name)
        try:
            shutil.copy2(cfg_path, dst_path)
            backed_configs.append({"name": cfg_name, "size_bytes": os.path.getsize(dst_path)})
        except Exception as e:
            print(f"[SystemUpdater] Config copy error {cfg_name}: {e}", file=sys.stderr)

    # 3. Metadaten schreiben
    meta = {
        "snapshot_id": snapshot_id,
        "tag": tag,
        "created_at": datetime.datetime.now().isoformat(),
        "git_commit": _read_git_head_native().get("commit", "unknown"),
        "databases": backed_dbs,
        "configs": backed_configs
    }
    with open(os.path.join(target_dir, "snapshot_meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)

    return {
        "status": "success",
        "snapshot_id": snapshot_id,
        "target_dir": target_dir,
        "databases": backed_dbs,
        "configs": backed_configs
    }


def list_snapshots() -> List[Dict[str, Any]]:
    """Gibt alle vorhandenen Snapshots sortiert nach Erstellungszeitpunkt zurück."""
    if not os.path.exists(SNAPSHOT_DIR):
        return []
    
    items = []
    for d in sorted(os.listdir(SNAPSHOT_DIR), reverse=True):
        full_d = os.path.join(SNAPSHOT_DIR, d)
        if not os.path.isdir(full_d):
            continue
        meta_file = os.path.join(full_d, "snapshot_meta.json")
        if os.path.exists(meta_file):
            try:
                with open(meta_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    items.append(data)
            except Exception:
                items.append({"snapshot_id": d, "tag": "unknown", "created_at": d})
        else:
            items.append({"snapshot_id": d, "tag": "raw", "created_at": d})
    return items


@keep_runtime_files(WORKSPACE_DIR)
def apply_update(make_backup: bool = True) -> Dict[str, Any]:
    """
    Führt das System-Update auf dem Server aus:
    1. Erstellt Pre-Update-Snapshot (DBs + Configs)
    2. Führt 'git pull origin main --rebase' aus
    3. Triggert Uvicorn Code-Reload
    """
    if not _has_git_repo():
        return {
            "status": "unsupported_in_container",
            "step": "git_pull",
            "message": f"Update im Container nicht moeglich. {_CONTAINER_NO_GIT_HINT}",
            "snapshot": None,
        }
    snapshot_info = None
    if make_backup:
        snapshot_info = create_snapshot(tag="pre_update")

    # 0. Temporär --skip-worktree Flags auf Config-Dateien aufheben, damit Stash und Pull greifen
    config_protect = ["settings.json", "agent_profiles.json", "config/kanban_meta.json"]
    for cf in config_protect:
        _run_git(["update-index", "--no-skip-worktree", cf])

    # Stash falls lokale temporäre Änderungen existieren
    stash_run = False
    status_chk = _run_git(["status", "--porcelain"])
    if status_chk["success"] and status_chk["stdout"].strip():
        stash_res = _run_git(["stash", "push", "-u", "-m", "Auto-stash vor Archon System-Update"])
        stash_run = stash_res["success"]

    # Git Pull Rebase
    pull_res = _run_git(["pull", "origin", "main", "--rebase"], timeout=60)
    if not pull_res["success"]:
        # Rebase abort falls ein Konflikt entstand
        _run_git(["rebase", "--abort"])
        if stash_run:
            _run_git(["stash", "pop"])
        for cf in config_protect:
            _run_git(["update-index", "--skip-worktree", cf])
        return {
            "status": "error",
            "step": "git_pull",
            "message": f"Git Pull fehlgeschlagen: {pull_res['stderr'] or pull_res['stdout']}",
            "snapshot": snapshot_info
        }

    # Stash zurückholen falls vorhanden
    if stash_run:
        pop_res = _run_git(["stash", "pop"])
        if not pop_res["success"]:
            # Bei Stash-Konflikten in Configs: lokale/Snapshot-Stände priorisieren und Index bereinigen
            for cf in config_protect:
                _run_git(["checkout", "--theirs", "--", cf])
                _run_git(["reset", "HEAD", "--", cf])
            # Verbleibende unmerged Dateien auflösen (Upstream-Stand behalten), damit kein UU-Zustand bleibt
            unmerged = _run_git(["diff", "--name-only", "--diff-filter=U"])
            if unmerged["success"] and unmerged["stdout"].strip():
                for uf in unmerged["stdout"].splitlines():
                    uf = uf.strip()
                    if uf:
                        _run_git(["checkout", "--ours", "--", uf])
                        _run_git(["reset", "HEAD", "--", uf])
            _run_git(["stash", "drop"])

    # Configs wieder vor versehentlichem Überschreiben schützen
    for cf in config_protect:
        _run_git(["update-index", "--skip-worktree", cf])

    new_native = _read_git_head_native()
    new_commit = new_native.get("commit", "unknown")

    invalidate(get_update_status)
    invalidate(get_local_changes)

    # Der Produktions-Container laeuft ohne `--reload` (siehe Dockerfile): ein
    # main.py-Touch erreichte ihn nie. Das Update ist am Host angewendet, der
    # Prozess muss neu gestartet werden. `status` bleibt absichtlich "success",
    # damit der bestehende Aufrufer den Reload-Task weiterhin plant.
    #
    # 10-01: "angewendet" heisst NICHT "laeuft". Hier wird nur der Startzustand
    # gemeldet; Liveness-Verifikation + Auto-Rollback laufen in
    # `schedule_delayed_reload`, nachdem der Neustart ausgeloest wurde.
    return {
        "status": "success",
        "new_commit": new_commit,
        "snapshot": snapshot_info,
        "git_output": pull_res["stdout"],
        "restart_required": True,
        "reload_mode": "restart_required",
        "health_verification": "ausstehend (schedule_delayed_reload)",
        "message": f"Update auf Commit {new_commit} angewendet. Container-Neustart erforderlich (kein uvicorn --reload im Produktions-Image)."
    }


def schedule_delayed_reload(delay: float = 2.0, snapshot_id: Optional[str] = None) -> Dict[str, Any]:
    """Markiert den Neustartbedarf und fuehrt ihn nur explizit freigegeben aus.

    Das fruehere `os.utime(main.py)` war ein Reload-Signal fuer einen
    uvicorn `--reload`-Prozess. Das Produktions-Image startet ohne `--reload`;
    der Touch war damit wirkungslos. Jetzt: ehrlicher Status + optionaler,
    dokumentierter Container-Restart (nur mit ARCHON_ALLOW_SELF_RESTART=true).

    10-01 (Health-Gated Auto-Rollback): ein erfolgreicher Neustart ist KEIN
    Erfolgsnachweis. Liegt ein ``snapshot_id`` vor, wird nach dem Neustart
    ``/livez`` bis zu 3x geprueft; ohne ``200 + alive: true`` wird der Snapshot
    automatisch zurueckgerollt (``rolled_back``/``rollback_failed``) — nie
    „success". Ohne ``snapshot_id`` bleibt der alte Vertrag unveraendert.
    """
    import time
    time.sleep(delay)
    main_file = os.path.join(WORKSPACE_DIR, "main.py")
    try:
        os.utime(main_file, None)
    except Exception as exc:
        logger.debug(f"[SystemUpdater] main.py-Touch (nur noch Informationssignal) fehlgeschlagen: {exc}")

    allow_restart = str(os.environ.get("ARCHON_ALLOW_SELF_RESTART", "")).strip().lower() in ("1", "true", "yes", "on")
    if not allow_restart:
        msg = ("Restart erforderlich: ARCHON_ALLOW_SELF_RESTART=true setzen und "
               "im Projektverzeichnis `docker compose restart archon-os` ausfuehren "
               "(fuer Codeaenderungen ggf. `docker compose up -d --build archon-os`).")
        logger.warning("[SystemUpdater] %s", msg)
        result: Dict[str, Any] = {"status": "restart_required", "restarted": False, "message": msg}
        if snapshot_id:
            result["health_verification"] = "nicht_ausgefuehrt"
            result["rollback"] = "nicht_ausgeloest (kein Neustart erfolgt)"
        return result

    # Ab hier wird tatsaechlich neu gestartet: Health-Ergebnis entscheidet.
    if snapshot_id:
        gate = _restart_with_health_gate(snapshot_id)
        _log = logger.info if gate["status"] == "verified_success" else logger.error
        _log("[SystemUpdater] Neustart-Health: %s", gate.get("health_detail") or gate.get("message"))
        return gate

    try:
        proc = subprocess.run(
            ["docker", "compose", "restart", "archon-os"],
            cwd=WORKSPACE_DIR,
            capture_output=True,
            text=True,
            timeout=60,
        )
        success = proc.returncode == 0
        msg = (proc.stdout or proc.stderr or "").strip()[-500:]
        if success:
            logger.info("[SystemUpdater] Container 'archon-os' neu gestartet.")
            return {"status": "restarted", "restarted": True, "message": msg}
        logger.error("[SystemUpdater] Container-Restart fehlgeschlagen: %s", msg)
        return {"status": "error", "restarted": False, "message": msg}
    except Exception as exc:
        logger.error("[SystemUpdater] Container-Restart nicht moeglich: %s", exc)
        return {"status": "error", "restarted": False, "message": str(exc)}


def _restart_with_health_gate(snapshot_id: str) -> Dict[str, Any]:
    """10-01: Neustart + `/livez`-Verifikation + automatischer Rollback.

    Ein fehlgeschlagener Restart-Befehl wird nicht still verschluckt, sondern
    als ``restart_error`` im Ergebnis gefuehrt. Scheitern Restart UND
    Health-Probe, rollt derselbe Pfad zurueck — die Instanz bleibt dann auf
    dem alten Stand statt tot zu sein.
    """
    from backend import update_health_gate as _gate

    restart_result: Dict[str, Any] = {}

    def _restart() -> None:
        proc = subprocess.run(
            ["docker", "compose", "restart", "archon-os"],
            cwd=WORKSPACE_DIR, capture_output=True, text=True, timeout=60,
        )
        restart_result["returncode"] = proc.returncode
        restart_result["output"] = (proc.stdout or proc.stderr or "").strip()[-500:]
        if proc.returncode != 0:
            raise RuntimeError(f"docker compose restart exit {proc.returncode}: {restart_result['output']}")

    result = _gate.restart_and_verify_or_rollback(
        snapshot_id, restart_fn=_restart,
        health_fn=_gate.verify_post_update_health, rollback_fn=rollback_snapshot,
    )
    result["restarted"] = "restart_error" not in result
    result["restart_detail"] = restart_result
    if result["status"] == "verified_success":
        result["message"] = (
            f"Neustart auf Snapshot-Basis {snapshot_id} verifiziert "
            f"(/livez 200 + alive=true); kein Rollback noetig."
        )
    invalidate(get_update_status)
    invalidate(get_local_changes)
    return result


@keep_runtime_files(WORKSPACE_DIR)
def push_changes(commit_message: Optional[str] = None, custom_version: Optional[str] = None, version_step: str = "custom") -> Dict[str, Any]:
    """
    Sammelt alle lokalen Änderungen ein, wendet die gewünschte Version an,
    prüft Master-Autorisierung, committet und pusht zu GitHub origin/main inklusive Release-Tag.
    """
    if not _has_git_repo():
        return {
            "status": "unsupported_in_container",
            "message": f"Release-Push im Container nicht moeglich. {_CONTAINER_NO_GIT_HINT}",
        }
    auth = get_github_auth_info()
    if not auth["can_push"]:
        return {
            "status": "forbidden",
            "message": "Push verweigert: Diese Instanz ist als Read-Only Client konfiguriert oder besitzt keinen autorisierten GitHub Master-Token. Nur Michael darf Releases auf GitHub pushen."
        }

    status_chk = _run_git(["status", "--porcelain"])
    if not status_chk["success"]:
        return {"status": "error", "message": f"Git Status fehlgeschlagen: {status_chk['stderr']}"}

    dirty = bool(status_chk["stdout"].strip())
    if not dirty:
        invalidate(get_update_status)
        invalidate(get_local_changes)
        return {"status": "nothing_to_commit", "message": "Keine neuen lokalen Aenderungen zum Veroeffentlichen vorhanden."}

    # 1. Flexible Versionierung (Benutzer-Eingabe oder Step)
    user_note = commit_message.strip() if commit_message else ""
    old_ver, new_ver = set_custom_version(target_version=custom_version, step=version_step, reason=user_note)
    _sync_script = os.path.join(WORKSPACE_DIR, "scripts", "sync_release_artifacts.py")
    if os.path.isfile(_sync_script):
        subprocess.run([sys.executable, _sync_script, old_ver, new_ver], cwd=WORKSPACE_DIR, check=False, timeout=60)

    # 2. git add -A (inklusive aktualisierter config/version.json + Doku/Compose/Site)
    add_res = _run_git(["add", "-A"])
    if not add_res["success"]:
        return {"status": "error", "message": f"Git Add fehlgeschlagen: {add_res['stderr']}"}

    # 3. git commit -m
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    if user_note:
        msg = f"Release {new_ver}: {user_note}"
    else:
        msg = f"Release {new_ver}: Dev-Sync {ts}"

    commit_res = _run_git(["commit", "-m", msg])
    if not commit_res["success"]:
        return {"status": "error", "message": f"Git Commit fehlgeschlagen: {commit_res['stderr'] or commit_res['stdout']}"}

    # 4. Release-Tag setzen
    tag_res = {"success": True}
    if new_ver != old_ver:
        tag_res = _run_git(["tag", "-a", new_ver, "-m", f"Release {new_ver}: {msg}"])
    if not tag_res["success"]:
        _run_git(["tag", "-f", "-a", new_ver, "-m", f"Release {new_ver}: {msg}"])

    # 4b. Gate-Pins auf den Release-Commit nachziehen, damit CI-Pin-Tests gruen bleiben
    if os.path.isfile(_sync_script):
        pin_run = subprocess.run([sys.executable, _sync_script, "--pins"], cwd=WORKSPACE_DIR, check=False, timeout=30)
        if pin_run.returncode == 0:
            _run_git(["add", "config/architecture_budget.json", "docs/system/ARCHITECTURE_BUDGET_2026.md",
                      "tests/test_fix_all_m9_ci.py", "tests/test_m10_docs_fixes.py", "tests/test_open_domain09_boundaries.py"])
            _run_git(["commit", "-m", f"chore(gates): Pins nach Release {new_ver} nachgezogen"])

    # 5. Pull rebase to ensure clean linear history
    pull_res = _run_git(["pull", "origin", "main", "--rebase"], timeout=60)
    if not pull_res["success"]:
        _run_git(["rebase", "--abort"], timeout=30)
        return {"status": "error", "message": f"Git Pull Rebase vor Push fehlgeschlagen: {pull_res['stderr'] or pull_res['stdout']}"}

    # 6. Git Push mit Tags
    push_res = _run_git(["push", "origin", "main", "--tags"], timeout=60)
    if not push_res["success"]:
        # Fallback: Push Branch zuerst, dann Tag einzeln
        push_branch = _run_git(["push", "origin", "main"], timeout=60)
        if not push_branch["success"]:
            return {"status": "error", "message": f"Git Push fehlgeschlagen: {push_branch['stderr']}"}
        _run_git(["push", "origin", new_ver], timeout=30)

    new_head = _read_git_head_native().get("commit", "unknown")
    invalidate(get_update_status)
    invalidate(get_local_changes)
    return {
        "status": "success",
        "commit": new_head,
        "version": new_ver,
        "previous_version": old_ver,
        "commit_message": msg,
        "message": f"Release {new_ver} erfolgreich zu GitHub hochgeladen (Commit {new_head})!"
    }


def rollback_snapshot(snapshot_id: str) -> Dict[str, Any]:
    """Stellt Datenbanken und Konfigurationsdateien aus einem Snapshot wieder her.

    C07-Pfad: .db-Ziele laufen ueber denselben Cross-Prozess-Gate und dieselbe
    quick_check-Verifikation wie db_backup_manager.restore_backup(). Bei einem
    einzigen Teilfehler ist der Gesamtstatus "error" (vorher still "success").
    """
    source_dir = os.path.join(SNAPSHOT_DIR, snapshot_id)
    if not os.path.exists(source_dir):
        return {"status": "error", "message": f"Snapshot {snapshot_id} existiert nicht."}

    import tempfile

    from backend import db_backup_manager as _dbbm  # C07: gleicher Gate wie Restore

    restored = []
    verified = []
    pre_restores: list[str] = []
    rollbacks: list[str] = []
    errors = []
    for fname in sorted(os.listdir(source_dir)):
        if fname == "snapshot_meta.json":
            continue
        src = os.path.join(source_dir, fname)
        if not os.path.isfile(src):
            continue

        # Prüfe Zielpfad über zentrale DB-SSOT (inkl. /opt/data, ~/.hermes, data/)
        if fname.endswith(".db"):
            if fname == "agent_os.db" or os.path.exists(os.path.join(WORKSPACE_DIR, fname)):
                target_path = os.path.join(WORKSPACE_DIR, fname)
            else:
                target_path = _resolve_updater_db(fname, f"~/.hermes/{fname}")
        else:
            target_path = os.path.join(WORKSPACE_DIR, fname)

        tmp_path = None
        pre_path = None
        try:
            if fname.endswith(".db"):
                parent = os.path.dirname(target_path) or WORKSPACE_DIR
                os.makedirs(parent, exist_ok=True)
                fd, tmp_path = tempfile.mkstemp(prefix=".rollback_", suffix=".db", dir=parent)
                os.close(fd)
                shutil.copy2(src, tmp_path)

                # Lock über die gesamte Austausch- und verify-Phase halten.
                with _dbbm._RESTORE_LOCK, _dbbm._restore_gate(target_path):
                    # R-B1 (Re-Audit D03): derselbe fail-closed Pfad wie
                    # db_backup_manager.restore_backup(): pre_restore-Kopie der
                    # Live-DB, Snapshot-Verifikation VOR os.replace() (inkl.
                    # FK-Check), Post-Condition und echter Rollback bei Fehler.
                    if os.path.exists(target_path):
                        _stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
                        pre_path = target_path + f".pre_restore.{_stamp}"
                        src_ro = sqlite3.connect(f"file:{target_path}?mode=ro", uri=True, timeout=5.0)
                        try:
                            with sqlite3.connect(pre_path, timeout=10.0) as pre_conn:
                                src_ro.backup(pre_conn)
                        finally:
                            src_ro.close()
                        pre_restores.append(pre_path)

                    recheck = sqlite3.connect(f"file:{tmp_path}?mode=ro", uri=True, timeout=5.0)
                    try:
                        _dbbm._verify_snapshot(recheck, f"Rollback-Snapshot {fname} (pre-replace)")
                    finally:
                        recheck.close()

                    for suffix in ("-wal", "-shm", "-journal"):
                        sidecar = target_path + suffix
                        if os.path.exists(sidecar):
                            try:
                                os.remove(sidecar)
                            except OSError as exc:
                                raise RuntimeError(f"Sidecar {sidecar} nicht entfernbar: {exc}") from exc
                    os.replace(tmp_path, target_path)

                    try:
                        verify = sqlite3.connect(f"file:{target_path}?mode=ro", uri=True, timeout=5.0)
                        try:
                            _dbbm._verify_snapshot(verify, f"Rollback-Ziel {fname} (post-replace)")
                        finally:
                            verify.close()
                    except (sqlite3.Error, RuntimeError) as exc:
                        rollback_ok = False
                        if pre_path and os.path.isfile(pre_path):
                            try:
                                for suffix in ("-wal", "-shm", "-journal"):
                                    sidecar = target_path + suffix
                                    if os.path.exists(sidecar):
                                        os.remove(sidecar)
                                os.replace(pre_path, target_path)
                                rollback_ok = True
                                rollbacks.append(fname)
                            except OSError as rb_exc:
                                logger.error("[SystemUpdater] Rollback von %s fehlgeschlagen: %s", pre_path, rb_exc)
                        raise RuntimeError(
                            f"Rollback-Verifikation fehlgeschlagen: {exc}. "
                            f"Rollback {'erfolgreich' if rollback_ok else 'FEHLGESCHLAGEN'}."
                        ) from exc
                    verified.append(fname)
            else:
                shutil.copy2(src, target_path)
            restored.append(fname)
        except Exception as e:
            errors.append(f"{fname}: {e}")
            print(f"[SystemUpdater] Rollback Fehler für {fname}: {e}", file=sys.stderr)
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass

    result: Dict[str, Any] = {
        "status": "error" if errors else "success",
        "snapshot_id": snapshot_id,
        "restored_files": restored,
        "verified_databases": verified,
        "pre_restore_copies": pre_restores,
        "rollbacks": rollbacks,
        "message": (
            f"{len(restored)} Dateien wiederhergestellt, {len(errors)} Fehler: " + "; ".join(errors[:10])
            if errors else
            f"{len(restored)} Dateien aus Snapshot {snapshot_id} erfolgreich wiederhergestellt."
        ),
    }
    if errors:
        result["errors"] = errors
    return result


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Archon OS Updatesystem CLI")
    parser.add_argument("--check", action="store_true", help="Auf Updates prüfen")
    parser.add_argument("--apply", action="store_true", help="Update ausführen (mit Pre-Backup)")
    parser.add_argument("--backup", action="store_true", help="Nur manuellen Snapshot erstellen")
    parser.add_argument("--list-snapshots", action="store_true", help="Vorhandene Snapshots auflisten")
    parser.add_argument("--rollback", type=str, help="Snapshot-ID zur Wiederherstellung angeben")
    args = parser.parse_args()

    if args.check:
        print(json.dumps(get_update_status(), indent=2, ensure_ascii=False))
    elif args.apply:
        print(json.dumps(apply_update(), indent=2, ensure_ascii=False))
    elif args.backup:
        print(json.dumps(create_snapshot(tag="manual"), indent=2, ensure_ascii=False))
    elif args.list_snapshots:
        print(json.dumps(list_snapshots(), indent=2, ensure_ascii=False))
    elif args.rollback:
        print(json.dumps(rollback_snapshot(args.rollback), indent=2, ensure_ascii=False))
    else:
        parser.print_help()