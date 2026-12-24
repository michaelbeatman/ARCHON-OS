# -*- coding: utf-8 -*-
"""Automatische Suche fuer Free-Tier-, YouTube- und Markt-Radar.

Jeder Radar hat seinen eigenen Schalter und Takt. Der Web-Radar laeuft weiter in
``internet_watchdog``; frueher hing der Free-Tier-Radar an dessen Schalter.
"""
from __future__ import annotations

import asyncio
import logging

logger = logging.getLogger("archon.radar_autoscan")

CHECK_EVERY_SEC = 300


def _free_tier() -> None:
    from backend.free_tier_radar import load_free_tier_state, run_free_tier_scan

    config = load_free_tier_state().get("config", {})
    if config.get("enabled", True) and config.get("auto_scan_with_watchdog", True):
        run_free_tier_scan(False)  # achtet selbst auf seinen Takt


def _youtube() -> None:
    from backend.youtube_radar import run_auto_scan

    run_auto_scan()


def _market() -> None:
    from backend.market_radar import run_auto_scan

    run_auto_scan()


def run_due_scans() -> None:
    """Ein Durchgang. Ein Fehler in einem Radar haelt die anderen nicht auf."""
    for name, job in (("Free-Tier", _free_tier), ("YouTube", _youtube), ("Markt", _market)):
        try:
            job()
        except Exception as exc:
            logger.warning("[Radar] Automatische Suche %s fehlgeschlagen: %s", name, exc)


async def radar_autoscan_loop() -> None:
    await asyncio.sleep(30)
    while True:
        await asyncio.to_thread(run_due_scans)
        await asyncio.sleep(CHECK_EVERY_SEC)
