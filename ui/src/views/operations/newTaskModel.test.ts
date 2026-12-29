import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_NEW_TASK_DRAFT,
  applyPlaybookToDraft,
  applyPresetToDraft,
  buildTaskCreatePayload,
  draftToPreset,
  filterProfilesByTeam,
  parseEuro,
  type NewTaskDraft,
  type TaskFieldReadiness,
} from "./newTaskModel.ts";

const ALL_READY: TaskFieldReadiness = {
  require_hitl: true,
  tool_preset: true,
  depends_on: true,
  cron_schedule: true,
  reasoning_effort: true,
  cost_limit_eur: true,
  attachment: true,
  allow_autonomous_hiring: true,
};

const FULL_DRAFT: NewTaskDraft = {
  title: "  M&A Analyse Q4  ",
  body: "Wettbewerber vergleichen",
  priority: "2",
  team_id: "team_strategy",
  assignee: "ceo_agent",
  provider_override: "openrouter",
  model_override: "anthropic/claude-sonnet-4",
  reasoning_effort: "high",
  tool_preset: "research",
  cost_limit_eur: "2,50",
  due_date: "2026-12-31",
  cron_schedule: "0 9 * * 1",
  depends_on: "TASK-0042",
  require_hitl: true,
  allow_autonomous_hiring: true,
  decompose: true,
};

test("buildTaskCreatePayload maps every field and appends the attachment note", () => {
  assert.deepEqual(buildTaskCreatePayload(FULL_DRAFT, "uploads/briefing.pdf", ALL_READY), {
    title: "M&A Analyse Q4",
    body: "Wettbewerber vergleichen\n\n[Datei angehängt: uploads/briefing.pdf]",
    column: "todo",
    priority: 2,
    team_id: "team_strategy",
    assignee: "ceo_agent",
    provider_override: "openrouter",
    model_override: "anthropic/claude-sonnet-4",
    reasoning_effort: "high",
    tool_preset: "research",
    cost_limit_eur: 2.5,
    due_date: "2026-12-31",
    cron_schedule: "0 9 * * 1",
    depends_on: "TASK-0042",
    require_hitl: true,
    allow_autonomous_hiring: true,
    decompose: true,
  });
});

test("buildTaskCreatePayload never sends fields that have no effect yet", () => {
  const none = Object.fromEntries(Object.keys(ALL_READY).map((key) => [key, false])) as unknown as TaskFieldReadiness;
  const payload = buildTaskCreatePayload(FULL_DRAFT, "uploads/briefing.pdf", none);
  assert.equal(payload.body, "Wettbewerber vergleichen");
  for (const key of ["require_hitl", "tool_preset", "depends_on", "cron_schedule", "reasoning_effort", "cost_limit_eur", "allow_autonomous_hiring"]) {
    assert.equal(key in payload, false, key);
  }
});

test("without a model the provider is left to Archon as well", () => {
  const payload = buildTaskCreatePayload({ ...EMPTY_NEW_TASK_DRAFT, title: "Minimal", provider_override: "google" });
  assert.equal(payload.title, "Minimal");
  assert.equal(payload.model_override, null);
  assert.equal(payload.provider_override, null);
  assert.equal(payload.assignee, null);
  assert.equal(payload.team_id, null);
  assert.equal(payload.due_date, null);
});

test("reasoning effort is only sent for OpenRouter models", () => {
  const draft = { ...FULL_DRAFT, provider_override: "omniroute" };
  assert.equal(buildTaskCreatePayload(draft, null, ALL_READY).reasoning_effort, null);
});

test("parseEuro accepts comma and point and rejects everything else", () => {
  assert.equal(parseEuro("1,50"), 1.5);
  assert.equal(parseEuro(" 2.25 "), 2.25);
  for (const bad of ["", "0", "-1", "abc", "1.000,50", "1e3"]) {
    assert.equal(parseEuro(bad), null, bad);
  }
});

test("applyPresetToDraft understands presets saved by the old dialog", () => {
  const legacy = {
    name: "Wochenreport",
    title: "Wochenreport erstellen",
    column: "in_progress",
    priority: "3",
    provider: "omniroute",
    model: "auto/best",
    soul_mode: "full",
    tool_preset: "erp" as const,
    token_budget: "25000",
    cost_limit_usd: "1.25",
    require_hitl: true,
    decompose: true,
  };
  const next = applyPresetToDraft(EMPTY_NEW_TASK_DRAFT, legacy);
  assert.deepEqual(Object.keys(next).sort(), Object.keys(EMPTY_NEW_TASK_DRAFT).sort());
  assert.equal(next.title, "Wochenreport erstellen");
  assert.equal(next.priority, "2");
  assert.equal(next.tool_preset, "erp");
  assert.equal(next.cost_limit_eur, "1,15");
  assert.equal(next.require_hitl, true);
  assert.equal(next.decompose, true);
});

test("a saved preset restores the same draft", () => {
  const restored = applyPresetToDraft(EMPTY_NEW_TASK_DRAFT, draftToPreset("Test", FULL_DRAFT));
  assert.deepEqual(restored, { ...FULL_DRAFT, title: "M&A Analyse Q4", due_date: "", depends_on: "" });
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
