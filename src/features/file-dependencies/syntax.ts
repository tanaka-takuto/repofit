import { refractor } from "refractor/core";
import tsx from "refractor/tsx";
import type { DiffRow } from "./diff.ts";

type Token = { text: string; classes: string[] };
type SyntaxNode = ReturnType<typeof refractor.highlight>["children"][number];

refractor.register(tsx);

function tokenizeLines(text: string, language: string) {
  const lines: Token[][] = [[]];
  function visit(node: SyntaxNode, classes: string[]) {
    if (node.type === "element") {
      const names = node.properties.className;
      const nested = Array.isArray(names) ? [...classes, ...names.map(String)] : classes;
      for (const child of node.children) visit(child, nested);
    } else if (node.type === "text") {
      node.value.split("\n").forEach((text, index) => {
        if (index > 0) lines.push([]);
        if (text) lines.at(-1)?.push({ text, classes });
      });
    }
  }
  for (const node of refractor.highlight(text, language).children) visit(node, []);
  return lines;
}

export function highlightDiff(rows: readonly DiffRow[], path: string) {
  const highlighted = new Map<number, Token[]>();
  const language = path.endsWith(".tsx") ? "tsx" : "typescript";
  let before: number[] = [];
  let after: number[] = [];

  // Color each side of each hunk separately, including its unchanged context.
  // This preserves multiline tokens without reading unrelated lines into the preview.
  function flush() {
    for (const [indexes, excluded] of [
      [before, "context"],
      [after, undefined],
    ] as const) {
      if (indexes.length === 0) continue;
      const text = indexes.map((index) => rows[index]!.text.slice(1)).join("\n");
      const lines = tokenizeLines(text, language);
      indexes.forEach((row, index) => {
        if (rows[row]!.kind !== excluded) highlighted.set(row, lines[index] ?? []);
      });
    }
    before = [];
    after = [];
  }

  rows.forEach(({ kind }, index) => {
    if (kind === "hunk") flush();
    if (kind === "context" || kind === "removed") before.push(index);
    if (kind === "context" || kind === "added") after.push(index);
  });
  flush();
  return highlighted;
}
