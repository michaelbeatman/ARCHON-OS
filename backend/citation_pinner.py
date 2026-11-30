"""
backend/citation_pinner.py
Paket 2 (Feature 10): Automatisches Citation- & Quellen-Pinning.
Verknüpft Sätze/Faktenaussagen einer Agenten-Antwort automatisch mit den genutzten Wissensquellen
(`[Quelle: DOC-ID]`), berechnet die Beleg-Abdeckungsquote (`citation_coverage_pct`) und hängt
bei Bedarf ein strukturiertes Quellenverzeichnis an, um Halluzinationen auszuschließen.
"""

import hashlib
import re
from typing import Dict, Any, List, Optional


def _get_cfg() -> Dict[str, Any]:
    try:
        from backend.autonomy_settings import get_module_config
        return get_module_config("citation_pinning")
    except Exception:
        return {
            "enabled": True,
            "require_inline_citations": True,
            "min_citation_coverage_pct": 60,
            "auto_append_sources_footer": True
        }


_STOPWORDS = frozenset({
    "der", "die", "das", "und", "ist", "sind", "ein", "eine", "einer", "eines",
    "mit", "auf", "für", "von", "zu", "im", "in", "den", "dem", "des", "dass",
    "da", "wie", "nicht", "kein", "keine", "oder", "aber", "bei", "aus", "vor",
    "auch", "sich", "es", "er", "sie", "wir", "ihr", "the", "and", "is", "are",
    "a", "an", "of", "to", "for", "on", "with",
})


def _evidence_tokens(text: str) -> set[str]:
    """N12-F05: Stopwörter zählen nicht; Zahlen nur bei exaktem Treffer."""
    lower = str(text or "").lower()
    tokens: set[str] = set()
    for token in re.findall(r"[a-zA-Z0-9äöüßÄÖÜ_\-]{3,}", lower):
        if token in _STOPWORDS:
            continue
        if token.isdigit():
            if f" {token} " in f" {lower} ":
                tokens.add(token)
            continue
        tokens.add(token)
    return tokens


def _resolve_verified_source(src: Dict[str, Any]) -> Optional[Dict[str, str]]:
    """N12-F03: eine Quelle zaehlt NUR mit SSOT-Nachweis.

    Der Aufrufer darf weder `content` noch `doc_id` selbst erfinden: es braucht
    eine explizite Dokument-ID, einen `content_sha256` und einen Treffer im
    verschluesselten Memory-Vault (SSOT) mit exakt gleichem Inhaltshash.
    """
    raw_id = src.get("doc_id") or src.get("id")
    doc_id = str(raw_id or "").strip()
    if not doc_id or doc_id.upper().startswith("SRC-"):
        return None
    digest = str(src.get("content_sha256") or src.get("sha256") or "").strip().lower()
    if not re.fullmatch(r"[0-9a-f]{64}", digest):
        return None
    namespace = str(src.get("namespace") or "documents").strip() or "documents"
    try:
        from backend import offline_memory_vault as ovm

        hits = ovm.recall_memory(namespace, doc_id, top_k=25) or []
    except Exception:
        return None
    for hit in hits:
        if str(hit.get("id") or "") != doc_id:
            continue
        content = str(hit.get("content") or "")
        hit_digest = str(hit.get("sha256") or hit.get("content_sha256") or "")
        if not hit_digest:
            hit_digest = hashlib.sha256(content.encode("utf-8")).hexdigest()
        if hit_digest.lower() != digest or not content:
            continue
        verified_title = str(hit.get("title") or doc_id)
        claimed_title = str(src.get("title") or "").strip()
        # N12-F03: der Titel kommt ausschliesslich aus dem verifizierten
        # Vault-Hit. Ein fremder Titel darf keine Aussage "belegen".
        if claimed_title and hit.get("title") and claimed_title != verified_title:
            return {
                "doc_id": doc_id, "title": "", "content": content,
                "rejected": True, "reason": "title_unverified",
            }
        return {
            "doc_id": doc_id, "title": verified_title, "content": content,
            "rejected": False,
        }
    return None


class CitationPinner:
    def pin_citations(self, response_text: str, sources: List[Dict[str, Any]]) -> Dict[str, Any]:
        cfg = _get_cfg()
        enabled = bool(cfg.get("enabled", True))
        # B7/D12: ein deaktivierter Pinner bewertet keine Policy und darf
        # niemals "meets_policy: True" behaupten.
        if not enabled:
            return {
                "enabled": False,
                "annotated_response": response_text,
                "citation_coverage_pct": 0.0,
                "meets_policy": False,
                "policy_evaluated": False,
                "error_code": "PINNING_DISABLED",
                "status": "PINNING_DISABLED",
                "citations_pinned": 0
            }
        # B7/D12: eine Antwort OHNE Quellen ist eine Datenluecke, keine
        # 100 %-Belegabdeckung. Eigener Branch, damit dieser Fall nie in den
        # normalen Coverage-Pfad (und dessen meets_policy=True) faellt.
        if not sources:
            return {
                "enabled": True,
                "annotated_response": response_text,
                "citation_coverage_pct": 0.0,
                "meets_policy": False,
                "policy_evaluated": True,
                "error_code": "NO_SOURCES",
                "status": "NO_SOURCES",
                "citations_pinned": 0
            }

        min_cov = float(cfg.get("min_citation_coverage_pct", 60))
        require_inline = bool(cfg.get("require_inline_citations", True))
        append_footer = bool(cfg.get("auto_append_sources_footer", True))

        # N12-F03: Quellen werden gegen die SSOT aufgelöst. Selbst gelieferter
        # `content` oder eine erfundene `doc_id` zählt nicht als Beleg.
        source_profiles = []
        rejected_sources = 0
        for src in sources:
            verified = _resolve_verified_source(src)
            if not verified or verified.get("rejected"):
                rejected_sources += 1
                continue
            doc_id = verified["doc_id"]
            title = verified["title"]
            content = verified["content"]
            tokens = _evidence_tokens(f"{title} {content}")
            source_profiles.append({
                "doc_id": doc_id,
                "title": title,
                "tokens": tokens
            })

        if not source_profiles:
            return {
                "enabled": True,
                "annotated_response": response_text,
                "citation_coverage_pct": 0.0,
                "meets_policy": False,
                "policy_evaluated": True,
                "error_code": "NO_VERIFIED_SOURCES",
                "status": "NO_VERIFIED_SOURCES",
                "citations_pinned": 0,
                "verified_sources": 0,
                "rejected_sources": max(rejected_sources, len(sources)),
            }

        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", response_text.strip()) if s.strip()]
        annotated_sentences = []
        cited_sentences_count = 0
        used_sources = {}

        for sent in sentences:
            s_tokens = _evidence_tokens(sent)
            best_src = None
            best_overlap = 0
            for sp in source_profiles:
                overlap = len(s_tokens & set(sp["tokens"]))
                if overlap > best_overlap:
                    best_overlap = overlap
                    best_src = sp

            required_overlap = max(2, int(0.2 * len(s_tokens)))
            if best_src and best_overlap >= required_overlap:
                cited_sentences_count += 1
                used_sources[best_src["doc_id"]] = best_src["title"]
                if require_inline and f"[Quelle: {best_src['doc_id']}]" not in sent:
                    sent = f"{sent} [Quelle: {best_src['doc_id']}]"
            annotated_sentences.append(sent)

        coverage_pct = round((cited_sentences_count / max(1, len(sentences))) * 100, 1)
        final_text = " ".join(annotated_sentences)

        if append_footer and used_sources:
            footer_lines = ["\n\n### Verifizierte Quellen-Belege (Citation Pinning):"]
            for did, dtitle in used_sources.items():
                footer_lines.append(f"- **[{did}]** {dtitle}")
            final_text += "\n".join(footer_lines)

        return {
            "enabled": enabled,
            "total_sentences": len(sentences),
            "cited_sentences": cited_sentences_count,
            "citation_coverage_pct": coverage_pct,
            "min_required_coverage_pct": min_cov,
            "meets_policy": coverage_pct >= min_cov,
            "policy_evaluated": True,
            "verified_sources": len(source_profiles),
            "used_sources": used_sources,
            "annotated_response": final_text
        }


citation_pinner = CitationPinner()
