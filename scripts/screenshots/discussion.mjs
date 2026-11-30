import assert from "node:assert/strict";
import { join } from "node:path";
import { issuePath, openGithubPage, pullPath } from "./browser.mjs";

const title = "Add pinned paths with optional descriptions";
const issue = { id: "issue-37", number: 37, title, state: "CLOSED", url: issuePath };
const pull = {
  id: "pull-38",
  number: 38,
  title: "feat(#37): " + title,
  state: "MERGED",
  url: pullPath,
};
const empty = { nodes: [], pageInfo: { hasNextPage: false } };

function html(item, label, status, payload) {
  return `<!doctype html><html lang="en">
<meta charset="utf-8"><title>${item.title}</title>
<style>
  body { margin: 0; color: #1f2328; font: 15px/1.5 Arial, sans-serif; }
  main { padding: 40px; }
  h1 { margin: 10px 0; font-size: 24px; }
  p { color: #59636e; }
  .gh-header-meta { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; }
  .timeline-comment-header { display: flex; align-items: center; justify-content: space-between; }
  .timeline-comment-actions, .fixture-comment-actions { display: flex; align-items: center; }
  [aria-label="Comment options"] {
    display: grid; place-items: center; width: 24px; height: 32px;
    padding: 0; border: 0; background: transparent; font: inherit;
  }
  article { margin-top: 20px; border: 1px solid #d1d9e0; padding: 16px; border-radius: 8px; }
</style>
<main>
  <strong>tanaka-takuto / repofit</strong>
  <header class="gh-header">
    <h1><span class="js-issue-title">${item.title}</span> #${item.number}</h1>
    <div class="gh-header-meta">
      <strong class="State" data-status="${status}">${label}</strong>
    </div>
  </header>
  ${item === pull ? '<nav aria-label="Pull request navigation">Conversation</nav>' : ""}
  <article>Save frequently used files and folders in the Code tab.</article>
  ${
    item === pull
      ? `
  <article id="issuecomment-1"><header class="timeline-comment-header">Reviewer<div class="timeline-comment-actions"><details><summary data-dd-action-name="comment.open_menu" aria-label="Comment options">…</summary><details-menu></details-menu></details></div></header><p>The description remains visible after reopening the menu.</p></article>
  <section id="pullrequestreview-2" aria-label="Inline review comments">
    <article id="r3" class="review-comment"><header class="timeline-comment-header">Reviewer<div class="timeline-comment-actions"><details><summary data-dd-action-name="comment.open_menu" aria-label="Comment options">…</summary><details-menu></details-menu></details></div></header><p>Keep the existing action group on the header row.</p></article>
    <article id="discussion_r4"><header class="timeline-comment-header commentHeader__fixture">Reviewer<div class="fixture-comment-actions"><button type="button" aria-haspopup="menu" aria-label="Comment options">…</button></div></header><p>Keep the same layout in React comments.</p></article>
    <article id="discussion_r5"><header>Collapsed comment</header></article>
  </section>`
      : ""
  }
  <script type="application/json" data-target="react-app.embeddedData">${JSON.stringify({ payload })}</script>
</main></html>`;
}

export function discussionResponses() {
  return new Map([
    [
      issuePath,
      {
        contentType: "text/html; charset=utf-8",
        body: html(issue, "Completed", "issueClosed", {
          issueViewerRoute: {
            data: {
              repository: {
                issue: {
                  ...issue,
                  stateReason: "COMPLETED",
                  parent: null,
                  topBlockedBy: empty,
                  topBlocking: empty,
                },
              },
            },
          },
        }),
      },
    ],
    [
      pullPath,
      {
        contentType: "text/html; charset=utf-8",
        body: html(pull, "Merged", "pullMerged", {
          pullRequestsLayoutRoute: { pullRequest: pull },
        }),
      },
    ],
    [
      issuePath + "/nested_sub_issues",
      { json: { data: { repository: { issue: { subIssues: empty } } } } },
    ],
    [
      issuePath + "/closed_by_pull_requests_references.json",
      { json: { data: { node: { closedByPullRequestsReferences: { nodes: [pull] } } } } },
    ],
    [pullPath + "/page_data/development", { json: { linkedIssues: [issue] } }],
    [pullPath + "/page_data/stacks", { json: { stack: null } }],
  ]);
}

export async function openDiscussionGraph(page, path) {
  await openGithubPage(page, path);
  await page.locator("repofit-page-frame").getByRole("img").waitFor();
  await page.getByRole("button", { name: "Copy Markdown link" }).waitFor();
  const graph = page
    .getByRole("region", { name: "Dependency graph" })
    .and(page.locator('[aria-busy="false"]'));
  await graph.waitFor();
  assert.equal(await graph.getByRole("alert").count(), 0, `Could not render graph for ${path}`);
  return graph;
}

export async function captureDiscussion(page, output) {
  for (const [path, image, frame, linkedNumber] of [
    [issuePath, "issue", "Issue · completed", 38],
    [pullPath, "pull-request", "Pull request · merged", 37],
  ]) {
    const graph = await openDiscussionGraph(page, path);
    const badge = page.locator("repofit-page-frame").getByRole("img");
    assert.equal(await badge.getAttribute("aria-label"), frame);
    await graph.getByText("#" + linkedNumber, { exact: true }).waitFor();
    assert.equal(await graph.getByRole("status").count(), 0);
    if (path === pullPath) {
      await page.setViewportSize({ width: 900, height: 720 });
      await page.getByRole("button", { name: "Copy all comments", exact: true }).waitFor();
      await page.getByRole("button", { name: "Copy unresolved comments", exact: true }).waitFor();
      for (const id of ["issuecomment-1", "r3", "discussion_r4"]) {
        const comment = page.locator("#" + id);
        const copy = comment.getByRole("button", { name: "Copy comment as Markdown", exact: true });
        await copy.waitFor();
        const box = await copy.boundingBox();
        const menu = await comment.locator('[aria-label="Comment options"]').boundingBox();
        assert.ok(
          box &&
            menu &&
            box.x + box.width <= menu.x &&
            Math.abs(box.y + box.height / 2 - menu.y - menu.height / 2) <= 2,
          `Copy for ${id} must share the comment options row`,
        );
      }
      assert.equal(await page.locator("#discussion_r5 repofit-copy-comments").count(), 0);
    }
    await page.screenshot({ path: join(output, image + ".png"), animations: "disabled" });
    if (path === pullPath) {
      await page.setViewportSize({ width: 390, height: 540 });
      await page.getByRole("region", { name: "Inline review comments" }).screenshot({
        path: join(output, "pull-request-inline-comments.png"),
        animations: "disabled",
      });
    }
  }
}
