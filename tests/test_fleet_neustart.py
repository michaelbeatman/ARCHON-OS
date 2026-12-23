"""Selbstheilung laesst keinen Dienst gestoppt zurueck.

Befund 22.12.2026: Docker beantwortet stop/start mit 204/304 OHNE Body. Der
Graceful-Pfad wertete das als Fehler, schickte nie ``start`` und stoppte alle
zwei Minuten erneut (72 h: 605x hermes, 174x omniroute, 1x start). Betroffen
waren auch Container, die gerade erst hochfuhren.
"""
from __future__ import annotations

import pytest

from backend import fleet_restart_policy as policy
from backend import fleet_self_healing as fleet
from utils.docker_client import DockerClient, DockerError


class _Docker(DockerClient):
    """Echter Client, nur die HTTP-Schicht ist ersetzt."""

    def __init__(self, antworten):
        super().__init__()
        self.antworten, self.rufe = antworten, []

    def _request_raw(self, method, path, payload=None, timeout=0):
        aktion = path.split("?")[0].rsplit("/", 1)[1]
        self.rufe.append(aktion)
        antwort = self.antworten[aktion]
        if isinstance(antwort, Exception):
            raise antwort
        return antwort, b""


@pytest.fixture(autouse=True)
def _umgebung(monkeypatch):
    policy.reset()
    monkeypatch.setattr(fleet, "_FLEET_GRACEFUL_RESTART", True)
    monkeypatch.setattr(fleet, "_audit_strict", lambda: False)
    monkeypatch.setattr(fleet, "_check_main_process_heartbeat", lambda: {"status": "ok"})
    monkeypatch.setattr(fleet, "_post_heartbeat_webhook", lambda *a, **k: True)
    from backend.audit_log import chained_audit_log
    from backend.notification_hub import notification_hub

    monkeypatch.setattr(chained_audit_log, "record_event", lambda **k: None)
    monkeypatch.setattr(notification_hub, "dispatch_notification", lambda **k: None)
    yield
    policy.reset()


def _neustart(monkeypatch, name="n8n", **antworten):
    docker = _Docker(antworten)
    monkeypatch.setattr(fleet, "_docker_client", lambda: docker)
    return fleet.restart_service_container(name), docker.rufe


@pytest.mark.parametrize("stop", [204, 304])
def test_leere_antwort_ist_erfolg_und_start_folgt(monkeypatch, stop):
    res, rufe = _neustart(monkeypatch, stop=stop, start=204)
    assert rufe == ["stop", "start"]
    assert res["status"] == "success"


def test_start_folgt_auch_wenn_stop_haengt(monkeypatch):
    res, rufe = _neustart(monkeypatch, stop=DockerError("timeout"), start=304)
    assert rufe == ["stop", "start"]
    assert res["status"] == "success"


def test_abgelehnter_start_ist_ein_fehler(monkeypatch):
    res, _ = _neustart(monkeypatch, stop=204, start=403)
    assert res["status"] == "failed"


def test_proxy_wird_nie_ueber_sich_selbst_gestoppt(monkeypatch):
    res, rufe = _neustart(monkeypatch, "docker-socket-proxy", stop=204, start=204)
    assert rufe == []
    assert res["status"] == "failed"


def _pruefen(monkeypatch, status, dienst="hermes"):
    rufe = []
    monkeypatch.setattr(fleet, "_list_containers", lambda: {dienst: status})
    monkeypatch.setattr(fleet, "restart_service_container", lambda n: rufe.append(n) or {"status": "success", "service": n})
    res = fleet.check_fleet_and_heal.__wrapped__([dienst])
    assert res["status"] in ("ok", "degraded"), res
    return rufe, res


@pytest.mark.parametrize("status", [
    "Up 10 seconds (health: starting)", "Up 2 minutes (unhealthy)", "Up About a minute (unhealthy)",
])
def test_hochfahrender_dienst_wird_in_ruhe_gelassen(monkeypatch, status):
    rufe, res = _pruefen(monkeypatch, status)
    assert rufe == []
    assert res["missing_services"] == ["hermes"]


@pytest.mark.parametrize("status", [
    "Exited (137) 2 hours ago", "Up 5 minutes (unhealthy)", "Up About an hour (unhealthy)", "Up 2 hours (unhealthy)",
])
def test_ausgefallener_dienst_wird_neu_gestartet(monkeypatch, status):
    assert _pruefen(monkeypatch, status)[0] == ["hermes"]


def test_wartezeit_waechst_und_endet_mit_gesundem_dienst(monkeypatch):
    uhr = [1000.0]
    monkeypatch.setattr(policy.time, "monotonic", lambda: uhr[0])
    kaputt = "Up 20 minutes (unhealthy)"
    assert _pruefen(monkeypatch, kaputt)[0] == ["hermes"]
    uhr[0] += 120
    assert _pruefen(monkeypatch, kaputt)[0] == []
    uhr[0] += 600
    assert _pruefen(monkeypatch, kaputt)[0] == ["hermes"]
    uhr[0] += 720
    assert _pruefen(monkeypatch, kaputt)[0] == []
    assert _pruefen(monkeypatch, "Up 3 hours (healthy)")[0] == []
    assert _pruefen(monkeypatch, kaputt)[0] == ["hermes"]
