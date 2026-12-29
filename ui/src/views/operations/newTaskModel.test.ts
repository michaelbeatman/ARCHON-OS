import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_NEW_TASK_DRAFT,
  applyPlaybookToDraft,
  applyPresetToDraft,
  buildTaskCreatePayload,
  filterProfilesByTeam,
} from "./newTaskModel.ts";

test("buildTaskCreatePayload maps all 20 backend fields and appends attachment note", () => {
  const payload = buildTaskCreatePayload(
    {
      ...EMPTY_NEW_TASK_DRAFT,
      title: "  M&A Analyse Q4  ",
      body: "Wettbewerber vergleichen",
      column: "in_progress",
      priority: "2",
      team_id: "team_strategy",
      assignee: "ceo_agent",
      provider_override: "openrouter",
      model_override: "anthropic/claude-sonnet-4",
      reasoning_effort: "high",
      soul_mode: "pro",
      tool_preset: "research",
      token_budget: "50000",
      cost_limit_usd: "2.5",
      due_date: "2026-12-31",
      cron_schedule: "0 9 * * 1",
      depends_on: "TASK-0042",
      require_hitl: true,
      allow_autonomous_hiring: true,
      trusted_input: true,
      decompose: true,
    },
    "uploads/briefing.pdf",
  );

  assert.equal(payload.title, "M&A Analyse Q4");
  assert.equal(payload.body, "Wettbewerber vergleichen\n\n[Datei angehängt: uploads/briefing.pdf]");
  assert.equal(payload.column, "in_progress");
  assert.equal(payload.priority, 2);
  assert.equal(payload.team_id, "team_strategy");
  assert.equal(payload.assignee, "ceo_agent");
  assert.equal(payload.provider_override, "openrouter");
  assert.equal(payload.model_override, "anthropic/claude-sonnet-4");
  assert.equal(payload.reasoning_effort, "high");
  assert.equal(payload.soul_mode, "pro");
  assert.equal(payload.tool_preset, "research");
  assert.equal(payload.token_budget, 50000);
  assert.equal(payload.cost_limit_usd, 2.5);
  assert.equal(payload.due_date, "2026-12-31");
  assert.equal(payload.cron_schedule, "0 9 * * 1");
  assert.equal(payload.depends_on, "TASK-0042");
  assert.equal(payload.require_hitl, true);
  assert.equal(payload.allow_autonomous_hiring, true);
  assert.equal(payload.trusted_input, true);
  assert.equal(payload.decompose, true);
});

test("buildTaskCreatePayload omits blank optional fields cleanly", () => {
  const payload = buildTaskCreatePayload({
    ...EMPTY_NEW_TASK_DRAFT,
    title: "Minimal",
  });
  assert.equal(payload.title, "Minimal");
  assert.equal(payload.token_budget, null);
  assert.equal(payload.cost_limit_usd, null);
  assert.equal(payload.assignee, null);
  assert.equal(payload.team_id, null);
  assert.equal(payload.depends_on, null);
});

test("applyPresetToDraft overlays saved preset onto current draft", () => {
  const next = applyPresetToDraft(EMPTY_NEW_TASK_DRAFT, {
    name: "Wochenreport",
    title: "Wochenreport erstellen",
    body: "KPIs zusammenfassen",
    column: "todo",
    priority: "1",
    team_id: "team_operations",
    assignee: "ops_lead",
    provider: "omniroute",
    model: "auto/best",
    reasoning: "medium",
    soul_mode: "full",
    tool_preset: "erp",
    token_budget: "25000",
    cost_limit_usd: "1.25",
    cron_schedule: "0 9 * * 1",
    require_hitl: true,
    allow_autonomous_hiring: false,
    decompose: true,
  });

  assert.equal(next.title, "Wochenreport erstellen");
  assert.equal(next.soul_mode, "full");
  assert.equal(next.tool_preset, "erp");
  assert.equal(next.token_budget, "25000");
  assert.equal(next.cost_limit_usd, "1.25");
  assert.equal(next.require_hitl, true);
  assert.equal(next.decompose, true);
});

test("applyPlaybookToDraft formats variables and steps into task body", () => {
  const next = applyPlaybookToDraft(EMPTY_NEW_TASK_DRAFT, {
    id: "pb-1",
    title: "Due Diligence",
    category: "M&A",
    variables: ["company", "quarter"],
    steps: [
      { order: 1, title: "Bilanz prüfen", agent_id: "cfo", prompt_template: "Prüfe {{company}}" },
    ],
  });
  assert.equal(next.title, "Due Diligence");
  assert.match(next.body, /Variablen: \{\{company\}\}, \{\{quarter\}\}/);
  assert.match(next.body, /### Schritt 1: Bilanz prüfen \(Agent: cfo\)/);
});

test("filterProfilesByTeam returns matching team profiles or all profiles if team empty", () => {
  const profiles = [
    { id: "a1", name: "Tech Lead", team_id: "team_tech", category: "Software" },
    { id: "a2", name: "Legal Counsel", team_id: "team_legal", category: "Recht" },
  ];
  assert.equal(filterProfilesByTeam(profiles, "").length, 2);
  assert.deepEqual(
    filterProfilesByTeam(profiles, "team_tech").map((p) => p.id),
    ["a1"],
  );
});
