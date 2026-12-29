import test from "node:test";
import assert from "node:assert/strict";
import {
  addHierarchyLink,
  availableSuperiors,
  removeHierarchyLink,
  resolvePortConnection,
  sanitizeLinks,
  wouldCreateCycle,
} from "./orgHierarchyLinks.ts";

test("sanitizeLinks trims, deduplicates, and removes self-references", () => {
  const result = sanitizeLinks([
    { from: " ceo ", to: "lead_a" },
    { from: "ceo", to: "lead_a" },
    { from: "ceo", to: "ceo" },
    { from: "", to: "lead_a" },
    { from: "lead_a", to: "spec_1" },
  ]);
  assert.deepEqual(result, [
    { from: "ceo", to: "lead_a" },
    { from: "lead_a", to: "spec_1" },
  ]);
});

test("wouldCreateCycle detects self-loops, direct cycles, and transitive cycles, while allowing DAG diamonds", () => {
  const links = [
    { from: "ceo", to: "lead_a" },
    { from: "ceo", to: "lead_b" },
    { from: "lead_a", to: "spec_1" },
  ];
  assert.equal(wouldCreateCycle(links, "ceo", "ceo"), true);
  assert.equal(wouldCreateCycle(links, "lead_a", "ceo"), true);
  assert.equal(wouldCreateCycle(links, "spec_1", "ceo"), true);
  assert.equal(wouldCreateCycle(links, "lead_b", "spec_1"), false);
});

test("addHierarchyLink adds valid link, ignores duplicate, rejects cycle and self-link", () => {
  const base = [{ from: "ceo", to: "lead_a" }];

  const added = addHierarchyLink(base, "lead_a", "spec_1");
  assert.equal(added.error, null);
  assert.deepEqual(added.links, [
    { from: "ceo", to: "lead_a" },
    { from: "lead_a", to: "spec_1" },
  ]);

  const dup = addHierarchyLink(added.links, "ceo", "lead_a");
  assert.equal(dup.error, "duplicate");
  assert.equal(dup.links.length, 2);

  const cycle = addHierarchyLink(added.links, "spec_1", "ceo");
  assert.equal(cycle.error, "cycle");
  assert.equal(cycle.links.length, 2);

  const self = addHierarchyLink(added.links, "ceo", "ceo");
  assert.equal(self.error, "self");
  assert.equal(self.links.length, 2);
});

test("removeHierarchyLink removes only the matching relation", () => {
  const base = [
    { from: "ceo", to: "lead_a" },
    { from: "ceo", to: "lead_b" },
    { from: "lead_a", to: "spec_1" },
  ];
  const next = removeHierarchyLink(base, "ceo", "lead_a");
  assert.deepEqual(next, [
    { from: "ceo", to: "lead_b" },
    { from: "lead_a", to: "spec_1" },
  ]);
});

test("resolvePortConnection maps out->target as superior->subordinate and in->target as subordinate->superior", () => {
  assert.deepEqual(resolvePortConnection("ceo", "out", "lead_a"), {
    from: "ceo",
    to: "lead_a",
  });
  assert.deepEqual(resolvePortConnection("lead_a", "in", "ceo"), {
    from: "ceo",
    to: "lead_a",
  });
  assert.equal(resolvePortConnection("ceo", "out", "ceo"), null);
});

test("availableSuperiors filters out self, current superiors, and cycle-forming descendants", () => {
  const nodes = [
    { id: "ceo", name: "CEO" },
    { id: "lead_a", name: "Lead A" },
    { id: "lead_b", name: "Lead B" },
    { id: "spec_1", name: "Spec 1" },
  ];
  const links = [
    { from: "ceo", to: "lead_a" },
    { from: "lead_a", to: "spec_1" },
  ];
  // For lead_a: ceo is already superior, lead_a is self, spec_1 is descendant (would form cycle).
  // Only lead_b is available.
  const choices = availableSuperiors("lead_a", nodes, links);
  assert.deepEqual(
    choices.map((n) => n.id),
    ["lead_b"],
  );
});
