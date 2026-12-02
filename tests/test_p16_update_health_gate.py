# -*- coding: utf-8 -*-
"""P16/10-01 — Health-Gated Auto-Rollback (backend/update_health_gate.py).

Vertraege:
* ``verify_post_update_health`` akzeptiert NUR HTTP 200 + ``alive: true``,
  und nur auf Loopback mit Port 8501 (fremde URL = ValueError, kein Remote-GET).
* ``restart_and_verify_or_rollback`` ruft bei gruenem Health KEINEN Rollback und
  liefert ``verified_success``; nach 3 Fehlschlaegen (503, Timeout, false-Body)
  ruft es ``rollback_fn(snapshot_id)`` GENAU EINMAL und liefert
  ``rolled_back`` — niemals „success".
* Ein fehlschlagender Rollback ist ``rollback_failed``, nicht ``success``.
* Der Produktivpfad in ``system_updater.schedule_delayed_reload`` ist
  verdrahtet: Health rot -> ``rollback_snapshot`` wird aufgerufen.

Netzwerk: der Standard-Port 8501 kann lokal belegt sein (laufende Instanz
oder Windows-Exklusivbereich). Dann laeuft der echte HTTP-Pfad auf dem
eigenen Loopback-Port 18501 (``allowed_ports``); der Guard-Vertrag selbst
wird immer gegen 8501 geprueft.
"""

from __future__ import annotations

import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any, Callable, Iterator, List, Tuple

import pytest

from backend import system_updater, update_health_gate
from backend.update_health_gate import (
    DEFAULT_HEALTH_URL,
    restart_and_verify_or_rollback,
    verify_post_update_health,
)

ALT_PORT = 18501
ALT_URL = f"http://127.0.0.1:{ALT_PORT}/livez"
ALT_PORTS = frozenset({ALT_PORT})

# ---------------------------------------------------------------------------
# Hilfen
# ---------------------------------------------------------------------------


def _recorder(value: Any) -> Tuple[List[Any], Callable[..., Any]]:
    """Sammelt Aufrufe als Tupel (statt Liste) — ``[(sid,)]`` ist pruefbar."""
    calls: List[Any] = []

    def _fn(*args: Any, **kwargs: Any) -> Any:
        calls.append(args if not kwargs else (args, kwargs))
        return value

    return calls, _fn


def _port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.2)
        return sock.connect_ex(("127.0.0.1", port)) == 0


class _Handler(BaseHTTPRequestHandler):
    """Antwortet mit dem Modul-Zustand: Statuscode + Body fuer alle Instanzen."""

    status_code = 200
    body: bytes = b'{"alive": true}'

    def do_GET(self) -> None:  # noqa: N802 - stdlib-Signatur
        self.send_response(self.status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(self.body)))
        self.end_headers()
        self.wfile.write(self.body)

    def log_message(self, fmt: str, *args: Any) -> None:  # noqa: A003 - stdlib
        return


def _serve(port: int) -> HTTPServer:
    server = HTTPServer(("127.0.0.1", port), _Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


@pytest.fixture()
def livez_server() -> Iterator[Tuple[str, frozenset[int], Callable[[], None]]]:
    """Liefert (url, allowed_ports, stop). Bevorzugt 8501, sonst 18501."""
    for port in (8501, ALT_PORT):
        try:
            server = _serve(port)
        except OSError:
            continue
        try:
            yield (f"http://127.0.0.1:{port}/livez", frozenset({port}), server.shutdown)
        finally:
            server.shutdown()
            server.server_close()
        return
    pytest.skip("weder 8501 noch 18501 bindbar")


@pytest.fixture()
def hanging_url() -> Iterator[str]:
    """Server auf 18501, der Verbindungen annimmt, aber NIE antwortet."""
    held: List[Any] = []
    stop = threading.Event()

    def _serve_hanging() -> None:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
            srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            srv.bind(("127.0.0.1", ALT_PORT))
            srv.listen(16)
            srv.settimeout(0.2)
            while not stop.is_set():
                try:
                    conn, _addr = srv.accept()
                except (socket.timeout, TimeoutError):
                    continue
                except OSError:
                    return
                held.append(conn)  # offen halten, nie lesen/antworten

    try:
        threading.Thread(target=_serve_hanging, daemon=True).start()
    except OSError as exc:
        pytest.skip(f"Port {ALT_PORT} nicht bindbar: {exc}")
    for _ in range(100):
        if _port_open(ALT_PORT):
            break
        time.sleep(0.02)
    else:
        pytest.skip(f"Haenge-Server auf {ALT_PORT} nicht erreichbar")
    try:
        yield ALT_URL
    finally:
        stop.set()
        for conn in held:
            try:
                conn.close()
            except OSError:
                pass


# ---------------------------------------------------------------------------
# verify_post_update_health
# ---------------------------------------------------------------------------


def test_verify_health_accepts_200_with_alive_true(livez_server: Tuple[str, frozenset[int], Callable[[], None]]) -> None:
    url, ports, _stop = livez_server
    _Handler.status_code = 200
    _Handler.body = b'{"alive": true}'
    ok, detail = verify_post_update_health(url, attempts=1, delay_s=0.0, timeout_s=2.0, allowed_ports=ports)
    assert ok is True, detail
    assert "alive=true" in detail

    # Negativprobe gegen die echte Logik: derselbe Server mit 503 wird rot.
    _Handler.status_code = 503
    ok503, detail503 = verify_post_update_health(url, attempts=1, delay_s=0.0, timeout_s=2.0, allowed_ports=ports)
    assert ok503 is False, detail503
    assert "503" in detail503
    _Handler.status_code = 200


def test_verify_health_rejects_200_without_alive(livez_server: Tuple[str, frozenset[int], Callable[[], None]]) -> None:
    """HTTP 200 allein ist kein Liveness-Beweis (Proxy-/Captive-Portal-Body)."""
    url, ports, _stop = livez_server
    for body in (b"<html>maintenance</html>", b'{"alive": false}', b'{"status": "ok"}'):
        _Handler.status_code = 200
        _Handler.body = body
        ok, detail = verify_post_update_health(url, attempts=1, delay_s=0.0, timeout_s=2.0, allowed_ports=ports)
        assert ok is False, (body, detail)
        assert "alive" in detail or "JSON" in detail, detail
    _Handler.body = b'{"alive": true}'


def test_verify_health_retries_then_reports_timeout(hanging_url: str) -> None:
    """Haengender Neustart: 2 Versuche, kein raise, klarer Fehlertext."""
    ok, detail = verify_post_update_health(
        hanging_url, attempts=2, delay_s=0.0, timeout_s=0.2, allowed_ports=ALT_PORTS
    )
    assert ok is False, detail
    assert "attempt 2/2" in detail, detail
    assert "Timeout" in detail or "timed out" in detail, detail

    # Negativprobe: die Retry-Schleife ist keine Attrappe — mit attempts=1
    # meldet der Text den ersten (und einzigen) Versuch.
    ok_single, detail_single = verify_post_update_health(
        hanging_url, attempts=1, delay_s=0.0, timeout_s=0.2, allowed_ports=ALT_PORTS
    )
    assert ok_single is False
    assert "attempt 1/1" in detail_single, detail_single


def test_verify_health_url_guard_is_fail_closed() -> None:
    """Nur Loopback + Port 8501 + http: sonst ValueError (kein Remote-GET)."""
    for bad in (
        "http://example.com:8501/livez",
        "http://10.0.0.5:8501/livez",
        "https://127.0.0.1:8501/livez",
        "http://127.0.0.1:9999/livez",
        "http://127.0.0.1:18501/livez",  # nur der feste Vertragsport ist erlaubt
    ):
        with pytest.raises(ValueError):
            verify_post_update_health(bad, attempts=1, delay_s=0.0, timeout_s=0.1)

    assert DEFAULT_HEALTH_URL == "http://127.0.0.1:8501/livez"
    with pytest.raises(ValueError):
        verify_post_update_health(attempts=0)


# ---------------------------------------------------------------------------
# restart_and_verify_or_rollback
# ---------------------------------------------------------------------------


def test_verified_success_never_calls_rollback() -> None:
    restarts, restart_fn = _recorder(None)
    rollbacks, rollback_fn = _recorder({"status": "success"})
    health_calls: List[int] = []

    def health_fn() -> Tuple[bool, str]:
        health_calls.append(1)
        return True, "HTTP 200 + alive=true"

    result = restart_and_verify_or_rollback(
        "snap_ok", restart_fn=restart_fn, health_fn=health_fn, rollback_fn=rollback_fn
    )
    assert result["status"] == "verified_success", result
    assert result["rolled_back"] is False
    assert len(restarts) == 1, "Restart muss genau einmal laufen"
    assert len(health_calls) == 1, "bei sofortigem Erfolg keine Wiederholung"
    assert rollbacks == [], "gesunder Health darf NIE rollbacken"

    # Negativprobe: ein Rollback-Aufruf waere sichtbar.
    with pytest.raises(AssertionError):
        assert rollbacks == [("snap_ok",)]


@pytest.mark.parametrize(
    "health_reply, expected_fragment",
    [
        ((False, "HTTP 503 von 127.0.0.1"), "503"),
        ((False, "nicht erreichbar (TimeoutError: timed out)"), "Timeout"),
        ((False, "HTTP 200, aber alive != true"), "alive"),
    ],
    ids=["http-503", "timeout", "alive-false"],
)
def test_three_failed_health_checks_trigger_exactly_one_rollback(
    health_reply: Tuple[bool, str], expected_fragment: str
) -> None:
    restarts, restart_fn = _recorder(None)
    rollbacks, rollback_fn = _recorder({"status": "success", "snapshot_id": "snap_bad"})
    health_calls: List[int] = []

    def health_fn() -> Tuple[bool, str]:
        health_calls.append(1)
        return health_reply

    result = restart_and_verify_or_rollback(
        "snap_bad", restart_fn=restart_fn, health_fn=health_fn, rollback_fn=rollback_fn
    )

    assert len(health_calls) == 3, f"genau 3 Health-Proben erwartet, waren {len(health_calls)}"
    assert rollbacks == [("snap_bad",)], "Rollback MUSS genau einmal mit der Snapshot-ID laufen"
    assert result["status"] == "rolled_back", result
    assert result["rolled_back"] is True
    assert result["attempts"] == 3
    assert expected_fragment in str(result["health_detail"]), result["health_detail"]
    assert result["status"] != "success"

    # Negativprobe: der alte, blinde Erfolgspfad muss rot werden.
    with pytest.raises(AssertionError):
        assert result["status"] == "success"


def test_rollback_error_is_reported_as_rollback_failed() -> None:
    _, restart_fn = _recorder(None)
    rollbacks, rollback_fn = _recorder({"status": "error", "errors": ["a.db: kaputt"]})

    result = restart_and_verify_or_rollback(
        "snap_x",
        restart_fn=restart_fn,
        health_fn=lambda: (False, "HTTP 503"),
        rollback_fn=rollback_fn,
    )
    assert len(rollbacks) == 1
    assert result["status"] == "rollback_failed", result
    assert result["rolled_back"] is False
    assert "a.db" in result["error"], result

    def _boom(_snapshot_id: str) -> Any:
        raise RuntimeError("Snapshot-Pfad weg")

    result_exc = restart_and_verify_or_rollback(
        "snap_x",
        restart_fn=lambda: None,
        health_fn=lambda: (False, "HTTP 503"),
        rollback_fn=_boom,
    )
    assert result_exc["status"] == "rollback_failed"
    assert "Snapshot-Pfad weg" in result_exc["error"]


def test_restart_exception_does_not_block_verification() -> None:
    """Restart-Fehler wird gefuehrt, aber die Health-Probe entscheidet."""

    def _restart_boom() -> Any:
        raise RuntimeError("docker fehlt")

    result = restart_and_verify_or_rollback(
        "snap_r",
        restart_fn=_restart_boom,
        health_fn=lambda: (True, "HTTP 200 + alive=true"),
        rollback_fn=lambda sid: pytest.fail("kein Rollback bei gesundem Health"),
    )
    assert result["status"] == "verified_success"
    assert "docker fehlt" in result["restart_error"]


# ---------------------------------------------------------------------------
# Verdrahtung: system_updater.schedule_delayed_reload
# ---------------------------------------------------------------------------


def test_updater_wiring_rolls_back_when_livez_stays_red(monkeypatch: pytest.MonkeyPatch) -> None:
    """Produktivpfad: Health rot -> rollback_snapshot wird automatisch gerufen."""
    monkeypatch.setenv("ARCHON_ALLOW_SELF_RESTART", "true")
    monkeypatch.setattr(update_health_gate, "verify_post_update_health", lambda *_a, **_k: (False, "HTTP 503"))
    monkeypatch.setattr(system_updater.subprocess, "run", _fake_compose_ok)

    rollback_calls: List[str] = []

    def _rollback(snapshot_id: str) -> dict[str, Any]:
        rollback_calls.append(snapshot_id)
        return {"status": "success", "snapshot_id": snapshot_id}

    monkeypatch.setattr(system_updater, "rollback_snapshot", _rollback)

    result = system_updater.schedule_delayed_reload(delay=0.0, snapshot_id="snap_wire")

    assert rollback_calls == ["snap_wire"], "Update ohne /livez-Beweis muss zurueckrollen"
    assert result["status"] == "rolled_back", result
    assert result["restarted"] is True

    # Negativprobe: ohne ID bleibt der alte, unverifizierte Vertrag aktiv.
    rollback_calls.clear()
    legacy = system_updater.schedule_delayed_reload(delay=0.0)
    assert rollback_calls == []
    assert legacy["status"] == "restarted"


def test_updater_wiring_skips_restart_without_opt_in(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ARCHON_ALLOW_SELF_RESTART", raising=False)
    called: List[str] = []

    def _fake_rollback(sid: str) -> dict:
        called.append(sid)
        return {"status": "success"}

    monkeypatch.setattr(system_updater, "rollback_snapshot", _fake_rollback)

    result = system_updater.schedule_delayed_reload(delay=0.0, snapshot_id="snap_noopt")
    assert result["status"] == "restart_required"
    assert called == [], "ohne Neustart darf kein Rollback ausgeloest werden"
    assert result["health_verification"] == "nicht_ausgefuehrt"


def _fake_compose_ok(*_args: Any, **_kwargs: Any) -> Any:
    class _Proc:
        returncode = 0
        stdout = "archon-os restarted"
        stderr = ""

    return _Proc()


def test_public_api_is_stable() -> None:
    """Smoke: die oeffentliche API (Namen + Default-URL) bleibt stabil."""
    assert callable(update_health_gate.restart_and_verify_or_rollback)
    assert callable(update_health_gate.verify_post_update_health)
    assert update_health_gate.DEFAULT_PORT == 8501
