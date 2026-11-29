import assert from "node:assert/strict";
import { test } from "node:test";
import { githubPage, githubState } from "./page.ts";

test("identifies only issue and pull request detail pages, including PR tabs", () => {
  assert.deepEqual(githubPage("/Owner/Repo/pull/42/files"), {
    kind: "pull",
    repository: "Owner/Repo",
    number: "42",
  });
  assert.equal(githubPage("/owner/repo/issues/5")?.kind, "issue");
  for (const path of [
    "/owner/repo/pulls",
    "/owner/repo/issues",
    "/owner/repo/compare/main...next",
    "/owner/repo/issues/5/show_partial",
  ]) {
    assert.equal(githubPage(path), null, path);
  }
});

test("uses the page type and normalizes GitHub badge states", () => {
  assert.equal(githubState("pull", "pullMerged"), "merged");
  assert.equal(githubState("pull", "pullDraft"), "draft");
  assert.equal(githubState("issue", "issueClosed"), "completed");
  assert.equal(githubState("issue", "issueClosedNotPlanned"), "not planned");
  assert.equal(githubState("issue", "pullOpened"), null);
  assert.equal(githubState("pull", ""), null);
});
