import { useEffect, useState } from "react";
import type { GithubPage } from "../../github/page";
import { loadFileGraph } from "./github-files";
import { layoutFiles, nodeHeight, nodeWidth } from "./layout";

type Graph = Awaited<ReturnType<typeof loadFileGraph>>;
type Result = { graph: Graph } | { error: string };

function GraphView({ graph }: { graph: Graph }) {
  const { points, lines, width, height } = layoutFiles(
    graph.nodes.map(({ path }) => path),
    graph.edges,
  );
  return (
    <>
      <div className="viewport" role="region" aria-label="Changed file dependencies" tabIndex={0}>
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
            </defs>
            {lines.map((line, index) => (
              <path key={index} className="edge" d={line} markerEnd="url(#arrow)" />
            ))}
          </svg>
          {graph.nodes.map(({ path, href }) => {
            const split = path.lastIndexOf("/");
            const targets = graph.edges.filter(({ from }) => from === path).map(({ to }) => to);
            return (
              <a
                key={path}
                href={href}
                className="file"
                title={path}
                aria-label={targets.length ? `${path} depends on ${targets.join(", ")}` : path}
                style={{
                  left: points.get(path)?.x,
                  top: points.get(path)?.y,
                  width: nodeWidth,
                  height: nodeHeight,
                }}
              >
                <strong>{path.slice(split + 1)}</strong>
                {split >= 0 && <small>{path.slice(0, split)}</small>}
              </a>
            );
          })}
        </div>
      </div>
      <p className="caption">
        {graph.nodes.length} TypeScript files · {graph.edges.length} direct dependencies
        {graph.edges.length === 0 &&
          " · No relative imports or re-exports found between these files"}
      </p>
      {graph.unreadable.length > 0 && (
        <p className="caption" title={graph.unreadable.join("\n")}>
          Could not analyze {graph.unreadable.length} of these files. Some dependencies may be
          missing.
        </p>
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
