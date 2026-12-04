import assert from "node:assert/strict";
import test from "node:test";
import { diffPreview } from "./diff.ts";

test("previews an available patch with readable row types and reports incomplete text", () => {
  const patch = "@@ -4,2 +4,2 @@\n-old\n+new\n stays\n\\ No newline at end of file";
  const complete = diffPreview({ patch, additions: 1, deletions: 1 });
  assert.equal(complete.kind, "complete");
  assert.deepEqual(
    complete.rows.map(({ kind }) => kind),
    ["hunk", "removed", "added", "context", "note"],
  );
  assert.equal(diffPreview({ patch, additions: 2, deletions: 1 }).kind, "partial");
});

test("distinguishes unavailable patch text and a file with no line changes", () => {
  assert.equal(diffPreview({ additions: 3, deletions: 1 }).kind, "unavailable");
  assert.equal(diffPreview({ additions: 0, deletions: 0 }).kind, "empty");
});
