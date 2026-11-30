import assert from "node:assert/strict";
import { test } from "node:test";
import type { DependencyGraph, GraphNode } from "./load-graph.ts";
import { hideClosedItems } from "./hide-closed.ts";

function node(id: string, kind: GraphNode["kind"], state: GraphNode["state"]): GraphNode {
  return { id, url: id, number: 1, title: id, kind, state, repository: "org/repo" };
}

test("removes closed relationships and their edges while preserving the focus and the original stack", () => {
  const focus = node("current", "pull", "merged");
  const sibling = node("sibling", "pull", "open");
  const closed = node("closed", "pull", "closed");
  const issue = node("issue", "issue", "open");
  const completed = node("completed", "issue", "completed");
  const skipped = node("skipped", "issue", "not planned");
  const merged = node("merged", "pull", "merged");
  const draft = node("draft", "pull", "draft");
  const graph: DependencyGraph = {
    focus,
    incomplete: false,
    groups: [
      { kind: "linkedIssues", nodes: [issue, completed, skipped] },
      { kind: "references", nodes: [merged, draft] },
    ],
    siblingLinks: [
      { issueId: issue.id, pullId: sibling.id },
      { issueId: issue.id, pullId: closed.id },
      { issueId: completed.id, pullId: sibling.id },
    ],
    stack: {
      complete: true,
      entries: [
        { position: 1, node: sibling },
        { position: 2, node: focus },
        { position: 3, node: closed },
      ],
    },
  };

  const visible = hideClosedItems(graph);
  assert.equal(visible.focus, focus);
  assert.deepEqual(
    visible.groups.map(({ nodes }) => nodes),
    [[issue], [draft]],
  );
  assert.deepEqual(
    visible.stack?.entries.map(({ node }) => node),
    [sibling, focus],
  );
  assert.deepEqual(visible.siblingLinks, [graph.siblingLinks[0]]);
  assert.equal(graph.stack?.entries.length, 3);
});

test("omits a relationship group when all of its cards are closed", () => {
  const focus = node("current", "issue", "completed");
  const graph: DependencyGraph = {
    focus,
    incomplete: false,
    siblingLinks: [],
    groups: [{ kind: "linkedPulls", nodes: [node("merged", "pull", "merged")] }],
  };
  assert.deepEqual(hideClosedItems(graph).groups, []);
});
