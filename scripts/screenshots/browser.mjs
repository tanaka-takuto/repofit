import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

export const github = "https://github.com";
export const repository = "/tanaka-takuto/repofit";
export const issuePath = repository + "/issues/37";
export const pullPath = repository + "/pull/38";

export async function openGithubPage(page, path) {
  const url = github + path;
  const response = await page.goto(url, { waitUntil: "domcontentloaded" });
  assert.ok(
    response?.ok() && page.url() === url,
    `Could not open ${url}. HTTP ${response?.status() ?? "no response"}, landed at ${page.url()}`,
  );
}

export async function openBrowser(viewport) {
  const extension = fileURLToPath(new URL("../../.output/chrome-mv3", import.meta.url));
  await access(join(extension, "manifest.json"));
  return chromium.launchPersistentContext("", {
    channel: "chromium",
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    serviceWorkers: "block",
    viewport,
    deviceScaleFactor: 2,
    colorScheme: "light",
    locale: "en-US",
    timezoneId: "UTC",
  });
}
