"""Michaels Look ist das Grunddesign und steckt fest in der Oberfläche.

Schlägt dieser Test an, wurde der Look verändert oder entfernt. Das ist nur mit Michaels
ausdrücklicher Zustimmung richtig. Erst dann die Werte hier und in grunddesign_klassen.json anpassen.
"""

import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
KLASSEN = json.loads((ROOT / "tests" / "grunddesign_klassen.json").read_text(encoding="utf-8"))
HINWEIS = "Michaels Grunddesign wurde verändert. Das braucht seine ausdrückliche Zustimmung."

STILE = {
    "ui/src/styles/tokens.css": [
        "--ds-shadow-raised: 0 1px 3px rgba(15, 23, 42, 0.08);",
        "--ds-shadow-hover: 0 6px 8px rgba(15, 23, 42, 0.12);",
        "--ds-shadow-float: 0 6px 16px rgba(15, 23, 42, 0.12);",
        "--ds-shadow-button: 0 4px 8px rgba(15, 23, 42, 0.24);",
        "--ds-shadow-column: 0 6px 8px rgba(15, 23, 42, 0.22);",
        "--ds-shadow-inset: inset 0 2px 6px rgba(15, 23, 42, 0.14);",
        "--ds-label: #636363;",
    ],
    "ui/src/styles/global.css": ["@custom-variant light (&:where(:root:not(.dark), :root:not(.dark) *));"],
    "ui/src/styles/app.css": [".os-modal.archon-modal-surface { border-radius: var(--archon-radius-lg); padding: 0; }"],
    "ui/src/styles/runtime-parity.css": ["body { padding: 0; }", "#root > div > main { padding: 0 !important; }"],
    "ui/src/components/ui/PageHeader.tsx": ["fontSize: compactTitle ? 27 : 28,", "fontWeight: boldTitle ? 700 : 500,"],
    "ui/src/views/profiles/AgentProfilesView.tsx": ["compactTitle boldTitle"],
    "ui/src/views/showroom/ShowroomView.tsx": ['title={menuTitle("/showroom")} boldTitle'],
    "ui/src/views/boardroom/BoardroomView.tsx": ['className="-mt-4"'],
    "ui/src/views/org/ProjectCard.tsx": ["[&]:border!"],
    "ui/src/views/settings/PasskeyPanel.tsx": ["[&_.os-banner_p:first-child]:text-base!"],
    "ui/src/views/settings/SystemSettingsModal.tsx": ["m-[11px]", "px-3! pt-4! pb-2!", "[&>:first-child]:p-2!"],
    "ui/src/views/dashboard/DashboardView.tsx": ["padding:0;max-width:1440px;margin:0;", "min-width:100%;"],
}


def _flach(text: str) -> str:
    return re.sub(r"\s+", " ", text)


@pytest.mark.parametrize("datei", sorted(KLASSEN))
def test_look_steckt_in_den_bausteinen(datei):
    text = (ROOT / datei).read_text(encoding="utf-8")
    fehlt = [
        klasse
        for klasse, anzahl in KLASSEN[datei].items()
        if len(re.findall(r'(?<![^\s"`])' + re.escape(klasse) + r'(?![^\s"`])', text)) < anzahl
    ]
    assert not fehlt, f"{HINWEIS} In {datei} fehlen: {fehlt}"


@pytest.mark.parametrize("datei", sorted(STILE))
def test_look_steckt_in_den_stilen(datei):
    text = _flach((ROOT / datei).read_text(encoding="utf-8"))
    fehlt = [regel for regel in STILE[datei] if _flach(regel) not in text]
    assert not fehlt, f"{HINWEIS} In {datei} fehlen: {fehlt}"


def test_liste_ist_nicht_geleert():
    assert len(KLASSEN) >= 55 and sum(map(len, KLASSEN.values())) >= 200, HINWEIS
