import type { GithubPage } from "../../github/page";
import { githubSessionRead, loadDependencyGraph, type DependencyGraph } from "./load-graph";

type Snapshot = { open: boolean; loading: boolean; graph: DependencyGraph | null; error: string };

export function createGraphSession(page: GithubPage) {
  let snapshot: Snapshot = { open: true, loading: true, graph: null, error: "" };
  let active: AbortController | undefined;
  const listeners = new Set<() => void>();

  function update(partial: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...partial };
    for (const listener of listeners) listener();
  }

  function stop() {
    active?.abort();
  }

  function retry() {
    stop();
    const controller = new AbortController();
    active = controller;
    update({ loading: true, graph: null, error: "" });
    const publish = (graph: DependencyGraph) => {
      if (!controller.signal.aborted) update({ graph });
    };
    void loadDependencyGraph(page, githubSessionRead(controller.signal), publish).then(
      (graph) => {
        if (!controller.signal.aborted) update({ graph, loading: false });
      },
      () => {
        if (!controller.signal.aborted) {
          update({
            loading: false,
            error: "GitHub could not load this graph. Check that the page opens in this session.",
          });
        }
      },
    );
  }

  retry();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setOpen(open: boolean) {
      if (snapshot.open !== open) update({ open });
    },
    retry,
    stop,
  };
}
