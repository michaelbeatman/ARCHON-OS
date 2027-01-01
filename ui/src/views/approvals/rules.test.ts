import { test } from "node:test";
import assert from "node:assert/strict";
import { briefText } from "./briefText.ts";
import { amountExamples, timeLeft, whyAsked } from "./rules.ts";

const policies = [
  { policy_key: "finance_auto_approval_max", policy_value: "50.00" },
  { policy_key: "finance_four_eyes_min", policy_value: "500.00" },
];

test("Grund nennt die passende Grenze", () => {
  const ask = (amount: number) => whyAsked({ id: "a", domain: "finance", amount } as never, policies);
  assert.match(ask(380), /50,00 €/);
  assert.match(ask(900), /zwei/);
  assert.equal(ask(0), "");
});

test("Auftrag ohne technische Kopfzeilen", () => {
  const body = "Delegation von @chef an @uwe:\n[ISOLATION SCOPE | Agent: @uwe | Allowed Tools: a, b | Allowed Skills: none]\nBaue die Vorlage.\n[Anhang] bleibt";
  assert.equal(briefText(body), "Baue die Vorlage.\n[Anhang] bleibt");
  assert.equal(briefText(undefined), "");
});

test("Beispiele liegen auf beiden Seiten der Grenzen", () => {
  assert.deepEqual(amountExamples(50, 500).map((e) => e.amount), [40, 275, 900]);
});

test("Restzeit", () => {
  assert.equal(timeLeft(22 * 3_600_000, 0), "noch 22 Std");
  assert.equal(timeLeft(1, 60_000_000), "überfällig");
});
