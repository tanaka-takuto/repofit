import type { GithubPage, GithubState } from "../../github/page";
import { githubPage } from "../../github/page.ts";

export type GraphNode = {
  id: string;
  kind: GithubPage["kind"];
  repository: string;
  number: number;
  title: string;
  state: GithubState;
  url: string;
};

export type Relation =
  | "parent"
  | "blockedBy"
  | "children"
  | "blocking"
  | "linkedPulls"
  | "linkedIssues"
  | "siblings"
  | "references";

export type DependencyGraph = {
  focus: GraphNode;
  groups: { kind: Relation; nodes: GraphNode[] }[];
  siblingLinks: { issueId: string; pullId: string }[];
  stack?: {
    number?: number;
    baseBranch?: string;
    complete: boolean;
    entries: { position: number; node: GraphNode }[];
  };
  incomplete: boolean;
};

export type NativeRead = (path: string, format?: "page") => Promise<unknown>;

type Item = {
  id?: string | number;
  number?: number;
  title?: string;
  url?: string;
  state?: string;
  stateReason?: string;
  merged?: boolean;
  closed?: boolean;
  isDraft?: boolean;
  repository?: { name?: string; nameWithOwner?: string; owner?: string | { login?: string } };
};

type Connection = {
  edges?: ({ node: Item | null } | null)[];
  nodes?: (Item | null)[];
  totalCount?: number;
  pageInfo?: { hasNextPage: boolean; endCursor: string | null };
};

type Issue = Item & {
  parent?: Item | null;
  blockedBy?: Connection;
  blocking?: Connection;
  topBlockedBy?: Connection;
  topBlocking?: Connection;
  subIssues?: Connection;
};

type PageData = {
  payload?: {
    issueViewerRoute?: { data?: { repository?: { issue?: Issue } } };
    pullRequestsLayoutRoute?: {
      pullRequest?: Item;
      repository?: { ownerLogin?: string; name?: string };
    };
  };
};

type IssueData = {
  data?: {
    repository?: { issue?: Issue };
    node?: Issue & { closedByPullRequestsReferences?: Connection };
  };
};

const github = "https://github.com";

// The persisted query IDs come from the GitHub issue viewer's read-only requests.
const queries = {
  header: "9ab58603690dea62646ace51a28d54b2843f5c971255370698d4daf861805ba6",
  children: "698ffb1476cd7c4951fa1b083b488f99b18e83a676bb313d66e774d705e1f040",
  blockedBy: "5659fd26881832aa778649696b1684c14e1a508d7f7f48bebb94aabdb15da6b6",
  blocking: "de6daa173188fde2a93827e4831a6f2e80feea7d1ccc562d382da77e81e448b0",
  linkedPulls: "a0f24130e95bcd2841cae56e7990dcf67ee40f831f01eca441a31d1cb2cf04a8",
};

export function pathFor(page: GithubPage) {
  const repo = page.repository.split("/").map(encodeURIComponent).join("/");
  return `/${repo}/${page.kind === "issue" ? "issues" : "pull"}/${page.number}`;
}

function coordinates(item: Item, kind: GithubPage["kind"], fallback?: string): GithubPage | null {
  if (typeof item.url === "string") {
    const url = URL.parse(item.url, github);
    const page = url?.origin === github ? githubPage(url.pathname) : null;
    return page?.kind === kind ? page : null;
  }
  const repo = item.repository;
  const owner = typeof repo?.owner === "string" ? repo.owner : repo?.owner?.login;
  const repository =
    repo?.nameWithOwner ?? (owner && repo?.name ? `${owner}/${repo.name}` : fallback);
  if (!repository || !Number.isSafeInteger(item.number)) return null;
  return githubPage(`/${repository}/${kind === "issue" ? "issues" : "pull"}/${item.number}`);
}

export function toNode(item: Item, kind: GithubPage["kind"], fallback?: string): GraphNode | null {
  const page = coordinates(item, kind, fallback);
  if (!page || typeof item.title !== "string") return null;
  const nativeState = item.state?.toUpperCase().replace(/^ISSUE_STATE_/u, "");
  let state: GithubState = "open";
  if (item.merged || nativeState === "MERGED") state = "merged";
  else if (item.closed || nativeState === "CLOSED") {
    state =
      kind === "pull"
        ? "closed"
        : item.stateReason?.toUpperCase().endsWith("NOT_PLANNED")
          ? "not planned"
          : "completed";
  } else if (item.isDraft || nativeState === "DRAFT") state = "draft";
  const url = github + pathFor(page);
  return {
    id: url.toLowerCase(),
    kind,
    repository: page.repository,
    number: Number(page.number),
    title: item.title,
    state,
    url,
  };
}

function items(connection: Connection | undefined) {
  const nodes = connection?.nodes ?? connection?.edges?.map((edge) => edge?.node ?? null);
  if (!Array.isArray(nodes)) throw new Error("GitHub returned an unfamiliar relationship list.");
  return nodes;
}

function findPageData(root: ParentNode, page: GithubPage): PageData | undefined {
  for (const script of root.querySelectorAll(
    'script[type="application/json"][data-target="react-app.embeddedData"]',
  )) {
    let data: PageData;
    try {
      data = JSON.parse(script.textContent ?? "{}") as PageData;
    } catch {
      continue;
    }
    const route = data.payload?.pullRequestsLayoutRoute;
    const item =
      page.kind === "issue"
        ? data.payload?.issueViewerRoute?.data?.repository?.issue
        : route?.pullRequest;
    if (!item || item.number !== Number(page.number)) continue;
    const repo = route?.repository;
    const fallback = repo?.ownerLogin && repo?.name ? `${repo.ownerLogin}/${repo.name}` : undefined;
    const coordinate = coordinates(item, page.kind, fallback);
    if (coordinate?.repository.toLowerCase() === page.repository.toLowerCase()) return data;
  }
}

export function githubSessionRead(signal: AbortSignal): NativeRead {
  return async (path, format) => {
    const url = new URL(path, github);
    if (url.origin !== github) throw new Error("The relationship is outside GitHub.");
    const target = format === "page" ? githubPage(url.pathname) : null;
    const embedded = target && findPageData(document, target);
    if (embedded) return embedded;
    const response = await fetch(url, {
      headers:
        format === "page"
          ? { Accept: "text/html" }
          : {
              Accept: "application/json",
              "X-Requested-With": "XMLHttpRequest",
            },
      credentials: "same-origin",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    if (!response.ok || new URL(response.url).origin !== github)
      throw new Error(
        "GitHub could not load this item. Check that it opens in the current GitHub session.",
      );
    if (format === "page") {
      const template = document.createElement("template");
      template.innerHTML = await response.text();
      const data = target && findPageData(template.content, target);
      if (data) return data;
      throw new Error("GitHub did not return the page data. Check that you are signed in.");
    }
    const data = await response.json();
    if (!data || typeof data !== "object" || data.errors?.length)
      throw new Error("GitHub could not load this relationship.");
    return data;
  };
}

export async function loadGraphNode(page: GithubPage, read: NativeRead) {
  const root = (await read(pathFor(page), "page")) as PageData;
  const issue = root.payload?.issueViewerRoute?.data?.repository?.issue;
  const pull = root.payload?.pullRequestsLayoutRoute?.pullRequest;
  const item = page.kind === "issue" ? issue : pull;
  const focus = item && toNode(item, page.kind, page.repository);
  if (!focus || focus.number !== Number(page.number))
    throw new Error("GitHub did not return the current issue or pull request.");
  return { focus, issue };
}

export async function loadDependencyGraph(
  page: GithubPage,
  read: NativeRead,
  onProgress?: (graph: DependencyGraph) => void,
): Promise<DependencyGraph> {
  const path = pathFor(page);
  const { focus, issue } = await loadGraphNode(page, read);
  let incomplete = false;
  let stack: DependencyGraph["stack"];
  const relationOrder: Relation[] = [
    "parent",
    "blockedBy",
    "children",
    "blocking",
    "linkedPulls",
    "linkedIssues",
    "siblings",
  ];
  const groups = new Map<Relation, Map<string, GraphNode>>();
  const siblingPullIds = new Map<string, string[]>();
  const snapshot = (): DependencyGraph => {
    const stackIds = new Set(stack?.entries.map(({ node }) => node.id));
    return {
      focus,
      groups: relationOrder.flatMap((kind) => {
        const members = groups.get(kind);
        if (!members?.size) return [];
        const nodes = [...members.values()].filter(
          (node) => kind !== "siblings" || !stackIds.has(node.id),
        );
        return nodes.length ? [{ kind, nodes }] : [];
      }),
      siblingLinks: [...siblingPullIds].flatMap(([issueId, pulls]) =>
        pulls.map((pullId) => ({ issueId, pullId })),
      ),
      stack,
      incomplete,
    };
  };
  const publish = () => onProgress?.(snapshot());
  publish();
  async function available<T>(work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch {
      incomplete = true;
      publish();
    }
  }

  function nodes(values: (Item | null)[], kind: GithubPage["kind"], repository?: string) {
    return values.flatMap((value) => {
      const node = value && toNode(value, kind, repository);
      if (node) return [node];
      incomplete = true;
      return [];
    });
  }

  function add(kind: Relation, members: GraphNode[]) {
    if (!members.length) return;
    const current = groups.get(kind) ?? new Map<string, GraphNode>();
    for (const node of members) {
      if (node.id !== focus?.id) current.set(node.id, node);
    }
    groups.set(kind, current);
    publish();
  }

  async function linkedPulls(issuePath: string) {
    const data = (await read(
      `${issuePath}/closed_by_pull_requests_references.json?queryId=${queries.linkedPulls}`,
    )) as IssueData;
    const connection = data.data?.node?.closedByPullRequestsReferences;
    const found = items(connection);
    if (connection?.pageInfo?.hasNextPage || (connection?.totalCount ?? 0) > found.length)
      incomplete = true;
    return nodes(found, "pull");
  }

  if (issue && page.kind === "issue") {
    const issueHeader = available(async () => {
      if (issue.parent !== undefined && issue.topBlockedBy && issue.topBlocking) return issue;
      if (!issue.id) throw new Error("Missing issue identifier.");
      const query = new URLSearchParams({ id: String(issue.id), queryId: queries.header });
      const payload = (await read(`/issues/issue-header-refetch.json?${query}`)) as IssueData;
      if (!payload.data?.node) throw new Error("GitHub did not return the issue header.");
      return payload.data.node;
    });

    async function dependency(direction: "blockedBy" | "blocking") {
      const top = (await issueHeader)?.[direction === "blockedBy" ? "topBlockedBy" : "topBlocking"];
      if (top) {
        const known = items(top);
        const available = nodes(known, "issue");
        add(direction, available);
        if (
          top.pageInfo?.hasNextPage === false &&
          (top.totalCount ?? known.length) <= available.length
        )
          return;
      }
      const endpoint = direction === "blockedBy" ? "blocked_by" : "blocking";
      const seen = new Set<string>();
      let cursor: string | null = null;
      do {
        const query = new URLSearchParams({ queryId: queries[direction], page_size: "25" });
        if (cursor) query.set("cursor", cursor);
        const payload = (await read(
          `${path}/relationships/${endpoint}.json?${query}`,
        )) as IssueData;
        const connection = payload.data?.repository?.issue?.[direction];
        add(direction, nodes(items(connection), "issue"));
        if (!connection?.pageInfo?.hasNextPage) break;
        cursor = connection.pageInfo.endCursor;
        if (!cursor || seen.has(cursor))
          throw new Error("GitHub returned an invalid relationship cursor.");
        seen.add(cursor);
      } while (cursor);
    }

    await Promise.all([
      available(async () => {
        const parent = issue.parent === undefined ? (await issueHeader)?.parent : issue.parent;
        if (parent === undefined) throw new Error("GitHub did not return the parent issue.");
        if (parent) add("parent", nodes([parent], "issue"));
      }),
      available(async () => {
        const data = (await read(
          `${path}/nested_sub_issues?queryId=${queries.children}`,
        )) as IssueData;
        const connection = data.data?.repository?.issue?.subIssues;
        const found = items(connection);
        if ((connection?.totalCount ?? 0) > found.length) incomplete = true;
        add("children", nodes(found, "issue"));
      }),
      available(() => dependency("blockedBy")),
      available(() => dependency("blocking")),
      available(async () => add("linkedPulls", await linkedPulls(path))),
    ]);
    return snapshot();
  }

  await Promise.all([
    available(async () => {
      const data = (await read(`${path}/page_data/development`)) as { linkedIssues?: Item[] };
      if (!Array.isArray(data.linkedIssues))
        throw new Error("GitHub did not return the linked issues.");
      const issues = nodes(data.linkedIssues, "issue");
      add("linkedIssues", issues);
      await Promise.all(
        issues.map((node) =>
          available(async () => {
            const siblings = (await linkedPulls(new URL(node.url).pathname)).filter(
              (sibling) => sibling.id !== focus.id,
            );
            siblingPullIds.set(node.id, [...new Set(siblings.map((sibling) => sibling.id))]);
            add("siblings", siblings);
          }),
        ),
      );
    }),
    available(async () => {
      const data = (await read(`${path}/page_data/stacks`)) as {
        stack?: null | {
          number?: number;
          baseBranch?: string;
          size?: number;
          pulls?: (Item | null)[];
        };
      };
      if (data.stack === null) return;
      if (!Array.isArray(data.stack?.pulls))
        throw new Error("GitHub did not return the pull request stack.");
      const entries = data.stack.pulls.flatMap((value, i) =>
        nodes([value], "pull", page.repository).map((node) => ({ position: i + 1, node })),
      );
      const ids = new Set(entries.map(({ node }) => node.id));
      const complete =
        ids.has(focus.id) &&
        ids.size === data.stack.pulls.length &&
        (data.stack.size === undefined || data.stack.size === ids.size);
      if (!complete) incomplete = true;
      stack = {
        number: data.stack.number,
        baseBranch: typeof data.stack.baseBranch === "string" ? data.stack.baseBranch : undefined,
        entries,
        complete,
      };
      publish();
    }),
  ]);
  return snapshot();
}
