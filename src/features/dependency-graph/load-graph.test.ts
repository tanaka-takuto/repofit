import assert from "node:assert/strict";
import { test } from "node:test";
import { loadDependencyGraph, type NativeRead } from "./load-graph.ts";

test("publishes the focus and fast relationship groups while other GitHub reads are pending", async () => {
  const base = "/acme/widgets/issues/4";
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const snapshots: string[][] = [];
  let signalFast = () => {};
  const fast = new Promise<void>((resolve) => {
    signalFast = resolve;
  });
  const read = mock(
    {
      [base]: {
        payload: {
          issueViewerRoute: {
            data: { repository: { issue: { ...item("issue", 4), parent: null } } },
          },
        },
      },
      [base + "/nested_sub_issues"]: {
        data: {
          repository: {
            issue: {
              subIssues: { totalCount: 1, nodes: [item("issue", 5)] },
            },
          },
        },
      },
      [base + "/relationships/blocked_by.json"]: issueConnection("blockedBy", []),
      [base + "/relationships/blocking.json"]: issueConnection("blocking", [item("issue", 6)]),
      [base + "/closed_by_pull_requests_references.json"]: {
        data: {
          node: {
            closedByPullRequestsReferences: { edges: [] },
          },
        },
      },
    },
    [],
  );
  const result = loadDependencyGraph(
    { kind: "issue", repository: "acme/widgets", number: "4" },
    async (path, type) => {
      if (path.includes("/relationships/blocking.json")) {
        await pending;
      }
      return read(path, type);
    },
    (snapshot) => {
      snapshots.push(snapshot.groups.map((group) => group.kind));
      if (snapshot.groups.some((group) => group.kind === "children")) signalFast();
    },
  );
  try {
    await Promise.race([
      fast,
      new Promise<void>((_, reject) => {
        const timer = setTimeout(() => reject(new Error("Fast group was not published")), 200);
        timer.unref();
      }),
    ]);
    assert.deepEqual(snapshots[0], []);
    assert.deepEqual(snapshots.at(-1), ["children"]);
  } finally {
    release();
    await result;
  }
  assert.deepEqual(snapshots.at(-1), ["children", "blocking"]);
});

function item(kind: "issue" | "pull", number: number, repo = "acme/widgets") {
  return {
    id: `${kind}-${number}`,
    number,
    title: `Item ${number}`,
    state: "OPEN",
    url: `/${repo}/${kind === "issue" ? "issues" : "pull"}/${number}`,
  };
}

function issueConnection(field: string, nodes: unknown[], cursor: string | null = null) {
  return {
    data: {
      repository: {
        issue: {
          [field]: {
            edges: nodes.map((node) => ({ node })),
            pageInfo: { hasNextPage: !!cursor, endCursor: cursor },
          },
        },
      },
    },
  };
}

function mock(responses: Record<string, unknown>, calls: string[]): NativeRead {
  return async (path) => {
    const url = new URL(path, "https://github.com");
    const key = [url.pathname, url.searchParams.get("cursor")].filter(Boolean).join(":");
    calls.push(key);
    if (!(key in responses)) throw new Error(`Unexpected request: ${key}`);
    return responses[key];
  };
}

test("reads only direct Issue relationships using GitHub page data", async () => {
  const calls: string[] = [];
  const root = item("issue", 4);
  const base = "/acme/widgets/issues/4";
  const graph = await loadDependencyGraph(
    { kind: "issue", repository: "acme/widgets", number: "4" },
    mock(
      {
        [base]: { payload: { issueViewerRoute: { data: { repository: { issue: root } } } } },
        "/issues/issue-header-refetch.json": { data: { node: { parent: item("issue", 1) } } },
        [base + "/nested_sub_issues"]: {
          data: {
            repository: {
              issue: {
                subIssues: {
                  totalCount: 1,
                  nodes: [{ ...item("issue", 5), subIssues: { nodes: [item("issue", 100)] } }],
                },
              },
            },
          },
        },
        [base + "/relationships/blocked_by.json"]: issueConnection(
          "blockedBy",
          [item("issue", 6, "org/tool")],
          "next",
        ),
        [base + "/relationships/blocked_by.json:next"]: issueConnection("blockedBy", [
          item("issue", 9),
        ]),
        [base + "/relationships/blocking.json"]: issueConnection("blocking", [item("issue", 7)]),
        [base + "/closed_by_pull_requests_references.json"]: {
          data: {
            node: {
              closedByPullRequestsReferences: {
                edges: [{ node: { ...item("pull", 8), merged: true } }],
              },
            },
          },
        },
      },
      calls,
    ),
  );
  assert.deepEqual(
    graph.groups.map(({ kind, nodes }) => [kind, nodes.map((n) => n.number)]),
    [
      ["parent", [1]],
      ["blockedBy", [6, 9]],
      ["children", [5]],
      ["blocking", [7]],
      ["linkedPulls", [8]],
    ],
  );
  assert.equal(graph.groups[1]?.nodes[0]?.url, "https://github.com/org/tool/issues/6");
  assert.equal(graph.groups[4]?.nodes[0]?.state, "merged");
  assert.equal(graph.incomplete, false);
  assert.equal(calls.length, 7);
});

test("deduplicates siblings, keeps the full native stack and marks failed data as incomplete", async () => {
  const calls: string[] = [];
  const base = "/acme/widgets/pull/4";
  const node = item("pull", 4);
  const graph = await loadDependencyGraph(
    { kind: "pull", repository: "acme/widgets", number: "4" },
    mock(
      {
        [base]: { payload: { pullRequestsLayoutRoute: { pullRequest: node } } },
        [base + "/page_data/development"]: {
          linkedIssues: [item("issue", 2), item("issue", 3, "org/tool")],
        },
        [base + "/page_data/stacks"]: {
          stack: { pulls: Array.from({ length: 12 }, (_, i) => item("pull", i + 1)), size: 12 },
        },
        "/acme/widgets/issues/2/closed_by_pull_requests_references.json": {
          data: {
            node: {
              closedByPullRequestsReferences: {
                edges: [
                  { node },
                  { node: item("pull", 8) },
                  { node: item("pull", 8, "org/tool") },
                  { node: item("pull", 20, "org/tool") },
                  { node: item("pull", 20, "org/tool") },
                ],
              },
            },
          },
        },
        "/org/tool/issues/3/closed_by_pull_requests_references.json": {
          data: {
            node: {
              closedByPullRequestsReferences: {
                edges: [
                  { node },
                  { node: item("pull", 8) },
                  { node: item("pull", 20, "org/tool") },
                  { node: null },
                ],
              },
            },
          },
        },
      },
      calls,
    ),
  );
  assert.deepEqual(
    graph.groups.find((g) => g.kind === "siblings")?.nodes.map((n) => n.id),
    ["https://github.com/org/tool/pull/8", "https://github.com/org/tool/pull/20"],
  );
  assert.equal(graph.stack?.entries.length, 12);
  assert.equal(graph.stack?.entries[3]?.node.id, graph.focus.id);
  assert.deepEqual(graph.siblingLinks, [
    {
      issueId: "https://github.com/acme/widgets/issues/2",
      pullId: "https://github.com/acme/widgets/pull/8",
    },
    {
      issueId: "https://github.com/acme/widgets/issues/2",
      pullId: "https://github.com/org/tool/pull/8",
    },
    {
      issueId: "https://github.com/acme/widgets/issues/2",
      pullId: "https://github.com/org/tool/pull/20",
    },
    {
      issueId: "https://github.com/org/tool/issues/3",
      pullId: "https://github.com/acme/widgets/pull/8",
    },
    {
      issueId: "https://github.com/org/tool/issues/3",
      pullId: "https://github.com/org/tool/pull/20",
    },
  ]);
  assert.equal(graph.incomplete, true);
  assert.equal(calls.length, 5);
});
