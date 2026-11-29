import assert from "node:assert/strict";
import { test } from "node:test";
import { loadLinkedIssues } from "./check-git.mjs";
import { commitIssue, isIssueBranch, pushRevisions, requireLinkedIssues } from "./git-policy.mjs";

const head = "a".repeat(40);
const other = "b".repeat(40);
const zero = "0".repeat(40);
const repository = "tanaka-takuto/repofit";

test("requires a positive Issue number and a one-line Conventional Commit", () => {
  assert.equal(commitIssue("feat(#123)!: Change the extension action\n"), "123");
  for (const message of [
    "feat: Add an action",
    "fix(#0): Fix it",
    "fix(#01): Fix it",
    "fix(#1): ",
    "fix(#1): Fix it\n\nExtra details",
    "fix(#1): Fix it\n\nSigned-off-by: Example",
  ]) {
    assert.equal(commitIssue(message), null, message);
  }
});

test("checks the destination of each pushed branch", () => {
  const update = (local, oid, remote) => `${local} ${oid} ${remote} ${zero}\n`;
  assert.equal(isIssueBranch("issue/#23"), true);
  assert.equal(isIssueBranch("issue/#23-extension-action"), true);
  assert.equal(isIssueBranch("issue/#23-"), false);
  assert.equal(isIssueBranch("main"), false);
  assert.deepEqual(
    pushRevisions(
      update("refs/heads/topic", head, "refs/heads/issue/#23") +
        update("refs/heads/topic", head, "refs/heads/main") +
        update("refs/heads/delete-me", zero, "refs/heads/delete-me") +
        update("refs/tags/v1", other, "refs/tags/v1"),
    ),
    [head],
  );
  assert.throws(
    () => pushRevisions(update("refs/heads/issue/#23", head, "refs/heads/topic")),
    /topic/,
  );
});

test("requires GitHub links for every Issue cited by new commits", () => {
  assert.doesNotThrow(() => requireLinkedIssues(["1", "2", "2"], ["1", "2"]));
  assert.throws(() => requireLinkedIssues(["1", "2"], ["1"]), /#2/);
});

test("reports an empty Development link set separately from missing cited Issues", () => {
  assert.throws(
    () => requireLinkedIssues(["14"], []),
    /No Issue from this repository is linked in Development\. Link #14/u,
  );
  assert.throws(() => requireLinkedIssues(["14"], ["12"]), /^Error: Link #14 in the pull request/u);
});

function response(oid, nodes, hasNextPage = false, endCursor = null) {
  return {
    data: {
      repository: {
        pullRequest: {
          headRefOid: oid,
          updatedAt: "2026-11-29T00:00:00Z",
          closingIssuesReferences: {
            nodes,
            pageInfo: { hasNextPage, endCursor },
          },
        },
      },
    },
  };
}

test("loads every page of same-repository Issue links from GitHub", async () => {
  const issue = (number, nameWithOwner) => ({
    number,
    repository: { nameWithOwner },
  });
  const cursors = [];
  const links = await loadLinkedIssues({ repository, number: 3, head }, ({ cursor }) => {
    cursors.push(cursor);
    return cursor === null
      ? response(head, [issue(1, repository), issue(99, "other/repo")], true, "next")
      : response(head, [issue(2, repository)]);
  });
  assert.deepEqual(cursors, [null, "next"]);
  assert.deepEqual(links, ["1", "2"]);
});

test("fails if GitHub returns a changed HEAD or partial results", async () => {
  const pr = { repository, number: 3, head };
  await assert.rejects(() => loadLinkedIssues(pr, () => response(other, [])), /HEAD/);
  await assert.rejects(() => loadLinkedIssues(pr, () => response(head, [], true)), /pagination/);
  await assert.rejects(
    () => loadLinkedIssues(pr, () => ({ ...response(head, []), errors: [{}] })),
    /GitHub/,
  );
});
