import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { openBrowser } from "./browser.mjs";
import { codeRabbitFixture } from "./code-rabbit.mjs";
import { captureDiscussion, discussionResponses } from "./discussion.mjs";
import { verifyIssueSuggestions } from "./issue-suggestions.mjs";
import { verifyMilestoneCalendar, verifyReviewerPresets } from "./sidebar.mjs";

const origin = "https://github.com";
const repository = "/example-labs/atlas";
const filePath = "src/config.ts";
const folderPath = "docs";
const fileUrl = `${origin}${repository}/blob/main/${filePath}`;
const folderUrl = `${origin}${repository}/tree/main/${folderPath}`;
const output = resolve(process.argv[2] ?? "artifacts/screenshots/actual");
const template = await readFile(new URL("./code-page.html", import.meta.url), "utf8");

function codePage(path, content) {
  const payload = {
    codeViewLayoutRoute: {
      repo: { ownerLogin: "example-labs", name: "atlas" },
      path,
      refInfo: { name: "main", currentOid: "a".repeat(40) },
    },
    codeViewBlobLayoutRoute: { blob: { language: "TypeScript" } },
  };
  return template
    .replace("{{PATH}}", path)
    .replace("{{NAME}}", path.split("/").at(-1))
    .replace("{{CONTENT}}", content)
    .replace("{{PAYLOAD}}", JSON.stringify({ payload }));
}

async function verifyPinnedMenu(page) {
  const menu = page.locator("repofit-code-tools .pin-menu");
  for (const open of [false, true]) {
    const faded = await menu.evaluate(async (panel, open) => {
      const before = getComputedStyle(panel).opacity;
      panel.togglePopover(open);
      await new Promise(requestAnimationFrame);
      const fade = panel
        .getAnimations()
        .find((animation) => animation.transitionProperty === "opacity");
      if (!fade) return false;
      fade.currentTime = fade.effect.getTiming().duration / 2;
      const opacity = Number(getComputedStyle(panel).opacity);
      const isRendered = getComputedStyle(panel).display !== "none";
      await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
      return Number(before) === Number(!open) && isRendered && opacity > 0 && opacity < 1;
    }, open);
    assert.ok(faded, `Pinned paths must fade while ${open ? "opening" : "closing"}`);
  }
}

async function verifyPinEditorMotion(menu) {
  const cancel = menu.getByRole("button", { name: "Cancel" });
  const edit = menu.getByRole("button", { name: `Edit description for ${filePath}` });
  for (const [control, opening] of [
    [cancel, false],
    [edit, true],
  ]) {
    const sample = await control.evaluate(async (button) => {
      const row = button.closest("li");
      button.click();
      await new Promise(requestAnimationFrame);
      const panel = row.querySelector(".pin-editor-panel");
      const transitions = panel?.getAnimations() ?? [];
      const properties = transitions.map((animation) => animation.transitionProperty);
      const height = transitions.find((animation) => animation.transitionProperty === "height");
      if (!height) return { properties };
      height.currentTime = height.effect.getTiming().duration / 2;
      const intermediate = panel.getBoundingClientRect().height;
      const full = panel.querySelector("form").getBoundingClientRect().height;
      const inert = panel.inert;
      await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
      return { properties, intermediate, full, inert };
    });
    assert.ok(
      sample.inert === !opening && sample.intermediate > 0 && sample.intermediate < sample.full,
      `The description editor must resize gradually while ${opening ? "opening" : "closing"}. ${JSON.stringify(sample)}`,
    );
  }
}

await mkdir(output, { recursive: true });

// Keep the GitHub origin for the content script and serve every demo response locally.
const context = await openBrowser({ width: 500, height: 330 });

try {
  const pages = new Map([
    [fileUrl, codePage(filePath, 'export const region = "us-east";\nexport const retries = 3;')],
    [folderUrl, codePage(folderPath, "architecture.md\nrunbook.md")],
  ]);
  const discussions = discussionResponses();
  const rabbit = codeRabbitFixture();
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const reviewResponse = rabbit.response(url.pathname);
    if (reviewResponse) return route.fulfill(reviewResponse);
    const body = pages.get(url.href);
    if (body) return route.fulfill({ contentType: "text/html; charset=utf-8", body });
    const response = discussions.get(url.pathname);
    return response ? route.fulfill(response) : route.abort();
  });

  const page = context.pages()[0];
  page.setDefaultTimeout(8_000);
  const menu = page.getByRole("region", { name: "Pinned paths" });
  const description = menu.getByRole("textbox", { name: "Description" });
  const savedDescriptions = menu.locator(".pin-description");
  const save = menu.getByRole("button", { name: "Save description" });

  await page.goto(folderUrl);
  await page.getByRole("button", { name: "Pin path", exact: true }).click();
  await description.fill("Architecture and on-call runbooks");
  await save.click();
  await description.waitFor({ state: "hidden" });
  await savedDescriptions.filter({ hasText: "Architecture and on-call runbooks" }).waitFor();

  await page.goto(fileUrl);
  await page.getByRole("button", { name: "Pin path", exact: true }).click();
  await description.fill("Defaults for local development");
  await save.click();
  await description.waitFor({ state: "hidden" });
  await savedDescriptions.filter({ hasText: "Defaults for local development" }).waitFor();
  await menu.getByText("Architecture and on-call runbooks").waitFor();
  assert.equal(
    await menu.getByRole("link", { name: filePath }).getAttribute("href"),
    `${repository}/blob/main/${filePath}`,
  );
  assert.equal(
    await menu.getByRole("link", { name: folderPath }).getAttribute("href"),
    `${repository}/tree/main/${folderPath}`,
  );
  await page.mouse.move(0, 0);
  await page.screenshot({ path: join(output, "pinned-paths.png"), animations: "disabled" });
  await verifyPinnedMenu(page);

  await page.setViewportSize({ width: 390, height: 420 });
  await menu.getByRole("button", { name: `Edit description for ${filePath}` }).click();
  await description.waitFor();
  assert.equal(await description.inputValue(), "Defaults for local development");
  const bounds = await menu.boundingBox();
  const viewport = page.viewportSize();
  assert.ok(
    bounds &&
      bounds.x >= 0 &&
      bounds.y >= 0 &&
      bounds.x + bounds.width <= viewport.width &&
      bounds.y + bounds.height <= viewport.height,
    "The description editor is outside the narrow viewport",
  );
  await page.mouse.move(0, 0);
  await page.screenshot({ path: join(output, "pin-description.png"), animations: "disabled" });
  await description.fill("Unsaved description");
  await verifyPinEditorMotion(menu);
  assert.equal(await description.inputValue(), "Defaults for local development");

  const pinTrigger = page.getByRole("button", { name: "Pinned paths" });
  await page.mouse.click(1, 1);
  await menu.waitFor({ state: "hidden" });
  await pinTrigger.click();
  await menu.waitFor();
  assert.equal(await description.count(), 0, "Reopening the menu must reset the editor");
  await menu.getByRole("button", { name: `Edit description for ${filePath}` }).click();
  await description.press("Escape");
  await menu.waitFor({ state: "hidden" });
  assert.ok(
    await page
      .locator("repofit-code-tools .pin-menu")
      .evaluate((panel) => !panel.contains(panel.getRootNode().activeElement)),
    "Focus must leave the closed menu",
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    await pinTrigger.click();
    await menu.waitFor();
    assert.equal(await menu.evaluate((panel) => panel.getAnimations().length), 0);
    await menu.getByRole("button", { name: `Edit description for ${filePath}` }).click();
    await description.waitFor();
    assert.equal(
      await description.evaluate(
        (field) => field.closest(".pin-editor-panel").getAnimations().length,
      ),
      0,
    );
    await menu.getByRole("button", { name: "Cancel" }).click();
    await description.waitFor({ state: "hidden" });
    await pinTrigger.press("Escape");
    await menu.waitFor({ state: "hidden" });
  } finally {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }

  await page.setViewportSize({ width: 900, height: 540 });
  await captureDiscussion(page, output);
  await verifyIssueSuggestions(page);
  await verifyReviewerPresets(page);
  await verifyMilestoneCalendar(page);
  await rabbit.verify(page);
} finally {
  await context.close();
}
