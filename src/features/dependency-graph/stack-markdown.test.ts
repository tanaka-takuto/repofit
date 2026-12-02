import assert from "node:assert/strict";
import { test } from "node:test";
import type { GraphNode } from "./load-graph.ts";
import { stackMarkdown } from "./stack-markdown.ts";

function entry(position: number, number: number, title: string) {
  const url = `https://github.com/acme/widgets/pull/${number}`;
  const node: GraphNode = {
    kind: "pull",
    repository: "acme/widgets",
    number,
    title,
    state: "open",
    id: url,
    url,
  };
  return { position, node };
}

test("formats a stack from bottom to top with fixed position labels and Markdown links", () => {
  assert.equal(
    stackMarkdown({
      baseBranch: "main",
      complete: true,
      entries: [
        entry(1, 31, "Connect UI"),
        entry(2, 29, "Handle [errors]\ncorrectly"),
        entry(3, 32, "Add schema"),
      ],
    }),
    "**Stack merge order**\n\nBase: `main`\n\n" +
      "[1] [#32 Add schema](https://github.com/acme/widgets/pull/32)\n" +
      "[2] [#29 Handle \\[errors\\] correctly](https://github.com/acme/widgets/pull/29)\n" +
      "[3] [#31 Connect UI](https://github.com/acme/widgets/pull/31)",
  );
});

test("omits the optional base and preserves literal special characters in branch names", () => {
  const entries = [entry(1, 9, "Fix the picker")];
  assert.equal(
    stackMarkdown({ entries, complete: true }),
    "**Stack merge order**\n\n[1] [#9 Fix the picker](https://github.com/acme/widgets/pull/9)",
  );
  assert.match(
    stackMarkdown({ entries, complete: true, baseBranch: "release/`next`" }),
    /Base: `` release\/`next` ``/,
  );
});
