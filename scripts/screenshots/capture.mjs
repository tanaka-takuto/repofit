import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { openBrowser } from "./browser.mjs";
import { captureDiscussion, discussionResponses } from "./discussion.mjs";
import { verifyIssueSuggestions } from "./issue-suggestions.mjs";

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

await mkdir(output, { recursive: true });

// Keep the GitHub origin for the content script and serve every demo response locally.
const context = await openBrowser({ width: 500, height: 330 });

try {
  const pages = new Map([
    [fileUrl, codePage(filePath, 'export const region = "us-east";\nexport const retries = 3;')],
    [folderUrl, codePage(folderPath, "architecture.md\nrunbook.md")],
  ]);
  const discussions = discussionResponses();
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const body = pages.get(url.href);
    if (body) return route.fulfill({ contentType: "text/html; charset=utf-8", body });
    const response = discussions.get(url.pathname);
    return response ? route.fulfill(response) : route.abort();
  });

  const page = context.pages()[0];
  page.setDefaultTimeout(8_000);
  const menu = page.getByRole("region", { name: "Pinned paths" });
  const description = menu.getByRole("textbox", { name: "Description" });
  const save = menu.getByRole("button", { name: "Save description" });

  await page.goto(folderUrl);
  await page.getByRole("button", { name: "Pin path", exact: true }).click();
  await description.fill("Architecture and on-call runbooks");
  await save.click();
  await description.waitFor({ state: "hidden" });
  await menu.getByText("Architecture and on-call runbooks").waitFor();

  await page.goto(fileUrl);
  await page.getByRole("button", { name: "Pin path", exact: true }).click();
  await description.fill("Defaults for local development");
  await save.click();
  await description.waitFor({ state: "hidden" });
  await menu.getByText("Defaults for local development").waitFor();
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
  await page.setViewportSize({ width: 900, height: 540 });
  await captureDiscussion(page, output);
  await verifyIssueSuggestions(page);
} finally {
  await context.close();
}
