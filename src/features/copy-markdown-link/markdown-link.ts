import type { GithubPage } from "../../github/page";

export function markdownLink(page: GithubPage, title: string) {
  const kind = page.kind === "issue" ? "issues" : "pull";
  const label = title
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/[\\[\]`*_~<>&]/gu, "\\$&");
  return `[${label}](https://github.com/${page.repository}/${kind}/${page.number})`;
}
