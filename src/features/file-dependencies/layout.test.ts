import assert from "node:assert/strict";
import test from "node:test";
import { layoutFiles } from "./layout.ts";

test("orders files within columns to avoid crossing independent dependencies", () => {
  const edges = [
    { from: "handler", to: "usecase a" },
    { from: "handler", to: "usecase b" },
    { from: "usecase a", to: "domain a" },
    { from: "usecase b", to: "domain b" },
  ];
  const { points, lines } = layoutFiles(
    ["handler", "usecase a", "usecase b", "domain b", "domain a"],
    edges,
  );
  const a = points.get("usecase a")!;
  const b = points.get("usecase b")!;
  const targetA = points.get("domain a")!;
  const targetB = points.get("domain b")!;
  assert.ok(a.x === b.x && targetA.x === targetB.x && a.x < targetA.x);
  assert.equal(Math.sign(a.y - b.y), Math.sign(targetA.y - targetB.y));
  assert.deepEqual(
    lines.map(({ edge }) => edge),
    edges,
  );
});

test("retains both directions of a dependency cycle", () => {
  const edges = [
    { from: "a", to: "b" },
    { from: "b", to: "a" },
  ];
  assert.deepEqual(
    layoutFiles(["a", "b"], edges).lines.map(({ edge }) => edge),
    edges,
  );
});
