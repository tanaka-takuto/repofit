import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  branchFormat,
  commitFormat,
  commitIssue,
  isIssueBranch,
  isObjectId,
  pushRevisions,
  requireLinkedIssues,
} from "./git-policy.mjs";

const query = `
  query($owner: String!, $name: String!, $number: Int!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        headRefOid
        updatedAt
        closingIssuesReferences(first: 100, after: $cursor) {
          nodes { number repository { nameWithOwner } }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`;

function requestGitHub(variables) {
  try {
    return JSON.parse(
      execFileSync("gh", ["api", "graphql", "--input", "-"], {
        encoding: "utf8",
        input: JSON.stringify({ query, variables }),
        stdio: ["pipe", "pipe", "inherit"],
        timeout: 30_000,
      }),
    );
  } catch {
    throw new Error(
      "Could not read pull request Issue links from GitHub. Check gh authentication and permissions.",
    );
  }
}

export async function loadLinkedIssues({ repository, number, head }, request = requestGitHub) {
  if (
    !/^[\w.-]+\/[\w.-]+$/u.test(repository ?? "") ||
    !Number.isSafeInteger(number) ||
    number < 1
  ) {
    throw new Error("Invalid GitHub repository or pull request number.");
  }
  const [owner, name] = repository.split("/");
  const links = new Set();
  const cursors = new Set();
  let cursor = null;
  let updatedAt;
  let hasNextPage = true;

  while (hasNextPage) {
    const result = await request({ owner, name, number, cursor });
    const pr = result?.data?.repository?.pullRequest;
    const connection = pr?.closingIssuesReferences;
    if (
      result?.errors?.length ||
      !Array.isArray(connection?.nodes) ||
      typeof connection.pageInfo?.hasNextPage !== "boolean" ||
      typeof pr.updatedAt !== "string"
    ) {
      throw new Error("GitHub returned incomplete pull request Issue links.");
    }
    if (pr.headRefOid !== head) {
      throw new Error("The pull request HEAD changed. Run CI on the latest commit.");
    }
    if (updatedAt !== undefined && pr.updatedAt !== updatedAt) {
      throw new Error("The pull request changed while GitHub Issue links were read. Rerun CI.");
    }
    updatedAt = pr.updatedAt;
    for (const issue of connection.nodes) {
      const issueRepo = issue?.repository?.nameWithOwner;
      if (
        typeof issueRepo !== "string" ||
        !Number.isSafeInteger(issue.number) ||
        issue.number < 1
      ) {
        throw new Error("GitHub returned an incomplete Issue link.");
      }
      if (issueRepo.toLowerCase() === repository.toLowerCase()) {
        links.add(String(issue.number));
      }
    }

    hasNextPage = connection.pageInfo.hasNextPage;
    if (hasNextPage) {
      cursor = connection.pageInfo.endCursor;
      if (typeof cursor !== "string" || !cursor || cursors.has(cursor)) {
        throw new Error("GitHub Issue link pagination did not complete.");
      }
      cursors.add(cursor);
    }
  }

  return [...links];
}

function git(args, input) {
  return execFileSync("git", args, { encoding: "utf8", input });
}

function checkNewCommits(base, head, { requireChanges = false } = {}) {
  if (!isObjectId(base) || !isObjectId(head)) {
    throw new Error("Expected full Git object IDs for the base and head.");
  }
  const end = git(["rev-parse", "--verify", `${head}^{commit}`]).trim();
  const range = /^0+$/u.test(base) ? end : `${base}..${end}`;
  const commits = git(["rev-list", "--reverse", range]).trim().split("\n").filter(Boolean);
  if (requireChanges && !commits.length) {
    throw new Error("The pull request has no new commits to check.");
  }
  return commits.map((oid) => {
    const issue = commitIssue(git(["show", "-s", "--no-notes", "--format=%B", oid]));
    if (!issue) {
      throw new Error(`Invalid commit ${oid.slice(0, 12)}. ${commitFormat}`);
    }
    return issue;
  });
}

async function main([mode, first, second]) {
  switch (mode) {
    case "commit-msg": {
      const message = git(["stripspace", "--strip-comments"], readFileSync(first));
      if (!commitIssue(message)) throw new Error(commitFormat);
      writeFileSync(first, message);
      break;
    }
    case "push-revisions":
      for (const oid of pushRevisions(readFileSync(0, "utf8"))) console.log(oid);
      break;
    case "commits": {
      const issues = checkNewCommits(first, second);
      console.log(`Checked ${issues.length} new commit message(s).`);
      break;
    }
    case "pr": {
      const {
        BASE_SHA: base,
        HEAD_SHA: head,
        PR_BRANCH: branch,
        PR_NUMBER,
        GITHUB_REPOSITORY: repository,
      } = process.env;
      if (!isIssueBranch(branch))
        throw new Error(`Invalid pull request branch "${branch}". ${branchFormat}`);
      const issues = checkNewCommits(base, head, { requireChanges: true });
      const links = await loadLinkedIssues({
        repository,
        number: Number(PR_NUMBER),
        head,
      });
      requireLinkedIssues(issues, links);
      console.log(
        `Checked the branch, ${issues.length} new commit message(s), and GitHub Issue links.`,
      );
      break;
    }
    default:
      throw new Error("Expected one of commit-msg, push-revisions, commits, or pr.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
