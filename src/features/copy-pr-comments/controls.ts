import { commentAnchor, loadCommentMarkdown } from "./comments";
import type { GithubPage } from "../../github/page";
import { githubLogin } from "../../github/reviewers";

const commentSelector = '[id^="issuecomment-"], [id^="pullrequestreview-"], [id^="discussion_r"]';
const controlsCss = `
  :host { display: block; margin-block: 8px 12px; }
  .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
  button {
    padding: 4px 9px; cursor: pointer; border: 1px solid var(--borderColor-default, #d1d9e0);
    border-radius: 6px; background: var(--bgColor-muted, #f6f8fa);
    color: var(--fgColor-default, #1f2328); font: 12px/1.5 system-ui, sans-serif;
  }
  button:hover { background: var(--control-transparent-bgColor-hover, #eef1f4); }
  button:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: 2px; }
  button[aria-disabled="true"] { cursor: wait; opacity: .65; }
  :host([data-single]) { display: inline-flex; align-items: center; min-width: 0; margin: 0 4px; }
  :host([hidden]) { display: none; }
  :host([data-single]) button { background: transparent; border-color: transparent; }
  :host([data-single]) button:hover { background: var(--control-transparent-bgColor-hover, #eef1f4); }
  [role="status"] { font: 12px/1.5 system-ui, sans-serif; color: var(--fgColor-muted, #59636e); }
  :host([data-single]) [role="status"] { max-inline-size: min(12rem, 38vw); overflow-wrap: anywhere; }
  [role="status"]:empty { display: none; }
`;

type Target = {
  anchor: Element;
  side: "after" | "before" | "inside";
  menu?: Element;
  trigger?: HTMLElement;
};
type Mounted = { host: HTMLElement; anchor: Element; menuItem?: HTMLButtonElement };

function individualTarget(element: Element): Target {
  const anchor =
    element.querySelector(".timeline-comment-actions, [class*='commentHeader__']") ?? element;
  const trigger = anchor.querySelector<HTMLElement>(
    'summary[data-dd-action-name="comment.open_menu"]',
  );
  const menu = trigger?.parentElement?.querySelector(":scope > details-menu");
  return { anchor, side: "inside", menu: menu ?? undefined, trigger: trigger ?? undefined };
}

export function createCommentCopyControls() {
  let scope = "";
  let pending: AbortController | undefined;
  const mounted = new Map<string, Mounted>();

  function clear(entry: Mounted) {
    entry.host.remove();
    entry.menuItem?.remove();
  }

  function reset() {
    pending?.abort();
    pending = undefined;
    for (const entry of mounted.values()) clear(entry);
    mounted.clear();
  }

  function update(page: GithubPage | null, login: string) {
    const pathname = location.pathname;
    const current = page?.kind === "pull" ? `${page.repository}/pull/${page.number}` : "";
    const key = current ? `${login}:${pathname}` : "";
    if (scope !== key) {
      reset();
      scope = key;
    }
    if (!current) return;

    const targets = new Map<string, Target>();
    let firstComment: Element | undefined;
    for (const element of document.querySelectorAll(commentSelector)) {
      if (!commentAnchor.test(element.id) || targets.has(element.id) || !element.childElementCount)
        continue;
      const target = individualTarget(element);
      if (!target.anchor.getClientRects().length) continue;
      targets.set(element.id, target);
      firstComment ??= element.closest(".js-timeline-item, article") ?? element;
    }
    const path = pathname.toLowerCase().replace(/\/$/u, "");
    const conversation = "/" + current.toLowerCase();
    if (path === conversation || path === conversation + "/conversation") {
      const nav = document.querySelector('nav[aria-label="Pull request navigation"]');
      if (nav) targets.set("all", { anchor: nav, side: "after" });
      else if (firstComment) targets.set("all", { anchor: firstComment, side: "before" });
    }

    for (const [selection, entry] of mounted) {
      const target = targets.get(selection);
      const adjacent =
        target?.side === "after"
          ? entry.host.previousElementSibling === target.anchor
          : target?.side === "before"
            ? entry.host.nextElementSibling === target.anchor
            : entry.host.parentElement === target?.anchor;
      if (
        !entry.host.isConnected ||
        target?.anchor !== entry.anchor ||
        !adjacent ||
        entry.menuItem?.parentElement !== target?.menu
      ) {
        clear(entry);
        mounted.delete(selection);
      }
    }

    for (const [selection, target] of targets) {
      if (mounted.has(selection)) continue;
      const { anchor, menu, trigger } = target;
      const host = document.createElement("repofit-copy-comments");
      if (selection !== "all") host.dataset.single = "";
      host.hidden = !!menu;
      const shadow = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = controlsCss;
      const row = document.createElement("div");
      row.className = "controls";
      const status = document.createElement("span");
      status.setAttribute("role", "status");
      const options: [string, string, string][] =
        selection === "all"
          ? [
              ["Copy all comments", "all", "All comments copied."],
              ["Copy unresolved comments", "unresolved", "Unresolved comments copied."],
            ]
          : [[menu ? "Copy Markdown with link" : "Copy Markdown", selection, "Comment copied."]];
      let menuItem: HTMLButtonElement | undefined;
      for (const [label, filter, success] of options) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        if (menu) {
          button.className = "dropdown-item btn-link";
          button.style.whiteSpace = "normal";
          button.setAttribute("role", "menuitem");
          menu.append(button);
          menuItem = button;
        } else {
          if (selection !== "all") button.title = "Copy comment as Markdown with its link";
          row.append(button);
        }
        async function copy(event: Event) {
          if (!event.isTrusted || pending) return;
          const dropdown = trigger?.closest("details");
          if (dropdown instanceof HTMLDetailsElement && menu) {
            dropdown.open = false;
            trigger?.focus();
          }
          const controller = new AbortController();
          pending = controller;
          host.hidden = false;
          button.setAttribute("aria-disabled", "true");
          status.textContent = `${label}…`;
          let failure = "Could not copy comments.";
          const pr = new URL("/" + current, location.origin).href;
          const content = loadCommentMarkdown(pr, filter, controller.signal)
            .then((markdown) => {
              controller.signal.throwIfAborted();
              if (location.pathname !== pathname || githubLogin() !== login) {
                throw new Error("The pull request or GitHub account changed.");
              }
              if (!markdown) throw new Error("No matching comments.");
              return new Blob([markdown], { type: "text/plain" });
            })
            .catch((error: unknown) => {
              failure = error instanceof Error ? error.message : failure;
              throw error;
            });
          try {
            // Start the clipboard write while the click is active, even when requests finish later.
            await navigator.clipboard.write([new ClipboardItem({ "text/plain": content })]);
            if (!controller.signal.aborted) status.textContent = success;
          } catch {
            if (!controller.signal.aborted) status.textContent = `${label}: ${failure}`;
          } finally {
            // The clipboard API may reject before it consumes the data promise.
            void content.catch(() => {});
            if (pending === controller) pending = undefined;
            button.removeAttribute("aria-disabled");
          }
        }
        button.addEventListener("click", (event) => void copy(event));
        if (menu) {
          button.addEventListener("keydown", (event) => {
            if (!event.isTrusted || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            event.stopPropagation();
            void copy(event);
          });
        }
      }
      row.append(status);
      shadow.append(style, row);
      if (target.side === "after") anchor.after(host);
      else if (target.side === "before") anchor.before(host);
      else anchor.prepend(host);
      mounted.set(selection, { host, anchor, menuItem });
    }
  }

  return { update, reset };
}
