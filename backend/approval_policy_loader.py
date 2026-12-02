"""Audit 14-02/14-03/14-04 — YAML-Loader, SHA-256-Fingerprint, Waehrungs-Guard.

Liegt bewusst neben ``backend/approval_policy_engine.py``, weil das Engine-Modul
auf seinem LOC-Ratchet (2265) steht und dort nur wenige Zeilen Anbindung
zulaessig sind. Vertrag: fehlende/korrupte YAML oder verletzte Schwellen-
Invariante -> ``PolicyConfigError`` (fail-closed, kein Default-Rueckfall).
Der Fingerprint ist deterministisch (SHA-256 ueber kanonisiertes JSON);
``normalize_amount_eur()`` rechnet Fremdwaehrungen konservativ in EUR um und
lehnt unbekannte Waehrungen ab.
"""

from __future__ import annotations

import copy
import hashlib
import json
import os
import threading
from dataclasses import dataclass
from typing import Any, Dict, Optional, Tuple

import yaml

SCHEMA_VERSION = 1
DEFAULT_POLICY_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "config",
    "approval_policy.yaml",
)

# Konservative EUR-Faktoren: Betrag * Faktor darf die EUR-Schwelle niemals
# unterschaetzen. USD bewusst mit 1.0 (kein Abschlag -> Worst-Case-Schwelle),
# GBP/CHF mit Sicherheitsaufschlag, weil beide historisch ueber EUR notierten.
CURRENCY_TO_EUR_FACTOR: Dict[str, float] = {
    "EUR": 1.0,
    "USD": 1.0,
    "GBP": 1.25,
    "CHF": 1.10,
}


class PolicyConfigError(RuntimeError):
    """Policy-SSOT fehlt, ist korrupt oder verletzt die Pflicht-Invarianten."""


@dataclass(frozen=True)
class LoadedApprovalPolicy:
    """Validierte Policy samt Herkunft und deterministischem Fingerprint."""

    data: Dict[str, Any]
    version: str
    sha256: str
    source_path: str

    @property
    def auto_max_eur(self) -> float:
        return float(self.data["approval_levels"]["auto"]["max_amount_eur"])

    @property
    def four_eyes_min_eur(self) -> float:
        return float(self.data["approval_levels"]["four_eyes"]["min_amount_eur"])

    @property
    def admin_min_eur(self) -> float:
        return float(self.data["approval_levels"]["admin"]["min_amount_eur"])


_CACHE: Dict[Tuple[str, int, int], LoadedApprovalPolicy] = {}
_CACHE_LOCK = threading.RLock()


def _canonical_json(data: Dict[str, Any]) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def compute_policy_sha256(data: Dict[str, Any]) -> str:
    """SHA-256 ueber die kanonisierten, validierten Policy-Daten."""
    return hashlib.sha256(_canonical_json(data)).hexdigest()


def _as_dict(value: Any, label: str) -> Dict[str, Any]:
    if not isinstance(value, dict):
        raise PolicyConfigError(f"{label} fehlt oder ist kein Mapping.")
    return value


def _as_amount(value: Any, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise PolicyConfigError(f"{label} muss eine Zahl sein (ist: {type(value).__name__}).")
    amount = float(value)
    if amount != amount or amount < 0.0:  # NaN oder negativ
        raise PolicyConfigError(f"{label} muss >= 0 sein (ist: {amount!r}).")
    return amount


def _validate(raw: Any) -> Dict[str, Any]:
    """Pflichtstruktur + Schwellen-Invariante pruefen; Rohdaten zurueckgeben."""
    data = _as_dict(raw, "Policy-Wurzel")

    schema = data.get("schema_version")
    if isinstance(schema, bool) or not isinstance(schema, int) or schema != SCHEMA_VERSION:
        raise PolicyConfigError(
            f"schema_version muss {SCHEMA_VERSION} sein (ist: {schema!r})."
        )

    version = data.get("policy_version")
    if not isinstance(version, str) or not version.strip():
        raise PolicyConfigError("policy_version muss ein nicht-leerer String sein.")

    levels = _as_dict(data.get("approval_levels"), "approval_levels")
    auto = _as_dict(levels.get("auto"), "approval_levels.auto")
    four = _as_dict(levels.get("four_eyes"), "approval_levels.four_eyes")
    admin = _as_dict(levels.get("admin"), "approval_levels.admin")

    auto_max = _as_amount(auto.get("max_amount_eur"), "approval_levels.auto.max_amount_eur")
    four_min = _as_amount(four.get("min_amount_eur"), "approval_levels.four_eyes.min_amount_eur")
    admin_min = _as_amount(admin.get("min_amount_eur"), "approval_levels.admin.min_amount_eur")

    # Streng monoton: 0 <= auto < four_eyes < admin. Gleichstand ist ebenfalls
    # ein Fehler — sonst waere eine Stufe wirkungslos (faktisch ein offenes Gate).
    if not (0.0 <= auto_max < four_min < admin_min):
        raise PolicyConfigError(
            "Schwellen muessen streng monoton steigen "
            f"(0 <= auto < four_eyes < admin), ist: {auto_max} / {four_min} / {admin_min}."
        )

    _as_dict(data.get("domino_limits"), "domino_limits")
    _as_dict(data.get("vendor_limits"), "vendor_limits")
    _as_dict(data.get("roles"), "roles")
    _as_dict(data.get("token"), "token")
    return data


def load_approval_policy(
    path: Optional[str] = None, *, use_cache: bool = True
) -> LoadedApprovalPolicy:
    """Laedt, validiert und cached die Policy-SSOT (fail-closed, nie Defaults)."""
    source = str(path or DEFAULT_POLICY_PATH)
    try:
        stat = os.stat(source)
    except OSError as exc:
        raise PolicyConfigError(f"Policy-Datei nicht lesbar: {source} ({exc})") from exc

    key = (os.path.abspath(source), stat.st_mtime_ns, stat.st_size)
    with _CACHE_LOCK:
        cached = _CACHE.get(key)
    if use_cache and cached is not None:
        return cached

    try:
        with open(source, "r", encoding="utf-8") as handle:
            raw = yaml.safe_load(handle)
    except (OSError, yaml.YAMLError) as exc:
        raise PolicyConfigError(f"Policy YAML korrupt: {source} ({exc})") from exc

    data = _validate(raw)
    loaded = LoadedApprovalPolicy(
        data=copy.deepcopy(data),
        version=str(data["policy_version"]).strip(),
        sha256=compute_policy_sha256(data),
        source_path=source,
    )
    with _CACHE_LOCK:
        _CACHE.clear()  # nur die aktuelle Fassung halten (kein Cache-Wachstum)
        _CACHE[key] = loaded
    return loaded


def reload_approval_policy(path: Optional[str] = None) -> LoadedApprovalPolicy:
    """Erzwingt ein erneutes Laden (z. B. nach Policy-Deployment)."""
    return load_approval_policy(path, use_cache=False)


def normalize_amount_eur(amount: Optional[float], currency: str = "EUR") -> Optional[float]:
    """Rechnet ``amount`` in EUR um; unbekannte Waehrung -> ValueError (fail-closed).

    Der Faktor ist ein Sicherheitsaufschlag, kein Wechselkurs: ein Betrag wird
    nie *kleiner* als sein Zahlenwert, sonst verschwaende er unter einer EUR-
    Schwelle (14-04).
    """
    if amount is None:
        return None
    if isinstance(amount, bool) or not isinstance(amount, (int, float)):
        raise ValueError(f"Betrag muss eine Zahl sein (ist: {type(amount).__name__}).")
    code = str(currency or "").strip().upper()
    factor = CURRENCY_TO_EUR_FACTOR.get(code)
    if factor is None:
        raise ValueError(
            f"Unbekannte Waehrung '{currency}' — Umrechnung fail-closed abgelehnt "
            f"(erlaubt: {', '.join(sorted(CURRENCY_TO_EUR_FACTOR))})."
        )
    value = float(amount)
    if value != value:
        raise ValueError("Betrag ist NaN.")
    return round(value * factor, 2)
