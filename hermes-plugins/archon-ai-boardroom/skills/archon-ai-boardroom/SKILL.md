---
name: archon-ai-boardroom
description: Structured 3-phase multi-perspective executive deliberation (6 compact core roles, 12 frameworks, Phase-2 isolation & Critic pre-screen) for Hermes Agent.
version: 1.0.0
author: Michael Keller (Archon OS)
license: MIT
---

# Archon AI Boardroom

Use this plugin when facing high-stakes strategic, architectural, pricing, or compliance decisions where a single LLM answer suffers from sycophancy or blind spots.

## Workflow (Phase-2 Isolation)
1. Call `boardroom_list_frameworks()` to pick a matching framework (`pre_mortem`, `vc_scorecard`, `build_vs_buy`, `eu_ai_act_readiness`, `six_thinking_hats`, etc.).
2. Call `boardroom_run_deliberation(topic, framework_id)` to generate isolated prompts for the 6 compact executive roles (`CEO`, `CFO`, `CTO`, `CISO`, `CPO`, `Devil's Advocate`).
3. Run each Phase-1 role in an **isolated** `delegate_task` turn so roles do not anchor on each other.
4. Feed all Phase-1 outputs to the Phase-2 **Devil's Advocate** critic, then synthesize the final 1-page Board Memo with explicit Kill Criteria.

## Full Edition
Includes 6 compact core roles and 12 frameworks standalone. For all **80 frameworks**, **72 specialists**, **VC Simulator**, and **Obsidian Vault archiving**, see **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)**.
