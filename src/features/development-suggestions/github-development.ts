import { githubPage, type GithubPage } from "../../github/page";
import { commitIssueNumbers } from "./commit-references";

const origin = "https://github.com";
const pickerTrigger =
  'section[data-overview-sidebar-item] button[aria-label="Development: Link issues"]';
const pickerList = '[role="listbox"][aria-label="issue results"]';

export function developmentIssuePicker() {
  const trigger = document.querySelector(`${pickerTrigger}[aria-expanded="true"]`);
  if (!trigger) return null;
  const field = document.querySelector<HTMLInputElement>('input[placeholder="Search issues"]');
  const list = document.querySelector(pickerList);
  if (!field || !list) return null;
  let anchor: Element = field;
  while (anchor.parentElement && !anchor.parentElement.contains(list)) {
    anchor = anchor.parentElement;
  }
  return anchor.parentElement && anchor.parentElement !== document.body && !anchor.contains(list)
    ? { anchor, field }
    : null;
}

type CommitsRoute = {
  commitGroups?: { commits: { shortMessage?: string; bodyMessageHtml?: string | null }[] }[];
};

type IssueData = {
  id?: string;
  number?: number;
  title?: string;
  state?: string;
  stateReason?: string;
};

type Payload = {
  pullRequestsCommitsRoute?: CommitsRoute;
  issueViewerRoute?: { data?: { repository?: { issue?: IssueData } } };
};

type Issue = {
  id: string;
  number: number;
  title: string;
  state: "open" | "completed" | "not planned";
};

export type SuggestedIssue = Issue & { linked: boolean };

function* payloads(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const script of template.content.querySelectorAll(
    'script[type="application/json"][data-target="react-app.embeddedData"]',
  )) {
    try {
      const data = JSON.parse(script.textContent ?? "{}") as { payload?: Payload } | null;
      if (data?.payload) yield data.payload;
    } catch {
      continue;
    }
  }
}

function commitMessages(html: string) {
  for (const payload of payloads(html)) {
    const groups = payload.pullRequestsCommitsRoute?.commitGroups;
    if (!Array.isArray(groups)) continue;
    const body = document.createElement("template");
    return groups.flatMap(({ commits }) =>
      commits.flatMap(({ shortMessage, bodyMessageHtml }) => {
        body.innerHTML = bodyMessageHtml ?? "";
        return [shortMessage ?? "", body.content.textContent ?? ""];
      }),
    );
  }
  throw new Error("GitHub did not return the pull request commits.");
}

async function read(path: string, accept: string, signal: AbortSignal) {
  const response = await fetch(path, {
    headers:
      accept === "text/html"
        ? { Accept: accept }
        : { Accept: accept, "X-Requested-With": "XMLHttpRequest" },
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  });
  if (!response.ok) throw new Error(`GitHub returned ${response.status} for the pull request.`);
  return response;
}

async function loadIssue(repository: string, number: number, signal: AbortSignal) {
  const response = await read(`/${repository}/issues/${number}`, "text/html", signal);
  for (const payload of payloads(await response.text())) {
    const issue = payload.issueViewerRoute?.data?.repository?.issue;
    if (!issue?.id || !issue.title || issue.number !== number) continue;
    const state =
      issue.state === "OPEN"
        ? "open"
        : issue.stateReason === "NOT_PLANNED" || issue.stateReason === "DUPLICATE"
          ? "not planned"
          : "completed";
    return { id: issue.id, number, title: issue.title, state } satisfies Issue;
  }
  return null;
}

export async function loadIssueSuggestions(page: GithubPage, signal: AbortSignal) {
  const path = `/${page.repository}/pull/${page.number}`;
  const sidebar = document
    .querySelector(pickerTrigger)
    ?.closest("section[data-overview-sidebar-item]");
  const hiddenLinks = sidebar?.querySelector(
    'button[data-telemetry-action="pull_requests.linked_issues.toggle"][aria-expanded="false"]',
  );
  const [commits, development] = await Promise.all([
    read(path + "/commits", "text/html", signal).then((response) => response.text()),
    hiddenLinks
      ? read(path + "/page_data/development", "application/json", signal).then(
          (response) => response.json() as Promise<{ linkedIssues?: { url?: string }[] }>,
        )
      : null,
  ]);
  if (hiddenLinks && !Array.isArray(development?.linkedIssues)) {
    throw new Error("GitHub did not return the linked issues.");
  }
  const linkedIssues = Array.isArray(development?.linkedIssues)
    ? development.linkedIssues
    : [...(sidebar?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])];
  const linked = new Set(
    linkedIssues.flatMap((item) => {
      const url = "href" in item ? item.href : item.url;
      const address = url && URL.parse(url, origin);
      const issue = address && address.origin === origin && githubPage(address.pathname);
      return issue &&
        issue.kind === "issue" &&
        issue.repository.toLowerCase() === page.repository.toLowerCase()
        ? [Number(issue.number)]
        : [];
    }),
  );
  const numbers = commitIssueNumbers(commitMessages(commits)).filter(
    (number) => number !== Number(page.number),
  );
  const issues: SuggestedIssue[] = [];
  for (let offset = 0; offset < numbers.length && !signal.aborted; offset += 6) {
    const batch = await Promise.all(
      numbers
        .slice(offset, offset + 6)
        .map((number) => loadIssue(page.repository, number, signal).catch(() => null)),
    );
    for (const issue of batch) {
      if (issue) issues.push({ ...issue, linked: linked.has(issue.number) });
    }
  }
  return issues;
}

function setFilter(field: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export function issueOption(id: string) {
  const list = document.querySelector(pickerList);
  const selector = `[role="option"][data-id="${CSS.escape(id)}"]`;
  return list?.querySelector<HTMLElement>(selector);
}

export async function selectIssue(
  field: HTMLInputElement,
  page: GithubPage,
  issue: SuggestedIssue,
  selected: boolean,
  signal: AbortSignal,
) {
  const previous = field.value;
  const exact = `${origin}/${page.repository}/issues/${issue.number}`;
  const address = `/${page.repository}/pull/${page.number}`;
  const pickerOpen = () =>
    !signal.aborted &&
    !field.disabled &&
    field.isConnected &&
    (location.pathname === address || location.pathname.startsWith(`${address}/`)) &&
    Boolean(document.querySelector(`${pickerTrigger}[aria-expanded="true"]`));
  if (!pickerOpen()) return false;

  // The native picker must resolve a missing row before it can update its draft selection.
  const needsLookup = !issueOption(issue.id);
  if (needsLookup) setFilter(field, exact);
  const expected = needsLookup ? exact : previous;
  let attempted = false;
  try {
    for (let retry = 0; retry < 60 && pickerOpen() && field.value === expected; retry++) {
      const option = issueOption(issue.id);
      if (option && option.getAttribute("aria-disabled") !== "true") {
        const state = option.getAttribute("aria-selected");
        if (state === String(selected)) return true;
        if (state === String(!selected) && !attempted) {
          option.click();
          attempted = true;
        }
      }
      await new Promise((resolve) => window.setTimeout(resolve, 50));
    }
    return false;
  } finally {
    if (needsLookup && pickerOpen() && field.value === exact) setFilter(field, previous);
  }
}
