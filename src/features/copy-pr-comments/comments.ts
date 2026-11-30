export const commentAnchor = /^(?:issuecomment-|pullrequestreview-|discussion_r)\d+$/u;

type NativeComment = {
  body?: unknown;
  url?: string;
  author?: { login?: string };
  createdAt?: string;
  type?: string;
};
type Position = {
  path?: string;
  startLine?: number;
  startDiffSide?: "LEFT" | "RIGHT";
  endLine?: number;
  endDiffSide?: "LEFT" | "RIGHT";
  diffLines?: { left?: number; right?: number; text?: string }[];
};
type NativeThread = {
  id: string;
  isResolved: boolean;
  reviewCommentsLimitExceeded?: boolean;
  commentsData: { comments: NativeComment[] };
};
type Item = { comment: NativeComment; position?: Position; resolved?: boolean };
type ReadPage = (url: URL, signal: AbortSignal) => Promise<Response>;

const readGitHub: ReadPage = (url, signal) =>
  fetch(url, {
    credentials: "same-origin",
    redirect: "error",
    signal,
    cache: "no-store",
    headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
  });

async function readPage(url: URL, signal: AbortSignal, read: ReadPage) {
  signal.throwIfAborted();
  const response = await read(url, signal);
  if (!response.ok) throw new Error(`GitHub could not load comments (HTTP ${response.status}).`);
  return { json: await response.json(), link: response.headers.get("Link") ?? "" };
}

async function list<T>(url: URL, key: string, signal: AbortSignal, read: ReadPage): Promise<T[]> {
  const entries: T[] = [];
  const seen = new Set<string>();
  let next: URL | null = url;
  while (next) {
    if (next.origin !== url.origin || next.pathname !== url.pathname || seen.has(next.href)) {
      throw new Error("GitHub returned an invalid comments page.");
    }
    seen.add(next.href);
    const { json, link } = await readPage(next, signal, read);
    const rows = Array.isArray(json) && key === "threads" ? json : json?.[key];
    if (!Array.isArray(rows)) throw new Error("GitHub returned an unfamiliar comments list.");
    entries.push(...rows);
    const target = /<([^>]+)>\s*;\s*rel="?next"?(?=\s*(?:[,;]|$))/iu.exec(link)?.[1];
    next = target ? new URL(target, next) : null;
  }
  return entries;
}

function commentLink(comment: NativeComment, pr: URL) {
  if (!comment.url) return null;
  const url = new URL(comment.url, pr);
  return url.origin === pr.origin &&
    url.pathname.toLowerCase() === pr.pathname.toLowerCase() &&
    commentAnchor.test(url.hash.slice(1))
    ? url
    : null;
}

function codeContext(position?: Position) {
  if (!position?.path) return "";
  const { path, endLine, endDiffSide, diffLines } = position;
  const startLine =
    !position.startDiffSide || position.startDiffSide === endDiffSide
      ? position.startLine
      : undefined;
  const range = endLine
    ? `:${startLine && startLine !== endLine ? `${startLine}–` : ""}${endLine}`
    : "";
  const location = `**Code** \`${path.replaceAll("`", "\u02cb")}${range}\``;
  if (!endLine || !endDiffSide || !Array.isArray(diffLines)) return location;
  const side = endDiffSide === "LEFT" ? "left" : "right";
  const code = diffLines
    .flatMap((line) => {
      const number = line[side];
      return typeof number === "number" &&
        number >= (startLine ?? endLine) &&
        number <= endLine &&
        typeof line.text === "string" &&
        !line.text.startsWith(side === "left" ? "+" : "-")
        ? [line.text]
        : [];
    })
    .join("\n");
  if (!code) return location;
  const size = Math.max(
    3,
    ...Array.from(code.matchAll(/`+/gu), ({ 0: ticks }) => ticks.length + 1),
  );
  const fence = "`".repeat(size);
  return `${location}\n\n${fence}diff\n${code}\n${fence}`;
}

function format(pr: URL, items: Item[], selection: string) {
  const seen = new Set<string>();
  const sections = [];
  for (const { comment, position, resolved } of items) {
    if (typeof comment.body !== "string" || !comment.body.trim()) continue;
    const url = commentLink(comment, pr);
    if (!url) throw new Error("GitHub did not provide a permalink for a comment.");
    if (seen.has(url.hash)) continue;
    seen.add(url.hash);
    const author = comment.author?.login;
    const label =
      author?.replaceAll("[", "\\[").replaceAll("]", "\\]") ||
      (resolved === undefined && comment.type === "review_summary" ? "Review summary" : "Comment");
    const status = resolved === undefined ? "" : resolved ? " · Resolved" : " · Unresolved";
    const code =
      codeContext(position) || (resolved !== undefined ? "Code location unavailable." : "");
    sections.push(
      [`### [${label}](<${url.href}>)${status}`, code, comment.body].filter(Boolean).join("\n\n"),
    );
  }
  if (!sections.length) return "";
  const name = selection === "unresolved" ? "Unresolved review comments" : "PR comments";
  return `## ${name} · [#${pr.pathname.split("/").at(-1)}](<${pr.href}>)\n\n${sections.join("\n\n---\n\n")}`;
}

export async function loadCommentMarkdown(
  pullUrl: string,
  selection: string,
  signal: AbortSignal,
  read: ReadPage = readGitHub,
): Promise<string> {
  const pr = new URL(pullUrl);
  const native = (surface: string) => new URL(`${pr.pathname}/page_data/${surface}`, pr.origin);
  const all = selection === "all";
  const unresolved = selection === "unresolved";
  if (!all && !unresolved && !commentAnchor.test(selection))
    throw new Error("Invalid comment link.");
  const [conversation, threads] = await Promise.all([
    all || /^(?:issuecomment-|pullrequestreview-)/u.test(selection)
      ? list<NativeComment>(native("conversation_comments"), "items", signal, read)
      : [],
    all || unresolved || selection.startsWith("discussion_r")
      ? list<NativeThread>(native("threads"), "threads", signal, read)
      : [],
  ]);
  const matches = (comment: NativeComment) =>
    all || unresolved || commentLink(comment, pr)?.hash === "#" + selection;
  const items: Item[] = conversation
    .filter(
      (comment) =>
        (comment.type === "issue" || comment.type === "review_summary") && matches(comment),
    )
    .map((comment) => ({ comment }));

  const selected = [];
  for (const thread of threads) {
    if (
      typeof thread.isResolved !== "boolean" ||
      !Array.isArray(thread.commentsData?.comments) ||
      typeof thread.id !== "string" ||
      !/^\d+$/u.test(thread.id)
    ) {
      throw new Error("GitHub returned an unfamiliar review thread.");
    }
    if (unresolved && thread.isResolved) continue;
    if ((all || unresolved) && thread.reviewCommentsLimitExceeded) {
      throw new Error(
        "GitHub capped the replies in a review thread. Copy individual comments from that thread.",
      );
    }
    const comments = thread.commentsData.comments.filter(matches);
    if (comments.length) selected.push({ thread, comments });
  }

  for (let index = 0; index < selected.length; index += 50) {
    const batch = selected.slice(index, index + 50);
    const url = native("thread_preview_positioning");
    url.searchParams.set("thread_ids", batch.map(({ thread }) => thread.id).join(","));
    const { json } = await readPage(url, signal, read);
    if (!json?.threads || typeof json.threads !== "object") {
      throw new Error("GitHub could not provide the code location for review comments.");
    }
    for (const { thread, comments } of batch) {
      const position: Position | undefined = json.threads[thread.id];
      for (const comment of comments)
        items.push({ comment, position, resolved: thread.isResolved });
    }
  }
  items.sort((a, b) => (a.comment.createdAt ?? "").localeCompare(b.comment.createdAt ?? ""));
  return format(pr, items, selection);
}
