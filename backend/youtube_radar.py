# -*- coding: utf-8 -*-
"""
backend/youtube_radar.py
========================
Watchdog 2.0 (Phase 1) - YouTube-Trend-Radar mit Velocity-Scoring.

Migriert die Kernlogik aus ``youtube-trends-tracker`` sauber in Archon OS:
  - SQLite-WAL-Persistenz (``data/youtube_radar.db``) statt flacher JSON-Datei.
  - Key-freier ``ytInitialData``-Scraper fuer regionale Trends (DE, US, GB, ...)
    + optionale RSS-Kanal-Watchlist (``feeds/videos.xml?channel_id=...``).
  - Deterministische Velocity-Berechnung (Views/Delta vs. vorheriger Snapshot).
  - Kein harter Direkt-Gemini-Call: Ideen-Synthese laeuft ueber Archons
    Watchdog-Korb / OmniRoute / Agenten-Router.
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

__all__ = [
    "CATEGORY_MAP",
    "ALLOWED_YOUTUBE_HOSTS",
    "get_youtube_db_path",
    "parse_yt_initial_data",
    "fetch_youtube_trends",
    "fetch_channel_rss",
    "scan_and_save_trends",
    "list_trends",
    "list_watched_channels",
    "add_watched_channel",
    "remove_watched_channel",
    "build_content_brief",
]

ALLOWED_YOUTUBE_HOSTS = frozenset({"www.youtube.com", "youtube.com"})

CATEGORY_MAP: Dict[str, str] = {
    "1": "Film & Animation",
    "2": "Autos & Vehicles",
    "10": "Music",
    "15": "Pets & Animals",
    "17": "Sports",
    "20": "Gaming",
    "22": "People & Blogs",
    "23": "Comedy",
    "24": "Entertainment",
    "25": "News & Politics",
    "26": "Howto & Style",
    "27": "Education",
    "28": "Science & Technology",
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def get_youtube_db_path(db_path: Optional[Path] = None) -> Path:
    if db_path is not None:
        return Path(db_path)
    env_path = os.environ.get("ARCHON_YOUTUBE_RADAR_DB_PATH", "").strip()
    if env_path:
        return Path(env_path)
    data_dir = Path(os.environ.get("ARCHON_DATA_DIR", "data"))
    return data_dir / "youtube_radar.db"


def _connect(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = get_youtube_db_path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS yt_trend_snapshots (
            snapshot_date TEXT NOT NULL,
            region TEXT NOT NULL,
            video_id TEXT NOT NULL,
            rank INTEGER NOT NULL DEFAULT 0,
            title TEXT NOT NULL,
            channel TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'Trending',
            views INTEGER NOT NULL DEFAULT 0,
            views_delta INTEGER NOT NULL DEFAULT 0,
            is_new INTEGER NOT NULL DEFAULT 1,
            url TEXT NOT NULL,
            thumbnail TEXT NOT NULL DEFAULT '',
            published_text TEXT NOT NULL DEFAULT '',
            fetched_at TEXT NOT NULL,
            PRIMARY KEY (snapshot_date, region, video_id)
        );

        CREATE TABLE IF NOT EXISTS yt_watched_channels (
            channel_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'AI & Tech',
            added_at TEXT NOT NULL
        );
        """
    )
    conn.commit()
    return conn


def _find_key_recursive(data: Any, target_key: str) -> List[Any]:
    results: List[Any] = []
    if isinstance(data, dict):
        for k, v in data.items():
            if k == target_key:
                results.append(v)
            else:
                results.extend(_find_key_recursive(v, target_key))
    elif isinstance(data, list):
        for item in data:
            results.extend(_find_key_recursive(item, target_key))
    return results


def _parse_views_int(raw: str) -> int:
    digits = re.sub(r"[^\d]", "", str(raw or ""))
    return int(digits) if digits else 0


def parse_yt_initial_data(html_text: str, *, limit: int = 30) -> List[Dict[str, Any]]:
    """Extrahiert Video-Eintraege deterministisch aus YouTube ``ytInitialData``."""
    match = re.search(r"var ytInitialData\s*=\s*(\{.+?\});", html_text, re.DOTALL)
    if not match:
        match = re.search(r'window\["ytInitialData"\]\s*=\s*(\{.+?\});', html_text, re.DOTALL)
    if not match:
        return []
    try:
        data = json.loads(match.group(1))
    except Exception:
        return []

    renderers = _find_key_recursive(data, "videoRenderer")
    seen: set[str] = set()
    videos: List[Dict[str, Any]] = []
    for renderer in renderers:
        if not isinstance(renderer, dict):
            continue
        vid = str(renderer.get("videoId") or "").strip()
        if not vid or vid in seen:
            continue
        seen.add(vid)

        title = ""
        title_obj = renderer.get("title") or {}
        if isinstance(title_obj, dict):
            runs = title_obj.get("runs") or []
            if runs and isinstance(runs[0], dict):
                title = str(runs[0].get("text") or "")
            else:
                title = str(title_obj.get("simpleText") or "")

        channel = "Unknown Channel"
        byline = renderer.get("longBylineText") or renderer.get("ownerText") or {}
        if isinstance(byline, dict):
            runs = byline.get("runs") or []
            if runs and isinstance(runs[0], dict):
                channel = str(runs[0].get("text") or channel)

        view_obj = renderer.get("viewCountText") or {}
        view_text = ""
        if isinstance(view_obj, dict):
            view_text = str(view_obj.get("simpleText") or "")
            if not view_text and view_obj.get("runs"):
                view_text = "".join(str(r.get("text") or "") for r in view_obj["runs"] if isinstance(r, dict))

        pub_obj = renderer.get("publishedTimeText") or {}
        published_text = str(pub_obj.get("simpleText") or "") if isinstance(pub_obj, dict) else ""

        videos.append(
            {
                "video_id": vid,
                "rank": len(videos) + 1,
                "title": title.strip() or vid,
                "channel": channel.strip(),
                "category": "Trending",
                "views": _parse_views_int(view_text),
                "url": f"https://www.youtube.com/watch?v={vid}",
                "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                "published_text": published_text,
            }
        )
        if len(videos) >= limit:
            break
    return videos


def fetch_youtube_trends(region: str = "DE", *, timeout: float = 15.0) -> List[Dict[str, Any]]:
    """Laedt regionale YouTube-Trends (read-only, key-frei)."""
    reg = re.sub(r"[^A-Z]", "", str(region or "DE").upper())[:2] or "DE"
    url = f"https://www.youtube.com/feed/trending?gl={reg}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
            "Accept-Language": "de-DE,de;q=0.9,en-US;q=0.8",
            "Cookie": "SOCS=CAESEwgDEgk1NDk4NDc1MjQaAmRlIAEaBgiA_LyaBg",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        html_text = resp.read().decode("utf-8", errors="replace")
    return parse_yt_initial_data(html_text)


def fetch_channel_rss(channel_id: str, *, category: str = "AI & Tech", timeout: float = 10.0) -> List[Dict[str, Any]]:
    """Laedt die neuesten Videos eines festen YouTube-Kanals via offiziellem Atom-RSS."""
    cid = re.sub(r"[^A-Za-z0-9_-]", "", str(channel_id or "").strip())
    if not cid:
        return []
    url = f"https://www.youtube.com/feeds/videos.xml?channel_id={urllib.parse.quote(cid)}"
    req = urllib.request.Request(url, headers={"User-Agent": "Archon-OS-Watchdog/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        xml_bytes = resp.read()
    root = ET.fromstring(xml_bytes)
    ns = {
        "atom": "http://www.w3.org/2005/Atom",
        "yt": "http://www.youtube.com/xml/schemas/2015",
        "media": "http://search.yahoo.com/mrss/",
    }
    ch_title = (root.findtext("atom:title", default="", namespaces=ns) or cid).strip()
    out: List[Dict[str, Any]] = []
    for idx, entry in enumerate(root.findall("atom:entry", ns)[:10], start=1):
        vid = (entry.findtext("yt:videoId", default="", namespaces=ns) or "").strip()
        if not vid:
            continue
        title = (entry.findtext("atom:title", default="", namespaces=ns) or vid).strip()
        pub = (entry.findtext("atom:published", default="", namespaces=ns) or "").strip()
        views = 0
        stats = entry.find(".//media:statistics", ns)
        if stats is not None and stats.attrib.get("views"):
            views = _parse_views_int(stats.attrib["views"])
        out.append(
            {
                "video_id": vid,
                "rank": idx,
                "title": title,
                "channel": ch_title,
                "category": category,
                "views": views,
                "url": f"https://www.youtube.com/watch?v={vid}",
                "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                "published_text": pub,
            }
        )
    return out


def scan_and_save_trends(
    *,
    region: str = "DE",
    videos: Optional[List[Dict[str, Any]]] = None,
    snapshot_date: Optional[str] = None,
    include_watched_channels: bool = True,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Speichert einen neuen Snapshot und berechnet Velocity-Deltas gegen den Vortag."""
    reg = re.sub(r"[^A-Z]", "", str(region or "DE").upper())[:2] or "DE"
    today = snapshot_date or _today_str()
    now = _utc_now()

    collected: List[Dict[str, Any]] = list(videos) if videos is not None else fetch_youtube_trends(reg)

    with _connect(db_path) as conn:
        if include_watched_channels and videos is None:
            ch_rows = conn.execute("SELECT channel_id, category FROM yt_watched_channels").fetchall()
            for ch in ch_rows:
                try:
                    collected.extend(fetch_channel_rss(str(ch["channel_id"]), category=str(ch["category"])))
                except Exception:
                    continue

        prev_row = conn.execute(
            """
            SELECT MAX(snapshot_date) AS prev_date
            FROM yt_trend_snapshots
            WHERE region = ? AND snapshot_date < ?
            """,
            (reg, today),
        ).fetchone()
        prev_views: Dict[str, int] = {}
        if prev_row and prev_row["prev_date"]:
            for r in conn.execute(
                "SELECT video_id, views FROM yt_trend_snapshots WHERE region = ? AND snapshot_date = ?",
                (reg, prev_row["prev_date"]),
            ).fetchall():
                prev_views[str(r["video_id"])] = int(r["views"])

        saved = 0
        for item in collected:
            vid = str(item.get("video_id") or "").strip()
            if not vid:
                continue
            views = int(item.get("views") or 0)
            is_new = 0 if vid in prev_views else 1
            delta = max(0, views - prev_views[vid]) if vid in prev_views else views
            conn.execute(
                """
                INSERT INTO yt_trend_snapshots (
                    snapshot_date, region, video_id, rank, title, channel,
                    category, views, views_delta, is_new, url, thumbnail,
                    published_text, fetched_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(snapshot_date, region, video_id) DO UPDATE SET
                    rank = excluded.rank,
                    title = excluded.title,
                    views = excluded.views,
                    views_delta = excluded.views_delta,
                    fetched_at = excluded.fetched_at
                """,
                (
                    today,
                    reg,
                    vid,
                    int(item.get("rank") or saved + 1),
                    str(item.get("title") or vid),
                    str(item.get("channel") or ""),
                    str(item.get("category") or "Trending"),
                    views,
                    delta,
                    is_new,
                    str(item.get("url") or f"https://www.youtube.com/watch?v={vid}"),
                    str(item.get("thumbnail") or ""),
                    str(item.get("published_text") or ""),
                    now,
                ),
            )
            saved += 1
        conn.commit()
    return {"ok": True, "region": reg, "snapshot_date": today, "saved": saved, "fetched_at": now}


def list_trends(
    *,
    region: str = "DE",
    snapshot_date: Optional[str] = None,
    limit: int = 50,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    reg = re.sub(r"[^A-Z]", "", str(region or "DE").upper())[:2] or "DE"
    cap = max(1, min(100, int(limit)))
    with _connect(db_path) as conn:
        dates = [
            str(r["snapshot_date"])
            for r in conn.execute(
                "SELECT DISTINCT snapshot_date FROM yt_trend_snapshots WHERE region = ? ORDER BY snapshot_date DESC LIMIT 14",
                (reg,),
            ).fetchall()
        ]
        target_date = snapshot_date if snapshot_date else (dates[0] if dates else _today_str())
        rows = conn.execute(
            """
            SELECT * FROM yt_trend_snapshots
            WHERE region = ? AND snapshot_date = ?
            ORDER BY rank ASC, views_delta DESC
            LIMIT ?
            """,
            (reg, target_date, cap),
        ).fetchall()
        items = [
            {
                "video_id": str(r["video_id"]),
                "rank": int(r["rank"]),
                "title": str(r["title"]),
                "channel": str(r["channel"]),
                "category": str(r["category"]),
                "views": int(r["views"]),
                "views_delta": int(r["views_delta"]),
                "is_new": bool(r["is_new"]),
                "url": str(r["url"]),
                "thumbnail": str(r["thumbnail"]),
                "published_text": str(r["published_text"]),
                "fetched_at": str(r["fetched_at"]),
            }
            for r in rows
        ]
        return {"region": reg, "snapshot_date": target_date, "available_dates": dates, "items": items, "count": len(items)}


def list_watched_channels(*, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    with _connect(db_path) as conn:
        rows = conn.execute("SELECT * FROM yt_watched_channels ORDER BY name ASC").fetchall()
        return [
            {
                "channel_id": str(r["channel_id"]),
                "name": str(r["name"]),
                "category": str(r["category"]),
                "added_at": str(r["added_at"]),
            }
            for r in rows
        ]


def add_watched_channel(
    channel_id: str,
    name: str,
    *,
    category: str = "AI & Tech",
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    cid = re.sub(r"[^A-Za-z0-9_-]", "", channel_id.strip())
    if not cid:
        raise ValueError("channel_id darf nicht leer sein.")
    clean_name = name.strip() or cid
    now = _utc_now()
    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO yt_watched_channels (channel_id, name, category, added_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(channel_id) DO UPDATE SET name = excluded.name, category = excluded.category
            """,
            (cid, clean_name, category.strip() or "AI & Tech", now),
        )
        conn.commit()
    return {"channel_id": cid, "name": clean_name, "category": category.strip() or "AI & Tech", "added_at": now}


def remove_watched_channel(channel_id: str, *, db_path: Optional[Path] = None) -> bool:
    with _connect(db_path) as conn:
        cur = conn.execute("DELETE FROM yt_watched_channels WHERE channel_id = ?", (channel_id.strip(),))
        conn.commit()
        return cur.rowcount > 0


def build_content_brief(video: Dict[str, Any]) -> str:
    """Erstellt einen strukturierten Content-Synthese-Prompt fuer Watchdog-Korb / Kanban."""
    title = str(video.get("title") or "")
    channel = str(video.get("channel") or "")
    cat = str(video.get("category") or "Trending")
    url = str(video.get("url") or "")
    views = int(video.get("views") or 0)
    delta = int(video.get("views_delta") or 0)
    return (
        f"YouTube-Trend-Analyse & Content-Synthese:\n"
        f"- Titel: {title}\n"
        f"- Kanal: {channel} ({cat})\n"
        f"- Views: {views:,} (Delta: +{delta:,})\n"
        f"- Quelle: {url}\n\n"
        f"Erstelle daraus: (1) 3 Shorts/Reels-Hooks (erste 3 Sek.), "
        f"(2) eine 4-Schritt-Video-Gliederung (Hook → Story → Value → CTA) "
        f"und (3) einen LinkedIn-Beitrag mit klarer eigener Position."
    )
