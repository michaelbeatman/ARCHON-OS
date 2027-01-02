"""Startet Archon als Einzelplatz-Server für die Desktop-App.

Programm und Daten bleiben getrennt: Das installierte Programm wird in einen
Arbeitsbereich im Datenordner gespiegelt, weil Archon viele Dateien relativ zum
Programmordner schreibt. Eigene Änderungen überstehen ein Update.

Der Server erbt keine Archon-, Hermes- oder Docker-Einstellungen des Rechners
und spricht keine lokal laufende Archon-Installation an. Einzige Ausnahme ist das
Aussehen: import_look liest es vor dem Start aus dem Container.
"""
from __future__ import annotations

import argparse
import hashlib
import ipaddress
import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
from http.cookies import CookieError, SimpleCookie
from pathlib import Path
from urllib.parse import parse_qs

COOKIE = "archon_desktop"
START_PATH = "/__desktop/start"
STATUS_PREFIX = "ARCHON_STATUS "
MANIFEST = ".programmstand.json"
BUILD_ID = ".bau"
# Aussehen einer Docker-Installation: Regeln, Texte, Farben, Logo. Keine Inhalte, keine Zugänge.
LOOK_CONTAINER = "ARCHON-OS"  # container_name in docker-compose.yml
LOOK_FILES = ("theme_live_overrides.json", "custom_studio.css", "theme_custom.json", "theme_browser_look.json")
LOOK_IMAGES = re.compile(r"/static/uploads/([\w-][\w.-]*\.(?:png|jpe?g|webp|gif))", re.I)
KEY_NAMES = ("ARCHON_AUDIT_HMAC_KEY", "ARCHON_API_KEY_PEPPER", "ARCHON_SERVICE_TOKEN")
# Beim Update immer ersetzen: Programmcode darf nicht auf altem Stand bleiben.
CODE_SUFFIXES = {".py", ".js", ".mjs", ".css", ".html"}

_INHERITED = re.compile(
    r"^(ARCHON_|HERMES_|OBSIDIAN_|DOCKER_|TELEGRAM_|N8N_|OMNIROUTE_|ANYTHINGLLM_|POCKETBASE_|LITESTREAM_)"
    r"|_API_KEY$|^(DATA_DIR|ENVIRONMENT|AGENTIC_MEMORY_DB|OPENCLAW_URL|HOST|UVICORN_HOST|PYTHONPATH|PYTHONHOME)$"
)
# Dienste der Docker-Installation (docker-compose.yml). Sonst griffe der
# Prototyp auf ein Archon zu, das auf demselben Rechner läuft.
STACK_HOSTS = {
    "archon-os", "omniroute", "n8n", "docker-socket-proxy", "hermes", "hermes-agent",
    "hermes-dashboard", "anything-llm", "chroma", "ollama-embed", "host.docker.internal",
}
STACK_PORTS = {
    2375, 3001, 3002, 3003, 5678, 8000, 8090, 8501, 8642, 8643, 8644, 8765, 8787, 9090, 9093, 9119, 9120, 20128,
}


# Feste Pfade des Docker-Containers. Unter Windows zeigen sie auf C:\app und
# C:\opt, wo alte lokale Archon-Starts Daten hinterlassen haben können.
CONTAINER_ROOTS = ("/app", "/opt/data", "/opt/hermes", "/projects")


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _write_json(path: Path, value: dict) -> None:
    tmp = path.with_name(path.name + ".neu")
    tmp.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def program_state(program: Path, version: str) -> str | None:
    """Version samt Bau-Stand. Neuer Code unter gleicher Version ist sonst nicht erkennbar."""
    try:
        return f"{version}+{(program / BUILD_ID).read_text(encoding='utf-8').strip()}"
    except OSError:
        return None  # Start aus dem Quellcode: immer abgleichen.


def sync_program(program: Path, work: Path, version: str) -> list[str]:
    """Spiegelt das Programm in den Arbeitsbereich; liefert behaltene eigene Dateien."""
    manifest_path = work / MANIFEST
    old = _read_json(manifest_path)
    state = program_state(program, version)
    if state and old.get("version") == state:
        return []
    old_files: dict[str, str] = old.get("files", {})
    new_files: dict[str, str] = {}
    kept: list[str] = []
    for source in sorted(p for p in program.rglob("*") if p.is_file()):
        rel = source.relative_to(program).as_posix()
        target = work / rel
        digest = _sha(source)
        new_files[rel] = digest
        if target.exists() and source.suffix not in CODE_SUFFIXES:
            current = _sha(target)
            if current == digest:
                continue
            if current != old_files.get(rel):
                kept.append(rel)
                continue
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    for rel in old_files.keys() - new_files.keys():
        stale = work / rel
        if stale.is_file() and _sha(stale) == old_files[rel]:
            stale.unlink()
    _write_json(manifest_path, {"version": state, "files": new_files})
    return kept


def _emit_status(text: str) -> None:
    """Meldet den aktuellen Startschritt an das Tauri-Startfenster."""
    print(STATUS_PREFIX + json.dumps({"text": text}, ensure_ascii=False), flush=True)


def _from_container(path: str, target: Path, env: dict[str, str]) -> bool:
    # Eine nicht laufende Docker-Installation darf den Start nicht aufhalten (kurzer 3-s-Timeout).
    flags = int(getattr(subprocess, "CREATE_NO_WINDOW", 0)) if sys.platform == "win32" else 0
    try:
        return subprocess.run(["docker", "cp", f"{LOOK_CONTAINER}:{path}", str(target)], env=env, timeout=3,
                              stdin=subprocess.DEVNULL, capture_output=True, creationflags=flags).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def import_look(data: Path, work: Path, env: dict[str, str]) -> list[str]:
    """Übernimmt das Aussehen aus Archon in Docker, rein lesend.

    Was in der App selbst geändert wurde, bleibt. Der Merkzettel hält fest,
    welcher Stand zuletzt übernommen wurde.
    """
    if not shutil.which("docker", path=env.get("PATH")):
        return []
    memo = data / "aussehen.json"
    taken: dict[str, str] = _read_json(memo)
    imported: list[str] = []

    def take(source: str, target: Path, name: str) -> bool:
        if target.exists() and _sha(target) != taken.get(name):
            return True
        copy = Path(folder) / "kopie"
        copy.unlink(missing_ok=True)
        if not _from_container(source, copy, env):
            return False
        digest = _sha(copy)
        if digest != taken.get(name) or not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(copy, target)
            taken[name] = digest
            imported.append(name)
        return True

    with tempfile.TemporaryDirectory() as folder:
        # Ohne laufendes Docker schlägt schon die erste Abfrage fehl (kurzer 3-s-Timeout).
        if _from_container("/app/config/version.json", Path(folder) / "probe", env):
            for name in LOOK_FILES:
                take(f"/app/data/{name}", work / name, name)
            text = "".join((work / n).read_text(encoding="utf-8", errors="replace")
                           for n in LOOK_FILES if (work / n).is_file())
            for image in sorted(set(LOOK_IMAGES.findall(text))):
                take(f"/app/static/uploads/{image}", work / "static" / "uploads" / image, f"uploads/{image}")
    if imported:
        _write_json(memo, taken)
    return imported


def open_port(data: Path) -> socket.socket:
    """Bleibt beim einmal gewählten Port: Der Browser speichert Einstellungen je Adresse."""
    memo = data / "port.json"
    known = _read_json(memo).get("port")
    for port in [known, 0] if isinstance(known, int) else [0]:
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        if os.name != "nt":  # Unter Windows teilte die Option den Port mit fremden Programmen.
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            listener.bind(("127.0.0.1", port))
        except (OSError, OverflowError):
            listener.close()
            continue
        if not isinstance(known, int):
            _write_json(memo, {"port": listener.getsockname()[1]})
        return listener
    raise OSError("Kein freier Port")


def load_keys(data: Path) -> dict[str, str]:
    """Legt die Schlüssel beim ersten Start an und behält sie danach."""
    path = data / "schluessel.json"
    if path.exists():
        # Neue Schlüssel würden bestehende Prüfketten ungültig machen, deshalb
        # bricht eine beschädigte Datei den Start ab.
        keys = json.loads(path.read_text(encoding="utf-8"))
    else:
        keys = {}
    missing = [name for name in KEY_NAMES if not keys.get(name)]
    if missing:
        keys.update({name: secrets.token_hex(32) for name in missing})
        _write_json(path, keys)
        os.chmod(path, 0o600)
    return keys


def solo_environment(inherited: dict[str, str], data: Path, keys: dict[str, str]) -> dict[str, str]:
    env = {k: v for k, v in inherited.items() if not _INHERITED.search(k.upper())}
    home = data / "home"
    env.update(keys)
    env.update({
        "ARCHON_SOLO_MODE": "1",
        "ARCHON_BIND_IP": "127.0.0.1",
        "HOME": str(home),
        "USERPROFILE": str(home),
        "HERMES_HOME": str(home / ".hermes"),
        "OBSIDIAN_VAULT_PATH": str(data / "obsidian"),
        "ARCHON_OBSIDIAN_DIR": str(data / "obsidian"),
        "ARCHON_AUDIT_ANCHOR_PATH": str(data / "pruefkette" / "audit_anchor.log"),
        "ARCHON_EVENT_LEDGER_ANCHOR_PATH": str(data / "pruefkette" / "event_ledger_anchor.log"),
        # Ungültiges Ziel: Die Docker-CLI fiele sonst auf Docker Desktop zurück.
        "DOCKER_HOST": "tcp://127.0.0.1:1",
        "PYTHONUTF8": "1",
    })
    return env


def is_stack_target(address: object) -> bool:
    if not isinstance(address, tuple) or len(address) < 2:
        return False
    host, port = str(address[0]).lower(), address[1]
    if host in STACK_HOSTS:
        return True
    try:
        local = ipaddress.ip_address(host.split("%")[0]).is_loopback
    except ValueError:
        local = host == "localhost"
    return local and port in STACK_PORTS


def isolate_network() -> None:
    """Sperrt Verbindungen zur Docker-Installation auf demselben Rechner."""
    def refuse(address: object) -> None:
        if is_stack_target(address):
            raise ConnectionRefusedError(f"Einzelplatz: {address} gehört zur Docker-Installation")

    def audit(event: str, args: tuple) -> None:
        if event == "socket.connect":
            refuse(args[1])

    sys.addaudithook(audit)
    resolve = socket.getaddrinfo

    def getaddrinfo(host, *args, **kwargs):
        name = host.decode() if isinstance(host, bytes) else host
        if name and name.lower() in STACK_HOSTS:
            raise socket.gaierror(socket.EAI_NONAME, "Einzelplatz: Docker-Dienst nicht verbunden")
        return resolve(host, *args, **kwargs)

    socket.getaddrinfo = getaddrinfo
    if sys.platform == "win32":
        # Der Proactor verbindet über ConnectEx, ohne das Audit-Ereignis auszulösen.
        from asyncio.windows_events import IocpProactor
        connect = IocpProactor.connect

        def guarded(self, conn, address):
            refuse(address)
            return connect(self, conn, address)

        setattr(IocpProactor, "connect", guarded)


def _norm_container_path(raw_text: str) -> str:
    text = raw_text.replace("\\", "/").lower()
    if os.name == "nt":
        text = os.path.abspath(text).replace("\\", "/").lower()
        if len(text) >= 2 and text[1] == ":":
            text = text[2:]
    return text


_DEFAULT_CONTAINER_ROOTS = CONTAINER_ROOTS
_DEFAULT_CONTAINER_NEEDLES = ("/app", "/opt", "/projects")


def is_container_path(path: object) -> bool:
    if not isinstance(path, (str, bytes, os.PathLike)):
        return False
    raw = os.fspath(path)
    raw_text = os.fsdecode(raw)
    if CONTAINER_ROOTS == _DEFAULT_CONTAINER_ROOTS:
        # Schnellpfad: vermeidet teures os.path.abspath() auf jedem Python-Dateizugriff.
        low = raw_text.replace("\\", "/").lower()
        if not any(needle in low for needle in _DEFAULT_CONTAINER_NEEDLES):
            return False
    text = _norm_container_path(raw_text)
    roots = tuple(_norm_container_path(r) for r in CONTAINER_ROOTS)
    return any(text == root or text.startswith(root + "/") for root in roots)


def isolate_files() -> None:
    """Container-Pfade gelten in der App als nicht vorhanden und sind gesperrt.

    Archon wählt sie an vielen Stellen, sobald es sie gibt. Die Abfragen melden
    deshalb „fehlt“, und ein trotzdem versuchter Zugriff scheitert.
    """
    def hidden(function, missing):
        def check(path, *args, **kwargs):
            return missing if is_container_path(path) else function(path, *args, **kwargs)
        return check

    for name in ("exists", "lexists", "isdir", "isfile"):
        setattr(os.path, name, hidden(getattr(os.path, name), False))
    os.access = hidden(os.access, False)

    def missing_stat(function):  # pathlib fragt über os.stat statt über os.path
        def stat(path, *args, **kwargs):
            if is_container_path(path):
                raise FileNotFoundError(2, "Container-Pfad, in der Desktop-App gesperrt", str(path))
            return function(path, *args, **kwargs)
        for supported in (os.supports_dir_fd, os.supports_fd, os.supports_follow_symlinks):
            if function in supported:
                supported.add(stat)
        return stat

    os.stat, os.lstat = missing_stat(os.stat), missing_stat(os.lstat)

    def audit(event: str, args: tuple) -> None:
        if event in _FILE_EVENTS and args and is_container_path(args[0]):
            raise FileNotFoundError(2, "Container-Pfad, in der Desktop-App gesperrt", str(args[0]))

    sys.addaudithook(audit)


_FILE_EVENTS = {"open", "os.mkdir", "os.listdir", "os.scandir", "os.remove", "os.rename", "os.rmdir",
                "sqlite3.connect", "shutil.rmtree"}


class DesktopGate:
    """Lässt nur das App-Fenster zu, nicht andere Webseiten oder Programme."""

    def __init__(self, app, token: str, port: int):
        self.app, self.token = app, token
        # localhost ermöglicht WebAuthn/Passkeys (Secure Context); 127.0.0.1 bleibt kompatibel.
        self.hosts = {f"localhost:{port}".encode(), f"127.0.0.1:{port}".encode()}
        self._start_token_consumed = False

    def _cookie_ok(self, headers: dict[bytes, bytes]) -> bool:
        try:
            morsel = SimpleCookie(headers.get(b"cookie", b"").decode("latin-1")).get(COOKIE)
        except CookieError:
            return False
        return morsel is not None and secrets.compare_digest(morsel.value, self.token)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        host_ok = headers.get(b"host") in self.hosts
        if scope["type"] == "http" and host_ok and scope["path"] == START_PATH:
            given = parse_qs(scope["query_string"].decode("latin-1")).get("token", [""])[0]
            if not self._start_token_consumed and secrets.compare_digest(given.encode(), self.token.encode()):
                self._start_token_consumed = True
                cookie = f"{COOKIE}={self.token}; Path=/; HttpOnly; SameSite=Strict"
                # Keine Weiterleitung per Status: Sie gälte noch als Aufruf von der
                # Startseite der App, und das Strict-Cookie bliebe aus.
                return await self._answer(send, 200, [
                    (b"content-type", b"text/html; charset=utf-8"), (b"cache-control", b"no-store"),
                    (b"set-cookie", cookie.encode()),
                ], b'<!doctype html><meta http-equiv="refresh" content="0;url=/app/">')
        elif host_ok and self._cookie_ok(headers):
            return await self.app(scope, receive, send)
        if scope["type"] == "websocket":
            return await send({"type": "websocket.close", "code": 1008})
        return await self._answer(send, 403, [(b"content-type", b"text/plain; charset=utf-8")],
                                  "Nur über das Archon-Fenster erreichbar.".encode())

    @staticmethod
    async def _answer(send, status, headers, body=b""):
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": body})


def _load_user_env(path: Path) -> None:
    if path.is_file():
        from dotenv import dotenv_values
        for key, value in dotenv_values(path).items():
            if value and key.endswith("_API_KEY"):
                os.environ[key] = value


def _ensure_fresh_solo_onboarding(work: Path) -> None:
    """Aktiviert den Einrichtungsassistenten bei einem frischen Einzelplatz-Datenordner."""
    settings_path = work / "settings.json"
    if not settings_path.is_file():
        return
    data = _read_json(settings_path)
    ob = data.get("onboarding")
    if not isinstance(ob, dict):
        ob = {}
    ob["completed"] = False
    ob["dismissed"] = False
    data["onboarding"] = ob
    _write_json(settings_path, data)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--program", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--version", required=True)
    args = parser.parse_args(argv)
    program, data = args.program.resolve(), args.data.resolve()
    work = data / "arbeitsbereich"
    is_fresh_install = not (work / MANIFEST).exists()
    for folder in (work / "agent_workspace", data / "home" / ".hermes", data / "obsidian", data / "pruefkette"):
        folder.mkdir(parents=True, exist_ok=True)

    own_env = dict(os.environ)
    _emit_status("Datenordner wird eingerichtet …" if is_fresh_install else "Datenordner wird geprüft …")
    env = solo_environment(own_env, data, load_keys(data))
    os.environ.clear()
    os.environ.update(env)
    _emit_status("Programmdateien werden vorbereitet …")
    kept = sync_program(program, work, args.version)
    if is_fresh_install:
        _ensure_fresh_solo_onboarding(work)
    if kept:
        print(f"Eigene Dateien behalten: {len(kept)}", file=sys.stderr)
    if is_fresh_install:
        _emit_status("Design-Einstellungen werden geprüft …")
        look = import_look(data, work, own_env)
        if look:
            print(f"Aussehen übernommen: {', '.join(look)}", file=sys.stderr)
    _load_user_env(work / ".env")
    isolate_network()
    isolate_files()
    os.chdir(work)
    sys.path.insert(0, str(work))

    listener = open_port(data)
    port = listener.getsockname()[1]
    token = secrets.token_urlsafe(32)
    os.environ["ARCHON_INTERNAL_PORT"] = str(port)
    os.environ["ARCHON_DESKTOP_GATE_TOKEN"] = token
    # WebAuthn/Passkeys erlauben localhost (Secure Context), aber keine 127.0.0.1-IP.
    os.environ["ARCHON_PASSKEY_RP_ID"] = "localhost"
    os.environ["ARCHON_PASSKEY_ORIGIN"] = f"http://localhost:{port}"
    os.environ["ARCHON_PASSKEY_ORIGINS"] = f"http://localhost:{port}"
    _emit_status("Archon-Dienst startet …")

    import uvicorn

    from main import app

    server = uvicorn.Server(uvicorn.Config(DesktopGate(app, token, port), access_log=False))

    def stop_with_window() -> None:
        # Schließt das Fenster oder stürzt es ab, endet die Standardeingabe.
        # os.read statt sys.stdin: Der Puffer bliebe beim Beenden gesperrt.
        while os.read(0, 1024):
            pass
        server.should_exit = True

    def announce() -> None:
        while not server.started:
            if server.should_exit:
                return
            threading.Event().wait(0.1)
        print(
            "ARCHON_BEREIT "
            + json.dumps({"url": f"http://localhost:{port}{START_PATH}?token={token}", "port": port}),
            flush=True,
        )

    threading.Thread(target=stop_with_window, daemon=True).start()
    threading.Thread(target=announce, daemon=True).start()
    server.run(sockets=[listener])
    return 0 if server.started else 1


if __name__ == "__main__":
    raise SystemExit(main())
