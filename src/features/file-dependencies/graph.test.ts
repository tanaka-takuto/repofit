import assert from "node:assert/strict";
import test from "node:test";
import { fileDependencies } from "./graph.ts";

test("follows relative imports, type imports and re-exports between changed files", () => {
  const sources = new Map([
    ["api/handler.ts", 'import { run } from "../usecase/index.js"; run();'],
    ["usecase/index.ts", 'export { run } from "./run";'],
    [
      "usecase/run.ts",
      'import type { Order } from "../domain/order"; import { save } from "../data";',
    ],
    ["domain/order.ts", "export type Order = unknown;"],
    ["data/index.ts", "export const save = () => {};"],
  ]);
  assert.deepEqual(fileDependencies(sources, new Set(sources.keys())), {
    edges: [
      { from: "api/handler.ts", to: "usecase/index.ts" },
      { from: "usecase/index.ts", to: "usecase/run.ts" },
      { from: "usecase/run.ts", to: "domain/order.ts" },
      { from: "usecase/run.ts", to: "data/index.ts" },
    ],
    unreadable: [],
  });
});

test("keeps the actual target when an unchanged file shadows a changed directory index", () => {
  const sources = new Map([
    ["handler.tsx", 'import { run } from "./usecase"; export const View = () => <div />;'],
    ["usecase/index.ts", "export const run = () => {};"],
    ["broken.ts", "export const ="],
  ]);
  assert.deepEqual(fileDependencies(sources, new Set([...sources.keys(), "usecase.ts"])), {
    edges: [],
    unreadable: ["broken.ts"],
  });
});

test("resolves extensionless imports of dotted filenames and root directory indexes", () => {
  const sources = new Map([
    ["handler.ts", 'import "./order.service"; import "./";'],
    ["order.service.ts", "export {};"],
    ["index.ts", "export {};"],
  ]);
  assert.deepEqual(fileDependencies(sources, new Set(sources.keys())).edges, [
    { from: "handler.ts", to: "order.service.ts" },
    { from: "handler.ts", to: "index.ts" },
  ]);
});
