import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchReviewers } from "./reviewers.ts";

const page = { kind: "pull", repository: "example/large-repo", number: "42" } as const;

test("finds an eligible user outside the initial reviewer suggestions", async (context) => {
  const urls: URL[] = [];
  const signal = new AbortController().signal;
  context.mock.method(globalThis, "fetch", async (input: string, options: RequestInit) => {
    const url = new URL(input, "https://github.com");
    urls.push(url);
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, "same-origin");
    const users = url.searchParams.has("q")
      ? [{ reviewerType: "User", displayLogin: "outside-first-page", name: "Taylor Green" }]
      : Array.from({ length: 30 }, (_, index) => ({
          reviewerType: "User",
          displayLogin: `suggestion-${index}`,
        }));
    return Response.json({
      availableReviewers: [...users, { reviewerType: "Team", displayLogin: "team" }],
    });
  });

  assert.equal((await fetchReviewers(page, signal)).length, 30);
  const result = await fetchReviewers(page, signal, "  @outside-first-page  ");
  assert.deepEqual(result, [{ login: "outside-first-page", name: "Taylor Green" }]);
  assert.deepEqual(
    urls.map((url) => url.pathname),
    Array(2).fill("/example/large-repo/pull/42/page_data/reviewers"),
  );
  assert.deepEqual(
    urls.map((url) => url.searchParams.get("q")),
    [null, "outside-first-page"],
  );
});
