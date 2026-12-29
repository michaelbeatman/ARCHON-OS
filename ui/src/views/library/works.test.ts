import assert from "node:assert/strict";
import { test } from "node:test";
import { areaLabel, groupWorks, linkWikilinks, noteTitle, workScope } from "./works.ts";

test("Namen ohne Nummern und Unterstriche", () => {
  assert.equal(areaLabel("06_Cannabis_Wirtschaft"), "Cannabis Wirtschaft");
  assert.equal(noteTitle("a/_Index_Agentic_Search.md"), "Agentic Search");
  assert.equal(linkWikilinks("siehe [[Newsletter Januar|hier]]"), "siehe [hier](https://note.invalid/Newsletter%20Januar)");
});

test("Kapitel und Fassungen werden zu einem Werk", () => {
  const row = (rel_path: string, title: string, extra = {}) => ({ filename: rel_path.split("/").pop()!, rel_path, title, category: "01_A", ...extra });
  const works = groupWorks([
    row("01_A/_Index_Buch.md", "Buch", { is_index: true, total_pages: 12 }),
    row("01_A/Buch/02_Kapitel.md", "Kapitel 2"),
    row("01_A/Buch/01_Kapitel.md", "Kapitel 1"),
    row("01_A/Buch_(2).md", "Buch (2)"),
  ]);
  assert.equal(works.length, 1);
  assert.equal(works[0]!.chapters[0]!.title, "Kapitel 1");
  assert.equal(works[0]!.versions.length, 2);
  assert.equal(workScope(works[0]!), "02_Wissensbibliothek/01_A/Buch");
});
