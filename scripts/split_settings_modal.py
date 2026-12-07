"""Split den generierten SystemSettingsModalView-Chunk in echte Lazy-Tabs.

Arbeitet auf der generierten TSX-Datei (kein Legacy-HTML): jeder
`<div id="settings-tab-...">`-Block wird eine eigene React-Komponente unter
`ui/src/views/generated/dialogs/tabs/`. Der Hauptview lädt nur den aktiven Tab.
"""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path("/app")
MAIN = ROOT / "ui/src/views/generated/dialogs/SystemSettingsModalView.tsx"
TABS_DIR = ROOT / "ui/src/views/generated/dialogs/tabs"

START_RE = re.compile(r"^(\s*)<div id=\"settings-tab-([a-z0-9-]+)\"")
END_RE = re.compile(r"^(\s*)</div>\s*$")


def pascal(s: str) -> str:
    return "".join(part.capitalize() for part in s.split("-"))


def main() -> None:
    text = MAIN.read_text(encoding="utf-8")
    lines = text.splitlines(keepends=True)
    starts = [i for i, line in enumerate(lines) if START_RE.match(line)]
    if not starts:
        raise SystemExit("keine settings-tab-Bloecke gefunden")
    blocks = []
    for i, start in enumerate(starts):
        end = None
        depth = 0
        for j in range(start, len(lines)):
            for tok in re.finditer(r"<div\b[^>]*>|</div>", lines[j]):
                token = tok.group(0)
                if token.startswith("</div>"):
                    depth -= 1
                elif not token.endswith("/>"):
                    depth += 1
            if depth == 0 and j > start:
                end = j + 1
                break
            if START_RE.match(lines[j]) and j > start:
                break
        if end is None:
            raise SystemExit(f"kein Ende fuer Block ab Zeile {start+1}")
        match = START_RE.match(lines[start])
        if match is None:
            raise SystemExit(f"kein gueltiger Start-Marker in Zeile {start+1}")
        name = match.group(2)
        blocks.append((name, start, end))

    TABS_DIR.mkdir(parents=True, exist_ok=True)
    tab_ids = []
    for name, start, end in blocks:
        comp = pascal(name)
        tab_ids.append((name, comp))
        block_text = "".join(lines[start:end])
        out = (
            f"export function Settings{comp}Tab() {{\n"
            f"  return (\n"
            f"    <>\n"
            f"{block_text}"
            f"    </>\n"
            f"  );\n"
            f"}}\n\n"
            f"export default Settings{comp}Tab;\n"
        )
        (TABS_DIR / f"Settings{comp}Tab.tsx").write_text(out, encoding="utf-8")

    # Bloecke im Hauptview entfernen und durch eine Aktiv-Komponente ersetzen.
    first_start = blocks[0][1]
    last_end = blocks[-1][2]
    prefix = "".join(lines[:first_start])
    suffix = "".join(lines[last_end:])

    imports = (
        'import { lazy, Suspense, useEffect, useState } from "react";\n\n'
        + "\n".join(
            f'const Settings{comp}Tab = lazy(() => import("./tabs/Settings{comp}Tab"));'
            for _name, comp in tab_ids
        )
        + "\n\n"
    )
    prefix = prefix.replace('import { useEffect, useState } from "react";\n', imports)

    tab_map = "\n".join(f'  "{name}": Settings{comp}Tab,' for name, comp in tab_ids)
    prefix += (
        "\nconst SETTINGS_TABS = {\n"
        + tab_map
        + "\n} as const;\n"
        + "type SettingsTabId = keyof typeof SETTINGS_TABS;\n"
    )

    # Tab-Klicks werden React-State statt Legacy-Handler.
    prefix = re.sub(
        r'data-legacy-click="setSettingsTab\(\'([a-z0-9-]+)\'\)"',
        lambda m: f'onClick={{() => setAktiv("{m.group(1)}")}}',
        prefix,
    )

    # Altes DOM-Ausblenden entfernen.
    prefix = re.sub(
        r"  // Ohne das stehen alle Panels übereinander: das Original blendet beim Öffnen\n"
        r"  // alles außer dem Start-Untermenü aus.\n"
        r"  useEffect\(\(\) => \{\n"
        r"    const modal = document.getElementById\(\"system-settings-modal\"\);\n"
        r"    if \(!modal\) return;\n"
        r"    modal.querySelectorAll<HTMLElement>\('\[id\^=\"settings-tab-\"\]'\).forEach\(\(el\) => \{\n"
        r"      el.style.display = el.id === \"settings-tab-kernel\" ? \"\" : \"none\";\n"
        r"    \}\);\n",
        "",
        prefix,
    )
    prefix = prefix.replace(
        "  const [zu, setZu] = useState(false);",
        '  const [zu, setZu] = useState(false);\n  const [aktiv, setAktiv] = useState<SettingsTabId>("kernel");\n  const ActiveTab = SETTINGS_TABS[aktiv];',
    )

    replacement = (
        '        <Suspense fallback={<div className="p-4 text-xs text-[var(--muted-foreground)]">Tab wird geladen …</div>}>\n'
        '          <ActiveTab />\n'
        '        </Suspense>\n'
    )
    MAIN.write_text(prefix + replacement + suffix, encoding="utf-8")
    print("erzeugte Tabs:", ", ".join(name for name, _ in tab_ids))


if __name__ == "__main__":
    main()
