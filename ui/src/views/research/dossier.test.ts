import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDossier, shortTitle } from "./dossier.ts";

const SAMPLE = `# Research Dossier: Recherchiere zu Bratapfel mit Marzipan.

- **Lead-Agent:** Nils
- **Gefundene Quellen:** 2 (aus 2 unterschiedlichen Domains)
- **Quality-Gate Status:** PASS (Verlässlichkeit: 9/10)

---

Er schmeckt [1], auch so [7].

---
| # | Quelle / Provider | Vertrauensstufe | Domain | Titel | URL |
|---|---|---|---|---|---|
| 1 | Wikipedia | Lexikon (Lvl 3) | \`de.wikipedia.org\` | Bratapfel | [de.wikipedia.org](https://de.wikipedia.org/wiki/Bratapfel) |

*Erstellt durch Archon OS Research Lab (Säule 2)*
`;

test("Kopf, Text und Quellen werden getrennt", () => {
  const d = parseDossier(SAMPLE);
  assert.equal(d.reliability, "9");
  assert.equal(d.sourceCount, 2);
  assert.equal(d.body, "Er schmeckt [1](https://de.wikipedia.org/wiki/Bratapfel), auch so [7].");
  assert.deepEqual(d.sources, [{ nr: 1, rating: "Lexikon", title: "Bratapfel", url: "https://de.wikipedia.org/wiki/Bratapfel" }]);
  assert.equal(shortTitle(d.title), "Bratapfel mit Marzipan");
});
