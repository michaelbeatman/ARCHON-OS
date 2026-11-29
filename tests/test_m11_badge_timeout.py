"""M11 [D08-Handoff]: zweiter Badge mit Timeout und sichtbarem Status."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


def test_m11_system_update_badge_fetch_has_timeout():
    src = _src("static/js/system_update_badge.js")
    check = src.split("async function checkUpdateStatus", 1)[1].split(
        "async function openSystemUpdateDialog", 1
    )[0]
    assert "AbortSignal.timeout(10000)" in check, "check fetch has no abort timeout"
    assert "TimeoutError" in check, "timeout is not distinguished in the catch block"
    assert "badgeBtn.title" in check and "timeout" in check.lower(), (
        "no visible timeout status on the badge"
    )
    assert "console.warn" in check, "timeout is not visible in the console"


def test_m11_index_cache_buster_bumped_without_foreign_edits():
    src = _src("static/index.html")
    assert "archon_version_badge.js?v=2026112903" in src, "cache buster not bumped"
    assert "chat_engine.js?v=2026112901" in src, "foreign cache-buster edit lost"
