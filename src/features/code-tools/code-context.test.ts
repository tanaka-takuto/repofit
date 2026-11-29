import assert from "node:assert/strict";
import test from "node:test";
import { codeContext, codePage, pinHref } from "./code-context.ts";

const oid = "a".repeat(40);
const payload = {
  codeViewLayoutRoute: {
    repo: { ownerLogin: "octo", name: "sample" },
    refInfo: { name: "release/v1", currentOid: oid },
    path: "notes/a (old).md",
  },
  codeViewBlobLayoutRoute: { blob: { language: "Markdown" } },
  "codeViewBlobLayoutRoute.StyledBlob": {
    rawLines: ["# Notes", "   ```go", "x := 1", "", "```", "tail"],
  },
};
const pathname = "/octo/sample/blob/release/v1/notes/a%20%28old%29.md";

test("resolves slash-containing refs and ignores stale data after navigation", () => {
  const file = codePage(pathname, payload);
  assert.ok(file);
  assert.ok(codePage(pathname.replace("release/v1", "release%2Fv1"), payload));
  assert.equal(codePage(pathname.replace("/notes/", "/docs/"), payload), null);
  assert.equal(codePage(pathname.replace("sample", "other"), payload), null);
  assert.equal(codePage("/octo/sample/issues/1", payload), null);
});

test("pins a relative file or folder on the ref currently being browsed", () => {
  assert.equal(
    pinHref("octo/sample", "release/v2", { kind: "blob", path: "notes/a (old).md" }),
    "/octo/sample/blob/release/v2/notes/a%20%28old%29.md",
  );
  assert.equal(
    pinHref("octo/sample", "main", { kind: "tree", path: ".github/workflows" }),
    "/octo/sample/tree/main/.github/workflows",
  );
});

test("copies only the selected full lines with an immutable permalink and safe fence", () => {
  const file = codePage(pathname, payload);
  const snippet = codeContext(file, { start: 2, end: 5 });
  assert.ok(snippet);
  assert.ok(
    snippet.includes(
      `https://github.com/octo/sample/blob/${oid}/notes/a%20%28old%29.md?plain=1#L2-L5`,
    ),
  );
  assert.ok(snippet.endsWith("\n````markdown\n   ```go\nx := 1\n\n```\n````"));
  assert.equal(codeContext(file, { start: 4, end: 90 }), null);
  const fileOnly = codeContext(file);
  assert.ok(fileOnly?.includes(oid));
  assert.doesNotMatch(fileOnly ?? "", /x := 1/u);
});
