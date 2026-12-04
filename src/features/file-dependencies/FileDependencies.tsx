import { useEffect, useMemo, useRef, useState } from "react";
import type { GithubPage } from "../../github/page";
import { FileDiff } from "./FileDiff";
import { graphPresentation } from "./graph";
import { loadFileGraph } from "./github-files";
import { layoutFiles, nodeHeight, nodeWidth } from "./layout";
import { ScrollControls, useScrollControls } from "./scroll";

type Graph = Awaited<ReturnType<typeof loadFileGraph>>;
type Result = { graph: Graph } | { error: string };

function GraphView({ graph }: { graph: Graph }) {
  const [selected, setSelected] = useState<string>();
  const graphStart = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLElement>(null);
  const { ref: graphViewport, ...graphScroll } = useScrollControls("horizontal");
  const presentation = useMemo(() => {
    const grouped = graphPresentation(
      graph.nodes.map(({ path }) => path),
      graph.edges,
    );
    return {
      ...grouped,
      ...layoutFiles(
        grouped.groups.map(({ path }) => path),
        grouped.edges,
      ),
    };
  }, [graph]);
  const { groups, standaloneTests, edges, points, lines, width, height } = presentation;
  const file = graph.nodes.find(({ path }) => path === selected);
  const selectedGroup = groups.find(
    ({ path, tests }) => path === selected || (selected !== undefined && tests.includes(selected)),
  );
  function select(path: string) {
    setSelected(path);
    const owner = groups.find((group) => group.path === path || group.tests.includes(path));
    const point = owner && points.get(owner.path);
    const viewport = graphViewport.current;
    if (!point || !viewport) return;
    const left = point.x - 8;
    const right = point.x + nodeWidth + 8;
    const top = point.y - 8;
    const bottom = point.y + nodeHeight + 8;
    viewport.scrollTo({
      left: Math.min(left, Math.max(viewport.scrollLeft, right - viewport.clientWidth)),
      top: Math.min(top, Math.max(viewport.scrollTop, bottom - viewport.clientHeight)),
    });
  }

  function reveal(element: HTMLElement | null) {
    element?.scrollIntoView({ block: "nearest" });
    element?.focus({ preventScroll: true });
  }

  const related = [
    {
      label: "Implementation",
      paths: selectedGroup && selectedGroup.path !== selected ? [selectedGroup.path] : [],
    },
    { label: "Tests", paths: selectedGroup?.tests.filter((path) => path !== selected) ?? [] },
    {
      label: "Depends on",
      paths: graph.edges
        .filter(({ from, to }) => from === selected && selectedGroup?.path !== to)
        .map(({ to }) => to),
    },
    {
      label: "Referenced by",
      paths: graph.edges
        .filter(({ to, from }) => to === selected && !selectedGroup?.tests.includes(from))
        .map(({ from }) => from),
    },
  ];
  return (
    <>
      <div className="graph-toolbar" ref={graphStart} tabIndex={-1}>
        <button
          className="panel-action"
          type="button"
          aria-controls={file ? "file-diff" : undefined}
          disabled={!file}
          onClick={() => reveal(preview.current)}
        >
          View inline diff
        </button>
        <ScrollControls axis="horizontal" viewportId="dependency-viewport" {...graphScroll} />
      </div>
      {groups.length > 0 && (
        <div className="graph-frame" data-left={graphScroll.previous} data-right={graphScroll.next}>
          <div
            className="viewport"
            id="dependency-viewport"
            ref={graphViewport}
            role="region"
            aria-label="Changed file dependencies"
            tabIndex={0}
          >
            <div className="canvas" style={{ width, height }}>
              <svg width={width} height={height} aria-hidden="true">
                <defs>
                  <marker
                    id="arrow"
                    viewBox="0 0 8 8"
                    refX="7"
                    refY="4"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto"
                  >
                    <path d="M0 0 L8 4 L0 8 Z" />
                  </marker>
                  <marker
                    id="selected-arrow"
                    viewBox="0 0 8 8"
                    refX="7"
                    refY="4"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto"
                  >
                    <path d="M0 0 L8 4 L0 8 Z" />
                  </marker>
                </defs>
                {lines.map(({ edge: { from, to }, path }) => {
                  const active = from === selected || to === selected;
                  return (
                    <path
                      key={JSON.stringify([from, to])}
                      className={active ? "edge active" : "edge"}
                      d={path}
                      markerEnd={active ? "url(#selected-arrow)" : "url(#arrow)"}
                    />
                  );
                })}
              </svg>
              {groups.map(({ path, tests }) => {
                const split = path.lastIndexOf("/");
                return (
                  <div
                    key={path}
                    className="file"
                    style={{
                      left: points.get(path)?.x,
                      top: points.get(path)?.y,
                      width: nodeWidth,
                      height: nodeHeight,
                    }}
                  >
                    <button
                      type="button"
                      className="file-button"
                      title={path}
                      aria-label={path}
                      aria-pressed={selected === path}
                      onClick={() => select(path)}
                    >
                      <strong>{path.slice(split + 1)}</strong>
                      {split >= 0 && <small>{path.slice(0, split)}</small>}
                    </button>
                    {tests.length > 0 && (
                      <div className="node-tests">
                        {tests.map((test) => (
                          <button
                            type="button"
                            key={test}
                            title={test}
                            aria-label={`Test: ${test}`}
                            aria-pressed={selected === test}
                            onClick={() => select(test)}
                          >
                            {selected === test && <span aria-hidden="true">✓ </span>}
                            {tests.length === 1
                              ? "Test"
                              : test.includes(".spec.")
                                ? "Spec"
                                : "Test"}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {standaloneTests.length > 0 && (
        <div className="related-files standalone-tests">
          <span>Other tests</span>
          {standaloneTests.map((path) => (
            <button
              key={path}
              type="button"
              title={path}
              aria-label={path}
              aria-pressed={selected === path}
              onClick={() => select(path)}
            >
              {path}
            </button>
          ))}
        </div>
      )}
      <p className="caption">
        {graph.nodes.length} TypeScript files · {edges.length} implementation dependencies
      </p>
      {graph.unreadable.length > 0 && (
        <p className="caption" title={graph.unreadable.join("\n")}>
          Could not analyze {graph.unreadable.length} of these files. Some dependencies may be
          missing.
        </p>
      )}
      {file && (
        <FileDiff
          file={file}
          related={related}
          onSelect={select}
          sectionRef={preview}
          onBack={() => reveal(graphStart.current)}
        />
      )}
    </>
  );
}

export function FileDependencies({ page }: { page: GithubPage }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || result) return;
    const controller = new AbortController();
    void loadFileGraph(page, controller.signal).then(
      (graph) => {
        if (!controller.signal.aborted) setResult({ graph });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            error: error instanceof Error ? error.message : "Could not load the graph.",
          });
        }
      },
    );
    return () => controller.abort();
  }, [open, page, result, attempt]);

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>File dependencies</summary>
      <div className="panel" aria-busy={open && !result}>
        {!result ? (
          <p role="status">Loading changed TypeScript files…</p>
        ) : "error" in result ? (
          <p role="status">
            {result.error}{" "}
            <button
              type="button"
              onClick={() => {
                setResult(undefined);
                setAttempt(attempt + 1);
              }}
            >
              Retry
            </button>
          </p>
        ) : result.graph.nodes.length ? (
          <GraphView graph={result.graph} />
        ) : (
          <p role="status">No changed TypeScript files to analyze.</p>
        )}
      </div>
    </details>
  );
}
