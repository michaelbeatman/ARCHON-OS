import { test } from "node:test";
import assert from "node:assert/strict";
import { collapseRepeats, groupEvents, parseLine } from "./telemetry.ts";

test("Zeile wird in Zeit, Stufe und Text zerlegt", () => {
  assert.deepEqual(parseLine("[hermes] 2026-12-29 17:02:19,120 WARNING Telegram ohne Zugang"), {
    time: "17:02:19",
    level: "warn",
    text: "Telegram ohne Zugang",
    source: "hermes",
  });
  assert.equal(parseLine("Traceback (most recent call last):").level, "error");
});

test("gleiche Ereignisse werden eine Zeile", () => {
  const event = (key: string, at: number, status: string) => ({ key, at, status, type: "finding", source: "watchdog", title: key, raw: null });
  const groups = groupEvents([event("a", 1, "no_match"), event("b", 2, "no_match"), event("c", 3, "triggered")]);
  assert.deepEqual(
    groups.map((g) => [g.outcome, g.items.length]),
    [
      ["fired", 1],
      ["none", 2],
    ],
  );
});

test("Wiederholungen bleiben an der letzten Stelle", () => {
  const out = collapseRepeats(["stop", "hallo", "stop"], (x) => x);
  assert.deepEqual(
    out.map((r) => [r.item, r.repeats.length]),
    [
      ["hallo", 1],
      ["stop", 2],
    ],
  );
});
