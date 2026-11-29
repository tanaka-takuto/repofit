import assert from "node:assert/strict";
import test from "node:test";
import { commitIssueNumbers } from "./commit-references.ts";

test("finds unique local issue numbers in commit subjects and bodies in encounter order", () => {
  assert.deepEqual(
    commitIssueNumbers(["fix(#123): Fix #9\n\nRefs #7, #11.", "#9 follows from #123."]),
    [123, 9, 7, 11],
  );
});

test("skips qualified repository references, malformed references, and oversized numbers", () => {
  assert.deepEqual(
    commitIssueNumbers([
      "owner/repo#12 repo#13 https://example.com/#14 ##15 #0 #0001 #123abc #9007199254740993",
      "Keep (#18) and #19.",
    ]),
    [18, 19],
  );
});
