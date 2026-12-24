# -*- coding: utf-8 -*-
"""Quellen fuer die taeglichen Themenvorschlaege.

- ``google_trends``: was in Deutschland gerade gesucht wird (oeffentlicher RSS-Feed)
- ``youtube_week``: meistgesehene YouTube-Videos der letzten sieben Tage zu einem Begriff
- ``watched_channels``: Ausreisser auf den Kanaelen des YouTube-Radars
- ``radar_hits``: starke neue Videos aus der morgendlichen Suche des YouTube-Radars
- ``knowledge_hits``: passende Notizen aus der eigenen Wissensbibliothek

Alle Texte aus dem Internet laufen vor der Weitergabe durch die Injection- und
Datenschutzpruefung. Ein Ausfall einer Quelle landet als Satz in ``warnings``.
"""
from __future__ import annotations

import logging
import re
import statistics
import urllib.parse
import xml.etree.ElementTree as ET  # nosec B405 - Feeds mit DTD werden vorher abgelehnt
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

logger = logging.getLogger("archon.topic_sources")

GOOGLE_TRENDS_URL = "https://trends.google.com/trending/rss?geo=DE"
# Suchfilter von YouTube: hochgeladen in dieser Woche, meiste Aufrufe zuerst.
YOUTUBE_WEEK_FILTER = "CAMSAggD"
# Breite Felder, in denen Kurzvideos ohne bekannte Personen oder Marken moeglich sind.
YOUTUBE_FIELDS = ("Rezept", "Wissen kurz erklärt", "Haushalt Tipps", "Geschichte Fakten", "Natur Tiere")
MAX_TREND_CHECKS = 10
# Kategorien, aus denen fast nur Musik-, Film- und Spielausschnitte kommen: fuer eigene Kurzvideos ungeeignet.
RADAR_SKIP = frozenset({"Musik", "Film & Animation", "Gaming", "Sport"})
RADAR_PER_CATEGORY = 2
KNOWLEDGE_FOLDERS = ("02_Wissensbibliothek", "03_Bibliothek_Wissen", "05_Content")
MAX_NOTES, MAX_NOTE_BYTES = 1000, 400_000
_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
    "Accept-Language": "de-DE,de;q=0.9",
    "Cookie": "SOCS=CAESEwgDEgk1NDk4NDc1MjQaAmRlIAEaBgiA_LyaBg",
}
_TRENDS_NS = "{https://trends.google.com/trending/rss}"
_WEAK_WORDS = frozenset(
    "deutschland einfach selber selbst machen wirklich richtig schnell geheimnis trick tricks tipps fakten warum darum "
    "deshalb heute morgen jahr jahre jeder jede alles nichts immer besser beste besten video kurz erklärt".split()
)


def _fetch(url: str) -> str:
    from utils.safe_http import safe_http_request

    _status, _headers, body = safe_http_request(url, headers=_HEADERS, timeout=15, public_only=True)
    return body.decode("utf-8", errors="replace")


def clean_text(text: Any, limit: int = 140) -> str:
    """Bereinigter Text aus dem Internet oder '', wenn er nicht an ein Modell darf."""
    import research_engine as base
    from backend.research_web_search import _cloud_allowed

    value = " ".join(str(text or "").split())[:limit]
    if not value or base.scan_prompt_injection(value).get("is_safe") is False or not _cloud_allowed(value):
        return ""
    return str(base.sanitize_injection_text(value))


def _warn(warnings: List[str], text: str, exc: Exception) -> None:
    logger.warning("[Themen] %s (%s)", text, exc)
    if text not in warnings:
        warnings.append(text)


def parse_google_trends(xml_text: str) -> List[Dict[str, Any]]:
    if "<!DOCTYPE" in xml_text or "<!ENTITY" in xml_text:
        raise ValueError("Feed mit DTD abgelehnt")
    out: List[Dict[str, Any]] = []
    for item in ET.fromstring(xml_text).iter("item"):  # nosec B314
        title = clean_text(item.findtext("title"))
        if not title:
            continue
        news = next((n for n in item.findall(f"{_TRENDS_NS}news_item")), None)
        link = str(news.findtext(f"{_TRENDS_NS}news_item_url") or "") if news is not None else ""
        out.append({
            "source": "google",
            "title": title,
            "searches": int(re.sub(r"\D", "", item.findtext(f"{_TRENDS_NS}approx_traffic") or "") or 0),
            "context": clean_text(news.findtext(f"{_TRENDS_NS}news_item_title")) if news is not None else "",
            "url": link if link.startswith("https://") else "",
        })
    return out


def google_trends(warnings: List[str]) -> List[Dict[str, Any]]:
    try:
        trends = parse_google_trends(_fetch(GOOGLE_TRENDS_URL))
    except Exception as exc:
        _warn(warnings, "Google Trends war nicht erreichbar.", exc)
        return []
    return sorted(trends, key=lambda t: int(t["searches"]), reverse=True)


def youtube_week(query: str, limit: int = 20) -> List[Dict[str, Any]]:
    """Meistgesehene Videos der Woche zu einem Begriff. Wirft bei Netzfehlern."""
    from backend.youtube_radar import parse_yt_initial_data

    params = urllib.parse.urlencode({"search_query": query, "sp": YOUTUBE_WEEK_FILTER, "hl": "de", "gl": "DE"})
    html = _fetch(f"https://www.youtube.com/results?{params}")
    if "ytInitialData" not in html:
        raise ValueError("YouTube lieferte keine Ergebnisseite")
    videos = [
        {"title": title, "views": int(v.get("views") or 0), "url": str(v.get("url") or "")}
        for v in parse_yt_initial_data(html, limit=limit)
        if (title := clean_text(v.get("title")))
    ]
    return sorted(videos, key=lambda v: int(v["views"]), reverse=True)


def watched_channels(warnings: List[str]) -> List[Dict[str, Any]]:
    """Videos der letzten sieben Tage, die auf ihrem Kanal weit ueber dem Ueblichen liegen."""
    from backend.youtube_radar import fetch_channel_rss, list_watched_channels

    since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    out: List[Dict[str, Any]] = []
    try:
        channels = list_watched_channels()[:10]
    except Exception as exc:
        _warn(warnings, "Die Kanal-Liste des YouTube-Radars war nicht lesbar.", exc)
        return []
    for channel in channels:
        try:
            videos = fetch_channel_rss(str(channel.get("channel_id") or ""))
        except Exception as exc:
            _warn(warnings, "Ein beobachteter YouTube-Kanal war nicht erreichbar.", exc)
            continue
        usual = statistics.median([int(v["views"]) for v in videos]) if len(videos) >= 4 else 0
        for video in videos:
            title = clean_text(video["title"])
            if title and usual and video["published_text"] >= since and video["views"] >= 2 * usual:
                out.append({
                    "source": "kanal", "title": title, "views": int(video["views"]), "url": video["url"],
                    "factor": round(video["views"] / usual, 1), "channel": clean_text(video["channel"], 60),
                })
    return sorted(out, key=lambda v: float(v["factor"]), reverse=True)[:5]


def radar_hits(warnings: List[str]) -> List[Dict[str, Any]]:
    """Staerkste neue Videos je Kategorie aus dem letzten Stand des YouTube-Radars."""
    from backend.youtube_radar import list_trends

    try:
        latest = list_trends(region="DE", limit=600)
    except Exception as exc:
        _warn(warnings, "Der YouTube-Radar war nicht lesbar.", exc)
        return []
    if str(latest["snapshot_date"]) < (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d"):
        return []
    out: List[Dict[str, Any]] = []
    taken: Dict[str, int] = {}
    for video in sorted(latest["items"], key=lambda v: int(v["views"]), reverse=True):
        category = str(video["category"])
        if video["origin"] != "kategorie" or category in RADAR_SKIP or taken.get(category, 0) >= RADAR_PER_CATEGORY:
            continue
        title = clean_text(video["title"])
        if title:
            taken[category] = taken.get(category, 0) + 1
            out.append({"source": "radar", "title": title, "views": int(video["views"]), "url": str(video["url"]),
                        "context": category})
    return out


def _number(value: int) -> str:
    return f"{value:,}".replace(",", ".")


def rate(candidate: Dict[str, Any]) -> Dict[str, Any]:
    """Chance und Beleg-Saetze rein aus gemessenen Zahlen, ohne Modell."""
    points = 0
    reasons: List[str] = []
    searches = int(candidate.get("searches") or 0)
    if searches:
        points += 3 if searches >= 10_000 else 2 if searches >= 2_000 else 1
        reasons.append(f"Google: über {_number(searches)} Suchen in Deutschland, gerade im Trend.")
    if candidate.get("factor"):
        points += 2
        factor = str(candidate["factor"]).replace(".", ",")
        reasons.append(f"YouTube: läuft auf dem Kanal {candidate['channel']} {factor}-mal so gut wie dort üblich.")
    videos = candidate.get("videos")
    if videos is not None:
        top = int(videos[0]["views"]) if videos else 0
        strong = sum(1 for v in videos if int(v["views"]) >= 100_000)
        points += 2 if top >= 100_000 else 1 if top >= 10_000 else 0
        if top:
            reasons.append(f"YouTube: das stärkste neue Video der Woche dazu hat {_number(top)} Aufrufe.")
        if strong >= 5:
            points -= 1
            reasons.append(f"Achtung: {strong} neue Videos haben schon über 100.000 Aufrufe, die Konkurrenz ist groß.")
        elif searches and len(videos) < 8:
            points += 1
            reasons.append("Diese Woche gibt es dazu erst wenige Videos, also kaum Konkurrenz." if videos else
                           "Diese Woche gibt es dazu noch kein Video, also keine Konkurrenz.")
    elif candidate.get("views") and not candidate.get("factor"):
        views = int(candidate["views"])
        points += 3 if views >= 1_000_000 else 2 if views >= 100_000 else 1 if views >= 10_000 else 0
        reasons.append(f"YouTube: ein Video dazu hat diese Woche {_number(views)} Aufrufe geholt.")
    return {"points": points, "chance": "hoch" if points >= 4 else "mittel" if points >= 2 else "niedrig",
            "evidence": reasons}


def collect(warnings: List[str]) -> List[Dict[str, Any]]:
    """Alle Kandidaten mit Bewertung, die aussichtsreichsten zuerst."""
    candidates = google_trends(warnings)
    youtube_ok = True
    for index, trend in enumerate(candidates):
        if index >= MAX_TREND_CHECKS or not youtube_ok:
            break
        try:
            trend["videos"] = youtube_week(str(trend["title"]))
        except Exception as exc:
            youtube_ok = False  # nicht weiter anklopfen, wenn YouTube blockt
            _warn(warnings, "YouTube war nicht erreichbar, die Konkurrenz ist deshalb nicht geprüft.", exc)
    for field in YOUTUBE_FIELDS if youtube_ok else ():
        try:
            videos = youtube_week(field)
        except Exception as exc:
            _warn(warnings, "YouTube war nur teilweise erreichbar.", exc)
            break
        candidates += [{"source": "youtube", **video} for video in videos[:4]]
    candidates += radar_hits(warnings)
    candidates += watched_channels(warnings)

    out: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for candidate in candidates:
        key = str(candidate["title"]).casefold()
        if key in seen:
            continue
        seen.add(key)
        links = [{"title": str(v["title"]), "url": str(v["url"])} for v in (candidate.get("videos") or [])[:2]]
        if candidate.get("url"):
            links.insert(0, {"title": str(candidate.get("context") or candidate["title"]), "url": str(candidate["url"])})
        out.append({**candidate, **rate(candidate), "links": links})
    return sorted(out, key=lambda c: int(c["points"]), reverse=True)


# --------------------------------------------------------------------------
# Eigene Wissensbibliothek
# --------------------------------------------------------------------------
def load_notes() -> List[Dict[str, str]]:
    """Alle kuratierten Notizen. Automatisch abgelegte Fragen ohne Treffer zaehlen nicht."""
    from utils.batch_library_importer import resolve_vault_path

    root = Path(resolve_vault_path())
    notes: List[Dict[str, str]] = []
    for folder in KNOWLEDGE_FOLDERS:
        for path in sorted((root / folder).rglob("*.md")):
            if "ohne_treffer" in path.name.lower() or path.is_symlink() or len(notes) >= MAX_NOTES:
                continue
            try:
                if path.stat().st_size <= MAX_NOTE_BYTES:
                    notes.append({"path": path.relative_to(root).as_posix(), "name": path.stem.replace("_", " "),
                                  "text": path.read_text(encoding="utf-8", errors="ignore")})
            except OSError as exc:
                logger.warning("[Themen] Notiz %s nicht lesbar: %s", path.name, exc)
    return notes


def keywords(text: str) -> List[str]:
    from backend.research_web_search import _STOPWORDS

    words = [w.casefold() for w in re.findall(r"[^\W\d_]{4,}", str(text or ""))]
    return list(dict.fromkeys(w for w in words if w not in _STOPWORDS and w not in _WEAK_WORDS))


def _pattern(word: str) -> re.Pattern[str]:
    # Wortanfang ohne letzte Endung: „Mandeln" findet auch „Mandel" und „Mandelbaum".
    stem = re.sub(r"(en|er|es|e|n|s)$", "", word) if len(word) > 5 else word
    return re.compile(rf"\b{re.escape(stem)}", re.IGNORECASE)


def knowledge_hits(words: List[str], notes: List[Dict[str, str]], limit: int = 3) -> List[Dict[str, str]]:
    """Notizen, in denen das Hauptwort und (falls vorhanden) ein weiteres Stichwort im selben Absatz stehen."""
    patterns = [_pattern(w) for w in words[:6]]
    if not patterns:
        return []
    found: List[tuple[int, Dict[str, str]]] = []
    for note in notes:
        best, excerpt = 0, ""
        for part in re.split(r"\n\s*\n", f"{note['name']}\n\n{note['text']}"):
            if not patterns[0].search(part):
                continue
            score = sum(1 for p in patterns if p.search(part))
            if score > best:
                best, excerpt = score, " ".join(part.split())[:500]
        # Steht das Hauptwort im Namen der Notiz, handelt sie davon.
        in_name = bool(patterns[0].search(note["name"]))
        if best >= min(2, len(patterns)) or in_name:
            if in_name and excerpt == note["name"]:
                excerpt = " ".join(note["text"].split())[:500]
            found.append((best + (3 if in_name else 0),
                          {"path": note["path"], "name": note["name"], "excerpt": excerpt}))
    found.sort(key=lambda hit: hit[0], reverse=True)
    return [hit for _score, hit in found[:limit]]
