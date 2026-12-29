"""
research_engine.py — Multi-Engine Research & Triangulation Pipeline für Archon OS.
Säule 2: KOGNITION & WISSEN — Research Lab.

Unterstützt etablierte Suchmaschinen:
1. DuckDuckGo (Keyless, Web & News)
2. Wikipedia OpenSearch & Extracts (Keyless, Enzyklopädie DE/EN)
3. ArXiv Preprints & Papers (Keyless, Wissenschaftliche Publikationen)
4. SearXNG Meta-Search (Multi-Source Aggregator)
5. Tavily AI Search (Agenten-Web-Extrakt)
6. Perplexity Sonar / OmniRoute (KI-Recherche mit Quellen)
"""
import logging

_archon_exc_logger = logging.getLogger("research_engine")

import json  # noqa: E402
import os  # noqa: E402
import re  # noqa: E402
import time  # noqa: E402
import urllib.error  # noqa: E402
import urllib.parse  # noqa: E402
import urllib.request  # noqa: E402
import xml.etree.ElementTree as ET  # noqa: E402
from datetime import datetime  # noqa: E402
from typing import Any, Dict, List, Optional  # noqa: E402
from urllib.parse import urlparse  # noqa: E402

from fastapi import HTTPException  # noqa: E402

from backend import research_progress  # noqa: E402

_EMPTY_SYNTHESIS_CODE = "EMPTY_SYNTHESIS_RESPONSE"

# D05-H1: zentraler, hart fail-closed Dispatch-Proof (auch ohne Gate im v1-Pfad).
try:
    from backend.llm_egress_guard import AuditDispatchError, audit_dispatch_sync
except ImportError:  # pragma: no cover - defensiver Fail-Closed-Fallback
    class AuditDispatchError(RuntimeError):  # type: ignore[no-redef]
        """Audit-Schreibfehler — hart fail-closed, nie in den Fallback."""

    def audit_dispatch_sync(**kwargs):  # type: ignore[misc]
        raise AuditDispatchError("audit_write_failed: llm_egress_guard nicht verfügbar")


# Import Security Guard für Input-Sanitization & Quality-Gate
# N01-F01: der Import-Fallback ist FAIL-CLOSED. Früher lieferte ein fehlender
# Guard `TRUST/passed=True` und das Dossier wurde als `success` persistiert.
# Die öffentlichen Namen bleiben Wrapper, damit der Flag auch in Tests und
# bei Laufzeitfehlern des Guards (nicht nur beim Import) greift.
try:
    from local_security_guard import (
        sanitize_injection_text as _guard_sanitize,
    )
    from local_security_guard import (
        scan_prompt_injection as _guard_scan,
    )
    from local_security_guard import (
        validate_ai_output as _guard_validate,
    )
    _SECURITY_GUARD_IMPORT_FAILED = False
except ImportError:  # pragma: no cover - defensive fail-closed path
    _guard_sanitize = None  # type: ignore[assignment]
    _guard_scan = None  # type: ignore[assignment]
    _guard_validate = None  # type: ignore[assignment]
    _SECURITY_GUARD_IMPORT_FAILED = True

_GUARD_ERROR_CODE = "SECURITY_GUARD_UNAVAILABLE"


def scan_prompt_injection(text, **kwargs):  # type: ignore[misc]
    if _SECURITY_GUARD_IMPORT_FAILED or _guard_scan is None:
        return {
            "verdict": "suspicious", "is_safe": False, "pattern_matches": [],
            "error_code": _GUARD_ERROR_CODE,
        }
    try:
        return _guard_scan(text, **kwargs)
    except Exception as exc:
        _archon_exc_logger.error("[ResearchEngine] Injection-Scan fehlgeschlagen: %s", exc)
        return {
            "verdict": "suspicious", "is_safe": False, "pattern_matches": [],
            "error_code": _GUARD_ERROR_CODE,
        }


def sanitize_injection_text(text):  # type: ignore[misc]
    if _SECURITY_GUARD_IMPORT_FAILED or _guard_sanitize is None:
        return ""
    try:
        return _guard_sanitize(text)
    except Exception as exc:
        _archon_exc_logger.error("[ResearchEngine] Injection-Sanitization fehlgeschlagen: %s", exc)
        return ""


def validate_ai_output(task, result, **kwargs):  # type: ignore[misc]
    if _SECURITY_GUARD_IMPORT_FAILED or _guard_validate is None:
        return {
            "score": 0, "recommendation": "UNVERIFIED", "passed": False,
            "pattern_flags": [], "error_code": _GUARD_ERROR_CODE,
        }
    try:
        return _guard_validate(task, result, **kwargs)
    except Exception as exc:
        _archon_exc_logger.error("[ResearchEngine] Quality-Gate fehlgeschlagen: %s", exc)
        return {
            "score": 0, "recommendation": "UNVERIFIED", "passed": False,
            "pattern_flags": [], "error_code": _GUARD_ERROR_CODE,
        }


# Import Informationsquellen-Strategie & Vertrauens-Registry
try:
    from backend.research_sources import (
        evaluate_triangulation_quality,
        format_citation,
        get_domain_reputation,
    )
except ImportError:
    def get_domain_reputation(d):  # type: ignore[misc]
        return {"name": "Web", "level": 2, "weight": 0.8, "badge_color": "sky"}
    def evaluate_triangulation_quality(sources):  # type: ignore[misc]
        unique = set(s.get("domain", "") for s in sources if s.get("domain") and not s.get("ai_generated"))
        if len(unique) >= 3:
            return {"verdict": "HOCH (>=3 unabhängige Domains)", "score": 9, "unique_domains": len(unique)}
        elif len(unique) == 2:
            return {"verdict": "MODERAT (2 unabhängige Domains)", "score": 6, "unique_domains": 2}
        return {"verdict": "GERING (Einzelquelle)", "score": 3, "unique_domains": len(unique)}
    def format_citation(name, url, d=None):  # type: ignore[misc]
        return f"[{name}]({url})"


PROVIDERS_CONFIG = {
    "duckduckgo": {
        "id": "duckduckgo",
        "name": "DuckDuckGo",
        "icon": "🦆",
        "type": "web",
        "requires_key": False,
        "description": "Kostenlose, datensparsame Websuche für aktuelle Ereignisse und Websites.",
        "default_enabled": True
    },
    "wikipedia": {
        "id": "wikipedia",
        "name": "Wikipedia",
        "icon": "📖",
        "type": "encyclopedia",
        "requires_key": False,
        "description": "Strukturierte Enzyklopädie-Artikel und Begriffserklärungen (DE/EN).",
        "default_enabled": True
    },
    "grokipedia": {
        "id": "grokipedia",
        "name": "Grokipedia",
        "icon": "\U0001F4D6",
        "type": "encyclopedia",
        "requires_key": False,
        "description": "KI-generierte Enzyklopaedie (xAI). Zusatzquelle, zaehlt nicht als unabhaengige Quelle in der Triangulation.",
        "default_enabled": True
    },
    "arxiv": {
        "id": "arxiv",
        "name": "ArXiv",
        "icon": "📄",
        "type": "academic",
        "requires_key": False,
        "description": "Wissenschaftliche Preprints, CS- und KI-Forschungsarbeiten.",
        "default_enabled": True
    },
    "searxng": {
        "id": "searxng",
        "name": "SearXNG",
        "icon": "🔍",
        "type": "meta",
        "requires_key": False,
        "description": "Datenschutz-konformer Meta-Search Aggregator (Google, Bing, Reddit, Wiki).",
        "default_enabled": False
    },
    "tavily": {
        "id": "tavily",
        "name": "Tavily AI",
        "icon": "⚡",
        "type": "agent_api",
        "requires_key": True,
        "description": "Für KI-Agenten optimierte Such-API mit präzisen Content-Snippets.",
        "default_enabled": False
    },
    "perplexity": {
        "id": "perplexity",
        "name": "Perplexity / OmniRoute",
        "icon": "🔮",
        "type": "llm_search",
        "requires_key": False,
        "description": "Zitierte Online-Synthese über OmniRoute Sonar / Online-Modelle.",
        "default_enabled": True
    }
}


def get_available_providers(settings: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    """Gibt alle Provider mit ihrem aktuellen Konfigurationsstatus zurück."""
    cfg = settings or {}
    research_cfg = cfg.get("research", {})
    tavily_key = research_cfg.get("tavily_api_key") or os.environ.get("TAVILY_API_KEY", "")
    searxng_url = research_cfg.get("searxng_url") or "http://localhost:8888"

    result = []
    for pid, p in PROVIDERS_CONFIG.items():
        item = dict(p)
        if pid == "tavily":
            item["is_configured"] = bool(tavily_key)
            item["api_key_set"] = bool(tavily_key)
        elif pid == "searxng":
            item["is_configured"] = True
            item["endpoint_url"] = searxng_url
        else:
            item["is_configured"] = True
        result.append(item)
    return result


def search_wikipedia(query: str, lang: str = "de", max_results: int = 3) -> List[Dict[str, Any]]:
    """Fragt die offizielle Wikipedia-API per Volltextsuche (action=query&list=search) ab."""
    results = []
    headers = {"User-Agent": "ArchonOS-ResearchLab/2.0 (mailto:admin@archon-os.internal)"}
    try:
        encoded_query = urllib.parse.quote(query)
        url = (
            f"https://{lang}.wikipedia.org/w/api.php"
            f"?action=query&list=search&srsearch={encoded_query}"
            f"&srlimit={max_results}&srnamespace=0&utf8=1&format=json"
        )
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=6) as response:
            data = json.loads(response.read().decode("utf-8"))
            hits = ((data.get("query") or {}).get("search") or []) if isinstance(data, dict) else []
            for hit in hits[:max_results]:
                if not isinstance(hit, dict):
                    continue
                title = str(hit.get("title") or "").strip()
                if not title:
                    continue
                link = f"https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"
                snippet = ""
                try:
                    sum_url = f"https://{lang}.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(title.replace(' ', '_'))}"
                    sreq = urllib.request.Request(sum_url, headers=headers)
                    with urllib.request.urlopen(sreq, timeout=4) as sresp:
                        sdata = json.loads(sresp.read().decode("utf-8"))
                        snippet = sdata.get("extract", "")
                except Exception as _exc:
                    _archon_exc_logger.debug("[research_engine] Ignorierte Ausnahme (Z.168): %s", _exc)
                if not snippet:
                    raw_snip = re.sub(r"<[^>]+>", "", str(hit.get("snippet") or "")).strip()
                    snippet = raw_snip or f"Wikipedia-Artikel: {title}"
                results.append({
                    "title": title,
                    "snippet": sanitize_injection_text(snippet[:500]),
                    "url": link,
                    "source": "Wikipedia",
                    "domain": f"{lang}.wikipedia.org",
                    "type": "encyclopedia"
                })
    except Exception as e:
        print(f"[ResearchEngine] Wikipedia Suche fehlgeschlagen: {e}")
    return results


def search_arxiv(query: str, max_results: int = 3) -> List[Dict[str, Any]]:
    """Fragt ArXiv nach wissenschaftlichen Papern und Preprints ab."""
    results = []
    try:
        encoded_query = urllib.parse.quote(query)
        url = f"http://export.arxiv.org/api/query?search_query=all:{encoded_query}&start=0&max_results={max_results}"
        req = urllib.request.Request(url, headers={"User-Agent": "ArchonOS-ResearchLab/1.0"})
        with urllib.request.urlopen(req, timeout=8) as response:
            xml_data = response.read().decode("utf-8")
            root = ET.fromstring(xml_data)
            # Atom Namespace
            ns = {"atom": "http://www.w3.org/2005/Atom"}
            for entry in root.findall("atom:entry", ns):
                title = entry.find("atom:title", ns)
                summary = entry.find("atom:summary", ns)
                id_elem = entry.find("atom:id", ns)
                published = entry.find("atom:published", ns)
                
                t_text = title.text.strip().replace("\n", " ") if title is not None and title.text else ""
                s_text = summary.text.strip().replace("\n", " ") if summary is not None and summary.text else ""
                url_text = id_elem.text.strip() if id_elem is not None and id_elem.text else ""
                pub_text = published.text[:10] if published is not None and published.text else ""

                if t_text and s_text:
                    clean_snippet = sanitize_injection_text(s_text[:400] + "...")
                    results.append({
                        "title": f"[Paper] {t_text}",
                        "snippet": clean_snippet,
                        "url": url_text,
                        "published": pub_text,
                        "source": "ArXiv",
                        "domain": "arxiv.org",
                        "type": "academic"
                    })
    except Exception as e:
        print(f"[ResearchEngine] ArXiv Suche fehlgeschlagen: {e}")
    return results


def _is_valid_http_url(url: Any) -> bool:
    """Prueft, ob eine Suchtreffer-Adresse eine vollstaendige http(s)-URL ist."""
    raw = str(url or "").strip()
    if not raw:
        return False
    parsed = urlparse(raw)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def _ddgs_class() -> Any:
    try:
        from ddgs import DDGS
        return DDGS
    except ImportError:
        from duckduckgo_search import DDGS as legacy_ddgs
        return legacy_ddgs


def search_duckduckgo(query: str, max_results: int = 5) -> List[Dict[str, Any]]:
    """Sucht via DuckDuckGo (unterstützt Bibliothek oder Instant-Answer Fallback)."""
    results = []
    # 1. Versuch: ddgs oder duckduckgo_search Modul
    try:
        DDGS = _ddgs_class()
        ddgs = DDGS()
        ddg_res = list(ddgs.text(query, max_results=max_results, backend="duckduckgo,mojeek"))
        for r in ddg_res:
            title = r.get("title", "")
            body = r.get("body", "")
            href = str(r.get("href") or "").strip()
            if _is_valid_http_url(href) and (title or body):
                domain = urlparse(href).netloc
                results.append({
                    "title": title,
                    "snippet": sanitize_injection_text(body),
                    "url": href,
                    "source": "DuckDuckGo",
                    "domain": domain,
                    "type": "web"
                })
        if results:
            return results
    except Exception as e:
        print(f"[ResearchEngine] DDGS Modul nicht verfügbar oder blockiert ({e}), nutze Fallback...")

    # 2. Fallback: DuckDuckGo Instant Answer API
    try:
        encoded = urllib.parse.quote(query)
        url = f"https://api.duckduckgo.com/?q={encoded}&format=json&no_html=1&skip_disambig=1"
        req = urllib.request.Request(url, headers={"User-Agent": "ArchonOS-ResearchLab/1.0"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            abstract = data.get("AbstractText", "")
            abstract_url = data.get("AbstractURL", "")
            heading = data.get("Heading", query)
            if abstract and _is_valid_http_url(abstract_url):
                results.append({
                    "title": heading,
                    "snippet": sanitize_injection_text(abstract),
                    "url": abstract_url,
                    "source": "DuckDuckGo",
                    "domain": urlparse(abstract_url).netloc,
                    "type": "web"
                })
            # Related Topics
            for topic in data.get("RelatedTopics", [])[:max_results]:
                if isinstance(topic, dict) and topic.get("Text") and _is_valid_http_url(topic.get("FirstURL")):
                    results.append({
                        "title": topic.get("Text")[:60] + "...",  # type: ignore[index]
                        "snippet": sanitize_injection_text(topic.get("Text")),  # type: ignore[arg-type]
                        "url": topic.get("FirstURL"),
                        "source": "DuckDuckGo",
                        "domain": urlparse(topic.get("FirstURL")).netloc,
                        "type": "web"
                    })
    except Exception as e:
        print(f"[ResearchEngine] DDG Instant-Answer Fallback fehlgeschlagen: {e}")

    return results


def search_searxng(query: str, searxng_url: str = "http://localhost:8888", max_results: int = 5) -> List[Dict[str, Any]]:
    """Fragt eine SearXNG Instanz SSRF-geschützt über den zentralen Client ab."""
    results: List[Dict[str, Any]] = []
    # D06/M10: die konfigurierbare URL ist die explizite Allowlist — kein
    # rohes urlopen, keine Redirect-Folge, keine Credentials in der URL.
    allowed = [str(searxng_url or "").rstrip("/")]
    try:
        from utils.egress_guard import check_target_url
        from utils.safe_http import safe_http_request

        check_target_url(str(searxng_url or ""), allowed=allowed)
        encoded = urllib.parse.quote(query)
        url = f"{str(searxng_url or '').rstrip('/')}/search?q={encoded}&format=json&language=de"
        status, _headers, body = safe_http_request(
            url,
            timeout=10.0,
            max_bytes=4 * 1024 * 1024,
            allowed=allowed,
            headers={"User-Agent": "ArchonOS-ResearchLab/1.0"},
        )
        if status < 200 or status >= 300:
            raise RuntimeError(f"SearXNG HTTP {status}")
        data = json.loads(body.decode("utf-8", errors="replace"))
        for r in data.get("results", [])[:max_results]:
            url_str = r.get("url", "")
            if url_str:
                results.append({
                    "title": r.get("title", ""),
                    "snippet": sanitize_injection_text(r.get("content", "")),
                    "url": url_str,
                    "source": f"SearXNG ({r.get('engine', 'meta')})",
                    "domain": urlparse(url_str).netloc,
                    "type": "meta"
                })
    except Exception as e:
        print(f"[ResearchEngine] SearXNG Suche nicht erreichbar ({searxng_url}): {e}")
    return results


def search_tavily(query: str, api_key: str, max_results: int = 5) -> List[Dict[str, Any]]:
    """Fragt die Tavily AI Search API ab."""
    if not api_key:
        return []
    results = []
    try:
        url = "https://api.tavily.com/search"
        payload = json.dumps({
            "api_key": api_key,
            "query": query,
            "search_depth": "advanced",
            "max_results": max_results,
            "include_domains": [],
            "exclude_domains": []
        }).encode("utf-8")
        req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json", "User-Agent": "ArchonOS/1.0"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            for r in data.get("results", []):
                url_str = r.get("url", "")
                results.append({
                    "title": r.get("title", ""),
                    "snippet": sanitize_injection_text(r.get("content", "")),
                    "url": url_str,
                    "source": "Tavily AI",
                    "domain": urlparse(url_str).netloc,
                    "type": "agent_api"
                })
    except Exception as e:
        print(f"[ResearchEngine] Tavily Suche fehlgeschlagen: {e}")
    return results


def search_grokipedia(query: str, max_results: int = 2) -> List[Dict[str, Any]]:
    """Grokipedia-Artikel (KI-generiert, xAI).

    robots.txt von grokipedia.com sperrt /api/, daher wird der Typeahead-Endpoint nicht genutzt.
    Artikel werden per Websuche (site:grokipedia.com) gefunden, die /page/-Seiten selbst sind erlaubt.
    Markiert mit ai_generated=True: zaehlt nicht als unabhaengige Quelle in der Triangulation.
    """
    results: List[Dict[str, Any]] = []
    try:
        DDGS = _ddgs_class()
        for r in DDGS().text(f"site:grokipedia.com {query}", max_results=max_results * 3, backend="duckduckgo,mojeek"):
            href = str(r.get("href") or "").strip()
            if not _is_valid_http_url(href) or "grokipedia.com/page/" not in href:
                continue
            title = r.get("title", "").replace(" - Grokipedia", "").replace(" \u2014 Grokipedia", "")
            results.append({
                "title": title,
                "snippet": sanitize_injection_text(r.get("body", "")),
                "url": href,
                "source": "Grokipedia",
                "domain": "grokipedia.com",
                "type": "encyclopedia",
                "ai_generated": True,
            })
            if len(results) >= max_results:
                break
    except Exception as e:
        print(f"[ResearchEngine] Grokipedia Suche fehlgeschlagen: {e}")
    return results


def query_omniroute_synthesis(
    query: str,
    sources: List[Dict[str, Any]],
    profile: str = "deep",
    adversarial: bool = True,
    omniroute_url: str = "http://omniroute:20128/v1",
    model: str = "omniroute/free-forever",
    agent_role: str = "Lead Research Analyst"
) -> Dict[str, Any]:
    """Generiert eine strukturierte Zusammenfassung und Thesenanalyse über OmniRoute."""
    sources_summary = "\n\n".join([
        f"Quelle [{i+1}] ({s['source']} - {s['domain']}):\nTitel: {s['title']}\nInhalt: {s['snippet']}\nURL: {s['url']}"
        for i, s in enumerate(sources[:8])
    ])

    system_prompt = (
        f"Du bist der Lead-Research-Agent '{agent_role}' für Archon OS. "
        "Erstelle aus den bereitgestellten Quellen ein sachliches, evidenzbasiertes Forschungs-Dossier. "
        "Arbeite nach dem Prinzip der Quellen-Triangulation: Behauptungen müssen durch Quellen gestützt sein. "
        "Formuliere präzise Thesen. "
        "Vermeide vage Floskeln und KI-Stereotypen. "
        "Antworte auf Deutsch im sauberen Markdown-Format."
    )

    user_prompt = f"""Forschungsfrage: {query}
Recherche-Profil: {profile}
Gegenargumente / Risikoprüfung erzwingen: {'Ja' if adversarial else 'Nein'}

GEFUNDENE QUELLEN:
{sources_summary}

Bitte strukturiere das Dossier exakt so:
### 1. Kernaussage (Executive Briefing)
Kurze Zusammenfassung der Faktenlage in 2-4 Sätzen.

### 2. Zentrale Thesen & Evidenz
- These 1 mit Beleg aus den Quellen
- These 2 mit Beleg aus den Quellen

### 3. Gegenpositionen & Risiken (Adversarial Check)
Welche Schwachstellen, Widersprüche oder offenen Fragen bleiben bestehen?

### 4. Fazit & Nächste Schritte
Handlungsempfehlung für Archon OS.
"""

    from backend.budget_guard import BudgetStop, paid_call

    target_ep = f"{omniroute_url.rstrip('/')}/chat/completions"
    try:
        payload = json.dumps({
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            "temperature": 0.3,
            "max_tokens": 1200
        }).encode("utf-8")

        _omni_key = os.environ.get("OMNIROUTE_API_KEY", "").strip()
        _headers = {"Content-Type": "application/json"}
        if _omni_key:
            _headers["Authorization"] = f"Bearer {_omni_key}"
        req = urllib.request.Request(
            target_ep,
            data=payload,
            headers=_headers,
        )
        with paid_call("research_engine", model=model, input_text=system_prompt + user_prompt,
                       max_output_tokens=1200) as call, urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            call.book_response(data)
            content = str(data["choices"][0]["message"]["content"] or "").strip()
            if not content:
                raise RuntimeError("EMPTY_SYNTHESIS_RESPONSE")
            # D05-H1: Proof direkt nach der HTTP-Response (Erfolgspfad).
            audit_dispatch_sync(
                agent_id="research_engine",
                provider="omniroute",
                model=model,
                target_endpoint=target_ep,
                http_status=200,
                completed=True,
                data_category="research_synthesis",
            )
            return {"synthesis": content, "model_used": model, "agent_role": agent_role}
    except BudgetStop:
        raise  # Kein Aufruf gestartet: der Router meldet das erreichte Budget.
    except AuditDispatchError:
        # D05-M1: Audit-Schreibfehler hart eskalieren — nie in einen
        # Ersatztext, der einen fehlgeschlagenen Nachweis verdeckt.
        raise
    except Exception as e:
        # D05-H1: HTTP-/Transportfehler oder leere Antwort → Block-Proof.
        audit_dispatch_sync(
            agent_id="research_engine",
            provider="omniroute",
            model=model,
            target_endpoint=target_ep,
            http_status=0,
            completed=False,
            data_category="research_synthesis",
            error_code="LLM_SYNTHESIS_ERROR",
            reason=str(e),
        )
        print(f"[ResearchEngine] OmniRoute LLM Synthese nicht erreichbar: {e}")
        # F10-1: keine Heuristik, kein Notfalltext, keine Quellenumeration als
        # Ersatz fuer eine echte Synthese. Eine leere/fehlgeschlagene
        # Provider-Antwort ist ein harter Fehler mit leerer Nutzlast.
        return {
            "status": "error",
            "error_code": _EMPTY_SYNTHESIS_CODE,
            "synthesis_error_code": _EMPTY_SYNTHESIS_CODE,
            "sufficient": False,
            "synthesis": "",
            "model_used": model,
            "agent_role": agent_role,
            "reason": f"OmniRoute-Synthese leer oder fehlgeschlagen: {e}",
        }


def run_research_mission(
    query: str,
    profile: str = "deep",
    engines: Optional[List[str]] = None,
    depth: int = 3,
    adversarial: bool = True,
    export_obsidian: bool = True,
    vault_path: str = os.environ.get("ARCHON_OBSIDIAN_DIR", "./obsidian_vault"),
    workspace_dir: str = "/app/agent_workspace",
    settings: Optional[Dict[str, Any]] = None,
    model: str = "omniroute/free-forever",
    agent_role: str = "Lead Research Analyst"
) -> Dict[str, Any]:
    """
    Führt den gesamten Research-Prozess aus:
    1. Multi-Engine Suche
    2. URL De-Duplizierung
    3. Injection- & Delimiter-Filterung
    4. Triangulation (Domain-Diversität)
    5. Synthese & Dossier-Generierung
    6. Speicherung in Workspace & Obsidian Vault
    """
    start_time = time.time()
    active_engines = engines or ["duckduckgo", "grokipedia", "wikipedia", "arxiv"]
    cfg = settings or {}
    tavily_key = cfg.get("research", {}).get("tavily_api_key") or os.environ.get("TAVILY_API_KEY", "")
    searxng_url = cfg.get("research", {}).get("searxng_url") or "http://localhost:8888"

    raw_sources: List[Dict[str, Any]] = []

    def searching(engine: str) -> None:
        research_progress.sources(raw_sources)
        research_progress.step("search", f"{engine} wird befragt")

    # 1. Parallel / Sequenziell Suchmaschinen abfragen
    if "wikipedia" in active_engines:
        searching("Wikipedia")
        wiki_res = search_wikipedia(query, lang="de", max_results=depth)
        if not wiki_res:
            wiki_res = search_wikipedia(query, lang="en", max_results=depth)
        raw_sources.extend(wiki_res)

    if "grokipedia" in active_engines:
        searching("Grokipedia")
        raw_sources.extend(search_grokipedia(query, max_results=2))

    if "arxiv" in active_engines:
        searching("ArXiv")
        arxiv_res = search_arxiv(query, max_results=depth)
        raw_sources.extend(arxiv_res)

    if "duckduckgo" in active_engines:
        searching("DuckDuckGo")
        ddg_res = search_duckduckgo(query, max_results=max(3, depth))
        raw_sources.extend(ddg_res)

    if "searxng" in active_engines:
        searching("SearXNG")
        searx_res = search_searxng(query, searxng_url=searxng_url, max_results=depth)
        raw_sources.extend(searx_res)

    if "tavily" in active_engines and tavily_key:
        searching("Tavily")
        tavily_res = search_tavily(query, api_key=tavily_key, max_results=depth)
        raw_sources.extend(tavily_res)

    # 2. De-Duplizierung und Sicherheits-Scan
    research_progress.sources(raw_sources)
    research_progress.step("search", f"{len(raw_sources)} Treffer")
    research_progress.step("check")
    seen_urls = set()
    cleaned_sources = []
    blocked_snippets = 0

    for s in raw_sources:
        u = s.get("url", "").strip()
        if not u or u in seen_urls:
            continue
        seen_urls.add(u)

        # Prompt-Injection Check auf den Textauszug
        text_to_scan = f"{s.get('title', '')} {s.get('snippet', '')}"
        sec_check = scan_prompt_injection(text_to_scan)
        if sec_check.get("is_safe") is False:
            blocked_snippets += 1
            continue  # Gefährliche oder ungeprüfte Snippets werden verworfen

        s["is_safe"] = bool(sec_check.get("is_safe", False))
        cleaned_sources.append(s)

    # 2b. Keine Evidenz: nicht aus dem Modellgedaechtnis antworten
    if not cleaned_sources:
        return {
            "status": "no_evidence",
            "query": query,
            "profile": profile,
            "engines": active_engines,
            "duration_seconds": round(time.time() - start_time, 2),
            "total_sources": 0,
            "unique_domains": 0,
            "blocked_snippets": blocked_snippets,
            "sources": [],
            "dossier_markdown": (
                f"# Research Dossier: {query}\n\n"
                "**Keine Quellen gefunden.** Es wurde bewusst keine Synthese aus dem Modellwissen erzeugt. "
                "Bitte Suchmaschinen pruefen (Drosselung?) oder die Frage anders formulieren.\n"
            ),
        }

    # 3. Triangulations-Score & Evidenz-Stufe berechnen
    unique_domains = set(s.get("domain", "") for s in cleaned_sources
                         if s.get("domain") and not s.get("ai_generated"))
    triang_eval = evaluate_triangulation_quality(cleaned_sources)
    triangulation_verdict = triang_eval.get("verdict", "GERING")
    triangulation_score = triang_eval.get("score", 4)

    # 4. Synthese erstellen mit gewähltem Modell & Agent
    research_progress.step("check", f"{len(cleaned_sources)} Quellen aus {len(unique_domains)} Domains")
    research_progress.step("write")
    synth_res = query_omniroute_synthesis(
        query=query,
        sources=cleaned_sources,
        profile=profile,
        adversarial=adversarial,
        model=model,
        agent_role=agent_role
    )
    synthesis_markdown = synth_res.get("synthesis", "")
    model_actual = synth_res.get("model_used", model)
    agent_actual = synth_res.get("agent_role", agent_role)

    # F10-1: HTTP 200 ohne Nutzlast ist KEIN evidenzbasiertes Dossier.
    # Der Router reicht die Exception unverändert als HTTP 502 weiter.
    if (
        synth_res.get("sufficient") is False
        or str(synth_res.get("status") or "") in ("error", "unverified")
        or synth_res.get("error_code") == _EMPTY_SYNTHESIS_CODE
        or not str(synthesis_markdown or "").strip()
    ):
        code = str(synth_res.get("error_code") or _EMPTY_SYNTHESIS_CODE)
        _archon_exc_logger.error("[ResearchEngine] Synthese abgebrochen: %s", code)
        raise HTTPException(
            status_code=502,
            detail={
                "status": "error",
                "error_code": code,
                "sufficient": False,
                "message": "Keine verifizierte Synthese — kein Dossier erstellt.",
            },
        )

    # Quality Gate Check auf das Synthese-Ergebnis
    val_gate = validate_ai_output(f"Recherche: {query}", synthesis_markdown, min_score=6)

    research_progress.step("save")
    return build_and_save_dossier(
        start_time=start_time, query=query, profile=profile, model=model,
        model_actual=model_actual, agent_actual=agent_actual, active_engines=active_engines,
        cleaned_sources=cleaned_sources, unique_domains=unique_domains,
        triangulation_verdict=triangulation_verdict, triangulation_score=triangulation_score,
        val_gate=val_gate, synthesis_markdown=synthesis_markdown, blocked_snippets=blocked_snippets,
        vault_path=vault_path, workspace_dir=workspace_dir, export_obsidian=export_obsidian,
    )


def build_and_save_dossier(
    start_time: float,
    query: str,
    profile: str,
    model: str,
    model_actual: str,
    agent_actual: str,
    active_engines: List[str],
    cleaned_sources: List[Dict[str, Any]],
    unique_domains: set,
    triangulation_verdict: str,
    triangulation_score: int,
    val_gate: Dict[str, Any],
    synthesis_markdown: str,
    blocked_snippets: int,
    vault_path: str,
    workspace_dir: str,
    export_obsidian: bool,
    extra_meta: str = "",
) -> Dict[str, Any]:
    """Setzt das Dossier zusammen, speichert es im Workspace (und optional im Obsidian Vault)."""
    duration = round(time.time() - start_time, 2)
    timestamp_str = datetime.now().strftime("%Y-%m-%d %H:%M")
    slug = re.sub(r"[^a-zA-Z0-9_\-]", "_", query[:40]).strip("_")
    filename = f"{datetime.now().strftime('%Y-%m-%d')}_{slug}.md"

    # N01-F01: ohne verifizierten Quality-Gate (z. B. Guard-Import fehlgeschlagen)
    # ist das Dossier UNVERIFIZIERT — kein `success`, keine Synthese aus dem
    # Modellgedaechtnis als Beleg ausgeben.
    security_ok = (
        not _SECURITY_GUARD_IMPORT_FAILED
        and bool(val_gate.get("passed")) if isinstance(val_gate, dict) else False
    )
    synthesis_for_dossier = (
        synthesis_markdown if security_ok
        else "> **UNVERIFIZIERT:** Keine Synthese uebernommen — Security-/Quality-Gate nicht bestanden.\n"
    )

    # 5. Markdown Dossier zusammensetzen
    dossier_content = f"""# Research Dossier: {query}

- **Datum & Uhrzeit:** {timestamp_str}
- **Lead-Agent:** {agent_actual}
- **Sprachmodell:** {model_actual}
- **Recherche-Profil:** {profile.upper()}
- **Dauer:** {duration}s
- **Eingesetzte Suchmaschinen:** {', '.join(active_engines)}
- **Gefundene Quellen:** {len(cleaned_sources)} (aus {len(unique_domains)} unterschiedlichen Domains)
- **Triangulation:** {triangulation_verdict} (Score: {triangulation_score}/10)
- **Quality-Gate Status:** {val_gate.get('recommendation', 'UNVERIFIED') if isinstance(val_gate, dict) else 'UNVERIFIED'} (Verlässlichkeit: {val_gate.get('score', 0) if isinstance(val_gate, dict) else 0}/10)
{extra_meta}
---

{synthesis_for_dossier}
---
| # | Quelle / Provider | Vertrauensstufe | Domain | Titel | URL |
|---|-------------------|-----------------|--------|-------|-----|
"""
    for i, s in enumerate(cleaned_sources):
        rep = get_domain_reputation(s.get('domain', ''))
        tier_label = f"{rep.get('name', 'Web')} (Lvl {rep.get('level', 2)})"
        dossier_content += f"| {i+1} | {s.get('source', '-')} | {tier_label} | `{s.get('domain', '-')}` | {s.get('title', '-')} | [{s.get('domain', 'Link')}]({s.get('url', '#')}) |\n"
    dossier_content += "\n\n*Erstellt durch Archon OS Research Lab (Säule 2: Kognition & Wissen)*\n"
    research_dir = os.path.join(workspace_dir, "research")
    os.makedirs(research_dir, exist_ok=True)
    local_path = os.path.join(research_dir, filename)
    with open(local_path, "w", encoding="utf-8") as f:
        f.write(dossier_content)
    obsidian_saved = False
    obsidian_target_path = ""
    if export_obsidian and vault_path and os.path.exists(vault_path):
        obsidian_research_dir = os.path.join(vault_path, "memories", "research")
        try:
            os.makedirs(obsidian_research_dir, exist_ok=True)
            obsidian_target_path = os.path.join(obsidian_research_dir, filename)
            with open(obsidian_target_path, "w", encoding="utf-8") as f:
                f.write(dossier_content)
            obsidian_saved = True
        except Exception as e:
            print(f"[ResearchEngine] Konnte nicht in Obsidian Vault schreiben: {e}")
    return {
        "status": "success" if security_ok else "unverified",
        "query": query,
        "profile": profile,
        "model": model_actual,
        "agent_role": agent_actual,
        "duration_seconds": duration,
        "triangulation_verdict": triangulation_verdict,
        "triangulation_score": triangulation_score,
        "unique_domains": len(unique_domains),
        "total_sources": len(cleaned_sources),
        "blocked_snippets": blocked_snippets,
        "quality_gate": val_gate,
        "filename": filename,
        "local_path": local_path,
        "obsidian_saved": obsidian_saved,
        "obsidian_path": obsidian_target_path,
        "dossier_markdown": dossier_content,
        "sources": cleaned_sources
    }
def list_research_history_report(workspace_dir: str = "/app/agent_workspace") -> Dict[str, Any]:
    """C7 (07-05): Dossiers PLUS uebersprungene/beschaedigte Dateien.

    Frueher verschluckte ``list_research_history`` jeden Lesefehler mit
    ``except Exception: continue`` — der Aufrufer sah eine unvollstaendige
    Liste als ``status=success``. Jetzt werden Fehler gesammelt und mit Grund
    zurueckgegeben, damit der Router ``status=degraded`` melden kann.
    """
    research_dir = os.path.join(workspace_dir, "research")
    if not os.path.exists(research_dir):
        return {"dossiers": [], "skipped": []}
    dossiers: List[Dict[str, Any]] = []
    skipped: List[Dict[str, str]] = []
    for fname in sorted(os.listdir(research_dir), reverse=True):
        if not fname.endswith(".md"):
            continue
        fpath = os.path.join(research_dir, fname)
        try:
            stat = os.stat(fpath)
            title = fname
            with open(fpath, "r", encoding="utf-8") as f:
                first_line = f.readline().strip()
                if first_line.startswith("# Research Dossier:"):
                    title = first_line.replace("# Research Dossier:", "").strip()
            dossiers.append({
                "filename": fname,
                "title": title,
                "size_bytes": stat.st_size,
                "modified": datetime.fromtimestamp(stat.st_mtime).strftime("%Y-%m-%d %H:%M")
            })
        except Exception as exc:
            reason = f"{type(exc).__name__}: {exc}"
            skipped.append({"file": fname, "reason": reason})
            _archon_exc_logger.warning(
                "[Research] Dossier '%s' nicht lesbar — uebersprungen: %s", fname, reason
            )
    return {"dossiers": dossiers, "skipped": skipped}


def list_research_history(workspace_dir: str = "/app/agent_workspace") -> List[Dict[str, Any]]:
    """Gibt eine Liste aller im Workspace archivierten Research Dossiers zurück.

    Rueckwaertskompatibel zur alten Signatur (reine Liste). Wer die
    uebersprungenen/beschaedigten Dateien sehen muss, nutzt
    :func:`list_research_history_report`.
    """
    return list_research_history_report(workspace_dir)["dossiers"]
