"""Eingebrannte Studio-Regeln duerfen das Studio-Fenster nicht treffen und beim Neubacken nicht verloren gehen."""


def test_bake_schont_studio_und_behaelt_alle_regeln(tmp_path, monkeypatch):
    from archon.routers import theme

    monkeypatch.setattr(theme, "_get_theme_live_file", lambda: str(tmp_path / "live.json"))
    monkeypatch.setattr(theme, "_load_json_delegate", lambda path, default: default)
    monkeypatch.setattr(theme, "_save_json_delegate", lambda path, data: None)
    css = tmp_path / "custom_studio.css"

    theme.api_bake_theme_into_main_design({"rules": {".os-tab": {"color": "red"}, ".os-btn": {"display": "none"}}})
    first = css.read_text(encoding="utf-8")
    assert f".os-btn{theme._OUTSIDE_STUDIO} {{" in first

    # Erneutes Einbrennen: keine Regel verloren, Schutz nicht verdoppelt, Regel aufhebbar.
    theme.api_bake_theme_into_main_design({"rules": {".os-btn": {"display": ""}, "input::placeholder": {"color": "gray"}}})
    second = css.read_text(encoding="utf-8")
    assert f".os-tab{theme._OUTSIDE_STUDIO} {{" in second
    assert ".os-btn" not in second
    assert f"input{theme._OUTSIDE_STUDIO}::placeholder {{" in second


def test_grau_und_weiss_gelten_nur_hell(tmp_path, monkeypatch):
    from archon.routers import theme

    monkeypatch.setattr(theme, "_get_theme_live_file", lambda: str(tmp_path / "live.json"))
    monkeypatch.setattr(theme, "GRUNDDESIGN_FILE", str(tmp_path / "fehlt.css"))

    css = tmp_path / "custom_studio.css"
    css.write_text(".os-card {\n  background-color: #ffffff !important;\n  color: #ef233c !important;\n  gap: 8px !important;\n}\n", encoding="utf-8")
    body = theme.api_get_baked_custom_studio_css().body.decode()
    assert f".os-card{theme._LIGHT_ONLY} {{ background-color: #ffffff !important; }}" in body
    assert ".os-card { color: #ef233c !important; gap: 8px !important; }" in body
    assert css.read_text(encoding="utf-8").startswith(".os-card {")


def test_grunddesign_gilt_ohne_eigene_regeln_und_uebernimmt_eingebranntes(tmp_path, monkeypatch):
    from archon.routers import theme

    base = tmp_path / "config" / "grunddesign.css"
    own = tmp_path / "data" / "custom_studio.css"
    base.parent.mkdir()
    base.write_text(".os-card { border-width: 0px !important; gap: 4px !important; }\n", encoding="utf-8")
    monkeypatch.setattr(theme, "GRUNDDESIGN_FILE", str(base))
    monkeypatch.setattr(theme, "_get_theme_live_file", lambda: str(own.parent / "live.json"))
    monkeypatch.setattr(theme, "_load_json_delegate", lambda path, default: default)
    monkeypatch.setattr(theme, "_save_json_delegate", lambda path, data: None)

    # Frische Installation: Das Grunddesign kommt ohne eigene Datei an.
    assert "border-width: 0px" in theme.api_get_baked_custom_studio_css().body.decode()

    # Einbrennen ändert nur diese Installation und liegt über dem Grunddesign.
    before = base.read_text(encoding="utf-8")
    theme.api_bake_theme_into_main_design({"rules": {".os-card": {"gap": "8px"}}})
    assert base.read_text(encoding="utf-8") == before
    served = theme.api_get_baked_custom_studio_css().body.decode()
    assert served.index("gap: 4px") < served.index("gap: 8px")

    # Übernehmen vereint beides und räumt die eigene Kopie weg.
    theme.api_bake_theme_into_main_design({"rules": {".os-tab": {"color": "red"}}, "grunddesign": True})
    assert theme._read_baked_rules(str(base)) == {
        ".os-card": {"border-width": "0px", "gap": "8px"}, ".os-tab": {"color": "red"},
    }
    assert not own.exists()
    assert (own.parent / "custom_studio.vor-grunddesign.css").exists()


def test_mitgeliefertes_grunddesign_ist_lesbar():
    from archon.routers import theme

    rules = theme._read_baked_rules(theme.GRUNDDESIGN_FILE)
    assert rules[".os-page-shell"]["background-color"] == "#ffffff"
    assert rules[".os-card"]["border-width"] == "0px"
