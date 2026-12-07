import assert from "node:assert/strict";
import { test } from "node:test";
import { changedSessionFiles } from "./github-session-files.ts";

test("reads TypeScript patches at the destination path and omits removed and non-TypeScript files", () => {
  const patch = String.raw`diff --git "a/src/old.ts" "b/src/caf\303\251.ts"
similarity index 70%
rename from src/old.ts
rename to "src/caf\303\251.ts"
--- a/src/old.ts
+++ "b/src/caf\303\251.ts"
@@ -1 +1 @@
-export const value = 1;
+export const value = 2;
diff --git a/src/removed.ts b/src/removed.ts
deleted file mode 100644
--- a/src/removed.ts
+++ /dev/null
@@ -1 +0,0 @@
-export {};
diff --git a/README.md b/README.md
--- a/README.md
+++ b/README.md
@@ -1 +1 @@
-Old
+New
`;

  assert.deepEqual(changedSessionFiles(patch), [
    {
      filename: "src/café.ts",
      additions: 1,
      deletions: 1,
      patch: "@@ -1 +1 @@\n-export const value = 1;\n+export const value = 2;",
    },
  ]);
});

test("rejects an HTML response from the GitHub comparison endpoint", () => {
  assert.throws(() => changedSessionFiles("<html>Sign in</html>"), /readable pull request diff/u);
});
