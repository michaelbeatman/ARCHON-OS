"""ARCX-Harness: fremde Agenten-Programme (OpenCode, Claude Code, Codex) als Baustein.

Gemeinsamer Rahmen fuer alle Programme: Arbeitskopie statt Original, Reservierung in der
BudgetBank, Abbruch beim Erreichen der Kosten- oder Token-Grenze, Ergebnis als Patch.
Ein Treiber (``HarnessDriver``) uebersetzt nur Start und Ausgabe des Programms. Die Freigabe
haelt der Workflow-Runner vor dem Start (``safety.require_hitl``).
"""
from __future__ import annotations

import asyncio
import difflib
import fnmatch
import hashlib
import json
import logging
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Set

logger = logging.getLogger("archon_os")

DEFAULT_MAX_COST_EUR = 0.50
DEFAULT_MAX_TOKENS = 400_000
MAX_COPY_FILES = 5_000
MAX_COPY_BYTES = 200 * 1024 * 1024
_PATCH_LIMIT_BYTES = 512 * 1024
_SPARE_BYTES = 32 * 1024 * 1024
_LINE_LIMIT = 32 * 1024 * 1024
_ANSWER_LIMIT = 24_000
RECORD_NAME = "ergebnis.json"

# Nie in die Arbeitskopie: Geheimnisse, Ballast und Dateien, aus denen ein
# Agenten-Programm beim Start eigenen Code oder eigene Regeln laedt.
_SKIP_NAMES = (
    ".git", "node_modules", ".venv", "venv", "__pycache__",
    ".env", ".env.*", "*.env", "*.pem", "*.key", "*.pfx", "*.p12", "id_rsa*", "id_ed25519*",
    ".ssh", ".aws", ".npmrc", ".netrc", "auth.json", "credentials*",
    ".opencode", "opencode.json", "opencode.jsonc", ".claude", ".codex", ".mcp.json",
)
# Umgebung fuer fremde Programme: nur, was ein Prozess zum Starten braucht.
_BASE_ENV_KEYS = (
    "PATH", "LANG", "LC_ALL", "TZ", "TMPDIR", "TEMP", "TMP", "LD_LIBRARY_PATH",
    "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS",
    "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "PROGRAMFILES", "PROGRAMDATA",
)
_HOME_KEYS = ("HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA")


class HarnessError(Exception):
    """Abbruch mit einer Meldung, die der Mensch im Workflow liest."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class HarnessJob:
    binary: str
    model: str
    workdir: Path
    home: Path
    gateway_url: str
    gateway_key: str
    max_cost_usd: float


@dataclass
class HarnessUsage:
    input_tokens: int = 0
    output_tokens: int = 0
    text: List[str] = field(default_factory=list)
    error: str = ""
    error_code: str = "HARNESS_FAILED"
    # Nur bei Programmen mit eigener Anmeldung: deren eigene Abrechnung.
    reported_cost_usd: Optional[float] = None
    # True: Das Programm ist fertig und hat abgerechnet. Danach verwirft keine Grenze mehr das Ergebnis.
    finished: bool = False
    model: str = ""
    session: str = ""
    seen: Set[str] = field(default_factory=set)

    @property
    def tokens(self) -> int:
        return self.input_tokens + self.output_tokens


class HarnessDriver:
    """Uebersetzt Start und Ausgabe eines Programms."""

    program: str
    install_hint: str
    # True: eigene Anmeldung und eigene Modelle. Das Programm haelt ``max_cost_usd`` selbst ein
    # und meldet seine Kosten. False: Archons Modell-Zugang, Archon rechnet mit.
    own_account = False

    def command(self, job: HarnessJob) -> List[str]:
        raise NotImplementedError

    def environment(self, job: HarnessJob) -> Dict[str, str]:
        raise NotImplementedError

    def read_line(self, line: str, usage: HarnessUsage) -> None:
        raise NotImplementedError

    def prepaid(self, binary: str) -> bool:
        """Laeuft die Anmeldung ueber ein Abo? Ohne Anmeldung ``HarnessError``."""
        return False

    def explain_failure(self, detail: str) -> None:
        """Darf eine Fehlermeldung des Programms durch einen klareren ``HarnessError`` ersetzen."""

    def finish(self, usage: HarnessUsage) -> None:
        """Nach dem Ende, auch nach einem Abbruch: letzten Verbrauch lesen und aufraeumen."""


def foreign_process_env(extra: Mapping[str, str], *, keep_home: bool = True) -> Dict[str, str]:
    """Kleine Umgebung ohne Archons Schluessel. Nur deklarierte Zugangsdaten kommen dazu."""
    keys = _BASE_ENV_KEYS + (_HOME_KEYS if keep_home else ())
    return {**{k: os.environ[k] for k in keys if os.environ.get(k)}, **extra}


# ----------------------------------------------------------------------
# Arbeitskopie und Patch
# ----------------------------------------------------------------------
def skipped_name(name: str) -> bool:
    return any(fnmatch.fnmatch(name.lower(), pattern) for pattern in _SKIP_NAMES)


def workspace_roots() -> List[str]:
    from archon.core.config import config
    from archon.core.paths import PROJEKTE_DIR
    from backend.arcx_loader import WORKSPACE_DIR

    return [str(WORKSPACE_DIR / "agent_workspace"), PROJEKTE_DIR, "/projects", *config.file_roots]


@dataclass
class CopyReport:
    """Pruefsummen des Stands vor dem Lauf und was sich nicht lesen liess."""

    hashes: Dict[str, str] = field(default_factory=dict)
    unreadable: List[str] = field(default_factory=list)


def _copy_file(path: Path, dest: Path) -> Optional[str]:
    """Kopiert eine Datei und liefert ihre Pruefsumme. ``None`` heisst: Archon darf sie nicht lesen."""
    try:
        data = path.read_bytes()
    except (PermissionError, FileNotFoundError):
        return None
    dest.write_bytes(data)
    shutil.copystat(path, dest)
    return file_sha(data)


def copy_workspace(source: Path, target: Path) -> CopyReport:
    """Kopiert den Ordner ohne Geheimnisse und ohne Verknuepfungen (die koennten hinausfuehren).

    Was Archon nicht lesen darf, fehlt in der Kopie und steht im Bericht. Es gilt spaeter nicht als geloescht.
    """
    report = CopyReport()
    target.mkdir(parents=True, exist_ok=True)
    # Etwas Platz bleibt fuer das Programm selbst. Im Container ist /tmp nur 256 MB gross.
    room = min(MAX_COPY_BYTES, shutil.disk_usage(target).free - _SPARE_BYTES)
    files = size = 0

    def _closed_dir(exc: OSError) -> None:
        report.unreadable.append(f"{Path(exc.filename).relative_to(source).as_posix()}/")

    for current, dirs, names in os.walk(source, onerror=_closed_dir, followlinks=False):
        here = Path(current)
        dirs[:] = [d for d in dirs if not skipped_name(d) and not (here / d).is_symlink()]
        dest = target / here.relative_to(source)
        dest.mkdir(parents=True, exist_ok=True)
        for name in names:
            path = here / name
            rel = path.relative_to(source).as_posix()
            try:
                if skipped_name(name) or path.is_symlink() or not path.is_file():
                    continue
                size += path.stat().st_size
            except PermissionError:
                report.unreadable.append(rel)
                continue
            files += 1
            if files > MAX_COPY_FILES or size > room:
                raise HarnessError(
                    "WORKSPACE_TOO_LARGE",
                    f"Der Ordner ist zu groß (höchstens {MAX_COPY_FILES} Dateien und "
                    f"{max(0, room) // 1024 // 1024} MB). Bitte einen Unterordner wählen.",
                )
            digest = _copy_file(path, dest / name)
            if digest is None:
                report.unreadable.append(rel)
            else:
                report.hashes[rel] = digest
    return report


def _files(root: Path) -> Dict[str, Path]:
    found: Dict[str, Path] = {}
    for current, dirs, names in os.walk(root, followlinks=False):
        here = Path(current)
        dirs[:] = [d for d in dirs if not skipped_name(d) and not (here / d).is_symlink()]
        for name in names:
            path = here / name
            if not skipped_name(name) and not path.is_symlink():
                found[path.relative_to(root).as_posix()] = path
    return found


def file_diff(rel: str, old: bytes, new: bytes, *, created: bool, deleted: bool) -> str:
    try:
        old_lines = old.decode("utf-8").splitlines(keepends=True)
        new_lines = new.decode("utf-8").splitlines(keepends=True)
    except UnicodeDecodeError:
        return f"Binärdatei geändert: {rel}\n"
    lines = difflib.unified_diff(
        old_lines, new_lines,
        "/dev/null" if created else f"a/{rel}", "/dev/null" if deleted else f"b/{rel}",
    )
    return "".join(x if x.endswith("\n") else f"{x}\n\\ No newline at end of file\n" for x in lines)


def file_sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _original(source: Path, rel: str, digest: str) -> Optional[bytes]:
    """Alter Inhalt aus dem echten Ordner, sofern er seit dem Start unveraendert ist."""
    try:
        data = (source / rel).read_bytes()
    except OSError:
        return None
    return data if file_sha(data) == digest else None


def collect_changes(before: CopyReport, after: Path, result_dir: Path, source: Path) -> Dict[str, Any]:
    """Legt geaenderte Dateien und einen Patch ab. Das Original bleibt unberuehrt.

    ``ergebnis.json`` haelt den Stand vor dem Lauf fest, damit ``arcx_harness_apply`` spaeter nichts ueberschreibt.
    """
    old, new = before.hashes, _files(after)
    changed: List[Dict[str, str]] = []
    record: List[Dict[str, str]] = []
    patch: List[str] = []
    for rel in sorted(old.keys() | new.keys()):
        new_bytes = new[rel].read_bytes() if rel in new else b""
        digest = file_sha(new_bytes) if rel in new else ""
        if old.get(rel) == digest:
            continue
        kind = "neu" if rel not in old else "gelöscht" if rel not in new else "geändert"
        changed.append({"path": rel, "change": kind})
        record.append({
            "path": rel, "change": kind,
            "before": old.get(rel, ""), "after": digest,
        })
        old_bytes = _original(source, rel, old[rel]) if rel in old else b""
        patch.append(
            f"Original während des Laufs geändert: {rel}\n" if old_bytes is None
            else file_diff(rel, old_bytes, new_bytes, created=kind == "neu", deleted=kind == "gelöscht"))
        if rel in new:
            dest = result_dir / "dateien" / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(new_bytes)
    patch_path = result_dir / "aenderungen.patch"
    text = "".join(patch)
    patch_path.write_bytes(text.encode("utf-8"))
    (result_dir / RECORD_NAME).write_text(
        json.dumps({"source": str(source), "files": record}, ensure_ascii=False, indent=1), encoding="utf-8")
    return {
        "changed_files": changed, "patch_path": str(patch_path), "patch": text[:_PATCH_LIMIT_BYTES],
        "unreadable_files": sorted(before.unreadable),
    }


# ----------------------------------------------------------------------
# Kosten
# ----------------------------------------------------------------------
def _positive(value: Any, fallback: float) -> float:
    try:
        number = float(str(value).replace(",", "."))
    except (TypeError, ValueError):
        return fallback
    return number if number > 0 else fallback


def cost_cap_eur(inputs: Mapping[str, Any], node: Mapping[str, Any]) -> float:
    """Kleinster Wert aus Baustein-Grenze, Schritt-Grenze und Restbudget des Laufs."""
    caps = [_positive(inputs.get("max_cost_eur"), DEFAULT_MAX_COST_EUR)]
    for key in ("max_budget_eur", "cost_limit_eur"):
        if _positive(node.get(key), 0.0):
            caps.append(_positive(node.get(key), 0.0))
    if node.get("_dag_run_cap_remaining_eur") is not None:
        caps.append(max(0.0, float(node["_dag_run_cap_remaining_eur"])))
    return min(caps)


@dataclass(frozen=True)
class _Price:
    """Archons Preis je Million Tokens in USD, einmal vor dem Start gelesen."""

    input_1m: float
    output_1m: float
    unverified: bool

    @classmethod
    def load(cls, model: str) -> "_Price":
        from backend.llm_kernel import cost_unverified, estimate_model_cost_usd

        input_1m = float(estimate_model_cost_usd(model, 1_000_000, 0))
        output_1m = float(estimate_model_cost_usd(model, 0, 1_000_000))
        return cls(input_1m, output_1m, cost_unverified() if input_1m or output_1m else False)

    def cost_usd(self, usage: HarnessUsage) -> float:
        return (usage.input_tokens * self.input_1m + usage.output_tokens * self.output_1m) / 1_000_000


@dataclass(frozen=True)
class _Limits:
    model: str
    price: _Price
    cost_eur: float
    tokens: int
    self_limited: bool = False

    @property
    def cost_usd(self) -> float:
        from backend.daily_budget import USD_TO_EUR_RATE

        return self.cost_eur / USD_TO_EUR_RATE

    def spent_usd(self, usage: HarnessUsage) -> float:
        if not self.self_limited:
            return self.price.cost_usd(usage)
        if usage.reported_cost_usd is not None:
            return usage.reported_cost_usd
        # Vor der eigenen Abrechnung beendet: vorsichtshalber gilt die ganze Grenze.
        return self.cost_usd if usage.tokens else 0.0

    def exceeded(self, usage: HarnessUsage) -> Optional[HarnessError]:
        from backend.daily_budget import USD_TO_EUR_RATE

        if usage.finished:
            return None
        known = not self.self_limited or usage.reported_cost_usd is not None
        spent = self.spent_usd(usage) * USD_TO_EUR_RATE
        if known and spent >= self.cost_eur:
            return HarnessError(
                "TASK_EUR_BUDGET_EXCEEDED",
                f"Kostengrenze erreicht: {spent:.2f} € von {self.cost_eur:.2f} €. Das Programm wurde beendet.",
            )
        if usage.tokens >= self.tokens:
            return HarnessError(
                "TASK_TOKEN_BUDGET_EXCEEDED",
                f"Token-Grenze erreicht: {usage.tokens} von {self.tokens}. Das Programm wurde beendet.",
            )
        return None


# ----------------------------------------------------------------------
# Prozess
# ----------------------------------------------------------------------
def _kill_tree(proc: "asyncio.subprocess.Process") -> None:
    if proc.returncode is not None:
        return
    try:
        if sys.platform == "win32":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True, check=False)
        else:
            os.killpg(proc.pid, signal.SIGKILL)
    except (OSError, ProcessLookupError):
        proc.kill()


async def _read_events(
    proc: "asyncio.subprocess.Process", driver: HarnessDriver, usage: HarnessUsage, limits: _Limits,
) -> None:
    assert proc.stdout is not None
    async for raw in proc.stdout:
        driver.read_line(raw.decode("utf-8", errors="replace"), usage)
        problem = limits.exceeded(usage)
        if problem:
            raise problem


async def _drive(
    driver: HarnessDriver, job: HarnessJob, prompt: str, usage: HarnessUsage, limits: _Limits, timeout: float,
) -> None:
    """Startet das Programm, liest mit und beendet es samt Kindprozessen auf jedem Weg."""
    proc = await asyncio.create_subprocess_exec(
        *driver.command(job),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        cwd=str(job.workdir), limit=_LINE_LIMIT,
        env=foreign_process_env(driver.environment(job), keep_home=False),
        start_new_session=sys.platform != "win32",
    )
    assert proc.stdin is not None and proc.stderr is not None
    stderr_task = asyncio.create_task(proc.stderr.read())
    try:
        async with asyncio.timeout(timeout):
            # Der Auftrag geht ueber stdin: nie in der Prozessliste, nie durch eine Windows-Shell.
            proc.stdin.write(prompt.encode("utf-8"))
            await proc.stdin.drain()
            proc.stdin.close()
            await _read_events(proc, driver, usage, limits)
            code = await proc.wait()
            stderr = (await stderr_task).decode("utf-8", errors="replace").strip()
    except TimeoutError as exc:
        raise HarnessError("HARNESS_TIMEOUT", f"Nach {int(timeout)} Sekunden abgebrochen.") from exc
    finally:
        _kill_tree(proc)
        stderr_task.cancel()
        await asyncio.gather(stderr_task, return_exceptions=True)
        await proc.wait()
    if code != 0 or usage.error:
        detail = (usage.error or stderr[-600:] or f"Exit-Code {code}")
        driver.explain_failure(detail)
        raise HarnessError(usage.error_code, f"{driver.program} meldet einen Fehler: {detail}")


# ----------------------------------------------------------------------
# Einstieg
# ----------------------------------------------------------------------
def source_folder(raw: Any) -> Path:
    from utils.path_jail import PathJailError, safe_path_within

    try:
        folder = Path(safe_path_within(str(raw or ""), workspace_roots(), must_exist=True))
    except PathJailError as exc:
        raise HarnessError(
            "WORKSPACE_NOT_ALLOWED",
            f"{exc} Erlaubt sind Archons Projektordner und die Ordner aus ARCHON_FILE_ROOTS.",
        ) from exc
    if not folder.is_dir():
        raise HarnessError("WORKSPACE_NOT_ALLOWED", "Bitte einen Ordner angeben, keine Datei.")
    return folder


def new_folder(raw: Any) -> Path:
    """Prueft einen Ordner, den es noch nicht gibt: erlaubter Bereich, uebergeordneter Ordner vorhanden."""
    target = Path(str(raw or ""))
    parent = source_folder(target.parent)
    if target.name.startswith(".") or skipped_name(target.name) or not target.name.strip():
        raise HarnessError("WORKSPACE_NOT_ALLOWED", f"Der Ordnername „{target.name}“ ist nicht erlaubt.")
    return parent / target.name


def _ready_folder(raw: Any, node: Mapping[str, Any]) -> Path:
    """Ordner des Auftrags. Ein neuer entsteht erst hier, also nach der Freigabe, die ihn angekuendigt hat."""
    if node.get("new_folder") and not os.path.lexists(str(raw or "")):
        target = new_folder(raw)
        try:
            target.mkdir(exist_ok=True)
        except OSError as exc:
            raise HarnessError("WORKSPACE_NOT_ALLOWED", f"Der Ordner ließ sich nicht anlegen: {exc.strerror or exc}") from exc
    return source_folder(raw)


def _binary(driver: HarnessDriver) -> str:
    found = shutil.which(driver.program)
    if not found:
        raise HarnessError("HARNESS_NOT_INSTALLED", f"{driver.program} ist nicht installiert. {driver.install_hint}")
    return found


def _result_dir(artifact_dir: Path, node: Mapping[str, Any]) -> Path:
    """Eigener Ordner je Schritt und Versuch, sonst mischen sich zwei Ergebnisse."""
    base = re.sub(r"[^A-Za-z0-9_-]+", "_", str(node.get("id") or "")).strip("_")[:64] or "schritt"
    for attempt in range(1, 100):
        target = artifact_dir / (base if attempt == 1 else f"{base}_{attempt}")
        try:
            target.mkdir(parents=True)
            return target
        except FileExistsError:
            continue
    raise HarnessError("RESULT_DIR_FAILED", "Der Ergebnisordner konnte nicht angelegt werden.")


def _strict_privacy() -> bool:
    from backend.privacy_router import get_privacy_config

    return bool(get_privacy_config().get("zero_egress_strict"))


async def _work_in_copy(
    driver: HarnessDriver, source: Path, result_dir: Path, prompt: str, usage: HarnessUsage,
    limits: _Limits, timeout: float,
) -> Dict[str, Any]:
    binary = _binary(driver)
    # Bewusst ausserhalb des Projekts: Agenten-Programme lesen Konfiguration auch aus Elternordnern.
    with tempfile.TemporaryDirectory(prefix="archon-harness-", ignore_cleanup_errors=True) as tmp:
        root = Path(tmp).resolve()
        work, home = root / "arbeit", root / "home"
        home.mkdir()
        before = await asyncio.to_thread(copy_workspace, source, work)
        job = HarnessJob(
            binary=binary, model=limits.model, workdir=work, home=home,
            gateway_url=os.environ.get("OMNIROUTE_URL", "http://127.0.0.1:20128/v1").rstrip("/"),
            gateway_key=os.environ.get("OMNIROUTE_API_KEY", "").strip(), max_cost_usd=limits.cost_usd,
        )
        await _drive(driver, job, prompt, usage, limits, timeout)
        return await asyncio.to_thread(collect_changes, before, work, result_dir, source)


def _summary(usage: HarnessUsage, changes: Mapping[str, Any]) -> str:
    lines = ["\n".join(usage.text).strip()[:_ANSWER_LIMIT] or "(keine Textantwort)", ""]
    files = changes["changed_files"]
    if not files:
        lines.append("Keine Dateien geändert.")
    else:
        lines.append(f"{len(files)} {'Datei' if len(files) == 1 else 'Dateien'} geändert, das Original ist unverändert. Patch: {changes['patch_path']}")
        lines += [f"- {f['path']} ({f['change']})" for f in files[:50]]
    if hidden := changes["unreadable_files"]:
        lines += ["", f"Archon darf {len(hidden)} {'Eintrag' if len(hidden) == 1 else 'Einträge'} im Ordner nicht lesen, das Programm kannte sie nicht:"]
        lines += [f"- {name}" for name in hidden[:20]]
    return "\n".join(lines)


def _failure(code: str, message: str) -> Dict[str, Any]:
    # needs_human: kein automatischer zweiter Versuch, der ohne neue Freigabe wieder Geld kostet.
    return {"status": "error", "error_code": code, "error": message, "content": "", "needs_human": True}


def _finish(driver: HarnessDriver, usage: HarnessUsage) -> None:
    try:
        driver.finish(usage)
    except OSError:
        logger.exception("[Harness] %s: Aufräumen fehlgeschlagen", driver.program)


async def run_harness(
    driver: HarnessDriver, *, inputs: Mapping[str, Any], settings: Mapping[str, Any],
    node: Mapping[str, Any], artifact_dir: Path, timeout_sec: int,
) -> Dict[str, Any]:
    """Ein kompletter Lauf: Budget reservieren, arbeiten lassen, abrechnen, Patch ablegen."""
    from backend.role_budget_engine import budget_bank

    own = driver.own_account
    # Das Modell der Station stammt aus Archons Liste. Programme mit eigener Anmeldung kennen es nicht.
    model = str(inputs.get("model") or (None if own else node.get("model")) or settings.get("default_model") or "auto").strip()
    limits = _Limits(
        model=model, price=_Price(0.0, 0.0, False) if own else await asyncio.to_thread(_Price.load, model),
        cost_eur=cost_cap_eur(inputs, node), self_limited=own,
        tokens=int(_positive(settings.get("max_tokens"), DEFAULT_MAX_TOKENS)),
    )
    try:
        if _strict_privacy():
            raise HarnessError(
                "ZERO_EGRESS_BLOCKED",
                "Der strenge Datenschutz-Modus ist an. Fremde Agenten dürfen dann keine Dateien verarbeiten.",
            )
        source = _ready_folder(inputs.get("workspace_dir"), node)
        if own and limits.cost_eur <= 0:
            raise HarnessError("TASK_EUR_BUDGET_EXCEEDED", "Das Budget dieses Laufs ist verbraucht.")
        prepaid = await asyncio.to_thread(driver.prepaid, _binary(driver))
    except HarnessError as exc:
        return _failure(exc.code, str(exc))

    billable = not prepaid and (own or limits.price.input_1m or limits.price.output_1m)
    # Abo, kostenlose und lokale Modelle duerfen auch bei verbrauchtem Tagesbudget laufen.
    hold = await asyncio.to_thread(
        budget_bank.reserve, str(node.get("agent_id") or "default"), str(node.get("kanban_task_id") or "") or None,
        0, limits.cost_eur if billable else 0.0, str(node.get("id") or "") or None, timeout_sec + 120,
    )
    if not hold.get("allowed"):
        return _failure(str(hold.get("error_code") or "BUDGET_BLOCKED"), str(hold.get("reason") or "Budget erschöpft."))

    usage = HarnessUsage(model=model)
    try:
        result_dir = _result_dir(artifact_dir, node)
        # Etwas frueher als der Workflow-Runner abbrechen, damit dessen Wiederholung nicht greift.
        changes = await _work_in_copy(
            driver, source, result_dir, str(inputs.get("prompt") or ""), usage, limits, max(5.0, timeout_sec - 10.0))
        outcome: Dict[str, Any] = {
            "status": "ok", "content": _summary(usage, changes), "artifact_dir": str(result_dir), **changes,
        }
    except HarnessError as exc:
        outcome = _failure(exc.code, str(exc))
    except OSError as exc:
        logger.exception("[Harness] %s: Dateifehler", driver.program)
        outcome = _failure("HARNESS_FAILED", f"Dateifehler: {exc}")
    finally:
        _finish(driver, usage)
        spent = limits.spent_usd(usage)
        cost = 0.0 if prepaid else spent
        # Direkt und nicht im Thread: muss auch beim Abbruch des Laufs gebucht werden.
        booked = budget_bank.settle(hold["reservation_id"], usage.tokens, cost)
        if booked.get("status") != "settled":
            logger.error("[Harness] Verbrauch nicht gebucht: %s", booked)
    return {
        **outcome, "model": model, "input_tokens": usage.input_tokens, "output_tokens": usage.output_tokens,
        "cost_usd": round(cost, 6), "cost_unverified": limits.price.unverified or (own and not usage.finished),
        **({"plan_value_usd": round(spent, 6)} if prepaid else {}),
    }
