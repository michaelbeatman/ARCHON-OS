import assert from "node:assert/strict";
import { test } from "node:test";
import { extractWorkflow, parseQuestion } from "./uweText.ts";

test("liest Frage und Antworten", () => {
  assert.deepEqual(parseQuestion("FRAGE: Welche Lesezeichen?\n- Neue im Archiv\n- **Browser**\n"), {
    text: "Welche Lesezeichen?",
    options: ["Neue im Archiv", "Browser"],
  });
});

test("liest den Ablauf und lässt ihn aus dem Text", () => {
  const answer = 'Fertig.\nWORKFLOW_JSON:\n```json\n{"title":"A","nodes":[]}\n```';
  assert.deepEqual(extractWorkflow(answer), { title: "A", nodes: [] });
  assert.equal(parseQuestion(answer).text, "Fertig.");
  assert.equal(extractWorkflow("WORKFLOW_JSON: {kaputt"), null);
});
