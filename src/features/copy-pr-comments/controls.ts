import { commentAnchor, loadCommentMarkdown } from "./comments";
import type { GithubPage } from "../../github/page";
import { githubLogin } from "../../github/reviewers";

const commentSelector = '[id^="issuecomment-"], [id^="pullrequestreview-"], [id^="discussion_r"]';
const copyPaths = [
  "M0 6.75C0 5.784.784 5 1.75 5h6.5C9.216 5 10 5.784 10 6.75v7.5A1.75 1.75 0 0 1 8.25 16h-6.5A1.75 1.75 0 0 1 0 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h6.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z",
  "M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-2.5a.75.75 0 0 1 0-1.5h2.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25h-7.5a.25.25 0 0 0-.25.25v1.5a.75.75 0 0 1-1.5 0Z",
];
const controlsCss = `
  :host { display: block; margin-block: 4px; }
  .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  button, summary {
    padding: 3px 7px; cursor: pointer; border: 1px solid var(--borderColor-default, #d1d9e0);
    border-radius: 6px; background: var(--bgColor-muted, #f6f8fa);
    color: var(--fgColor-default, #1f2328); font: 12px/1.5 system-ui, sans-serif;
  }
  :host([data-single]) { display: inline-flex; flex: none; align-items: center; margin: 0 4px; }
  .icon { display: grid; place-items: center; padding: 5px; background: transparent; border-color: transparent; }
  .icon:hover, .options button:hover { background: var(--control-transparent-bgColor-hover, #eef1f4); }
  details { position: relative; }
  summary { display: list-item; }
  .options {
    position: absolute; z-index: 5; inset-inline-start: 0; margin-block-start: 4px;
    display: grid; width: max-content; padding: 4px; border-radius: 6px;
    background: var(--bgColor-default, #fff);
    border: 1px solid var(--borderColor-default, #d1d9e0);
    box-shadow: 0 3px 12px #1f232826;
  }
  .options button { border: 0; background: transparent; text-align: start; }
  button:disabled { cursor: default; opacity: .65; }
  [role="status"] { font: 12px/1.5 system-ui, sans-serif; color: var(--fgColor-muted, #59636e); }
  [role="status"]:empty { display: none; }
`;

export function createCommentCopyControls() {
  let scope = "";
  let pending: AbortController | undefined;
  const mounted = new Map<string, { host: HTMLElement; target: Element }>();

  function reset() {
    pending?.abort();
    pending = undefined;
    for (const { host } of mounted.values()) host.remove();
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

    const targets = new Map<string, Element>();
    let firstComment: Element | undefined;
    for (const element of document.querySelectorAll(commentSelector)) {
      if (!commentAnchor.test(element.id) || targets.has(element.id) || !element.childElementCount)
        continue;
      const header =
        element.querySelector(".timeline-comment-actions, [class*='commentHeader__']") ?? element;
      if (!header.getClientRects().length) continue;
      targets.set(element.id, header);
      firstComment ??= element.closest(".js-timeline-item, article") ?? element;
    }
    const path = pathname.toLowerCase().replace(/\/$/u, "");
    const conversation = "/" + current.toLowerCase();
    if (firstComment && (path === conversation || path === conversation + "/conversation")) {
      targets.set("all", firstComment);
    }

    for (const [selection, entry] of mounted) {
      const adjacent =
        selection === "all"
          ? entry.host.nextElementSibling === entry.target
          : entry.host.parentElement === entry.target;
      if (!entry.host.isConnected || targets.get(selection) !== entry.target || !adjacent) {
        entry.host.remove();
        mounted.delete(selection);
      }
    }

    for (const [selection, target] of targets) {
      if (mounted.has(selection)) continue;
      const host = document.createElement("repofit-copy-comments");
      const shadow = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = controlsCss;
      const row = document.createElement("div");
      row.className = "controls";
      const details = selection === "all" ? document.createElement("details") : null;
      const summary = details && document.createElement("summary");
      const optionsBox = details ? document.createElement("div") : row;
      if (details && summary) {
        summary.textContent = "Copy comments";
        optionsBox.className = "options";
        details.append(summary, optionsBox);
        details.addEventListener("keydown", (event) => {
          if (event.key === "Escape" && details.open) {
            event.stopPropagation();
            details.open = false;
            summary.focus();
          }
        });
        row.append(details);
      } else {
        host.dataset.single = "";
      }
      const status = document.createElement("span");
      status.setAttribute("role", "status");
      const options: [string, string][] =
        selection === "all"
          ? [
              ["Copy all comments", "all"],
              ["Copy unresolved comments", "unresolved"],
            ]
          : [["Copy comment as Markdown", selection]];
      for (const [label, filter] of options) {
        const button = document.createElement("button");
        button.type = "button";
        if (details) button.textContent = label;
        else {
          button.className = "icon";
          button.setAttribute("aria-label", label);
          button.title = label;
          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("width", "16");
          svg.setAttribute("height", "16");
          svg.setAttribute("viewBox", "0 0 16 16");
          svg.setAttribute("fill", "currentColor");
          svg.setAttribute("aria-hidden", "true");
          for (const data of copyPaths) {
            const path = document.createElementNS(svg.namespaceURI, "path");
            path.setAttribute("d", data);
            svg.append(path);
          }
          button.append(svg);
        }
        button.addEventListener("click", async (event) => {
          if (!event.isTrusted || pending) return;
          if (details) details.open = false;
          summary?.focus();
          const controller = new AbortController();
          pending = controller;
          button.disabled = true;
          status.textContent = "Loading comments…";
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
            if (!controller.signal.aborted) status.textContent = "Copied.";
          } catch {
            if (!controller.signal.aborted) status.textContent = failure;
          } finally {
            // The clipboard API may reject before it consumes the data promise.
            void content.catch(() => {});
            if (pending === controller) pending = undefined;
            button.disabled = false;
          }
        });
        optionsBox.append(button);
      }
      row.append(status);
      shadow.append(style, row);
      if (selection === "all") target.before(host);
      else if (target.matches(".timeline-comment-actions")) target.prepend(host);
      else target.append(host);
      mounted.set(selection, { host, target });
    }
  }

  return { update, reset };
}
