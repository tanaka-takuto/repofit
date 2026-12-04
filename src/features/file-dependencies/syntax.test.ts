import assert from "node:assert/strict";
import test from "node:test";
import { diffPreview } from "./diff.ts";
import { highlightDiff } from "./syntax.ts";

test("colors both sides of a patch without coloring the diff markers or changing source text", () => {
  const patch = "@@ -1,2 +1,2 @@\n-const value = 'before';\n+const value = 'after';\n /* keep */";
  const { rows } = diffPreview({ patch, additions: 1, deletions: 1 });
  const syntax = highlightDiff(rows, "file.ts");
  assert.equal(syntax.get(0), undefined);
  assert.ok(
    syntax.get(1)?.some(({ text, classes }) => text === "'before'" && classes.includes("string")),
  );
  assert.ok(
    syntax.get(2)?.some(({ text, classes }) => text === "const" && classes.includes("keyword")),
  );
  for (const [index, parts] of syntax) {
    assert.equal(parts.map(({ text }) => text).join(""), rows[index]?.text.slice(1));
  }
});

test("colors TSX tags and keeps tokens aligned across multiline comments", () => {
  const patch = "@@ -0,0 +1,3 @@\n+/* start\n+ * end */\n+const view = <main />;";
  const { rows } = diffPreview({ patch, additions: 3, deletions: 0 });
  const syntax = highlightDiff(rows, "file.tsx");
  assert.ok(syntax.get(2)?.some(({ classes }) => classes.includes("comment")));
  assert.ok(syntax.get(3)?.some(({ text, classes }) => text === "main" && classes.includes("tag")));
});
