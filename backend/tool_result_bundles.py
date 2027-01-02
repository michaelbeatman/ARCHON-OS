"""Kurze Textfelder eines Tool-Ergebnisses gemeinsam durch die Firewall schicken.

Jeder Aufruf der Firewall kostet eine Modellanfrage. Ein Ergebnis mit zehn kurzen
Feldern braucht so nur noch eine statt zehn.
"""

from __future__ import annotations

import secrets
import string
from typing import Any, Callable, Dict, List, Tuple

# Der Klassifikator liest hoechstens 1500 Zeichen je Aufruf.
BUNDLE_CHARS = 1300


def _short_texts(value: Any, found: Dict[str, None], depth: int = 0) -> None:
    """Verschiedene kurze Textfelder in Reihenfolge, mit denselben Grenzen wie ``guard_result``."""
    if depth > 7 or len(found) > 200:
        return
    if isinstance(value, str):
        if value.strip() and len(value) <= BUNDLE_CHARS:
            found[value] = None
    elif isinstance(value, (dict, list, tuple)):
        for child in value.values() if isinstance(value, dict) else value:
            _short_texts(child, found, depth + 1)


def check_short_texts(result: Any, check: Callable[[str], Tuple[str, Any]]) -> Dict[str, Tuple[str, Any]]:
    """Prueft kurze Textfelder gebuendelt: Originaltext -> dasselbe Paar, das ``check`` einzeln lieferte.

    Ein Befund oder Fehler gilt fuer alle Texte des Buendels. Was fehlt (lange Texte, ein
    Buendel mit verschobenen Grenzen), muss der Aufrufer einzeln pruefen.
    """
    found: Dict[str, None] = {}
    _short_texts(result, found)
    texts = list(found)
    checked: Dict[str, Tuple[str, Any]] = {}
    if len(texts) < 2:
        return checked
    bundles: List[List[str]] = [[]]
    for text in texts:
        if bundles[-1] and sum(map(len, bundles[-1])) + 16 * len(bundles[-1]) + len(text) > BUNDLE_CHARS:
            bundles.append([])
        bundles[-1].append(text)
    for bundle in bundles:
        mark = "".join(secrets.choice(string.ascii_lowercase) for _ in range(12))
        output, code = check("".join(f"\n<{mark}>\n{text}" for text in bundle) + f"\n<{mark}>")
        if code:
            checked.update({text: (output, code) for text in bundle})
            continue
        head, *pieces = output.split(f"\n<{mark}>")
        if len(pieces) == len(bundle) + 1:
            tail = pieces.pop()
            checked.update({text: (head + piece[1:] + tail, None) for text, piece in zip(bundle, pieces)})
    return checked
