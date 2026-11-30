import type { DependencyGraph, GraphNode } from "./load-graph.ts";

const closedStates = new Set<GraphNode["state"]>(["closed", "completed", "not planned", "merged"]);

export function hideClosedItems(graph: DependencyGraph): DependencyGraph {
  const keep = (node: GraphNode) => node.id === graph.focus.id || !closedStates.has(node.state);
  const groups = graph.groups.flatMap((group) => {
    const nodes = group.nodes.filter(keep);
    return nodes.length ? [{ ...group, nodes }] : [];
  });
  const stack = graph.stack && {
    ...graph.stack,
    entries: graph.stack.entries.filter(({ node }) => keep(node)),
  };
  const visibleIds = new Set([
    graph.focus.id,
    ...groups.flatMap(({ nodes }) => nodes.map(({ id }) => id)),
    ...(stack?.entries.map(({ node }) => node.id) ?? []),
  ]);
  const siblingLinks = graph.siblingLinks.filter(
    ({ issueId, pullId }) => visibleIds.has(issueId) && visibleIds.has(pullId),
  );
  return { ...graph, groups, stack, siblingLinks };
}
