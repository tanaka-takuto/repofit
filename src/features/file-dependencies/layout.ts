import type { FileEdge } from "./graph";

export const nodeWidth = 212;
export const nodeHeight = 46;
const columnWidth = 292;
const rowGap = 15;
const trackHeight = 14;
const inset = 12;

type Vertex = {
  file?: string;
  column: number;
  order: number;
  y: number;
  incoming: Vertex[];
  outgoing: Vertex[];
};

function vertex(column: number, file?: string): Vertex {
  return { file, column, order: 0, y: 0, incoming: [], outgoing: [] };
}

function columnsFor(paths: readonly string[], edges: readonly FileEdge[]) {
  const pending = new Set(paths);
  const columns: Vertex[][] = [];
  while (pending.size) {
    const blocked = new Set(edges.filter(({ from }) => pending.has(from)).map(({ to }) => to));
    const ready = [...pending].filter((path) => !blocked.has(path));
    // Keep cyclic dependencies together when no roots remain.
    const column = ready.length ? ready : [...pending];
    columns.push(column.map((path) => vertex(columns.length, path)));
    for (const path of column) pending.delete(path);
  }
  return columns;
}

function setOrder(column: Vertex[]) {
  column.forEach((item, index) => {
    item.order = index;
  });
}

function crossingCount(columns: Vertex[][]) {
  let count = 0;
  for (let i = 0; i + 1 < columns.length; i++) {
    const targets: number[] = [];
    for (const item of columns[i]!) {
      for (const next of item.outgoing) {
        for (const target of targets) if (target > next.order) count++;
      }
      targets.push(...item.outgoing.map((next) => next.order));
    }
  }
  return count;
}

function reorderColumns(columns: Vertex[][]) {
  columns.forEach(setOrder);
  let best = columns.map((column) => [...column]);
  let bestCount = crossingCount(columns);
  for (let pass = 0; pass < 8 && bestCount > 0; pass++) {
    const forward = pass % 2 === 0;
    const sweep = forward ? columns : [...columns].reverse();
    for (const column of sweep.slice(1)) {
      const weights = new Map(
        column.map((item) => {
          const neighbors = forward ? item.incoming : item.outgoing;
          const average = neighbors.length
            ? neighbors.reduce((sum, neighbor) => sum + neighbor.order, 0) / neighbors.length
            : item.order;
          return [item, average] as const;
        }),
      );
      column.sort((a, b) => weights.get(a)! - weights.get(b)!);
      setOrder(column);
    }
    const crossings = crossingCount(columns);
    if (crossings < bestCount) {
      bestCount = crossings;
      best = columns.map((column) => [...column]);
    }
  }
  return best;
}

function xOf(item: Vertex) {
  return inset + item.column * columnWidth;
}

function portY(item: Vertex, neighbors: Vertex[], neighbor: Vertex) {
  if (neighbors.length < 2) return item.y;
  const index = neighbors.indexOf(neighbor);
  const step = Math.min(9, (nodeHeight - 12) / (neighbors.length - 1));
  return item.y + (index - (neighbors.length - 1) / 2) * step;
}

function forwardLine(route: Vertex[]) {
  const first = route[0]!;
  const second = route[1]!;
  const x = xOf(first) + nodeWidth;
  let y = portY(first, first.outgoing, second);
  let path = `M${x} ${y}`;
  for (let index = 1; index < route.length; index++) {
    const previous = route[index - 1]!;
    const next = route[index]!;
    const start = xOf(previous) + nodeWidth;
    const end = xOf(next) - (next.file ? 4 : 0);
    const center = (start + end) / 2;
    const endY = portY(next, next.incoming, previous);
    path += ` C${center} ${y},${center} ${endY},${end} ${endY}`;
    if (!next.file) path += ` H${xOf(next) + nodeWidth}`;
    y = endY;
  }
  return path;
}

export function layoutFiles(paths: readonly string[], edges: readonly FileEdge[]) {
  const columns = columnsFor(paths, edges);
  const files = new Map(columns.flat().map((item) => [item.file, item]));
  const routes = edges.flatMap((edge) => {
    const from = files.get(edge.from);
    const to = files.get(edge.to);
    if (!from || !to) return [];
    const route = [from];
    // Pass through empty slots in intermediate columns so long edges obey the same ordering.
    for (let column = from.column + 1; column < to.column; column++) {
      const track = vertex(column);
      columns[column]!.push(track);
      route.push(track);
    }
    route.push(to);
    if (from.column < to.column) {
      for (let index = 1; index < route.length; index++) {
        route[index - 1]!.outgoing.push(route[index]!);
        route[index]!.incoming.push(route[index - 1]!);
      }
    }
    return [{ edge, route }];
  });

  const points = new Map<string, { x: number; y: number }>();
  const heights = reorderColumns(columns).map((column) => {
    let top = inset;
    for (const item of column) {
      const height = item.file ? nodeHeight : trackHeight;
      item.y = top + height / 2;
      if (item.file) points.set(item.file, { x: xOf(item), y: top });
      top += height + (item.file ? rowGap : 0);
    }
    return top;
  });
  for (const item of columns.flat()) {
    item.incoming.sort((a, b) => a.y - b.y);
    item.outgoing.sort((a, b) => a.y - b.y);
  }
  const lines = routes.map(({ edge, route }, index) => {
    const from = route[0]!;
    const to = route[route.length - 1]!;
    if (from.column < to.column) return { edge, path: forwardLine(route) };
    const x = xOf(from) + nodeWidth;
    const lane = 16 + (index % 5) * 7;
    return { edge, path: `M${x} ${from.y} H${x + lane} V${to.y} H${xOf(to) + nodeWidth + 4}` };
  });
  return {
    points,
    lines,
    width: Math.max(0, columns.length - 1) * columnWidth + nodeWidth + inset * 2 + 50,
    height: Math.max(inset * 2, ...heights),
  };
}
