"""Tests that edited dunning draft text is persisted and sent on approve."""

import sqlite3
from unittest.mock import patch

from backend.dunning_engine import DunningEngine


def test_approve_and_send_dunning_persists_edited_body_text(tmp_path):
    db_path = tmp_path / "dunning_test.db"
    engine = DunningEngine.__new__(DunningEngine)
    engine.memory_db = str(db_path)
    engine.kanban_db = str(tmp_path / "kanban_test.db")
    engine._init_tables()

    inv = engine.create_invoice(
        customer_name="Muster GmbH",
        customer_email="kunde@example.invalid",
        amount_net=100.0,
        due_days=0,
        invoice_date="2026-01-01",
    )
    draft = engine.generate_dunning_draft(inv["invoice_id"], level=1)
    edited_text = "Persoenlich angepasster Mahntext fuer Muster GmbH."

    sent_payloads = []

    def _fake_send_email(*, to_email, subject, body_text):
        sent_payloads.append({"to": to_email, "subject": subject, "body_text": body_text})
        return {"status": "sent"}

    with (
        patch("backend.email_service.send_email", side_effect=_fake_send_email),
        patch("backend.email_draft_engine.email_draft_engine.create_draft", return_value={"draft_id": "ed-1"}),
        patch("backend.email_draft_engine.email_draft_engine.approve_and_send", return_value=True),
    ):
        engine.approve_and_send_dunning(draft["dunning_id"], body_text=edited_text)

    with sqlite3.connect(db_path) as conn:
        row = conn.execute(
            "SELECT status, draft_text FROM dunning_history WHERE dunning_id = ?",
            (draft["dunning_id"],),
        ).fetchone()

    assert row == ("sent", edited_text)
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["body_text"] == edited_text
