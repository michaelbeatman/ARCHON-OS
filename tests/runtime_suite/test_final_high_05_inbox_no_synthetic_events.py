"""Final HIGH 01-01: keine synthetischen System-/Connectivity-Events mehr.

Die Inbox erzeugte bei leerer Datenlage zwei erfundene Kernel-/IMAP-Events mit
echt wirkendem Zeitstempel (Schein-Evidenz). Diese Tests sichern den ehrlichen
Leerzustand ab.
"""

from __future__ import annotations

from pathlib import Path

from views.view_inbox import _empty_inbox_events, load_internal_events

ROOT = Path(__file__).resolve().parents[2]


def test_empty_state_helper_returns_no_events():
    assert _empty_inbox_events() == []


def test_load_internal_events_never_returns_synthetic_placeholders():
    ids = {str(e.get("id")) for e in load_internal_events()}
    assert "sys_status_01" not in ids
    assert "sys_status_02" not in ids
    assert "sys_fallback" not in ids


def test_no_fabricated_connectivity_claims_in_the_sources():
    """Charakterisierungs-Guard: die erfundenen Behauptungen sind quellfrei."""
    for rel in ("views/view_inbox.py", "views_core.py"):
        text = (ROOT / rel).read_text(encoding="utf-8", errors="replace")
        assert "Archon OS Kernel: Online" not in text, rel
        assert "IMAP/SMTP Dienst: Bereit" not in text, rel
        assert '"id": "sys_fallback"' not in text, rel
