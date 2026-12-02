import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { openBrowser, openGithubPage, repository } from "./browser.mjs";
import { openDiscussionGraph } from "./discussion.mjs";

const output = resolve(process.argv[2] ?? "artifacts/screenshots/live");
await mkdir(output, { recursive: true });
const context = await openBrowser({ width: 1200, height: 580 });
try {
  const page = context.pages()[0];
  page.setDefaultTimeout(15_000);
  await openGithubPage(page, repository + "/blob/main/package.json");
  await page.getByRole("button", { name: "Pin path", exact: true }).click();
  await page.getByRole("textbox", { name: "Description" }).fill("Dependencies and build commands");
  await page.getByRole("button", { name: "Save description" }).click();
  await page.getByRole("textbox", { name: "Description" }).waitFor({ state: "hidden" });
  await page
    .getByRole("region", { name: "Pinned paths" })
    .locator(".pin-description")
    .filter({ hasText: "Dependencies and build commands" })
    .waitFor();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: join(output, "code.png"), animations: "disabled" });
  const toolbar = await page.locator("repofit-code-tools").boundingBox();
  const menu = await page.getByRole("region", { name: "Pinned paths" }).boundingBox();
  assert.ok(toolbar && menu, "The pinned paths controls are outside the page");
  const x = Math.max(0, Math.floor(toolbar.x) - 16);
  const y = Math.max(0, Math.floor(toolbar.y) - 44);
  await page.screenshot({
    path: join(output, "code-detail.png"),
    animations: "disabled",
    clip: {
      x,
      y,
      width: Math.ceil(menu.x + menu.width) - x + 12,
      height: Math.ceil(menu.y + menu.height) - y + 16,
    },
  });
  for (const [path, filename, width, nodes] of [
    ["/issues/14", "issue.png", 1360, [12, 13, 14, 15, 17, 18, 19, 20]],
    ["/pull/18", "pull-request.png", 1000, [12, 14, 18, 19, 20]],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    const graph = await openDiscussionGraph(page, repository + path);
    for (const number of nodes) {
      await graph.getByText("#" + number, { exact: true }).waitFor();
    }
    await page
      .locator("repofit-dependency-graph")
      .locator("details")
      .screenshot({
        path: join(output, filename),
        animations: "disabled",
      });
  }
} finally {
  await context.close();
}
