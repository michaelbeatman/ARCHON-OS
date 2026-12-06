"""
Erzeugt ui/src/styles/runtime-parity.css aus den im Browser erfassten
Laufzeit-Inline-Styles der klassischen UI.

Hintergrund: Das Original setzt einen Teil seiner Abstände und Typografie per
JavaScript als Inline-Style (z. B. global_header_sync.js). Im React-Nachbau
läuft dieses JS nicht, deshalb werden die Werte hier als CSS hinterlegt.
"""
import json
import sys
from pathlib import Path

# Fuer strukturelle Selektoren (ohne #id) nur ungefaehrliche Eigenschaften.
# Layout-Werte (width/height/position/flex/grid) wuerden bei breiten Pfaden
# fremde Elemente treffen - genau daran ist die Ansicht "Plugins" geschrumpft.
# Zustands-Eigenschaften gehoeren NICHT in die Paritaets-CSS: Sie frieren den
# Zustand ein, der beim Erfassen zufaellig aktiv war (z. B. display:none eines
# versteckten Panes). Sichtbarkeit steuert der Tab-Vertrag.
STATE_PROPS = {"display", "visibility", "opacity", "position", "top", "left",
               "right", "bottom", "transform", "pointer-events"}

SAFE_PROPS = {
    "font-size", "font-weight", "font-style", "font-family", "line-height",
    "letter-spacing", "text-transform", "text-shadow", "color", "opacity",
    "filter", "visibility", "white-space", "overflow-wrap", "word-break",
}

HEADER = """/* AUTOMATISCH ERZEUGT von scripts/build_runtime_parity.py
 * Quelle: Laufzeit-Inline-Styles der klassischen UI, erfasst am 03.12.2026.
 * Nicht von Hand bearbeiten - neu erzeugen statt editieren. */

"""


def main() -> None:
    src = Path(sys.argv[1])
    out = Path(sys.argv[2])
    rules: list[str] = []
    seen: set[str] = set()

    for f in sorted(src.glob("*.json")):
        data = json.loads(f.read_text(encoding="utf-8"))
        root = data.get("root")
        if not root:
            continue
        for item in data.get("items", []):
            sel = item.get("sel") or ""
            style = (item.get("style") or "").strip().rstrip(";")
            if not sel or not style:
                continue
            # Alle Selektoren sind bei der Erfassung im Browser auf Eindeutigkeit
            # geprueft (querySelectorAll(sel).length === 1). Deshalb duerfen auch
            # strukturelle Pfade uebernommen werden - sonst fehlen z. B. die
            # Titel-Regeln, die im Original als Inline-Style gesetzt werden.
            full = f"#{root} {sel}"
            key = full + "|" + style
            if key in seen:
                continue
            seen.add(key)
            parts = [p.strip() for p in style.split(";") if p.strip()]
            # Zustands-Eigenschaften immer verwerfen
            parts = [
                p for p in parts
                if p.split(":")[0].strip().lower() not in STATE_PROPS
            ]
            if "#" not in sel:
                parts = [p for p in parts if p.split(":")[0].strip().lower() in SAFE_PROPS]
            if not parts:
                continue
            decls = " ".join(p + ";" for p in parts)
            rules.append(f"{full} {{ {decls} }}\n")

    out.write_text(HEADER + "".join(rules), encoding="utf-8", newline="")
    print(f"{len(rules)} Regeln -> {out}")


if __name__ == "__main__":
    main()
