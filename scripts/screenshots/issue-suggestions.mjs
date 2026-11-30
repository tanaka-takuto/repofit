import assert from "node:assert/strict";
import { github, openGithubPage } from "./browser.mjs";

const repository = "/example-labs/atlas";
const path = repository + "/pull/7";
const embeddedData = (payload) =>
  `<script type="application/json" data-target="react-app.embeddedData">${JSON.stringify({ payload })}</script>`;
const picker = `<!doctype html><meta charset="utf-8"><title>Issue suggestions</title>
<section data-overview-sidebar-item>
  <button aria-label="Development: Link issues" aria-expanded="true">Development</button>
  <button data-telemetry-action="pull_requests.linked_issues.toggle" aria-expanded="false">Show linked issues</button>
</section>
<div role="dialog" aria-label="Link issues">
  <div><input placeholder="Search issues"></div>
  <div role="listbox" aria-label="issue results"></div>
</div>
<script>
  const selected = new Set([1, 2]);
  const field = document.querySelector("input");
  const results = document.querySelector('[role="listbox"]');
  function render() {
    const numbers = field.value.endsWith("/issues/2") ? [2] : [1, 3];
    results.replaceChildren(...numbers.map(number => {
      const option = document.createElement("button");
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", selected.has(number));
      option.dataset.id = "issue-" + number;
      option.textContent = "#" + number;
      option.onclick = () => {
        if (selected.has(number)) selected.delete(number);
        else selected.add(number);
        render();
      };
      return option;
    }));
  }
  field.addEventListener("input", render);
  render();
</script>`;

export async function verifyIssueSuggestions(page) {
  let message = "Connect #1 #2 and #3";
  await page.route(github + repository + "/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const sendHtml = (body) => route.fulfill({ contentType: "text/html; charset=utf-8", body });
    if (pathname === path) return sendHtml(picker);
    if (pathname === path + "/commits") {
      return sendHtml(
        embeddedData({
          pullRequestsCommitsRoute: { commitGroups: [{ commits: [{ shortMessage: message }] }] },
        }),
      );
    }
    if (pathname === path + "/page_data/development") {
      return route.fulfill({
        json: { linkedIssues: [1, 2].map((number) => ({ url: repository + "/issues/" + number })) },
      });
    }
    const number = Number(pathname.match(/\/issues\/(\d+)$/u)?.[1]);
    if (number) {
      const issue = { id: "issue-" + number, number, title: "Issue " + number, state: "OPEN" };
      return sendHtml(embeddedData({ issueViewerRoute: { data: { repository: { issue } } } }));
    }
    return route.abort();
  });

  await openGithubPage(page, path);
  const suggestions = page.getByRole("region", { name: "Issues mentioned in commits" });
  const linked = suggestions.getByRole("checkbox", { name: "Issue 1 #1" });
  const hidden = suggestions.getByRole("checkbox", { name: "Issue 2 #2" });
  const unlinked = suggestions.getByRole("checkbox", { name: "Issue 3 #3" });
  await unlinked.waitFor();
  assert.equal(
    await linked.count(),
    1,
    "A referenced issue that is already linked must still be listed",
  );
  assert.ok(await linked.isChecked());
  assert.ok(await hidden.isChecked());
  assert.ok(!(await unlinked.isChecked()));

  const option = page.getByRole("option", { name: "#1", exact: true });
  await unlinked.click();
  await page
    .getByRole("option", { name: "#3", exact: true })
    .and(page.locator('[aria-selected="true"]'))
    .waitFor();
  await linked.click();
  await option.and(page.locator('[aria-selected="false"]')).waitFor();
  await option.click();
  await linked.and(page.locator(":checked")).waitFor();

  await hidden.click();
  await hidden.and(page.locator(":not(:checked)")).waitFor();
  await page.getByRole("option", { name: "#1", exact: true }).waitFor();
  const field = page.getByPlaceholder("Search issues");
  assert.equal(await field.inputValue(), "");
  await field.fill(github + repository + "/issues/2");
  await page
    .getByRole("option", { name: "#2", exact: true })
    .and(page.locator('[aria-selected="false"]'))
    .waitFor();

  message = "Connect #1 #2";
  await openGithubPage(page, path);
  await linked.and(page.locator(":checked")).waitFor();
  await hidden.and(page.locator(":checked")).waitFor();
  assert.equal(await suggestions.getByRole("checkbox").count(), 2);

  message = "Adjust documentation";
  await openGithubPage(page, path);
  await suggestions.getByText("No issue references found in commits.").waitFor();
}
