import assert from "node:assert/strict";
import { test } from "node:test";
import { costLabel, debateCostUsd, stances } from "./decisions.ts";

test("Haltung und Begründung je Teilnehmer", () => {
  const transcript = "[Kata (Vertrieb) - Runde 1]:\nEINVERSTANDEN. Agenturen entscheiden schneller. Mehr Text.\n\n[Walden (Recht) - Runde 1]:\nDEBATTE_FORTSETZEN: Haftung ist offen.\n";
  const rows = stances([{ agent_id: "k", marker: "EINVERSTANDEN" }, { agent_id: "w", marker: "DEBATTE_FORTSETZEN" }], transcript, (id) => (id === "k" ? "Kata" : "Walden"));
  assert.deepEqual(rows.map((r) => r.stance), ["for", "against"]);
  assert.equal(rows[1]!.why, "Haftung ist offen.");
});

test("Kosten je Platz und Runde", () => {
  assert.equal(debateCostUsd([{ model: "a" }], { model: "a" }, 2, () => 0.01)?.toFixed(2), "0.06");
  assert.equal(debateCostUsd([{ model: "b" }], { model: "a" }, 1, () => undefined), null);
  assert.equal(costLabel(0), "Kostet nichts (Gratis- oder lokale Modelle)");
});
