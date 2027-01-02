import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { areasOf, createReloader } from "./liveReload.ts";

const settle = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

test("erkennt Bereiche und ignoriert alles andere", () => {
  assert.deepEqual(areasOf('{"type":"data_changed","data":{"areas":["kanban"]}}'), ["kanban"]);
  assert.deepEqual(areasOf('{"type":"workflow_node_state","data":{}}'), ["workflows"]);
  assert.deepEqual(areasOf('{"type":"task_chunk","data":{}}'), []);
  assert.deepEqual(areasOf("kaputt"), []);
});

test("erster Wunsch sofort, viele weitere gebündelt, nach stop nichts mehr", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  let runs = 0;
  const reloader = createReloader(() => void (runs += 1), 3_000);
  reloader.request();
  await settle();
  assert.equal(runs, 1);
  for (let i = 0; i < 20; i += 1) reloader.request();
  mock.timers.tick(2_999);
  await settle();
  assert.equal(runs, 1);
  mock.timers.tick(1);
  await settle();
  assert.equal(runs, 2);
  reloader.request();
  reloader.stop();
  mock.timers.tick(60_000);
  await settle();
  assert.equal(runs, 2);
  mock.timers.reset();
});

test("nie zwei gleichzeitig, und ein langsamer Server bekommt mehr Pause", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  let runs = 0;
  let finish = () => {};
  const reloader = createReloader(() => {
    runs += 1;
    return new Promise<void>((resolve) => (finish = resolve));
  }, 3_000);
  reloader.request();
  reloader.request();
  mock.timers.tick(10_000);
  await settle();
  assert.equal(runs, 1);
  finish();
  await settle();
  mock.timers.tick(19_999);
  await settle();
  assert.equal(runs, 1);
  mock.timers.tick(1);
  await settle();
  assert.equal(runs, 2);
  mock.timers.reset();
});
