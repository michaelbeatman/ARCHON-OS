"""
Erzeugt React-Komponenten für die Unter-Ansichten und eine Zuordnung
`<viewId> -> { <tabSlug> -> Komponente }`.

Der Tab-Slug wird exakt so gebildet wie im Browser-Vertrag
(archon_tabs_contract.js): ä->ae, ö->oe, ü->ue, ß->ss, sonst [a-z0-9-].
Damit passen Dateiname, `data-tab` und der React-Schlüssel zusammen.

Aufruf: python3 scripts/build_substates.py <substates-dir> <out-dir>
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from html_to_tsx import convert  # noqa: E402


def canon(text: str) -> str:
    t = (text or "").strip().lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        t = t.replace(a, b)
    t = re.sub(r"[^a-z0-9]+", "-", t).strip("-")
    return t[:40]


def label_of(html: str) -> str:
    m = re.search(r'class="[^"]*active-cadre-tab[^"]*"[^>]*>(.*?)</', html, re.S)
    if m:
        txt = re.sub(r"<[^>]+>", " ", m.group(1))
        txt = re.sub(r"\s+", " ", txt).strip()
        if txt:
            return txt
    m = re.search(r'<h2[^>]*id="[^"]*-main-title"[^>]*>(.*?)</h2>', html, re.S)
    if m:
        txt = re.sub(r"<[^>]+>", " ", m.group(1))
        return re.sub(r"\s+", " ", txt).strip()
    return ""


def main() -> None:
    src = Path(sys.argv[1])
    out = Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)

    mapping: dict[str, dict[str, str]] = {}
    skipped = []

    for f in sorted(src.glob("*.html")):
        view = f.name.split("__")[0]
        html = f.read_text(encoding="utf-8")
        # Der Dateiname traegt das beim Erfassen geklickte Tab-Label - das ist
        # verlaesslicher als den aktiven Tab im Markup zu suchen (dort fehlt
        # die active-Klasse je nach Zustand).
        slug = re.sub(r"[^a-z0-9-]+", "-", f.stem.split("__", 1)[1].lower()).strip("-")
        if not slug or slug.isdigit():
            skipped.append(f.name)
            continue

        comp = "".join(p.capitalize() for p in re.split(r"[-_]", slug)) or "Tab"
        comp = re.sub(r"[^A-Za-z0-9]", "", comp)
        # Eindeutiger Komponentenname je View
        comp_name = "".join(p.capitalize() for p in re.split(r"[-_]", view)) + comp + "SubView"

        tsx = convert(html, comp_name)
        (out / f"{comp_name}.tsx").write_text(tsx, encoding="utf-8", newline="")
        mapping.setdefault(view, {})[slug] = comp_name

    # index.ts
    lines = [
        "// AUTOMATISCH ERZEUGT von scripts/build_substates.py",
        "// Zuordnung: viewId -> tabSlug -> Komponente (echtes JSX, keine Einbettung).",
        'import { lazy, type ComponentType } from "react";',
        "",
    ]
    for view in sorted(mapping):
        for slug, comp in sorted(mapping[view].items()):
            lines.append(
                f'export const {comp} = lazy(() => import("./{comp}").then((m) => ({{ default: m.{comp} }})));'
            )
    lines.append("")
    lines.append("export type SubStateMap = Record<string, Record<string, React.LazyExoticComponent<ComponentType>>>;")
    lines.append("export const SUBSTATES: SubStateMap = {")
    for view in sorted(mapping):
        lines.append(f'  "{view}": {{')
        for slug, comp in sorted(mapping[view].items()):
            lines.append(f'    "{slug}": {comp},')
        lines.append("  },")
    lines.append("};")
    lines.append("")
    (out / "index.ts").write_text("\n".join(lines), encoding="utf-8", newline="")

    total = sum(len(v) for v in mapping.values())
    print(f"{total} Unter-Ansichten -> {out}")
    for view in sorted(mapping):
        print(f"  {view:16s} {len(mapping[view]):>2}  {', '.join(sorted(mapping[view]))[:70]}")
    if skipped:
        print(f"übersprungen (kein Label): {len(skipped)} -> {', '.join(skipped[:5])}")


if __name__ == "__main__":
    main()
