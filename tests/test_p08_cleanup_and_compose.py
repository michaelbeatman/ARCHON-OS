# -*- coding: utf-8 -*-
"""P08 — Tote Altlasten entfernt & docker-compose Neben-Services gehaertet.

Audit-IDs: 10-03 (backend/Dockerfile), 10-05 (Compose-Haertung),
15-03 (config/agents.json), 01-04/01-08 (bewusst NICHT umgesetzt).

Warum 01-04 und 01-08 hier als Negativ-Vertrag stehen:
Der Audit-Eintrag behauptete "0 Referenzen" fuer ``/plugin/toggle`` und
``AgentRouter.suspend_task``. Beides ist falsch — die Route wird von
``static/js/system_settings.js`` (Plugin-Schalter im System-Settings-Tab)
aufgerufen, und ``tests/test_med2_a_dispatch.py`` pinnt das
``NotImplementedError`` als Sicherheitsvertrag. Eine Loeschung waere ein
Funktions- und Testbruch, keine Hygiene. Diese Datei friert den Befund ein,
damit er nicht stillschweigend wieder als "toter Code" auftaucht.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List

import yaml
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]
COMPOSE = ROOT / "docker-compose.yml"

# Laufzeit-/Sicherheitsrelevante Dienste, die nicht haerten-brechen duerfen.
RUNTIME_SERVICES = ("archon-os", "omniroute", "docker-socket-proxy", "archon-autoheal")

# Dienste, die als root laufen und dateiweise Rechte setzen (Volume-Chown,
# Secret-Datei mit chmod 600). cap_drop ALL waere hier ein Start-Risiko ohne
# Nachweis; sie muessen aber no-new-privileges tragen.
CAP_DROP_EXEMPT = {
    "chroma",       # uid=0, Volume-Init unter /chroma/chroma
    "litestream",   # uid=0, legt Replikat-Artefakte an
    "alertmanager",  # uid=0, schreibt /etc/alertmanager/secrets/... + chmod 600
    "grafana",      # Volume-Chown beim First-Run
    "metabase",     # Java-App, H2-Store auf Volume
    "docuseal",     # chownt /data beim Start
}


def _compose() -> Dict[str, Any]:
    return yaml.safe_load(COMPOSE.read_text(encoding="utf-8"))


def _services() -> Dict[str, Any]:
    return _compose()["services"]


# ---------------------------------------------------------------------------
# 10-03 / 15-03 — tote Dateien sind entfernt
# ---------------------------------------------------------------------------


def test_backend_dockerfile_removed() -> None:
    """10-03: ungehaertetes backend/Dockerfile ist kein Build-Ziel mehr."""
    assert not (ROOT / "backend" / "Dockerfile").exists()


def test_config_agents_json_removed() -> None:
    """15-03: die tote 9-ID-Kopie unter config/ verschwindet."""
    assert not (ROOT / "config" / "agents.json").exists()


def test_root_agents_json_survives() -> None:
    """Schutzanker: die SSOT-Root-agents.json darf NICHT mitgeloescht werden."""
    assert (ROOT / "agents.json").exists(), "Root-agents.json ist Source of Truth"


def test_no_compose_file_builds_backend_dockerfile() -> None:
    """Alle Compose-Dateien bauen aus dem Root-Dockerfile, keiner aus backend/."""
    offenders: List[str] = []
    for path in ROOT.glob("docker-compose*.yml"):
        for svc in (yaml.safe_load(path.read_text(encoding="utf-8")) or {}).get("services", {}).values():
            dockerfile = ((svc or {}).get("build") or {}).get("dockerfile")
            if dockerfile and "backend" in str(dockerfile):
                offenders.append(f"{path.name}: {dockerfile}")
    assert not offenders, f"Compose baut aus backend/{offenders}"


# ---------------------------------------------------------------------------
# 10-05 — Compose-Haertung
# ---------------------------------------------------------------------------


def test_every_service_has_no_new_privileges() -> None:
    """Jeder Dienst in docker-compose.yml traegt no-new-privileges:true."""
    missing = [
        name
        for name, svc in _services().items()
        if "no-new-privileges:true" not in " ".join((svc or {}).get("security_opt") or [])
    ]
    assert not missing, f"ohne no-new-privileges: {missing}"


def test_privileged_services_keep_their_hardening() -> None:
    """Laufende Kern-Dienste duerfen nicht kaputt-konfiguriert werden."""
    services = _services()
    for name in RUNTIME_SERVICES:
        assert name in services, f"{name} aus docker-compose.yml verschwunden"
        svc = services[name]
        opts = " ".join(svc.get("security_opt") or [])
        assert "no-new-privileges:true" in opts, f"{name}: no-new-privileges fehlt"
        assert "ALL" in (svc.get("cap_drop") or []), f"{name}: cap_drop ALL fehlt"


def test_cap_drop_covers_non_root_services() -> None:
    """cap_drop ALL fuer alles, was nicht begruendet befreit ist."""
    missing = [
        name
        for name, svc in _services().items()
        if name not in CAP_DROP_EXEMPT and "ALL" not in ((svc or {}).get("cap_drop") or [])
    ]
    assert not missing, f"ohne cap_drop ALL: {missing}"


def test_cap_drop_exemptions_stay_root_documented() -> None:
    """Befreite Dienste muessen noch existieren — sonst ist die Liste veraltet."""
    services = _services()
    stale = sorted(name for name in CAP_DROP_EXEMPT if name not in services)
    assert not stale, f"CAP_DROP_EXEMPT nennt unbekannte Dienste: {stale}"


def test_cap_add_is_explicit_minimal_allowlist() -> None:
    """cap_add darf nur begruendete Minimal-Capabilities enthalten."""
    allowed = {"NET_BIND_SERVICE", "SETUID", "SETGID", "CHOWN", "DAC_OVERRIDE", "FOWNER"}
    for name, svc in _services().items():
        extra = set((svc or {}).get("cap_add") or []) - allowed
        assert not extra, f"{name}: unerwartete Capability {extra}"


def test_no_service_is_privileged_or_host_networked() -> None:
    """Basis-Hygiene: kein privileged:true, kein host-Netzwerk."""
    for name, svc in _services().items():
        svc = svc or {}
        assert svc.get("privileged") is not True, f"{name}: privileged:true gesetzt"
        assert svc.get("network_mode") != "host", f"{name}: host-Netzwerk"


# ---------------------------------------------------------------------------
# 01-04 / 01-08 — Negativ-Vertrag: NICHT entfernt (Grep widerlegt den Audit)
# ---------------------------------------------------------------------------


def test_plugin_toggle_route_still_has_a_ui_consumer() -> None:
    """01-04: /plugin/toggle hat sehr wohl einen UI-Consumer — bleibt bestehen."""
    router_src = (ROOT / "archon" / "routers" / "guardian.py").read_text(encoding="utf-8")
    assert "/api/guardian/plugin/toggle" in router_src
    # Der Grund: der Plugin-Schalter im System-Settings-Tab ruft die Route echt auf.
    ui_src = (ROOT / "static" / "js" / "system_settings.js").read_text(encoding="utf-8")
    assert "/api/guardian/plugin/toggle" in ui_src, "UI-Consumer fehlt -> Audit-Befund neu bewerten"


def test_suspend_task_stays_a_fail_closed_contract() -> None:
    """01-08: suspend_task ist ein gepinnter Fail-Closed-Vertrag, kein toter Stub."""
    src = bereich_text("backend/agent_router.py")
    assert "def suspend_task" in src
    assert "NotImplementedError" in src.split("def suspend_task", 1)[1].split("\n# Global", 1)[0]
