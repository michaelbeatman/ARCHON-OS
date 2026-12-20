"""Tests fuer M133 Multi-Kanal-Adapter-Architektur."""

from __future__ import annotations

import pytest

from backend.channel_adapters import (
    delete_channel,
    format_adapter_payload,
    list_channel_messages,
    list_channels,
    receive_channel_message,
    send_channel_message,
    upsert_channel,
)


def test_m133_adapter_payload_formats():
    assert format_adapter_payload("slack", text="Hi")["text"] == "Hi"
    assert format_adapter_payload("discord", text="Hi")["content"] == "Hi"
    assert format_adapter_payload("matrix", text="Hi")["msgtype"] == "m.text"
    assert format_adapter_payload("webhook", text="Hi")["event"] == "archon.channel.message"


def test_m133_ssrf_blocks_metadata_endpoint(tmp_path):
    db = tmp_path / "channels.db"
    with pytest.raises(ValueError):
        upsert_channel(
            channel_id="evil",
            adapter_type="webhook",
            name="Evil",
            endpoint_url="http://169.254.169.254/latest/meta-data/",
            db_path=db,
        )


def test_m133_channel_send_hitl_and_inbound_audit(tmp_path):
    db = tmp_path / "channels.db"
    upsert_channel(
        channel_id="ops-slack",
        adapter_type="slack",
        name="Ops Slack",
        endpoint_url="https://hooks.slack.com/services/T000/B000/XXXX",
        require_hitl=True,
        db_path=db,
    )
    upsert_channel(
        channel_id="dev-discord",
        adapter_type="discord",
        name="Dev Discord",
        endpoint_url="https://discord.com/api/webhooks/123/abc",
        require_hitl=False,
        db_path=db,
    )
    assert len(list_channels(db_path=db)) == 2

    # HITL-pflichtiger Kanal bleibt in pending_hitl
    r1 = send_channel_message("ops-slack", text="Deploy fertig", db_path=db)
    assert r1["status"] == "pending_hitl"

    # Dry-Run liefert sofort formatierten Payload
    r2 = send_channel_message("dev-discord", text="Build gruen", dry_run=True, db_path=db)
    assert r2["status"] == "dry_run"
    assert r2["payload"]["content"] == "Build gruen"

    # Inbound-Nachricht normalisiert im Audit-Log
    inc = receive_channel_message("ops-slack", sender="alice", text="Status bitte", db_path=db)
    assert inc["direction"] == "inbound"
    assert len(list_channel_messages(db_path=db)) == 3
    assert delete_channel("dev-discord", db_path=db) is True
