export type GithubPage = {
  kind: "issue" | "pull";
  repository: string;
  number: string;
};

export function githubPage(path: string): GithubPage | null {
  const match = /^\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/([1-9]\d*)(\/.*)?$/u.exec(path);
  if (!match?.[1] || !match[3]) return null;
  const [, repository, type, number, suffix = ""] = match;
  if (type === "issues" && suffix !== "" && suffix !== "/") return null;
  if (
    type === "pull" &&
    !/^(?:\/?|\/(?:commits|checks|files|changes|conversation)(?:\/.*)?)$/u.test(suffix)
  )
    return null;
  return { kind: type === "issues" ? "issue" : "pull", repository, number };
}

export type GithubState = "open" | "closed" | "merged" | "draft" | "completed" | "not planned";

export function githubState(kind: GithubPage["kind"], status: string): GithubState | null {
  switch (status.toLowerCase()) {
    case "issueopened":
      return kind === "issue" ? "open" : null;
    case "issueclosed":
      return kind === "issue" ? "completed" : null;
    case "issueclosednotplanned":
      return kind === "issue" ? "not planned" : null;
    case "pullopened":
      return kind === "pull" ? "open" : null;
    case "pullclosed":
      return kind === "pull" ? "closed" : null;
    case "pullmerged":
      return kind === "pull" ? "merged" : null;
    case "pulldraft":
    case "draft":
      return kind === "pull" ? "draft" : null;
    default:
      return null;
  }
}

export function readGithubState(page: GithubPage, root: ParentNode): GithubState | null {
  for (const badge of root.querySelectorAll(
    '[data-testid="header-state"], [data-component="StateLabel"][data-status], .gh-header-meta .State',
  )) {
    const status = badge.getAttribute("data-status");
    if (status) {
      const state = githubState(page.kind, status);
      if (state) return state;
      continue;
    }
    const text = badge.textContent?.trim().toLowerCase();
    if (text === "open" || text === "closed" || text === "merged" || text === "draft") return text;
  }
  return null;
}
