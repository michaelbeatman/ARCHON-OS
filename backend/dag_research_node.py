"""Recherche-Knoten eines DAG: Anfrage, Modellaufruf, Quellen, Kosten und Hinweise."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Callable, Dict, List

logger = logging.getLogger("archon.workflow_dag")



@dataclass
class _ResearchStep:
    """Aufgelöste Modell- und Agentenangaben eines Research-Knotens."""

    node: Dict[str, Any]
    model: str
    agent_id: str
    provider: str
    # Verbrauch aller Modellaufrufe dieses Knotens.
    usage: Dict[str, Any]


def _research_step(node: Dict[str, Any]) -> _ResearchStep:
    step_model = str(node.get("model") or "").strip()
    step_agent_id = str(node.get("agent_id") or "research_scout").strip() or "research_scout"
    step_provider = str(node.get("provider") or "").strip()
    if not step_provider and step_model.lower().startswith("openrouter/"):
        step_provider = "openrouter"
    return _ResearchStep(
        node=node, model=step_model, agent_id=step_agent_id, provider=step_provider,
        usage={"input_tokens": 0, "output_tokens": 0, "model": step_model},
    )


def _research_query(node: Dict[str, Any], upstream: Dict[str, Any]) -> str:
    query = str(node.get("query") or node.get("prompt") or "").strip()
    # Upstream-Kontext (z. B. Quell-Notizen der Campaign) anhaengen.
    extra = []
    for _nid, up in (upstream or {}).items():
        if isinstance(up, dict):
            txt = str(up.get("content") or up.get("synthesis") or "").strip()
            if txt:
                extra.append(txt[:2000])
    if extra:
        query = f"{query}\n\nZusaetzlicher Kontext:\n" + "\n---\n".join(extra[:4])
    return query


def _research_run_kwargs(step: _ResearchStep, llm_call: Callable[..., Dict[str, Any]]) -> Dict[str, Any]:
    node = step.node
    run_kwargs: Dict[str, Any] = {
        "max_rounds": max(1, min(4, int(node.get("max_rounds", 2)))),
        "max_pages": max(1, min(10, int(node.get("max_pages", 4)))),
        "depth": max(1, min(5, int(node.get("depth", 3)))),
        "llm_call": llm_call,
    }
    if step.model:
        run_kwargs["model"] = step.model
        run_kwargs["fast_model"] = step.model
    search_query = str(node.get("search_query") or "").strip()
    if search_query:
        run_kwargs["search_query"] = search_query
    if isinstance(node.get("engines"), list) and node.get("engines"):
        run_kwargs["engines"] = [str(e).strip() for e in node["engines"] if str(e).strip()]
    return run_kwargs


def _research_failure_reason(result: Dict[str, Any], sources: List[Any]) -> str:
    raw_reason = str(result.get("failure_reason") or "").strip()
    if raw_reason:
        return raw_reason
    if result.get("status") == "no_evidence" or not sources:
        return "keine Treffer gefunden"
    err_code = str(result.get("error_code") or result.get("synthesis_error_code") or result.get("status") or "").strip()
    return f"Modellfehler ({err_code})" if err_code else "Modellfehler (leere Synthese)"


def _research_source_lines(sources: List[Any]) -> List[str]:
    source_lines = []
    for idx, src in enumerate(sources[:12], start=1):
        if not isinstance(src, dict):
            continue
        title = str(src.get("title") or src.get("name") or "")[:120]
        url = str(src.get("url") or src.get("link") or "")[:200]
        domain = str(src.get("domain") or "")
        source_lines.append(f"[{idx}] {title} — {domain} — {url}")
    return source_lines


def _save_research_dossier(result: Dict[str, Any], query: str) -> str:
    """Batch D: Dossier aus dem strukturierten v2-Ergebnis schreiben.

    Gleicher Pfad wie run_research_mission_reflect. Fehler dürfen den
    Research-Knoten nicht scheitern lassen.
    """
    import research_engine_v2

    try:
        return str(research_engine_v2.save_dossier_for_result(result, query) or "")
    except Exception as exc:
        logger.debug("[WorkflowDAG] Research-Dossier nicht gespeichert: %s", exc)
        return ""
