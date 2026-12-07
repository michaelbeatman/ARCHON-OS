"""Pixel-Diff der Screenshot-Paare aus scripts/parity/shots/.

Parität = 1 - (abweichende Pixel / Gesamtpixel), zusätzlich Hotspots
(Regionen mit den meisten Abweichungen, 40px-Raster) zur Priorisierung.

Aufruf: python3 scripts/parity/diff.py [--tol=0.02]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[2]
SHOTS = ROOT / "scripts" / "parity" / "shots"
TOL = 0.10  # Kanal-Toleranz: 5/255 zaehlte jede Glyphenkante als Abweichung (Text
            # wird in beiden UIs unterschiedlich gerastert); 25/255 trennt echte
            # Flaechen-/Layoutfehler von Schriftglättung.

views = sorted({p.name.split("__")[0] for p in SHOTS.glob("*__classic.png")})
if not views:
    sys.exit("keine Screenshots in scripts/parity/shots — erst shots.mjs laufen lassen")

rows: list[dict[str, Any]] = []
details: dict[str, list[dict[str, int]]] = {}

for view in views:
    cp, rp = SHOTS / f"{view}__classic.png", SHOTS / f"{view}__react.png"
    if not (cp.exists() and rp.exists()):
        rows.append({"view": view, "parity": None, "note": "Paar unvollständig"})
        continue

    a = Image.open(cp).convert("RGB")
    b = Image.open(rp).convert("RGB")
    if a.size != b.size:
        w = min(a.width, b.width)
        h = min(a.height, b.height)
        a = a.crop((0, 0, w, h))
        b = b.crop((0, 0, w, h))

    # Ausrichtung: globales Verschieben um bis zu ±12 px suchen. Ein reiner
    # Offset (Scrollbar/Overlay) ist kein Layoutfehler und darf die Parität
    # nicht dominieren — erst danach zählt der Restunterschied.
    # Offset-Suche auf 1/4-Auflösung (16x schneller), dann auf volle Auflösung
    SMALL = (max(1, a.width // 4), max(1, a.height // 4))
    an = np.asarray(a.convert("L").resize(SMALL), dtype=np.int16)
    bn = np.asarray(b.convert("L").resize(SMALL), dtype=np.int16)
    best: tuple[int, int, float] = (0, 0, 1e18)
    for dy in range(-3, 4):
        for dx in range(-3, 4):
            xs = slice(max(0, dx), an.shape[1] + min(0, dx))
            xd = slice(max(0, -dx), an.shape[1] + min(0, -dx))
            ys = slice(max(0, dy), an.shape[0] + min(0, dy))
            yd = slice(max(0, -dy), an.shape[0] + min(0, -dy))
            d = np.abs(an[ys, xs] - bn[yd, xd])
            score = float((d > 12).sum())
            if score < best[2]:
                best = (dx, dy, score)
    odx, ody, _ = (best[0] * 4, best[1] * 4, best[2])
    # b um den gefundenen Offset verschieben und neu vergleichen
    b2 = Image.new("RGB", a.size, (255, 255, 255))
    b2.paste(b, (odx, ody))
    b = b2

    diff = ImageChops.difference(a, b)
    # Toleranz: kleine Kanalunterschiede (Kantenglättung) ignorieren
    gray = diff.convert("L")
    thresh = int(255 * TOL)
    mask = gray.point(lambda p: 255 if p > thresh else 0)
    internal = mask.getdata()
    np_mask = np.asarray(internal, dtype=bool)
    changed = int(np_mask.sum())
    total = a.width * a.height
    parity = round(100 * (1 - changed / total), 1)

    # Zusätzlich ohne Sidebar-Spalte: der aktive Menüpunkt ist auf Wunsch
    # anders gestaltet (weiß, 2px schwarzer Rand, Schatten) und erzeugt in
    # JEDER Ansicht denselben Hotspot. Getrennt ausweisen statt mischen.
    mask_np = np.asarray(mask, dtype=bool)
    if a.width > 240:
        right = mask_np[:, 240:]
        parity_right = round(100 * (1 - right.sum() / max(1, right.size)), 1)
    else:
        parity_right = parity

    # Differenzbild: Original gedimmt, Abweichungen rot
    vis = Image.blend(a.convert("L").convert("RGB"), Image.new("RGB", a.size, (255, 255, 255)), 0.55)
    red = Image.new("RGB", a.size, (255, 0, 0))
    vis.paste(red, (0, 0), mask)
    vis.save(SHOTS / f"{view}__diff.png")

    # Hotspots auf 40px-Raster
    cells: dict[tuple[int, int], int] = {}
    px = mask.load()
    assert px is not None, "Pixel-Zugriff auf Maske nicht verfuegbar"
    for y in range(0, a.height, 2):
        for x in range(0, a.width, 2):
            if px[x, y]:
                key = (x // 40 * 40, y // 40 * 40)
                cells[key] = cells.get(key, 0) + 1
    top = sorted(cells.items(), key=lambda kv: -kv[1])[:6]
    details[view] = [
        {"x": k[0], "y": k[1], "px": v * 4} for k, v in top
    ]
    rows.append({"view": view, "parity": parity, "parity_right": parity_right, "changed": changed, "total": total,
                 "offset": [odx, ody], "size": [a.width, a.height]})

lines = ["# Pixel-Parität (1600×1000)", "",
         "| Ansicht | Parität | ohne Sidebar | abweichende Pixel | Offset |",
         "|---|---|---|---|---|"]
for r in rows:
    if r.get("parity") is None:
        lines.append(f"| {r['view']} | n/a | – | {r.get('note','')} |")
        continue
    hs = ", ".join(f"{d['x']},{d['y']}" for d in details.get(str(r["view"]), [])[:3])
    off = r.get("offset") or [0, 0]
    pr = r.get("parity_right")
    lines.append(f"| {r['view']} | {r['parity']}% | {pr}% | {r['changed']} / {r['total']} | Δ({off[0]},{off[1]}) |")

measured = [r for r in rows if r.get("parity") is not None]
avg = round(sum(float(r["parity"]) for r in measured) / max(1, len(measured)), 1)
lines += ["", f"Durchschnitt: **{avg}%** über {len(measured)} Ansichten.", ""]
for view in views:
    if view not in details:
        continue
    lines.append(f"### {view}")
    for d in details[view]:
        lines.append(f"- Region x{d['x']} y{d['y']}: ~{d['px']} px abweichend")
    lines.append("")

out_md = ROOT / "scripts" / "parity" / "pixel-report.md"
out_json = ROOT / "scripts" / "parity" / "pixel-report.json"
out_md.write_text("\n".join(lines), encoding="utf-8")
out_json.write_text(json.dumps({"avg": avg, "views": rows, "hotspots": details}, indent=1, ensure_ascii=False), encoding="utf-8")

print("\n".join(lines[: len(rows) + 4]))
print(f"\n→ {out_md}")
