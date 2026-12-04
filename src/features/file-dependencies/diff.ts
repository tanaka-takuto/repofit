export type FilePatch = { patch?: string; additions: number; deletions: number };
export type DiffRow = {
  text: string;
  kind: "hunk" | "added" | "removed" | "context" | "note";
  oldLine?: number;
  newLine?: number;
};
type DiffPreview = { kind: "complete" | "partial" | "empty" | "unavailable"; rows: DiffRow[] };

const hunkHeader = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/u;

export function diffPreview({ patch, additions, deletions }: FilePatch): DiffPreview {
  if (!patch?.startsWith("@@ ")) {
    return { kind: additions === 0 && deletions === 0 ? "empty" : "unavailable", rows: [] };
  }
  let added = 0;
  let removed = 0;
  let oldLine: number | undefined;
  let newLine: number | undefined;
  const rows = patch
    .replace(/\n$/u, "")
    .split("\n")
    .map((text): DiffRow => {
      if (text.startsWith("@@ ")) {
        const hunk = hunkHeader.exec(text);
        oldLine = hunk ? Number(hunk[1]) : undefined;
        newLine = hunk ? Number(hunk[2]) : undefined;
        return { kind: "hunk", text };
      }
      if (text.startsWith("+")) {
        added++;
        return { kind: "added", text, newLine: newLine === undefined ? undefined : newLine++ };
      }
      if (text.startsWith("-")) {
        removed++;
        return { kind: "removed", text, oldLine: oldLine === undefined ? undefined : oldLine++ };
      }
      if (text.startsWith("\\")) return { kind: "note", text };
      return {
        kind: "context",
        text,
        oldLine: oldLine === undefined ? undefined : oldLine++,
        newLine: newLine === undefined ? undefined : newLine++,
      };
    });
  return { kind: added === additions && removed === deletions ? "complete" : "partial", rows };
}
