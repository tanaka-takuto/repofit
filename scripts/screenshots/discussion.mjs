import assert from "node:assert/strict";
import { join } from "node:path";
import { github, issuePath, openGithubPage, pullPath, repository } from "./browser.mjs";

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

function html(item, label, status, payload, showStack = false) {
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
    ${
      showStack
        ? `
      <div style="display:flex;align-items:center;gap:8px">
        <strong class="State" data-status="${status}">${label}</strong>
        <div style="display:flex;align-items:center">
          <button type="button" data-telemetry-action="pull_requests.stack.open_navigation" aria-label="Navigate pull request stack, position 1 of 2">▤</button>
        </div>
      </div>`
        : ""
    }
    <div class="gh-header-meta">
      ${showStack ? "" : `<strong class="State" data-status="${status}">${label}</strong>`}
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

export async function openDiscussionGraph(page, path, { checkEntrance = false } = {}) {
  await openGithubPage(page, path);
  if (checkEntrance) {
    await page.waitForFunction(
      () => {
        const map = document
          .querySelector("repofit-dependency-graph")
          ?.shadowRoot?.querySelector('.graph-map[data-animating="entrance"]');
        const current = map?.querySelector('[aria-current="page"]');
        return (
          Number(current?.style.opacity) > 0 &&
          [...map.querySelectorAll(".node:not([aria-current])")].some(
            (card) => card.style.opacity === "0",
          )
        );
      },
      undefined,
      { timeout: 3000 },
    );
  }
  await page.locator("repofit-page-frame").getByRole("img").waitFor();
  await page.getByRole("button", { name: "Copy Markdown link" }).waitFor();
  const graph = page.getByRole("region", { name: "Dependency graph" });
  await graph.and(page.locator('[aria-busy="false"]')).waitFor();
  await graph.locator(".graph-map[data-animating]").waitFor({ state: "hidden" });
  assert.equal(await graph.getByRole("alert").count(), 0, `Could not render graph for ${path}`);
  return graph;
}

async function verifyGraphDisclosure(page, graph) {
  const trigger = page.locator("repofit-dependency-graph summary");
  const expanded = await graph.boundingBox();
  assert.ok(expanded);

  for (const open of [false, true]) {
    const samples = await trigger.evaluate(async (summary, open) => {
      const details = summary.parentElement;
      const panel = details.querySelector(".graph-content");
      const samples = [];
      summary.click();
      for (let frame = 0; frame < 5; frame++) {
        await new Promise(requestAnimationFrame);
        const style = getComputedStyle(details, "::details-content");
        if (details.open === open && panel?.isConnected && style.contentVisibility === "visible") {
          samples.push(Number.parseFloat(style.blockSize));
        }
      }
      return samples;
    }, open);
    assert.ok(
      samples.some((height) => height > 0 && height < expanded.height - 1),
      `Dependencies must show the graph at an intermediate height while ${open ? "opening" : "closing"}`,
    );
    await page.waitForFunction((open) => {
      const details = document
        .querySelector("repofit-dependency-graph")
        .shadowRoot.querySelector("details");
      const style = getComputedStyle(details, "::details-content");
      return open ? style.opacity === "1" : style.contentVisibility === "hidden";
    }, open);
  }

  await trigger.press("Space");
  const details = page.locator("repofit-dependency-graph details");
  await page.waitForFunction(() => {
    const details = document
      .querySelector("repofit-dependency-graph")
      .shadowRoot.querySelector("details");
    const opacity = Number(getComputedStyle(details, "::details-content").opacity);
    return !details.open && opacity > 0 && opacity < 1;
  });
  await trigger.press("Enter");
  await graph.waitFor();
  await graph.getByRole("checkbox", { name: "Hide closed" }).waitFor();

  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    await trigger.press("Space");
    await graph.waitFor({ state: "hidden" });
    assert.equal(await details.evaluate((element) => element.open), false);
    assert.equal(
      await details.evaluate(
        (element) => getComputedStyle(element, "::details-content").contentVisibility,
      ),
      "hidden",
    );
    await trigger.press("Space");
    await graph.waitFor();
  } finally {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
}

async function verifyCopyTooltip(page, host) {
  const tooltip = host.locator(".tooltip");
  const button = host.getByRole("button");
  await page.mouse.move(0, 0);
  await tooltip.waitFor({ state: "hidden" });
  await tooltip.evaluate((element) => {
    let transitions = 0;
    element.addEventListener("transitionend", (event) => {
      if (event.propertyName === "opacity") element.dataset.fades = String(++transitions);
    });
  });

  await button.hover();
  await tooltip.waitFor();
  await tooltip.and(page.locator('[data-fades="1"]')).waitFor({ timeout: 2000 });
  await page.mouse.move(0, 0);
  await tooltip.and(page.locator('[data-fades="2"]')).waitFor({ state: "attached", timeout: 2000 });
  await tooltip.waitFor({ state: "hidden" });

  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    await button.hover();
    await tooltip.waitFor();
    assert.equal(await tooltip.evaluate((element) => element.getAnimations().length), 0);
    await page.mouse.move(0, 0);
    await tooltip.waitFor({ state: "hidden" });
  } finally {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
}

export async function captureDiscussion(page, output) {
  for (const [path, image, frame, linkedNumber] of [
    [issuePath, "issue", "Issue · completed", 38],
    [pullPath, "pull-request", "Pull request · merged", 37],
  ]) {
    const graph = await openDiscussionGraph(page, path, { checkEntrance: path === issuePath });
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
    if (path === issuePath) {
      await verifyGraphDisclosure(page, graph);
      await verifyCopyTooltip(page, page.locator("repofit-copy-markdown-link"));
    }
    if (path === pullPath) {
      await page.setViewportSize({ width: 390, height: 540 });
      await page.getByRole("region", { name: "Inline review comments" }).screenshot({
        path: join(output, "pull-request-inline-comments.png"),
        animations: "disabled",
      });
      await verifyCopyTooltip(page, page.locator("#discussion_r4 repofit-copy-comments"));
    }
  }
  await captureStack(page, output);
  await captureReferences(page, output);
}

async function captureReferences(page, output) {
  const related = {
    id: "pull-39",
    number: 39,
    title: "Follow up on path descriptions",
    state: "OPEN",
    url: repository + "/pull/39",
  };
  const timeline = "https://api.github.com/repos" + issuePath + "/timeline?per_page=100";
  let calls = 0;
  let publicRepository = true;
  const { promise: timelineGate, resolve: releaseTimeline } = Promise.withResolvers();
  await page.route(github + issuePath, (route) => {
    const response = discussionResponses().get(issuePath);
    return route.fulfill({
      ...response,
      body: response.body.replace(
        "<main>",
        `<meta name="octolytics-dimension-repository_public" content="${publicRepository}"><main>
        <div data-testid="issue-body-viewer"><div class="markdown-body"><a href="${related.url}">Follow-up</a></div></div>`,
      ),
    });
  });
  await page.route(github + related.url, (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: html(related, "Open", "pullOpen", {
        pullRequestsLayoutRoute: { pullRequest: related },
      }),
    }),
  );
  await page.route(timeline, async (route) => {
    calls++;
    await timelineGate;
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: [pull, related].map((item) => ({
        event: "cross-referenced",
        source: { issue: { html_url: github + item.url, title: item.title, state: "open" } },
      })),
    });
  });

  await page.setViewportSize({ width: 1140, height: 900 });
  const graph = await openDiscussionGraph(page, issuePath);
  const toggle = graph.getByRole("checkbox", { name: "Show references" });
  const hideClosed = graph.getByRole("checkbox", { name: "Hide closed" });
  const merged = graph.locator('a[href$="/pull/38"]');
  const reference = graph.locator('a[data-edge-relation="references"][href$="/pull/39"]');
  const transitioning = graph.locator(".graph-map[data-animating]");
  assert.ok(!(await toggle.isChecked()));
  assert.ok(!(await hideClosed.isChecked()));
  await merged.waitFor();
  assert.equal(calls, 0);
  assert.equal(await reference.count(), 0);
  await toggle.check();
  try {
    await reference.waitFor();
    assert.equal(await graph.getAttribute("aria-busy"), "true");
    await page.locator("repofit-dependency-graph .loading-spinner").waitFor();
  } finally {
    releaseTimeline();
  }
  await graph.and(page.locator('[aria-busy="false"]')).waitFor();
  await transitioning.waitFor({ state: "hidden" });
  await graph.locator('text[data-relation="references"]').waitFor();
  assert.equal(calls, 1);
  assert.equal(await merged.count(), 1);
  const legend = graph.getByRole("list", { name: "Arrow legend" });
  assert.ok((await legend.boundingBox()).y < (await graph.locator(".graph-map").boundingBox()).y);
  await page.setViewportSize({ width: 390, height: 400 });
  assert.ok(
    await graph.evaluate((panel) => {
      const map = panel.querySelector(".graph-map");
      return (
        panel.scrollHeight === panel.clientHeight &&
        panel.scrollWidth === panel.clientWidth &&
        map.getBoundingClientRect().right <= panel.getBoundingClientRect().right
      );
    }),
    "A narrow graph must fit without scrolling inside the panel",
  );
  await page.setViewportSize({ width: 390, height: 680 });
  await graph.screenshot({
    path: join(output, "issue-references-narrow.png"),
    animations: "disabled",
  });
  await page.setViewportSize({ width: 1140, height: 900 });
  await graph.screenshot({ path: join(output, "issue-references.png"), animations: "disabled" });
  await hideClosed.check();
  await transitioning.waitFor({ timeout: 1500 });
  assert.equal(await graph.locator(".graph-exit a").count(), 0);
  await merged.waitFor({ state: "hidden" });
  await graph.locator('path[data-relation="linkedPulls"]').waitFor({ state: "hidden" });
  await graph.locator('a[aria-current="page"][href$="/issues/37"]').waitFor();
  await reference.waitFor();
  await hideClosed.uncheck();
  await merged.waitFor();
  await graph.locator('path[data-relation="linkedPulls"]').waitFor();
  await transitioning.waitFor({ state: "hidden" });
  await toggle.uncheck();
  await reference.waitFor({ state: "hidden" });
  await transitioning.waitFor({ state: "hidden" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await hideClosed.check();
  await merged.waitFor({ state: "hidden" });
  assert.equal(await transitioning.count(), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  publicRepository = false;
  await openDiscussionGraph(page, issuePath);
  await toggle.check();
  await reference.waitFor();
  await graph.getByRole("status").filter({ hasText: "Some references may be missing" }).waitFor();
  assert.equal(calls, 1, "Private repositories must use the GitHub web session");

  await page.route(github + pullPath, (route) => {
    const response = discussionResponses().get(pullPath);
    return route.fulfill({
      ...response,
      body: response.body.replace(
        "<main>",
        `<main><div id="diff-comparison-viewer-container">
          <section aria-labelledby="description-title">
            <h2 id="description-title">Description</h2>
            <div class="markdown-body safe-html-box__fixture"><a href="${related.url}">Follow-up</a></div>
          </section>
        </div>`,
      ),
    });
  });
  await page.route(github + pullPath + "/page_data/stacks", (route) =>
    route.fulfill({ json: { stack: null } }),
  );
  const pullGraph = await openDiscussionGraph(page, pullPath);
  await pullGraph.getByRole("checkbox", { name: "Show references" }).check();
  await pullGraph
    .locator(`a[data-edge-relation="references"][href="${github + related.url}"]`)
    .waitFor();
}

async function captureStack(page, output) {
  await page.route(github + pullPath, (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: html(
        pull,
        "Merged",
        "pullMerged",
        {
          pullRequestsLayoutRoute: { pullRequest: pull },
        },
        true,
      ),
    }),
  );
  const stacked = {
    id: "pull-39",
    number: 39,
    title: "Wire up the pinned path editor",
    state: "OPEN",
    url: repository + "/pull/39",
  };
  const independent = {
    id: "pull-40",
    number: 40,
    title: "Document pinned paths",
    state: "OPEN",
    url: repository + "/pull/40",
  };
  let size = 2;
  await page.route(github + pullPath + "/page_data/stacks", (route) =>
    route.fulfill({
      json: { stack: { number: 1, baseBranch: "main", size, pulls: [stacked, pull] } },
    }),
  );
  await page.route(github + issuePath + "/closed_by_pull_requests_references.json*", (route) =>
    route.fulfill({
      json: {
        data: { node: { closedByPullRequestsReferences: { nodes: [pull, stacked, independent] } } },
      },
    }),
  );
  await page.setViewportSize({ width: 1140, height: 900 });
  const graph = await openDiscussionGraph(page, pullPath);
  const stackedCard = graph
    .getByRole("region", { name: "Pull request stack" })
    .getByRole("link", { name: /#39/ });
  await stackedCard.waitFor();
  assert.equal(await graph.getByRole("link", { name: /#39/ }).count(), 1);
  await graph
    .getByRole("list", { name: "Sibling pull requests" })
    .getByRole("link", { name: /#40/ })
    .waitFor();

  const endpoints = await graph.locator(".graph-map").evaluate(
    (map, urls) => {
      const origin = map.getBoundingClientRect();
      const issue = map.querySelector(`[href="${urls.issue}"]`).getBoundingClientRect();
      const stacked = map.querySelector(`[href="${urls.stacked}"]`).getBoundingClientRect();
      return [...map.querySelectorAll('path[data-relation="siblings"]')].map((path) => {
        const start = path.getPointAtLength(0);
        const end = path.getPointAtLength(path.getTotalLength());
        return {
          fromIssue:
            Math.abs(start.x + origin.left - issue.right) < 1 &&
            Math.abs(start.y + origin.top - (issue.top + issue.height / 2)) < 1,
          toStack:
            Math.abs(end.x + origin.left - stacked.left) < 1 &&
            Math.abs(end.y + origin.top - (stacked.top + stacked.height / 2)) < 1,
        };
      });
    },
    { issue: github + issuePath, stacked: github + stacked.url },
  );
  assert.equal(endpoints.length, 2);
  assert.ok(endpoints.every(({ fromIssue }) => fromIssue));
  assert.equal(endpoints.filter(({ toStack }) => toStack).length, 1);
  const native = page.getByRole("button", { name: /Navigate pull request stack/ });
  await native.waitFor();
  const copy = page.getByRole("button", { name: "Copy stack as Markdown", exact: true });
  await copy.waitFor();
  assert.ok(
    await native.evaluate((button) => button.nextElementSibling?.tagName === "REPOFIT-STACK-COPY"),
    "The stack copy button must be next to GitHub's stack control",
  );
  assert.equal(
    await graph.getByRole("button", { name: "Copy stack as Markdown", exact: true }).count(),
    0,
  );
  await page.locator(".gh-header").screenshot({
    path: join(output, "pull-request-stack.png"),
    animations: "disabled",
  });
  await page.locator("repofit-dependency-graph summary").click();
  await graph.waitFor({ state: "hidden" });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: github });
  await copy.click();
  await page.getByRole("status").filter({ hasText: "Copied stack as Markdown" }).waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "**Stack merge order**\n\nBase: `main`\n\n" +
      `[1] [#38 ${pull.title}](${github}${pullPath})\n` +
      `[2] [#39 ${stacked.title}](${github}${stacked.url})`,
  );
  size = 3;
  stacked.isDraft = true;
  await openDiscussionGraph(page, pullPath);
  await stackedCard.waitFor();
  assert.equal(await copy.count(), 0, "An incomplete stack must not offer to copy all its PRs");
  assert.equal(await stackedCard.getAttribute("data-state"), "draft");
  const statusColors = () =>
    stackedCard.evaluate((card) => ({
      icon: getComputedStyle(card.querySelector("svg")).color,
      border: getComputedStyle(card).borderInlineStartColor,
    }));
  assert.deepEqual(await statusColors(), {
    icon: "rgb(89, 99, 110)",
    border: "rgb(89, 99, 110)",
  });
  const theme = await page.addStyleTag({ content: ":root { --fgColor-draft: #9198a1; }" });
  try {
    assert.deepEqual(await statusColors(), {
      icon: "rgb(145, 152, 161)",
      border: "rgb(145, 152, 161)",
    });
  } finally {
    await theme.evaluate((style) => style.remove());
  }
  await page.unroute(github + issuePath + "/closed_by_pull_requests_references.json*");
}
