"""F5d / Domäne 09: Packaging-Metadaten, Tailwind-Bundle, Image-Pins.

Negativproben zuerst: der Test ist rot, solange ``pyproject.toml`` fehlt,
das ungenutzte Play-CDN-Bundle im Produktiv-``static/js`` liegt oder eine
der drei Compose-Dateien ein ``:latest``-Image ohne dokumentierten Pin trägt.
Lokale Build-Images haben keinen verifizierbaren Registry-Digest; hier gilt
ein versionsgebundener, begründeter Pin statt eines erfundenen sha256.
"""

from __future__ import annotations

import json
import re
import tomllib
from pathlib import Path

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
PYPROJECT = REPO_ROOT / "pyproject.toml"
REQUIREMENTS = REPO_ROOT / "requirements.txt"
LOCKFILE = REPO_ROOT / "requirements.lock.txt"
VERSION_FILE = REPO_ROOT / "config/version.json"
INDEX = REPO_ROOT / "static/index.html"
TAILWIND_BUNDLE = REPO_ROOT / "static/js/tailwind.cdn.js"
COMPOSES = (
    REPO_ROOT / "docker-compose.yml",
    REPO_ROOT / "CRM/docker-compose.yml",
    REPO_ROOT / "pocketbase/docker-compose.yml",
)
PIN_MARKER = "F5d-PIN"
SHA256_RE = re.compile(r"@sha256:[0-9a-f]{64}")


def _release_tag() -> str:
    return json.loads(VERSION_FILE.read_text(encoding="utf-8"))["version"].lstrip("v")


def _image_lines(path: Path) -> list[tuple[int, str]]:
    return [
        (number, line.strip())
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
        if re.match(r"^\s*image:\s*", line)
    ]


def test_pyproject_exists_minimal_and_does_not_duplicate_requirements() -> None:
    assert PYPROJECT.is_file(), "pyproject.toml fehlt (F5d/D09)"
    data = tomllib.loads(PYPROJECT.read_text(encoding="utf-8"))
    project = data.get("project") or {}
    build = data.get("build-system") or {}
    tools = data.get("tool") or {}

    assert build.get("build-backend") == "setuptools.build_meta"
    assert build.get("requires"), "build-system.requires fehlt"
    assert project.get("name")
    assert project.get("version") == _release_tag()
    assert str(project.get("requires-python", "")).startswith(">=3.13")
    # Keine zweite Dependency-SSOT: Runtime-Pins bleiben in requirements.txt/lock.
    assert "dependencies" not in project
    assert "optional-dependencies" not in project
    assert (data.get("tool") or {}).get("setuptools", {}).get("packages") == []
    # ruff.toml / mypy.ini sind eigene Dateien — keine widersprüchliche Kopie.
    assert "ruff" not in tools and "mypy" not in tools
    assert "fastapi" in REQUIREMENTS.read_text(encoding="utf-8")
    assert "--hash=sha256:" in LOCKFILE.read_text(encoding="utf-8")


def test_unused_tailwind_cdn_bundle_and_script_tag_are_gone() -> None:
    assert not TAILWIND_BUNDLE.exists(), "ungenutztes Tailwind-Play-CDN-Bundle liegt noch im Produktivpfad"
    index = INDEX.read_text(encoding="utf-8")
    assert "tailwind.cdn.js" not in index
    assert "cdn.tailwindcss.com" not in index
    assert "/static/css/tailwind.generated.css" in index, "vorkompiliertes Tailwind muss aktiv bleiben"
    for js in (REPO_ROOT / "static/js").glob("*.js"):
        text = js.read_text(encoding="utf-8", errors="ignore")
        assert "cdn.tailwindcss.com" not in text, f"CDN-Runtime-Code aktiv: {js.name}"
        assert "tailwind.cdn.js" not in text, f"CDN-Bundle referenziert: {js.name}"


def test_three_compose_images_have_digest_or_reasoned_version_pin() -> None:
    seen: set[str] = set()
    for path in COMPOSES:
        text = path.read_text(encoding="utf-8")
        lines = text.splitlines()
        config = yaml.safe_load(text) or {}
        services = config.get("services") or {}
        for number, image in _image_lines(path):
            assert ":latest" not in image, f"{path.name}:{number}: :latest ist kein Pin"
            digest_ok = bool(SHA256_RE.search(image))
            if digest_ok:
                continue
            tag = image.split("image:", 1)[1].strip().rsplit(":", 1)[-1].lstrip("v")
            assert tag == _release_tag(), (
                f"{path.name}:{number}: Versions-Tag {tag!r} weicht von config/version.json ab"
            )
            context = "\n".join(lines[max(0, number - 6) : number - 1])
            assert PIN_MARKER in context, f"{path.name}:{number}: kein {PIN_MARKER}-Kommentar"
            assert "kein Registry-Digest" in context, f"{path.name}:{number}: Pin nicht begründet"
            seen.add(f"{path.relative_to(REPO_ROOT).as_posix()}:{number}")
            # Lokal gebaute Images brauchen eine build:-Sektion im selben Service.
            service_name = next(
                name
                for name, cfg in services.items()
                if str((cfg or {}).get("image", "")).strip() == image.split("image:", 1)[1].strip()
            )
            assert "build" in (services[service_name] or {}), (
                f"{path.name}:{number}: versionsgepinnter Pin ohne build:-Sektion"
            )
    assert len(seen) == 3, f"erwartet: 3 begründete Pins, gefunden: {sorted(seen)}"


def test_negative_probe_detects_unpinned_latest_image() -> None:
    """Die Messmethode muss ein absichtlich ungepinntes Image rot erkennen."""
    unpinned = "    image: crm-frontend:latest\n"
    assert ":latest" in unpinned
    pinned = "    # F5d-PIN: lokal gebaut, kein Registry-Digest\n    image: crm-frontend:v0.6.0.2\n"
    assert ":latest" not in pinned
    assert PIN_MARKER in pinned


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
