import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { startVisiblePolling } from "./polling.ts";

function fakeDoc(hidden = false) {
  const listeners = new Map<string, Set<() => void>>();
  return {
    hidden,
    addEventListener(type: string, fn: () => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn);
    },
    emit(type: string) {
      for (const fn of listeners.get(type) ?? []) fn();
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

test("überspringt Ticks bei verstecktem Tab und lädt beim Zurückkehren sofort", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const doc = fakeDoc();
  let ticks = 0;
  const stop = startVisiblePolling(() => void (ticks += 1), 1000, { doc: doc as unknown as Document });

  mock.timers.tick(1000);
  assert.equal(ticks, 1);

  doc.hidden = true;
  mock.timers.tick(5000);
  assert.equal(ticks, 1, "im Hintergrund wird nicht gepollt");

  doc.hidden = false;
  doc.emit("visibilitychange");
  assert.equal(ticks, 2, "Rückkehr auf sichtbar löst sofort einen Refresh aus");

  mock.timers.tick(1000);
  assert.equal(ticks, 3);

  stop();
  mock.timers.tick(5000);
  doc.emit("visibilitychange");
  assert.equal(ticks, 3, "nach stop passiert nichts mehr");
  assert.equal(doc.listenerCount("visibilitychange"), 0);
  mock.timers.reset();
});

test("refreshOnVisible=false registriert keinen Listener", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const doc = fakeDoc();
  let ticks = 0;
  const stop = startVisiblePolling(() => void (ticks += 1), 500, {
    doc: doc as unknown as Document,
    refreshOnVisible: false,
  });
  doc.emit("visibilitychange");
  assert.equal(ticks, 0);
  assert.equal(doc.listenerCount("visibilitychange"), 0);
  mock.timers.tick(500);
  assert.equal(ticks, 1);
  stop();
  mock.timers.reset();
});

test("verstecktes Ereignis löst keinen Refresh aus", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const doc = fakeDoc(true);
  let ticks = 0;
  const stop = startVisiblePolling(() => void (ticks += 1), 500, { doc: doc as unknown as Document });
  doc.emit("visibilitychange");
  assert.equal(ticks, 0);
  mock.timers.tick(2000);
  assert.equal(ticks, 0);
  stop();
  mock.timers.reset();
});
