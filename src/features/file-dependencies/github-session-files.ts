import parseDiff from "parse-diff";
import type { GithubPage } from "../../github/page";
import { validPath } from "../code-tools/code-context.ts";
import type { FilePatch } from "./diff";
import { typescriptPath } from "./graph.ts";

export type ChangedFile = FilePatch & { filename: string };
export type FileComparison = {
  repository: string;
  oid: string;
  files: ChangedFile[];
  repositoryFiles: Set<string>;
};

const github = "https://github.com";
const oidPattern = /^[a-f0-9]{40}$/u;
const jsonHeaders = { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" };

async function sessionRead(path: string, signal: AbortSignal, accept: string | HeadersInit) {
  const url = new URL(path, github);
  if (url.origin !== github) throw new Error("The pull request data is outside GitHub.");
  const response = await fetch(url, {
    headers: typeof accept === "string" ? { Accept: accept } : accept,
    credentials: "same-origin",
    mode: "same-origin",
    signal,
  });
  if (!response.ok || new URL(response.url).origin !== github)
    throw new Error(
      "Could not read this pull request. Check access in the current GitHub session.",
    );
  return response;
}

function readClassicComparison(html: string, pullPath: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const link of template.content.querySelectorAll('details-menu[src*="/show_toc?"]')) {
    const url = new URL(link.getAttribute("src") ?? "", github);
    if (
      url.origin !== github ||
      url.pathname.toLowerCase() !== (pullPath + "/show_toc").toLowerCase()
    )
      continue;
    const base = url.searchParams.get("sha1") ?? "";
    const head = url.searchParams.get("sha2") ?? "";
    if (oidPattern.test(base) && oidPattern.test(head)) return { base, head };
  }
}

async function readMergeComparison(page: GithubPage, signal: AbortSignal) {
  const readRef = async (ref: string) => {
    const params = await sessionRead(
      `/${page.repository}/tree/refs/pull/${page.number}/${ref}`,
      signal,
      jsonHeaders,
    );
    const payload = await params.json();
    const oid = payload?.payload?.codeViewTreeRoute?.refInfo?.currentOid;
    return typeof oid === "string" && oidPattern.test(oid) ? oid : undefined;
  };
  const [head, merge] = await Promise.all([readRef("head"), readRef("merge")]);
  if (head && merge) {
    const details = await sessionRead(`/${page.repository}/commit/${merge}`, signal, jsonHeaders);
    const payload = await details.json();
    const parents = payload?.payload?.commitRoute?.commit?.parents;
    if (Array.isArray(parents) && parents.length === 2 && parents[1] === head) {
      const [base] = parents;
      if (typeof base === "string" && oidPattern.test(base)) return { base, head };
    }
  }
  throw new Error("GitHub did not provide the revisions for this pull request comparison.");
}

// Git C-quotes paths with control characters, quotes, backslashes or non-ASCII bytes.
function decodePath(path: string) {
  const escaped: Record<string, string> = {
    a: "\x07",
    b: "\b",
    f: "\f",
    n: "\n",
    r: "\r",
    t: "\t",
    v: "\v",
    '"': '"',
    "\\": "\\",
  };
  return path.replace(/(?:\\[0-3][0-7]{2})+|\\[abfnrtv"\\]/gu, (value) => {
    if (value.length === 2) return escaped[value[1]!] ?? value;
    const bytes = Uint8Array.from([...value.matchAll(/\\([0-3][0-7]{2})/gu)], ([, byte]) =>
      Number.parseInt(byte!, 8),
    );
    return new TextDecoder().decode(bytes);
  });
}

export function changedSessionFiles(patch: string): ChangedFile[] {
  const parsed = parseDiff(patch);
  if ((patch.trim() && !patch.startsWith("diff --git ")) || (patch.trim() && !parsed.length))
    throw new Error("GitHub did not return a readable pull request diff.");
  if (parsed.length > 300)
    throw new Error("The graph supports pull requests with up to 300 changed files.");
  return parsed.flatMap((file) => {
    if (!file.to || file.deleted || file.to === "/dev/null") return [];
    const filename = decodePath(file.to);
    if (!validPath(filename) || !typescriptPath.test(filename)) return [];
    return [
      {
        filename,
        additions: file.additions,
        deletions: file.deletions,
        patch: file.chunks.length
          ? file.chunks
              .flatMap((chunk) => [chunk.content, ...chunk.changes.map((line) => line.content)])
              .join("\n")
          : undefined,
      },
    ];
  });
}

export async function loadSessionFileComparison(
  page: GithubPage,
  signal: AbortSignal,
): Promise<FileComparison | null> {
  const pullPath = `/${page.repository}/pull/${page.number}`;
  const filesPage = await sessionRead(pullPath + "/files?diff=unified", signal, "text/html");
  const pathname = new URL(filesPage.url).pathname.toLowerCase();
  if (
    pathname !== (pullPath + "/files").toLowerCase() &&
    pathname !== (pullPath + "/changes").toLowerCase()
  )
    throw new Error(
      "Could not read this pull request. Check access in the current GitHub session.",
    );
  const comparison =
    readClassicComparison(await filesPage.text(), pullPath) ??
    (await readMergeComparison(page, signal));
  const patch = await sessionRead(
    `/${page.repository}/compare/${comparison.base}...${comparison.head}.diff`,
    signal,
    "text/plain",
  );
  const files = changedSessionFiles(await patch.text());
  if (!files.length) return null;
  if (files.length > 40) throw new Error("The graph supports up to 40 changed TypeScript files.");
  const tree = await sessionRead(
    `/${page.repository}/tree-list/${comparison.head}`,
    signal,
    jsonHeaders,
  );
  const data: { paths?: unknown } = await tree.json();
  if (
    !Array.isArray(data?.paths) ||
    !data.paths.every((path) => typeof path === "string") ||
    data.paths.length === 0
  )
    throw new Error("GitHub did not return the file tree for the pull request head.");
  const repositoryFiles = new Set<string>(data.paths);
  if (files.some(({ filename }) => !repositoryFiles.has(filename)))
    throw new Error("GitHub returned an incomplete file tree for this comparison.");
  return { repository: page.repository, oid: comparison.head, files, repositoryFiles };
}
