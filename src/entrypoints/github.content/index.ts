import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { defineContentScript } from "wxt/utils/define-content-script";
import { CodeRabbit } from "../../features/code-rabbit/CodeRabbit";
import { codeRoute } from "../../features/code-tools/code-context";
import codeCss from "../../features/code-tools/code-tools.css?inline";
import { CodeTools } from "../../features/code-tools/CodeTools";
import copyButtonCss from "../../features/copy-markdown-link/copy-markdown-button.css?inline";
import copyCss from "../../features/copy-markdown-link/copy-markdown-link.css?inline";
import { CopyMarkdownLink } from "../../features/copy-markdown-link/CopyMarkdownLink";
import { createCommentCopyControls } from "../../features/copy-pr-comments/controls";
import graphCss from "../../features/dependency-graph/dependency-graph.css?inline";
import { DependencyGraph } from "../../features/dependency-graph/DependencyGraph";
import { createGraphSession } from "../../features/dependency-graph/session";
import { developmentIssuePicker } from "../../features/development-suggestions/github-development";
import suggestionsCss from "../../features/development-suggestions/issue-suggestions.css?inline";
import { IssueSuggestions } from "../../features/development-suggestions/IssueSuggestions";
import fileDependenciesCss from "../../features/file-dependencies/file-dependencies.css?inline";
import { FileDependencies } from "../../features/file-dependencies/FileDependencies";
import "../../features/file-dependencies/native-review.css";
import "../../features/milestone-calendar/milestone-calendar.css";
import { MilestoneCalendar } from "../../features/milestone-calendar/MilestoneCalendar";
import { milestoneControl } from "../../features/milestone-calendar/github-milestones";
import frameCss from "../../features/page-frame/frame.css?inline";
import { PageFrame } from "../../features/page-frame/PageFrame";
import presetsCss from "../../features/reviewer-presets/presets.css?inline";
import { ReviewerPresets } from "../../features/reviewer-presets/ReviewerPresets";
import "../../features/wide-description/wide-description.css";
import { codeRabbitConversation, codeRabbitReviewers } from "../../github/code-rabbit";
import {
  githubPage,
  githubPullFiles,
  githubTabTitle,
  githubTitleHeader,
  readGithubState,
} from "../../github/page";
import { githubLogin, reviewerSection } from "../../github/reviewers";
import statusCss from "../../styles/status-colors.css?inline";
import { StackCopy } from "../../features/dependency-graph/StackCopy";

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
    let codeTools: (ReturnType<typeof mountShadow> & { target: Element; key: string }) | undefined;
    let tabTitle: ReturnType<typeof githubTabTitle> | undefined;
    let copy:
      | (ReturnType<typeof mountShadow> & {
          anchor: Element;
          title: Element;
          path: string;
        })
      | undefined;
    let calendar: (ReturnType<typeof mountShadow> & { key: string }) | undefined;
    let suggestions:
      | (ReturnType<typeof mountShadow> & { field: HTMLInputElement; pageKey: string })
      | undefined;
    let presets: ReturnType<typeof mountShadow> | undefined;
    let rabbit: (ReturnType<typeof mountShadow> & { section: Element; key: string }) | undefined;
    let graph: (ReturnType<typeof mountShadow> & { target: Element; pageKey: string }) | undefined;
    let fileGraph: (ReturnType<typeof mountShadow> & { target: Element; key: string }) | undefined;
    let stackCopy:
      | (ReturnType<typeof mountShadow> & { target: Element; pageKey: string })
      | undefined;
    let graphSession: (ReturnType<typeof createGraphSession> & { key: string }) | undefined;
    let anchor: Element | null = null;
    let presetKey = "";
    let rendered = "";
    let queued = 0;
    const copyResize = new ResizeObserver(schedule);
    const commentCopy = createCommentCopyControls();

    function update() {
      queued = 0;
      const { pathname } = location;
      const login = githubLogin();
      const code = codeRoute.exec(pathname);
      const tree = code ? document.querySelector('react-app[app-name="code-view"]') : null;
      const sticky = tree?.querySelector("#StickyHeader");
      const codeTarget = sticky ?? tree?.querySelector('[data-component="SplitPageLayout.Header"]');
      const codeKey = `${login}:${pathname}`;
      if (
        codeTools &&
        (codeTools.target !== codeTarget ||
          codeTools.key !== codeKey ||
          !codeTools.host.isConnected)
      ) {
        codeTools.root.unmount();
        codeTools.host.remove();
        codeTools = undefined;
      }
      if (code?.[1] && codeTarget && !codeTools) {
        codeTools = {
          ...mountShadow(codeTarget, "repofit-code-tools", codeCss),
          target: codeTarget,
          key: codeKey,
        };
        codeTools.root.render(
          createElement(CodeTools, {
            pathname,
            repository: code[1],
            login,
            isFile: code[2] === "blob",
          }),
        );
      }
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
      commentCopy.update(page, login);
      const pullMetadata =
        page?.kind === "pull"
          ? document.querySelector(
              '[data-telemetry-action="pull_requests.header.region"] [data-component="PageHeader.Description"]',
            )
          : null;
      const graphTarget = page
        ? (pullMetadata ??
          document.querySelector(
            page.kind === "issue"
              ? '[data-testid="issue-metadata-fixed"], .gh-header .gh-header-meta'
              : ".gh-header .gh-header-meta",
          ))
        : null;
      const graphPageKey = page ? `${page.kind}:${page.repository}:${page.number}` : "";
      const fileGraphTarget =
        page?.kind === "pull" && githubPullFiles(pathname, location.search)
          ? document.querySelector(
              'nav[aria-label="Pull request"], nav[aria-label="Pull request navigation"], nav[aria-label="Pull request tabs"]',
            )
          : null;
      if (
        fileGraph &&
        (fileGraph.target !== fileGraphTarget ||
          fileGraph.key !== graphPageKey ||
          !fileGraph.host.isConnected)
      ) {
        fileGraph.root.unmount();
        fileGraph.host.remove();
        fileGraph = undefined;
      }
      if (page && fileGraphTarget && !fileGraph) {
        fileGraph = {
          ...mountShadow(
            fileGraphTarget,
            "repofit-file-dependencies",
            copyButtonCss + fileDependenciesCss,
            true,
          ),
          target: fileGraphTarget,
          key: graphPageKey,
        };
        fileGraph.root.render(createElement(FileDependencies, { page }));
      }
      if (fileGraph) {
        // GitHub can place the tabs in a narrower container than the diff.
        const gutter = 16;
        const { left, right } = fileGraph.host.getBoundingClientRect();
        const viewportWidth = document.documentElement.clientWidth;
        fileGraph.host.style.setProperty(
          "--repofit-file-graph-margin-left",
          `${Math.min(0, gutter - left)}px`,
        );
        fileGraph.host.style.setProperty(
          "--repofit-file-graph-margin-right",
          `${Math.min(0, right - viewportWidth + gutter)}px`,
        );
      }
      const issuePicker = page?.kind === "pull" ? developmentIssuePicker() : null;
      if (
        suggestions &&
        (suggestions.field !== issuePicker?.field ||
          suggestions.pageKey !== graphPageKey ||
          !suggestions.host.isConnected)
      ) {
        suggestions.root.unmount();
        suggestions.host.remove();
        suggestions = undefined;
      }
      if (page && issuePicker && !suggestions) {
        suggestions = {
          ...mountShadow(
            issuePicker.anchor,
            "repofit-issue-suggestions",
            statusCss + suggestionsCss,
            true,
          ),
          field: issuePicker.field,
          pageKey: graphPageKey,
        };
        suggestions.root.render(
          createElement(IssueSuggestions, { page, field: issuePicker.field }),
        );
      }
      if (
        graph &&
        (graph.target !== graphTarget || graph.pageKey !== graphPageKey || !graph.host.isConnected)
      ) {
        const details = graph.host.shadowRoot?.querySelector("details");
        if (graph.pageKey === graphPageKey && details) graphSession?.setOpen(details.open);
        graph.root.unmount();
        graph.host.remove();
        graph = undefined;
      }
      if (graphSession?.key !== graphPageKey) {
        graphSession?.stop();
        graphSession = page ? { ...createGraphSession(page), key: graphPageKey } : undefined;
      }
      if (graphTarget && graphSession && !graph) {
        graph = {
          ...mountShadow(
            graphTarget,
            "repofit-dependency-graph",
            statusCss + graphCss,
            !pullMetadata,
          ),
          target: graphTarget,
          pageKey: graphPageKey,
        };
        graph.root.render(createElement(DependencyGraph, { session: graphSession }));
      }
      const stackTarget =
        page?.kind === "pull"
          ? document.querySelector(
              'button[data-telemetry-action="pull_requests.stack.open_navigation"]',
            )
          : null;
      if (
        stackCopy &&
        (stackCopy.target !== stackTarget ||
          stackCopy.pageKey !== graphPageKey ||
          stackCopy.host.previousElementSibling !== stackTarget)
      ) {
        stackCopy.root.unmount();
        stackCopy.host.remove();
        stackCopy = undefined;
      }
      if (stackTarget && graphSession && !stackCopy) {
        stackCopy = {
          ...mountShadow(stackTarget, "repofit-stack-copy", copyCss + copyButtonCss, true),
          target: stackTarget,
          pageKey: graphPageKey,
        };
        stackCopy.root.render(createElement(StackCopy, { session: graphSession }));
      }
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
          ...mountShadow(
            header.anchor,
            "repofit-copy-markdown-link",
            copyCss + copyButtonCss,
            header.after,
          ),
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
      const milestoneSection = page && login && milestoneControl(page.kind)?.section;
      const milestoneKey =
        page && login ? `${login}:${page.kind}:${page.repository}:${page.number}` : "";
      if (calendar && calendar.key !== milestoneKey) {
        calendar.root.unmount();
        calendar.host.remove();
        calendar = undefined;
      }
      if (page && milestoneSection && !calendar) {
        calendar = {
          ...mountShadow(milestoneSection, "repofit-milestone-calendar", ""),
          key: milestoneKey,
        };
        calendar.root.render(
          createElement(MilestoneCalendar, { page, login, section: milestoneSection }),
        );
      } else if (
        page &&
        calendar &&
        milestoneSection &&
        calendar.host.parentElement !== milestoneSection
      ) {
        // GitHub can replace the sidebar while the milestone picker is saving.
        milestoneSection.append(calendar.host);
        calendar.root.render(
          createElement(MilestoneCalendar, { page, login, section: milestoneSection }),
        );
      }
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
      const rabbitSection =
        page &&
        login &&
        (state === "open" || state === "draft") &&
        codeRabbitConversation(page, pathname)
          ? codeRabbitReviewers()
          : null;
      const rabbitKey = `${login}:${pathname}`;
      if (
        rabbit &&
        (rabbit.section !== rabbitSection || rabbit.key !== rabbitKey || !rabbit.host.isConnected)
      ) {
        rabbit.root.unmount();
        rabbit.host.remove();
        rabbit = undefined;
      }
      if (page && rabbitSection && !rabbit) {
        rabbit = {
          ...mountShadow(rabbitSection, "repofit-code-rabbit", presetsCss, true),
          section: rabbitSection,
          key: rabbitKey,
        };
        rabbit.root.render(createElement(CodeRabbit, { page, login }));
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
        frame = mountShadow(document.body, "repofit-page-frame", statusCss + frameCss);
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
      attributeFilter: [
        "data-status",
        "content",
        "aria-label",
        "aria-labelledby",
        "aria-expanded",
        "href",
        "title",
      ],
    });
    ctx.addEventListener(window, "wxt:locationchange", schedule);
    ctx.addEventListener(window, "resize", schedule);
    ctx.onInvalidated(() => {
      observer.disconnect();
      copyResize.disconnect();
      commentCopy.reset();
      if (queued) cancelAnimationFrame(queued);
      delete document.documentElement.dataset.repofitWideDescription;
      if (tabTitle && document.title === tabTitle.displayed && tabTitle.original !== document.title)
        document.title = tabTitle.original;
      frame?.root.unmount();
      frame?.host.remove();
      codeTools?.root.unmount();
      codeTools?.host.remove();
      copy?.root.unmount();
      copy?.host.remove();
      graph?.root.unmount();
      graph?.host.remove();
      stackCopy?.root.unmount();
      stackCopy?.host.remove();
      graphSession?.stop();
      fileGraph?.root.unmount();
      fileGraph?.host.remove();
      calendar?.root.unmount();
      calendar?.host.remove();
      suggestions?.root.unmount();
      suggestions?.host.remove();
      presets?.root.unmount();
      presets?.host.remove();
      rabbit?.root.unmount();
      rabbit?.host.remove();
    });
    update();
  },
});
