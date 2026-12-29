"""Usecase-Katalog: Quellen-Registry, Scout, gewichtete Shortlist und pagination.

Das Eintragsschema bleibt kanonisch (vom User bestätigt). Der Scout arbeitet
begrenzt und gedrosselt; die Ansicht lädt nur die Shortlist, das Archiv kommt
paginiert über /query.
"""
from __future__ import annotations

import asyncio
import hashlib
import html
import ipaddress
import json
import logging
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from archon.routers._rbac import forbid_viewer_writes, require_admin_or_503

logger = logging.getLogger("archon.routers.usecase_catalog")
router = APIRouter(prefix="/api/usecases", dependencies=[Depends(forbid_viewer_writes)], tags=["usecase_catalog"])

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
STATE_FILE = os.path.join(PROJECT_ROOT, "config", "usecase_catalog_state.json")
BASE_FILE = os.path.join(PROJECT_ROOT, "static", "data", "usecase_catalog.json")
LANGS = ["de", "en", "es", "fr", "it", "nl", "pt", "ru", "ja", "ko", "zh"]
TRANSLATE_URL = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl={lang}&dt=t&q="
THROTTLE_SEC = 0.35
SHORTLIST_SIZE = 120
MAX_ARCHIVE = 2500
MAX_SCOUT_LINKS = 30

DEFAULT_SOURCES: List[Dict[str, Any]] = [
    {"id": "hermes_official", "name": "Offiziell Hermes", "kind": "official_json", "url": "https://raw.githubusercontent.com/NousResearch/hermes-agent/main/website/src/data/userStories.json", "enabled": True, "max_items": 400, "note": "Maschinenlesbarer Seed mit echten Post-/Issue-Links."},
    {"id": "n8n_forum", "name": "n8n Forum", "kind": "discourse_json", "url": "https://community.n8n.io/c/built-with-n8n/15/l/latest.json", "enabled": True, "max_items": 300, "note": "Echte Kategorie 15 (Built with n8n), 30 Themen pro Seite, 2188 insgesamt."},
    {"id": "reddit_hermes", "name": "Reddit · r/hermesagent", "kind": "reddit", "url": "https://www.reddit.com/r/hermesagent/new.json?limit=25", "enabled": True, "max_items": 8, "note": "Echte Builds und Fehler; gelegentlich rate-limitiert."},
    {"id": "reddit_n8n", "name": "Reddit · r/n8n", "kind": "reddit", "url": "https://www.reddit.com/r/n8n/new.json?limit=25", "enabled": True, "max_items": 8, "note": "Workflow-Ideen und Absagen."},
    {"id": "skool_money_lab", "name": "Skool · AI Money Lab", "kind": "manual", "url": "https://www.skool.com/ai-seo-with-julian-goldie-1553/about", "enabled": True, "max_items": 0, "note": "Login-Wand: nur manuell eingetragene Links, kein Automatik-Scan."},
    {"id": "skool_aas", "name": "Skool · AI Automation Society", "kind": "manual", "url": "https://www.skool.com/ai-automation-society/about", "enabled": True, "max_items": 0, "note": "Login-Wand: nur manuell eingetragene Links."},
    {"id": "indie_hackers", "name": "Indie Hackers", "kind": "web", "url": "https://www.indiehackers.com/", "enabled": True, "max_items": 28, "note": "28 eindeutige Post-Links auf der Startseite, selbstberichtete Umsätze."},
    {"id": "starter_story", "name": "Starter Story", "kind": "web", "url": "https://www.starterstory.com/", "enabled": True, "max_items": 8, "note": "Revenue-Datenbank, selbstberichtet."},
]


class SourceAddRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=8, max_length=2000)
    kind: str = Field(default="manual", max_length=40)
    default_rating: int = Field(default=0, ge=0, le=5)


class UrlAddRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    url: str = Field(min_length=8, max_length=2000)
    name: Optional[str] = Field(default=None, max_length=300)


class DiscardRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(min_length=1, max_length=200)
    restore: bool = False


class RatingRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(min_length=1, max_length=200)
    rating: int = Field(ge=1, le=5)


def _default_state() -> Dict[str, Any]:
    sources = [dict(s) for s in DEFAULT_SOURCES]
    for source in sources:
        source.setdefault("default_rating", 0)
    return {
        "sources": sources,
        "shortlist_ids": [],
        "archive_ids": [],
        "custom_entries": [],
        "discarded_ids": [],
        "rating_overrides": {},
        "last_scout": None,
    }


def _load_state() -> Dict[str, Any]:
    if not os.path.exists(STATE_FILE):
        return _default_state()
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        base = _default_state()
        for key, value in base.items():
            data.setdefault(key, value)
        for source in data.get("sources") or []:
            source.setdefault("default_rating", 0)
        return data
    except Exception as exc:
        logger.error("[UsecaseCatalog] State nicht lesbar: %s", exc)
        return _default_state()


def _save_state(data: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
    tmp = STATE_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, STATE_FILE)


def _base_entries() -> List[Dict[str, Any]]:
    try:
        with open(BASE_FILE, "r", encoding="utf-8") as f:
            return json.load(f).get("entries") or []
    except Exception as exc:
        logger.error("[UsecaseCatalog] Seed nicht lesbar: %s", exc)
        return []


def _all_entries(state: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    for e in _base_entries():
        e = dict(e)
        e.setdefault("source_id", "hermes_official")
        out[e["id"]] = e
    for e in state.get("custom_entries") or []:
        out[e["id"]] = e
    return out


def _assert_public_url(url: str) -> str:
    """Validiert öffentliche Ziel-URL über den zentralen SSRF-Egress-Guard (inkl. DNS-Auflösung)."""
    from utils.egress_guard import check_public_url

    return str(check_public_url(url))


def _fetch(url: str, limit: int = 250_000) -> str:
    from utils.safe_http import safe_http_request

    _status, _headers, body = safe_http_request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36"
        },
        timeout=15.0,
        max_bytes=limit,
        public_only=True,
    )
    return body[:limit].decode("utf-8", errors="replace")


def _translate(text: str, lang: str) -> str:
    if not text or lang == "en":
        return text
    from utils.safe_http import safe_http_json

    data = safe_http_json(
        TRANSLATE_URL.format(lang=lang) + urllib.parse.quote(text),
        headers={"User-Agent": "Mozilla/5.0"},
        timeout=20.0,
        max_bytes=256_000,
        public_only=True,
    )
    return "".join(seg[0] for seg in data[0]).strip()


SEP = " ||| "
BATCH_SIZE = 8


def _translate_batch(texts: List[str], lang: str) -> List[str]:
    if lang == "en" or not texts:
        return list(texts)
    # Core-Hardening P0-3: Kein externer Google-Translate-Abfluss im Zero-Egress-Modus
    try:
        from backend.privacy_router import get_privacy_config
        if bool(get_privacy_config().get("zero_egress_strict")):
            return list(texts)
    except Exception:
        pass
    for attempt in range(3):
        try:
            joined = SEP.join(texts)
            req = urllib.request.Request(TRANSLATE_URL.format(lang=lang) + urllib.parse.quote(joined),
                                         headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=40) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            parts = "".join(seg[0] for seg in data[0]).split(SEP)
            if len(parts) == len(texts):
                return [x.strip() for x in parts]
            break
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt < 2:
                time.sleep(5 * (attempt + 1))
                continue
            logger.warning("[UsecaseCatalog] Übersetzung %s übersprungen: HTTP %s", lang, exc.code)
            break
        except Exception as exc:
            logger.warning("[UsecaseCatalog] Übersetzung %s übersprungen: %s", lang, str(exc)[:70])
            break
    # Original behalten: lieber englischer Text als gar kein Usecase.
    return list(texts)


def _translate_batch_fields(entries: List[Dict[str, Any]], langs: Optional[List[str]] = None) -> None:
    for lang in (langs or LANGS):
        for start in range(0, len(entries), BATCH_SIZE):
            chunk = entries[start:start + BATCH_SIZE]
            names = _translate_batch([str(e.get("name") or "-") for e in chunk], lang)
            quotes = _translate_batch([str(e.get("quote") or "-")[:420] for e in chunk], lang)
            for e, name, quote in zip(chunk, names, quotes):
                e[f"name_{lang}"] = name
                e[f"quote_{lang}"] = "" if quote == "-" else quote
            time.sleep(THROTTLE_SEC)


def _translated_fields(name: str, quote: str) -> Dict[str, str]:
    fields: Dict[str, str] = {}
    for lang in LANGS:
        fields[f"name_{lang}"] = _translate(name, lang)
        fields[f"quote_{lang}"] = _translate(quote, lang)
        time.sleep(THROTTLE_SEC)
    return fields


def _score(e: Dict[str, Any]) -> int:
    """Gewichtete Regel: Beleg, Monetarisierung, Aktualität, Aufwand, Tools, Risiko."""
    text = (str(e.get("name") or "") + " " + str(e.get("quote") or "")).lower()
    evidence = float(e.get("evidence_level") or 0)
    money = 2.0 if re.search(r"\$|€|£|retainer|sell|client|revenue|umsatz|kunde", text) else 0.0
    date = str(e.get("source_date") or "")
    recency = 1.0 if date[:4] in ("2026", "2025") else 0.0
    effort = 1.0 if re.search(r"minute|hour|minuten|stunden|automat|one.?click", text) else 0.0
    tools = 1.0 if len(e.get("tool_chain") or []) <= 3 else 0.0
    risk = -1.0 if str(e.get("hitl_risk") or "") == "hoch" else 0.0
    source_bonus = 2.0 if e.get("source_id") in ("hermes_official",) else 0.0
    raw = evidence * 2 + money * 2 + recency + effort + tools + risk + source_bonus
    return max(1, min(5, int(round(1 + raw / 4))))


def _rating(e: Dict[str, Any], state: Dict[str, Any]) -> int:
    if e["id"] in (state.get("rating_overrides") or {}):
        return int(state["rating_overrides"][e["id"]])
    for source in state.get("sources") or []:
        if source.get("id") == e.get("source_id") and int(source.get("default_rating") or 0):
            return int(source["default_rating"])
    return _score(e)


def _rating_origin(e: Dict[str, Any], state: Dict[str, Any]) -> str:
    if e["id"] in (state.get("rating_overrides") or {}):
        return "manuell"
    for source in state.get("sources") or []:
        if source.get("id") == e.get("source_id") and int(source.get("default_rating") or 0):
            return "quelle"
    return "auto"


USECASE_HINT = re.compile(
    r"workflow|automat|agent|bot|scrap|lead|content|email|report|invoice|crm|seo|"
    r"telegram|whatsapp|kunde|client|umsatz|revenue|money|money.?making|"
    r"social|research|dokument|document|support|booking|buchen",
    re.I,
)


def _web_candidates(source: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Begrenzter Public-Page-Adapter: Titel + Links, keine Login-Wände."""
    url = _assert_public_url(source["url"])
    # Reddit blockt die .json-API fuer Rechenzentren; old.reddit.com liefert HTML.
    if "reddit.com" in url:
        parsed = urllib.parse.urlparse(url)
        sub_name = (parsed.path.split("/") or ["", ""])[1] or ""
        url = f"https://old.reddit.com/r/{sub_name}/new/"
    raw = _fetch(url)
    if source.get("kind") == "discourse_json":
        wanted = int(source.get("max_items") or 30)
        topic_rows: List[Dict[str, Any]] = []
        page = 1
        while len(topic_rows) < wanted and page <= 20:
            page_url = url + ("&" if "?" in url else "?") + "page=" + str(page)
            data = json.loads(_fetch(page_url))
            topics = (data.get("topic_list") or {}).get("topics") or []
            if not topics:
                break
            for t in topics:
                title = str(t.get("title") or "").strip()
                if not title or title.lower().startswith("about the") or not USECASE_HINT.search(title):
                    continue
                slug = str(t.get("slug") or "").strip()
                tid = str(t.get("id") or "").strip()
                topic_rows.append({
                    "title": title[:300], "text": title[:600],
                    "url": f"https://community.n8n.io/t/{slug}/{tid}",
                    "date": str(t.get("created_at") or "")[:10] or time.strftime("%Y-%m-%d"),
                })
                if len(topic_rows) >= wanted:
                    break
            page += 1
        return topic_rows[:wanted]
    if "reddit.com" in url and raw.lstrip().startswith("{"):
        data = json.loads(raw)
        children = (((data.get("data") or {}).get("children")) or [])
        reddit_rows: List[Dict[str, Any]] = []
        for child in children[:MAX_SCOUT_LINKS]:
            d = child.get("data") or {}
            if d.get("stickied"):
                continue
            reddit_rows.append({
                "title": str(d.get("title") or "")[:300],
                "text": str(d.get("selftext") or "")[:600],
                "url": "https://www.reddit.com" + str(d.get("permalink") or ""),
                "date": time.strftime("%Y-%m-%d", time.localtime(float(d.get("created_utc") or time.time()))),
            })
        return reddit_rows
    links = re.findall(r'<a[^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', raw, re.I | re.S)[:200]
    rows: List[Dict[str, Any]] = []
    seen = set()
    for href, label in links:
        if not re.search(r"/t/|/comments/|/post/|/r/|/stories/|/ideas/", href):
            continue
        full = urllib.parse.urljoin(url, html.unescape(href))
        clean = re.sub(r"<[^>]+>", "", label)
        clean = re.sub(r"\s+", " ", html.unescape(clean)).strip()
        if len(clean) < 12 or full in seen:
            continue
        # Feature-Requests und reine Produktmeldungen sind keine Geld-Usecases.
        if not USECASE_HINT.search(clean):
            continue
        if re.search(r"feature request|got created|done\)|prompt caching|support für", clean, re.I):
            continue
        seen.add(full)
        rows.append({"title": clean[:300], "text": clean[:600], "url": full, "date": time.strftime("%Y-%m-%d")})
        if len(rows) >= MAX_SCOUT_LINKS:
            break
    return rows


@router.get("/sources")
def api_sources_get():
    state = _load_state()
    return {"status": "ok", "sources": state["sources"], "last_scout": state.get("last_scout")}


@router.post("/sources")
async def api_sources_add(request: Request, payload: SourceAddRequest):
    require_admin_or_503(request)
    url = _assert_public_url(payload.url)
    state = _load_state()
    sid = "src_" + hashlib.sha256(url.encode("utf-8")).hexdigest()[:10]
    if any(s["id"] == sid for s in state["sources"]):
        raise HTTPException(status_code=409, detail="Quelle bereits registriert.")
    entry = {
        "id": sid, "name": payload.name.strip(), "kind": payload.kind.strip() or "manual",
        "url": url, "enabled": True, "default_rating": int(payload.default_rating or 0),
        "max_items": 8 if payload.kind != "manual" else 0,
        "last_scanned": None, "entry_count": 0, "note": "Manuell registriert.",
    }
    state["sources"].append(entry)
    _save_state(state)
    return {"status": "ok", "source": entry}


@router.delete("/sources/{source_id}")
async def api_sources_delete(request: Request, source_id: str):
    require_admin_or_503(request)
    state = _load_state()
    before = len(state["sources"])
    state["sources"] = [s for s in state["sources"] if s["id"] != source_id]
    _save_state(state)
    return {"status": "ok", "removed": before != len(state["sources"])}


@router.post("/url")
async def api_add_url(request: Request, payload: UrlAddRequest):
    """Einzelne Quelle als Usecase aufnehmen (mit 11 Sprachfeldern)."""
    require_admin_or_503(request)
    url = _assert_public_url(payload.url)

    def work() -> Dict[str, Any]:
        raw = _fetch(url)
        title_m = re.search(r"<title[^>]*>(.*?)</title>", raw, re.I | re.S)
        desc_m = re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\'](.*?)["\']', raw, re.I | re.S)
        name = (payload.name or "").strip() or (html.unescape(title_m.group(1)).strip() if title_m else url)
        quote = html.unescape(desc_m.group(1)).strip() if desc_m else "Manuell registrierte Quelle."
        entry: Dict[str, Any] = {
            "id": "uc-custom-" + hashlib.sha256(url.encode("utf-8")).hexdigest()[:12],
            "name": name[:300], "quote": quote[:600], "category": "Eigene Quelle",
            "job_to_be_done": name[:300], "trigger_input": "", "tool_chain": ["Hermes"],
            "output": "", "target_niche": "Eigene Quelle", "money_model": "nicht belegt", "price": "",
            "source_url": url, "source_date": time.strftime("%Y-%m-%d"), "source_type": "Eigene Quelle",
            "source_id": "manual", "evidence_level": 1, "status": "importiert", "effort": "—",
            "hitl_risk": "zu prüfen", "claim": False,
        }
        entry.update(_translated_fields(entry["name"], entry["quote"]))
        return entry

    try:
        entry = await asyncio.to_thread(work)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Quelle konnte nicht verarbeitet werden: {exc}") from exc
    state = _load_state()
    if any(e["id"] == entry["id"] for e in state["custom_entries"]):
        raise HTTPException(status_code=409, detail="Diese Quelle ist bereits vorhanden.")
    state["custom_entries"].append(entry)
    state["shortlist_ids"].insert(0, entry["id"])
    _save_state(state)
    return {"status": "ok", "entry": entry}


class ScoutRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    max_new: int = Field(default=100, ge=1, le=1000)


@router.post("/scout")
async def api_scout(request: Request, payload: ScoutRequest = Body(default=ScoutRequest())):
    """Begrenzter Lauf über alle aktivierten Quellen; schreibt Shortlist + Archiv."""
    require_admin_or_503(request)
    state = _load_state()

    def work() -> Dict[str, Any]:
        all_entries = _all_entries(state)
        new_entries: List[Dict[str, Any]] = []
        stats: List[Dict[str, Any]] = []
        for source in state["sources"]:
            if not source.get("enabled") or source.get("kind") == "manual":
                continue
            try:
                if source["kind"] == "official_json":
                    rows = []
                else:
                    rows = _web_candidates(source)
            except Exception as exc:
                stats.append({"source": source["id"], "error": str(exc)[:120]})
                continue
            source["last_scanned"] = time.strftime("%Y-%m-%dT%H:%M:%S")
            source["entry_count"] = len(rows)
            for row in rows:
                sid = "uc-" + source["id"] + "-" + hashlib.sha256(row["url"].encode("utf-8")).hexdigest()[:10]
                if sid in all_entries or any(e["id"] == sid for e in new_entries):
                    continue
                entry: Dict[str, Any] = {
                    "id": sid, "name": row["title"], "quote": row["text"],
                    "job_to_be_done": row["title"], "trigger_input": "", "tool_chain": ["Hermes"],
                    "output": "", "target_niche": "Aus Quellen", "money_model": "nicht belegt", "price": "",
                    "source_url": row["url"], "source_date": row["date"], "source_type": source["name"],
                    "source_id": source["id"], "evidence_level": 1, "status": "importiert",
                    "effort": "—", "hitl_risk": "zu prüfen", "claim": False,
                }
                if len(new_entries) >= payload.max_new:
                    break
                new_entries.append(entry)
            stats.append({"source": source["id"], "found": len(rows)})
        _translate_batch_fields(new_entries)
        state["custom_entries"].extend(new_entries)
        all_entries = _all_entries(state)
        ranked = sorted(all_entries.values(), key=lambda e: (-_rating(e, state), str(e.get("name") or "").lower()))
        state["shortlist_ids"] = [e["id"] for e in ranked[:SHORTLIST_SIZE]]
        state["archive_ids"] = [e["id"] for e in ranked[SHORTLIST_SIZE:MAX_ARCHIVE]]
        state["last_scout"] = time.strftime("%Y-%m-%dT%H:%M:%S")
        _save_state(state)
        return {
            "stats": stats, "new_entries": len(new_entries),
            "shortlist": len(state["shortlist_ids"]), "archive": len(state["archive_ids"]),
        }

    return await asyncio.to_thread(work)


@router.get("/query")
def api_query(
    scope: str = Query(default="shortlist", pattern="^(shortlist|archive|all)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    source: str = Query(default=""),
    category: str = Query(default=""),
    min_rating: int = Query(default=0, ge=0, le=5),
    min_evidence: int = Query(default=0, ge=0, le=3),
    q: str = Query(default="", max_length=200),
):
    state = _load_state()
    all_entries = _all_entries(state)
    if scope == "all":
        ids = list(dict.fromkeys([*state["shortlist_ids"], *state["archive_ids"]]))
    else:
        ids = state["shortlist_ids"] if scope == "shortlist" else state["archive_ids"]
    items = []
    discards = set(state.get("discarded_ids") or [])
    for eid in ids:
        e = all_entries.get(eid)
        if not e or eid in discards:
            continue
        if source and e.get("source_id") != source and e.get("source_type") != source:
            continue
        if category and e.get("category") != category:
            continue
        if min_rating and _rating(e, state) < min_rating:
            continue
        if min_evidence and int(e.get("evidence_level") or 0) < min_evidence:
            continue
        if q:
            needle = q.strip().lower()
            hay = " ".join(str(e.get(k) or "") for k in ("name", "job_to_be_done", "quote", "source_type"))
            hay += " " + " ".join(str(x) for x in (e.get("tool_chain") or []))
            if needle not in hay.lower():
                continue
        items.append({**e, "rating": _rating(e, state),
                      "rating_origin": _rating_origin(e, state), "discarded": False})
    total = len(items)
    page = items[offset:offset + limit]
    return {"status": "ok", "total": total, "offset": offset, "limit": limit,
            "next_offset": offset + limit if offset + limit < total else None, "items": page}


@router.post("/discard")
async def api_discard(request: Request, payload: DiscardRequest):
    require_admin_or_503(request)
    state = _load_state()
    ids = set(state.get("discarded_ids") or [])
    if payload.restore:
        ids.discard(payload.id)
    else:
        ids.add(payload.id)
    state["discarded_ids"] = sorted(ids)
    _save_state(state)
    return {"status": "ok", "discarded_count": len(ids)}


@router.post("/rating")
async def api_rating(request: Request, payload: RatingRequest):
    require_admin_or_503(request)
    state = _load_state()
    state.setdefault("rating_overrides", {})[payload.id] = payload.rating
    _save_state(state)
    return {"status": "ok", "id": payload.id, "rating": payload.rating}


class SourceToggleRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    enabled: bool = True
    default_rating: Optional[int] = Field(default=None, ge=0, le=5)


@router.patch("/sources/{source_id}")
async def api_sources_toggle(request: Request, source_id: str, payload: SourceToggleRequest):
    require_admin_or_503(request)
    state = _load_state()
    for source in state["sources"]:
        if source["id"] == source_id:
            source["enabled"] = bool(payload.enabled)
            if payload.default_rating is not None:
                source["default_rating"] = int(payload.default_rating)
            _save_state(state)
            return {"status": "ok", "source": source}
    raise HTTPException(status_code=404, detail="Quelle nicht gefunden.")


@router.delete("/entry/{entry_id}")
async def api_usecase_entry_delete(request: Request, entry_id: str):
    require_admin_or_503(request)
    state = _load_state()
    before = len(state.get("custom_entries") or [])
    state["custom_entries"] = [e for e in state.get("custom_entries") or [] if e.get("id") != entry_id]
    state["shortlist_ids"] = [i for i in state.get("shortlist_ids") or [] if i != entry_id]
    state["archive_ids"] = [i for i in state.get("archive_ids") or [] if i != entry_id]
    _save_state(state)
    return {"status": "ok", "removed": before != len(state["custom_entries"])}
