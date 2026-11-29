import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { defineContentScript } from "wxt/utils/define-content-script";
import copyCss from "../../features/copy-markdown-link/copy-markdown-link.css?inline";
import { CopyMarkdownLink } from "../../features/copy-markdown-link/CopyMarkdownLink";
import frameCss from "../../features/page-frame/frame.css?inline";
import { PageFrame } from "../../features/page-frame/PageFrame";
import presetsCss from "../../features/reviewer-presets/presets.css?inline";
import { ReviewerPresets } from "../../features/reviewer-presets/ReviewerPresets";
import "../../features/wide-description/wide-description.css";
import { githubPage, githubTabTitle, githubTitleHeader, readGithubState } from "../../github/page";
import { githubLogin, reviewerSection } from "../../github/reviewers";

function mountShadow(parent: Element, name: string, css: string, after = false) {
  const host = document.createElement(name);
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  const mount = document.createElement("div");
  shadow.append(style, mount);
  if (after) parent.after(host);
  else parent.append(host);
  return { host, root: createRoot(mount) };
}

function alignCopyWithEdit(host: HTMLElement, edit: HTMLButtonElement) {
  const copyBounds = host.getBoundingClientRect();
  const editBounds = edit.getBoundingClientRect();
  const glyph = edit.querySelector("svg")?.getBoundingClientRect();
  const target = glyph?.height ? glyph : editBounds;
  const offset = target.top + target.height / 2 - (copyBounds.top + copyBounds.height / 2);
  const sameRow =
    copyBounds.height > 0 &&
    Math.min(copyBounds.bottom, editBounds.bottom) > Math.max(copyBounds.top, editBounds.top);
  host.style.setProperty("--copy-offset-y", sameRow ? `${offset}px` : "0px");
}

export default defineContentScript({
  matches: ["https://github.com/*"],
  main(ctx) {
    let frame: { host: HTMLElement; root: Root } | undefined;
    let tabTitle: ReturnType<typeof githubTabTitle> | undefined;
    let copy:
      | (ReturnType<typeof mountShadow> & {
          anchor: Element;
          title: Element;
          path: string;
        })
      | undefined;
    let presets: ReturnType<typeof mountShadow> | undefined;
    let anchor: Element | null = null;
    let presetKey = "";
    let rendered = "";
    let queued = 0;
    const copyResize = new ResizeObserver(schedule);

    function update() {
      queued = 0;
      const { pathname } = location;
      const page = githubPage(pathname);
      const pullTab = pathname.split("/")[5];
      if (page && (page.kind === "issue" || !pullTab || pullTab === "conversation")) {
        document.documentElement.dataset.repofitWideDescription = page.kind;
      } else {
        delete document.documentElement.dataset.repofitWideDescription;
      }
      tabTitle = githubTabTitle(page, document.title, tabTitle);
      if (document.title !== tabTitle.displayed) document.title = tabTitle.displayed;
      const header = page && githubTitleHeader(page, document);
      if (
        copy &&
        (!header ||
          header.anchor !== copy.anchor ||
          header.title !== copy.title ||
          location.pathname !== copy.path ||
          !copy.host.isConnected)
      ) {
        copyResize.disconnect();
        copy.root.unmount();
        copy.host.remove();
        copy = undefined;
      }
      if (page && header && !copy) {
        copy = {
          ...mountShadow(header.anchor, "repofit-copy-markdown-link", copyCss, header.after),
          ...header,
          path: location.pathname,
        };
        if (!header.after) copy.host.dataset.position = "below-title";
        if (header.edit) {
          copyResize.observe(copy.host);
          copyResize.observe(header.edit);
        }
        copy.root.render(createElement(CopyMarkdownLink, { page, title: header.title }));
      }
      if (copy && header?.edit) alignCopyWithEdit(copy.host, header.edit);
      const state = page && readGithubState(page, document);
      const login = githubLogin();
      const section = page?.kind === "pull" && state === "open" && login ? reviewerSection() : null;
      const nextPresetKey = section ? `${page?.repository}/${page?.number}:${login}` : "";
      if (
        anchor !== section ||
        presetKey !== nextPresetKey ||
        (section && !presets?.host.isConnected)
      ) {
        presets?.root.unmount();
        presets?.host.remove();
        presets = undefined;
        anchor = section;
        presetKey = nextPresetKey;
        if (page && section) {
          presets = mountShadow(section, "repofit-reviewer-presets", presetsCss, true);
          presets.root.render(createElement(ReviewerPresets, { page, login }));
        }
      }
      if (!page) {
        frame?.root.unmount();
        frame?.host.remove();
        frame = undefined;
        rendered = "";
        return;
      }
      const key = `${page.kind}:${state}`;
      if (!frame?.host.isConnected) {
        frame?.root.unmount();
        frame = mountShadow(document.body, "repofit-page-frame", frameCss);
        rendered = "";
      }
      if (key !== rendered) {
        frame.root.render(createElement(PageFrame, { kind: page.kind, state }));
        rendered = key;
      }
    }

    function schedule() {
      if (!queued) queued = requestAnimationFrame(update);
    }

    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-status", "content", "aria-label", "aria-labelledby", "title"],
    });
    ctx.addEventListener(window, "wxt:locationchange", schedule);
    ctx.addEventListener(window, "resize", schedule);
    ctx.onInvalidated(() => {
      observer.disconnect();
      copyResize.disconnect();
      if (queued) cancelAnimationFrame(queued);
      delete document.documentElement.dataset.repofitWideDescription;
      if (tabTitle && document.title === tabTitle.displayed && tabTitle.original !== document.title)
        document.title = tabTitle.original;
      frame?.root.unmount();
      frame?.host.remove();
      copy?.root.unmount();
      copy?.host.remove();
      presets?.root.unmount();
      presets?.host.remove();
    });
    update();
  },
});
