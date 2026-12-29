import assert from "node:assert/strict";
import test from "node:test";
import { arrange, flowFromTemplate, flowToPayload, freeSpot, isReadable, linkProblem } from "./flowModel.ts";

const template = {
  id: "t",
  title: "T",
  category: "Büro",
  token_budget: 100000,
  inputs: [{ key: "topic" }],
  nodes: [
    { id: "a", type: "research", engines: ["x"], position: { x: 60, y: 60 } },
    { id: "b", type: "agent", output_schema: { type: "object" }, depends_on: ["a"], position: { x: 320, y: 60 } },
    { id: "c", type: "gate", user_actions: ["freigeben"], depends_on: ["a"] },
  ],
};

test("Speichern behält alles, was der Editor nicht zeigt", () => {
  const out = flowToPayload(flowFromTemplate(template)) as unknown as typeof template;
  assert.equal(out.token_budget, 100000);
  assert.deepEqual(out.inputs, template.inputs);
  assert.deepEqual(out.nodes[0]!.engines, ["x"]);
  assert.deepEqual(out.nodes[1]!.output_schema, { type: "object" });
  assert.deepEqual(out.nodes[2]!.user_actions, ["freigeben"]);
  assert.deepEqual(out.nodes[2]!.depends_on, ["a"]);
});

test("alte waagerechte Anordnung wird von oben nach unten geordnet", () => {
  const flow = flowFromTemplate(template);
  assert.ok(isReadable(flow.nodes, flow.edges));
  const [a, b, c] = flow.nodes;
  assert.ok(b!.y > a!.y && b!.y === c!.y && b!.x < c!.x);
});

test("Ordnen endet auch bei einem Kreis", () => {
  const nodes = ["a", "b"].map((id) => ({ id, x: 0, y: 0, data: {} }));
  const edges = [
    { from: "a", to: "b", condition: "always" },
    { from: "b", to: "a", condition: "always" },
  ];
  assert.equal(arrange(nodes, edges).length, 2);
});

test("Verbindungen: kein Kreis, nichts doppelt", () => {
  const edges = [{ from: "a", to: "b", condition: "on_success" }];
  assert.equal(linkProblem(edges, "b", "a"), "circle");
  assert.equal(linkProblem(edges, "a", "b"), "double");
  assert.equal(linkProblem(edges, "b", "c"), "");
});

test("neue Station verdeckt keine andere", () => {
  const flow = flowFromTemplate(template);
  const spot = freeSpot(flow.nodes, flow.nodes[0]);
  assert.ok(flow.nodes.every((n) => Math.abs(n.x - spot.x) >= 156 || Math.abs(n.y - spot.y) >= 156));
});
