import copyButtonCss from "../copy-markdown-link/copy-markdown-button.css?inline";
import copyIconCss from "../copy-markdown-link/copy-markdown-link.css?inline";
import { commentAnchor, loadCommentMarkdown } from "./comments";
import type { GithubPage } from "../../github/page";
import { githubLogin } from "../../github/reviewers";

const commentSelector =
  '[id^="issuecomment-"], [id^="pullrequestreview-"], [id^="discussion_r"], .review-comment[id^="r"]';
const commentMenuSelector =
  'summary[data-dd-action-name="comment.open_menu"], ' +
  '[class*="commentHeader__"] button[aria-haspopup="menu"], ' +
  "button:has(svg.octicon-kebab-horizontal)";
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
  [role="status"] { font: 12px/1.5 system-ui, sans-serif; color: var(--fgColor-muted, #59636e); }
  [role="status"]:empty { display: none; }
`;

// Primer's 16px paths, matching the page-title copy control.
const copyPath =
  "M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z";
const checkPath =
  "M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z";

const commentIconCss = `
  :host { margin: 0 2px; align-self: center; }
  .tooltip { max-inline-size: min(15rem, 70vw); overflow-wrap: anywhere; }
  button[aria-disabled="true"] { cursor: wait; opacity: .65; }
`;

type Target = {
  anchor: Element;
  side: "after" | "before";
};
type Mounted = { host: HTMLElement; anchor: Element };

function commentMenu(comment: Element) {
  for (const trigger of comment.querySelectorAll(commentMenuSelector)) {
    if (trigger.closest(commentSelector) === comment && trigger.getClientRects().length) {
      return trigger.tagName === "SUMMARY" ? trigger.closest("details") : trigger;
    }
  }
  return null;
}

export function createCommentCopyControls() {
  let scope = "";
  let pending: AbortController | undefined;
  const mounted = new Map<string, Mounted>();

  function reset() {
    pending?.abort();
    pending = undefined;
    for (const entry of mounted.values()) entry.host.remove();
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
      // In Files changed, GitHub omits the "discussion_" prefix from review comment IDs.
      const id = element.id.startsWith("r") ? "discussion_" + element.id : element.id;
      if (!commentAnchor.test(id) || !element.getClientRects().length) continue;
      firstComment ??= element.closest(".js-timeline-item, article") ?? element;
      if (targets.has(id)) continue;
      const anchor = commentMenu(element);
      if (anchor) targets.set(id, { anchor, side: "before" });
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
        (target?.side === "after"
          ? entry.host.previousElementSibling
          : entry.host.nextElementSibling) === target?.anchor;
      if (!entry.host.isConnected || target?.anchor !== entry.anchor || !adjacent) {
        entry.host.remove();
        mounted.delete(selection);
      }
    }

    for (const [selection, target] of targets) {
      if (mounted.has(selection)) continue;
      const { anchor } = target;
      const single = selection !== "all";
      const host = document.createElement("repofit-copy-comments");
      if (single) host.dataset.single = "";
      const shadow = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = single ? copyIconCss + copyButtonCss + commentIconCss : controlsCss;
      const row = document.createElement("div");
      row.className = single ? "control" : "controls";
      const status = document.createElement("span");
      status.setAttribute("role", "status");
      const options: [string, string, string][] =
        selection === "all"
          ? [
              ["Copy all comments", "all", "All comments copied."],
              ["Copy unresolved comments", "unresolved", "Unresolved comments copied."],
            ]
          : [["Copy comment as Markdown", selection, "Comment copied."]];
      for (const [label, filter, success] of options) {
        const button = document.createElement("button");
        button.type = "button";
        const tooltip = document.createElement("span");
        const iconPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        let resetFeedback: number | undefined;
        if (single) {
          button.setAttribute("aria-label", label);
          const icon = document.createElementNS(iconPath.namespaceURI, "svg");
          icon.setAttribute("width", "16");
          icon.setAttribute("height", "16");
          icon.setAttribute("viewBox", "0 0 16 16");
          icon.setAttribute("fill", "currentColor");
          icon.setAttribute("aria-hidden", "true");
          iconPath.setAttribute("d", copyPath);
          icon.append(iconPath);
          button.append(icon);
          tooltip.className = "tooltip";
          tooltip.textContent = label;
          tooltip.setAttribute("aria-hidden", "true");
          status.className = "announcement";
          row.dataset.status = "idle";
          function alignTooltip() {
            const { left, right } = button.getBoundingClientRect();
            row.dataset.alignEnd = String(left > window.innerWidth - right);
          }
          button.addEventListener("focus", alignTooltip);
          button.addEventListener("pointerenter", alignTooltip);
          row.append(button, tooltip);
        } else {
          button.textContent = label;
          row.append(button);
        }
        function feedback(state: "idle" | "copying" | "copied" | "failed", message: string) {
          status.textContent = message;
          if (!single) return;
          row.dataset.status = state;
          iconPath.setAttribute("d", state === "copied" ? checkPath : copyPath);
          tooltip.textContent = message || label;
        }
        async function copy(event: Event) {
          if (!event.isTrusted || pending) return;
          window.clearTimeout(resetFeedback);
          const controller = new AbortController();
          pending = controller;
          button.setAttribute("aria-disabled", "true");
          feedback("copying", `${label}…`);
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
            if (!controller.signal.aborted) {
              feedback("copied", success);
              if (single) resetFeedback = window.setTimeout(() => feedback("idle", ""), 2500);
            }
          } catch {
            if (!controller.signal.aborted) feedback("failed", `${label}: ${failure}`);
          } finally {
            // The clipboard API may reject before it consumes the data promise.
            void content.catch(() => {});
            if (pending === controller) pending = undefined;
            button.removeAttribute("aria-disabled");
          }
        }
        button.addEventListener("click", (event) => void copy(event));
      }
      row.append(status);
      shadow.append(style, row);
      if (target.side === "after") anchor.after(host);
      else anchor.before(host);
      mounted.set(selection, { host, anchor });
    }
  }

  return { update, reset };
}
