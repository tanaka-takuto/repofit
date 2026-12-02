import assert from "node:assert/strict";
import { github, openGithubPage } from "./browser.mjs";

const repository = "/example-labs/sidebar";
const pull = repository + "/pull/1";
const pullPage = `<!doctype html><meta charset="utf-8"><title>Open pull request</title>
<meta name="user-login" content="fixture-user">
<span data-testid="header-state" data-status="pullOpened">Open</span>
<section data-overview-sidebar-item>
  <button data-telemetry-action="pull_requests.reviewers.open" aria-haspopup="dialog">Manage reviewers</button>
</section>`;

export async function verifyReviewerPresets(page) {
  await page.route(github + repository + "/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === pull) {
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: pullPage });
    }
    if (pathname === pull + "/page_data/reviewers") {
      return route.fulfill({
        json: {
          availableReviewers: [{ reviewerType: "User", displayLogin: "fixture-reviewer" }],
        },
      });
    }
    return route.abort();
  });
  await openGithubPage(page, pull);
  const presets = page.getByRole("region", { name: "Reviewer presets" });
  const add = presets.getByRole("button", { name: "Add preset" });
  const list = presets.locator(".saved-presets");
  const form = presets.locator("form");
  const animationName = (element) => getComputedStyle(element).animationName;
  await presets.getByText("No saved presets.").waitFor();
  assert.equal(await list.evaluate(animationName), "none");
  await add.click();
  await form.waitFor();
  assert.notEqual(await form.evaluate(animationName), "none", "The preset editor must fade in");
  await form.getByRole("textbox", { name: "Preset name" }).fill("Review team");
  await form.getByRole("checkbox", { name: "@fixture-reviewer" }).check();
  await form.getByRole("button", { name: "Save preset" }).click();
  const edit = presets.getByRole("button", { name: "Edit Review team" });
  await edit.waitFor();
  assert.notEqual(await list.evaluate(animationName), "none", "The preset list must fade back in");

  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    await edit.click();
    await form.waitFor();
    assert.equal(await form.evaluate(animationName), "none");
    await form.getByRole("button", { name: "Cancel" }).click();
    await edit.waitFor();
    assert.equal(await list.evaluate(animationName), "none");
  } finally {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
}
