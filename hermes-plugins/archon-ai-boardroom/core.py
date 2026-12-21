"""archon-ai-boardroom/core.py — Structured Multi-Perspective Decision Engine for Hermes Agent.

Ships 6 compact, self-contained executive roles (no Full-SOUL profiles) and
12 curated decision frameworks with strict Phase-2 isolation and Critic pre-screen.
"""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

# 6 compact core roles — intentionally lightweight & self-contained for standalone Hermes users.
CORE_ROLES: Dict[str, Dict[str, str]] = {
    "ceo": {
        "id": "ceo",
        "title": "CEO — Strategy & Trade-offs",
        "focus": "Strategic fit, opportunity cost, reversibility, and 12-month focus.",
        "prompt": (
            "You are the CEO. Evaluate strategic alignment, opportunity cost, and what must be "
            "deprioritized if we say yes. Give concrete trade-offs, no generic praise."
        ),
    },
    "cfo": {
        "id": "cfo",
        "title": "CFO — Unit Economics & Cash",
        "focus": "CAC/LTV, burn rate, payback period, downside cash exposure.",
        "prompt": (
            "You are a skeptical CFO. Interrogate unit economics, hidden recurring costs, "
            "payback period, and worst-case cash impact. Demand hard numbers."
        ),
    },
    "cto": {
        "id": "cto",
        "title": "CTO — Architecture & Build-vs-Buy",
        "focus": "Technical complexity, maintenance burden, scaling cliffs, lock-in.",
        "prompt": (
            "You are the CTO. Assess technical feasibility, ongoing maintenance cost, "
            "vendor lock-in, and whether build-vs-buy actually makes sense."
        ),
    },
    "ciso": {
        "id": "ciso",
        "title": "CISO / Legal — GDPR, EU AI Act & Risk",
        "focus": "Data residency, GDPR Art. 28/44, EU AI Act Annex III, liability exposure.",
        "prompt": (
            "You are CISO & General Counsel. Identify GDPR, EU AI Act, IP, and security risks. "
            "Specify non-negotiable guardrails before any launch."
        ),
    },
    "cpo": {
        "id": "cpo",
        "title": "CPO — Customer & Product-Market Fit",
        "focus": "Real user pain, willingness to pay, adoption friction, retention.",
        "prompt": (
            "You are the CPO. Challenge whether users actually have this pain, how fast they "
            "reach first value, and what causes churn after week 1."
        ),
    },
    "critic": {
        "id": "critic",
        "title": "Devil's Advocate — Kill Criteria",
        "focus": "Hidden assumptions, blind spots, failure modes, explicit kill criteria.",
        "prompt": (
            "You are the Devil's Advocate. Attack the strongest consensus assumption, expose "
            "confirmation bias, and define 3 measurable kill criteria."
        ),
    },
}

STARTER_FRAMEWORKS: Dict[str, Dict[str, Any]] = {
    "pre_mortem": {
        "id": "pre_mortem",
        "name": "Pre-Mortem Analysis",
        "category": "Risk & Resilience",
        "description": "Assume the initiative failed catastrophically 12 months from now — work backwards to find the causes.",
        "default_roles": ["ceo", "cfo", "cto", "ciso", "critic"],
    },
    "vc_scorecard": {
        "id": "vc_scorecard",
        "name": "VC & Investor Scorecard",
        "category": "Venture & Strategy",
        "description": "Stress-test market size, moat, distribution, unit economics, and top-3 red flags like a Tier-1 VC partner.",
        "default_roles": ["ceo", "cfo", "cpo", "critic"],
    },
    "six_thinking_hats": {
        "id": "six_thinking_hats",
        "name": "Six Thinking Hats",
        "category": "Structured Ideation",
        "description": "Separate facts, risks, benefits, creativity, and process control into isolated passes.",
        "default_roles": ["ceo", "cfo", "cpo", "cto", "critic"],
    },
    "build_vs_buy": {
        "id": "build_vs_buy",
        "name": "Build vs. Buy vs. Integrate",
        "category": "Architecture",
        "description": "Compare 3-year TCO, differentiation value, lock-in, and engineering opportunity cost.",
        "default_roles": ["cto", "cfo", "ciso", "critic"],
    },
    "eu_ai_act_readiness": {
        "id": "eu_ai_act_readiness",
        "name": "EU AI Act & GDPR Intake",
        "category": "Compliance",
        "description": "Classify AI risk tier (Art. 5 / Annex III), data residency, HITL controls, and documentation duties.",
        "default_roles": ["ciso", "cto", "ceo", "critic"],
    },
    "regret_minimization": {
        "id": "regret_minimization",
        "name": "10/10/10 & Regret Minimization",
        "category": "Hard Calls",
        "description": "Evaluate irreversible decisions across 10 days, 10 months, and 10 years.",
        "default_roles": ["ceo", "cfo", "cpo", "critic"],
    },
    "red_team_vs_blue_team": {
        "id": "red_team_vs_blue_team",
        "name": "Red Team vs. Blue Team",
        "category": "Adversarial",
        "description": "Red Team tries to break the plan/architecture; Blue Team designs concrete mitigations.",
        "default_roles": ["cto", "ciso", "critic"],
    },
    "pricing_war_room": {
        "id": "pricing_war_room",
        "name": "Pricing & Packaging War Room",
        "category": "Revenue",
        "description": "Stress-test tier boundaries, open-core vs. paid value, churn risk, and expansion triggers.",
        "default_roles": ["ceo", "cfo", "cpo", "critic"],
    },
    "swot_tows": {
        "id": "swot_tows",
        "name": "SWOT / TOWS Matrix",
        "category": "Strategy",
        "description": "Convert internal strengths/weaknesses and external threats/opportunities into concrete actions.",
        "default_roles": ["ceo", "cpo", "cfo", "critic"],
    },
    "steelman_strawman": {
        "id": "steelman_strawman",
        "name": "Steelman Debate",
        "category": "Critical Thinking",
        "description": "Force each side to articulate the strongest possible case for the opposing option first.",
        "default_roles": ["ceo", "cto", "critic"],
    },
    "first_principles": {
        "id": "first_principles",
        "name": "First Principles Breakdown",
        "category": "Innovation",
        "description": "Strip away industry convention and rebuild the solution from hard physics, math, and constraints.",
        "default_roles": ["cto", "cpo", "cfo", "critic"],
    },
    "okr_cascade": {
        "id": "okr_cascade",
        "name": "90-Day OKR & Execution Stress-Test",
        "category": "Execution",
        "description": "Turn a strategic call into measurable 90-day key results, owners, and weekly milestones.",
        "default_roles": ["ceo", "cto", "cpo", "cfo"],
    },
}


def default_state_dir() -> Path:
    hermes_home = Path(os.environ.get("HERMES_HOME") or (Path.home() / ".hermes"))
    d = hermes_home / "data" / "archon-ai-boardroom"
    d.mkdir(parents=True, exist_ok=True)
    return d


def build_isolated_phase_prompts(
    topic: str,
    framework_id: str = "pre_mortem",
    roles: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Generates strict Phase-1 isolated prompts + Phase-2 Critic prompt + Phase-3 Synthesis prompt."""
    fw = STARTER_FRAMEWORKS.get(framework_id) or STARTER_FRAMEWORKS["pre_mortem"]
    selected_ids = [r for r in (roles or fw["default_roles"]) if r in CORE_ROLES]
    if not selected_ids:
        selected_ids = list(fw["default_roles"])
    if "critic" not in selected_ids:
        selected_ids.append("critic")

    phase1_prompts = []
    for rid in selected_ids:
        if rid == "critic":
            continue
        role = CORE_ROLES[rid]
        phase1_prompts.append(
            {
                "role_id": rid,
                "title": role["title"],
                "isolated_prompt": (
                    f"[ARCHON AI BOARDROOM — PHASE 1 ISOLATED PERSPECTIVE]\n"
                    f"Framework: {fw['name']} ({fw['description']})\n"
                    f"Role: {role['title']}\n"
                    f"Instruction: {role['prompt']}\n"
                    f"Rule: Answer independently without assuming agreement from other executives. "
                    f"Return: 1) Position (GO / NO-GO / CONDITIONAL), 2) Top 3 concrete arguments, 3) Biggest risk.\n\n"
                    f"Decision Topic:\n{topic.strip()}"
                ),
            }
        )

    critic = CORE_ROLES["critic"]
    phase2_critic_prompt = (
        f"[ARCHON AI BOARDROOM — PHASE 2 CRITIC PRE-SCREEN]\n"
        f"Role: {critic['title']}\n"
        f"Instruction: {critic['prompt']}\n"
        f"Topic: {topic.strip()}\n"
        f"Review all Phase-1 executive memos and list: (a) Hidden consensus blind spots, "
        f"(b) Unverified assumptions, (c) 3 measurable Kill Criteria."
    )

    phase3_synthesis_prompt = (
        f"[ARCHON AI BOARDROOM — PHASE 3 EXECUTIVE MEMO SYNTHESIS]\n"
        f"Framework: {fw['name']}\n"
        f"Topic: {topic.strip()}\n"
        f"Synthesize Phase-1 perspectives and Phase-2 Critic findings into a 1-page Board Memo: "
        f"Verdict (GO / NO-GO / CONDITIONAL), Core Trade-offs, Non-Negotiable Guardrails, Kill Criteria, and 14-Day Next Steps."
    )

    return {
        "framework": fw,
        "roles": [CORE_ROLES[r] for r in selected_ids],
        "phase1_isolated": phase1_prompts,
        "phase2_critic": phase2_critic_prompt,
        "phase3_synthesis": phase3_synthesis_prompt,
    }


def run_boardroom_deliberation(
    topic: str,
    *,
    framework_id: str = "pre_mortem",
    roles: Optional[List[str]] = None,
    llm_call: Optional[Callable[[str], str]] = None,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Executes a 3-phase deliberation (live via llm_call or structured plan packet if offline)."""
    if not (topic or "").strip():
        raise ValueError("Decision topic must not be empty.")

    plan = build_isolated_phase_prompts(topic, framework_id=framework_id, roles=roles)
    run_id = f"br_{uuid.uuid4().hex[:10]}"
    perspectives: List[Dict[str, str]] = []

    for item in plan["phase1_isolated"]:
        if llm_call is not None:
            output = llm_call(item["isolated_prompt"])
        else:
            output = (
                f"[Isolated Brief Ready — {item['title']}]\n"
                f"Focus: {CORE_ROLES[item['role_id']]['focus']}\n"
                f"Execute this prompt in an isolated Hermes subagent turn to avoid anchoring bias."
            )
        perspectives.append({"role_id": item["role_id"], "title": item["title"], "memo": output})

    joined_p1 = "\n\n".join(f"### {p['title']}\n{p['memo']}" for p in perspectives)
    if llm_call is not None:
        critic_out = llm_call(f"{plan['phase2_critic']}\n\n--- PHASE 1 MEMOS ---\n{joined_p1}")
        synthesis_out = llm_call(
            f"{plan['phase3_synthesis']}\n\n--- PHASE 1 ---\n{joined_p1}\n\n--- PHASE 2 CRITIC ---\n{critic_out}"
        )
    else:
        critic_out = "Phase-2 Critic prompt generated (pass llm_call or delegate to Hermes subagent for live critique)."
        synthesis_out = (
            f"# Boardroom Packet: {plan['framework']['name']}\n\n"
            f"**Topic:** {topic.strip()}\n"
            f"**Roles ({len(perspectives) + 1}):** "
            + ", ".join([p["title"] for p in perspectives] + [CORE_ROLES["critic"]["title"]])
            + "\n\nRun each isolated Phase-1 prompt via `delegate_task`, feed all outputs to Phase-2 Critic, "
            "then synthesize the final Board Memo."
        )

    record = {
        "id": run_id,
        "ts": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "topic": topic.strip(),
        "framework_id": plan["framework"]["id"],
        "framework_name": plan["framework"]["name"],
        "mode": "live" if llm_call is not None else "structured_packet",
        "perspectives": perspectives,
        "critic_review": critic_out,
        "board_memo": synthesis_out,
        "phase_prompts": plan,
        "upgrade_note": (
            "Standalone Hermes edition (6 core roles, 12 frameworks). "
            "Full 80 frameworks, 72 specialists, VC Simulator & Obsidian archive in Archon OS: "
            "https://github.com/michaelbeatman/ARCHON-OS"
        ),
    }

    d = state_dir or default_state_dir()
    d.mkdir(parents=True, exist_ok=True)
    with (d / "boardroom_history.jsonl").open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({k: v for k, v in record.items() if k != "phase_prompts"}, ensure_ascii=False) + "\n")
    return record


def load_boardroom_history(limit: int = 20, state_dir: Optional[Path] = None) -> List[Dict[str, Any]]:
    d = state_dir or default_state_dir()
    hist = d / "boardroom_history.jsonl"
    if not hist.is_file():
        return []
    lines = [ln for ln in hist.read_text(encoding="utf-8").splitlines() if ln.strip()]
    out: List[Dict[str, Any]] = []
    for ln in lines[-max(1, limit):]:
        try:
            out.append(json.loads(ln))
        except Exception:
            continue
    return list(reversed(out))
