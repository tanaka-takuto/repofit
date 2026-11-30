import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

function firstParentCount(ref: string, cwd: string) {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  if (git("rev-parse", "--is-shallow-repository") === "true") {
    throw new Error("RepoFit needs complete Git history. Run git fetch --unshallow and rebuild.");
  }
  const commit = git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}");
  const count = Number(git("rev-list", "--first-parent", "--count", commit));
  if (!Number.isInteger(count) || count < 1 || count > 65535) {
    throw new Error(`Invalid RepoFit build number ${count}. Chrome allows 1–65535 for this field.`);
  }
  return count;
}

export function extensionVersion(ref = "HEAD", cwd = process.cwd()) {
  return `0.1.${firstParentCount(ref, cwd)}`;
}

export function checkVersionAdvance(base: string, next = "HEAD", cwd = process.cwd()) {
  const previous = firstParentCount(base, cwd);
  const current = firstParentCount(next, cwd);
  if (current <= previous) {
    throw new Error(`Extension version 0.1.${current} must be newer than 0.1.${previous}.`);
  }
  return `0.1.${current}`;
}

if (import.meta.main) {
  const base = process.argv[2];
  const expected = base && base !== "0".repeat(40) ? checkVersionAdvance(base) : extensionVersion();
  const manifest = JSON.parse(readFileSync(".output/chrome-mv3/manifest.json", "utf8"));
  const displayed = manifest.version_name ?? manifest.version;
  if (manifest.version !== expected || displayed !== expected) {
    throw new Error(
      `Expected Chrome version ${expected}, built ${manifest.version} (displayed as ${displayed}).`,
    );
  }
  console.log(`Verified Chrome extension version ${expected}.`);
}
