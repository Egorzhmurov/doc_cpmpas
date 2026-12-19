import test from "node:test";
import assert from "node:assert/strict";
import { layoutGraph, sourceLink } from "./graph.js";

test("layouts nodes and highlights connections to the selected topic", () => {
  const graph = {
    nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }],
    edges: [{ source: "a", target: "b" }],
  };
  const result = layoutGraph(graph, "b");
  assert.equal(result.nodes[1].data.selected, true);
  assert.equal(result.edges[0].animated, true);
  assert.notDeepEqual(result.nodes[0].position, result.nodes[1].position);
});

test("source links replace existing fragments with the selected anchor", () => {
  assert.equal(sourceLink("https://example.com/docs#old", "new"), "https://example.com/docs#new");
});
