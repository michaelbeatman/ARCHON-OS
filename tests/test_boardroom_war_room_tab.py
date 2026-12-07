"""Verifikation: War-Room-Tab im AI-Boardroom + Lazy-Loader-Integration (M137)."""

from pathlib import Path


def test_boardroom_war_room_tab_and_lazy_loader_wired():
    idx = Path("static/index.html").read_text(encoding="utf-8")
    sm = Path("static/js/skill_markt.js").read_text(encoding="utf-8")
    lazy = Path("static/js/archon_lazy_loader.js").read_text(encoding="utf-8")
    wr = Path("static/js/boardroom_war_room.js").read_text(encoding="utf-8")

    assert 'id="boardroom-subtab-warroom"' in idx
    assert 'id="boardroom-view-warroom"' in idx
    assert "setBoardroomTab('warroom')" in idx
    assert "'warroom'" in sm and "initBoardroomWarRoom" in sm
    assert "boardroom_war_room.js" in lazy and "initBoardroomWarRoom" in lazy
    assert "/api/simulation/war-room" in wr and "/api/simulation/war-room/history" in wr
