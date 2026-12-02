import type { GithubPage } from "./page";

export async function fetchCodeRabbitStatus(page: GithubPage, signal: AbortSignal) {
  const response = await fetch(`/${page.repository}/pull/${page.number}/checks`, {
    headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
    credentials: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("GitHub could not load the PR checks.");

  const { payload } = await response.json();
  const html = payload?.["pullRequestsChecksRoute.Main"]?.value;
  if (typeof html !== "string") return "Status unavailable";

  // GitHub returns its Checks panel as HTML. Inspect it without mounting the fragment.
  const fragment = document.createElement("template");
  fragment.innerHTML = html;
  const checks = fragment.content.querySelector('aside[aria-label="Check suites"]');
  if (!checks || !fragment.content.querySelector(".check-page-commit-message-container")) {
    return "Status unavailable";
  }
  const icons = [];
  for (const suite of checks.querySelectorAll('details[id^="sidebar_check_suite_"]')) {
    if (suite.querySelector(":scope > summary")?.textContent?.trim() !== "coderabbitai") continue;
    for (const row of suite.querySelectorAll(".checks-list-item-name")) {
      if (row.querySelector("a[href]")?.textContent?.trim() === "CodeRabbit") {
        icons.push(row.querySelector(".checks-list-item-icon svg"));
      }
    }
  }
  if (!icons.length) return "Not started";
  const [icon] = icons;
  if (icons.length !== 1 || !icon) return "Status unavailable";
  if (icon.matches(".octicon-check")) return "Complete";
  if (icon.matches(".octicon-dot-fill")) return "In progress";
  if (icon.matches(".octicon-skip")) return "Not started";
  return "Status unavailable";
}
