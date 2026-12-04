import assert from "node:assert/strict";
import { test } from "node:test";
import { githubPage, githubPullFiles, githubState, githubTabTitle } from "./page.ts";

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

test("marks the tab title once and switches the label when navigating", () => {
  const issue = githubPage("/owner/repo/issues/5");
  const pull = githubPage("/owner/repo/pull/42/files");
  const original = "Improve navigation · GitHub";
  const issueTitle = githubTabTitle(issue, original);
  assert.equal(issueTitle.displayed, `[Issue] ${original}`);
  assert.deepEqual(githubTabTitle(issue, issueTitle.displayed, issueTitle), issueTitle);
  const pullTitle = githubTabTitle(pull, issueTitle.displayed, issueTitle);
  assert.equal(pullTitle.displayed, `[PR] ${original}`);
  assert.equal(githubTabTitle(null, pullTitle.displayed, pullTitle).displayed, original);
});

test("preserves title changes from GitHub and labels that were already present", () => {
  const issue = githubPage("/owner/repo/issues/5");
  const oldTitle = githubTabTitle(issue, "Old title");
  assert.equal(githubTabTitle(issue, "New title", oldTitle).displayed, "[Issue] New title");
  const nativeTitle = githubTabTitle(issue, "[Issue] Native title");
  assert.equal(
    githubTabTitle(null, nativeTitle.displayed, nativeTitle).displayed,
    "[Issue] Native title",
  );
});

test("recognizes the full Files changed tab in both GitHub layouts", () => {
  assert.equal(githubPullFiles("/owner/repo/pull/42/changes", ""), true);
  assert.equal(githubPullFiles("/owner/repo/pull/42/files", "?w=1"), true);
  assert.equal(githubPullFiles("/owner/repo/pull/42/changes/", ""), true);
  assert.equal(githubPullFiles("/owner/repo/pull/42/changes", "?sha=abcdef"), false);
  assert.equal(githubPullFiles("/owner/repo/pull/42/files/abcdef", ""), false);
  assert.equal(githubPullFiles("/owner/repo/pull/42/conversation", ""), false);
});
