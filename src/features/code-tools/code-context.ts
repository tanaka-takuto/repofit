export type PinnedPath = { path: string; kind: "blob" | "tree"; description?: string };
export type CodePage = {
  repository: string;
  ref: string;
  oid: string;
  path: string;
  kind: PinnedPath["kind"];
};

type CodePayload = {
  codeViewLayoutRoute?: {
    repo?: { ownerLogin?: string; name?: string };
    refInfo?: { name?: string; currentOid?: string };
    path?: string;
  };
  codeViewBlobLayoutRoute?: object;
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
  return { repository, ref, oid, path, kind };
}
