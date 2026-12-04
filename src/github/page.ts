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

export function githubPullFiles(pathname: string, search: string) {
  return (
    /^\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*\/(?:files|changes)\/?$/u.test(pathname) &&
    !new URLSearchParams(search).has("sha")
  );
}

export type GithubState = "open" | "closed" | "merged" | "draft" | "completed" | "not planned";

type TabTitle = { original: string; displayed: string };

export function githubTabTitle(
  page: GithubPage | null,
  current: string,
  previous?: TabTitle,
): TabTitle {
  const original = previous?.displayed === current ? previous.original : current;
  const prefix = page?.kind === "issue" ? "[Issue] " : page?.kind === "pull" ? "[PR] " : "";
  const displayed = original && !original.startsWith(prefix) ? prefix + original : original;
  return { original, displayed };
}

export function githubTitleHeader(page: GithubPage, root: ParentNode) {
  const header = root.querySelector(
    page.kind === "issue"
      ? '[data-testid="issue-header"], .gh-header'
      : '[data-telemetry-action="pull_requests.header.region"], .gh-header',
  );
  const title = header?.querySelector(
    page.kind === "issue"
      ? '[data-testid="issue-title"], h1 .js-issue-title'
      : 'h1 .js-issue-title, [data-component="TitleArea"] h1 > [data-component="Text"]',
  );
  if (!header || !title) return null;
  const visibleButtons = [...header.querySelectorAll<HTMLButtonElement>("button")].filter(
    (button) => button.getClientRects().length > 0,
  );
  const editTitleLabel = /^Edit (?:(?:issue|pull request) )?title$/i;
  const edit =
    visibleButtons.find((button) => {
      const labelIds = button.getAttribute("aria-labelledby")?.trim().split(/\s+/u) ?? [];
      const referencedLabel = labelIds
        .map((id) => button.ownerDocument.getElementById(id)?.textContent?.trim())
        .join(" ")
        .trim();
      return (
        button.matches('[data-testid="edit-title"]') ||
        [referencedLabel, button.getAttribute("aria-label"), button.title].some(
          (label) => label && editTitleLabel.test(label.trim()),
        )
      );
    }) ?? visibleButtons.find((button) => button.textContent?.trim() === "Edit");
  const action =
    edit ??
    visibleButtons.findLast((button) =>
      button.closest(
        '[data-component="PH_Actions"], [data-component="PageHeader.ContextAreaActions"], .gh-header-actions',
      ),
    );
  const description = header.querySelector('[data-component="PageHeader.Description"]');
  const titleArea = title.closest('[data-component="TitleArea"]');
  return {
    title,
    anchor: action ?? description ?? titleArea ?? header,
    after: Boolean(action),
    edit,
  };
}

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
