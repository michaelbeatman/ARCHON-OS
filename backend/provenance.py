"""backend/provenance.py
========================
Herkunftsnachweis (Provenance) für Archon-Exporte (#50, Ideen-Tabelle 15.12.2026).

KI-Texte tragen statistische oder versteckte Wasserzeichen. Archon entfernt sie
nicht, sondern macht die Herkunft sichtbar: jeder markierte Export bekommt

1. einen **menschenlesbaren Hinweis** (Art. 50 VO (EU) 2024/1689),
2. einen **maschinenlesbaren Block** (``schema``, ``content_sha256``,
   ``provenance_id``, ``origin``, ``generated_at`` …), der sich gegen den
   Inhalt prüfen lässt, und
3. einen **Eintrag in der Audit-Chain** (``category="provenance"``), damit die
   Kennzeichnung selbst revisionssicher nachweisbar ist.

Stdlib-only. Der Block ist bewusst kein Signatur-Ersatz: er belegt Integrität
gegenüber dem Inhalt (SHA-256), nicht die Identität des Erzeugers — dafür ist
die HMAC-verkettete Audit-Log-Zeile zuständig.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import logging
from typing import Any, Callable, Dict, Mapping, Optional, Union

logger = logging.getLogger("archon.provenance")

SCHEMA = "archon-provenance/1"
LEGAL_BASIS = "Art. 50 VO (EU) 2024/1689"
SYSTEM = "Archon OS"

ORIGIN_LABELS: Dict[str, str] = {
    "ai_generated": "KI-generiert",
    "ai_assisted": "mit KI-Unterstützung erstellt",
    "human": "ohne KI erstellt",
}

# Trennmarke zwischen Inhalt und Footer eines markierten Markdown-Dokuments.
MARKDOWN_MARKER = "\n\n---\n\n> **Herkunftsnachweis**"


def utc_now() -> str:
    """Aktueller UTC-Zeitstempel im GoBD-Format (…Z)."""
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")


def content_digest(content: Union[str, bytes]) -> str:
    """SHA-256 über den Inhalt als ``sha256:<hex>``."""
    raw = content.encode("utf-8") if isinstance(content, str) else bytes(content)
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def provenance_id(digest: str, generated_at: str) -> str:
    """Deterministische Provenance-ID aus Schema, Inhalts-Hash und Zeitstempel."""
    seed = f"{SCHEMA}|{digest}|{generated_at}".encode("utf-8")
    return "archon-" + hashlib.sha256(seed).hexdigest()[:16]


def build_provenance(
    content: Union[str, bytes],
    *,
    origin: str = "ai_assisted",
    model: str = "",
    agent_id: str = "",
    source: str = "",
    generated_at: Optional[str] = None,
) -> Dict[str, Any]:
    """Baut den Provenance-Block für ``content``.

    ``origin`` muss einer von ``ORIGIN_LABELS`` sein (``ai_generated``,
    ``ai_assisted``, ``human``). ``source`` ist ein freier Herkunftsvermerk,
    z. B. ``audit_log.generate_compliance_export`` oder ein Dateiname.
    """
    key = str(origin or "").strip().lower()
    if key not in ORIGIN_LABELS:
        raise ValueError(f"unbekannte origin: {origin!r} (erlaubt: {', '.join(ORIGIN_LABELS)})")
    stamp = str(generated_at or utc_now())
    digest = content_digest(content)
    pid = provenance_id(digest, stamp)
    label = ORIGIN_LABELS[key]
    notice = (
        f"{label} durch {SYSTEM} · Kennzeichnung nach {LEGAL_BASIS} · "
        f"Provenance-ID {pid} · SHA-256 {digest.split(':', 1)[1][:16]}…"
    )
    return {
        "schema": SCHEMA,
        "origin": key,
        "origin_label": label,
        "system": SYSTEM,
        "generated_at": stamp,
        "content_sha256": digest,
        "provenance_id": pid,
        "model": str(model or ""),
        "agent_id": str(agent_id or ""),
        "source": str(source or ""),
        "legal_basis": LEGAL_BASIS,
        "notice": notice,
    }


def verify_provenance(provenance: Mapping[str, Any], content: Union[str, bytes]) -> bool:
    """Prüft, ob der Block zum Inhalt passt (Schema, Hash, ID, Pflichtfelder)."""
    if not isinstance(provenance, Mapping):
        return False
    try:
        if provenance.get("schema") != SCHEMA:
            return False
        origin = str(provenance.get("origin") or "")
        if origin not in ORIGIN_LABELS:
            return False
        digest = content_digest(content)
        if provenance.get("content_sha256") != digest:
            return False
        stamp = str(provenance.get("generated_at") or "")
        if not stamp or provenance.get("provenance_id") != provenance_id(digest, stamp):
            return False
        return bool(str(provenance.get("notice") or "").strip())
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Markdown / JSON markieren
# ---------------------------------------------------------------------------

def _norm_markdown(text: str) -> str:
    """Kanonische Form fuer den Hash: Markdown ohne abschliessende Leerzeilen."""
    return str(text or "").rstrip("\n")


def markdown_provenance(text: str, **kwargs: Any) -> Dict[str, Any]:
    """``build_provenance`` fuer Markdown mit derselben Normalisierung wie ``stamp_markdown``."""
    return build_provenance(_norm_markdown(text), **kwargs)


def markdown_footer(provenance: Mapping[str, Any]) -> str:
    """Footer-Block für Markdown-Exporte (menschen- + maschinenlesbar)."""
    return (
        f"{MARKDOWN_MARKER} · {provenance.get('notice', '')}\n"
        f">\n"
        f"> Provenance-ID: `{provenance.get('provenance_id', '')}` · "
        f"SHA-256: `{provenance.get('content_sha256', '')}`\n"
    )


def stamp_markdown(text: str, provenance: Mapping[str, Any]) -> str:
    """Hängt den Herkunftsnachweis an ein Markdown-Dokument an (idempotent)."""
    body = _norm_markdown(text)
    if MARKDOWN_MARKER in body:
        body = body.split(MARKDOWN_MARKER, 1)[0].rstrip("\n")
    return body + markdown_footer(provenance)


def strip_markdown_footer(text: str) -> str:
    """Entfernt einen angehängten Herkunftsnachweis wieder (für die Hash-Prüfung)."""
    body = str(text or "")
    if MARKDOWN_MARKER in body:
        body = body.split(MARKDOWN_MARKER, 1)[0]
    return _norm_markdown(body)


def verify_markdown(text: str, provenance: Mapping[str, Any]) -> bool:
    """Prüft ein markiertes Markdown-Dokument gegen seinen Provenance-Block."""
    return verify_provenance(provenance, strip_markdown_footer(text))


def stamp_json_text(json_text: str, provenance: Mapping[str, Any], *, key: str = "provenance") -> str:
    """Fügt den Provenance-Block in ein JSON-Objekt ein und gibt es formatiert zurück."""
    try:
        doc = json.loads(json_text)
    except ValueError as exc:
        raise ValueError(f"kein gültiges JSON: {exc}") from exc
    if not isinstance(doc, dict):
        raise ValueError("JSON-Objekt erwartet")
    doc[key] = dict(provenance)
    return json.dumps(doc, indent=2, ensure_ascii=False)


# ---------------------------------------------------------------------------
# Audit-Chain
# ---------------------------------------------------------------------------

_AUDIT_SINK: Callable[[Mapping[str, Any], str, str], Optional[Dict[str, Any]]] | None = None


def set_audit_sink(sink: Callable[[Mapping[str, Any], str, str], Optional[Dict[str, Any]]] | None) -> None:
    """Registriert den Audit-Sink (von ``backend.audit_log`` beim Import gesetzt)."""
    global _AUDIT_SINK
    _AUDIT_SINK = sink


def record_provenance(
    provenance: Mapping[str, Any],
    *,
    action: str = "export_marked",
    agent_id: str = "archon-provenance",
    audit_log: Any = None,
    _sink: Callable[[Mapping[str, Any], str, str], Optional[Dict[str, Any]]] | None = None,
) -> Optional[Dict[str, Any]]:
    """Vermerkt den Herkunftsnachweis in der Audit-Chain (best effort).

    Schreibt ``category="provenance"`` mit dem Provenance-Block als Payload.
    Gibt den Audit-Eintrag zurück oder ``None``, wenn die Kette nicht
    erreichbar ist (der Export selbst bleibt gültig — der Block steht im
    Dokument). Ein Schreibfehler wird geloggt, nie still verschluckt.

    Der Audit-Sink wird von ``backend.audit_log`` gesetzt (Dependency
    Injection statt Rueckimport), damit die Importrichtung einbahnig bleibt:
    ``audit_log -> provenance`` und nicht zusaetzlich ``provenance -> audit_log``.
    """
    act = str(action or "export_marked")
    agent = str(agent_id or "archon-provenance")
    explicit_sink = _sink
    try:
        sink: Optional[Callable[[Mapping[str, Any], str, str], Optional[Dict[str, Any]]]] = (
            explicit_sink if explicit_sink is not None else _AUDIT_SINK
        )
        if audit_log is not None:
            result: Optional[Dict[str, Any]] = audit_log.record_event(
                category="provenance", action=act, agent_id=agent, payload=dict(provenance)
            )
            return result
        if sink is not None:
            return sink(provenance, act, agent)
        return None
    except Exception as exc:  # noqa: BLE001 - Audit darf den Export nicht abbrechen
        logger.warning("[Provenance] Audit-Eintrag fehlgeschlagen: %s", exc)
        return None
