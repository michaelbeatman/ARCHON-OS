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


def test_grau_und_weiss_gelten_nur_hell(tmp_path):
    from archon.routers import theme

    css = tmp_path / "custom_studio.css"
    css.write_text(".os-card {\n  background-color: #ffffff !important;\n  color: #ef233c !important;\n  gap: 8px !important;\n}\n", encoding="utf-8")
    body = theme._studio_css_response(str(css)).body.decode()
    assert f".os-card{theme._LIGHT_ONLY} {{ background-color: #ffffff !important; }}" in body
    assert ".os-card { color: #ef233c !important; gap: 8px !important; }" in body
    assert css.read_text(encoding="utf-8").startswith(".os-card {")
