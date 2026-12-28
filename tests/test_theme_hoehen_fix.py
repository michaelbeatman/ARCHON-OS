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


def test_card_width_30_percent_removed_other_widths_kept(tmp_path):
    target = tmp_path / "live.json"
    data = {"rules": {".os-card": {"width": "30%", "border-width": "0px"}, ".os-btn": {"width": "30%"}}}
    target.write_text(json.dumps(data), encoding="utf-8")

    result = theme._drop_card_width(str(target), json.loads(json.dumps(data)))

    assert result["rules"] == {".os-card": {"border-width": "0px"}, ".os-btn": {"width": "30%"}}
    assert json.loads((tmp_path / "live.json.vor-breiten-fix.json").read_text(encoding="utf-8")) == data


def test_cleanup_stays_done_after_bake_emptied_the_file(tmp_path):
    target = tmp_path / "live.json"
    (tmp_path / "live.json.vor-breiten-fix.json").write_text("{}", encoding="utf-8")
    data = {"rules": {".os-card": {"width": "30%"}}}

    assert theme._drop_card_width(str(target), data) == {"rules": {".os-card": {"width": "30%"}}}
