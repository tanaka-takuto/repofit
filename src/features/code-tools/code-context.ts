export type PinnedPath = { path: string; kind: "blob" | "tree"; description?: string };
export type LineRange = { start: number; end: number };
export type CodePage = {
  repository: string;
  ref: string;
  oid: string;
  path: string;
  kind: PinnedPath["kind"];
  language?: string;
  rawLines?: string[];
};

type CodePayload = {
  codeViewLayoutRoute?: {
    repo?: { ownerLogin?: string; name?: string };
    refInfo?: { name?: string; currentOid?: string };
    path?: string;
  };
  codeViewBlobLayoutRoute?: { blob?: { language?: string } };
  "codeViewBlobLayoutRoute.StyledBlob"?: { rawLines?: unknown };
};

export const codeRoute = /^\/([\w.-]+\/[\w.-]+)(?:\/(blob|tree)\/(.+)|\/?)$/u;

export function validPath(path: string) {
  return path
    .split("/")
    .every((part) => part && part !== "." && part !== ".." && !part.includes("\0"));
}

function encodePath(value: string) {
  return value
    .split("/")
    .map((part) =>
      encodeURIComponent(part).replace(
        /[!'()*]/gu,
        (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase(),
      ),
    )
    .join("/");
}

export function pinHref(repository: string, ref: string, pin: PinnedPath) {
  return `/${repository}/${pin.kind}/${encodePath(ref)}/${encodePath(pin.path)}`;
}

export function codePage(pathname: string, payload: unknown): CodePage | null {
  const route = codeRoute.exec(pathname);
  if (!route?.[1]) return null;
  const [, repository, view, address] = route;
  const data = payload as CodePayload | null;
  const layout = data?.codeViewLayoutRoute;
  const path = layout?.path === "/" ? "" : layout?.path;
  const ref = layout?.refInfo?.name;
  const oid = layout?.refInfo?.currentOid;
  const actualRepo = `${layout?.repo?.ownerLogin}/${layout?.repo?.name}`;
  if (
    actualRepo.toLowerCase() !== repository.toLowerCase() ||
    path === undefined ||
    (path !== "" && !validPath(path)) ||
    !ref ||
    !validPath(ref) ||
    !oid ||
    !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/iu.test(oid)
  )
    return null;
  try {
    if (address !== undefined) {
      const expected = path ? `${ref}/${path}` : ref;
      if (decodeURIComponent(address).replace(/\/$/u, "") !== expected) return null;
    } else if (path) return null;
  } catch {
    return null;
  }
  const kind = view === "blob" ? "blob" : "tree";
  if (kind === "blob" && (!path || !data?.codeViewBlobLayoutRoute)) return null;
  const rawLines = data?.["codeViewBlobLayoutRoute.StyledBlob"]?.rawLines;
  return {
    repository,
    ref,
    oid,
    path,
    kind,
    language: data?.codeViewBlobLayoutRoute?.blob?.language,
    rawLines:
      Array.isArray(rawLines) && rawLines.every((line) => typeof line === "string")
        ? rawLines
        : undefined,
  };
}

export function lineRange(hash: string): LineRange | undefined {
  const match = /^#L([1-9]\d*)(?:-L([1-9]\d*))?$/u.exec(hash);
  if (!match) return;
  const first = Number(match[1]);
  const last = Number(match[2] ?? match[1]);
  if (Number.isSafeInteger(first) && Number.isSafeInteger(last)) {
    return { start: Math.min(first, last), end: Math.max(first, last) };
  }
}

export function codeContext(file: CodePage | null, lines?: LineRange): string | null {
  if (!file || file.kind !== "blob") return null;
  const target = "https://github.com" + pinHref(file.repository, file.oid, file);
  const path = `${file.repository}/${file.path}`
    .replace(/[\r\n]+/gu, " ")
    .replace(/[\\[\]`*_~<>&]/gu, "\\$&");
  const revision = `Commit: \`${file.oid}\``;
  if (!lines) return `[${path}](${target})\n\n${revision}`;
  const { start, end } = lines;
  if (
    !file.rawLines ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 1 ||
    end < start ||
    end > file.rawLines.length
  )
    return null;

  const text = file.rawLines.slice(start - 1, end).join("\n");
  let fenceLength = 3;
  for (const ticks of text.matchAll(/`+/gu))
    fenceLength = Math.max(fenceLength, ticks[0].length + 1);
  const fence = "`".repeat(fenceLength);
  const language = file.language?.toLowerCase() ?? "";
  const hint = /^[\w+-]+$/u.test(language) ? language : "";
  const plain = /^(?:markdown|mdx)$/u.test(language) || /\.(?:md|markdown|mdx)$/iu.test(file.path);
  const range = start === end ? `L${start}` : `L${start}-L${end}`;
  return `[${path}:${range}](${target}${plain ? "?plain=1" : ""}#${range})\n\n${revision}\n\n${fence}${hint}\n${text}\n${fence}`;
}
