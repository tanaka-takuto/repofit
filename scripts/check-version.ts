import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const versionLabels = ["version:patch", "version:minor", "version:major"];

type Lockfile = {
  version?: string;
  packages?: Record<string, { version?: string }>;
};

function parseVersion(version: string) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u.exec(version);
  const parts = [Number(match?.[1]), Number(match?.[2]), Number(match?.[3])] as const;
  if (!match || parts.some((part) => part > 65535) || version === "0.0.0") {
    throw new Error(
      `Invalid extension version ${JSON.stringify(version)}. Use three Chrome version integers in the range 0–65535, with at least one nonzero component.`,
    );
  }
  return parts;
}

export function checkVersionBump(
  base: string,
  candidate: string,
  labelNames: readonly string[],
  lockfile: Lockfile,
) {
  const selected = labelNames.filter((name) => versionLabels.includes(name));
  const [label] = selected;
  if (selected.length !== 1 || !label) {
    throw new Error(
      `Select exactly one version label (${versionLabels.join(", ")}). Found: ${selected.join(", ") || "none"}.`,
    );
  }

  const [major, minor, patch] = parseVersion(base);
  parseVersion(candidate);
  const expected =
    label === "version:major"
      ? `${major + 1}.0.0`
      : label === "version:minor"
        ? `${major}.${minor + 1}.0`
        : `${major}.${minor}.${patch + 1}`;
  parseVersion(expected);
  if (candidate !== expected) {
    throw new Error(
      `${label} expects ${expected} from ${base}, but package.json contains ${candidate}.`,
    );
  }
  if (lockfile.version !== expected || lockfile.packages?.[""]?.version !== expected) {
    throw new Error(`Update package-lock.json to match package.json at ${expected}.`);
  }
  return expected;
}

if (import.meta.main) {
  const pr = JSON.parse(readFileSync(0, "utf8"));
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
  const read = (revision: "HEAD^1" | "HEAD", file: "package.json" | "package-lock.json") =>
    JSON.parse(git("show", `${revision}:${file}`));
  const [baseSha, headSha] = git("rev-parse", "HEAD^1", "HEAD^2").split("\n");
  if (pr.base.sha !== baseSha || pr.head.sha !== headSha) {
    throw new Error(
      "The PR or its base changed during the version check. Update the branch and rerun CI.",
    );
  }

  const base = read("HEAD^1", "package.json").version;
  const candidate = read("HEAD", "package.json").version;
  const labels = pr.labels.map((label: { name: string }) => label.name);
  const version = checkVersionBump(base, candidate, labels, read("HEAD", "package-lock.json"));
  console.log(`Verified extension version ${base} → ${version}.`);
}
