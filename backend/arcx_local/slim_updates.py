"""Updates fuer die schlanken Bausteine: neueste Version abfragen, holen und zur alten zurueckkehren.

Nichts davon laeuft von allein. Jede Anfrage ins Netz kommt von einem Klick, im strengen Datenschutz-Modus gar keine.
Eine neue Version landet erst in einem Nebenordner, wird dort angeworfen und tauscht dann mit der alten den Platz.
Die fuenf Programme aus dem Docker-Image (``slim_install.BUILT``) baut der Host-Updater neu.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Tuple

from backend.arcx_connectors import ConnectorError
from backend.arcx_local import slim_install, slim_tools
from backend.arcx_local.slim_install import (
    BUILT,
    PIN,
    SOURCES,
    chosen_version,
    numbers,
    shipped_version,
)

_TTL = 3600
_REGISTRY = "https://registry-1.docker.io/v2"
_MANIFESTS = ", ".join(f"application/vnd.{kind}+json" for kind in (
    "oci.image.index.v1", "docker.distribution.manifest.list.v2", "oci.image.manifest.v1", "docker.distribution.manifest.v2"))
_latest: Dict[str, Tuple[float, Dict[str, str]]] = {}
_notes: Dict[Tuple[str, str], List[Dict[str, str]]] = {}
_jobs: Dict[str, Dict[str, str]] = {}
_tasks: set = set()
_history_lock = threading.Lock()


def _blocked() -> bool:
    from backend.arcx_feed_reader import strict_privacy

    return strict_privacy()


def _require_network() -> None:
    if _blocked():
        raise ConnectorError("PRIVACY_BLOCKED", "Strenger Datenschutz ist aktiv. Archon fragt keine Updates ab und lädt nichts.")


def _get(url: str, headers: Optional[Mapping[str, str]] = None, limit: int = 20_000_000) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "Archon-OS", **(headers or {})})  # noqa: S310
    with urllib.request.urlopen(request, timeout=20) as resp:  # noqa: S310 - nur feste https-Adressen aus slim_sources.json
        return bytes(resp.read(limit))


def _json(url: str, headers: Optional[Mapping[str, str]] = None) -> Any:
    return json.loads(_get(url, headers))


# ---------------------------------------------------------------- neueste Version


def _docker_login(image: str) -> Dict[str, str]:
    answer = _json(f"https://auth.docker.io/token?service=registry.docker.io&scope=repository:{image}:pull")
    return {"Authorization": f"Bearer {answer['token']}", "Accept": _MANIFESTS}


def _newest(names: List[str], pattern: str) -> str:
    fitting = [name for name in names if re.fullmatch(pattern, name)]
    if not fitting:
        raise ConnectorError("UPDATE_CHECK_FAILED", "Die Quelle nennt keine Version.")
    return max(fitting, key=numbers)


def _git_tags(repo: str) -> Dict[str, str]:
    done = subprocess.run(["git", "ls-remote", "--tags", f"https://github.com/{repo}"], capture_output=True, text=True,
                          timeout=40, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})
    if done.returncode:
        raise ConnectorError("UPDATE_CHECK_FAILED", f"GitHub antwortet nicht: {done.stderr.strip()[-200:]}")
    tags: Dict[str, str] = {}
    for line in done.stdout.splitlines():
        ref, _, name = line.partition("\trefs/tags/")
        # Bei beschrifteten Tags steht der eigentliche Commit in der Zeile mit ^{}, sie folgt auf die andere.
        tags[name.removesuffix("^{}")] = ref
    return tags


def _ask(tool: str) -> Dict[str, str]:
    """``version`` zum Anzeigen, dazu ``tag`` oder ``ref``, unter dem die Quelle sie fuehrt."""
    source = SOURCES[tool]
    kind = source["from"]
    if kind == "pypi":
        return {"version": str(_json(f"https://pypi.org/pypi/{source['package']}/json")["info"]["version"])}
    if kind == "npm":
        return {"version": str(_json(f"https://registry.npmjs.org/{source['packages']['x86_64']}/latest")["version"])}
    if kind == "docker":
        tags = _json(f"{_REGISTRY}/{source['image']}/tags/list", _docker_login(source["image"]))["tags"]
        tag = _newest(tags, r"v?\d+(\.\d+)+")
        return {"version": tag.removeprefix("v"), "tag": tag}
    if kind == "officecli":
        request = urllib.request.Request(f"{source['url']}/latest", headers={"User-Agent": "Archon-OS"})  # noqa: S310
        with urllib.request.urlopen(request, timeout=20) as resp:  # noqa: S310 - feste https-Adresse
            tag = str(resp.geturl()).rstrip("/").rsplit("/", 1)[-1]
        return {"version": _newest([tag], r"v\d+(\.\d+)+").removeprefix("v"), "tag": tag}
    tags = _git_tags(source["notes"])
    tag = _newest(list(tags), source["tag"])
    return {"version": tag.removeprefix("v"), "tag": tag, "ref": tags[tag]}


def latest(tool: str, *, force: bool = False) -> Dict[str, str]:
    _require_network()
    known = _latest.get(tool)
    if known and not force and time.time() - known[0] < _TTL:
        return known[1]
    try:
        found = _ask(tool)
    except ConnectorError:
        raise
    except Exception as exc:
        raise ConnectorError("UPDATE_CHECK_FAILED", f"Die Quelle antwortet nicht: {exc}") from exc
    _latest[tool] = (time.time(), found)
    return found


def _is_newer(new: str, old: str) -> bool:
    early = bool(re.search(r"(rc|dev|alpha|beta)", old))
    return numbers(new) > numbers(old) or (early and numbers(new) == numbers(old) and new != old)


def notes(tool: str, old: str, new: str) -> List[Dict[str, str]]:
    """Versionshinweise von GitHub, neueste zuerst. Bilder fallen weg, damit der Browser nichts Fremdes laedt."""
    _require_network()
    if (tool, old + new) in _notes:
        return _notes[tool, old + new]
    found: List[Dict[str, str]] = []
    for release in _json(f"https://api.github.com/repos/{SOURCES[tool]['notes']}/releases?per_page=30"):
        tag = str(release.get("tag_name") or "")
        if release.get("prerelease") or release.get("draft") or not numbers(old) < numbers(tag) <= numbers(new):
            continue
        text = re.sub(r"!\[[^\]]*\]\([^)]*\)|<[^>]+>", "", str(release.get("body") or "")).strip()
        found.append({"version": tag, "text": text[:4000]})
    _notes[tool, old + new] = found[:10]
    return found[:10]


# ---------------------------------------------------------------- Zustand


def _old(tool: str) -> Path:
    return slim_tools._tools_dir() / ".alt" / tool


def _history_file() -> Path:
    return slim_tools._tools_dir() / "image_versionen.json"


def _history() -> Dict[str, Any]:
    """Je gebautem Quellstand: seine Version und der Stand davor."""
    try:
        return dict(json.loads(_history_file().read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return {}


def _remember(entries: Dict[str, Any]) -> None:
    path = _history_file()
    with _history_lock:
        path.parent.mkdir(parents=True, exist_ok=True)
        draft = path.with_suffix(".neu")
        draft.write_text(json.dumps({**_history(), **entries}), encoding="utf-8")
        os.replace(draft, path)


def _built(tool: str) -> Dict[str, Any]:
    """Quellstand des Programms im laufenden Image. Leer, wenn es nicht darin steckt."""
    try:
        program = slim_install.built_program(tool)
    except ConnectorError:
        return {}
    marker = program.parent / f"{tool}.ref"
    source = SOURCES[tool]
    ref = marker.read_text(encoding="utf-8").strip() if marker.is_file() else source["ref"]
    known = _history().get(ref) or {}
    version = source["version"] if ref == source["ref"] else known.get("version") or ref[:8]
    return {"ref": ref, "version": version, "previous": known.get("previous")}


def state(tool: str) -> Dict[str, Any]:
    """Was hier liegt, ohne Netz."""
    checked = None if _blocked() else _latest.get(tool)
    found: Dict[str, Any] = {"id": tool, "kind": "image" if tool in BUILT else "load", "previous": "", "job": _jobs.get(tool),
                             "latest": checked[1]["version"] if checked else "",
                             "notes_url": f"https://github.com/{SOURCES[tool]['notes']}/releases"}
    if tool in BUILT:
        here = _built(tool)
        found.update(installed=here.get("version", ""), loaded=bool(here), previous=(here.get("previous") or {}).get("version", ""))
    else:
        folder = slim_tools._tools_dir() / tool
        chosen = chosen_version(folder) if slim_tools.installed(tool) else ""
        found.update(installed=chosen or shipped_version(tool), loaded=slim_tools.installed(tool))
        if chosen:
            found["previous"] = (chosen_version(_old(tool)) if _old(tool).is_dir() else "") or shipped_version(tool)
    found["update"] = bool(found["installed"] and found["latest"] and _is_newer(found["latest"], found["installed"]))
    return found


def check(tools: List[str], *, force: bool = False) -> List[Dict[str, Any]]:
    """Fragt die Quellen gleichzeitig ab. Eine Quelle, die nicht antwortet, haelt die anderen nicht auf."""
    _require_network()

    def one(tool: str) -> Dict[str, Any]:
        try:
            latest(tool, force=force)
        except ConnectorError as exc:
            return {**state(tool), "error": str(exc)}
        return state(tool)

    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(one, tools))


def detail(tool: str) -> Dict[str, Any]:
    """Ein Baustein beim Oeffnen: neueste Version und, falls es eine gibt, die Hinweise dazu."""
    if _blocked():
        return {**state(tool), "blocked": True}
    found = check([tool])[0]
    found["notes"] = []
    if found["update"]:
        try:
            found["notes"] = notes(tool, found["installed"], found["latest"])
        except Exception:
            # Ohne Hinweise bleibt der Link auf die Seite mit den Versionen.
            pass
    return found


# ---------------------------------------------------------------- holen und tauschen


async def _pypi(tool: str, version: str, target: Path) -> Dict[str, Any]:
    """Laesst pip die Pakete bestimmen, schreibt ihre Pruefsummen fest und installiert genau diese."""
    source = SOURCES[tool]
    lock = (slim_install.LOCKS / f"{tool}.txt").read_text(encoding="utf-8")
    wanted = [root.format(v=version) for root in source["roots"]]
    moving = {re.split(r"[\[=<>]", root)[0] for root in source["roots"]}
    held = target / "bisher.txt"
    held.write_text("\n".join(f"{name}=={pinned}" for name, pinned in re.findall(r"^([\w.-]+)==([^\s;]+)", lock, re.MULTILINE)
                              if name not in moving), encoding="utf-8")
    report, fixed = target / "plan.json", target / "pakete.txt"
    plan = ["--dry-run", "--report", str(report), "--target", str(target), *wanted]
    try:
        # Zuerst mit den geprueften Begleitpaketen. Nur wenn das nicht aufgeht, duerfen auch sie neuer werden.
        await slim_install.pip([*plan, "-c", str(held)], target, slim_tools._process)
    except ConnectorError:
        await slim_install.pip(plan, target, slim_tools._process)
    packages = []
    for item in json.loads(report.read_text(encoding="utf-8"))["install"]:
        digest = item["download_info"]["archive_info"]["hashes"]["sha256"]
        packages.append(f"{item['metadata']['name']}=={item['metadata']['version']} --hash=sha256:{digest}")
    fixed.write_text("\n".join(packages) + "\n", encoding="utf-8")
    await slim_install.install_lock(fixed, target, slim_tools._process)
    for entry in (slim_install.DOWNLOADS.get(tool) or {}).get(slim_install.machine()) or []:
        await asyncio.to_thread(slim_install.fetch, entry, target)
    for name in (held, report, fixed):
        name.unlink()
    return {"packages": packages}


def _docker(tool: str, tag: str, target: Path) -> Dict[str, Any]:
    """Holt die Dateien aus den Schichten des Abbilds, von oben nach unten, bis alle da sind."""
    source = SOURCES[tool]
    image, files = source["image"], source["files"]
    login = _docker_login(image)
    manifest = _json(f"{_REGISTRY}/{image}/manifests/{tag}", login)
    if "manifests" in manifest:
        wanted = {"x86_64": "amd64", "aarch64": "arm64"}.get(slim_install.machine())
        digests = [m["digest"] for m in manifest["manifests"]
                   if m.get("platform", {}).get("os") == "linux" and m["platform"].get("architecture") == wanted]
        if not digests:
            raise ConnectorError("INSTALL_FAILED", f"{tool} {tag} gibt es nicht für diesen Rechner.")
        manifest = _json(f"{_REGISTRY}/{image}/manifests/{digests[0]}", login)
    entries = []
    for layer in reversed(manifest["layers"]):
        missing = {src: dest for src, dest in files.items() if not (target / dest).is_file()}
        if not missing:
            break
        digest = layer["digest"]
        entry = {"url": f"{_REGISTRY}/{image}/blobs/{digest}", "sha256": digest.removeprefix("sha256:"), "docker": image, "files": missing}
        slim_install.fetch(entry, target)
        if any((target / dest).is_file() for dest in missing.values()):
            entries.append(entry)
    return {"downloads": entries}


def _files(tool: str, version: str, tag: str) -> List[Dict[str, Any]]:
    """Dateien aus npm oder von OfficeCLI, mit der Pruefsumme, die die Quelle selbst nennt."""
    source, machine = SOURCES[tool], slim_install.machine()
    shipped = (slim_install.DOWNLOADS.get(tool) or {}).get(machine) or []
    if source["from"] == "npm":
        import base64

        dist = _json(f"https://registry.npmjs.org/{source['packages'][machine]}/{version}")["dist"]
        kind, _, digest = str(dist["integrity"]).partition("-")
        if kind != "sha512":
            raise ConnectorError("INSTALL_FAILED", "npm nennt keine SHA-512-Prüfsumme.")
        own = {"url": dist["tarball"], "sha512": base64.b64decode(digest).hex(), "files": shipped[0]["files"]}
        return [own, *shipped[1:]]
    name, base = source["files"][machine], f"{source['url']}/download/{tag}"
    pairs = [line.split() for line in _get(f"{base}/SHA256SUMS").decode().splitlines()]
    sums = {pair[1]: pair[0] for pair in pairs if len(pair) == 2}
    if name not in sums:
        raise ConnectorError("INSTALL_FAILED", "Die Quelle nennt keine Prüfsumme.")
    return [{"url": f"{base}/{name}", "sha256": sums[name], "raw": shipped[0]["raw"]}]


async def _try_out(tool: str, folder: Path) -> None:
    """Wirft die neue Version einmal an, bevor sie die alte ersetzt."""
    program, *args = SOURCES[tool]["check"]
    if program == "python":
        argv = [sys.executable, "-I", "-c", f"import sys; sys.path.insert(0, {str(folder)!r}); {args[0]}"]
    else:
        argv = [str(folder / program), *args]
    code, out, err = await slim_tools._process(argv, str(folder), 180)
    if code:
        raise ConnectorError("INSTALL_FAILED", f"Die neue Version startet nicht: {(err or out).strip()[-300:]}")


async def _install(tool: str, found: Mapping[str, str]) -> None:
    root, version = slim_tools._tools_dir(), found["version"]
    fresh = root / ".neu" / tool
    shutil.rmtree(fresh, ignore_errors=True)
    fresh.mkdir(parents=True)
    try:
        if SOURCES[tool]["from"] == "pypi":
            proof = await _pypi(tool, version, fresh)
        elif SOURCES[tool]["from"] == "docker":
            proof = await asyncio.to_thread(_docker, tool, found["tag"], fresh)
        else:
            entries = await asyncio.to_thread(_files, tool, version, found.get("tag", ""))
            for entry in entries:
                await asyncio.to_thread(slim_install.fetch, entry, fresh)
            proof = {"downloads": entries}
        await _try_out(tool, fresh)
        (fresh / PIN).write_text(json.dumps({"version": version, **proof}), encoding="utf-8")
        was_there = slim_tools.installed(tool)
        shutil.rmtree(_old(tool), ignore_errors=True)
        if was_there:
            _old(tool).parent.mkdir(exist_ok=True)
            os.replace(root / tool, _old(tool))
        else:
            shutil.rmtree(root / tool, ignore_errors=True)
        try:
            os.replace(fresh, root / tool)
        except OSError:
            if was_there:
                os.replace(_old(tool), root / tool)
            raise
    finally:
        shutil.rmtree(fresh, ignore_errors=True)


async def update(tool: str, found: Mapping[str, str]) -> None:
    """Holt genau diese Version. Geht etwas schief, bleibt die alte unberuehrt."""
    try:
        async with slim_tools._INSTALL_LOCK:
            _require_network()
            await _install(tool, found)
        _jobs[tool] = {"state": "done", "text": f"Version {found['version']} läuft."}
    except ConnectorError as exc:
        _jobs[tool] = {"state": "error", "text": f"{exc} Die bisherige Version bleibt."}
    except Exception as exc:
        _jobs[tool] = {"state": "error", "text": f"Update fehlgeschlagen: {exc}. Die bisherige Version bleibt."}


def _confirmed(tool: str, version: str) -> Dict[str, str]:
    """Nur die Version, die der Nutzer gesehen hat, und nur, wenn die Quelle sie als neueste nennt."""
    found = latest(tool)
    if found["version"] != version:
        raise ConnectorError("UPDATE_CHANGED", f"Inzwischen ist {found['version']} die neueste Version. Bitte noch einmal ansehen.")
    if not _is_newer(version, str(state(tool)["installed"])):
        raise ConnectorError("UPDATE_CHANGED", f"Version {version} ist schon da.")
    return found


async def start(wanted: Mapping[str, str]) -> None:
    """Stellt Updates in die Reihe. Sie laufen nacheinander im Hintergrund weiter, auch wenn die Seite zugeht."""
    found = {}
    for tool, version in wanted.items():
        if tool in BUILT:
            raise ConnectorError("INPUT_INVALID", f"{tool} steckt im Docker-Image und wird dort neu gebaut.")
        if (_jobs.get(tool) or {}).get("state") != "running":
            found[tool] = await asyncio.to_thread(_confirmed, tool, version)
    for tool, item in found.items():
        _jobs[tool] = {"state": "running", "text": f"Version {item['version']} wird geholt …"}
        task = asyncio.create_task(update(tool, item))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)


async def rollback(tool: str) -> Dict[str, Any]:
    """Zurueck zur Version davor. Braucht kein Netz, solange sie noch daneben liegt."""
    async with slim_tools._INSTALL_LOCK:
        folder = slim_tools._tools_dir() / tool
        if not chosen_version(folder):
            raise ConnectorError("INPUT_INVALID", "Es gibt keine ältere Version.")
        shutil.rmtree(folder)
        if _old(tool).is_dir():
            os.replace(_old(tool), folder)
        _jobs.pop(tool, None)
    return state(tool)


# ---------------------------------------------------------------- Programme im Docker-Image


def image_refs(wanted: Mapping[str, str], *, back: bool = False) -> Dict[str, str]:
    """Quellstaende fuer den Neubau und der Vermerk, wohin es von dort zurueckgeht."""
    refs: Dict[str, str] = {}
    vermerk: Dict[str, Any] = {}
    for tool, version in wanted.items():
        here = _built(tool) if tool in BUILT else {}
        if not here:
            raise ConnectorError("NOT_INSTALLED", f"{tool} steckt nicht in diesem Docker-Image.")
        if back:
            if not here["previous"]:
                raise ConnectorError("INPUT_INVALID", "Es gibt keine ältere Version.")
            refs[tool] = here["previous"]["ref"]
            continue
        found = _confirmed(tool, version)
        refs[tool] = found["ref"]
        vermerk[found["ref"]] = {"version": found["version"], "previous": {"ref": here["ref"], "version": here["version"]}}
    if vermerk:
        _remember(vermerk)
    return refs
