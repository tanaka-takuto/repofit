import { GitPullRequestIcon, IssueOpenedIcon } from "@primer/octicons-react";
import type { GithubPage, GithubState } from "../../github/page";

export function PageFrame({
  kind,
  state,
}: {
  kind: GithubPage["kind"];
  state: GithubState | null;
}) {
  const Icon = kind === "issue" ? IssueOpenedIcon : GitPullRequestIcon;
  const label = kind === "issue" ? "Issue" : "Pull request";
  return (
    <div className="frame" data-state={state ?? "unknown"}>
      <span className="badge" role="img" aria-label={state ? `${label} · ${state}` : label}>
        <Icon size={34} aria-hidden="true" />
      </span>
    </div>
  );
}
