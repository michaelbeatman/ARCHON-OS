"""P5 — Uebersetzungslayer zwischen internem W3C-Kontext und den vier Hops.

Zweck: aus ``trace_id`` / ``span_id`` / ``parent_span_id`` ein hop-spezifisches
Outbound-Format bauen und Antworten wieder EINORDNEN. Es wird keine externe
Bibliothek eingefuehrt und keine Datenmigration durchgefuehrt.

Ehrlichkeitsregel: nur eine Antwort, die eine *eigene* Korrelation des
Dienstes enthaelt, ist ``verified``. Ein returned ``traceparent`` mit der
gesendeten Span-ID ist bloss ein Echo (``best_effort``); ein fremder
``executionId``/``record.id``/``completion id`` ist eine echte, aber
andersnamige Korrelation (ebenfalls ``best_effort``). Fehlt beides, bleibt
``verification='missing'`` — es wird nie eine ID erfunden.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional

from backend.trace_context import (
    format_traceparent,
    parse_traceparent,
    register_trace_bridge_hook,
    sanitize_tracestate,
)

HOP_HERMES = "hermes"
HOP_OMNIROUTE = "omniroute"
HOP_N8N = "n8n"
HOP_POCKETBASE = "pocketbase"
SUPPORTED_HOPS = frozenset({HOP_HERMES, HOP_OMNIROUTE, HOP_N8N, HOP_POCKETBASE})

_HEX16 = re.compile(r"^[0-9a-f]{16}$", re.IGNORECASE)
_HEX32 = re.compile(r"^[0-9a-f]{32}$", re.IGNORECASE)
_MAX_CHAINS = 8
_MAX_NODES = 40

@dataclass
class HopExchange:
    """Ein ausgehender Hop inklusive der spaeter eingehenden Antwort."""
    hop: str
    trace_id: str
    span_id: str
    parent_span_id: str
    traceparent: str
    headers: Dict[str, str] = field(default_factory=dict)
    payload: Dict[str, Any] = field(default_factory=dict)
    response_headers: Dict[str, str] = field(default_factory=dict)
    response_body: Any = None
    error: str = ""
    def as_dict(self) -> Dict[str, Any]:
        return {
            "hop": self.hop,
            "trace_id": self.trace_id,
            "span_id": self.span_id,
            "parent_span_id": self.parent_span_id,
            "traceparent": self.traceparent,
            "error": self.error,
        }
@dataclass
class HopCorrelation:
    """Willkuerlich: ``verified`` | ``best_effort`` | ``missing``."""

    hop: str
    verification: str
    source: str
    correlation_id: str
    detail: str

    def as_dict(self) -> Dict[str, str]:
        return {
            "verification": self.verification,
            "source": self.source,
            "correlation_id": self.correlation_id,
            "detail": self.detail,
        }

def _require_hex(value: Any, pattern: re.Pattern[str], label: str) -> str:
    text = str(value or "").strip().lower()
    if not pattern.fullmatch(text) or set(text) == {"0"}:
        raise ValueError(f"ungueltige {label}: {value!r}")
    return text

def _with_parent_state(tracestate: str, parent_span_id: str) -> str:
    """W3C-tracestate trägt die interne Parent-Kante als Vendor-Eintrag.

    ``archon=<hex>`` ist ein gueltiger Vendor-Eintrag (lower-case key,
    Druckzeichen ohne ','/'=' im Wert). Bestehende Eintraege bleiben erhalten,
    ein bereits vorhandener ``archon``-Eintrag wird nicht verdoppelt.
    """
    base = sanitize_tracestate(tracestate)
    if not parent_span_id:
        return base
    if any(part.strip().split("=", 1)[0].lower() == "archon" for part in base.split(",") if "=" in part):
        return base
    entry = f"archon={parent_span_id.lower()}"
    merged = f"{entry},{base}" if base else entry
    return sanitize_tracestate(merged)

def build_outbound(
    hop: str,
    trace_id: str,
    span_id: str,
    parent_span_id: str = "",
    *,
    headers: Optional[Mapping[str, str]] = None,
    payload: Optional[Mapping[str, Any]] = None,
    tracestate: str = "",
    sampled: bool = True,
) -> HopExchange:
    """Baut das hop-spezifische Outbound-Format (reine Funktion)."""
    hop_name = str(hop or "").strip().lower()
    if hop_name not in SUPPORTED_HOPS:
        raise ValueError(f"unbekannter Trace-Hop: {hop!r}")
    tid = _require_hex(trace_id, _HEX32, "trace_id")
    sid = _require_hex(span_id, _HEX16, "span_id")
    parent = ""
    if parent_span_id:
        parent = _require_hex(parent_span_id, _HEX16, "parent_span_id")
    if parent == sid:
        raise ValueError("span_id == parent_span_id (Selbst-Parenting)")

    tp = format_traceparent(tid, sid, bool(sampled))
    out_headers = {str(k): str(v) for k, v in (headers or {}).items()}
    out_headers["traceparent"] = tp
    ts = _with_parent_state(tracestate, parent)
    if ts:
        out_headers["tracestate"] = ts

    out_payload = dict(payload or {})
    # n8n ist der einzige Hop mit JSON-Body-Korrelation; das bestehende
    # Outbox-Payload-Feld `trace_id` bleibt unangetastet (HMACsignatur!).
    if hop_name == HOP_N8N:
        out_payload.setdefault("trace_id", tid)
        out_payload.setdefault("span_id", sid)
        out_payload.setdefault("traceparent", tp)
        if parent:
            out_payload.setdefault("parent_span_id", parent)
    return HopExchange(
        hop=hop_name, trace_id=tid, span_id=sid, parent_span_id=parent,
        traceparent=tp, headers=out_headers, payload=out_payload,
    )

def _lower_headers(headers: Optional[Mapping[str, str]]) -> Dict[str, str]:
    return {str(k).lower(): str(v) for k, v in (headers or {}).items()}

def _body_dict(body: Any) -> Dict[str, Any]:
    if isinstance(body, Mapping):
        return dict(body)
    if isinstance(body, (bytes, bytearray)):
        try:
            body = bytes(body).decode("utf-8", "replace")
        except Exception:
            return {}
    if isinstance(body, str) and body.strip().startswith("{"):
        try:
            parsed = json.loads(body)
            return dict(parsed) if isinstance(parsed, Mapping) else {}
        except (ValueError, TypeError):
            return {}
    return {}

def _correlation(exchange: HopExchange, verification: str, source: str,
                 correlation_id: str, detail: str) -> HopCorrelation:
    return HopCorrelation(
        hop=exchange.hop, verification=verification, source=source,
        correlation_id=str(correlation_id or ""), detail=detail,
    )

def read_inbound(
    exchange: HopExchange,
    *,
    response_headers: Optional[Mapping[str, str]] = None,
    response_body: Any = None,
) -> HopCorrelation:
    """Ordnet eine Antwort dem gesendeten Hop zu — ohne ID-Erfindung."""
    headers = _lower_headers(
        exchange.response_headers if response_headers is None else response_headers
    )
    body = exchange.response_body if response_body is None else response_body
    payload = _body_dict(body)

    # 1) Eigene W3C-Korrelation des Antwortenders (staerker als alles andere).
    tp = headers.get("traceparent")
    if tp:
        parsed = parse_traceparent(tp)
        if parsed and parsed[0] == exchange.trace_id:
            if parsed[1] == exchange.span_id:
                return _correlation(
                    exchange, "best_effort", "echoed_traceparent", parsed[1],
                    "Antwort hat den gesendeten traceparent nur gespiegelt — keine eigenstaendige Korrelation.",
                )
            return _correlation(
                exchange, "verified", "w3c_response", parsed[1],
                "Antwort traegt eine eigene Child-Span-ID desselben Traces.",
            )
        return _correlation(
            exchange, "best_effort", "foreign_traceparent", "",
            "Antwort-traceparent gehoert zu einem anderen Trace — nicht zugeordnet.",
        )

    body_trace = str(payload.get("trace_id") or "").strip().lower()
    if body_trace == exchange.trace_id and exchange.hop in (HOP_N8N, HOP_POCKETBASE, HOP_HERMES):
        source = (
            "pocketbase_record_trace_id" if exchange.hop == HOP_POCKETBASE
            else f"{exchange.hop}_body_trace_id"
        )
        return _correlation(
            exchange, "verified", source, exchange.trace_id,
            "Antwort-Body enthaelt die erwartete trace_id.",
        )

    # 2) Hop-spezifische Fremd-IDs: echte Belege, aber anderer Namespace.
    if exchange.hop == HOP_N8N and payload.get("executionId"):
        return _correlation(
            exchange, "best_effort", "n8n_execution_id", payload["executionId"],
            "n8n liefert executionId im Body, keinen W3C-Response-Header — Best-Effort.",
        )
    if exchange.hop == HOP_POCKETBASE:
        if body_trace:
            return _correlation(
                exchange, "best_effort", "foreign_record_trace_id", body_trace,
                "Record.trace_id passt nicht zum aktiven Trace — nicht zugeordnet.",
            )
        if payload.get("id"):
            return _correlation(
                exchange, "best_effort", "pocketbase_record_id", payload["id"],
                "PocketBase-SDK gibt keine Trace-Antwort zurueck; record.id ist keine Trace-Korrelation.",
            )
    if exchange.hop == HOP_OMNIROUTE:
        req_id = headers.get("x-request-id") or headers.get("x-omniroute-request-id")
        if req_id:
            return _correlation(
                exchange, "best_effort", "omniroute_request_id", req_id,
                "OmniRoute liefert eine Request-ID, keine W3C-Antwort-Span-ID.",
            )
        if payload.get("id"):
            return _correlation(
                exchange, "best_effort", "omniroute_completion_id", payload["id"],
                "Chat-Completion-ID ist keine Trace-Korrelation — Best-Effort.",
            )
    return _correlation(
        exchange, "missing", "none", "",
        "Keine Korrelation vom Dienst zurueckgegeben — Best-Effort, nichts erfunden.",
    )

def _span_node(span: Mapping[str, Any]) -> Dict[str, Any]:
    raw_attrs = span.get("attributes_json") or "{}"
    try:
        attrs = json.loads(str(raw_attrs)) if isinstance(raw_attrs, str) else dict(raw_attrs)
    except (ValueError, TypeError):
        attrs = {}
    if not isinstance(attrs, dict):
        attrs = {}

    def attr(name: str) -> Any:
        return attrs.get(name, attrs.get(name.replace(".", "_"), ""))

    status = str(span.get("status") or "OK").upper()
    orphan = str(span.get("orphan_reason") or attr("orphan_reason") or "")
    hop_name = str(
        attr("archon.hop_name") or attr("hop")
        or (span.get("name") if str(span.get("name") or "").lower() in SUPPORTED_HOPS else "")
        or ""
    )
    # R3-16-03: auch Spans aus dem zentralen child_span()-Pfad sind Hops —
    # sie tragen span_type='hop' bzw. archon.hop=True, aber keinen
    # benannten Hop. Ohne Klassifikation fallen sie aus der Kausalkette.
    is_hop_span = (
        str(span.get("span_type") or "").strip().lower() == "hop"
        or bool(attr("archon.hop"))
    )
    if not hop_name and is_hop_span:
        hop_name = "hop"
    return {
        "span_id": str(span.get("span_id") or ""),
        "parent_span_id": str(span.get("parent_span_id") or ""),
        "name": str(span.get("name") or ""),
        "span_type": str(span.get("span_type") or ""),
        "status": status,
        "status_message": str(span.get("status_message") or ""),
        "hop": hop_name,
        "correlation": {
            "verification": str(attr("archon.correlation_verification") or "missing"),
            "source": str(attr("archon.correlation_source") or "none"),
            "correlation_id": str(attr("archon.correlation_id") or ""),
            "detail": str(attr("archon.correlation_detail") or ""),
        },
        # M8b: nur Spans mit expliziter Korrelationsbewertung bzw. benanntem
        # Hop dürfen in die Verifikationsaussage eingehen. Ein generischer
        # "hop"-Span ohne Antwortbewertung ist kein Beleg.
        "correlation_reported": (
            "archon.correlation_verification" in attrs
            or "archon.correlation_source" in attrs
        ),
        "is_error": status not in ("OK", "") or bool(orphan),
        "orphan_reason": orphan,
    }

def build_error_chain(tree: Optional[Mapping[str, Any]]) -> Dict[str, Any]:
    """Baut kausale Ketten (Root → Fehler) aus einem lokalen Trace-Baum."""
    if not tree:
        return {
            "trace_id": "", "chains": [], "error_count": 0, "complete": False,
            "tree_complete": False, "correlation_state": "missing",
            "verified_hops": 0, "hop_count": 0,
            "notes": ["Kein lokaler Trace-Baum gefunden — keine Kette erfunden."],
        }
    spans = [_span_node(s) for s in (tree.get("spans") or []) if isinstance(s, Mapping)]
    by_id = {n["span_id"]: n for n in spans if n["span_id"]}
    orphan_ids = {
        str(s.get("span_id") or "") for s in (tree.get("orphans") or [])
        if isinstance(s, Mapping)
    }
    for node in spans:
        parent = node["parent_span_id"]
        if node["span_id"] in orphan_ids or (parent and parent not in by_id):
            node["orphan_reason"] = node["orphan_reason"] or "missing_parent"
            node["is_error"] = True
    errors = [n for n in spans if n["is_error"]]
    chains: List[List[Dict[str, Any]]] = []
    seen: set[tuple[str, ...]] = set()
    for err in errors:
        path: List[Dict[str, Any]] = []
        cursor = err
        guard: set[str] = set()
        while cursor and cursor["span_id"] not in guard:
            guard.add(cursor["span_id"])
            path.append(dict(cursor))
            parent_id = cursor["parent_span_id"]
            if not parent_id or parent_id not in by_id:
                break
            cursor = by_id[parent_id]
        path.reverse()
        key = tuple(node["span_id"] for node in path)
        if key not in seen:
            seen.add(key)
            chains.append(path)
        if len(chains) >= _MAX_CHAINS:
            break
    # M8b/B10: "complete" ist eine AUSSAGE UEBER VERIFIZIERTE HOP-KORRELATIONEN,
    # nicht ueber Orphan-Freiheit. Ein Baum ohne Orphans, aber ohne einen
    # einzigen verifizierten Hop darf nie "Korrelation vollständig" behaupten.
    tree_complete = not any(n["orphan_reason"] for n in spans)
    hop_nodes = [
        n for n in spans
        if n["hop"] in SUPPORTED_HOPS
        or n["span_type"].strip().lower() == "hop"
        or n["correlation_reported"]
    ]
    verified_hops = [
        n for n in hop_nodes
        if n["correlation"]["verification"] == "verified"
    ]
    complete = bool(hop_nodes) and len(verified_hops) == len(hop_nodes)
    if complete:
        correlation_state = "verified"
    elif verified_hops:
        # Teilweise belegt: mindestens ein Hop echt verifiziert, ein anderer
        # nur best effort / ohne Antwortkorrelation.
        correlation_state = "best_effort"
    else:
        correlation_state = "missing"
    notes: List[str] = []
    if not tree_complete:
        notes.append("Kette unvollstaendig: orphaned Spans ohne auffindbaren Parent.")
    if not complete:
        notes.append(
            f"Korrelation nicht vollständig verifiziert: "
            f"{len(verified_hops)}/{len(hop_nodes)} Hops mit geprüfter Korrelation."
        )
    if len(chains) == _MAX_CHAINS:
        notes.append(f"Nur die ersten {_MAX_CHAINS} Ketten werden angezeigt.")
    return {
        "trace_id": str(tree.get("trace_id") or ""),
        "chains": [c[:_MAX_NODES] for c in chains],
        "error_count": len(errors),
        "complete": complete,
        "tree_complete": tree_complete,
        "correlation_state": correlation_state,
        "verified_hops": len(verified_hops),
        "hop_count": len(hop_nodes),
        "notes": notes,
    }

def causal_error_chain(
    trace_or_task_id: str,
    *,
    tree: Optional[Mapping[str, Any]] = None,
    tracer: Any = None,
) -> Dict[str, Any]:
    """Liefert die Kette zu einer task_id/trace_id (read-only)."""
    if tree is None:
        if tracer is None:
            from backend.otel_tracer import tracer as tracer_default

            tracer = tracer_default
        tree = tracer.get_trace_tree(str(trace_or_task_id or ""))
    return build_error_chain(tree)

def _kernel_bridge_hook(hop: str, tid: str, sid: str, parent: str, **kw: Any) -> Any:
    """P19-Kernel-Slot: ``response_*`` gesetzt ⇒ Inbound, sonst Outbound."""
    headers = kw.get("headers")
    inbound = kw.get("response_headers") is not None or kw.get("response_body") is not None
    if inbound:
        return read_inbound(build_outbound(hop, tid, sid, parent, headers=headers),
                            response_headers=kw.get("response_headers"),
                            response_body=kw.get("response_body"))
    return build_outbound(hop, tid, sid, parent, headers=headers, payload=kw.get("payload"),
                          tracestate=str(kw.get("tracestate") or ""),
                          sampled=bool(kw.get("sampled", True)))

register_trace_bridge_hook(_kernel_bridge_hook)
