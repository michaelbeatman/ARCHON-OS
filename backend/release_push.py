"""Veroeffentlichung auf GitHub: Vorschau, bewusste Dateiauswahl, dann erst hochladen.

Das Repository ist oeffentlich. Deshalb gilt:
- Aufgenommen werden nur Dateien, die in der Vorschau standen und ausgewaehlt wurden.
- Geschuetzte und persoenliche Dateien sind nie auswaehlbar, auch nicht ueber die API.
- Hochgeladen wird nur, was die Vorschau gezeigt hat. Hat sich seitdem etwas
  geaendert, braucht es eine neue Vorschau.
- Scheitert ein Schritt, steht der lokale Stand wieder wie vorher.
"""
from __future__ import annotations

import hashlib
import json
import os
from fnmatch import fnmatchcase
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple

from utils.runtime_files import RUNTIME_FILES

GitRunner = Callable[..., Dict[str, Any]]

TARGET_BRANCH = "main"
REMOTE_REF = f"origin/{TARGET_BRANCH}"

# Nie veroeffentlichen: Zugangsdaten, persoenliche Einstellungen, laufende Daten.
PROTECTED = (
    *RUNTIME_FILES,
    ".env", ".env.*", "*.pem", "*.key", "*.pfx", "*.p12", "*.kdbx", "*credentials.json",
    "*token*.json", "*id_rsa*", "*id_ed25519*", "*.archon_initial_admin_password*",
    "agent_profiles.json", "settings.json", "roles.json",
    "config/org_hierarchy.json", "config/permission_gates.json",
    "config/usecase_catalog_state.json", "config/passkey_hitl.json*",
    "hermes_skills_cache.json", "hermes_skills_index.json",
    "*.db", "*.db-wal", "*.db-shm", "*.sqlite", "*.sqlite3", "*.log", "*.mbox",
    "claude.md", "*/claude.md", ".claude/*", ".serena/*", ".hermes/*",
    "data/*", "backups/*", "audit_anchor/*", "agent_workspace/*", "obsidian_vault/*",
    "distribution-intern/*",
)
PROTECTED_EXCEPTIONS = (".env.example",)
# Diese Namen sind nur im Hauptordner persoenlich, tiefer liegen z. B. Testvorlagen.
_ROOT_ONLY = {"settings.json", "roles.json", "hermes_skills_cache.json", "hermes_skills_index.json"}

# Diese Dateien passt ein Release selbst an (Versionsnummern, Webseite, Pruefstaende).
RELEASE_ARTIFACTS = (
    "config/version.json", "README.md", "README.de.md", "docs/SYSTEM_HANDBUCH.md",
    "pyproject.toml", "docker-compose.yml", "CRM/docker-compose.yml",
    "pocketbase/docker-compose.yml", "site/*", "config/architecture_budget.json",
    "docs/system/ARCHITECTURE_BUDGET_2026.md", "tests/test_fix_all_m9_ci.py",
    "tests/test_m10_docs_fixes.py", "tests/test_open_domain09_boundaries.py",
)
_ADD_BATCH = 100


class ReleaseError(RuntimeError):
    """Abbruch mit einer Meldung fuer den Benutzer."""

    def __init__(self, message: str, status: str = "error") -> None:
        super().__init__(message)
        self.status = status


def is_protected(path: str) -> bool:
    """True fuer Dateien, die nie veroeffentlicht werden (Gross/Klein egal, wie unter Windows)."""
    norm = path.replace("\\", "/").lower()
    name = norm.rsplit("/", 1)[-1]
    if name in PROTECTED_EXCEPTIONS:
        return False
    anywhere = (pat for pat in PROTECTED if "/" not in pat and pat not in _ROOT_ONLY)
    return any(fnmatchcase(norm, pat) for pat in PROTECTED) or any(fnmatchcase(name, pat) for pat in anywhere)


def _is_artifact(path: str) -> bool:
    return any(fnmatchcase(path, pat) for pat in RELEASE_ARTIFACTS)


def _checked(git: GitRunner, args: List[str], what: str, timeout: int = 60) -> str:
    res = git(args, timeout=timeout)
    if not res["success"]:
        raise ReleaseError(f"{what}: {res['stderr'] or res['stdout'] or 'unbekannter Git-Fehler'}")
    return str(res["stdout"])


def _changes(git: GitRunner) -> List[Tuple[str, str]]:
    """Liste (Code, Pfad). ``--branch`` haelt den ersten Eintrag vom Trimmen der Ausgabe frei."""
    raw = _checked(git, ["status", "--porcelain=v1", "-z", "--branch", "--no-renames",
                         "--untracked-files=all"], "Git-Status fehlgeschlagen")
    return [(entry[:2], entry[3:]) for entry in raw.split("\0") if entry and not entry.startswith("## ")]


def _digest(root: str, path: str) -> str:
    full = os.path.join(root, path)
    try:
        if os.path.islink(full):
            return "link:" + os.readlink(full)
        with open(full, "rb") as handle:
            return hashlib.sha256(handle.read()).hexdigest()
    except FileNotFoundError:
        return "geloescht"


def _published_paths(git: GitRunner) -> List[Tuple[str, str]]:
    """Alle Dateien aller noch nicht hochgeladenen Commits, auch zwischenzeitlich wieder entfernte."""
    raw = _checked(git, ["log", "-m", "--no-renames", "--name-status", "-z", "--format=",
                         f"{REMOTE_REF}..HEAD"], "Commit-Liste nicht lesbar")
    parts = [part.strip("\n") for part in raw.split("\0")]
    parts = [part for part in parts if part]
    return list(zip(parts[::2], parts[1::2]))


def _label(code: str) -> str:
    if "?" in code:
        return "neu"
    return "gelöscht" if "D" in code else "neu" if "A" in code else "geändert"


def _blockers(branch: str, behind: int, commit_files: Iterable[Tuple[str, str]],
              changes: Iterable[Tuple[str, str]]) -> List[str]:
    reasons = []
    if branch == "HEAD":
        reasons.append("Es ist kein Arbeitszweig aktiv.")
    if behind:
        reasons.append(f"Auf GitHub liegen {behind} neuere Commits. Bitte zuerst das Update holen.")
    leaked = sorted({path for code, path in commit_files if code != "D" and is_protected(path)})
    if leaked:
        reasons.append("Noch nicht hochgeladene Commits enthalten geschützte Dateien: " + ", ".join(leaked))
    if any("U" in code or code in ("AA", "DD") for code, _ in changes):
        reasons.append("Es gibt ungelöste Git-Konflikte.")
    return reasons


def build_preview(git: GitRunner, root: str) -> Dict[str, Any]:
    """Zeigt, was wohin hochgeladen wuerde. Aendert nichts ausser dem Abruf des GitHub-Stands."""
    _checked(git, ["fetch", "origin", f"+refs/heads/{TARGET_BRANCH}:refs/remotes/{REMOTE_REF}"],
             "GitHub nicht erreichbar")
    branch = _checked(git, ["rev-parse", "--abbrev-ref", "HEAD"], "Zweig nicht lesbar").strip()
    head = _checked(git, ["rev-parse", "HEAD"], "Commit nicht lesbar").strip()
    remote = _checked(git, ["rev-parse", REMOTE_REF], "GitHub-Stand nicht lesbar").strip()
    behind = int(_checked(git, ["rev-list", "--count", f"HEAD..{REMOTE_REF}"], "Abgleich fehlgeschlagen") or 0)
    commits = _checked(git, ["log", "--format=%h %s", f"{REMOTE_REF}..HEAD"], "Commits nicht lesbar").splitlines()
    commit_files = _published_paths(git)
    changes = _changes(git)

    files = [
        {"path": path, "code": code.strip(), "label": _label(code), "new": "?" in code}
        for code, path in changes if not is_protected(path)
    ]
    fingerprint = [head, remote, branch, [[f["path"], f["code"], _digest(root, str(f["path"]))] for f in files]]
    return {
        "status": "success",
        "preview_id": hashlib.sha256(json.dumps(fingerprint).encode("utf-8")).hexdigest(),
        "branch": branch,
        "target": f"GitHub {REMOTE_REF}",
        "head": head,
        "commits": commits,
        "commit_files": sorted({path for _, path in commit_files}),
        "files": files,
        "protected": sorted(path for _, path in changes if is_protected(path)),
        "release_artifacts": list(RELEASE_ARTIFACTS),
        "blockers": _blockers(branch, behind, commit_files, changes),
    }


def _add(git: GitRunner, paths: List[str]) -> None:
    for start in range(0, len(paths), _ADD_BATCH):
        batch = [f":(literal){path}" for path in paths[start:start + _ADD_BATCH]]
        _checked(git, ["add", "-A", "--", *batch], "Git Add fehlgeschlagen")


def _commit_exactly(git: GitRunner, paths: List[str], message: str) -> None:
    """Committet genau ``paths``. Steht irgendetwas anderes im Index, wird abgebrochen."""
    _add(git, paths)
    raw = _checked(git, ["diff", "--cached", "--name-only", "--no-renames", "-z"], "Index nicht lesbar")
    staged = {path for path in raw.split("\0") if path}
    unexpected = sorted(path for path in staged if path not in set(paths) or is_protected(path))
    if unexpected:
        raise ReleaseError("Nicht ausgewählte Dateien im Commit: " + ", ".join(unexpected))
    if staged:
        _checked(git, ["commit", "-m", message], "Git Commit fehlgeschlagen", timeout=300)


def _check_selection(preview: Dict[str, Any], files: Iterable[str], preview_id: str,
                     changes: List[Tuple[str, str]]) -> List[str]:
    if preview["blockers"]:
        raise ReleaseError(" ".join(preview["blockers"]), "blocked")
    if not preview_id:
        raise ReleaseError("Bitte zuerst die Vorschau ansehen und Dateien auswählen.", "preview_required")
    if preview_id != preview["preview_id"]:
        raise ReleaseError("Seit der Vorschau hat sich etwas geändert. Bitte neu ansehen.", "preview_outdated")
    selected = sorted(set(files))
    forbidden = sorted(set(selected) - {str(f["path"]) for f in preview["files"]})
    if forbidden:
        raise ReleaseError("Diese Dateien dürfen nicht veröffentlicht werden: " + ", ".join(forbidden), "forbidden_files")
    staged = sorted(path for code, path in changes if code[0] not in " ?" and path not in selected)
    if staged:
        raise ReleaseError("Bereits vorgemerkt, aber nicht ausgewählt: " + ", ".join(staged), "blocked")
    open_artifacts = sorted(path for _, path in changes if _is_artifact(path) and path not in selected)
    if open_artifacts:
        raise ReleaseError("Das Release ändert diese Dateien selbst. Bitte mit auswählen oder zurücksetzen: "
                           + ", ".join(open_artifacts), "blocked")
    return selected


def _undo(git: GitRunner, root: str, head: str, saved: Dict[str, Optional[bytes]], known: Iterable[str],
          tag: str) -> None:
    """Stellt Commit-Stand, Index und die vom Release angefassten Dateien wieder her."""
    if tag:
        git(["tag", "-d", tag])
    git(["reset", "-q", head])
    ours = [(code, path) for code, path in _changes(git) if _is_artifact(path) and path not in set(known)]
    for code, path in ours:
        if "?" in code:
            os.remove(os.path.join(root, path))
    touched = [path for code, path in ours if "?" not in code]
    if touched:
        git(["checkout", "-q", "--", *[f":(literal){path}" for path in touched]])
    for path, content in saved.items():
        if content is not None:
            with open(os.path.join(root, path), "wb") as handle:
                handle.write(content)


def _read(root: str, path: str) -> Optional[bytes]:
    try:
        with open(os.path.join(root, path), "rb") as handle:
            return handle.read()
    except FileNotFoundError:
        return None


def publish(
    git: GitRunner,
    root: str,
    *,
    files: Iterable[str],
    preview_id: str,
    prepare: Callable[[], Tuple[str, str]],
    sync_pins: Callable[[], bool],
    message: str = "",
    fallback_note: str = "Dev-Sync",
    current_version: str = "",
    planned_version: str = "",
) -> Dict[str, Any]:
    """Committet die ausgewaehlten Dateien und laedt den gezeigten Stand nach GitHub main."""
    preview = build_preview(git, root)
    changes = _changes(git)
    selected = _check_selection(preview, files, preview_id, changes)
    if not selected and not preview["commits"] and planned_version == current_version:
        return {"status": "nothing_to_commit", "message": "Es gibt nichts zu veröffentlichen."}
    tag = planned_version if planned_version != current_version else ""
    if tag and git(["rev-parse", "-q", "--verify", f"refs/tags/{tag}"])["success"]:
        raise ReleaseError(f"Die Version {tag} gibt es schon.", "blocked")

    head = str(preview["head"])
    saved = {path: _read(root, path) for path in selected if _is_artifact(path)}
    created_tag = ""
    try:
        old_ver, new_ver = prepare()
        title = f"Release {new_ver}: {message or fallback_note}"
        artifacts = [path for _, path in _changes(git) if _is_artifact(path) and not is_protected(path)]
        _commit_exactly(git, sorted({*selected, *artifacts}), title)
        if tag:
            _checked(git, ["tag", "-a", tag, "-m", title], "Git-Tag fehlgeschlagen")
            created_tag = tag
        if sync_pins():
            pins = [path for _, path in _changes(git) if _is_artifact(path)]
            _commit_exactly(git, pins, f"chore(gates): Pins nach Release {new_ver} nachgezogen")
        # Nur der gezeigte Zweig und dieses eine Tag, nie --tags: lokale Rueckweg-Tags bleiben lokal.
        refs = [f"HEAD:refs/heads/{TARGET_BRANCH}"] + ([f"refs/tags/{tag}"] if tag else [])
        _checked(git, ["push", "--atomic", "origin", *refs], "Git Push fehlgeschlagen", timeout=180)
    except Exception:
        _undo(git, root, head, saved, [path for _, path in changes], created_tag)
        raise
    commit = _checked(git, ["rev-parse", "--short", "HEAD"], "Commit nicht lesbar").strip()
    return {
        "status": "success", "commit": commit, "version": new_ver, "previous_version": old_ver,
        "commit_message": title, "published_files": sorted({*selected, *artifacts}),
        "message": f"Release {new_ver} erfolgreich zu GitHub hochgeladen (Commit {commit})!",
    }
