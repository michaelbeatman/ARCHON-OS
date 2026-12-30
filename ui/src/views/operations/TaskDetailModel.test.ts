import test from "node:test";
import assert from "node:assert/strict";
import {
  buildClonePayload,
  buildFeedbackPayload,
  buildGovernanceMeta,
  decisionMeta,
  decisionStatusLabel,
  decisionSummary,
  decisionTypeLabel,
  feedbackStatus,
  governanceDirty,
  governanceDraft,
  isArchivedStatus,
  isDecisionOpen,
  lastAssistantContent,
  latestFeedback,
  matchChatSession,
  obsidianOpenUri,
  resolveMainProjectFile,
  resolveReportPath,
} from "./TaskDetailModel.ts";

test("resolveReportPath: html in 03_Endprodukte bleibt html", () => {
  assert.deepEqual(resolveReportPath("01_PROJEKTE/Kunde/03_Endprodukte/bericht.html"), {
    rel: "03_Endprodukte/bericht.html",
    isHtml: true,
    fileName: "bericht.html",
  });
});

test("resolveReportPath: pdf wird auf html abgebildet und gerendert", () => {
  assert.deepEqual(resolveReportPath("03_Endprodukte/dossier.pdf"), {
    rel: "03_Endprodukte/dossier.html",
    isHtml: true,
    fileName: "dossier.html",
  });
});

test("resolveReportPath: ohne 03_Endprodukte gilt 01_Zwischenberichte", () => {
  assert.deepEqual(resolveReportPath("irgendwo/zwischen.md"), {
    rel: "01_Zwischenberichte/zwischen.md",
    isHtml: false,
    fileName: "zwischen.md",
  });
});

test("resolveReportPath: leer oder ohne Dateiname ergibt null", () => {
  assert.equal(resolveReportPath(""), null);
  assert.equal(resolveReportPath(null), null);
  assert.equal(resolveReportPath("03_Endprodukte/"), null);
});

test("resolveMainProjectFile: bevorzugt 03_Endprodukte, dann PROJEKT.md, dann erste Datei", () => {
  const files = [
    { path: "PROJEKT.md" },
    { path: "01_Notizen/a.md" },
    { path: "03_Endprodukte/bericht.html" },
  ];
  assert.equal(resolveMainProjectFile(files), "03_Endprodukte/bericht.html");
  assert.equal(resolveMainProjectFile([{ path: "01_Notizen/a.md" }, { path: "PROJEKT.md" }]), "PROJEKT.md");
  assert.equal(resolveMainProjectFile([{ path: "01_Notizen/a.md" }, { path: "02/b.md" }]), "01_Notizen/a.md");
  assert.equal(resolveMainProjectFile([]), null);
  assert.equal(resolveMainProjectFile(null), null);
});

test("obsidianOpenUri: Ordner bekommt /PROJEKT.md, .md bleibt", () => {
  assert.equal(
    obsidianOpenUri("01_PROJEKTE/Kunde"),
    "obsidian://open?vault=obsidian_vault&file=01_PROJEKTE%2FKunde%2FPROJEKT.md",
  );
  assert.equal(
    obsidianOpenUri("01_PROJEKTE/Kunde/bericht.md"),
    "obsidian://open?vault=obsidian_vault&file=01_PROJEKTE%2FKunde%2Fbericht.md",
  );
  assert.equal(obsidianOpenUri(""), null);
});

test("buildClonePayload: uebernimmt alle Legacy-Felder und setzt Kopie-Titel", () => {
  const payload = buildClonePayload({
    id: "t-1",
    title: "Marktanalyse",
    body: "Auftrag",
    priority: 2,
    assignee: "agent_a",
    model_override: "anthropic/claude",
    soul_mode: "pro",
    reasoning_effort: "high",
    tool_preset: "research",
    token_budget: 50000,
    cost_limit_usd: 1.5,
    require_hitl: true,
    due_date: "2026-12-31",
    cron_schedule: "0 9 * * 1",
  });
  assert.deepEqual(payload, {
    title: "Marktanalyse (Kopie)",
    body: "Auftrag",
    column: "todo",
    priority: 2,
    assignee: "agent_a",
    model_override: "anthropic/claude",
    provider_override: null,
    soul_mode: "pro",
    reasoning_effort: "high",
    tool_preset: "research",
    token_budget: 50000,
    cost_limit_usd: 1.5,
    require_hitl: true,
    due_date: "2026-12-31",
    cron_schedule: "0 9 * * 1",
  });
});

test("buildClonePayload: fehlende Felder werden null/false, Titel faellt auf ID zurueck", () => {
  const payload = buildClonePayload({ id: "t-2" });
  assert.equal(payload.title, "t-2 (Kopie)");
  assert.equal(payload.body, "");
  assert.equal(payload.column, "todo");
  assert.equal(payload.assignee, null);
  assert.equal(payload.require_hitl, false);
  assert.equal(payload.due_date, null);
});

test("isArchivedStatus erkennt archived unabhaengig von Grossschreibung", () => {
  assert.equal(isArchivedStatus("Archived"), true);
  assert.equal(isArchivedStatus("archived"), true);
  assert.equal(isArchivedStatus("done"), false);
  assert.equal(isArchivedStatus(undefined), false);
});

test("Entscheidungs-Helfer: Labels, Meta und offene Entscheidung", () => {
  assert.equal(decisionTypeLabel("permission_gate"), "Rechte freigeben");
  assert.equal(decisionTypeLabel("custom_typ"), "custom_typ");
  assert.equal(decisionStatusLabel("FREIGEGEBEN"), "freigegeben");
  assert.equal(decisionStatusLabel(undefined), "offen");
  assert.equal(isDecisionOpen({ status: "offen" }), true);
  assert.equal(isDecisionOpen({ status: "freigegeben" }), false);
  assert.equal(isDecisionOpen(null), false);

  const dec = {
    typ: "delegation_review",
    status: "offen",
    ref_id: "d-77",
    entschieden_von: "admin",
    entschieden_am: "2026-12-30T08:15:00",
  };
  assert.deepEqual(decisionMeta(dec), {
    typeLabel: "Delegation prüfen",
    refId: "d-77",
    decidedBy: "admin",
    decidedAt: "2026-12-30 08:15",
  });
  assert.equal(decisionSummary(dec), "(keine Kurzfassung hinterlegt)");
  assert.equal(decisionSummary({ kurzfassung: "Kurz" }), "Kurz");
});

test("Feedback: Status aus Eintraegen, Gold-Case bei negativ", () => {
  assert.deepEqual(feedbackStatus([]), { kind: "none", label: "Noch nicht bewertet" });
  assert.deepEqual(feedbackStatus([{ score: 1 }]), { kind: "positive", label: "Positiv bewertet" });
  assert.deepEqual(feedbackStatus([{ score: -1, auto_eval_case_id: "gold-42" }]), {
    kind: "negative",
    label: "Mangelhaft gemeldet (gold-42)",
  });
  assert.deepEqual(feedbackStatus([{ score: -1 }]), { kind: "negative", label: "Mangelhaft gemeldet (Testfall)" });
  assert.equal(latestFeedback([{ score: 1 }, { score: -1 }])?.score, 1);
  assert.equal(latestFeedback(null), null);
});

test("buildFeedbackPayload: Quelle kanban_modal, leere Felder weggelassen", () => {
  assert.deepEqual(
    buildFeedbackPayload({
      taskId: "t-9",
      agentId: "agent_a",
      taskPrompt: "Auftrag",
      score: -1,
      comment: "  zu kurz ",
      correction: "",
    }),
    {
      task_id: "t-9",
      agent_id: "agent_a",
      score: -1,
      comment: "zu kurz",
      task_prompt: "Auftrag",
      source: "kanban_modal",
    },
  );
  const fallback = buildFeedbackPayload({ taskId: "t-9", score: 1, correction: "Gold" });
  assert.equal(fallback.agent_id, "default");
  assert.equal(fallback.corrected_text, "Gold");
  assert.equal("comment" in fallback, false);
});

test("matchChatSession: Agenten-Suffix und Titel-Prefix", () => {
  const sessions = [
    { id: "mc_abc_agent_b", title: "Andere Aufgabe" },
    { id: "mc_def_agent_a", title: "Marktanalyse Q4" },
  ];
  assert.equal(matchChatSession(sessions, { title: "Marktanalyse Q4 – Detail", assignee: "agent_a" })?.id, "mc_def_agent_a");
  assert.equal(matchChatSession(sessions, { title: "Marktanalyse Q4", assignee: "agent_b" }), null);
  assert.equal(matchChatSession(sessions, { title: "Voellig anderes", assignee: "agent_a" }), null);
  assert.equal(matchChatSession([], { title: "X", assignee: "a" }), null);
});

test("lastAssistantContent: letzte nicht-leere Assistant-Antwort", () => {
  assert.equal(
    lastAssistantContent([
      { role: "user", content: "Frage" },
      { role: "assistant", content: "Erste" },
      { role: "assistant", content: "  Zweite  " },
      { role: "assistant", content: "   " },
    ]),
    "Zweite",
  );
  assert.equal(lastAssistantContent([{ role: "user", content: "Frage" }]), null);
  assert.equal(lastAssistantContent(null), null);
});

test("Governance: Draft aus Task, Meta-Payload und Dirty-Vergleich", () => {
  const task = { soul_mode: "pro", reasoning_effort: "high", tool_preset: "research", token_budget: 8000, require_hitl: true };
  const draft = governanceDraft(task);
  assert.deepEqual(draft, {
    soul_mode: "pro",
    reasoning_effort: "high",
    tool_preset: "research",
    token_budget: "8000",
    require_hitl: true,
  });
  assert.equal(governanceDirty(draft, task), false);
  assert.equal(governanceDirty({ ...draft, token_budget: "9000" }, task), true);
  assert.deepEqual(buildGovernanceMeta({ ...draft, tool_preset: "standard", token_budget: " 12000 " }), {
    soul_mode: "pro",
    reasoning_effort: "high",
    tool_preset: "",
    token_budget: "12000",
    require_hitl: true,
  });
  assert.equal(governanceDraft({})?.soul_mode, "compact");
  assert.equal(governanceDraft({})?.tool_preset, "standard");
  assert.equal(governanceDraft({})?.token_budget, "");
});
