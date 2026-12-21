#!/usr/bin/env python3
"""scripts/build_nexus_registry.py — Generiert das ARCHON-NEXUS Katalog-Paket (`archon-nexus/registry.json`).

Kopiert ausschließlich sichere, installierbare ARCX-Extensions (ohne interne `core_hook`s)
nach `archon-nexus/extensions/<id>/arcx.json` + `README.md` und erzeugt `registry.json`
mit kanonischen SHA-256-Prüfsummen sowie klaren Fair-Use-/Community-Metadaten.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.arcx_loader import (  # noqa: E402
    AEX_ROOT_DIR,
    NEXUS_LOCAL_DIR,
    AexManifest,
    compute_manifest_sha256,
    discover_aex_manifests,
)


def build_registry(source_root: Path = AEX_ROOT_DIR, nexus_dir: Path = NEXUS_LOCAL_DIR) -> dict:
    ext_out_root = nexus_dir / "extensions"
    ext_out_root.mkdir(parents=True, exist_ok=True)

    entries = discover_aex_manifests(source_root)
    catalog_items = []

    for entry in entries:
        if not entry.get("valid"):
            continue
        mf = AexManifest.model_validate(entry["manifest"])
        # Interne Kernel-Hooks gehören nie in die externe Community-Registry
        if mf.adapter.type == "core_hook":
            continue

        mf_dump = mf.model_dump(mode="json")
        # In der Registry sind Dritt-Integrationen und deren UI-Surfaces standardmäßig Opt-In (aus)
        mf_dump["builtin"] = False
        if isinstance(mf_dump.get("ui"), dict) and isinstance(mf_dump["ui"].get("surface"), dict):
            mf_dump["ui"]["surface"]["enabled"] = False
            mf_dump["ui"]["surface"]["embed_mode"] = "iframe_sandbox"
            mf_dump["ui"]["surface"]["route"] = ""
        parsed_pub = AexManifest.model_validate(mf_dump)
        sha256 = compute_manifest_sha256(parsed_pub)

        dest_dir = ext_out_root / parsed_pub.id
        dest_dir.mkdir(parents=True, exist_ok=True)
        (dest_dir / "arcx.json").write_text(
            json.dumps(parsed_pub.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        src_readme = source_root / parsed_pub.id / "README.md"
        if src_readme.is_file():
            (dest_dir / "README.md").write_text(src_readme.read_text(encoding="utf-8"), encoding="utf-8")

        has_surface = "ui_surface" in parsed_pub.expose_as and parsed_pub.ui.surface is not None
        catalog_items.append({
            "id": parsed_pub.id,
            "name": parsed_pub.name,
            "version": parsed_pub.version,
            "description": parsed_pub.description,
            "category": parsed_pub.category,
            "license": parsed_pub.license,
            "adapter_type": parsed_pub.adapter.type,
            "protocol": parsed_pub.adapter.protocol,
            "trust_tier": parsed_pub.trust_tier,
            "safety": parsed_pub.safety.model_dump(mode="json"),
            "ui": parsed_pub.ui.model_dump(mode="json"),
            "has_ui_surface": has_surface,
            "ui_surface_slot": parsed_pub.ui.surface.slot if has_surface and parsed_pub.ui.surface else "none",
            "ui_surface_label": (parsed_pub.ui.surface.label or parsed_pub.name) if has_surface and parsed_pub.ui.surface else "",
            "source": parsed_pub.source.model_dump(mode="json"),
            "credentials_required": [c.env_key for c in parsed_pub.credentials if c.required],
            "community_adapter": True,
            "official_vendor": False,
            "manifest_path": f"extensions/{parsed_pub.id}/arcx.json",
            "readme_path": f"extensions/{parsed_pub.id}/README.md",
            "sha256": sha256,
        })

    registry = {
        "registry": "ARCHON-NEXUS",
        "spec_version": "1.1",
        "standard": "ARCX",
        "license": "MIT",
        "generated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "fair_use_notice": (
            "ARCHON-NEXUS hosts declarative ARCX configuration manifests and links to upstream repositories only. "
            "No third-party binaries or proprietary source code are redistributed. All listed connectors are "
            "community/unofficial adapters unless explicitly marked official_vendor=true."
        ),
        "count": len(catalog_items),
        "extensions": catalog_items,
    }

    (nexus_dir / "registry.json").write_text(
        json.dumps(registry, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return registry


def main() -> int:
    reg = build_registry()
    print(f"ARCHON-NEXUS registry.json generated: {reg['count']} extensions")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
