"""WELLE-06 / D10-M3: Alle DB-Konsumenten müssen DASSELBE Datenverzeichnis sehen.

Der SQLite-I/O-Fix vom 2026-11-30 hat die Primär-Daten von `./data`
(Windows-Bind) auf das Volume `archon_data` verschoben — aber nur für den
Hauptdienst. Der litestream-Replikator mountete weiterhin den alten
Host-Ordner `./data:/app/data`. Folge: Der DR-Dienst hätte eine veraltete
Kopie repliziert (nachgewiesen: abweichende ops.db-Digests, agentic_memory.db
mit 22 Tabellen Differenz), und `backup_archon.py` hätte dieselbe Quelle
gesichert. Genau diese Klasse — „Umzug vergisst einen Konsumenten" — fängt
dieser Vertrag: jeder Dienst, der /app/data mountet, muss denselben Quellpfad
wie der Primärdienst verwenden; ein Host-Bind auf `./data` ist unzulässig.
"""

from __future__ import annotations

import re
from pathlib import Path

import yaml

REPO = Path(__file__).resolve().parents[2]
COMPOSE = REPO / "docker-compose.yml"
DATA_TARGET = "/app/data"
HOST_BIND_VERBOTEN = {"data", "./data"}


def _services() -> dict:
    with COMPOSE.open(encoding="utf-8") as fh:
        return yaml.safe_load(fh)["services"]


def _source_for(service: dict, target: str) -> str | None:
    for entry in service.get("volumes", []) or []:
        if isinstance(entry, dict):  # long syntax
            entry = f"{entry.get('source')}:{entry.get('target')}"
        if not isinstance(entry, str) or not entry.endswith(":" + target):
            continue
        # Windows-Laufwerksbuchstaben (C:\...) dürfen das Split-Muster nicht brechen.
        source, _, _ = entry.rpartition(":" + target)
        return source
    return None


def test_welle_06_alle_datenkonsumenten_teilen_die_primaerquelle():
    services = _services()

    # container_name ist im Compose eine Variable (${ARCHON_CONTAINER_NAME:-ARCHON-OS})
    # -> case-insensitiv suchen, zusätzlich über den Dienstschlüssel.
    primary = next(
        (
            s
            for name, s in services.items()
            if name.lower() == "archon-os"
            or "archon-os" in str((s or {}).get("container_name") or "").lower()
        ),
        None,
    )
    assert primary is not None, "Primärdienst (container_name: ARCHON-OS) nicht gefunden"
    primaerquelle = _source_for(primary, DATA_TARGET)
    assert primaerquelle, f"Primärdienst mountet {DATA_TARGET} nicht"

    # Nur Dienste, die ARCHONs DBs konsumieren (lesen/replizieren/sichern).
    # Andere Compose-Dienste (omniroute, uptime-kuma, …) mounten ihren EIGENEN
    # Ordner auf denselben Container-Pfad — das ist kein Konsum dieser Daten.
    # Neuer Sidecar (Backup/Sync): hier eintragen, dann erzwingt der Vertrag
    # automatisch den gleichen Quellpfad.
    konsumenten = {"archon-os", "litestream"}
    fehlend = sorted(k for k in konsumenten if k not in services)
    assert not fehlend, f"Konsumenten-Dienste fehlen im Compose: {fehlend}"
    abweichend: list[str] = []
    for name in sorted(konsumenten):
        quelle = _source_for(services.get(name) or {}, DATA_TARGET)
        if quelle is None:
            abweichend.append(f"{name}: mountet {DATA_TARGET} nicht")
        elif quelle != primaerquelle:
            abweichend.append(f"{name}: {quelle} != {primaerquelle}")

    assert not abweichend, (
        "Dienste mit abweichender Datenquelle unter "
        f"{DATA_TARGET}: {abweichend} — sie würden eine veraltete Kopie lesen "
        "(SQLite-I/O-Fix 2026-11-30 hat nur den Primärdienst umgezogen)."
    )


def test_welle_06_kein_host_bind_auf_data():
    services = _services()
    treffer = [
        name
        for name, service in services.items()
        if (_source_for(service or {}, DATA_TARGET) or "").strip() in HOST_BIND_VERBOTEN
    ]
    assert not treffer, (
        f"Host-Bind ./data:{DATA_TARGET} bei {treffer} — der Windows-Bind hat "
        "kein verlässliches SQLite-Locking (Locking-/Korruptionsrisiko, "
        "vgl. SQLite-I/O-Fix 2026-11-30 und readyz-Ursache state.db)."
    )


def test_welle_06_replikat_liegt_nicht_im_datenordner():
    """Audit D10: Ein Volume-Verlust der Primär-DB darf das Replikat nicht mitnehmen."""
    services = _services()
    litestream = services.get("litestream") or {}
    mountquellen = {
        str(e).split(":", 1)[0].strip() for e in (litestream.get("volumes") or []) if isinstance(e, str)
    }
    assert "./data" not in mountquellen, (
        "litestream mountet ./data — dort liegt laut Audit D10 bewusst KEIN Replikat mehr"
    )
    konfig = REPO / "config" / "litestream.yml"
    if konfig.exists():
        inhalt = konfig.read_text(encoding="utf-8")
        assert not re.search(r"^\s*path:\s*\./data/", inhalt, re.M), (
            "config/litestream.yml zeigt ein Replikat unter ./data (Audit D10 verbietet das)"
        )


def test_welle_05_alle_dienste_sehen_dasselbe_replikat():
    """Replikat-Ziel (WELLE-05): wer schreibt und wer prüft, muss dasselbe Volume sehen.

    Sonst schreibt litestream Replikate an einen Ort, den der 6-h-Restore-Gate in
    archon-os nie sieht (oder umgekehrt) — der DR-Nachweis wäre wertlos. Zusätzlich
    darf das Ziel kein Windows-Bind sein (virtiofs ohne verlässliches Locking).
    """
    services = _services()
    ziele = {}
    for name in ("archon-os", "litestream"):
        service = services.get(name) or {}
        for eintrag in service.get("volumes") or []:
            if isinstance(eintrag, str) and "/opt/litestream_replicas" in eintrag:
                quelle = eintrag.split(":")[0].strip()
                ziele[name] = quelle
    assert set(ziele) == {"archon-os", "litestream"}, f"Replikat-Mount fehlt bei: {set(ziele)}"
    assert ziele["archon-os"] == ziele["litestream"], (
        f"Replikat-Quellen divergieren: {ziele} — Replikator und Restore-Gate sehen "
        "unterschiedliche Orte"
    )
    quelle = ziele["litestream"]
    assert not quelle.startswith("./") and not quelle.startswith("dr_"), (
        f"Replikat-Ziel '{quelle}' ist ein Host-Bind (virtiofs ohne verlässliches Locking)"
    )
