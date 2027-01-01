import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { PLUGIN_THEME_BUCKETS } from "./arcxTypes.ts";

test("der Bereichsfilter kennt jede Kategorie der mitgelieferten Bausteine", () => {
  const root = new URL("../../../../plugins/arcx/", import.meta.url);
  const known = new Set(PLUGIN_THEME_BUCKETS.flatMap((b) => b.categories));
  const missing = readdirSync(root)
    .map((id) => new URL(`${id}/arcx.json`, root))
    .filter((file) => existsSync(file))
    .map((file) => String((JSON.parse(readFileSync(file, "utf-8")) as { category?: string }).category ?? "general").toLowerCase())
    .filter((category) => !known.has(category));
  assert.deepEqual([...new Set(missing)], []);
});
