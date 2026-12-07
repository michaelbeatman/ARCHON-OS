"""M117 — Typisierte ``decide``-Knoten im DAG via JEV-Router (ohne JSON-Repair).

Unterstuetzt drei strikt typisierte Entscheidungsmodi:
  - ``boolean`` : Ja/Nein-Entscheidung mit Konfidenz-Schwellenwert ``threshold``
  - ``choice``  : Exakte Auswahl aus ``options: list[str]``
  - ``scale``   : Numerische Skala ``[min_val, max_val]`` mit Branch-Schwellenwert

Wertet zuerst rein deterministisch (0 Tokens, < 1 ms) ueber Regeln/Keywords und
optional ``jev_router.classify_prompt`` aus — kein fragiles LLM-JSON-Parsing noetig.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Dict, List, Literal, Optional, Sequence

DecideMode = Literal["boolean", "choice", "scale"]

_POSITIVE_MARKERS = frozenset({
    "ja", "yes", "true", "ok", "approved", "approve", "freigeben", "freigegeben",
    "pass", "passed", "go", "accept", "accepted", "erlaubt", "valid", "gruen",
})
_NEGATIVE_MARKERS = frozenset({
    "nein", "no", "false", "deny", "denied", "reject", "rejected", "ablehnen",
    "abgelehnt", "fail", "failed", "stop", "stopp", "block", "blocked", "kritisch", "rot",
})


@dataclass(frozen=True)
class DecideResult:
    mode: DecideMode
    decision: Any
    branch: str
    confidence: float
    reason: str
    tokens_used: int = 0

    def as_dict(self) -> Dict[str, Any]:
        return {
            "mode": self.mode,
            "decision": self.decision,
            "branch": self.branch,
            "confidence": round(self.confidence, 4),
            "reason": self.reason,
            "tokens_used": self.tokens_used,
        }


def _tokens(text: str) -> List[str]:
    return re.findall(r"[a-zA-Z0-9äöüßÄÖÜ_\-]+", (text or "").lower())


def evaluate_decide_node(
    *,
    mode: DecideMode,
    input_text: str,
    options: Optional[Sequence[str]] = None,
    threshold: float = 0.5,
    min_val: float = 0.0,
    max_val: float = 10.0,
    true_branch: str = "yes",
    false_branch: str = "no",
    default_branch: str = "fallback",
) -> DecideResult:
    """Wertet einen typisierten DAG-``decide``-Knoten deterministisch aus."""
    raw = str(input_text or "").strip()
    toks = _tokens(raw)

    if mode == "boolean":
        pos = sum(1 for t in toks if t in _POSITIVE_MARKERS)
        neg = sum(1 for t in toks if t in _NEGATIVE_MARKERS)
        total = pos + neg
        if total == 0:
            return DecideResult(
                mode="boolean",
                decision=False,
                branch=false_branch,
                confidence=0.0,
                reason="no_boolean_signal_fail_closed",
            )
        score = pos / float(total)
        is_true = score >= float(threshold)
        return DecideResult(
            mode="boolean",
            decision=is_true,
            branch=true_branch if is_true else false_branch,
            confidence=score if is_true else (1.0 - score),
            reason=f"boolean_score={score:.2f} (pos={pos}, neg={neg}, threshold={threshold})",
        )

    if mode == "choice":
        clean_opts = [str(o).strip() for o in (options or []) if str(o).strip()]
        if not clean_opts:
            raise ValueError("decide(mode='choice') benoetigt mindestens eine Option.")
        low_raw = raw.lower()
        best_opt: Optional[str] = None
        best_score = 0.0
        tok_set = set(toks)
        for opt in clean_opts:
            opt_low = opt.lower()
            if opt_low == low_raw:
                return DecideResult(
                    mode="choice",
                    decision=opt,
                    branch=opt,
                    confidence=1.0,
                    reason="exact_option_match",
                )
            opt_toks = set(_tokens(opt_low))
            overlap = len(opt_toks & tok_set) / max(1, len(opt_toks))
            if opt_low in low_raw:
                overlap = max(overlap, 0.85)
            if overlap > best_score:
                best_score = overlap
                best_opt = opt

        if best_opt is not None and best_score >= float(threshold):
            return DecideResult(
                mode="choice",
                decision=best_opt,
                branch=best_opt,
                confidence=best_score,
                reason=f"choice_overlap={best_score:.2f}",
            )
        return DecideResult(
            mode="choice",
            decision=None,
            branch=default_branch,
            confidence=best_score,
            reason=f"below_threshold ({best_score:.2f} < {threshold})",
        )

    if mode == "scale":
        nums = re.findall(r"-?\d+(?:[.,]\d+)?", raw)
        if not nums:
            return DecideResult(
                mode="scale",
                decision=None,
                branch=default_branch,
                confidence=0.0,
                reason="no_numeric_value_found",
            )
        val = float(nums[0].replace(",", "."))
        clamped = max(float(min_val), min(float(max_val), val))
        passed = clamped >= float(threshold)
        return DecideResult(
            mode="scale",
            decision=clamped,
            branch=true_branch if passed else false_branch,
            confidence=1.0,
            reason=f"scale_value={clamped} (threshold={threshold})",
        )

    raise ValueError(f"Unbekannter decide-Modus: {mode}")
