"""Tests für die 4 festen System-Zeitpläne im Einzelplatz-Betrieb (ersetzen n8n)."""
from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from backend import workflow_scheduler as ws


@pytest.fixture
def isolated_scheduler_db(tmp_path, monkeypatch):
    db_path = tmp_path / "workflow_schedules.db"
    monkeypatch.setattr(ws, "SCHEDULES_DB_PATH", str(db_path))
    monkeypatch.setattr(ws, "_INITIALIZED_DB_PATHS", set(), raising=False)
    ws.init_schedules_db(force=True)
    return db_path


def test_ensure_fixed_system_schedules_is_idempotent(isolated_scheduler_db):
    created = ws.ensure_fixed_system_schedules()
    assert set(created) == {
        "sys-briefing-weekdays",
        "sys-backup-db-weekly",
        "sys-rss-hourly",
        "sys-topics-daily",
    }
    # Zweiter Lauf legt keine Duplikate an
    assert ws.ensure_fixed_system_schedules() == []

    by_id = {s["id"]: s for s in ws.list_schedules(tenant_id="default")}
    assert by_id["sys-briefing-weekdays"]["cron_expr"] == "30 7 * * 1-5"
    assert by_id["sys-briefing-weekdays"]["template_id"] == "system_endpoint:/api/system/standup/run"
    assert by_id["sys-backup-db-weekly"]["cron_expr"] == "0 23 * * 0"
    assert by_id["sys-backup-db-weekly"]["template_id"] == "system_endpoint:/api/system/backup-db"
    assert by_id["sys-rss-hourly"]["cron_expr"] == "0 * * * *"
    assert by_id["sys-rss-hourly"]["template_id"] == "system_endpoint:/api/inbox-watcher/scan-now"
    assert by_id["sys-topics-daily"]["cron_expr"] == "0 8 * * *"
    assert by_id["sys-topics-daily"]["template_id"] == "system_endpoint:/api/needs-me/topics/daily"


def test_unknown_fixed_endpoint_is_rejected():
    with pytest.raises(ValueError, match="Unbekannter fester System-Endpunkt"):
        ws._invoke_fixed_system_endpoint("/api/system/not-allowed")


def test_due_fixed_schedules_post_to_local_server_with_auth(isolated_scheduler_db, monkeypatch):
    received: list[tuple[str, dict[str, str]]] = []

    class _Handler(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            hdrs = {k.lower(): v for k, v in self.headers.items()}
            received.append((self.path, hdrs))
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"status":"ok"}')

        def log_message(self, format, *args):  # noqa: A002
            return

    server = HTTPServer(("127.0.0.1", 0), _Handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    try:
        monkeypatch.setenv("ARCHON_INTERNAL_PORT", str(port))
        monkeypatch.setenv("ARCHON_SERVICE_TOKEN", "svc-test-token")
        monkeypatch.setenv("ARCHON_DESKTOP_GATE_TOKEN", "gate-test-token")
        monkeypatch.setattr("backend.short_video_upload.upload_key", lambda: "upload-test-key")

        ws.ensure_fixed_system_schedules()
        past = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        with ws._get_conn() as conn:
            conn.execute("UPDATE workflow_schedules SET next_run_at = ?", (past,))
            conn.commit()

        triggered = ws.evaluate_due_schedules(now=datetime.now(timezone.utc))
        assert len(triggered) == 4
    finally:
        server.shutdown()
        server.server_close()

    by_path = {path: hdrs for path, hdrs in received}
    assert set(by_path.keys()) == ws.FIXED_SYSTEM_ENDPOINTS
    assert by_path["/api/system/standup/run"]["x-archon-service-token"] == "svc-test-token"
    assert by_path["/api/system/standup/run"]["cookie"] == "archon_desktop=gate-test-token"
    assert by_path["/api/system/backup-db"]["authorization"] == "Bearer svc-test-token"
    assert by_path["/api/inbox-watcher/scan-now"]["x-archon-service-token"] == "svc-test-token"
    assert by_path["/api/needs-me/topics/daily"]["x-archon-upload-key"] == "upload-test-key"
    assert by_path["/api/needs-me/topics/daily"]["cookie"] == "archon_desktop=gate-test-token"
