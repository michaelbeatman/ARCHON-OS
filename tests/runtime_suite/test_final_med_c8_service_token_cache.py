"""Final MED C8 (07-06): Service-Token-Lesefehler wird auditiert, nicht gecacht.

Befund: ``_get_service_token`` verschluckte Lesefehler mit ``except: continue``
(→ ``tok=""``) und schrieb das leere Ergebnis in den 30-s-Erfolgs-Cache — der
Auth-Check sah "kein Token" ohne alarmiertes Negativsignal.

Kriterium: ``tok=""`` ⇒ kein Erfolgs-Cache; Lesefehler mit Pfad im Audit.
"""

from __future__ import annotations

import main


def _reset_cache() -> None:
    main._SERVICE_TOKEN_CACHE.update({"ts": 0.0, "token": ""})


def test_read_error_is_audited_with_path_and_not_cached(monkeypatch):
    _reset_cache()
    monkeypatch.delenv("ARCHON_SERVICE_TOKEN", raising=False)

    def boom(path):
        raise PermissionError("denied")

    monkeypatch.setattr(main, "_read_service_token_file", boom)
    audits: list[dict] = []
    monkeypatch.setattr(
        "backend.audit_log._require_audit_event",
        lambda **kw: audits.append(kw),
    )

    tok = main._get_service_token()

    assert tok == ""
    assert main._SERVICE_TOKEN_CACHE["ts"] == 0.0, (
        "leeres Token darf NICHT als Erfolg gecacht werden"
    )
    assert audits, "Lesefehler muss ein Audit-Event erzeugen"
    payload = audits[0].get("payload", {})
    assert ".archon_service_token" in str(payload.get("path", ""))


def test_empty_token_is_never_served_from_cache(monkeypatch):
    _reset_cache()
    monkeypatch.delenv("ARCHON_SERVICE_TOKEN", raising=False)
    monkeypatch.setattr(main, "_read_service_token_file", lambda path: "")

    assert main._get_service_token() == ""

    calls = {"n": 0}

    def counting(path):
        calls["n"] += 1
        return ""

    monkeypatch.setattr(main, "_read_service_token_file", counting)
    main._get_service_token()
    assert calls["n"] >= 1, "zweiter Aufruf muss erneut lesen (kein Negativ-Cache)"


def test_env_token_is_returned_and_cached(monkeypatch):
    _reset_cache()
    monkeypatch.setenv("ARCHON_SERVICE_TOKEN", "svc-abc")

    assert main._get_service_token() == "svc-abc"
    assert main._SERVICE_TOKEN_CACHE["token"] == "svc-abc"
