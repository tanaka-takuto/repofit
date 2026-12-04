import { parse } from "@babel/parser";

export type FileEdge = { from: string; to: string };
export const typescriptPath = /\.(?:ts|tsx|mts|cts)$/u;

function relativeTarget(from: string, specifier: string, files: ReadonlySet<string>) {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) return;
  const parts = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  const path = parts.join("/");
  const extension = /\.[^/]+$/u.exec(path)?.[0];
  const substitutions =
    extension === ".js"
      ? [".ts", ".tsx", ".d.ts"]
      : extension === ".mjs"
        ? [".mts", ".d.mts"]
        : extension === ".cjs"
          ? [".cts", ".d.cts"]
          : extension === ".jsx"
            ? [".tsx"]
            : [];
  const moduleExtensions = [".ts", ".tsx", ".d.ts", ".js", ".jsx"];
  const directoryIndex = path ? path + "/index" : "index";
  const candidates =
    extension && (substitutions.length || typescriptPath.test(path))
      ? [...substitutions.map((suffix) => path.slice(0, -extension.length) + suffix), path]
      : [
          ...(path && !specifier.endsWith("/")
            ? moduleExtensions.map((suffix) => path + suffix)
            : []),
          ...(extension ? [path] : []),
          ...moduleExtensions.map((suffix) => directoryIndex + suffix),
        ];
  return candidates.find((candidate) => files.has(candidate));
}

export function fileDependencies(
  sources: ReadonlyMap<string, string>,
  repositoryFiles: ReadonlySet<string>,
) {
  const edges: FileEdge[] = [];
  const unreadable: string[] = [];
  for (const [path, source] of sources) {
    try {
      const tree = parse(source, {
        sourceType: "module",
        plugins: path.endsWith(".tsx")
          ? ["typescript", "jsx", "decorators-legacy"]
          : ["typescript", "decorators-legacy"],
      });
      const targets = new Set<string>();
      for (const node of tree.program.body) {
        if (
          node.type === "ImportDeclaration" ||
          node.type === "ExportNamedDeclaration" ||
          node.type === "ExportAllDeclaration"
        ) {
          if (node.source) {
            const target = relativeTarget(path, node.source.value, repositoryFiles);
            if (target && target !== path && sources.has(target)) targets.add(target);
          }
        }
      }
      for (const to of targets) edges.push({ from: path, to });
    } catch {
      unreadable.push(path);
    }
  }
  return { edges, unreadable };
}

const testSuffix = /\.(?:test|spec)(\.(?:ts|tsx|mts|cts))$/u;

export function graphPresentation(paths: readonly string[], edges: readonly FileEdge[]) {
  const groups = paths
    .filter((path) => !testSuffix.test(path))
    .map((path) => ({ path, tests: [] as string[] }));
  const implementations = new Map(groups.map((group) => [group.path, group]));
  const standaloneTests: string[] = [];
  for (const path of paths) {
    const parent = path.replace(testSuffix, "$1");
    if (parent === path) continue;
    const group = implementations.get(parent);
    if (group) group.tests.push(path);
    else standaloneTests.push(path);
  }
  return {
    groups,
    standaloneTests,
    edges: edges.filter(({ from, to }) => implementations.has(from) && implementations.has(to)),
  };
}
