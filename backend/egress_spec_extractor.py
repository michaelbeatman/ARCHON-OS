"""M119 (Phase 1) — statischer Egress-Extraktor fuer Profile und DAG-Specs.

Leitet aus einem Agenten-Profil oder einer Workflow-DAG deterministisch die Ziel-Hosts ab.
Reine Vorschau: entscheidet/blockiert/schreibt nichts, importiert weder ``archon.*`` noch
``egress_firewall``; Userinfo wird immer verworfen.
"""
from __future__ import annotations

import ipaddress
import re
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import urlsplit

__all__ = ("normalize_host", "locate_urls", "redact_url", "is_local_host",
           "extract_egress_from_profile", "extract_egress_from_dag")

MAX_SOURCES_PER_HOST, _MAX_URL_SCAN_CHARS = 20, 20000
LOCAL_HOST_SUFFIXES = (".localhost", ".localdomain")
_MCP_REF_PREFIXES = ("mcp://", "mcp+http://", "mcp+https://")
# Zonengrenzen wie in der Firewall (backend/audit_log.py) — kopiert, damit dieses Modul
# ohne backend-Import eigenstaendig bleibt.
LOCAL_ON_PREM_HOSTS = frozenset("localhost 127.0.0.1 ::1 host.docker.internal ollama "
                                "ollama-embed vllm lmstudio local-llm".split())
INTERNAL_GATEWAY_HOSTS = frozenset(
    "omniroute hermes hermes-agent hermes-dashboard odysseus openclaw openclaw-docker".split())
LOCAL_PROVIDER_NAMES = frozenset("ollama local omniroute lmstudio lm-studio vllm "
                                 "llamacpp llama-cpp local-llm".split())
CLOUD_PROVIDER_HOSTS: Dict[str, str] = dict(  # bekannte Cloud-Provider -> API-Host
    entry.split("=", 1) for entry in """
    openai=api.openai.com anthropic=api.anthropic.com
    google=generativelanguage.googleapis.com gemini=generativelanguage.googleapis.com
    mistral=api.mistral.ai mistralai=api.mistral.ai groq=api.groq.com
    openrouter=openrouter.ai together=api.together.xyz fireworks=api.fireworks.ai
    deepseek=api.deepseek.com cohere=api.cohere.ai perplexity=api.perplexity.ai
    xai=api.x.ai moonshot=api.moonshot.ai qwen=dashscope.aliyuncs.com
    azure=openai.azure.com vertex=aiplatform.googleapis.com
    bedrock=bedrock-runtime.us-east-1.amazonaws.com
    """.split())

# Netzwerkfaehige Werkzeuge -> (Label, laeuft im Agenten-Kanal). Sie erzeugen eine Warnung,
# aber keinen Host — der konkrete Endpunkt steht nie in der Spezifikation.
TOOL_LABELS: Dict[str, Tuple[str, bool]] = {
    "web_search": ("Web-Suche", True), "browser": ("Browser-Automation", True),
    "computer_use": ("Computer-Use", True), "mcp": ("MCP-Client", True),
    "x_search": ("X-Suche", True), "firecrawl": ("Firecrawl-Crawler", False),
    "image_generate": ("Bildgenerierung (Cloud)", False)}

_URL_FIELDS = frozenset("url urls endpoint endpoints webhook webhook_url webhook_urls "
                        "callback_url target targets base_url api_url link links uri uri_list "
                        "host hosts remote_url".split())
_TOOL_REF_FIELDS = frozenset("mcp_servers mcp_endpoints tool_endpoints http_tools".split())
_TEXT_FIELDS, _NO_RECURSE_KEYS = (frozenset("prompt title expected_output description".split()),
                                  frozenset("inputs input params depends_on edges x y".split()))
_LLM_URL_FIELDS = ("base_url", "endpoint", "api_base", "api_url", "url", "llm_endpoint")

# https://user:pass@host/... — Host beginnt nach dem LETZTEN '@' vor Pfad/Query.
_USERINFO_URL_RE = re.compile(r"(?i)\b([a-z][a-z0-9+.\-]*://)([^/\s?#@]*@)+([^\s/?#'\"<>]+)")
_URL_RE = re.compile(r"(?i)\bhttps?://[^\s\t<>'\"`)\]},;]+")
_MCP_URL_RE = re.compile(r"(?i)\bmcp://[^\s\t<>'\"`)\]},;]+")


def normalize_host(url_or_host: str) -> Tuple[Optional[str], str]:
    """Zieladresse -> ``(host, issue)`` mit Port; Pfad/Query/Userinfo werden verworfen."""
    raw = (url_or_host or "").strip()
    if not raw:
        return None, "empty_url"
    try:
        parts = urlsplit(raw)
        if not parts.scheme:
            if parts.netloc or "@" in raw.split("/", 1)[0]:
                return None, "scheme_relative_url"
            parts = urlsplit("//" + raw.split("/", 1)[0].split("?", 1)[0].split("#", 1)[0])
        hostname, port = parts.hostname, parts.port
    except ValueError:
        return None, "invalid_url"
    host = (hostname or "").strip().lower().rstrip(".")
    host = host[1:-1] if host.startswith("[") and host.endswith("]") else host
    host = host.rsplit("@", 1)[1] if "@" in host else host  # Userinfo-Sicherheitsnetz.
    if not host:
        return None, "invalid_url"
    # IPv6 mit Port in Klammern halten, sonst ist der Host nicht mehr eindeutig.
    bracketed = f"[{host}]" if ":" in host else host
    return (f"{bracketed}:{port}" if port else bracketed), ""


def is_local_host(host: str) -> bool:
    """Loopback/On-Prem/interne Gateways — gleiche Grenze wie die Firewall-Zonen."""
    base = host.strip().lower().rstrip(".").strip("[]")
    label = base.split(":", 1)[0]  # ``localhost:8080`` / ``omniroute:9200``.
    if label in LOCAL_ON_PREM_HOSTS or label in INTERNAL_GATEWAY_HOSTS:
        return True
    if base.endswith(LOCAL_HOST_SUFFIXES):
        return True
    for probe in (base, base.split("]:", 1)[0].strip("[]"), label):
        try:
            ip = ipaddress.ip_address(probe)
        except ValueError:
            continue
        return ip.is_loopback or ip.is_private or ip.is_link_local
    return False


def locate_urls(text: str) -> List[str]:
    """URLs in freiem Text finden — ohne Userinfo, ohne Duplikate, in Textreihenfolge."""
    if not text:
        return []
    found = [f"{m.group(1)}{m.group(3)}" for m in _USERINFO_URL_RE.finditer(text)]
    stripped = _USERINFO_URL_RE.sub(" ", text[:_MAX_URL_SCAN_CHARS])
    found += [m.group(0) for m in _URL_RE.finditer(stripped)]
    found += [m.group(0) for m in _MCP_URL_RE.finditer(stripped)]
    return [c for c in dict.fromkeys(f.strip().rstrip(".") for f in found) if c]


def redact_url(value: str) -> str:
    """Anzeigbare URL: nur Schema, Host und Pfad — keine Userinfo, keine Query."""
    raw = (value or "").strip()
    host, _issue = normalize_host(raw)
    if "://" not in raw or host is None:
        return ""
    scheme = raw.split("://", 1)[0].strip().lower()
    return f"{'mcp' if scheme.startswith('mcp') else scheme}://{host}{urlsplit(raw).path}"


def _new_result(scope: str) -> Dict[str, Any]:
    return {"scope": scope, "hosts": [], "has_external_egress": False, "local_only": False,
            "external_host_count": 0, "local_host_count": 0, "node_count": 0, "warnings": [],
            "invalid_urls": [], "_buckets": {}}


def _add_url(result: Dict[str, Any], value: str, node_id: str, field: str) -> None:
    host, issue = normalize_host(value)
    if host is None:
        result["invalid_urls"].append({"node_id": node_id, "field": field, "issue": issue})
        return
    buckets: Dict[str, Dict[str, Any]] = result["_buckets"]
    if host not in buckets:
        buckets[host] = {"host": host, "is_local": is_local_host(host), "sources": [],
                         "source_count": 0}
        result["hosts"].append(buckets[host])
    bucket, sources = buckets[host], buckets[host]["sources"]
    bucket["source_count"] += 1
    source = {"node_id": node_id, "field": field, "url": redact_url(value)}
    if len(sources) < MAX_SOURCES_PER_HOST and source not in sources:
        sources.append(source)
    elif bucket["source_count"] == MAX_SOURCES_PER_HOST + 1:
        result["warnings"].append(f"Host '{host}': >{MAX_SOURCES_PER_HOST} Fundstellen — "
                                  "Quellenliste gekuerzt (Gesamtzahl in source_count).")


def _finalize(result: Dict[str, Any]) -> Dict[str, Any]:
    result.pop("_buckets", None)  # internes Dedupe-Bucket, nicht Teil der API.
    n = sum(1 for h in result["hosts"] if not h["is_local"])
    result.update({"has_external_egress": n > 0, "local_only": bool(result["hosts"]) and n == 0,
                   "external_host_count": n, "local_host_count": len(result["hosts"]) - n})
    return result


def _iter_urls(value: Any, depth: int = 0) -> List[str]:
    """Adressfaehige Strings aus einem Feldwert (str/list/dict) lesen."""
    if depth > 4:
        return []
    if isinstance(value, str):
        text = value.strip()
        return locate_urls(text) or ([text] if text else [])
    if isinstance(value, dict):
        value = [v for k, v in value.items()
                 if str(k).lower() in _URL_FIELDS or str(k).lower() in ("command", "args")]
    if not isinstance(value, (list, tuple)):
        return []
    return [u for item in value for u in _iter_urls(item, depth + 1)]


def _tool_info(tool: Any) -> Optional[Tuple[str, bool]]:
    return TOOL_LABELS.get(str((tool.get("name") if isinstance(tool, dict) else tool) or "")
                           .strip().lower())


def extract_egress_from_profile(profile: Dict[str, Any]) -> Dict[str, Any]:
    """Ziel-Hosts eines Agenten-Profils ableiten (Provider, URLs, Tools/MCP).

    Lokale Provider -> ``local_only``; Cloud-Provider -> bekannter API-Host (Annahme, mit
    Warnung). Explizite Endpunkt-Felder haben Vorrang.
    """
    result = _new_result("profile")
    if not isinstance(profile, dict):
        result["warnings"].append("Profil ist kein Objekt — nichts extrahiert.")
        return _finalize(result)
    agent_id = str(profile.get("id") or profile.get("name") or "unknown")
    provider = str(profile.get("provider") or "").strip().lower()
    model = str(profile.get("model") or "").strip()
    result.update({"agent_id": agent_id, "provider": provider, "model": model})
    for key in _LLM_URL_FIELDS + ("urls", "endpoints"):
        packed: Any = profile.get(key)
        many = isinstance(packed, list)
        items: List[Any] = packed if many else [packed]
        for idx, item in enumerate(items):
            if isinstance(item, str) and item.strip():
                _add_url(result, item, agent_id, f"{key}[{idx}]" if many else key)

    keys = [k for k in [provider, *re.split(r"[/:\s]+", model.lower())] if k]
    known = [CLOUD_PROVIDER_HOSTS[k] for k in keys if k in CLOUD_PROVIDER_HOSTS]
    local_named = any(k in LOCAL_PROVIDER_NAMES for k in keys)
    if any(profile.get(k) for k in _LLM_URL_FIELDS):
        result["provider_resolution"] = "explicit_url"
    elif known and not local_named:
        _add_url(result, known[0], agent_id, "provider")
        result["provider_resolution"] = "provider_default_host"
        result["warnings"].append(f"Profil '{agent_id}': kein Endpunkt-Feld — Cloud-Provider "
                                  f"'{provider or model}' auf '{known[0]}' abgebildet (Annahme).")
    elif not local_named and provider:
        result["provider_resolution"] = "unknown_provider"
        result["warnings"].append(f"Profil '{agent_id}': Provider '{provider}' ist unbekannt — "
                                  "Ziel-Host nicht ableitbar, bitte Endpunkt explizit setzen.")
    else:
        result["provider_resolution"] = "local_provider" if local_named else "no_provider"

    mcp_refs = profile.get("mcp_servers") or profile.get("mcp_endpoints") or []
    for ref in mcp_refs if isinstance(mcp_refs, list) else [mcp_refs]:
        if isinstance(ref, str) and ref.strip():
            _add_url(result, ref, agent_id, "mcp_servers")

    # Netzwerkfaehige Werkzeuge nennen nie einen Host -> Warnung statt Fundstelle.
    tools_value = profile.get("tools")
    tools: List[Any] = tools_value if isinstance(tools_value, list) else []
    hits = [i for i in (_tool_info(t) for t in tools) if i is not None]
    for info in hits:
        result["warnings"].append(f"Profil '{agent_id}': Werkzeug ({info[0]}) kann externe Ziele "
                                  "erreichen; Host nicht statisch ableitbar.")
    result["has_networked_tools"] = any(info[1] for info in hits)
    if result["has_networked_tools"] and result["has_external_egress"]:
        result["warnings"].append(
            f"Profil '{agent_id}': externer Modell-Endpunkt UND netzwerkfaehige Werkzeuge — "
            "die Egress-Flaeche umfasst mehr als den Modell-Host.")
    return _finalize(result)


def _scan_node(node: Dict[str, Any], node_id: str, result: Dict[str, Any],
               seen: Set[Tuple[str, str, str]]) -> None:
    def emit(field: str, value: Any) -> None:  # ``seen``: keine Doppelzaehlung je Fundstelle.
        for raw_url in _iter_urls(value):
            if (node_id, field, raw_url) not in seen:
                seen.add((node_id, field, raw_url))
                _add_url(result, raw_url, node_id, field)

    for key, value in node.items():
        low = str(key).lower()
        if low in _URL_FIELDS or low in _TOOL_REF_FIELDS:
            emit(str(key), value)
        elif low in _TEXT_FIELDS and isinstance(value, str) and "://" in value:
            emit(str(key), value)
        elif low == "allowed_tools" and isinstance(value, list):
            for name in (str(t).strip() for t in value):
                info = _tool_info(name)
                if name.lower().startswith(_MCP_REF_PREFIXES):
                    emit("allowed_tools", name)
                elif info:
                    result["warnings"].append(f"Node '{node_id}': Werkzeug '{name}' ({info[0]}) "
                                              "kann externe Ziele erreichen (Host unbekannt).")


def _walk(value: Any, node_id: str, result: Dict[str, Any],
          seen: Set[Tuple[str, str, str]], depth: int) -> None:
    """Verschachtelte Plugin-/Branch-Parameter eines Nodes durchsuchen."""
    if depth > 6:
        return
    if isinstance(value, dict):
        _scan_node(value, node_id, result, seen)
        value = [v for k, v in value.items() if str(k).lower() not in _NO_RECURSE_KEYS]
    if isinstance(value, list):
        for item in value:
            _walk(item, node_id, result, seen, depth + 1)


def extract_egress_from_dag(dag_def: Dict[str, Any]) -> Dict[str, Any]:
    """Ziel-Hosts einer Workflow-DAG ableiten — dedupliziert, je Host mit Fundstellen."""
    result = _new_result("dag")
    nodes = dag_def.get("nodes") if isinstance(dag_def, dict) else None
    if not isinstance(nodes, list) or not nodes:
        result["warnings"].append("DAG-Definition ist kein Objekt oder enthaelt keine Nodes — "
                                  "nichts zu extrahieren.")
        return _finalize(result)

    workflow_id = str(dag_def.get("id") or dag_def.get("workflow_id") or "workflow")
    seen: Set[Tuple[str, str, str]] = set()
    result["workflow_id"] = workflow_id
    for idx, node in enumerate(nodes):
        if not isinstance(node, dict):
            result["warnings"].append(f"Node {idx} ist kein Objekt — uebersprungen.")
            continue
        node_id = str(node.get("id") or "").strip() or f"node_{idx}"
        result["node_count"] += 1
        _scan_node(node, node_id, result, seen)
        _walk({k: v for k, v in node.items() if str(k).lower() not in _NO_RECURSE_KEYS},
              node_id, result, seen, 1)
    for key in ("url", "webhook_url", "endpoint", "provider_url", "base_url"):  # Workflow-Ebene.
        for raw_url in _iter_urls(dag_def.get(key)):
            _add_url(result, raw_url, workflow_id, key)
    if result["node_count"] and not result["hosts"]:
        result["warnings"].append("DAG deklariert keine erreichbaren Ziele — Egress kann nur ueber "
                                  "Node-Tools entstehen (nicht statisch ableitbar).")
    return _finalize(result)
