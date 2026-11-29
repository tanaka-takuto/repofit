import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { defineContentScript } from "wxt/utils/define-content-script";
import frameCss from "../../features/page-frame/frame.css?inline";
import { PageFrame } from "../../features/page-frame/PageFrame";
import presetsCss from "../../features/reviewer-presets/presets.css?inline";
import { ReviewerPresets } from "../../features/reviewer-presets/ReviewerPresets";
import { githubPage, readGithubState } from "../../github/page";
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

export default defineContentScript({
  matches: ["https://github.com/*"],
  main(ctx) {
    let frame: { host: HTMLElement; root: Root } | undefined;
    let presets: ReturnType<typeof mountShadow> | undefined;
    let anchor: Element | null = null;
    let presetKey = "";
    let rendered = "";
    let queued = 0;

    function update() {
      queued = 0;
      const page = githubPage(location.pathname);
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
      attributeFilter: ["data-status", "content"],
    });
    ctx.addEventListener(window, "wxt:locationchange", schedule);
    ctx.onInvalidated(() => {
      observer.disconnect();
      if (queued) cancelAnimationFrame(queued);
      frame?.root.unmount();
      frame?.host.remove();
      presets?.root.unmount();
      presets?.host.remove();
    });
    update();
  },
});
