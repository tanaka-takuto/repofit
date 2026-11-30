import { githubPage, type GithubPage } from "../../github/page.ts";
import { githubSessionRead, loadGraphNode, pathFor, toNode } from "./load-graph.ts";
import type { DependencyGraph, GraphNode } from "./load-graph.ts";

const github = "https://github.com";
const api = "https://api.github.com";

export function referencePage(href: string) {
  const url = URL.parse(href, github);
  return url?.origin === github ? githubPage(url.pathname) : null;
}

export function addReferences(graph: DependencyGraph, references: GraphNode[]): DependencyGraph {
  const seen = new Set([
    graph.focus.id,
    ...graph.groups.flatMap(({ nodes }) => nodes.map(({ id }) => id)),
    ...(graph.stack?.entries.map(({ node }) => node.id) ?? []),
  ]);
  const nodes = references.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return nodes.length
    ? { ...graph, groups: [...graph.groups, { kind: "references", nodes }] }
    : graph;
}

type TimelineConnection = {
  pageInfo?: { hasNextPage?: boolean; hasPreviousPage?: boolean };
  edges?: { node?: { __typename?: string; source?: { url?: string } } }[];
};

function pageReferences(root: DocumentFragment, current: GithubPage) {
  const links = [
    ...root.querySelectorAll<HTMLAnchorElement>(
      '[data-testid="issue-body-viewer"] .markdown-body a[href], ' +
        '[data-testid="issue-viewer-comments-container"] .markdown-body a[href], ' +
        ".js-comment-body.markdown-body a[href], " +
        "#diff-comparison-viewer-container .markdown-body a[href], " +
        '.js-timeline-item[data-gid^="CRE_"] [id^="ref-"] a[data-hovercard-type]',
    ),
  ].map(
    (link) =>
      link.getAttribute("data-hovercard-url")?.replace(/\/hovercard$/u, "") ??
      link.getAttribute("href") ??
      "",
  );

  let incomplete = false;
  if (current.kind === "issue") {
    for (const script of root.querySelectorAll(
      'script[type="application/json"][data-target="react-app.embeddedData"]',
    )) {
      const data = JSON.parse(script.textContent ?? "{}") as {
        payload?: {
          issueViewerRoute?: {
            data?: {
              repository?: {
                issue?: {
                  timelineItems?: TimelineConnection;
                  backTimelineItems?: TimelineConnection;
                };
              };
            };
          };
        };
      };
      const issue = data.payload?.issueViewerRoute?.data?.repository?.issue;
      if (!issue) continue;
      for (const timeline of [issue.timelineItems, issue.backTimelineItems]) {
        if (timeline?.pageInfo?.hasNextPage || timeline?.pageInfo?.hasPreviousPage)
          incomplete = true;
        for (const { node } of timeline?.edges ?? []) {
          if (node?.__typename === "CrossReferencedEvent" && typeof node.source?.url === "string") {
            links.push(node.source.url);
          }
        }
      }
      break;
    }
  }
  return { links, incomplete };
}

type TimelineEvent = {
  event?: string;
  source?: {
    issue?: {
      html_url?: string;
      title?: string;
      state?: string;
      state_reason?: string;
      draft?: boolean;
      pull_request?: { merged_at?: string | null };
    };
  };
};

async function publicIncoming(
  page: GithubPage,
  signal: AbortSignal,
  onPage: (nodes: GraphNode[]) => void,
) {
  const githubPath = pathFor({ ...page, kind: "issue" });
  const pathname = "/repos" + githubPath + "/timeline";
  let next: URL | null = new URL(pathname + "?per_page=100", api);
  const visited = new Set<string>();
  while (next) {
    if (next.origin !== api || next.pathname !== pathname || visited.has(next.href)) {
      throw new Error("GitHub returned an invalid reference page.");
    }
    visited.add(next.href);
    const response: Response = await fetch(next, {
      credentials: "omit",
      redirect: "error",
      signal,
    });
    if (!response.ok) throw new Error("GitHub could not load the public references.");
    const timeline: TimelineEvent[] = await response.json();
    if (!Array.isArray(timeline)) throw new Error("GitHub did not return the public timeline.");
    const nodes: GraphNode[] = [];
    for (const item of timeline) {
      const source = item.source?.issue;
      if (item.event !== "cross-referenced" || !source?.html_url) continue;
      const target = referencePage(source.html_url);
      if (!target) continue;
      const node = toNode(
        {
          url: source.html_url,
          title: source.title,
          state: source.state,
          stateReason: source.state_reason,
          merged: !!source.pull_request?.merged_at,
          isDraft: source.draft,
        },
        target.kind,
      );
      if (node) nodes.push(node);
    }
    onPage(nodes);
    const link = response.headers.get("Link")?.match(/<([^>]+)>;\s*rel="next"/u)?.[1];
    next = link ? new URL(link, next) : null;
  }
}

export async function loadReferences(
  page: GithubPage,
  signal: AbortSignal,
  onProgress: (nodes: GraphNode[]) => void,
) {
  const response = await fetch(new URL(pathFor(page), github), {
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new Error("GitHub could not load references for this page.");
  const template = document.createElement("template");
  template.innerHTML = await response.text();
  const { links, incomplete } = pageReferences(template.content, page);
  const isPublic = template.content.querySelector(
    'meta[name="octolytics-dimension-repository_public"][content="true"]',
  );
  let partial = incomplete || !isPublic;
  const seen = new Set([pathFor(page).toLowerCase()]);
  const targets = links.flatMap((href) => {
    const target = referencePage(href);
    if (!target) return [];
    const key = pathFor(target).toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [target];
  });
  const incoming = new Map<string, GraphNode>();
  const outgoing: GraphNode[] = [];
  const snapshot = () => [
    ...incoming.values(),
    ...outgoing.filter((node) => !incoming.has(node.id)),
  ];
  const publish = () => {
    if (!signal.aborted) onProgress(snapshot());
  };
  const timeline = isPublic
    ? publicIncoming(page, AbortSignal.any([signal, AbortSignal.timeout(15_000)]), (nodes) => {
        for (const node of nodes) incoming.set(node.id, node);
        if (nodes.length) publish();
      }).catch(() => {
        partial = true;
      })
    : undefined;
  const read = githubSessionRead(signal);
  for (let offset = 0; offset < targets.length; offset += 6) {
    signal.throwIfAborted();
    await Promise.all(
      targets.slice(offset, offset + 6).map(async (target, index) => {
        if (incoming.has((github + pathFor(target)).toLowerCase())) return;
        try {
          outgoing[offset + index] = (await loadGraphNode(target, read)).focus;
          publish();
        } catch {
          partial = true;
        }
      }),
    );
  }
  await timeline;
  signal.throwIfAborted();
  return { partial };
}
