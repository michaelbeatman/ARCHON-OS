"""Einmalige Anmeldung bei JTL-Wawi: ``python -m backend.arcx_connectors.jtl_register http://127.0.0.1:5883``

JTL zeigt den Schluessel genau einmal. Er erscheint nur in diesem Fenster und wird nicht gespeichert.
"""
from __future__ import annotations

import asyncio
import sys
from typing import Any, Callable, Dict

from backend.arcx_connectors import Api, ConnectorError, own_server
from backend.arcx_connectors.jtl import API_PATH, APP_ID, APP_VERSION, _lower

# JTL verlangt ein Symbol: ein durchsichtiger Bildpunkt als PNG.
_ICON = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
_APP: Dict[str, Any] = {
    "AppId": APP_ID, "DisplayName": "Archon OS", "Description": "Liest Kunden, Aufträge, Artikel und Bestände, legt Kunden an.",
    "Version": APP_VERSION, "ProviderName": "Archon OS", "ProviderWebsite": "https://localhost", "AppIcon": _ICON,
    "MandatoryApiScopes": ["all.read", "customer.createcustomer"], "RegistrationType": 0,
}


async def register(address: str, wait: Callable[[str], Any] = input) -> str:
    api = Api("JTL-Wawi", f"{own_server(address)}/{API_PATH}", {"X-ChallengeCode": "archon-os"}, private=True)
    request = _lower(await api.post_json("authentication", _APP)).get("registrationrequestid")
    if not request:
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "JTL-Wawi hat die Anmeldung nicht angenommen.")
    await asyncio.to_thread(wait, "Bitte Archon OS jetzt in JTL-Wawi unter Admin > App-Registrierung bestätigen, dann hier Enter drücken. ")
    key = (_lower(await api.get_json(f"authentication/{request}")).get("token") or {}).get("apikey")
    if not key:
        raise ConnectorError("CONNECTOR_REFUSED", "JTL-Wawi hat noch keinen Schlüssel ausgegeben. Bitte die Anmeldung neu starten und erst bestätigen.")
    return str(key)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Aufruf: python -m backend.arcx_connectors.jtl_register http://127.0.0.1:5883")
    try:
        print("API-Schlüssel (JTL zeigt ihn nur dieses eine Mal):", asyncio.run(register(sys.argv[1])))
    except ConnectorError as exc:
        sys.exit(str(exc))
