import assert from "node:assert/strict";
import { test } from "node:test";
import { markdownLink } from "./markdown-link.ts";

test("formats the issue or pull request title as a canonical Markdown link", () => {
  assert.equal(
    markdownLink({ kind: "issue", repository: "acme/widgets", number: "12" }, "Fix the sidebar"),
    "[Fix the sidebar](https://github.com/acme/widgets/issues/12)",
  );
  assert.equal(
    markdownLink({ kind: "pull", repository: "acme/widgets", number: "34" }, "Update the sidebar"),
    "[Update the sidebar](https://github.com/acme/widgets/pull/34)",
  );
});

test("keeps title punctuation literal and uses a single line", () => {
  assert.equal(
    markdownLink(
      { kind: "issue", repository: "acme/widgets", number: "12" },
      " [UI]  Preserve *stars*\n& `code` ",
    ),
    "[\\[UI\\] Preserve \\*stars\\* \\& \\`code\\`](https://github.com/acme/widgets/issues/12)",
  );
});
