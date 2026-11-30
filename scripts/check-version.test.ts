import assert from "node:assert/strict";
import { test } from "node:test";
import { checkVersionBump } from "./check-version.ts";

const lock = (version: string) => ({ version, packages: { "": { version } } });

test("requires exactly one supported version label", () => {
  for (const labels of [[], ["version:fix"], ["version:patch", "version:minor"]]) {
    assert.throws(() => checkVersionBump("1.0.0", "1.0.1", labels, lock("1.0.1")), /exactly one/);
  }
  assert.equal(
    checkVersionBump("1.0.0", "1.0.1", ["documentation", "version:patch"], lock("1.0.1")),
    "1.0.1",
  );
});

test("checks the exact bump and resets lower components", () => {
  for (const [kind, version] of [
    ["patch", "1.2.4"],
    ["minor", "1.3.0"],
    ["major", "2.0.0"],
  ] as const) {
    assert.equal(checkVersionBump("1.2.3", version, ["version:" + kind], lock(version)), version);
  }
  for (const version of ["1.0.0", "0.9.9", "1.0.2", "1.1.0"]) {
    assert.throws(
      () => checkVersionBump("1.0.0", version, ["version:patch"], lock(version)),
      /version:patch expects 1\.0\.1 from 1\.0\.0/,
    );
  }
});

test("rejects invalid Chrome versions, overflow, and an inconsistent lockfile", () => {
  for (const version of ["1.0.01", "1.0.1-beta", "1.0.65536"]) {
    assert.throws(
      () => checkVersionBump("1.0.0", version, ["version:patch"], lock(version)),
      /Invalid extension version/,
    );
  }
  assert.throws(
    () => checkVersionBump("1.0.65535", "1.1.0", ["version:patch"], lock("1.1.0")),
    /Invalid extension version/,
  );
  assert.throws(
    () => checkVersionBump("1.0.0", "1.0.1", ["version:patch"], lock("1.0.0")),
    /package-lock.json.*1\.0\.1/,
  );
});
