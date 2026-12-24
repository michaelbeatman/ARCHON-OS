import json

from archon.routers import theme


def test_hiding_heights_removed_once_with_backup(tmp_path):
    target = tmp_path / "live.json"
    data = {"rules": {".os-card": {"height": "100%", "width": "auto"}, ".os-btn": {"height": "40px"}}}
    target.write_text(json.dumps(data), encoding="utf-8")

    result = theme._drop_hiding_heights(str(target), json.loads(json.dumps(data)))

    assert result["rules"] == {".os-card": {"width": "auto"}, ".os-btn": {"height": "40px"}}
    backup = tmp_path / "live.json.vor-hoehen-fix.json"
    assert json.loads(backup.read_text(encoding="utf-8")) == data
