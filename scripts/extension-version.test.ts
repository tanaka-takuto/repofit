import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkVersionAdvance, extensionVersion } from "./extension-version.ts";

test("builds a stable version from the first-parent history for each revision", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "repofit-version-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "--initial-branch=main");
  git("config", "user.name", "RepoFit tests");
  git("config", "user.email", "tests@example.com");
  git("config", "commit.gpgsign", "false");
  git("commit", "--allow-empty", "-m", "First commit");
  const original = git("rev-parse", "HEAD");
  git("switch", "-c", "topic");
  git("commit", "--allow-empty", "-m", "Topic commit");
  git("commit", "--allow-empty", "-m", "Another topic commit");
  git("switch", "main");
  git("merge", "--no-ff", "--no-edit", "topic");
  assert.equal(extensionVersion("HEAD", cwd), "0.1.2");
  assert.equal(extensionVersion(original, cwd), "0.1.1");
  assert.doesNotThrow(() => checkVersionAdvance(original, "HEAD", cwd));
  assert.throws(() => checkVersionAdvance("HEAD", "HEAD", cwd), /0\.1\.2.*0\.1\.2/);
  assert.throws(() => checkVersionAdvance("HEAD", original, cwd), /0\.1\.1.*0\.1\.2/);
  git("clone", "--depth=1", `file://${cwd}`, "shallow");
  assert.throws(() => extensionVersion("HEAD", join(cwd, "shallow")), /--unshallow/);
});
