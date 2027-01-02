import assert from "node:assert/strict";
import { test } from "node:test";
import { initialMountedTabs, isTabMounted, withMountedTab } from "./operationsTabs.ts";

test("startet nur mit dem aktiven Tab", () => {
  const mounted = initialMountedTabs("projects");
  assert.deepEqual([...mounted], ["projects"]);
  assert.equal(isTabMounted(mounted, "projects", "projects"), true);
  assert.equal(isTabMounted(mounted, "projects", "chat"), false);
  assert.equal(isTabMounted(mounted, "projects", "kanban"), false);
});

test("ein besuchter Tab bleibt gemountet, auch wenn er nicht mehr aktiv ist", () => {
  let mounted: ReadonlySet<string> = initialMountedTabs("projects");
  mounted = withMountedTab(mounted, "chat");
  assert.deepEqual([...mounted], ["projects", "chat"]);
  assert.equal(isTabMounted(mounted, "chat", "chat"), true);
  // Nach dem Wechsel zurück bleibt Chat gemountet (Zustand überlebt).
  assert.equal(isTabMounted(mounted, "projects", "chat"), true);
  assert.equal(isTabMounted(mounted, "projects", "kanban"), false);
});

test("mehrfaches Merken erzeugt keine Duplikate und keine neue Menge", () => {
  const mounted = initialMountedTabs("kanban");
  const again = withMountedTab(mounted, "kanban");
  assert.equal(again, mounted);
  const withChat = withMountedTab(mounted, "chat");
  assert.notEqual(withChat, mounted);
  assert.equal(withChat.size, 2);
  assert.equal(withMountedTab(withChat, "chat"), withChat);
});

test("ein aktiver Tab ist sofort gerendert, auch bevor der Effekt ihn merkt", () => {
  const mounted = initialMountedTabs("projects");
  assert.equal(isTabMounted(mounted, "foryou", "foryou"), true);
  assert.equal(isTabMounted(mounted, "foryou", "chat"), false);
});

test("ext-Tabs folgen derselben Regel", () => {
  let mounted: ReadonlySet<string> = initialMountedTabs("projects");
  mounted = withMountedTab(mounted, "ext:demo");
  assert.equal(isTabMounted(mounted, "projects", "ext:demo"), true);
  assert.equal(isTabMounted(mounted, "projects", "ext:other"), false);
});
