const types = "build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test";
const subject = new RegExp(`^(?:${types})\\(#([1-9][0-9]*)\\)!?: \\S(?:[^\\r\\n]*\\S)?$`, "u");

export function commitIssue(message) {
  const text = message.replace(/(?:\r?\n)+$/u, "");
  return text.match(subject)?.[1] ?? null;
}

export const commitFormat = "Use a single line in the form type(#123): description.";
export const branchFormat = "Use issue/#123 or issue/#123-short-description.";

export function isIssueBranch(branch) {
  return /^issue\/#([1-9][0-9]*)(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$/u.test(branch);
}

export function isObjectId(value) {
  return /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value);
}

export function pushRevisions(input) {
  const revisions = new Set();
  for (const line of input.split(/\r?\n/u).filter(Boolean)) {
    const fields = line.split(" ");
    const [, oid, destination, previous] = fields;
    if (fields.length !== 4 || !isObjectId(oid) || !isObjectId(previous)) {
      throw new Error("Git supplied an invalid pre-push update.");
    }
    // Branch deletions and tag updates do not introduce a branch tip to test.
    if (/^0+$/u.test(oid) || !destination.startsWith("refs/heads/")) continue;
    const branch = destination.slice("refs/heads/".length);
    if (branch !== "main" && !isIssueBranch(branch)) {
      throw new Error(`Invalid push destination "${branch}". ${branchFormat}`);
    }
    revisions.add(oid);
  }
  return [...revisions];
}

export function requireLinkedIssues(issues, links) {
  const linked = new Set(links);
  const missing = [...new Set(issues)].filter((number) => !linked.has(number));
  if (missing.length) {
    const reason =
      linked.size === 0 ? "No Issue from this repository is linked in Development. " : "";
    throw new Error(
      `${reason}Link ${missing.map((id) => `#${id}`).join(", ")} in the pull request's Development section.`,
    );
  }
}
