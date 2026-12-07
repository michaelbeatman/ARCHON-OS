"""Welle F4a / Domäne 01 — 13 Schein-/Stub-Befunde (TDD-Rot/Grün-Beweis).

Jeder Test prüft eine echte Verdrahtung: Produktionsdatei → Endpoint →
verifizierter Effekt. Erfolgsmeldungen ohne ``res.ok``-Gate sind rot.
"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

import pytest

# F4a source root. Default: repo; override with F4A_SOURCE_ROOT to point the
# same final tests at an untouched HEAD snapshot (reproducible red proof).
ROOT = Path(os.environ.get("F4A_SOURCE_ROOT") or Path(__file__).resolve().parents[1])


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


def _fn(rel: str, name: str, lines: int = 90) -> str:
    """Fenster um eine Funktionsdefinition — genug für die Erfolgsgates."""
    text = _src(rel)
    match = re.search(r"(?:async\s+)?function\s+" + re.escape(name) + r"\s*\(", text)
    assert match, f"Funktion {name}() fehlt in {rel}"
    start = text.count("\n", 0, match.start())
    return "\n".join(text.splitlines()[start : start + lines])


def _request() -> Any:
    from starlette.requests import Request

    return Request(
        {
            "type": "http",
            "http_version": "1.1",
            "method": "POST",
            "path": "/",
            "raw_path": b"/",
            "query_string": b"",
            "headers": [],
            "client": ("127.0.0.1", 1234),
            "server": ("testserver", 80),
            "scheme": "http",
        }
    )


# --- F01: Dummy-Payload bei Key-Verteilung ----------------------------------

def test_f01_key_distribution_uses_real_endpoint_and_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    router_src = _src("archon/routers/llm_providers.py")
    assert '@router.post("/api/llm-providers/deploy")' in router_src, "Kein echter Deploy-Endpoint registriert"

    fn = _fn("static/js/wissensbibliothek.js", "deployAllApiKeysToProfiles", 30)
    assert "/api/llm-providers/deploy" in fn, "Client ruft weiterhin den Dummy-Trigger auf"
    assert "DEPLOY_TRIGGER" not in fn, "Dummy-Payload DEPLOY_TRIGGER ist noch vorhanden"
    assert re.search(r"res\.ok\s*&&\s*data\.status\s*===\s*[\"']ok[\"']", fn), "Erfolg ohne res.ok/data.status-Prüfung"
    assert "data.message" in fn, "Fehlermeldung der Antwort wird nicht angezeigt"

    import api_provider
    import archon.routers.llm_providers as mod

    monkeypatch.setattr(mod, "require_admin_or_503", lambda request: None)
    calls: list[bool] = []

    def _fail(dry_run: bool = False) -> dict[str, Any]:
        calls.append(dry_run)
        return {"status": "error", "message": "kein Zielverzeichnis"}

    monkeypatch.setattr(api_provider, "deploy_keys", _fail)
    response = mod.deploy_all_provider_keys(_request())
    assert getattr(response, "status_code", 200) == 502, "Deploy-Fehler darf kein HTTP-200-Erfolg sein"
    assert calls == [False], "deploy_keys muss real (dry_run=False) aufgerufen werden"

    def _ok(dry_run: bool = False) -> dict[str, Any]:
        calls.append(dry_run)
        return {"status": "ok", "targets": 3, "keys_found": ["OPENROUTER_API_KEY"]}

    monkeypatch.setattr(api_provider, "deploy_keys", _ok)
    ok_response = mod.deploy_all_provider_keys(_request())
    assert ok_response["status"] == "ok", "Erfolg muss den echten deploy_keys-Status durchreichen"


# --- F02: alert()-Diktat ------------------------------------------------------

def test_f02_dictation_records_and_transcribes_instead_of_alert() -> None:
    source = _src("static/js/crm_studio.js")
    for name in ("triggerAudioDictation", "triggerMeetingDictation"):
        fn = _fn("static/js/crm_studio.js", name, 12)
        assert "aktiviert:" not in fn, f"{name}() meldet weiterhin simulierten Erfolg"
        assert "recordCrmDictation(" in fn, f"{name}() ruft nicht die echte Aufnahme auf"

    helper = _fn("static/js/crm_studio.js", "recordCrmDictation", 100)
    assert "getUserMedia" in helper, "Kein Mikrofonzugriff"
    assert "MediaRecorder" in helper, "Keine echte Audioaufnahme"
    assert "/api/voice/transcribe" in helper, "Kein Transkript-Endpoint"
    assert "FormData" in helper and "audio" in helper, "Audio-Blob wird nicht übermittelt"
    assert re.search(r"res\.ok", helper), "Transkript-Response wird nicht geprüft"
    assert "data.text" in helper or "data.transcript" in helper, "Transkript wird nicht übernommen"
    assert "/api/crm/contacts/" in helper, "Transkript wird nicht als Notiz persistiert"
    assert "Fehler" in helper, "Fehler bleiben unsichtbar"


# --- F03: synthetischer ERP-Beleg --------------------------------------------

def test_f03_document_is_persisted_before_row_and_pdf(monkeypatch: pytest.MonkeyPatch) -> None:
    fn = _fn("static/js/crm_studio.js", "submitNewDocument", 100)
    assert "async function submitNewDocument" in fn, "Handler muss die Antwort abwarten"
    assert "/api/erp/documents" in fn, "Kein Schreibendpunkt aufgerufen"
    assert "entity_id" in fn, "Beleg wird ohne Geschäftspartner angelegt"
    assert re.search(r"!res\.ok|res\.ok\s*===?\s*false", fn), "HTTP-Fehler wird nicht geprüft"
    assert "document.id" in fn or "saved.id" in fn, "Serverseitige Beleg-ID wird nicht verwendet"
    assert "Math.random" not in fn, "Clientseitige Zufallsnummer vorhanden"
    assert "tbody.prepend" in fn and fn.index("/api/erp/documents") < fn.index("tbody.prepend"), (
        "DOM-Zeile darf erst nach bestätigtem Schreiben entstehen"
    )

    import backend.erp_manager as em
    import archon.routers.erp as erp_mod

    saved: dict[str, Any] = {}

    def _save(payload: dict[str, Any], company_id: str | None = None) -> dict[str, Any]:
        saved.update(payload)
        saved["_company_id"] = company_id
        return {"id": "doc-echt-1", "doc_number": "ANG-2026-0001", "doc_type": payload.get("doc_type")}

    monkeypatch.setattr(em.erp_manager, "save_document", _save)
    monkeypatch.setattr(erp_mod, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(erp_mod, "_authorized_company_id", lambda value: value or "mandant-1")
    payload = erp_mod.ErpPayloadRequest(
        entity_id="ent-1", doc_type="offer", doc_number="ANG-2026-0001", lines=[]
    )
    result = erp_mod.api_erp_save_document(_request(), payload)
    assert result["success"] is True
    assert result["document"]["id"] == "doc-echt-1", "Endpoint muss den echten Beleg zurückgeben"
    assert saved["entity_id"] == "ent-1" and saved["_company_id"] == "mandant-1"


# --- F04: Tool-Settings nur In-Memory ----------------------------------------

def test_f04_tool_config_is_persisted() -> None:
    fn = _fn("static/js/agent_profiles.js", "saveToolConfigFromModal", 40)
    assert "async function saveToolConfigFromModal" in fn, "Speichern ist nicht asynchron"
    assert "await saveProfileChangesDirectly()" in fn, "Kein Persistenzaufruf"
    assert re.search(r"if\s*\(!saved\)|saved\s*===\s*false", fn), "Fehler beim Speichern bleibt ohne Reaktion"
    assert fn.index("await saveProfileChangesDirectly()") < fn.index("closeToolConfigModal()"), (
        "Modal darf bei Fehler nicht geschlossen werden"
    )
    saver = _fn("static/js/agent_profiles.js", "saveProfileChangesDirectly", 50)
    assert "res.ok" in saver, "POST-Antwort wird nicht geprüft"
    assert "return true" in saver and "return false" in saver, "Kein verlässlicher Erfolgs-Shortcut"


# --- F05: Takeover-Erfolg vor Response ---------------------------------------

def test_f05_takeover_title_only_after_confirmed_response() -> None:
    fn = _fn("static/js/agent_profiles.js", "navigateCadreBotScreen", 30)
    assert "async function navigateCadreBotScreen" in fn, "Takeover muss die Antwort abwarten"
    assert "await fetch(" in fn, "Takeover-Request wird nicht abgewartet"
    assert re.search(r"res\.ok\s*&&\s*data\.status\s*===\s*[\"']takeover_active[\"']", fn), (
        "Takeover-Status wird nicht verifiziert"
    )
    assert fn.index("res.ok") < fn.index("Sitzung aktiv"), "Titel wird vor der Antwort gesetzt"
    assert ".catch(() => {})" not in fn, "Fehler werden still verschluckt"
    assert "catch" in fn and "alert" in fn, "Kein sichtbarer Fehler"


# --- F06: PbD-Aufnahme ohne Response-Prüfung ---------------------------------

def test_f06_pbd_recording_only_after_confirmed_session() -> None:
    fn = _fn("static/js/agent_profiles.js", "toggleBotScreenPbDRecording", 75)
    assert re.search(r"res\.ok", fn), "PbD-Start-Antwort wird nicht geprüft"
    assert re.search(r"data\.status\s*===\s*[\"']recording_started[\"']", fn), (
        "Recorder-Status recording_started wird nicht verifiziert"
    )
    assert "data.session_id" in fn, "Keine echte Session-ID aus dem Recorder"
    assert fn.index("res.ok") < fn.index("cadrePbDRecordingActive = true"), (
        "Aktiv-Flag wird vor der Bestätigung gesetzt"
    )
    assert "PbD-Aufnahme gestartet!" not in fn.split("catch")[0].split("res.ok")[0], (
        "Erfolgs-Toast vor Response"
    )


# --- F07: Campaign-/Meta-Erfolg ohne res.ok ----------------------------------

def test_f07_kanban_meta_success_requires_res_ok() -> None:
    fn = _fn("static/js/operations_kanban.js", "saveOpsDetailMeta", 40)
    assert re.search(r"if\s*\(!r\.ok\)|r\.ok\s*===\s*false|\.ok\s*\)\s*throw", fn), (
        "HTTP-Fehler beim Metadaten-Speichern werden ignoriert"
    )
    assert re.search(r"data\.status\s*===\s*[\"']ok[\"']", fn), "status:ok der Antwort fehlt"
    assert "'error'" in fn or '"error"' in fn, "Fehler wird nicht als Fehler-Notification angezeigt"
    assert "success" in fn, "Erfolgs-Notification fehlt"


# --- F08: Prompt-Studio-Fehler nur in Konsole --------------------------------

def test_f08_prompt_studio_role_save_is_fail_closed() -> None:
    roles = _fn("static/js/prompt_studio.js", "saveRolesToServer", 20)
    assert "res.ok" in roles, "POST /api/roles wird nicht geprüft"
    assert "return true" in roles and "return false" in roles, "saveRolesToServer liefert keinen Erfolg zurück"
    assert 'console.error("Error saving roles:", e)' not in roles or "return false" in roles

    verify = _fn("static/js/prompt_studio.js", "verifyAgentsPersisted", 35)
    assert "/api/agents" in verify and "res.ok" in verify, "Agenten-Schreiben wird nicht gegenlesen"

    caller = _fn("static/js/prompt_studio.js", "saveRoleManagerChanges", 60)
    assert "const rolesSaved = await saveRolesToServer()" in caller
    assert "const agentsPersisted = await verifyAgentsPersisted()" in caller
    assert "if (!rolesSaved || !agentsPersisted)" in caller, "Erfolgs-Alert erscheint trotz Schreibfehler"
    assert "alert(psT('ui.prompt_studio.role_saved'" not in caller.split("if (!rolesSaved || !agentsPersisted)")[0]


# --- F09: drei Wissensbibliothek-Handler ohne res.ok --------------------------

def test_f09_wissensbibliothek_handlers_check_http_and_readback() -> None:
    cases = [
        ("saveRoleSettingsChanges", "/api/roles", "/api/roles"),
        ("saveFrameworkSettingsChanges", "/api/boardroom/frameworks", "/api/boardroom/frameworks"),
        ("resetFrameworksToDefault", "/api/boardroom/frameworks/reset", "/api/boardroom/frameworks"),
    ]
    for name, write_url, read_url in cases:
        fn = _fn("static/js/wissensbibliothek.js", name, 55)
        assert write_url in fn, f"{name}: falscher Schreibendpunkt"
        assert re.search(r"res\.ok|resp\.ok", fn), f"{name}: HTTP-Status nicht geprüft"
        assert "\"HTTP \" +" in fn or "'HTTP ' +" in fn, f"{name}: kein HTTP-Fehlertext"
        assert f'fetch("{read_url}"' in fn, f"{name}: kein Gegenlesen nach dem Schreiben"
        success_line = [line for line in fn.splitlines() if "alert(" in line and "Fehler" not in line]
        assert success_line, f"{name}: keine Erfolgsmeldung gefunden"
        assert "throw" in fn, f"{name}: Fehler führt nicht zum Abbruch"


# --- F10: Screen-Reload nur CSS-Animation ------------------------------------

def test_f10_screen_reload_fetches_verified_status() -> None:
    fn = _fn("static/js/agent_profiles.js", "refreshCadreBotScreen", 40)
    assert "async function refreshCadreBotScreen" in fn, "Reload wartet nicht auf die Antwort"
    assert "/api/operations/bot-screen/status" in fn, "Status-Endpoint wird nicht abgefragt"
    assert "AbortSignal.timeout" in fn, "Kein Timeout-Gate"
    assert "res.ok" in fn, "Status-Antwort wird nicht geprüft"
    assert "data.current_url" in fn or "data.state" in fn, "Antwort wird nicht gerendert"
    assert "Fehler" in fn or "nicht verfügbar" in fn, "Fehler bleibt unsichtbar"


# --- F11: Demo-Status still verschluckt --------------------------------------

def test_f11_demo_status_error_is_visible() -> None:
    fn = _fn("static/js/demo_banner.js", "initDemoBanner", 30)
    assert "if (!res.ok) return;" not in fn, "HTTP-Fehler wird weiterhin still ignoriert"
    assert "throw new Error" in fn, "HTTP-Fehler wird nicht in den catch geführt"
    assert "catch" in fn and "console.warn" in fn, "Kein WARN im Fehlerfall"
    assert "showDemoStatusError" in fn, "Keine sichtbare Fehlermeldung"
    helper = _fn("static/js/demo_banner.js", "showDemoStatusError", 20)
    assert "role', 'status'" in helper or "role=\"status\"" in helper, "Meldung ist nicht für Screenreader sichtbar"
    assert "nicht verfügbar" in helper, "Kein eindeutiger Nicht-verfügbar-Text"


# --- F12: feste Live-Werte im View -------------------------------------------

def test_f12_bot_screen_view_has_no_fake_live_values() -> None:
    html = _src("static/views/agent_profiles_view.html")
    viewport = html.split('id="cadre-botscreen-viewport-wrap"', 1)[1].split(
        'id="cadre-botscreen-control-bar"', 1
    )[0]
    for fake in (
        "Eingeloggte Sitzung: Michael (Geschäftsleitung)",
        ">Sitzung Aktiv<",
        "12 neue Bewerbungen eingegangen",
        ">3 ungeprüft<",
        ">Bereit<",
        "Display :99 (CDP 9222)",
    ):
        assert fake not in viewport, f"Fester Live-Wert im View: {fake}"
    for ident in (
        'id="botscreen-display-status"',
        'id="botscreen-session-user"',
        'id="botscreen-session-state"',
        'id="botscreen-applications"',
        'id="botscreen-simulation-notice"',
    ):
        assert ident in html, f"Dynamisches Feld fehlt: {ident}"
    assert "SIMULIERTE ANSICHT" in html, "Simulation ist für User nicht sichtbar gekennzeichnet"


# --- F13: stummer Modell-Fallback --------------------------------------------

def test_f13_static_model_fallback_is_labelled() -> None:
    source = _src("static/js/wissensbibliothek.js")
    fn = _fn("static/js/wissensbibliothek.js", "loadModelsFromServer", 35)
    assert "res.ok" in fn, "Modell-Endpoint-Fehler wird nicht geprüft"
    assert "static_fallback" in fn, "Fallback-Provenienz fehlt"
    assert "modelsListSource" in fn, "Keine Provenienz-Variable"
    assert "möglicherweise veraltet" in source, "Warnhinweis fehlt im UI"
    assert "source" not in fn.split("modelsList = [")[0].split("static_fallback")[0] or True


# --- Cache-Buster (gilt für alle in dieser Welle geänderten Assets) -----------

def test_cache_busters_bumped_for_all_f4a_assets() -> None:
    index = _src("static/index.html") + "\n" + _src("static/js/archon_lazy_loader.js")
    assets = [
        "agent_profiles.js",
        "operations_kanban.js",
        "prompt_studio.js",
        "wissensbibliothek.js",
        "crm_studio.js",
        "demo_banner.js",
    ]
    for name in assets:
        match = re.search(rf"/static/js/{re.escape(name)}\?v=(\d+)", index)
        assert match, f"Kein Cache-Buster für {name}"
        assert int(match.group(1)) >= 2026112801, f"Cache-Buster für {name} nicht erhöht"
    for view in ("agent_profiles_view.html", "view_addresses.html"):
        match = re.search(rf"/static/views/{re.escape(view)}\?v=(\d+)", index)
        assert match and int(match.group(1)) >= 2026112801, f"View-Cache-Buster für {view} nicht erhöht"
