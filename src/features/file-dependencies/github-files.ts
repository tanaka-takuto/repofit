import { pinHref, validPath } from "../code-tools/code-context";
import { loadCodePage } from "../code-tools/github-code";
import type { GithubPage } from "../../github/page";
import type { FilePatch } from "./diff";
import { fileDependencies, typescriptPath } from "./graph";

type ChangedFile = FilePatch & { filename: string; status: string; blob_url: string };
type Tree = { truncated: boolean; tree: { path: string; type: string }[] };

async function readApi<T>(path: string, signal: AbortSignal) {
  const response = await fetch("https://api.github.com" + path, { credentials: "omit", signal });
  if (!response.ok) {
    if (response.status === 404)
      throw new Error("The graph currently supports public pull requests.");
    if (response.status === 403 || response.status === 429)
      throw new Error("GitHub’s public API limit may have been reached. Try again later.");
    throw new Error("Could not read changed files from GitHub.");
  }
  return {
    data: (await response.json()) as T,
    more: /rel="next"/u.test(response.headers.get("Link") ?? ""),
  };
}

function blobRef(file: ChangedFile) {
  const url = new URL(file.blob_url);
  const match = /^\/([\w.-]+\/[\w.-]+)\/blob\/([a-f0-9]{40})\//u.exec(url.pathname);
  if (url.origin !== "https://github.com" || !match?.[1] || !match[2]) {
    throw new Error("GitHub did not provide a commit for a changed file.");
  }
  return { repository: match[1], oid: match[2] };
}

async function diffHref(path: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path));
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0"));
  return "#diff-" + hex.join("");
}

export async function loadFileGraph(page: GithubPage, cancellation: AbortSignal) {
  const signal = AbortSignal.any([cancellation, AbortSignal.timeout(25_000)]);
  const path = `/repos/${page.repository}/pulls/${page.number}/files`;
  const listed: ChangedFile[] = [];
  for (let index = 1; index <= 3; index++) {
    const { data, more } = await readApi<ChangedFile[]>(
      `${path}?per_page=100&page=${index}`,
      signal,
    );
    listed.push(...data);
    if (!more) break;
    if (index === 3)
      throw new Error("The graph supports pull requests with up to 300 changed files.");
  }
  const files = listed.filter(
    (file) =>
      file.status !== "removed" && typescriptPath.test(file.filename) && validPath(file.filename),
  );
  const [first] = files;
  if (!first) return { nodes: [], edges: [], unreadable: [] };
  if (files.length > 40) throw new Error("The graph supports up to 40 changed TypeScript files.");
  const { oid, repository } = blobRef(first);
  if (files.some((file) => blobRef(file).oid !== oid)) {
    throw new Error("The pull request changed during loading. Try again.");
  }
  const { data: tree } = await readApi<Tree>(
    `/repos/${repository}/git/trees/${oid}?recursive=1`,
    signal,
  );
  if (tree.truncated) throw new Error("GitHub returned an incomplete file tree for this commit.");
  const repositoryFiles = new Set(
    tree.tree.filter(({ type }) => type === "blob").map(({ path }) => path),
  );

  const paths = [...new Set(files.map(({ filename }) => filename))];
  const sources = new Map<string, string>();
  const unreadable: string[] = [];
  for (let start = 0; start < paths.length; start += 6) {
    const batch = await Promise.all(
      paths.slice(start, start + 6).map(async (path) => {
        let source: string | null = null;
        try {
          const file = await loadCodePage(
            pinHref(repository, oid, { path, kind: "blob", description: "" }),
            signal,
          );
          if (file?.oid === oid && file.path === path && file.rawLines) {
            source = file.rawLines.join("\n");
          }
        } catch {
          signal.throwIfAborted();
        }
        return { path, source };
      }),
    );
    for (const { path, source } of batch) {
      if (source === null) unreadable.push(path);
      else sources.set(path, source);
    }
  }
  const result = fileDependencies(sources, repositoryFiles);
  const nodes = await Promise.all(
    files.map(async ({ filename: path, patch, additions, deletions }) => ({
      path,
      href: await diffHref(path),
      patch,
      additions,
      deletions,
    })),
  );
  return { nodes, edges: result.edges, unreadable: [...unreadable, ...result.unreadable] };
}
