import test from "node:test";
import assert from "node:assert/strict";
import { linkPath, separateOverlaps, shortName, withPositions } from "./orgLayout.ts";

test("a person without links leaves a covered tile for a free place in the top row", () => {
  const nodes = [
    { id: "boss", x: 20, y: 20 },
    { id: "uwe", x: 20, y: 320 },
    { id: "robert", x: 20, y: 320 },
  ];
  const next = separateOverlaps(nodes, [{ from: "boss", to: "robert" }]);
  assert.deepEqual(next.find((n) => n.id === "robert"), nodes[2]);
  assert.deepEqual(next.find((n) => n.id === "uwe"), { id: "uwe", x: 200, y: 20 });
});

test("linked people move down in their own column", () => {
  const next = separateOverlaps(
    [
      { id: "a", x: 20, y: 20 },
      { id: "b", x: 20, y: 200 },
      { id: "c", x: 30, y: 210 },
    ],
    [
      { from: "a", to: "b" },
      { from: "a", to: "c" },
    ],
  );
  assert.deepEqual(next[2], { id: "c", x: 30, y: 390 });
});

test("a saved layout only brings positions, never an old avatar", () => {
  const now = [{ id: "a", x: 1, y: 1, avatar: "neu.png" }];
  const old = [{ id: "a", x: 9, y: 9, avatar: "alt.png" }, { id: "weg", x: 5, y: 5 }];
  assert.deepEqual(withPositions(now, old), [{ id: "a", x: 9, y: 9, avatar: "neu.png" }]);
});

test("lines to distant tiles run beside the column", () => {
  assert.match(linkPath({ x: 20, y: 20 }, { x: 20, y: 900 }), /H 8 V 888/);
});

test("long names keep title and surname", () => {
  assert.equal(shortName("Dr. Constantin von Walden"), "Dr. von Walden");
  assert.equal(shortName("Dipl.-Ing. Bastian Braun"), "B. Braun");
  assert.equal(shortName("Prof. Dr. Lukas Mercator"), "Prof. Mercator");
  assert.equal(shortName("Jenson"), "Jenson");
});
