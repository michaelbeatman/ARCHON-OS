"""Startseite (DE/EN): Links, Eigenständigkeit und die Textregeln aus AGENTS.md."""
from __future__ import annotations

import importlib.util
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("build_site_home", ROOT / "scripts" / "build_site_i18n.py")
assert spec and spec.loader
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

# Vorsorgliche Vorbehalte und Versprechen, die Michael nicht (mehr) auf der Seite will.
BANNED = (
    "konfigurationsabhängig", "depends on configuration", "configuration-dependent",
    "vollständig implementiert", "fully implemented", "keine lizenzierte Beratung", "licensed advice",
    "paranoid", "wasmtime",
)


@pytest.fixture(scope="module", params=build.HOME_LANGS)
def page(request: pytest.FixtureRequest) -> tuple[str, str]:
    return request.param, build.render_home(request.param)


def test_home_catalogs_match_template() -> None:
    assert build.validate_home() == []


def test_no_blanket_disclaimers(page: tuple[str, str]) -> None:
    lang, html = page
    found = [w for w in BANNED if w.lower() in html.lower()]
    assert not found, f"{lang}: {found} - siehe AGENTS.md, Texte der Website"


def test_gdpr_is_answered_once_in_the_faq(page: tuple[str, str]) -> None:
    lang, _ = page
    word = {"de": "DSGVO", "es": "RGPD", "fr": "RGPD", "pt": "RGPD", "nl": "AVG", "pl": "RODO"}.get(lang, "GDPR")
    # Als Stichwort in der Nutzenleiste erlaubt, erklärt wird es nur in den Fragen.
    keys = [k for k, v in build.load_home(lang).items() if word in v and not k.startswith("gain.")]
    assert all(k.startswith("faq.") for k in keys) and len(keys) == 1


def test_nothing_loads_from_other_servers(page: tuple[str, str]) -> None:
    _, html = page
    assert not re.findall(r'(?:src|srcset|poster)="https?://', html)


def test_local_files_and_anchors_exist(page: tuple[str, str]) -> None:
    lang, html = page
    base = build.output_path(lang).parent
    refs = re.findall(r'(?:src|srcset|poster|href)="([^"#:]+)"', html)
    missing = [r for r in refs if not (base / r).exists()]
    assert not missing
    ids = set(re.findall(r'id="([^"]+)"', html))
    assert set(re.findall(r'href="#([^"]+)"', html)) <= ids


def test_share_links_have_their_own_preview() -> None:
    pages = build.render_share_pages(build.BASE_URL)
    assert len(pages) == 4
    for path, html in pages.items():
        slug = path.parent.name
        assert path.read_text(encoding="utf-8") == html
        assert (build.SITE / "assets" / "img" / f"share-{slug}.png").is_file()
        assert f'og:url" content="{build.BASE_URL.rstrip("/")}/de/{slug}/"' in html
        assert "canonical" not in html and "http-equiv" not in html
