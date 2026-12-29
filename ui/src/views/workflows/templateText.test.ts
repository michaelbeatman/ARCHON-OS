import assert from "node:assert/strict";
import test from "node:test";
import { cleanTitle, costHint, groupOfTemplate, shortTitle, stepsText, templateChips } from "./templateText.ts";

const tpl = {
  id: "biz_01",
  title: "01. B2B Lead-Scraping -> Enrichment -> Cold-Outreach",
  category: "Vertrieb & Akquise",
  builtin: true,
  schedule_hint: "0 8 * * 1",
  description: "Kosten etwa 1,25 EUR je Video.",
  max_budget_eur: 2,
  nodes: [{ type: "agent" }, { type: "gate" }, { type: "tts", require_hitl: true }],
};

test("Titel, Gruppe und Schritte", () => {
  assert.equal(cleanTitle(tpl), "B2B Lead-Scraping → Enrichment → Cold-Outreach");
  assert.equal(shortTitle({ id: "x", title: "02. Amazon FBA / Private-Label: Nische -> Sourcing -> PPC" }), "Amazon FBA / Private-Label");
  assert.equal(groupOfTemplate(tpl), "sales");
  assert.equal(groupOfTemplate({ ...tpl, builtin: false }), "own");
  assert.equal(stepsText(tpl), "3 Schritte, 2 davon warten auf deine Freigabe");
});

test("Kosten: frühere Läufe vor Beschreibung vor Grenze", () => {
  const run = { run_id: "r", workflow_id: "biz_01", status: "completed", total_cost_eur: 0.5 };
  assert.match(costHint(tpl, [run]).text, /im Schnitt 0,50 €.*2,00 €/);
  assert.equal(costHint(tpl, []).chip, "etwa 1,25 €");
  assert.match(costHint({ id: "y", title: "Y" }, []).text, /unbekannt.*1,00 €/);
  assert.deepEqual(templateChips(tpl, []), ["2 Freigaben", "Jeden Montag um 8 Uhr", "etwa 1,25 €"]);
});
