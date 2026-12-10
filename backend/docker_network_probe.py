"""Leaf-Probe fuer Docker-Netzwerke (Engine-API-1.55-Kompatibilitaet).

Hintergrund: Docker Engine 29.x hat ``GET /networks/<name>/json`` entfernt
(verifiziert gegen 29.6.1, API 1.55: der Endpoint antwortet 404, waehrend
``POST`` auf denselben Pfad 403 vom Socket-Proxy liefert — die ACL greift also,
Docker kennt die Route nicht mehr). ``GET /networks`` ist weiterhin erlaubt
(Proxy-Flag ``NETWORKS=1``) und liefert pro Netzwerk ``Name``, ``Id``,
``Driver`` und ``Internal`` — genau die Felder, die die Fail-Closed-Pruefung
der Zero-Egress-Worker-Netze braucht.

Dieses Modul ist ein Leaf: es importiert nichts aus ``backend/`` oder
``archon/`` und haelt ``llm_egress_guard.py`` unter seinem LOC-Ratchet.
"""

from __future__ import annotations

import json
import subprocess
from typing import Any, Dict, List, Optional


def _docker_args() -> List[str]:
    """Proxy zuerst, kein stiller Roh-Socket (Auftrag von ``utils.docker_client``)."""
    try:
        from utils.docker_client import docker_cli_host_args

        return ["docker", *docker_cli_host_args()]
    except Exception:
        return ["docker"]


def list_networks(timeout: int = 5) -> Optional[List[Dict[str, Any]]]:
    """``docker network ls`` als JSON-Objekte — ``None`` bei nicht messbarem Zustand.

    ``None`` heisst bewusst "keine Aussage" und wird vom Aufrufer als Fallback
    behandelt; eine leere Liste dagegen ist eine echte Aussage ("kein Netz da").
    """
    try:
        proc = subprocess.run(
            [*_docker_args(), "network", "ls", "--format", "{{json .}}"],
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        if proc.returncode != 0:
            return None
        return [json.loads(line) for line in proc.stdout.splitlines() if line.strip()]
    except Exception:
        return None


def inspect_network_via_list(network_name: str) -> Optional[Dict[str, Any]]:
    """Isolations-Status eines Netzes aus ``GET /networks`` (ohne inspect-Endpoint).

    Rueckgabe ``None`` bedeutet: die Liste war nicht abrufbar, der Aufrufer soll
    seinen eigenen Fehlerpfad nehmen. Ein gefundenes Netz liefert dieselbe
    Struktur wie der inspect-Pfad, damit die Fail-Closed-Pruefung unveraendert
    auf ``exists`` und ``internal_no_internet_route`` pruefen kann.
    """
    listing = list_networks()
    if listing is None:
        return None
    entry = next((n for n in listing if str(n.get("Name", "")) == network_name), None)
    if not entry:
        return {
            "network_name": network_name,
            "exists": False,
            "internal_no_internet_route": False,
            "driver": None,
            "error": (
                "Netzwerk nicht in GET /networks gefunden "
                "(inspect-Endpoint ab Engine-API 1.55 entfernt)"
            ),
        }
    return {
        "network_name": entry.get("Name", network_name),
        "network_id": str(entry.get("Id", ""))[:12],
        "exists": True,
        "internal_no_internet_route": str(entry.get("Internal", "")).lower() == "true",
        "driver": entry.get("Driver", "bridge"),
        "options": {},
    }
