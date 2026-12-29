import assert from "node:assert/strict";
import { test } from "node:test";
import { keywordsFor, reachText, wordCounts } from "./youtubeWords.ts";

test("Stichwörter passen zum Video, gemerkte stehen vorn", () => {
  const counts = wordCounts([{ title: "Auto im Schlamm" }, { title: "Auto Technik einfach" }]);
  assert.deepEqual(keywordsFor("Auto im Schlamm", counts, ["technik"]), [["technik", 1], ["auto", 2], ["schlamm", 1]]);
});

test("Ausreißer in Worten", () => {
  assert.equal(reachText(651.1), "651-mal mehr als der Kanal groß ist");
  assert.equal(reachText(0.4), "");
});
