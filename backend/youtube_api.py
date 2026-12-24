# -*- coding: utf-8 -*-
"""Lesender Zugriff auf die offizielle YouTube-Schnittstelle (Data API v3).

Der Schluessel kommt nur aus ``YOUTUBE_API_KEY`` und wird als Kopfzeile gesendet,
damit er nie in einer Adresse, einem Protokoll oder einer Fehlermeldung steht.

Kontingent pro Tag (kostenlos): 100 Suchen (``search.list``) und 10.000 sonstige
Abfragen. Ein Trend-Lauf braucht eine Suche je Kategorie und eine zweite mit
deutschen Suchwoertern, wo die erste zu wenig Deutsches liefert (hoechstens 28).
"""
from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.parse
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional

API_BASE = "https://www.googleapis.com/youtube/v3/"
# Alle Kategorien, denen YouTube in Deutschland Videos zuordnet.
CATEGORIES: Dict[str, str] = {
    "25": "Nachrichten & Politik",
    "24": "Unterhaltung",
    "22": "Menschen & Blogs",
    "28": "Wissenschaft & Technik",
    "27": "Bildung",
    "26": "Tipps & Stil",
    "17": "Sport",
    "23": "Comedy",
    "20": "Gaming",
    "10": "Musik",
    "1": "Film & Animation",
    "2": "Autos & Verkehr",
    "19": "Reisen & Events",
    "15": "Tiere",
}
REGION_LANGUAGE = {"DE": "de", "AT": "de", "CH": "de", "US": "en", "GB": "en", "FR": "fr", "ES": "es", "IT": "it"}
RECENT_DAYS = 3
PER_CATEGORY = 25
# Die 50 meistgesehenen Videos weltweit sind oft alle fremdsprachig. Bleiben weniger als
# ENOUGH deutsche uebrig, wird mit diesen Woertern ueber SECOND_DAYS Tage nachgesucht.
# Bewusst kurz und ohne Oder-Zeichen: YouTube beschreibt solche Verknuepfungen nicht.
ENOUGH = 10
SECOND_DAYS = 7
GERMAN_WORDS: Dict[str, str] = {
    "25": "Politik Deutschland",
    "24": "Unterhaltung deutsch",
    "22": "Alltag deutsch",
    "28": "Technik deutsch",
    "27": "einfach erklärt",
    "26": "Rezept",
    "17": "Bundesliga",
    "23": "Comedy deutsch",
    "20": "Gaming deutsch",
    "10": "Musik deutsch",
    "1": "Trailer deutsch",
    "2": "Auto deutsch",
    "19": "Urlaub",
    "15": "Tiere deutsch",
}
_GERMAN = re.compile(
    r"[äöüß]|\b(der|die|das|und|ist|nicht|ein|eine|mit|für|auf|von|wir|ich|im|zum|zur|wie|was|warum|so|deutsch\w*)\b",
    re.IGNORECASE,
)


class YouTubeApiError(RuntimeError):
    """Fehler mit fertigem deutschen Text fuer die Oberflaeche."""


def api_key() -> str:
    return os.environ.get("YOUTUBE_API_KEY", "").strip()


def _error_text(exc: urllib.error.HTTPError) -> str:
    reason = ""
    try:
        error = json.loads(exc.read(20_000).decode("utf-8", errors="replace")).get("error") or {}
        reason = " ".join(
            [str(e.get("reason") or "") for e in error.get("errors") or []]
            + [str(d.get("reason") or "") for d in error.get("details") or []]
        )
    except (ValueError, AttributeError, OSError):
        pass
    if "quotaExceeded" in reason or "rateLimitExceeded" in reason or "RATE_LIMIT" in reason or exc.code == 429:
        return "Das kostenlose YouTube-Kontingent für heute ist verbraucht. Morgen geht es weiter."
    if "keyInvalid" in reason or "API_KEY_INVALID" in reason or "keyExpired" in reason or exc.code == 401:
        return "YouTube nimmt den hinterlegten Schlüssel nicht an."
    if "accessNotConfigured" in reason or "SERVICE_DISABLED" in reason:
        return "Für diesen Schlüssel ist die „YouTube Data API v3“ bei Google nicht eingeschaltet."
    if exc.code == 403:
        return "YouTube verweigert den Zugriff mit diesem Schlüssel."
    return f"YouTube hat mit einem Fehler geantwortet (Code {exc.code})."


def call(method: str, params: Dict[str, Any]) -> Dict[str, Any]:
    """Ein Aufruf. Wirft ``YouTubeApiError`` mit verstaendlichem Text."""
    from utils.safe_http import safe_http_request

    key = api_key()
    if not key:
        raise YouTubeApiError("Es ist kein YouTube-Schlüssel hinterlegt.")
    url = f"{API_BASE}{method}?{urllib.parse.urlencode(params)}"
    try:
        _status, _headers, body = safe_http_request(
            url, headers={"X-Goog-Api-Key": key, "Accept": "application/json"}, timeout=20, public_only=True)
        data = json.loads(body.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise YouTubeApiError(_error_text(exc)) from None
    except (OSError, ValueError) as exc:
        raise YouTubeApiError(f"YouTube war nicht erreichbar ({type(exc).__name__}).") from None
    return data if isinstance(data, dict) else {}


def _int(value: Any) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def _seconds(iso: str) -> int:
    match = re.fullmatch(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", iso or "")
    if not match:
        return 0
    days, hours, minutes, seconds = (int(g or 0) for g in match.groups())
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


def _video(item: Dict[str, Any]) -> Dict[str, Any]:
    snippet = item.get("snippet") or {}
    stats = item.get("statistics") or {}
    vid = str(item.get("id") or "")
    return {
        "video_id": vid,
        "title": str(snippet.get("title") or vid),
        "channel": str(snippet.get("channelTitle") or ""),
        "channel_id": str(snippet.get("channelId") or ""),
        "category": CATEGORIES.get(str(snippet.get("categoryId") or ""), "Sonstiges"),
        "views": _int(stats.get("viewCount")),
        "likes": _int(stats.get("likeCount")),
        "comments": _int(stats.get("commentCount")),
        "subs": 0,
        "duration_sec": _seconds(str((item.get("contentDetails") or {}).get("duration") or "")),
        "published_at": str(snippet.get("publishedAt") or ""),
        "published_text": "",
        "description": str(snippet.get("description") or "")[:500],
        "language": str(snippet.get("defaultAudioLanguage") or snippet.get("defaultLanguage") or "").lower(),
        "url": f"https://www.youtube.com/watch?v={vid}",
        "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
    }


def _add_subscribers(videos: List[Dict[str, Any]]) -> None:
    ids = list(dict.fromkeys(v["channel_id"] for v in videos if v["channel_id"]))
    subs: Dict[str, int] = {}
    for start in range(0, len(ids), 50):
        data = call("channels", {"part": "statistics", "id": ",".join(ids[start:start + 50]), "maxResults": 50})
        for item in data.get("items") or []:
            # Kanaele duerfen ihre Zahl verbergen: dann bleibt sie 0 und gilt als unbekannt.
            subs[str(item.get("id"))] = _int((item.get("statistics") or {}).get("subscriberCount"))
    for video in videos:
        video["subs"] = subs.get(video["channel_id"], 0)


def details(video_ids: List[str]) -> List[Dict[str, Any]]:
    """Titel, Zahlen und Abonnenten zu bekannten Video-Kennungen."""
    ids = list(dict.fromkeys(video_ids))
    videos: List[Dict[str, Any]] = []
    for start in range(0, len(ids), 50):
        data = call("videos", {"part": "snippet,statistics,contentDetails", "id": ",".join(ids[start:start + 50])})
        videos += [_video(item) for item in data.get("items") or []]
    _add_subscribers(videos)
    return videos


def search_ids(region: str, *, query: str = "", category: str = "", days: int = RECENT_DAYS) -> List[str]:
    """Eine Suche (zaehlt gegen die 100 pro Tag), meiste Aufrufe zuerst."""
    params: Dict[str, Any] = {
        "part": "id", "type": "video", "maxResults": 50, "order": "viewCount",
        "regionCode": region, "relevanceLanguage": REGION_LANGUAGE.get(region, "en"),
    }
    if query:
        params["q"] = query
    if category:
        params["videoCategoryId"] = category
    if days > 0:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        params["publishedAfter"] = since.strftime("%Y-%m-%dT%H:%M:%SZ")
    items = call("search", params).get("items") or []
    return [vid for item in items if (vid := str((item.get("id") or {}).get("videoId") or ""))]


def language_fits(video: Dict[str, Any], region: str) -> bool:
    """YouTube filtert nicht nach Sprache; ohne Pruefung fuellen indische und US-Videos die deutsche Liste."""
    wanted = REGION_LANGUAGE.get(region, "en")
    if video["language"] and video["language"] not in ("zxx", "und"):
        return str(video["language"]).startswith(wanted)
    if wanted == "de":
        return bool(_GERMAN.search(f"{video['title']} {video['description'][:200]}"))
    return True


def official_chart(region: str) -> List[Dict[str, Any]]:
    """Offizielle Hitliste. Seit Juli 2025 nur noch Musik, Filme und Gaming."""
    data = call("videos", {"part": "snippet,statistics,contentDetails", "chart": "mostPopular",
                           "regionCode": region, "maxResults": 50})
    return [_video(item) for item in data.get("items") or []]


def _search_categories(region: str, categories: List[str], *, german: bool, spend_search: Callable[[], None],
                       failed: Dict[str, str]) -> List[str]:
    """Eine Suche je Kategorie. Fehler landen in ``failed`` (Kategorie zu Fehlertext)."""
    ids: List[str] = []
    errors = 0
    for category in categories:
        try:
            spend_search()
            ids += (search_ids(region, category=category, query=GERMAN_WORDS[category], days=SECOND_DAYS)
                    if german else search_ids(region, category=category))
        except YouTubeApiError as exc:
            failed[category] = str(exc)
            errors += 1
            if errors >= 3:  # Schluessel gesperrt oder Kontingent leer: nicht weiter anklopfen.
                break
    return ids


def trends(region: str, *, spend_search: Callable[[], None],
           warnings: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    """Die meistgesehenen neuen Videos aller Kategorien, dazu die offizielle Hitliste."""
    notes = warnings if warnings is not None else []
    failed: Dict[str, str] = {}
    ids = _search_categories(region, list(CATEGORIES), german=False, spend_search=spend_search, failed=failed)
    if not ids and failed:
        raise YouTubeApiError(list(failed.values())[-1])
    found = [v for v in details(ids) if language_fits(v, region)]
    if REGION_LANGUAGE.get(region) == "de" and len(failed) < 3:
        count = Counter(v["category"] for v in found)
        thin = [category for category, name in CATEGORIES.items() if count[name] < ENOUGH]
        try:
            more = _search_categories(region, thin, german=True, spend_search=spend_search, failed=failed)
            seen = set(ids)
            found += [v for v in details([vid for vid in more if vid not in seen]) if language_fits(v, region)]
        except YouTubeApiError as exc:  # Die erste Runde bleibt erhalten.
            notes.append(f"Die Nachsuche ist fehlgeschlagen. {exc}")
    if failed:
        names = ", ".join(CATEGORIES[category] for category in failed)
        notes.append(f"Nicht alle Kategorien wurden vollständig durchsucht ({names}). {list(failed.values())[-1]}")
    result: List[Dict[str, Any]] = []
    empty: List[str] = []
    for name in [*CATEGORIES.values(), "Sonstiges"]:
        group = sorted((v for v in found if v["category"] == name), key=lambda v: int(v["views"]), reverse=True)
        if not group and name != "Sonstiges":
            empty.append(name)
        result += [{**v, "origin": "kategorie"} for v in group[:PER_CATEGORY]]
    if empty:
        notes.append(f"Ohne passende Videos: {', '.join(empty)}.")
    known = {v["video_id"] for v in result}
    try:
        chart = [v for v in official_chart(region) if v["video_id"] not in known]
        _add_subscribers(chart)
        result += [{**v, "origin": "hitliste"} for v in chart]
    except YouTubeApiError as exc:
        notes.append(f"Die offizielle Hitliste fehlt. {exc}")
    if not result:
        raise YouTubeApiError("YouTube hat keine Videos geliefert.")
    result.sort(key=lambda v: int(v["views"]), reverse=True)
    for rank, video in enumerate(result, start=1):
        video["rank"] = rank
    return result
