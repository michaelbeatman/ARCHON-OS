"""M145 Batch 5: Die Wurzel (/) leitet auf die React-UI (/app) um.

Die klassische Shell bleibt unter /legacy als Rückweg erreichbar; dieser
Test sichert nur die Redirect-Entscheidung der Wurzelroute ab.
"""
from __future__ import annotations

from fastapi.responses import RedirectResponse

from archon.routers.ui import get_index


def test_root_redirects_to_next_ui_app():
    resp = get_index()
    assert isinstance(resp, RedirectResponse)
    assert resp.status_code == 302
    assert resp.headers["location"] == "/app"
