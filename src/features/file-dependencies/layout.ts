import type { FileEdge } from "./graph";

export const nodeWidth = 212;
export const nodeHeight = 46;
const columnWidth = 292;
const rowHeight = 61;
const inset = 12;

export function layoutFiles(paths: readonly string[], edges: readonly FileEdge[]) {
  const pending = new Set(paths);
  const levels: string[][] = [];
  while (pending.size) {
    const blocked = new Set(edges.filter(({ from }) => pending.has(from)).map(({ to }) => to));
    const ready = [...pending].filter((path) => !blocked.has(path));
    // A cycle leaves no roots. Keep its nodes visible together to draw both directions.
    const level = ready.length ? ready : [...pending];
    levels.push(level);
    for (const path of level) pending.delete(path);
  }
  const points = new Map(
    levels.flatMap((level, column) =>
      level.map(
        (path, row) =>
          [path, { x: inset + column * columnWidth, y: inset + row * rowHeight }] as const,
      ),
    ),
  );
  const lines = edges.flatMap(({ from, to }, index) => {
    const a = points.get(from);
    const b = points.get(to);
    if (!a || !b) return [];
    const x = a.x + nodeWidth;
    const y = a.y + nodeHeight / 2;
    const endY = b.y + nodeHeight / 2;
    const endX = b.x - 4;
    if (a.x >= b.x) {
      const lane = 16 + (index % 5) * 7;
      return [`M${x} ${y} H${x + lane} V${endY} H${b.x + nodeWidth + 4}`];
    }
    const control = x + (endX - x) / 2;
    return [`M${x} ${y} C${control} ${y},${control} ${endY},${endX} ${endY}`];
  });
  return {
    points,
    lines,
    width: Math.max(0, levels.length - 1) * columnWidth + nodeWidth + inset * 2 + 50,
    height: Math.max(1, ...levels.map((level) => level.length)) * rowHeight + inset,
  };
}
