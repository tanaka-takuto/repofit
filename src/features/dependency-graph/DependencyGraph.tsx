import {
  ArrowRightIcon,
  ChevronRightIcon,
  GitPullRequestIcon,
  IssueOpenedIcon,
  WorkflowIcon,
} from "@primer/octicons-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { hideClosedItems } from "./hide-closed";
import type { DependencyGraph as Graph, GraphNode, Relation } from "./load-graph";
import { addReferences, loadReferences } from "./references";
import type { createGraphSession } from "./session";

const labels: Record<Relation, string> = {
  parent: "Parent issue",
  blockedBy: "Blocked by",
  children: "Sub-issue",
  blocking: "Blocking",
  linkedPulls: "Linked pull request",
  linkedIssues: "Linked issue",
  siblings: "Sibling pull request",
  references: "Referenced item",
};

const edgeLabels: Record<Relation, string> = {
  parent: "Sub-issue",
  children: "Sub-issue",
  blockedBy: "Blocking",
  blocking: "Blocking",
  linkedPulls: "Implemented by",
  linkedIssues: "Implemented by",
  siblings: "Sibling PR",
  references: "Reference",
};

function isBlocking(kind: Relation) {
  return kind === "blockedBy" || kind === "blocking";
}

function NodeCard({
  node,
  repository,
  current = false,
  relations,
}: {
  node: GraphNode;
  repository: string;
  current?: boolean;
  relations?: Relation[];
}) {
  const Icon = node.kind === "issue" ? IssueOpenedIcon : GitPullRequestIcon;
  const sameRepo = node.repository.toLowerCase() === repository.toLowerCase();
  return (
    <a
      className="node"
      data-node-id={node.id}
      data-edge-relation={relations?.find(isBlocking) ?? relations?.[0]}
      data-edge-label={relations?.map((kind) => edgeLabels[kind]).join(" · ")}
      data-state={node.state}
      href={node.url}
      aria-current={current ? "page" : undefined}
    >
      <Icon size={16} aria-label={node.kind === "issue" ? "Issue" : "Pull request"} />
      <span
        className="node-id"
        data-cross-repo={!sameRepo || undefined}
        title={sameRepo ? undefined : `${node.repository}#${node.number}`}
      >
        {sameRepo ? "" : node.repository}#{node.number}
      </span>
      <strong title={node.title}>{node.title}</strong>
      {relations && (
        <span className="visually-hidden">{relations.map((kind) => labels[kind]).join(", ")}</span>
      )}
      <span className="visually-hidden">{node.state}</span>
    </a>
  );
}

type Edge = {
  id: string;
  kind: Relation;
  path: string;
  label: string;
  labelX: number;
  labelY: number;
};

function GraphView({
  graph,
  loading,
  hideClosed,
}: {
  graph: Graph;
  loading: boolean;
  hideClosed: boolean;
}) {
  const map = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edge[]>([]);
  const { focus, stack, groups, siblingLinks } = graph;
  const hasCurrentLayer = stack?.entries.some(({ node }) => node.id === focus.id);
  const upstream = groups.filter(
    ({ kind }) => kind === "parent" || kind === "blockedBy" || kind === "linkedIssues",
  );
  const downstream = groups.filter(
    ({ kind }) => kind !== "siblings" && !upstream.some((group) => group.kind === kind),
  );
  const siblings = groups.filter(({ kind }) => kind === "siblings");
  const siblingIds = new Set(siblingLinks.map(({ pullId }) => pullId));
  const card = <NodeCard node={focus} repository={focus.repository} current />;

  useLayoutEffect(() => {
    const layout = map.current;
    const current = layout?.querySelector<HTMLElement>("[aria-current='page']");
    if (!layout || !current) return;
    const cards = [...layout.querySelectorAll<HTMLElement>(".node")];
    const cardsById = new Map(cards.map((node) => [node.dataset.nodeId, node]));
    const links: { kind: Edge["kind"]; from: HTMLElement; to: HTMLElement; label?: string }[] = [];
    for (const node of cards) {
      const relation = node.dataset.edgeRelation as Relation | undefined;
      if (!relation || relation === "siblings") continue;
      const upstream = Boolean(node.closest(".upstream"));
      links.push({
        kind: relation,
        from: upstream ? node : current,
        to: upstream ? current : node,
        label: node.dataset.edgeLabel,
      });
    }
    for (const { issueId, pullId } of siblingLinks) {
      const from = cardsById.get(issueId);
      const to = cardsById.get(pullId);
      if (from && to) links.push({ kind: "siblings", from, to });
    }
    const incoming = links.filter(({ to }) => to === current);
    const viewport = layout.parentElement;
    function measure() {
      if (!layout) return;
      const origin = layout.getBoundingClientRect();
      let incomingIndex = 0;
      const next = links.map(({ kind, from, to, label }) => {
        const start = from.getBoundingClientRect();
        const end = to.getBoundingClientRect();
        const x1 = start.right - origin.left;
        const x2 = end.left - origin.left;
        const y1 = start.top + start.height / 2 - origin.top;
        const port = to === current ? ++incomingIndex / (incoming.length + 1) : 0.5;
        const y2 = end.top + end.height * port - origin.top;
        const middle = (x1 + x2) / 2;
        return {
          id: `${from.dataset.nodeId}:${to.dataset.nodeId}`,
          kind,
          path: `M ${x1} ${y1} C ${middle} ${y1}, ${middle} ${y2}, ${x2} ${y2}`,
          label: label ?? edgeLabels[kind],
          labelX: middle,
          labelY: (y1 + y2) / 2,
        };
      });
      setEdges(next);
    }
    measure();
    const resize = new ResizeObserver(measure);
    for (const element of [layout, ...(viewport ? [viewport] : []), ...cards])
      resize.observe(element);
    return () => resize.disconnect();
  }, [graph, siblingLinks]);

  function relationCards(items: Graph["groups"], label: string) {
    if (!items.length) return null;
    const cards = new Map<string, { node: GraphNode; relations: Relation[] }>();
    for (const { kind, nodes } of items) {
      for (const node of nodes) {
        const card = cards.get(node.id);
        if (card) card.relations.push(kind);
        else cards.set(node.id, { node, relations: [kind] });
      }
    }
    return (
      <ul className="nodes" aria-label={label}>
        {[...cards.values()].map(({ node, relations }) => (
          <li key={node.id}>
            <NodeCard node={node} repository={focus.repository} relations={relations} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="graph">
      <div className="graph-scroll">
        <div className="graph-map" ref={map}>
          <svg className="edges" aria-hidden="true">
            <defs>
              <marker
                id="dependency-arrow"
                markerWidth="8"
                markerHeight="8"
                refX="8"
                refY="4"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M 0 0 L 8 4 L 0 8 Z" />
              </marker>
              <marker
                id="dependency-blocking-arrow"
                markerWidth="8"
                markerHeight="8"
                refX="8"
                refY="4"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M 0 0 L 8 4 L 0 8 Z" />
              </marker>
            </defs>
            {edges.map(({ id, kind, path }) => (
              <path
                key={id}
                data-relation={kind}
                d={path}
                markerEnd={
                  kind === "references"
                    ? undefined
                    : isBlocking(kind)
                      ? "url(#dependency-blocking-arrow)"
                      : "url(#dependency-arrow)"
                }
              />
            ))}
            <g className="edge-labels">
              {edges.map(({ id, kind, label, labelX, labelY }) => (
                <text className="edge-label" key={id} data-relation={kind} x={labelX} y={labelY}>
                  {label}
                </text>
              ))}
            </g>
          </svg>
          <div className="relations upstream">
            {relationCards(upstream, "Upstream relationships")}
          </div>
          <div className="middle">
            {stack ? (
              <section className="stack" aria-label="Pull request stack">
                <h3>Pull request stack{stack.number === undefined ? "" : ` #${stack.number}`}</h3>
                <ol className="nodes">
                  {!hasCurrentLayer && <li>{card}</li>}
                  {stack.entries.map(({ node }) => (
                    <li key={node.id}>
                      {node.id === focus.id ? (
                        card
                      ) : (
                        <NodeCard
                          node={node}
                          repository={focus.repository}
                          relations={siblingIds.has(node.id) ? ["siblings"] : undefined}
                        />
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            ) : (
              <div className="standalone">{card}</div>
            )}
            {siblings.length > 0 && (
              <div className="siblings">{relationCards(siblings, "Sibling pull requests")}</div>
            )}
          </div>
          <div className="relations downstream">
            {relationCards(downstream, "Downstream relationships")}
          </div>
        </div>
      </div>
      {edges.length > 0 && (
        <ul className="legend" role="list" aria-label="Arrow legend">
          <li>
            <ArrowRightIcon size={16} aria-hidden="true" /> Related
          </li>
          <li className="blocking">
            <ArrowRightIcon size={16} aria-hidden="true" /> Blocking
          </li>
        </ul>
      )}
      {!loading && graph.incomplete && (
        <p role="status">GitHub did not return some relationships for this session.</p>
      )}
      {!loading && !groups.length && !stack && !graph.incomplete && (
        <p>
          {hideClosed ? "No visible relationships." : "No related issues or pull requests found."}
        </p>
      )}
    </div>
  );
}

export function DependencyGraph({ session }: { session: ReturnType<typeof createGraphSession> }) {
  const { open, graph, loading, error } = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
  );
  const [showReferences, setShowReferences] = useState(false);
  const [hideClosed, setHideClosed] = useState(false);
  const [references, setReferences] = useState<Awaited<ReturnType<typeof loadReferences>> | null>(
    null,
  );
  const [referenceError, setReferenceError] = useState(false);
  const focus = graph?.focus;
  useEffect(() => {
    if (!showReferences || !focus) return;
    const controller = new AbortController();
    const { kind, repository, number } = focus;
    void loadReferences({ kind, repository, number: String(number) }, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setReferences(result);
      },
      () => {
        if (!controller.signal.aborted) setReferenceError(true);
      },
    );
    return () => controller.abort();
  }, [focus, showReferences]);
  const graphWithReferences =
    graph && showReferences && references ? addReferences(graph, references.nodes) : graph;
  const visible =
    graphWithReferences && hideClosed ? hideClosedItems(graphWithReferences) : graphWithReferences;

  return (
    <details
      className="disclosure"
      open={open}
      onToggle={(event) => session.setOpen(event.currentTarget.open)}
    >
      <summary className="trigger" aria-label="Dependencies">
        <WorkflowIcon className="trigger-icon" size={16} aria-hidden="true" />
        Dependencies
        {loading && (
          <span className="loading" role="status">
            Loading…
          </span>
        )}
        <ChevronRightIcon className="chevron" size={16} aria-hidden="true" />
      </summary>
      {open && (
        <div
          className="graph-content"
          role="region"
          aria-label="Dependency graph"
          aria-busy={loading}
          tabIndex={0}
        >
          <div className="graph-controls">
            <label>
              <input
                type="checkbox"
                checked={hideClosed}
                onChange={(event) => setHideClosed(event.currentTarget.checked)}
              />
              Hide closed
            </label>
            <label>
              <input
                type="checkbox"
                checked={showReferences}
                onChange={(event) => {
                  setReferences(null);
                  setReferenceError(false);
                  setShowReferences(event.currentTarget.checked);
                }}
              />
              Show references
            </label>
          </div>
          {visible && <GraphView graph={visible} loading={loading} hideClosed={hideClosed} />}
          {showReferences &&
            !error &&
            (referenceError ? (
              <p role="status">GitHub could not load references.</p>
            ) : references?.partial ? (
              <p role="status">Some references may be missing in this session.</p>
            ) : !references ? (
              <p role="status">Loading references…</p>
            ) : null)}
          {error && (
            <div className="message">
              <p role="alert">{error}</p>
              <button type="button" onClick={session.retry}>
                Retry
              </button>
            </div>
          )}
          {loading && !graph && <div className="graph-placeholder" aria-hidden="true" />}
        </div>
      )}
    </details>
  );
}
