import assert from "node:assert/strict";
import { test } from "node:test";
import { nextFocusIndex, trapKeyAction } from "./useFocusTrap.ts";

test("Tab wandert vorwärts und springt am Ende auf den Anfang", () => {
  assert.equal(nextFocusIndex(0, 3, false), 1);
  assert.equal(nextFocusIndex(1, 3, false), 2);
  assert.equal(nextFocusIndex(2, 3, false), 0);
});

test("Shift+Tab wandert rückwärts und springt am Anfang ans Ende", () => {
  assert.equal(nextFocusIndex(2, 3, true), 1);
  assert.equal(nextFocusIndex(1, 3, true), 0);
  assert.equal(nextFocusIndex(0, 3, true), 2);
});

test("ohne bekannten Fokus beginnt Tab vorne und Shift+Tab hinten", () => {
  assert.equal(nextFocusIndex(-1, 4, false), 0);
  assert.equal(nextFocusIndex(-1, 4, true), 3);
  assert.equal(nextFocusIndex(0, 0, false), -1);
  assert.equal(nextFocusIndex(0, 1, false), 0);
});

test("trapKeyAction: Escape, Tab und andere Tasten", () => {
  assert.deepEqual(trapKeyAction("Escape", false, 0, 3), { kind: "escape", index: -1 });
  assert.deepEqual(trapKeyAction("Tab", false, 2, 3), { kind: "focus", index: 0 });
  assert.deepEqual(trapKeyAction("Tab", true, 0, 3), { kind: "focus", index: 2 });
  assert.deepEqual(trapKeyAction("Tab", false, 0, 0), { kind: "focus", index: -1 });
  assert.deepEqual(trapKeyAction("Enter", false, 0, 3), { kind: "none", index: -1 });
  assert.deepEqual(trapKeyAction("ArrowDown", false, 1, 3), { kind: "none", index: -1 });
});
