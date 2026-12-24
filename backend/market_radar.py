# -*- coding: utf-8 -*-
"""
backend/market_radar.py
=======================
M143 - Read-Only Markt-Radar & TradingAgents-Datenadapter fuer den Internet Watchdog.

Sicherheitsinvarianten:
  - 100 % Read-Only: KEINE Order-, Broker- oder Wallet-Keys, KEINE Trade-Endpunkte.
  - Zitationspflicht: Jeder Snapshot enthaelt zwingend ``source``, ``fetched_at`` (UTC)
    und ``symbol``.
  - Deterministische lokale Indikator-Berechnung (SMA-20, SMA-50, RSI-14, Volatilitaet)
    aus historischen Schlusskursen.
  - Nahtlose Projektion in einen verifizierten ``TradingDesk``-Kontextblock.
"""

from __future__ import annotations

import json
import math
import os
import re
import sqlite3
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

__all__ = [
    "ALLOWED_MARKET_HOSTS",
    "get_market_db_path",
    "compute_indicators",
    "list_watchlist",
    "upsert_watchlist_symbol",
    "delete_watchlist_symbol",
    "fetch_yahoo_quote",
    "fetch_coingecko_quote",
    "scan_watchlist",
    "list_snapshots",
    "build_trading_desk_brief",
    "get_settings",
    "set_auto_scan",
    "run_auto_scan",
]

ALLOWED_MARKET_HOSTS = frozenset({"query1.finance.yahoo.com", "api.coingecko.com"})

_DEFAULT_COINGECKO_MAP = {
    "BTC": "bitcoin",
    "BTC-USD": "bitcoin",
    "ETH": "ethereum",
    "ETH-USD": "ethereum",
    "SOL": "solana",
    "SOL-USD": "solana",
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_market_db_path(db_path: Optional[Path] = None) -> Path:
    if db_path is not None:
        return Path(db_path)
    env_path = os.environ.get("ARCHON_MARKET_RADAR_DB_PATH", "").strip()
    if env_path:
        return Path(env_path)
    data_dir = Path(os.environ.get("ARCHON_DATA_DIR", "data"))
    return data_dir / "market_radar.db"


def _connect(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = get_market_db_path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS market_watchlist (
            symbol TEXT PRIMARY KEY,
            name TEXT NOT NULL DEFAULT '',
            asset_class TEXT NOT NULL DEFAULT 'equity',
            provider TEXT NOT NULL DEFAULT 'yahoo',
            alert_above REAL,
            alert_below REAL,
            added_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS market_snapshots (
            symbol TEXT PRIMARY KEY,
            price REAL NOT NULL,
            currency TEXT NOT NULL DEFAULT 'USD',
            change_pct REAL NOT NULL DEFAULT 0.0,
            sma20 REAL,
            sma50 REAL,
            rsi14 REAL,
            signal TEXT NOT NULL DEFAULT 'neutral',
            source TEXT NOT NULL,
            source_url TEXT NOT NULL DEFAULT '',
            fetched_at TEXT NOT NULL,
            raw_meta_json TEXT NOT NULL DEFAULT '{}'
        );

        CREATE TABLE IF NOT EXISTS market_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        """
    )
    conn.commit()
    return conn


def compute_indicators(closes: Sequence[float]) -> Dict[str, Any]:
    """Berechnet SMA-20, SMA-50, RSI-14 und Trend-Signal rein deterministisch."""
    vals = [float(x) for x in closes if x is not None and math.isfinite(float(x))]
    if not vals:
        return {"sma20": None, "sma50": None, "rsi14": None, "signal": "neutral"}

    sma20 = round(sum(vals[-20:]) / len(vals[-20:]), 4) if len(vals) >= 5 else None
    sma50 = round(sum(vals[-50:]) / len(vals[-50:]), 4) if len(vals) >= 15 else None

    rsi14: Optional[float] = None
    if len(vals) >= 15:
        deltas = [vals[i] - vals[i - 1] for i in range(1, len(vals))]
        recent = deltas[-14:]
        gains = [d for d in recent if d > 0]
        losses = [-d for d in recent if d < 0]
        avg_gain = sum(gains) / 14.0
        avg_loss = sum(losses) / 14.0
        if avg_loss == 0:
            rsi14 = 100.0 if avg_gain > 0 else 50.0
        else:
            rs = avg_gain / avg_loss
            rsi14 = round(100.0 - (100.0 / (1.0 + rs)), 2)

    signal = "neutral"
    last = vals[-1]
    if rsi14 is not None and rsi14 >= 70:
        signal = "overbought"
    elif rsi14 is not None and rsi14 <= 30:
        signal = "oversold"
    elif sma20 is not None and sma50 is not None:
        if last > sma20 > sma50:
            signal = "bullish"
        elif last < sma20 < sma50:
            signal = "bearish"

    return {"sma20": sma20, "sma50": sma50, "rsi14": rsi14, "signal": signal}


def list_watchlist(*, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    with _connect(db_path) as conn:
        rows = conn.execute("SELECT * FROM market_watchlist ORDER BY symbol ASC").fetchall()
        return [
            {
                "symbol": str(r["symbol"]),
                "name": str(r["name"]),
                "asset_class": str(r["asset_class"]),
                "provider": str(r["provider"]),
                "alert_above": r["alert_above"],
                "alert_below": r["alert_below"],
                "added_at": str(r["added_at"]),
            }
            for r in rows
        ]


def upsert_watchlist_symbol(
    *,
    symbol: str,
    name: str = "",
    asset_class: str = "equity",
    provider: str = "yahoo",
    alert_above: Optional[float] = None,
    alert_below: Optional[float] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    sym = re.sub(r"[^A-Z0-9._^-]", "", symbol.strip().upper())
    if not sym:
        raise ValueError("symbol darf nicht leer sein.")
    prov = provider.strip().lower()
    if prov not in {"yahoo", "coingecko"}:
        prov = "yahoo"
    ac = asset_class.strip().lower()
    if ac not in {"equity", "etf", "crypto", "index", "fx"}:
        ac = "equity"
    now = _utc_now()
    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO market_watchlist (symbol, name, asset_class, provider, alert_above, alert_below, added_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(symbol) DO UPDATE SET
                name = excluded.name,
                asset_class = excluded.asset_class,
                provider = excluded.provider,
                alert_above = excluded.alert_above,
                alert_below = excluded.alert_below
            """,
            (sym, name.strip() or sym, ac, prov, alert_above, alert_below, now),
        )
        conn.commit()
    return {
        "symbol": sym,
        "name": name.strip() or sym,
        "asset_class": ac,
        "provider": prov,
        "alert_above": alert_above,
        "alert_below": alert_below,
        "added_at": now,
    }


def delete_watchlist_symbol(symbol: str, *, db_path: Optional[Path] = None) -> bool:
    sym = symbol.strip().upper()
    with _connect(db_path) as conn:
        cur = conn.execute("DELETE FROM market_watchlist WHERE symbol = ?", (sym,))
        conn.execute("DELETE FROM market_snapshots WHERE symbol = ?", (sym,))
        conn.commit()
        return cur.rowcount > 0


def fetch_yahoo_quote(symbol: str, *, timeout: float = 10.0) -> Dict[str, Any]:
    """Read-Only Yahoo Finance Chart API (kostenfrei, ohne API-Key)."""
    sym = urllib.parse.quote(symbol.strip().upper())
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=3mo&interval=1d"
    req = urllib.request.Request(url, headers={"User-Agent": "Archon-OS-MarketRadar/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8", errors="replace"))
    result = ((data.get("chart") or {}).get("result") or [None])[0]
    if not isinstance(result, dict):
        raise ValueError(f"Keine Yahoo-Daten fuer {symbol}")
    meta = result.get("meta") or {}
    closes_raw = (((result.get("indicators") or {}).get("quote") or [{}])[0]).get("close") or []
    closes = [float(c) for c in closes_raw if c is not None]
    price = float(meta.get("regularMarketPrice") or (closes[-1] if closes else 0.0))
    prev = float(meta.get("chartPreviousClose") or (closes[-2] if len(closes) >= 2 else price))
    change_pct = round(((price - prev) / prev) * 100.0, 2) if prev else 0.0
    ind = compute_indicators(closes)
    return {
        "symbol": symbol.strip().upper(),
        "price": round(price, 4),
        "currency": str(meta.get("currency") or "USD"),
        "change_pct": change_pct,
        "sma20": ind["sma20"],
        "sma50": ind["sma50"],
        "rsi14": ind["rsi14"],
        "signal": ind["signal"],
        "source": "Yahoo Finance (Read-Only)",
        "source_url": url,
        "fetched_at": _utc_now(),
        "raw_meta": {"exchange": meta.get("exchangeName", ""), "points": len(closes)},
    }


def fetch_coingecko_quote(symbol: str, *, timeout: float = 10.0) -> Dict[str, Any]:
    """Read-Only CoinGecko Simple Price API (kostenfrei, ohne API-Key)."""
    sym = symbol.strip().upper()
    cg_id = _DEFAULT_COINGECKO_MAP.get(sym, sym.lower().replace("-usd", ""))
    url = f"https://api.coingecko.com/api/v3/simple/price?ids={urllib.parse.quote(cg_id)}&vs_currencies=usd,eur&include_24hr_change=true"
    req = urllib.request.Request(url, headers={"User-Agent": "Archon-OS-MarketRadar/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8", errors="replace"))
    entry = data.get(cg_id)
    if not isinstance(entry, dict) or "usd" not in entry:
        raise ValueError(f"Keine CoinGecko-Daten fuer {symbol} ({cg_id})")
    price = float(entry["usd"])
    change_pct = round(float(entry.get("usd_24h_change") or 0.0), 2)
    return {
        "symbol": sym,
        "price": round(price, 4),
        "currency": "USD",
        "change_pct": change_pct,
        "sma20": None,
        "sma50": None,
        "rsi14": None,
        "signal": "bullish" if change_pct >= 3 else ("bearish" if change_pct <= -3 else "neutral"),
        "source": "CoinGecko (Read-Only)",
        "source_url": url,
        "fetched_at": _utc_now(),
        "raw_meta": {"eur": entry.get("eur"), "coingecko_id": cg_id},
    }


def scan_watchlist(
    *,
    injected_snapshots: Optional[List[Dict[str, Any]]] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Aktualisiert alle Watchlist-Symbole und speichert zitierfaehige Snapshots."""
    items = list_watchlist(db_path=db_path)
    updated = 0
    errors: List[Dict[str, str]] = []

    snapshots_to_save: List[Dict[str, Any]] = []
    if injected_snapshots is not None:
        snapshots_to_save = list(injected_snapshots)
    else:
        for entry in items:
            sym = entry["symbol"]
            prov = entry["provider"]
            try:
                snap = fetch_coingecko_quote(sym) if prov == "coingecko" else fetch_yahoo_quote(sym)
                snapshots_to_save.append(snap)
            except Exception as exc:
                errors.append({"symbol": sym, "error": type(exc).__name__})

    with _connect(db_path) as conn:
        for snap in snapshots_to_save:
            conn.execute(
                """
                INSERT INTO market_snapshots (
                    symbol, price, currency, change_pct, sma20, sma50, rsi14,
                    signal, source, source_url, fetched_at, raw_meta_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(symbol) DO UPDATE SET
                    price = excluded.price,
                    currency = excluded.currency,
                    change_pct = excluded.change_pct,
                    sma20 = excluded.sma20,
                    sma50 = excluded.sma50,
                    rsi14 = excluded.rsi14,
                    signal = excluded.signal,
                    source = excluded.source,
                    source_url = excluded.source_url,
                    fetched_at = excluded.fetched_at,
                    raw_meta_json = excluded.raw_meta_json
                """,
                (
                    str(snap["symbol"]).upper(),
                    float(snap["price"]),
                    str(snap.get("currency") or "USD"),
                    float(snap.get("change_pct") or 0.0),
                    snap.get("sma20"),
                    snap.get("sma50"),
                    snap.get("rsi14"),
                    str(snap.get("signal") or "neutral"),
                    str(snap.get("source") or "Read-Only"),
                    str(snap.get("source_url") or ""),
                    str(snap.get("fetched_at") or _utc_now()),
                    json.dumps(snap.get("raw_meta") or {}, ensure_ascii=False),
                ),
            )
            updated += 1
        conn.commit()
    return {"ok": True, "updated": updated, "errors": errors, "scanned_at": _utc_now()}


AUTO_INTERVAL = timedelta(hours=1)


def get_settings(*, db_path: Optional[Path] = None) -> Dict[str, Any]:
    with _connect(db_path) as conn:
        rows = {str(r["key"]): str(r["value"]) for r in conn.execute("SELECT key, value FROM market_settings")}
    return {"auto_scan": rows.get("auto_scan") == "1", "last_auto": rows.get("last_auto", "")}


def _put_setting(key: str, value: str, db_path: Optional[Path]) -> None:
    with _connect(db_path) as conn:
        conn.execute(
            "INSERT INTO market_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )


def set_auto_scan(enabled: bool, *, db_path: Optional[Path] = None) -> Dict[str, Any]:
    _put_setting("auto_scan", "1" if enabled else "0", db_path)
    return get_settings(db_path=db_path)


def run_auto_scan(now: Optional[datetime] = None, *, db_path: Optional[Path] = None) -> bool:
    """Stuendliche Abfrage, wenn der Schalter an ist. Liefert, ob abgefragt wurde."""
    current = now or datetime.now(timezone.utc)
    settings = get_settings(db_path=db_path)
    if not settings["auto_scan"]:
        return False
    if settings["last_auto"] and current - datetime.fromisoformat(settings["last_auto"]) < AUTO_INTERVAL:
        return False
    _put_setting("last_auto", current.isoformat(), db_path)
    scan_watchlist(db_path=db_path)
    return True


def list_snapshots(*, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    with _connect(db_path) as conn:
        rows = conn.execute(
            """
            SELECT w.symbol, w.name, w.asset_class, w.provider, w.alert_above, w.alert_below,
                   s.price, s.currency, s.change_pct, s.sma20, s.sma50, s.rsi14,
                   s.signal, s.source, s.source_url, s.fetched_at
            FROM market_watchlist w
            LEFT JOIN market_snapshots s ON s.symbol = w.symbol
            ORDER BY w.symbol ASC
            """
        ).fetchall()
        out: List[Dict[str, Any]] = []
        for r in rows:
            price = r["price"]
            alert_hit = ""
            if price is not None:
                if r["alert_above"] is not None and float(price) >= float(r["alert_above"]):
                    alert_hit = "above"
                elif r["alert_below"] is not None and float(price) <= float(r["alert_below"]):
                    alert_hit = "below"
            out.append(
                {
                    "symbol": str(r["symbol"]),
                    "name": str(r["name"]),
                    "asset_class": str(r["asset_class"]),
                    "provider": str(r["provider"]),
                    "alert_above": r["alert_above"],
                    "alert_below": r["alert_below"],
                    "alert_hit": alert_hit,
                    "price": price,
                    "currency": str(r["currency"] or "USD"),
                    "change_pct": r["change_pct"],
                    "sma20": r["sma20"],
                    "sma50": r["sma50"],
                    "rsi14": r["rsi14"],
                    "signal": str(r["signal"] or "neutral"),
                    "source": str(r["source"] or ""),
                    "source_url": str(r["source_url"] or ""),
                    "fetched_at": str(r["fetched_at"] or ""),
                }
            )
        return out


def build_trading_desk_brief(snapshot: Dict[str, Any]) -> str:
    """Erzeugt einen zitierpflichtigen Markt-Kontextblock fuer den Boardroom Trading Desk."""
    sym = snapshot.get("symbol", "?")
    price = snapshot.get("price", "n/a")
    curr = snapshot.get("currency", "USD")
    chg = snapshot.get("change_pct", 0.0)
    sma20 = snapshot.get("sma20")
    sma50 = snapshot.get("sma50")
    rsi14 = snapshot.get("rsi14")
    src = snapshot.get("source", "Read-Only Market Radar")
    ts = snapshot.get("fetched_at", _utc_now())
    return (
        f"[M143 MARKET_RADAR_VERIFIED — READ-ONLY PAPER CONTEXT]\n"
        f"Symbol: {sym} ({snapshot.get('name', sym)}, {snapshot.get('asset_class', 'equity')})\n"
        f"Kurs: {price} {curr} (Veränderung: {chg}%)\n"
        f"Indikatoren: SMA-20={sma20}, SMA-50={sma50}, RSI-14={rsi14}, Signal={snapshot.get('signal', 'neutral')}\n"
        f"Quelle: {src} | Zeitstempel (UTC): {ts}\n"
        f"ZITATIONSPFLICHT: Jede genannte Zahl muss diese Quelle oder explizit gekennzeichnete Annahmen zitieren. Paper-Only — keine Live-Order."
    )
