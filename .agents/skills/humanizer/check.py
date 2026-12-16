#!/usr/bin/env python3
"""check.py — Heuristik-Radar für Wikipedias „Signs of AI writing“ (humanizer-Skill).

Listet die inhaltlichen KI-Erzählmuster eines Textes mit Zeilennummer und
Beispiel. Kein Detektor, kein Urteil: nur ein Radar für die Überarbeitung.

Usage:
    python check.py entwurf.txt
    python check.py entwurf.txt --json
    python check.py entwurf.txt --fail-on-high     # Exit 1, wenn High-Findings bleiben
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import List, Optional

# (id, severity, pattern, hinweis)
RULES = [
    (
        "significance_puffery", "high",
        re.compile(
            r"(markiert (einen )?(Wendepunkt|Meilenstein)|\bWendepunkt\b|\bMeilenstein\b|"
            r"ein (bedeutender|wichtiger|entscheidender) Schritt|spiegelt (die )?breitere|"
            r"unterstreicht (die )?Bedeutung|steht für einen Wandel|symbolisiert|"
            r"marking a pivotal|reflects broader|underscores its importance|"
            r"is a testament to|stands as a testament|key turning point|evolving landscape)",
            re.IGNORECASE,
        ),
        "Bedeutung aufwerten ohne Beleg: streichen oder durch eine konkrete Folge ersetzen.",
    ),
    (
        "superficial_analysis", "medium",
        re.compile(
            r"((unterstreicht|reflektiert|verdeutlicht|zeigt|belegt),?\s+(wie\s+)?"
            r"(wichtig|bedeutend|einzigartig|eng verbunden)|highlighting how|"
            r"emphasizing how|ensuring that|reflecting how)",
            re.IGNORECASE,
        ),
        "Oberflächliche Analyse: nur stehen lassen, wenn eine Zahl oder Quelle folgt.",
    ),
    (
        "vague_attribution", "high",
        re.compile(
            r"\b(Experten|Beobachter|Kritiker|mehrere Quellen|Industrieberichte|"
            r"Studien zeigen|Fachleute)\b|"
            r"\b(Experts (say|argue|note)|Observers (have )?(noted|cited)|"
            r"Industry reports|Some critics argue|several sources)\b",
            re.IGNORECASE,
        ),
        "Vage Zuschreibung: Namen, Publikation und Datum nennen oder streichen.",
    ),
    (
        "negative_parallelism", "high",
        re.compile(
            r"(nicht nur\s+[^.,;!?]{2,70}?,?\s+sondern (auch\s+)?|"
            r"not only\s+[^.,;!?]{2,70}?\s+but (also\s+)?|"
            r"es ist nicht\s+[^.,;!?]{2,70}?(,|–|—|-)\s*(es )?ist\s|"
            r"it['’]s not\s+[^.,;!?]{2,70}?(,|–|—|-)\s*it['’]s\s)",
            re.IGNORECASE,
        ),
        "Negative Parallelism: als direkte Aussage umformulieren.",
    ),
    (
        "rule_of_three", "medium",
        re.compile(r"\b\w+,\s+\w+,\s+(und|and)\s+\w+", re.IGNORECASE),
        "Rule of Three: drei Glieder auf zwei oder eines kürzen, wenn es nur Rhythmus ist.",
    ),
    (
        "outline_conclusion", "high",
        re.compile(
            r"(Trotz (dieser|der) Herausforderungen|Herausforderungen und (Ausblick|Chancen)|"
            r"Blick in die Zukunft|Challenges and (Legacy|Future)|Future Outlook|"
            r"Despite (these|its) challenges)",
            re.IGNORECASE,
        ),
        "Outline-Fazit: durch konkrete nächste Schritte oder messbare Folgen ersetzen.",
    ),
    (
        "em_dash", "medium",
        re.compile(r"—"),
        "Em-Dash: durch Komma, Punkt oder Klammer ersetzen (Wikipedia-Tell).",
    ),
    (
        "transition_opener", "low",
        re.compile(r"(^|[.!?]\s+)(Darüber hinaus|Zudem|Insgesamt|Letztlich|Ferner)\b|(^|[.!?]\s+)(Moreover|Furthermore|Additionally|Overall)\b"),
        "Übergangsfloskel am Satzanfang: streichen, wenn der Anschluss ohne sie trägt.",
    ),
]

# Übernutzte Wörter (Wikipedia-Liste, gekürzt) – nur ab einer Dichte von 4 pro 1000 Wörtern.
AI_VOCAB = [
    "delve", "leverage", "robust", "seamless", "crucial", "pivotal", "tapestry", "testament",
    "vibrant", "intricate", "meticulous", "foster", "garner", "underscore", "showcase",
    "enhance", "enduring", "interplay", "realm", "holistic", "paradigm", "unlock", "elevate",
    "empower", "streamline", "cutting-edge", "state-of-the-art", "game-changer", "comprehensive",
    "eintauchen", "entscheidend", "nahtlos", "umfassend", "bahnbrechend", "vielfältig",
    "Landschaft", "Zeugnis", "hervorheben", "ermöglichen", "entfesseln", "revolutionär",
]
_VOCAB_RE = re.compile(r"\b(" + "|".join(re.escape(w) for w in AI_VOCAB) + r")\b", re.IGNORECASE)
_VOCAB_DENSITY_THRESHOLD = 4.0  # Treffer pro 1000 Wörter


def analyze(text: str) -> dict:
    """Wertet ``text`` gegen die Muster aus und liefert ein Dict mit Findings."""
    lines = str(text or "").splitlines()
    findings: list[dict[str, object]] = []
    for rule_id, severity, pattern, note in RULES:
        hits = []
        for lineno, line in enumerate(lines, 1):
            for m in pattern.finditer(line):
                hits.append({"line": lineno, "match": m.group(0)[:90], "text": line.strip()[:160]})
        if hits:
            findings.append({
                "id": rule_id, "severity": severity, "count": len(hits),
                "note": note, "hits": hits[:5],
            })

    words = len(re.findall(r"\w+", text or ""))
    vocab_hits = _VOCAB_RE.findall(text or "")
    density = (len(vocab_hits) / words * 1000.0) if words else 0.0
    if density >= _VOCAB_DENSITY_THRESHOLD:
        findings.append({
            "id": "ai_vocabulary", "severity": "medium", "count": len(vocab_hits),
            "note": f"Übernutzte Wörter: {density:.1f} pro 1000 Wörter (Schwelle {_VOCAB_DENSITY_THRESHOLD}).",
            "hits": [{"line": None, "match": w, "text": ""} for w in vocab_hits[:5]],
        })

    order = {"high": 0, "medium": 1, "low": 2}
    def _sort_key(f: dict[str, object]) -> tuple[int, int, str]:
        hits = f.get("hits")
        return (order.get(str(f["severity"]), 9), -(len(hits) if isinstance(hits, list) else 0), str(f["id"]))

    findings.sort(key=_sort_key)
    return {
        "chars": len(text or ""),
        "words": words,
        "high": sum(1 for f in findings if f["severity"] == "high"),
        "medium": sum(1 for f in findings if f["severity"] == "medium"),
        "low": sum(1 for f in findings if f["severity"] == "low"),
        "findings": findings,
    }


def render(report: dict) -> str:
    lines = [
        f"Wörter: {report['words']} · Zeichen: {report['chars']} · "
        f"High: {report['high']} · Medium: {report['medium']} · Low: {report['low']}",
    ]
    if not report["findings"]:
        lines.append("Keine Muster gefunden.")
        return "\n".join(lines)
    for f in report["findings"]:
        lines.append("")
        lines.append(f"[{f['severity'].upper()}] {f['id']} ({f['count']}x) — {f['note']}")
        for h in f["hits"]:
            loc = f"Zeile {h['line']}: " if h.get("line") else ""
            lines.append(f"  - {loc}„{h['match']}“")
    return "\n".join(lines)


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Radar für Wikipedias „Signs of AI writing“.")
    parser.add_argument("path", help="Textdatei (oder '-' für stdin)")
    parser.add_argument("--json", action="store_true", help="Rohbericht als JSON ausgeben")
    parser.add_argument("--fail-on-high", action="store_true", help="Exit 1 bei High-Findings")
    args = parser.parse_args(argv)

    text = sys.stdin.read() if args.path == "-" else Path(args.path).read_text(encoding="utf-8", errors="replace")
    report = analyze(text)
    print(json.dumps(report, indent=2, ensure_ascii=False) if args.json else render(report))
    return 1 if (args.fail_on_high and report["high"]) else 0


if __name__ == "__main__":
    sys.exit(main())
