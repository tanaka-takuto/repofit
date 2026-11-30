import assert from "node:assert/strict";
import { test } from "node:test";
import type { DependencyGraph, GraphNode } from "./load-graph.ts";
import { addReferences, referencePage } from "./references.ts";

function node(
  number: number,
  kind: GraphNode["kind"] = "issue",
  repository = "acme/widget",
): GraphNode {
  const url = `https://github.com/${repository}/${kind === "issue" ? "issues" : "pull"}/${number}`;
  return { id: url, url, kind, repository, number, title: String(number), state: "open" };
}

test("adds distinct reference cards without duplicating existing relationships", () => {
  const focus = node(1);
  const linked = node(2, "pull");
  const reference = node(3);
  const otherRepo = node(2, "pull", "other/widget");
  const graph: DependencyGraph = {
    focus,
    groups: [{ kind: "linkedPulls", nodes: [linked] }],
    siblingLinks: [],
    incomplete: false,
  };
  assert.deepEqual(addReferences(graph, [focus, linked, reference, reference, otherRepo]).groups, [
    ...graph.groups,
    { kind: "references", nodes: [reference, otherRepo] },
  ]);
  assert.equal(addReferences(graph, [focus, linked]), graph);
});

test("canonicalizes GitHub issue and PR links and rejects unrelated URLs", () => {
  assert.deepEqual(referencePage("/acme/widget/pull/3#issuecomment-9"), {
    kind: "pull",
    repository: "acme/widget",
    number: "3",
  });
  assert.deepEqual(referencePage("https://github.com/acme/widget/issues/4"), {
    kind: "issue",
    repository: "acme/widget",
    number: "4",
  });
  assert.equal(referencePage("https://github.example.com/acme/widget/issues/3"), null);
  assert.equal(referencePage("/acme/widget/commit/abcd"), null);
});
