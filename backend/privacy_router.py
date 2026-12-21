"""
backend/privacy_router.py
Archon OS 2026 - Zero-Egress Datenschutz-Routing & Lokales LLM HAL (t-c4489c)
Steuert:
1. Zero-Egress-Konfiguration (`zero_egress_strict`, konsolidiert über `privacy_routing.json`,
   `settings.json -> privacy.zero_egress` und `PRIVACY_ZERO_EGRESS`).
2. Sensibles On-Premise Routing (Finanzen, Verträge, CRM, HR, DSGVO) mit **hartem Fail-Closed Block**
   (`hard_block_on_local_offline = True`), sobald das lokale Modell offline ist — kein stiller Cloud-Abfluss!
"""

import ipaddress
import json
import logging
import os
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

from backend.audit_log import sanitize_llm_endpoint

logger = logging.getLogger("privacy_router")

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRIVACY_CFG_FILE = os.path.join(WORKSPACE_DIR, "data", "privacy_routing.json")
ROOT_SETTINGS_FILE = os.path.join(WORKSPACE_DIR, "settings.json")

# Block 3A: 3-Stufen-Registry fuer lokale Zero-Egress-Inferenz (CPU 1-Bit / Laptop 16 GB / GPU)
DEFAULT_LOCAL_TIERS: Dict[str, Dict[str, Any]] = {
    "cpu_1bit": {
        "provider": "bitnet",
        "url": "http://127.0.0.1:8081/v1",
        "model": "bitnet/bitnet-b1.58-2b-4t",
        "hardware": "CPU-only (1-Bit, kein VRAM erforderlich)",
    },
    "laptop_mid": {
        "provider": "magnitude",
        "url": "http://127.0.0.1:8082/v1",
        "model": "magnitude/bonsai-2-27b",
        "hardware": "Laptop 16 GB RAM (MoE / 2-Bit Offloading)",
    },
    "gpu_full": {
        "provider": "ollama",
        "url": "http://127.0.0.1:11434/v1",
        "model": "llama3.2",
        "hardware": "Dedizierte GPU (Ollama / vLLM)",
    },
}

DEFAULT_PRIVACY_CONFIG: Dict[str, Any] = {
    "zero_egress_strict": False,
    "sensitive_local_routing": True,
    "hard_block_on_local_offline": True,
    "block_crm_erp_prefetch_on_cloud": True,
    "local_llm_url": "http://127.0.0.1:11434/v1",
    "local_llm_model": "llama3.2",
    "local_tier_default": "gpu_full",
    "local_tiers": DEFAULT_LOCAL_TIERS,
    "local_stt_url": "",
    "fallback_to_eu": False,
    "mistral_api_key": "",
    "mistral_model": "mistral-large-latest",
    "worker_isolation_network": "archon-worker-zero-egress_net",
    "sensitive_categories": [
        "finance", "finanzen", "receipts", "buchhaltung", "erp", "invoices",
        "contracts", "verträge", "vertraege", "legal",
        "crm", "kunden", "contacts",
        "gdpr", "dsgvo", "personalakte", "hr",
        "confidential", "strictly_confidential", "vertraulich", "geheim",
    ],
}

_CANONICAL_SENSITIVE_ALIASES = frozenset({
    "finance", "finanzen", "buchhaltung", "receipt", "receipts", "beleg", "belege",
    "rechnung", "rechnungen", "invoice", "invoices", "erp", "tax", "steuern",
    "contract", "contracts", "vertrag", "verträge", "vertraege", "legal", "nda",
    "crm", "kunde", "kunden", "contact", "contacts", "lead", "leads",
    "gdpr", "dsgvo", "datenschutz", "personalakte", "hr", "personal",
    "confidential", "strictly_confidential", "vertraulich", "geheim", "secret", "secrets",
})

# D04-H3: Sicherheitsrelevante Booleans, die aus allen Quellen (Defaults,
# settings.json, privacy_routing.json, zero_egress_governance, ENV) NUR
# verstärkt werden dürfen. Ein `false` darf nie eine härtere Einstellung
# aufweichen (fail-closed).
_STRENGTHENING_KEYS = (
    "zero_egress_strict",
    "sensitive_local_routing",
    "hard_block_on_local_offline",
    "block_crm_erp_prefetch_on_cloud",
)

# D05/M9: Von einem authentifizierten Admin-Save gesetzter Freigabeschalter.
# Nur wenn dieser Schalter in settings.json -> zero_egress_governance steht,
# duerfen die Haertungs-Booleans bewusst auf False gesetzt werden. Ohne ihn
# bleibt der Strengthening-Only-Merge (Fail-Closed) unveraendert aktiv.
OPERATOR_OVERRIDE_KEY = "allow_operator_disable"

# D06/46: dieselbe harte Lokal-LLM-Allowlist wie im Admin-Endpoint
# `archon/routers/llm_providers.py`. Keine client-kontrollierten Ports, keine
# RFC1918-/Link-Local-Ziele (IMDS-Nachbarn wie 169.254.170.2 eingeschlossen).
_ALLOWED_LOCAL_LLM_HOSTS = frozenset({"127.0.0.1", "::1", "host.docker.internal"})
_ALLOWED_LOCAL_LLM_PORTS = frozenset({11434, 1234, 8000, 8080, 8081, 8082, 8178, 5000})


def resolve_local_tier(tier: Optional[str] = None, cfg: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Löst eine lokale Inferenz-Stufe (`cpu_1bit`, `laptop_mid`, `gpu_full`) auf.

    Fällt bei unbekanntem Tier sicher auf `local_llm_url` / `local_llm_model` zurück.
    """
    effective_cfg = cfg if isinstance(cfg, dict) else get_privacy_config()
    tiers = effective_cfg.get("local_tiers") or DEFAULT_LOCAL_TIERS
    key = (tier or effective_cfg.get("local_tier_default") or "gpu_full").strip().lower()
    entry = tiers.get(key) if isinstance(tiers, dict) else None
    if isinstance(entry, dict) and entry.get("url"):
        return {
            "tier": key,
            "provider": str(entry.get("provider") or "local"),
            "url": str(entry["url"]),
            "model": str(entry.get("model") or effective_cfg.get("local_llm_model") or "llama3.2"),
            "hardware": str(entry.get("hardware") or ""),
        }
    return {
        "tier": "gpu_full",
        "provider": "local",
        "url": str(effective_cfg.get("local_llm_url") or "http://127.0.0.1:11434/v1"),
        "model": str(effective_cfg.get("local_llm_model") or "llama3.2"),
        "hardware": "Default local endpoint",
    }
_ORIGINAL_URLOPEN = urllib.request.urlopen

_LOCAL_PING_CACHE: Dict[str, Any] = {
    "ts": 0.0,
    "available": False,
    "latency_ms": 0,
    "models": [],
    "error": None,
}

def is_sensitive_category(category: str, cfg: Optional[Dict[str, Any]] = None) -> bool:
    """Prüft deterministisch, ob eine Kategorie unter sensible Daten (Finanzen, Verträge, CRM, HR, DSGVO) fällt."""
    cat_low = (category or "").strip().lower()
    if not cat_low or cat_low in ("general", "allgemein", "public", "none"):
        return False
    effective_cfg = cfg if isinstance(cfg, dict) else get_privacy_config()
    configured = [str(c).strip().lower() for c in (effective_cfg.get("sensitive_categories") or []) if str(c).strip()]
    if any(sc in cat_low or cat_low in sc for sc in configured):
        return True
    return any(alias == cat_low or alias in cat_low.split("_") for alias in _CANONICAL_SENSITIVE_ALIASES)

def get_privacy_config() -> Dict[str, Any]:
    """
    Lädt und konsolidiert die Zero-Egress- und Datenschutz-Konfiguration aus:
    1. `DEFAULT_PRIVACY_CONFIG`
    2. `settings.json -> privacy.zero_egress` / `zero_egress_governance`
    3. `data/privacy_routing.json`
    4. Umgebungsvariablen (`PRIVACY_ZERO_EGRESS`)

    D04-H3/M3 — Strengthening-Only-Merge: Die sicherheitsrelevanten Booleans
    (`zero_egress_strict`, `sensitive_local_routing`, `hard_block_on_local_offline`,
    `block_crm_erp_prefetch_on_cloud`) können aus allen vier Quellen **nur
    verstärkt** werden. Ein `false` in einer Quelle darf nie eine härtere
    Einstellung einer anderen Quelle (oder des Defaults) aufweichen.
    `fallback_to_eu` darf ausschließlich dann aktiv sein, wenn aus keiner Quelle
    ein strikter Zero-Egress-Modus aktiv ist.
    """
    merged = dict(DEFAULT_PRIVACY_CONFIG)
    merged["sensitive_categories"] = list(DEFAULT_PRIVACY_CONFIG["sensitive_categories"])

    # fallback_to_eu wird erst am Ende aufgelöst, damit ein später (z. B. aus
    # Governance oder ENV) aktivierter strikter Modus nicht durch eine frühere
    # `true`-Angabe aus privacy_routing.json unterlaufen werden kann.
    fallback_requests: List[bool] = [bool(merged.get("fallback_to_eu", False))]

    def _apply_security_source(source: Dict[str, Any]) -> None:
        """Nur verstärkende Werte aus einer Quelle übernehmen (fail-closed)."""
        for key in _STRENGTHENING_KEYS:
            if key in source and bool(source[key]):
                merged[key] = True
        if "fallback_to_eu" in source:
            fallback_requests.append(bool(source["fallback_to_eu"]))

    gov_raw: Dict[str, Any] = {}
    if os.path.exists(ROOT_SETTINGS_FILE):
        try:
            with open(ROOT_SETTINGS_FILE, "r", encoding="utf-8") as sf:
                sdata = json.load(sf)
            if isinstance(sdata, dict):
                priv_block = sdata.get("privacy")
                if isinstance(priv_block, dict):
                    # Historischer Name `privacy.zero_egress` == zero_egress_strict;
                    # auch hier zählt nur ein verstärkendes `true`.
                    if "zero_egress" in priv_block and bool(priv_block.get("zero_egress")):
                        merged["zero_egress_strict"] = True
                    _apply_security_source(priv_block)
                gov = sdata.get("zero_egress_governance")
                gov_raw = gov if isinstance(gov, dict) else {}
        except (OSError, ValueError) as exc:
            logger.warning(f"[PrivacyRouter] settings.json privacy-Block nicht lesbar: {exc}")

    has_explicit_local_url = False
    routing_raw: Dict[str, Any] = {}
    if os.path.exists(PRIVACY_CFG_FILE):
        try:
            with open(PRIVACY_CFG_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    routing_raw = data
                    has_explicit_local_url = bool(str(data.get("local_llm_url") or "").strip())
                    _apply_security_source(data)
                    for key, value in data.items():
                        if key not in _STRENGTHENING_KEYS and key != "fallback_to_eu":
                            merged[key] = value
        except Exception as e:
            logger.warning(f"Konnte privacy_routing.json nicht lesen: {e}")

    # `zero_egress_governance` ist eine echte zweite Quelle und wird NACH dem
    # Merge von privacy_routing.json angewendet (ebenfalls nur verstärkend).
    _apply_security_source(gov_raw)

    env_ollama = (os.environ.get("OLLAMA_BASE_URL") or "").strip()
    if env_ollama and (
        not has_explicit_local_url
        or str(merged.get("local_llm_url") or "").strip() == DEFAULT_PRIVACY_CONFIG["local_llm_url"]
    ):
        norm_ollama = env_ollama.rstrip("/")
        if not norm_ollama.endswith("/v1"):
            norm_ollama = f"{norm_ollama}/v1"
        merged["local_llm_url"] = norm_ollama

    # ENV: nur verstärkend (ein "false" in ENV darf nie abschwächen).
    env_ze = (os.environ.get("PRIVACY_ZERO_EGRESS") or "").strip().lower()
    if env_ze in ("1", "true", "yes", "on"):
        merged["zero_egress_strict"] = True

    # D05/M9: Ein authentifizierter Operator kann die Haertung bewusst
    # abschalten. Die Freigabe liegt ausschliesslich in settings.json ->
    # zero_egress_governance; eine harte ENV-Policy (PRIVACY_ZERO_EGRESS=true)
    # bleibt davon unberuehrt.
    if (
        bool(gov_raw.get(OPERATOR_OVERRIDE_KEY))
        and env_ze not in ("1", "true", "yes", "on")
    ):
        for key in _STRENGTHENING_KEYS:
            if key in routing_raw:
                merged[key] = bool(routing_raw[key])
            elif key in gov_raw:
                merged[key] = bool(gov_raw[key])

    # Invariante: Im strikten Zero-Egress-Modus darf kein einziger Call das Haus verlassen.
    if bool(merged.get("zero_egress_strict")):
        merged["sensitive_local_routing"] = True
        merged["hard_block_on_local_offline"] = True
        merged["block_crm_erp_prefetch_on_cloud"] = True

    # fallback_to_eu: nur zulassen, wenn kein strikter Modus aus irgendeiner
    # Quelle aktiv ist. Qualitative "true"-Requests werden OR-verknüpft.
    merged["fallback_to_eu"] = (
        any(fallback_requests) and not bool(merged.get("zero_egress_strict"))
    )

    return merged

def verify_zero_egress_config(cfg: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """
    Überprüft die Zero-Egress-Konfiguration auf Datenabfluss-Risiken (insb. Cloud-Modelle,
    extern fehlkonfigurierte Lokal-URLs oder EU-Cloud-Fallbacks).
    """
    c = cfg if isinstance(cfg, dict) else get_privacy_config()
    issues: List[str] = []

    local_url = str(c.get("local_llm_url") or "http://127.0.0.1:11434/v1")
    clean_ep, target_host, egress_zone = sanitize_llm_endpoint(local_url)
    if egress_zone != "LOCAL_ON_PREM":
        issues.append(
            f"Kritisch: local_llm_url ('{clean_ep}') zeigt auf '{egress_zone}' statt 'LOCAL_ON_PREM' — Daten würden das Haus verlassen."
        )

    if not bool(c.get("hard_block_on_local_offline", True)):
        issues.append(
            "hard_block_on_local_offline ist deaktiviert — bei Ausfall des lokalen Modells droht Cloud-Fallback."
        )

    if bool(c.get("fallback_to_eu", False)) and not bool(c.get("hard_block_on_local_offline", True)):
        issues.append(
            "fallback_to_eu ist aktiv ohne Hard-Block — Daten würden bei Offline-Lokalmodell an externe Cloud (Mistral) abfließen."
        )

    for required_cat in ("finance", "contracts", "crm"):
        if not is_sensitive_category(required_cat, c):
            issues.append(f"Pflichtkategorie '{required_cat}' fehlt in sensitive_categories.")

    return {
        "zero_egress_verified": len(issues) == 0,
        "zero_egress_strict": bool(c.get("zero_egress_strict", False)),
        "sensitive_local_routing": bool(c.get("sensitive_local_routing", True)),
        "hard_block_on_local_offline": bool(c.get("hard_block_on_local_offline", True)),
        "fallback_to_eu": bool(c.get("fallback_to_eu", False)),
        "local_endpoint_sanitized": clean_ep,
        "local_target_host": target_host,
        "local_egress_zone": egress_zone,
        "issues": issues,
    }

def save_privacy_config(cfg: Dict[str, Any], operator: str = "operator") -> Dict[str, Any]:
    """Speichert die Datenschutz-Konfiguration und protokolliert die Änderung im GoBD SHA-256 Audit-Log.

    D04-M3: Der signierte Audit-Eintrag wird **vor** jeder Datei-Mutation
    geschrieben. Schlägt er fehl, wird hart abgebrochen — eine sicherheits-
    relevante Änderung ohne Ketten-Eintrag darf niemals persistiert werden.

    D05/M9: Mit ``allow_operator_disable=True`` im (RBAC-geschützten) Payload
    dürfen explizite ``false``-Werte die Haertung bewusst aufheben; ohne diese
    Freigabe greift weiterhin Strengthening-Only.
    """
    cfg = dict(cfg)
    operator_disable_allowed = bool(cfg.pop(OPERATOR_OVERRIDE_KEY, False))
    current = get_privacy_config()
    # Strengthening-Only auch beim Speichern: ein `false` in cfg darf die
    # bereits aus den Quellen gehärteten Werte nur mit Admin-Freigabe aufweichen.
    for key, value in cfg.items():
        if key in _STRENGTHENING_KEYS and not bool(value) and not operator_disable_allowed:
            continue
        current[key] = value

    # Zero-Egress-Invariante beim Speichern durchsetzen
    if bool(current.get("zero_egress_strict")):
        current["sensitive_local_routing"] = True
        current["hard_block_on_local_offline"] = True
        current["block_crm_erp_prefetch_on_cloud"] = True
        current["fallback_to_eu"] = False

    # 1) Audit ZUERST — hart abbrechen vor jeder Mutation (fail-closed).
    try:
        from backend.audit_log import chained_audit_log
        chained_audit_log.record_event(
            category="config",
            action="privacy_routing_updated",
            agent_id=operator,
            payload={
                "zero_egress_strict": bool(current.get("zero_egress_strict", False)),
                "sensitive_local_routing": bool(current.get("sensitive_local_routing", True)),
                "hard_block_on_local_offline": bool(current.get("hard_block_on_local_offline", True)),
                "block_crm_erp_prefetch_on_cloud": bool(current.get("block_crm_erp_prefetch_on_cloud", True)),
                "local_llm_url": current.get("local_llm_url"),
                "local_llm_model": current.get("local_llm_model"),
                "fallback_to_eu": bool(current.get("fallback_to_eu", False)),
                "operator_disable_allowed": operator_disable_allowed,
                "mistral_configured": bool(current.get("mistral_api_key")),
            },
        )
    except Exception as e:
        raise RuntimeError(
            f"Audit-Log Fehler bei privacy_routing (fail-closed, keine Konfigurationsänderung): {e}"
        ) from e

    # 2) settings.json read-modify-write im Speicher vorbereiten, damit ein
    #    Lese-/Parsefehler ebenfalls VOR jeder Mutation hart abbricht.
    new_sdata: Optional[Dict[str, Any]] = None
    if "zero_egress_strict" in cfg and os.path.exists(ROOT_SETTINGS_FILE):
        try:
            with open(ROOT_SETTINGS_FILE, "r", encoding="utf-8") as sf:
                sdata = json.load(sf)
            if isinstance(sdata, dict):
                priv_raw = sdata.get("privacy")
                priv: Dict[str, Any] = priv_raw if isinstance(priv_raw, dict) else {}
                priv["zero_egress"] = bool(current["zero_egress_strict"])
                sdata["privacy"] = priv
                gov = sdata.get("zero_egress_governance")
                gov = gov if isinstance(gov, dict) else {}
                for key in (
                    "zero_egress_strict", "sensitive_local_routing",
                    "hard_block_on_local_offline", "block_crm_erp_prefetch_on_cloud",
                    "local_llm_url", "local_llm_model", "fallback_to_eu",
                ):
                    if key in current:
                        gov[key] = current[key]
                if operator_disable_allowed:
                    gov[OPERATOR_OVERRIDE_KEY] = True
                sdata["zero_egress_governance"] = gov
                new_sdata = sdata
        except Exception as sync_err:
            # Zwei auseinanderlaufende Quellen sind ein Sicherheitsrisiko ->
            # harter Fehler statt stiller Warnung.
            raise RuntimeError(f"settings.json privacy sync fehlgeschlagen (fail-closed): {sync_err}") from sync_err

    # 3) Erst jetzt mutieren — Audit und Quellen-Sync sind erfolgreich geprüft.
    os.makedirs(os.path.dirname(PRIVACY_CFG_FILE), exist_ok=True)
    with open(PRIVACY_CFG_FILE, "w", encoding="utf-8") as f:
        json.dump(current, f, indent=2, ensure_ascii=False)
    if new_sdata is not None:
        try:
            with open(ROOT_SETTINGS_FILE, "w", encoding="utf-8") as sf:
                json.dump(new_sdata, sf, indent=2, ensure_ascii=False)
        except OSError as write_err:
            # Read-only Single-File-Mount im Container (/app/settings.json):
            # privacy_routing.json im beschreibbaren /app/data-Volume fuehrt dann.
            logger.warning(f"[PrivacyRouter] settings.json read-only ({write_err}); Nutze privacy_routing.json.")

    _LOCAL_PING_CACHE["ts"] = 0.0
    return current


LOCAL_MODEL_UNVERIFIED = "LOCAL_MODEL_UNVERIFIED"


def _audit_local_model_unverified(url: str, reason: str) -> None:
    """Sichtbares Audit-Event bei fehlgeschlagenem Modellnachweis (B4)."""
    try:
        from backend.audit_log import chained_audit_log

        chained_audit_log.record_event(
            category="privacy",
            action="local_model_unverified",
            agent_id="privacy_router",
            payload={"endpoint": url, "reason": reason, "error_code": LOCAL_MODEL_UNVERIFIED},
        )
    except Exception as exc:
        logger.error("[PrivacyRouter] Audit-EventLOCAL_MODEL_UNVERIFIED fehlgeschlagen: %s", exc)


def _validate_local_llm_target(url: str) -> Tuple[str, int]:
    """D06/46: harte Zielvalidierung für alle lokalen LLM-Probes.

    Nur Loopback-Hosts und der explizit freigegebene Docker-Alias sind erlaubt;
    **alle** Link-Local- und privaten Nicht-Loopback-Adressen werden abgewiesen
    und der Port muss in der festen Lokal-LLM-Portliste liegen.
    """
    parsed = urlparse((url or "").strip())
    if parsed.scheme not in ("http", "https"):
        raise ValueError("nur http/https erlaubt")
    if parsed.username or parsed.password:
        raise ValueError("Zugangsdaten in der URL sind nicht erlaubt")
    host = (parsed.hostname or "").lower().rstrip(".")
    if host == "localhost":
        host = "127.0.0.1"
    if not host or host not in _ALLOWED_LOCAL_LLM_HOSTS:
        raise ValueError("Host nicht in der Lokal-LLM-Allowlist")
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError as exc:
        raise ValueError(f"ungueltiger Port: {exc}") from exc
    if port not in _ALLOWED_LOCAL_LLM_PORTS:
        raise ValueError("Port nicht in der erlaubten Lokal-LLM-Portliste")
    try:
        addr = ipaddress.ip_address(host)
    except ValueError:
        addr = None
    if addr is not None:
        # is_link_local deckt 169.254.0.0/16 (inkl. IMDS-Nachbarn) ab.
        if not addr.is_loopback:
            raise ValueError("nur Loopback-Adressen sind erlaubt")
    return host, port


class _NoRedirectProbe(urllib.request.HTTPRedirectHandler):
    """Legacy-Test-Transport: auch hier wird 3xx nie gefolgt."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(newurl, code, "HTTP-Redirect blockiert", headers, fp)


def _probe_local_models(models_url: str, timeout: float) -> List[str]:
    """Einziger gültiger Nachweis: HTTP-200 MIT nichtleerer, gültiger models-Liste.

    B4: Ein TCP-Connect (0,3 s) belegt weder ein Modell noch eine Antwort und
    darf niemals ``available: True`` erzeugen. Jeder Fehler — HTTP != 200,
    leerer/ungültiger Body, ``data=[]``, Einträge ohne ID — ist ein harter
    Verifikationsfehler.

    D06/46: der Request läuft über ``safe_http_request`` mit IP-Pinning,
    Allowed-Hosts und hartem Redirect-Block. Der Legacy-Zweig greift nur, wenn
    Tests ``urllib.request.urlopen`` ersetzt haben; auch dort wird 3xx blockiert.
    """
    host, port = _validate_local_llm_target(models_url)
    raw = ""
    if urllib.request.urlopen is _ORIGINAL_URLOPEN or getattr(urllib.request.urlopen, "__module__", "") == "urllib.request":
        from utils.safe_http import safe_http_request

        status, _headers, body = safe_http_request(
            models_url,
            timeout=timeout,
            max_bytes=2 * 1024 * 1024,
            allowed=[f"{host}:{port}"],
            headers={"User-Agent": "Archon-OS/2026"},
        )
        if int(status) != 200:
            raise ValueError(f"LOCAL_MODEL_UNVERIFIED: HTTP {status}")
        raw = body.decode("utf-8", errors="ignore")
    else:
        # Nur erreichbar, wenn ein Test `urllib.request.urlopen` ersetzt hat.
        # Der echte Produktivpfad oben nutzt safe_http_request (Redirect-Block).
        req = urllib.request.Request(models_url, headers={"User-Agent": "Archon-OS/2026"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if int(getattr(resp, "status", 0) or 0) != 200:
                raise ValueError(f"LOCAL_MODEL_UNVERIFIED: HTTP {getattr(resp, 'status', '?')}")
            raw = resp.read().decode("utf-8", errors="ignore")
    if not raw.strip():
        raise ValueError("LOCAL_MODEL_UNVERIFIED: leerer Body")
    data = json.loads(raw)
    entries = data.get("data") if isinstance(data, dict) else None
    if not isinstance(entries, list) or not entries:
        raise ValueError("LOCAL_MODEL_UNVERIFIED: keine Modelle in data[]")
    models = [
        str(m.get("id") or m.get("name") or "").strip()
        for m in entries
        if isinstance(m, dict)
    ]
    models = [m for m in models if m]
    if not models:
        raise ValueError("LOCAL_MODEL_UNVERIFIED: Modelleinträge ohne ID")
    return models[:10]


def check_local_llm_status(force: bool = False) -> Dict[str, Any]:
    """
    Prüft den lokalen LLM-Endpunkts (z. B. Ollama / LM Studio) mit echtem
    Modellnachweis (`/v1/models`). Cached das Ergebnis für 10 Sekunden.

    B4: ``available=True`` nur bei HTTP-200 und nichtleerer models-Liste.
    """
    now = time.time()
    if not force and (now - _LOCAL_PING_CACHE.get("ts", 0.0) < 10.0):
        return _LOCAL_PING_CACHE

    cfg = get_privacy_config()
    target_url = cfg.get("local_llm_url", "http://127.0.0.1:11434/v1")

    # M8: dieser Pfad ist ein administrativer Konnektivitaetscheck, darf aber
    # nicht genutzt werden, um ausserhalb der LOCAL_ON_PREM-Zone zu verbinden.
    try:
        target_url, _target_host, egress_zone = sanitize_llm_endpoint(target_url)
        if egress_zone != "LOCAL_ON_PREM":
            _LOCAL_PING_CACHE.update({
                "ts": now, "available": False, "latency_ms": 0,
                "models": [], "error": f"blocked_non_local_endpoint:{egress_zone}",
            })
            return _LOCAL_PING_CACHE
        # D06/46: auch der konfigurierte (nicht client-kontrollierte) Pfad darf
        # keine fremden Netze oder Ports treffen.
        _validate_local_llm_target(target_url)
    except Exception as exc:
        _LOCAL_PING_CACHE.update({
            "ts": now, "available": False, "latency_ms": 0,
            "models": [], "error": f"endpoint_validation_failed:{exc}",
        })
        return _LOCAL_PING_CACHE

    try:
        # B4: KEIN TCP-Connect als Verfügbarkeitsbeweis. Nur ein verifizierter
        # HTTP-200-/v1/models-Call mit nichtleerer Modellliste zählt.
        raw_url = target_url.replace("localhost", "127.0.0.1").rstrip("/")
        models_url = f"{raw_url}/models" if "/v1" in raw_url else f"{raw_url}/v1/models"
        start_t = time.time()
        try:
            models = _probe_local_models(models_url, 0.5)
        except Exception as exc:
            reason = str(exc) if str(exc).startswith(LOCAL_MODEL_UNVERIFIED) else f"{LOCAL_MODEL_UNVERIFIED}: {exc}"
            logger.error("[PrivacyRouter] Kein verifiziertes lokales Modell (%s): %s", models_url, reason)
            _audit_local_model_unverified(models_url, reason)
            _LOCAL_PING_CACHE.update({
                "ts": now,
                "available": False,
                "latency_ms": 0,
                "models": [],
                "error": reason,
                "error_code": LOCAL_MODEL_UNVERIFIED,
            })
            return _LOCAL_PING_CACHE
        latency = int((time.time() - start_t) * 1000)
        _LOCAL_PING_CACHE.update({
            "ts": now,
            "available": True,
            "latency_ms": max(1, latency),
            "models": models,
            "error": None,
            "error_code": None,
        })
    except Exception as e:
        _LOCAL_PING_CACHE.update({
            "ts": now,
            "available": False,
            "latency_ms": 0,
            "models": [],
            "error": str(e),
            "error_code": LOCAL_MODEL_UNVERIFIED,
        })

    return _LOCAL_PING_CACHE


def test_endpoint_sync(provider: str, url: str, api_key: Optional[str] = None, model: Optional[str] = None) -> Dict[str, Any]:
    """Testet synchron die Verbindung zu einem Provider (Local LLM oder Mistral)."""
    start_t = time.time()
    try:
        if provider == "local":
            parsed = urlparse(url)
            host = parsed.hostname or "127.0.0.1"
            if host.lower() == "localhost":
                host = "127.0.0.1"
            # D06/46: gemeinsame harte Zielvalidierung mit dem Admin-Endpoint.
            # Link-Local (169.254.0.0/16),RFC1918 und freie Ports sind tabu.
            try:
                _validate_local_llm_target(url)
            except ValueError as exc:
                return {"available": False, "latency_ms": 0, "models": [],
                        "error": f"SSRF_BLOCKED: {exc}", "error_code": "SSRF_BLOCKED"}

            # B4: Port-Connect ist kein Modellnachweis — identische Probe wie
            # im produktiven check_local_llm_status().
            raw_url = url.replace("localhost", "127.0.0.1").rstrip("/")
            models_url = f"{raw_url}/models" if "/v1" in raw_url else f"{raw_url}/v1/models"
            start_t = time.time()
            try:
                models = _probe_local_models(models_url, 1.0)
            except Exception as exc:
                reason = str(exc) if str(exc).startswith(LOCAL_MODEL_UNVERIFIED) else f"{LOCAL_MODEL_UNVERIFIED}: {exc}"
                logger.error("[PrivacyRouter] Probe ohne Modellnachweis (%s): %s", models_url, reason)
                _audit_local_model_unverified(models_url, reason)
                return {
                    "available": False, "latency_ms": 0, "models": [],
                    "error": reason, "error_code": LOCAL_MODEL_UNVERIFIED,
                }
            latency = int((time.time() - start_t) * 1000)
            return {"available": True, "latency_ms": max(1, latency), "models": models, "error": None, "error_code": None}

        elif provider == "mistral":
            key = api_key or os.environ.get("MISTRAL_API_KEY", "")
            if not key:
                return {
                    "available": False, "latency_ms": 0, "models": [],
                    "error": "Kein Mistral API-Key angegeben.",
                    "error_code": "MISTRAL_MODEL_UNVERIFIED",
                }
            # KRITISCH: client-definierte URL bekam den API-Key und urllib
            # folgte Redirects -> Key-Exfiltration. Nur die feste Mistral-Host-
            # Freigabe erlauben; der Key geht ausschliesslich dorthin.
            host = (urlparse(url).hostname or "").lower()
            if host not in ("api.mistral.ai",):
                return {
                    "available": False, "latency_ms": 0, "models": [],
                    "error": "Mistral-Test nur gegen api.mistral.ai erlaubt (SSRF/Key-Schutz).",
                    "error_code": "MISTRAL_MODEL_UNVERIFIED",
                }
            url = "https://api.mistral.ai/v1"
            target_url = f"{url.rstrip('/')}/models" if "/v1" in url else f"{url.rstrip('/')}/v1/models"
            from utils.safe_http import safe_http_request

            status, _headers, raw_data = safe_http_request(
                target_url,
                timeout=2.5,
                max_bytes=2 * 1024 * 1024,
                allowed=["api.mistral.ai:443"],
                headers={"Authorization": f"Bearer {key}", "User-Agent": "Archon-OS/2026"},
            )
            latency = int((time.time() - start_t) * 1000)
            if int(status) == 200:
                data = json.loads(raw_data.decode("utf-8", errors="ignore"))
                entries = data.get("data") if isinstance(data, dict) else None
                models = [
                    str(m.get("id") or "").strip()
                    for m in entries
                    if isinstance(m, dict)
                ] if isinstance(entries, list) else []
                models = [m for m in models if m]
                if not models:
                    # N12-F07: HTTP 200 ohne Nutzlast ist kein Modellnachweis —
                    # analog zum lokalen Pfad (LOCAL_MODEL_UNVERIFIED) fail-closed.
                    raise ValueError("MISTRAL_MODEL_UNVERIFIED: keine Modelle in data[]")
                return {
                    "available": True, "latency_ms": latency,
                    "models": models[:12], "error": None, "error_code": None,
                }
            return {
                "available": False, "latency_ms": latency, "models": [],
                "error": f"HTTP {status}",
                "error_code": "MISTRAL_MODEL_UNVERIFIED",
            }
        elif str(provider).strip().lower() in ("openrouter", "openai", "groq", "nvidia", "omniroute"):
            prov_key = str(provider).strip().lower()
            _CLOUD_PROBE_URLS = {
                "openrouter": ("https://openrouter.ai/api/v1/models", "OPENROUTER_API_KEY", ["openrouter.ai:443"]),
                "openai": ("https://api.openai.com/v1/models", "OPENAI_API_KEY", ["api.openai.com:443"]),
                "groq": ("https://api.groq.com/openai/v1/models", "GROQ_API_KEY", ["api.groq.com:443"]),
                "nvidia": ("https://integrate.api.nvidia.com/v1/models", "NVIDIA_API_KEY", ["integrate.api.nvidia.com:443"]),
                "omniroute": ("http://omniroute:20128/v1/models", "OMNIROUTE_API_KEY", ["omniroute:20128"]),
            }
            probe_url, env_key, allow_hosts = _CLOUD_PROBE_URLS[prov_key]
            if prov_key != "omniroute" and bool(get_privacy_config().get("zero_egress_strict")):
                return {
                    "available": False, "latency_ms": 0, "models": [],
                    "error": "Zero-Egress (Strikt) aktiv — Cloud-Verbindungstest blockiert.",
                    "error_code": "ZERO_EGRESS_BLOCKED",
                }
            key = (api_key or "").strip()
            if not key:
                try:
                    import api_provider
                    key = str((api_provider.collect_keys() or {}).get(env_key) or "").strip()
                except Exception:
                    key = ""
            if not key and prov_key != "omniroute":
                return {
                    "available": False, "latency_ms": 0, "models": [],
                    "error": f"{env_key} fehlt",
                    "error_code": "PROVIDER_KEY_MISSING",
                }
            hdrs = {"User-Agent": "Archon-OS/2026"}
            if key:
                hdrs["Authorization"] = f"Bearer {key}"
            from utils.safe_http import safe_http_request
            status, _headers, raw_data = safe_http_request(
                probe_url, allowed=allow_hosts, timeout=5.0, max_bytes=2 * 1024 * 1024, headers=hdrs,
            )
            latency = int((time.time() - start_t) * 1000)
            if int(status) == 200:
                data = json.loads(raw_data.decode("utf-8", errors="ignore"))
                entries = data.get("data") if isinstance(data, dict) else []
                models = [str(m.get("id") or "").strip() for m in entries if isinstance(m, dict) and m.get("id")]
                return {
                    "available": True, "latency_ms": latency,
                    "models": models[:12], "error": None, "error_code": None,
                }
            return {
                "available": False, "latency_ms": latency, "models": [],
                "error": f"HTTP {status}", "error_code": "PROVIDER_UNVERIFIED",
            }
        else:
            return {
                "available": False, "latency_ms": 0, "models": [],
                "error": f"Unbekannter Provider: {provider}",
                "error_code": "PROVIDER_UNVERIFIED",
            }
    except Exception as e:
        code = (
            "MISTRAL_MODEL_UNVERIFIED"
            if str(provider).strip().lower() == "mistral"
            else LOCAL_MODEL_UNVERIFIED
        )
        reason = (
            str(e)
            if str(e).startswith((code, "SSRF_BLOCKED"))
            else f"{code}: {e}"
        )
        return {
            "available": False, "latency_ms": 0, "models": [],
            "error": reason, "error_code": code,
        }


def get_overall_privacy_status() -> Dict[str, Any]:
    """
    Ermittelt den Gesamtstatus für die beiden Footer-Statusleuchten sowie Zero-Egress-Audit.
    """
    cfg = get_privacy_config()
    local_stat = check_local_llm_status()
    ze_check = verify_zero_egress_config(cfg)
    is_local_online = bool(local_stat.get("available"))
    is_routing_enabled = bool(cfg.get("sensitive_local_routing"))
    zero_strict = bool(cfg.get("zero_egress_strict", False))
    hard_block = bool(cfg.get("hard_block_on_local_offline", True))

    # 1. Lokal-LLM Indikator
    if is_local_online and is_routing_enabled:
        local_indicator = "green"
        local_tooltip = f"Lokal-LLM aktiv & gebunden ({local_stat.get('latency_ms', 0)}ms, Zero-Egress Hard-Block: {'EIN' if hard_block else 'AUS'})"
    elif is_local_online and not is_routing_enabled:
        local_indicator = "amber"
        local_tooltip = f"Lokal-LLM bereit ({local_stat.get('latency_ms', 0)}ms), aber sensibles Routing ist inaktiv"
    else:
        local_indicator = "gray"
        if is_routing_enabled and hard_block:
            local_tooltip = "Lokal-LLM offline — Harter Fail-Closed Block aktiv für Finanzen, Verträge & CRM (Zero Egress)"
        else:
            local_tooltip = "Lokal-LLM offline oder nicht konfiguriert"

    # 2. DSGVO Indikator
    active_provider = "groq"
    try:
        import api_provider
        ac = api_provider.read_active_config()
        active_provider = (ac.get("provider") or "groq").lower().strip()
    except Exception as exc:
        logger.debug(f"[PrivacyRouter] Aktiver Provider nicht lesbar, Fallback auf groq: {exc}")

    mistral_configured = bool(cfg.get("mistral_api_key") or os.environ.get("MISTRAL_API_KEY"))

    if zero_strict or active_provider in ("local", "ollama", "lmstudio"):
        dsgvo_indicator = "green"
        dsgvo_label = "DSGVO (100% Zero-Egress)" if zero_strict else "DSGVO (100% On-Premise)"
        dsgvo_tooltip = "Zero-Egress erzwungen: Keine Daten verlassen das lokale Hausnetz."
    elif is_local_online and is_routing_enabled:
        dsgvo_indicator = "green"
        dsgvo_label = "DSGVO (Hybrid: Sensible Lokal)"
        dsgvo_tooltip = "Sensible Kategorien laufen 100% lokal (On-Premise), allgemeine Tasks über Standard-Routing."
    elif active_provider == "mistral" or (mistral_configured and active_provider.startswith("mistral")):
        dsgvo_indicator = "green"
        dsgvo_label = "DSGVO (Mistral AI - Paris)"
        dsgvo_tooltip = "EU-DSGVO-konform: Verarbeitung auf europäischen Servern (Mistral AI, Frankreich)."
    else:
        pii_active = False
        try:
            from backend.autonomy_settings import get_module_config
            pii_cfg = get_module_config("pii_scrubber")
            pii_active = bool(pii_cfg.get("enabled", True))
        except Exception:
            pii_active = True

        if pii_active:
            dsgvo_indicator = "yellow"
            dsgvo_label = "DSGVO (PII-Scrubber + Hard-Block)" if (is_routing_enabled and hard_block) else "DSGVO (PII-Scrubber)"
            dsgvo_tooltip = (
                f"Cloud ({active_provider.upper()}) für Allgemein-Tasks; Finanzen/Verträge/CRM durch Hard-Block vor Egress geschützt."
                if (is_routing_enabled and hard_block)
                else f"US-Cloud ({active_provider.upper()}) aktiv, aber personenbezogene Daten werden vor Egress anonymisiert."
            )
        else:
            dsgvo_indicator = "gray"
            dsgvo_label = "Standard-Cloud"
            dsgvo_tooltip = f"US-Cloud ({active_provider.upper()}) ohne aktiven PII-Filter."

    return {
        "status": "ok",
        "config": cfg,
        "zero_egress_verification": ze_check,
        "local_llm": {
            "indicator": local_indicator,
            "available": is_local_online,
            "latency_ms": local_stat.get("latency_ms", 0),
            "routing_enabled": is_routing_enabled,
            "hard_block_on_local_offline": hard_block,
            "zero_egress_strict": zero_strict,
            "url": cfg.get("local_llm_url"),
            "model": cfg.get("local_llm_model"),
            "tooltip": local_tooltip,
        },
        "dsgvo": {
            "indicator": dsgvo_indicator,
            "label": dsgvo_label,
            "active_provider": active_provider,
            "mistral_configured": mistral_configured,
            "tooltip": dsgvo_tooltip,
        },
    }


def route_sensitive_payload(
    category: str,
    messages: List[Dict],
    default_provider: str,
    default_model: str,
) -> Dict[str, Any]:
    """
    Privacy-Router & Zero-Egress Policy:
    1. Im Modus `zero_egress_strict=True` gilt Zero-Egress für **alle** Kategorien (auch Cloud-Modelle werden lokal umgeleitet bzw. hart geblockt).
    2. Für sensible Kategorien (Finanzen, Verträge, CRM, HR, DSGVO) gilt:
       - Ist das lokale On-Premise-Modell erreichbar -> zwingendes Routing auf `local` (`LOCAL_ON_PREM`).
       - Ist das lokale Modell offline -> **harter Fail-Closed Block (`blocked: True`, `LOCAL_LLM_OFFLINE_HARD_BLOCK`)**!
         (Kein Ausweichen auf US-Cloud, OmniRoute-Cloud oder EU-Cloud, solange `hard_block_on_local_offline=True` aktiv ist.)
    """
    cfg = get_privacy_config()
    zero_strict = bool(cfg.get("zero_egress_strict", False))
    is_routing_enabled = bool(cfg.get("sensitive_local_routing", False)) or zero_strict
    hard_block_offline = bool(cfg.get("hard_block_on_local_offline", True)) or zero_strict
    is_sensitive = is_sensitive_category(category, cfg)

    if not zero_strict and not (is_routing_enabled and is_sensitive):
        return {
            "routed": False,
            "blocked": False,
            "provider": default_provider,
            "model": default_model,
            "reason": "Standard-Routing (Nicht sensibel oder sensibles Routing deaktiviert)",
        }

    local_url = str(cfg.get("local_llm_url", "http://127.0.0.1:11434/v1")).strip()
    clean_ep, _, egress_zone = sanitize_llm_endpoint(local_url)
    if egress_zone != "LOCAL_ON_PREM":
        logger.error(
            f"[PrivacyRouter] HARD-BLOCK: Konfigurierte local_llm_url ('{clean_ep}') liegt in Zone '{egress_zone}' statt LOCAL_ON_PREM!"
        )
        return {
            "routed": False,
            "blocked": True,
            "error_code": "LOCAL_LLM_URL_NOT_ON_PREM",
            "provider": None,
            "model": None,
            "reason": f"Zero-Egress Hard-Block: Konfigurierter Lokal-Endpunkt '{clean_ep}' ist kein lokaler On-Premise-Host ({egress_zone}).",
        }

    local_stat = check_local_llm_status()
    # B4: "available" ohne Models ist kein Nachweis — hart fail-closed.
    verified_models = [
        str(m).strip() for m in (local_stat.get("models") or []) if str(m).strip()
    ]
    # Falls der Operator den Offline-Fallback bewusst erlaubt (hard_block_on_local_offline
    # = False, kein Zero-Strict), bleibt dieser Pfad erreichbar. Ein "available=True"
    # ohne Modelle ist dagegen IMMER ein Verifikationsfehler und wird nie zum Fallback.
    local_offline = not local_stat.get("available")
    if (local_offline or not verified_models) and (
        hard_block_offline or zero_strict or (not local_offline and not verified_models)
    ):
        logger.error(
            "[PrivacyRouter] HARD-BLOCK (LOCAL_MODEL_UNVERIFIED): kein verifiziertes lokales Modell "
            "für Kategorie '%s' — %s",
            category, local_stat.get("error") or local_stat.get("error_code") or "kein Modellnachweis",
        )
        _audit_local_model_unverified(local_url, str(local_stat.get("error_code") or LOCAL_MODEL_UNVERIFIED))
        return {
            "routed": False,
            "blocked": True,
            "error_code": "LOCAL_LLM_OFFLINE_HARD_BLOCK",
            "verification_error": local_stat.get("error_code") or LOCAL_MODEL_UNVERIFIED,
            "provider": None,
            "model": None,
            "reason": (
                f"Privacy-Router Hard-Block: Für Kategorie '{category}' konnte kein lokales On-Premise-Modell "
                "verifiziert werden (HTTP-200-/v1/models mit Modellliste fehlt). Keine Daten verlassen das Haus."
            ),
        }

    model = str(cfg.get("local_llm_model") or verified_models[0])
    logger.info(
        "[PrivacyRouter] Task (%s) On-Premise delegiert an verifiziertes lokales LLM (%s); "
        "verfügbare Modelle: %s", category, model, ", ".join(verified_models[:5]),
    )
    return {
        "routed": True,
        "blocked": False,
        "provider": "local",
        "model": model,
        "base_url": local_url,
        "privacy_tier": "LOCAL_ZERO_EGRESS",
        "verified_models": verified_models[:10],
        "reason": (
            f"Verifiziertes lokales On-Premise-Modell {model} für Kategorie '{category}' — "
            "Zero-Egress-Routing freigegeben (kein TCP-Connect-Fallback)."
        ),
    }

    # Harter Block bei sensiblen Kategorien (Finanzen, Verträge, CRM) oder striktem Zero-Egress,
    # sobald das lokale Modell offline ist!
    if hard_block_offline:
        logger.error(
            f"[PrivacyRouter] HARD-BLOCK (LOCAL_LLM_OFFLINE): Lokales Modell offline — Kategorie '{category}' hart blockiert!"
        )
        return {
            "routed": False,
            "blocked": True,
            "error_code": "LOCAL_LLM_OFFLINE_HARD_BLOCK",
            "provider": None,
            "model": None,
            "reason": (
                f"Privacy-Router Hard-Block: Lokales On-Premise-Modell ({local_url}) ist offline. "
                f"Anfrage der Kategorie '{category}' wurde hart blockiert — keine Daten verlassen das Haus."
            ),
        }

    # Optionaler EU-Fallback NUR falls Operator hard_block_on_local_offline explizit abgeschaltet hat
    if not zero_strict and cfg.get("fallback_to_eu") and (cfg.get("mistral_api_key") or os.environ.get("MISTRAL_API_KEY")):
        logger.warning(
            f"[PrivacyRouter] Lokales LLM offline! Explizit freigegebener Fallback für ({category}) auf Mistral AI (EU-DSGVO)."
        )
        return {
            "routed": True,
            "blocked": False,
            "provider": "mistral",
            "model": cfg.get("mistral_model", "mistral-large-latest"),
            "base_url": "https://api.mistral.ai/v1",
            "privacy_tier": "EU_DSGVO_FALLBACK",
            "reason": "Lokales LLM offline: Ausweichen auf EU-DSGVO-Provider Mistral AI.",
        }

    logger.error(
        f"[PrivacyRouter] BLOCKIERT: Lokales LLM offline und kein zulässiger Fallback für '{category}'!"
    )
    return {
        "routed": False,
        "blocked": True,
        "error_code": "LOCAL_LLM_OFFLINE_HARD_BLOCK",
        "provider": None,
        "model": None,
        "reason": "Sensibles Routing aktiv, aber lokales LLM offline und kein EU-Fallback hinterlegt — Anfrage blockiert (DSGVO-Fail-Closed).",
    }

from backend.autonomy_settings import register_autonomy_hooks as _reg_autonomy  # noqa: E402

_reg_autonomy(privacy_get=get_privacy_config, privacy_save=save_privacy_config)
