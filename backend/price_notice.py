# -*- coding: utf-8 -*-
"""Hinweis, wenn Kosten nur geschaetzt sind (eigenes Modul, damit kein Import-Zyklus entsteht)."""
from __future__ import annotations

import logging

logger = logging.getLogger("archon.price_notice")


def price_warning(model: str) -> str:
    """Warnung, wenn fuer ein Cloud-Modell kein echter Preis bekannt ist, sonst ''."""
    from backend.llm_kernel import cost_unverified, estimate_model_cost_usd

    # Lokale und kostenlose Modelle liefern 0.0 und brauchen keinen Preis.
    try:
        if estimate_model_cost_usd(model, 1_000_000, 1_000_000) <= 0.0 or not cost_unverified():
            return ""
    except Exception as exc:
        # Die Berechnung selbst meldet den Schritt dann bereits als ungeprueft.
        logger.error("[Preishinweis] Preis fuer %s nicht ermittelbar: %s", model, exc)
        return ""
    return f"Kosten nur geschätzt: Für das Modell {model or 'unbekannt'} liegt kein geprüfter Preis vor."
