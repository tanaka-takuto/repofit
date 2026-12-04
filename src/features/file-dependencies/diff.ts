export type FilePatch = { patch?: string; additions: number; deletions: number };
export type DiffRow = { text: string; kind: "hunk" | "added" | "removed" | "context" | "note" };
type DiffPreview = { kind: "complete" | "partial" | "empty" | "unavailable"; rows: DiffRow[] };

export function diffPreview({ patch, additions, deletions }: FilePatch): DiffPreview {
  if (!patch?.startsWith("@@ ")) {
    return { kind: additions === 0 && deletions === 0 ? "empty" : "unavailable", rows: [] };
  }
  let added = 0;
  let removed = 0;
  const rows = patch
    .replace(/\n$/u, "")
    .split("\n")
    .map((text): DiffRow => {
      if (text.startsWith("@@ ")) return { kind: "hunk", text };
      if (text.startsWith("+")) {
        added++;
        return { kind: "added", text };
      }
      if (text.startsWith("-")) {
        removed++;
        return { kind: "removed", text };
      }
      return { kind: text.startsWith("\\") ? "note" : "context", text };
    });
  return { kind: added === additions && removed === deletions ? "complete" : "partial", rows };
}
