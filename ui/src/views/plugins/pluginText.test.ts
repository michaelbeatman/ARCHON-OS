import { test } from "node:test";
import assert from "node:assert/strict";
import { guideExcerpt, limitsFrom } from "./pluginText.ts";

const README = `# X

Text.

## Einrichten
1. Schlüssel holen.

Bilder und Firmenseiten kann der Baustein nicht.

## Stand
Geprüft.
`;

test("guideExcerpt zeigt nur Einrichtung und Aktionen", () => {
  assert.match(guideExcerpt(README), /Schlüssel holen/);
  assert.doesNotMatch(guideExcerpt(README), /Geprüft/);
});

test("limitsFrom nimmt nur ausdrückliche Sätze", () => {
  assert.equal(limitsFrom(README), "Bilder und Firmenseiten kann der Baustein nicht.");
  assert.equal(limitsFrom("Schneidet Videos."), "");
});
