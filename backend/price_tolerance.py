"""Preiszuschlag-Regel: Passt ein neuer Preis noch zum freigegebenen Betrag?

Michaels doppelte Toleranzregel: Ein Aufschlag laeuft nur weiter, wenn er hoechstens
2 Prozent UND hoechstens 100 Euro der freigegebenen Gesamtsumme betraegt. Der niedrigere
Wert gewinnt. Darueber, und immer wenn ein Betrag nicht sicher lesbar ist, entscheidet
ein Mensch. Gerechnet wird ohne Sprachmodell. Reines Blattmodul ohne Datenbank.
"""

from __future__ import annotations

import re
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Dict, List, Optional

PERCENT_KEY = "finance_surcharge_percent"
EUR_KEY = "finance_surcharge_max_eur"

# Gilt, solange niemand etwas anderes eingestellt hat (Freigaberegeln, Bereich Finanzen).
SURCHARGE_POLICIES: Dict[str, Dict[str, str]] = {
    PERCENT_KEY: {
        "policy_value": "2",
        "label": "Preiszuschlag ohne neue Freigabe bis (Prozent)",
        "description": "Bis zu diesem Aufschlag auf die freigegebene Summe läuft der Vorgang weiter. "
        "Es zählt immer die niedrigere der beiden Grenzen. 0 heißt: bei jedem Aufschlag fragen.",
    },
    EUR_KEY: {
        "policy_value": "100.00",
        "label": "Preiszuschlag ohne neue Freigabe bis (EUR)",
        "description": "Bis zu diesem Aufschlag in Euro läuft der Vorgang weiter. "
        "Es zählt immer die niedrigere der beiden Grenzen. 0 heißt: bei jedem Aufschlag fragen.",
    },
}
_LIMIT_MAX = {PERCENT_KEY: Decimal("100"), EUR_KEY: Decimal("1000000")}
_CENT = Decimal("0.01")
_NUMBER_RE = re.compile(r"(?<![\w.,])\d[\d.,'’ \u00a0\u202f]*")
_YES = frozenset({"true", "ja", "yes", "1"})


def normalize_limit(policy_key: str, value: Any) -> str:
    """Prueft eine neue Grenze; Komma als Dezimalzeichen ist erlaubt."""
    text = str(value if value is not None else "").strip().replace(",", ".")
    if not re.fullmatch(r"\d{1,7}(\.\d{1,2})?", text) or Decimal(text) > _LIMIT_MAX[policy_key]:
        raise ValueError(f"'{policy_key}' muss eine Zahl von 0 bis {_LIMIT_MAX[policy_key]} sein.")
    return text


def parse_amount(value: Any) -> Optional[Decimal]:
    """Liest einen Betrag in deutscher oder englischer Schreibweise. Unklares ergibt ``None``."""
    if isinstance(value, bool) or value is None:
        return None
    text = re.sub(r"(?i)\s*(€|eur|euro)\s*", "", str(value)).strip()
    text = re.sub(r"[\s\u00a0\u202f'’]", "", text)
    if not re.fullmatch(r"\d[\d.,]*", text):
        return None
    if re.fullmatch(r"\d{1,3}(\.\d{3})+(,\d{1,2})?", text):  # 4.800 oder 4.800,50
        text = text.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"\d{1,3}(,\d{3})+\.\d{1,2}", text):  # 4,800.50
        text = text.replace(",", "")
    elif re.fullmatch(r"\d+(,\d{1,2})?", text):  # 4800 oder 4800,5
        text = text.replace(",", ".")
    elif not re.fullmatch(r"\d+\.\d{1,2}", text):  # 4800.50; sonst zum Beispiel 1,234
        return None
    try:
        return Decimal(text).quantize(_CENT, rounding=ROUND_HALF_UP)
    except InvalidOperation:
        return None


def amount_in_text(amount: Decimal, text: str) -> bool:
    """Steht genau dieser Betrag im Beleg? Schuetzt vor einem falsch abgelesenen Wert."""
    for match in _NUMBER_RE.findall(text or ""):
        pieces = [match.strip().rstrip(".,"), *(p.rstrip(".,") for p in match.split())]
        if any(parse_amount(piece) == amount for piece in pieces):
            return True
    return False


def euro(value: Decimal) -> str:
    text = f"{value.quantize(_CENT, rounding=ROUND_HALF_UP):,.2f}"
    return text.replace(",", "#").replace(".", ",").replace("#", ".") + " €"


def evaluate_surcharge(
    approved: Any,
    actual: Any,
    *,
    percent: Any,
    max_eur: Any,
    checks: Optional[Dict[str, Any]] = None,
    source_text: str = "",
    currency: str = "",
) -> Dict[str, Any]:
    """Vergleicht den neuen Preis mit dem freigegebenen. ``needs_human`` ist im Zweifel wahr."""
    reasons: List[str] = []
    old, new = parse_amount(approved), parse_amount(actual)
    try:
        pct = Decimal(normalize_limit(PERCENT_KEY, percent))
        cap = Decimal(normalize_limit(EUR_KEY, max_eur))
    except ValueError:
        pct = cap = Decimal("0")
        reasons.append("Die eingestellten Grenzen sind nicht lesbar, deshalb gilt 0.")
    if old is None or old <= 0:
        reasons.append("Der freigegebene Betrag fehlt oder ist nicht eindeutig lesbar.")
    if new is None or new <= 0:
        reasons.append("Der neue Betrag fehlt oder ist nicht eindeutig lesbar.")
    elif source_text.strip() and not amount_in_text(new, source_text):
        reasons.append(f"Der Betrag {euro(new)} steht so nicht im Beleg.")
    if currency.strip() and currency.strip().upper() not in ("EUR", "€", "EURO"):
        reasons.append(f"Der Beleg lautet auf {currency.strip()[:12]} statt auf Euro.")
    for name, value in (checks or {}).items():
        if str(value).strip().lower() not in _YES:
            reasons.append(f"Die Prüfung „{name}“ ist nicht sauber.")

    result: Dict[str, Any] = {"approved": "", "actual": "", "surcharge": "", "limit": ""}
    if old and new:
        surcharge, limit = new - old, min(old * pct / 100, cap)
        share = f"{(surcharge / old * 100).quantize(_CENT, rounding=ROUND_HALF_UP)}".replace(".", ",")
        rule = f"{str(pct).replace('.', ',')} Prozent, höchstens {euro(cap)}"
        result.update(
            approved=euro(old), actual=euro(new), surcharge=f"{euro(surcharge)} ({share} Prozent)",
            limit=f"{euro(limit)} ({rule})",
        )
        if surcharge > limit:
            reasons.insert(0, f"Der Aufschlag von {euro(surcharge)} liegt über der Grenze von {euro(limit)}.")
    result["needs_human"] = bool(reasons)
    result["reasons"] = reasons
    result["text"] = describe(result)
    return result


def describe(result: Dict[str, Any]) -> str:
    """Kurzer deutscher Text fuer Freigabe, Karte und Folgeschritte."""
    lines = [
        f"{label}: {result[key]}"
        for key, label in (
            ("approved", "Freigegeben"), ("actual", "Neuer Preis"),
            ("surcharge", "Aufschlag"), ("limit", "Grenze"),
        )
        if result.get(key)
    ]
    if result["needs_human"]:
        return "\n".join(["Neue Freigabe nötig: Die bisherige gilt für diesen Preis nicht.", *lines, *result["reasons"]])
    return "\n".join(["Der Preis liegt innerhalb der Grenze, die Freigabe gilt weiter.", *lines])
