import assert from "node:assert/strict";
import { openGithubPage, repository } from "./browser.mjs";

const path = repository + "/pull/123";
const html = `<!doctype html>
<meta name="user-login" content="octocat">
<header class="gh-header-meta"><span class="State" data-status="pullOpened">Open</span></header>
<section data-overview-sidebar-item aria-label="Reviewers"><a href="/apps/coderabbitai">coderabbitai</a></section>
<div style="height: 750px"></div>
<div id="timeline"></div>
<button type="button" data-telemetry-action="pull_requests.comments.open">Add a comment</button>
<script>
  let commentId = 0;
  const opener = document.querySelector('button');
  opener.addEventListener('click', () => {
    const form = document.createElement('form');
    form.setAttribute('aria-label', 'Add comment form');
    form.innerHTML = '<textarea aria-label="Add a comment"></textarea><span class="validation-tooltip"></span>';
    const field = form.querySelector('textarea');
    const tooltip = form.querySelector('span');
    function submitButton() {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Comment';
      button.dataset.telemetryAction = 'pull_requests.comments.submit';
      return button;
    }
    const inactive = submitButton();
    inactive.setAttribute('aria-disabled', 'true');
    tooltip.append(inactive);
    field.addEventListener('input', () => {
      if (!field.value) return;
      if (!tooltip.isConnected) return;
      const button = submitButton();
      tooltip.replaceWith(button);
      button.addEventListener('click', () => {
        const comment = document.createElement('article');
        comment.id = 'issuecomment-' + ++commentId;
        comment.innerHTML = '<div data-testid="comment-header-left-side-items"><a data-testid="avatar-link" href="/octocat">octocat</a></div><div class="markdown-body"></div>';
        comment.querySelector('.markdown-body').textContent = field.value;
        document.querySelector('#timeline').append(comment);
        form.replaceWith(opener);
      }, { once: true });
    });
    opener.replaceWith(form);
  });
</script>`;

export function codeRabbitFixture() {
  let checkIcon = "";
  return {
    response(pathname) {
      if (pathname === path) return { contentType: "text/html; charset=utf-8", body: html };
      if (pathname !== path + "/checks") return;
      const check = (app, icon) => `
        <details id="sidebar_check_suite_1">
          <summary><span>${app}</span></summary>
          <div class="checks-list-item-name">
            <span class="checks-list-item-icon"><svg class="octicon ${icon}"></svg></span>
            <a href="${path}/checks?check_run_id=1"><span>CodeRabbit</span></a>
          </div>
        </details>`;
      return {
        json: {
          payload: {
            "pullRequestsChecksRoute.Main": {
              value: `<div class="check-page-commit-message-container"></div><aside aria-label="Check suites">
                ${check("github-actions", "octicon-check")}
                ${checkIcon ? check("coderabbitai", checkIcon) : ""}
              </aside>`,
            },
          },
        },
      };
    },
    async verify(page) {
      await openGithubPage(page, path);
      const panel = page.getByRole("region", { name: "CodeRabbit" });
      await panel.getByRole("button", { name: "Review", exact: true }).click();
      await panel.getByText("Comment posted.", { exact: true }).waitFor({ timeout: 3_000 });
      const firstComment = page.locator("#issuecomment-1 .markdown-body");
      assert.equal(await firstComment.textContent(), "@coderabbitai review");
      await page.waitForFunction(() => {
        const comment = document.querySelector("#issuecomment-1 .markdown-body");
        const bounds = comment?.getBoundingClientRect();
        return bounds && bounds.top >= 0 && bounds.bottom <= window.innerHeight;
      });
      await panel.getByText("Not started", { exact: true }).waitFor();

      await page.getByRole("button", { name: "Add a comment", exact: true }).click();
      const editor = page.getByRole("textbox", { name: "Add a comment" });
      await editor.fill("My draft");
      await panel.getByRole("button", { name: "Full review", exact: true }).click();
      await panel.getByText("Finish or clear your GitHub comment draft first.").waitFor();
      assert.equal(await editor.inputValue(), "My draft");
      await editor.fill("");
      await panel.getByRole("button", { name: "Full review", exact: true }).click();
      await panel.getByText("Comment posted.", { exact: true }).waitFor({ timeout: 3_000 });
      assert.equal(
        await page.locator("#issuecomment-2 .markdown-body").textContent(),
        "@coderabbitai full review",
      );

      for (const [icon, label] of [
        ["octicon-dot-fill", "In progress"],
        ["octicon-check", "Complete"],
        ["octicon-x", "Status unavailable"],
        ["octicon-skip", "Not started"],
      ]) {
        checkIcon = icon;
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await panel.getByText(label, { exact: true }).waitFor();
      }
    },
  };
}
