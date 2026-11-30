import { githubPage, type GithubPage } from "./page.ts";
import { planReviewRequests } from "../features/reviewer-presets/presets.ts";

const triggerSelector =
  'button[data-telemetry-action="pull_requests.reviewers.open"][aria-haspopup="dialog"]';
const requestAction = "pull_requests.reviewers.request";

export function reviewerSection() {
  const trigger = document.querySelector<HTMLButtonElement>(triggerSelector);
  return trigger && !trigger.disabled
    ? trigger.closest("section[data-overview-sidebar-item]")
    : null;
}

export function githubLogin() {
  return (
    document.querySelector<HTMLMetaElement>('meta[name="user-login"]')?.content.toLowerCase() || ""
  );
}

export type Reviewer = { login: string; name: string };

export async function fetchReviewers(
  page: GithubPage,
  signal: AbortSignal,
  query = "",
): Promise<Reviewer[]> {
  const term = query.trim().replace(/^@/u, "");
  const search = term ? `?q=${encodeURIComponent(term)}` : "";
  const response = await fetch(
    `/${page.repository}/pull/${page.number}/page_data/reviewers${search}`,
    {
      headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
      credentials: "same-origin",
      signal,
    },
  );
  if (!response.ok || response.redirected)
    throw new Error("GitHub could not load eligible reviewers.");
  const { availableReviewers } = await response.json();
  if (!Array.isArray(availableReviewers))
    throw new Error("GitHub returned an unfamiliar reviewer list.");
  return availableReviewers.flatMap((reviewer) =>
    reviewer?.reviewerType === "User" &&
    typeof reviewer.displayLogin === "string" &&
    /^[a-z0-9-]+$/i.test(reviewer.displayLogin)
      ? [
          {
            login: reviewer.displayLogin,
            name: typeof reviewer.name === "string" ? reviewer.name : "",
          },
        ]
      : [],
  );
}

function picker() {
  const field = document.querySelector<HTMLInputElement>(
    'input[role="combobox"][placeholder="Type or choose a user"]',
  );
  const list = document.getElementById(field?.getAttribute("aria-controls") ?? "");
  return field && list?.getAttribute("role") === "listbox" ? { field, list } : null;
}

async function waitFor<T>(lookup: () => T | null, checkPage: () => void): Promise<T> {
  for (let attempt = 0; attempt < 40; attempt++) {
    checkPage();
    const result = lookup();
    if (result) return result;
    await new Promise((resolve) => window.setTimeout(resolve, 75));
  }
  throw new Error("GitHub did not confirm the reviewer selection. Check the Reviewers section.");
}

function searchNativePicker(field: HTMLInputElement, value: string) {
  if (field.value === value) return;
  // Use the native setter so React sees a changed value on the input event.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export async function requestReviewers(
  page: GithubPage,
  login: string,
  requested: string[],
  signal: AbortSignal,
) {
  function checkPage() {
    const current = githubPage(location.pathname);
    if (
      signal.aborted ||
      current?.kind !== "pull" ||
      current.number !== page.number ||
      current.repository !== page.repository ||
      githubLogin() !== login
    ) {
      throw new Error("The pull request or GitHub account changed.");
    }
  }
  const trigger = () =>
    reviewerSection()?.querySelector<HTMLButtonElement>(triggerSelector) ?? null;
  const activeElement = document.activeElement as HTMLElement | null;
  let opened = false;

  async function findOption(user: string) {
    checkPage();
    const button = trigger();
    if (!button) throw new Error("The GitHub reviewer picker is unavailable.");
    if (button.getAttribute("aria-expanded") !== "true") {
      button.click();
      opened = true;
    }
    const { field } = await waitFor(picker, checkPage);
    searchNativePicker(field, user);
    return waitFor(() => {
      for (const item of picker()?.list.querySelectorAll<HTMLElement>('[role="option"][data-id]') ??
        []) {
        if (item.dataset.id?.toLowerCase() === user.toLowerCase()) return item;
      }
      return null;
    }, checkPage);
  }

  let confirmed = 0;
  try {
    // Validate every target in the native picker before sending a request.
    const current: string[] = [];
    const eligible: string[] = [];
    for (const user of requested) {
      const option = await findOption(user);
      if (option.getAttribute("aria-selected") === "true") current.push(user);
      else if (
        option.getAttribute("aria-disabled") !== "true" &&
        option.dataset.telemetryAction === requestAction
      )
        eligible.push(user);
    }
    const { add, unavailable } = planReviewRequests(requested, eligible, current);
    if (unavailable.length)
      throw new Error(`GitHub cannot request a review from @${unavailable[0]}.`);
    for (const user of add) {
      const option = await findOption(user);
      if (option.getAttribute("aria-selected") === "true") continue;
      if (
        option.getAttribute("aria-disabled") === "true" ||
        option.dataset.telemetryAction !== requestAction
      ) {
        throw new Error(`GitHub cannot request a review from @${user}.`);
      }
      checkPage();
      option.click();
      await waitFor(() => {
        const items = picker()?.list.querySelectorAll<HTMLElement>(
          '[role="option"][aria-selected="true"]',
        );
        return (
          [...(items ?? [])].some(
            (item) => item.dataset.id?.toLowerCase() === user.toLowerCase(),
          ) || null
        );
      }, checkPage);
      confirmed++;
    }
    return confirmed;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "GitHub could not complete the request.";
    throw new Error(
      confirmed
        ? `${message} GitHub showed ${confirmed} new selection(s) before stopping.`
        : message,
    );
  } finally {
    const button = trigger();
    if (opened && button?.getAttribute("aria-expanded") === "true" && !signal.aborted) {
      try {
        checkPage();
        button.click();
        activeElement?.focus({ preventScroll: true });
      } catch {
        // The original pull request no longer owns the picker.
      }
    }
  }
}
