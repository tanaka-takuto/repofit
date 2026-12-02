import { readGithubState, type GithubPage } from "./page";
import { githubLogin } from "./reviewers";

const reviewersSelector =
  'section[data-overview-sidebar-item][aria-label="Reviewers"], [data-channel-event-name="reviewers_updated"]';

export const codeRabbitCommands = {
  review: "@coderabbitai review",
  fullReview: "@coderabbitai full review",
} as const;

export function codeRabbitReviewers() {
  for (const section of document.querySelectorAll(reviewersSelector)) {
    for (const link of section.querySelectorAll<HTMLAnchorElement>("a[href]")) {
      if (
        link.origin === location.origin &&
        /^\/(?:apps\/coderabbitai|coderabbitai(?:%5bbot%5d|\[bot\])?)\/?$/iu.test(link.pathname) &&
        !link.closest('details-menu, [role="dialog"], [role="listbox"]') &&
        link.getClientRects().length
      )
        return section;
    }
  }
  return null;
}

export function codeRabbitConversation(page: GithubPage, pathname: string) {
  const path = pathname.toLowerCase().replace(/\/$/u, "");
  const expected = `/${page.repository.toLowerCase()}/pull/${page.number}`;
  return page.kind === "pull" && (path === expected || path === expected + "/conversation");
}

function composer() {
  const fields = Array.from(
    document.querySelectorAll<HTMLTextAreaElement>(
      'form[aria-label="Add comment form"] textarea, form.js-new-comment-form textarea#new_comment_field',
    ),
  ).filter((field) => !field.disabled && !field.readOnly && field.getClientRects().length);
  const [field, extraField] = fields;
  if (!field || extraField) return null;
  const form = field.closest("form");
  const selector = form?.matches('form[aria-label="Add comment form"]')
    ? 'button[data-telemetry-action="pull_requests.comments.submit"]'
    : 'button[type="submit"]';
  const buttons = Array.from(form?.querySelectorAll<HTMLButtonElement>(selector) ?? []).filter(
    (button) => button.textContent?.trim() === "Comment" && button.getClientRects().length,
  );
  const [button, extraButton] = buttons;
  return form && button && !extraButton ? { form, field, button } : null;
}

async function waitFor<T>(read: () => T | null, verify: () => void, milliseconds: number) {
  const deadline = performance.now() + milliseconds;
  do {
    verify();
    const result = read();
    if (result !== null) return result;
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  } while (performance.now() < deadline);
  return null;
}

function postedComments() {
  return Array.from(document.querySelectorAll('[id^="issuecomment-"]')).filter((comment) =>
    /^issuecomment-\d+$/u.test(comment.id),
  );
}

export async function postCodeRabbitCommand(
  page: GithubPage,
  login: string,
  action: keyof typeof codeRabbitCommands,
  signal: AbortSignal,
) {
  function verify() {
    const state = readGithubState(page, document);
    if (
      signal.aborted ||
      !codeRabbitConversation(page, location.pathname) ||
      githubLogin() !== login ||
      (state !== "open" && state !== "draft") ||
      !codeRabbitReviewers()
    ) {
      throw new Error("The pull request, account, or reviewers changed.");
    }
  }

  verify();
  let target = composer();
  if (!target) {
    const openers = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        'button[data-telemetry-action="pull_requests.comments.open"]',
      ),
    ).filter((button) => !button.disabled && button.getClientRects().length);
    const [opener, extraOpener] = openers;
    if (opener && !extraOpener) {
      opener.click();
      target = await waitFor(composer, verify, 2_000);
    }
  }
  if (!target) throw new Error("Open the GitHub comment editor first.");
  const { form, field } = target;
  if (field.value !== "") throw new Error("Finish or clear your GitHub comment draft first.");

  const command = codeRabbitCommands[action];
  const previous = new Set(postedComments().map(({ id }) => id));
  // Update the native composer through its input event so GitHub owns the comment submission.
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
    field,
    command,
  );
  field.dispatchEvent(new Event("input", { bubbles: true }));

  const button = await waitFor(
    () => {
      const current = composer();
      if (
        !field.isConnected ||
        field.value !== command ||
        (current && (current.field !== field || current.form !== form))
      ) {
        throw new Error("The GitHub comment editor changed. Check the draft before retrying.");
      }
      // GitHub replaces the button when the validation tooltip is removed.
      return current && !current.button.matches(':disabled, [aria-disabled="true"]')
        ? current.button
        : null;
    },
    verify,
    2_000,
  );
  if (!button) throw new Error("GitHub did not enable commenting. Check the comment editor.");
  verify();
  button.click();

  const posted = await waitFor(
    () =>
      postedComments().find(
        (comment) =>
          !previous.has(comment.id) &&
          comment.querySelector(".markdown-body")?.textContent?.trim() === command &&
          Array.from(
            comment.querySelectorAll<HTMLAnchorElement>(
              '.timeline-comment-header a.author[href], [data-testid="comment-header-left-side-items"] a[data-testid="avatar-link"][href]',
            ),
          ).some(
            (link) =>
              link.origin === location.origin && link.pathname.toLowerCase() === `/${login}`,
          ),
      ) ?? null,
    verify,
    10_000,
  );
  if (!posted)
    throw new Error(
      "Comment posting could not be confirmed. Check the conversation before retrying.",
    );
  return posted;
}
