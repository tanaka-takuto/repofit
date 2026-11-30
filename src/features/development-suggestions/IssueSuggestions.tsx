import { CheckIcon, IssueClosedIcon, IssueOpenedIcon, SkipIcon } from "@primer/octicons-react";
import { useEffect, useRef, useState } from "react";
import type { GithubPage } from "../../github/page";
import {
  issueOption,
  loadIssueSuggestions,
  selectIssue,
  type SuggestedIssue,
} from "./github-development";

export function IssueSuggestions({ page, field }: { page: GithubPage; field: HTMLInputElement }) {
  const [issues, setIssues] = useState<SuggestedIssue[] | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const selection = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadIssueSuggestions(page, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setChecked(Object.fromEntries(data.map((issue) => [issue.id, issue.linked])));
          setIssues(data);
        }
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            failure instanceof Error ? failure.message : "Could not load commit references.",
          );
        }
      },
    );
    return () => {
      controller.abort();
      selection.current?.abort();
    };
  }, [page]);

  useEffect(() => {
    const dialog = field.closest('[role="dialog"], dialog');
    if (!issues?.length || !dialog || pending) return;
    function sync() {
      if (selection.current) return;
      const visible = new Map<string, boolean>();
      for (const issue of issues ?? []) {
        const state = issueOption(issue.id)?.getAttribute("aria-selected");
        if (state === "true" || state === "false") visible.set(issue.id, state === "true");
      }
      setChecked((previous) =>
        [...visible].some(([id, value]) => Boolean(previous[id]) !== value)
          ? { ...previous, ...Object.fromEntries(visible) }
          : previous,
      );
    }
    const observer = new MutationObserver(sync);
    observer.observe(dialog, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-selected"],
    });
    sync();
    return () => observer.disconnect();
  }, [field, issues, pending]);

  async function choose(issue: SuggestedIssue, selected: boolean) {
    if (selection.current) return;
    const controller = new AbortController();
    selection.current = controller;
    setError("");
    setPending(issue.id);
    try {
      if (!(await selectIssue(field, page, issue, selected, controller.signal))) {
        throw new Error(`GitHub could not update issue #${issue.number} in the picker.`);
      }
      if (!controller.signal.aborted)
        setChecked((previous) => ({ ...previous, [issue.id]: selected }));
    } catch (failure: unknown) {
      if (!controller.signal.aborted) {
        setError(
          failure instanceof Error ? failure.message : "Could not update GitHub’s selection.",
        );
      }
    } finally {
      selection.current = null;
      if (!controller.signal.aborted) setPending(null);
    }
  }

  return (
    <>
      <section aria-label="Issues mentioned in commits">
        <h3>From commits</h3>
        <div className="results">
          {!issues?.length || error ? (
            <p role="status">
              {error ||
                (issues ? "No issue references found in commits." : "Loading commit references…")}
            </p>
          ) : null}
          {issues?.length ? (
            <ul aria-label="Commit references">
              {issues.map((issue) => {
                const Icon =
                  issue.state === "open"
                    ? IssueOpenedIcon
                    : issue.state === "completed"
                      ? IssueClosedIcon
                      : SkipIcon;
                return (
                  <li key={issue.id}>
                    <label
                      className="issue"
                      data-state={issue.state}
                      aria-busy={pending === issue.id || undefined}
                    >
                      <span className="check">
                        <input
                          type="checkbox"
                          checked={Boolean(checked[issue.id])}
                          aria-disabled={pending !== null || undefined}
                          onClick={(event) => {
                            if (selection.current || !event.nativeEvent.isTrusted)
                              event.preventDefault();
                          }}
                          onChange={(event) => {
                            if (event.nativeEvent.isTrusted)
                              void choose(issue, event.currentTarget.checked);
                          }}
                        />
                        <CheckIcon size={12} aria-hidden="true" />
                      </span>
                      <Icon size={16} className="state" aria-hidden="true" />
                      <span className="title" title={issue.title}>
                        {issue.title}
                      </span>
                      <span className="number">#{issue.number}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </section>
      <h3>GitHub issues</h3>
    </>
  );
}
