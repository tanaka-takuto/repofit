import { githubPage, type GithubPage } from "../../github/page";
import { githubLogin } from "../../github/reviewers";
import { milestoneNumber, milestonePage, type Milestone } from "./calendar";

const milestoneLabelSelector =
  '[data-component="ActionList.Item.Label"], [class*="ItemLabel"], [class*="ItemText"]';

export function milestoneControl(kind: GithubPage["kind"]) {
  const button = document.querySelector<HTMLButtonElement>(
    kind === "issue"
      ? '[data-testid="sidebar-milestones-section"] button:is([class*="editButton__"], [aria-haspopup="dialog"], [aria-label="Edit milestones" i], [aria-label="Edit milestone" i])'
      : 'section[data-overview-sidebar-item] button[aria-label="Manage milestone"]',
  );
  const section = button?.closest(
    '[data-testid="sidebar-milestones-section"], section[data-overview-sidebar-item]',
  );
  return button && section && !button.disabled ? { button, section } : null;
}

export function currentMilestone(section: Element, repo: string) {
  for (const link of section.querySelectorAll<HTMLAnchorElement>('a[href*="/milestone/"]')) {
    const number = milestoneNumber(link.href, repo);
    const title = (
      link.querySelector(milestoneLabelSelector)?.textContent ?? link.textContent
    )?.trim();
    if (number && title) return { number, title };
  }
  return null;
}

export async function fetchMilestones(repo: string, signal: AbortSignal) {
  const list = new Map<string, Milestone>();
  const url = new URL(`https://github.com/${repo}/milestones`);
  url.searchParams.set("state", "open");
  for (let page = 1; ; page++) {
    url.searchParams.set("page", String(page));
    const response = await fetch(url, {
      mode: "same-origin",
      credentials: "same-origin",
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    });
    if (!response.ok) throw new Error("Could not load milestones from GitHub.");
    const template = document.createElement("template");
    template.innerHTML = await response.text();
    let result: ReturnType<typeof milestonePage> | undefined;
    for (const script of template.content.querySelectorAll(
      'script[data-target="react-app.embeddedData"]',
    )) {
      try {
        result = milestonePage(JSON.parse(script.textContent ?? "{}"), repo);
        break;
      } catch {
        continue;
      }
    }
    if (!result) throw new Error("GitHub did not return the milestone list.");
    const previous = list.size;
    for (const item of result.items) list.set(item.id, item);
    if (list.size >= result.total) return [...list.values()];
    if (previous === list.size) throw new Error("GitHub returned an incomplete milestone list.");
  }
}

function picker() {
  return document.querySelector<HTMLElement>('[role="listbox"][aria-label="Milestone results"]');
}

export function milestonePicker() {
  const list = picker();
  const field = document.querySelector<HTMLInputElement>('input[placeholder^="Filter milestones"]');
  if (!list || !field) return null;
  let body = field.parentElement;
  while (body && !body.contains(list)) body = body.parentElement;
  return body && body !== document.body && body !== document.documentElement
    ? { body, field, list }
    : null;
}

async function waitFor<T>(read: () => T | null | undefined, check: () => void, message: string) {
  for (let attempt = 0; attempt < 65; attempt++) {
    check();
    const result = read();
    if (result) return result;
    await new Promise((resolve) => window.setTimeout(resolve, 75));
  }
  throw new Error(message);
}

function matchMilestone(milestone: { id?: string; title: string }, selectedOnly: boolean) {
  const options = [
    ...(picker()?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') ??
      []),
  ].filter((option) => !selectedOnly || option.getAttribute("aria-selected") === "true");
  const idMatch = milestone.id && options.find((option) => option.dataset.id === milestone.id);
  if (idMatch) return idMatch;
  const exact = options.filter((option) => {
    if (milestone.id && option.dataset.id) return false;
    const label = option.querySelector(milestoneLabelSelector);
    return (
      (label?.textContent ?? option.getAttribute("aria-label") ?? option.textContent)?.trim() ===
      milestone.title
    );
  });
  return exact.length === 1 ? exact[0] : null;
}

export async function setMilestone(
  page: GithubPage,
  login: string,
  milestone: Milestone | null,
  signal: AbortSignal,
) {
  function check() {
    const current = githubPage(location.pathname);
    if (
      signal.aborted ||
      githubLogin() !== login ||
      current?.kind !== page.kind ||
      current.repository !== page.repository ||
      current.number !== page.number
    )
      throw new Error("The page or GitHub account changed.");
  }

  check();
  const control = milestoneControl(page.kind);
  if (!control) throw new Error("The GitHub milestone picker is unavailable.");
  const assigned = currentMilestone(control.section, page.repository);
  const expected = milestone?.number ?? null;
  if ((assigned?.number ?? null) === expected) return;
  const target = milestone ?? assigned;
  if (!target) return;

  const wasOpen = Boolean(picker());
  try {
    if (!wasOpen) control.button.click();
    const field = await waitFor(
      () => document.querySelector<HTMLInputElement>('input[placeholder^="Filter milestones"]'),
      check,
      "Could not open GitHub’s milestone picker.",
    );
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      field,
      target.title,
    );
    field.dispatchEvent(new Event("input", { bubbles: true }));
    const option = await waitFor(
      () => matchMilestone(target, !milestone),
      check,
      milestone
        ? "GitHub’s milestone picker did not show the requested milestone."
        : "GitHub’s milestone picker did not show the current milestone as selected.",
    );
    check();
    if (option.getAttribute("aria-selected") !== "true" || !milestone) option.click();
    let visibleSince = 0;
    await waitFor(
      () => {
        const latest = milestoneControl(page.kind);
        if (
          !latest ||
          (currentMilestone(latest.section, page.repository)?.number ?? null) !== expected
        ) {
          visibleSince = 0;
          return null;
        }
        visibleSince ||= performance.now();
        return performance.now() - visibleSince >= 450 ? true : null;
      },
      check,
      "GitHub did not confirm the selection. Check the Milestone field and try again.",
    );
  } finally {
    if (!wasOpen && !signal.aborted && picker()) {
      check();
      milestoneControl(page.kind)?.button.click();
    }
  }
}
