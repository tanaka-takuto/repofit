import assert from "node:assert/strict";
import { test } from "node:test";
import { newPreset, planReviewRequests } from "./presets.ts";

test("saves only the selected accounts, once each, and requires a name", () => {
  assert.deepEqual(newPreset("  UI team  ", ["Alice", "alice", "bob"]), {
    name: "UI team",
    reviewers: ["Alice", "bob"],
  });
  assert.equal(newPreset("  ", ["Alice"]), null);
  assert.equal(newPreset("UI team", []), null);
});

test("skips existing reviewers and reports invalid candidates before applying", () => {
  assert.deepEqual(planReviewRequests(["Alice", "Bob", "Carol"], ["alice", "bob"], ["ALICE"]), {
    add: ["bob"],
    unavailable: ["Carol"],
  });
});
