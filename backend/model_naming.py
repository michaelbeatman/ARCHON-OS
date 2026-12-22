# -*- coding: utf-8 -*-
"""Neutrale Modellnamen-Normalisierung ohne Projekt-Rueckimporte."""
from __future__ import annotations


def strip_openrouter_prefix(model: str) -> str:
    """Entfernt ein fuehrendes ``openrouter/`` nur vor ``anbieter/modell``.

    ``openrouter/mistralai/mistral-5-flash`` -> ``mistralai/mistral-5-flash``.
    ``openrouter/auto`` bleibt unveraendert, weil dahinter kein ``anbieter/modell`` folgt.
    """
    raw = str(model or "").strip()
    if raw.lower().startswith("openrouter/"):
        rest = raw[len("openrouter/"):]
        if "/" in rest and rest.split("/", 1)[0] and rest.split("/", 1)[1]:
            return rest
    return raw
