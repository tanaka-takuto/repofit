import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCommentMarkdown } from "./comments.ts";

const pr = "https://github.com/example/widgets/pull/7";
const native = pr + "/page_data/";
const signal = new AbortController().signal;

function sampleReader() {
  const calls: string[] = [];
  const read = async (url: URL) => {
    const address = url.href;
    calls.push(address);
    if (address === native + "conversation_comments") {
      return Response.json(
        {
          items: [
            { type: "issue", id: 1, body: "Ordinary **Markdown**", url: pr + "#issuecomment-1" },
          ],
        },
        { headers: { Link: `<${native}conversation_comments?after=one>; rel="next"` } },
      );
    }
    if (address === native + "conversation_comments?after=one") {
      return Response.json({
        items: [
          {
            type: "review_summary",
            id: 2,
            body: "Review summary",
            url: pr + "#pullrequestreview-2",
          },
        ],
      });
    }
    if (address === native + "threads") {
      return Response.json({
        threads: [4, 5].map((id) => ({
          id: String(id),
          isResolved: id === 5,
          commentsData: {
            comments: [
              {
                url: pr + "#discussion_r" + id,
                body: id === 5 ? "Resolved text" : "Unresolved text",
              },
              ...(id === 4 ? [{ url: pr + "#discussion_r6", body: "Reply text" }] : []),
            ],
          },
        })),
      });
    }
    if (url.pathname.endsWith("/thread_preview_positioning")) {
      return Response.json({
        threads: {
          4: {
            path: "src/app.ts",
            startLine: 10,
            endLine: 11,
            endDiffSide: "RIGHT",
            diffLines: [
              { text: "+first()", right: 10 },
              { text: "-old()", left: 10, right: 10 },
              { text: "+second()", right: 11 },
            ],
          },
        },
      });
    }
    throw new Error("Unexpected request " + address);
  };
  return { read, calls };
}

test("all includes paginated conversation comments, review summaries, and review threads", async () => {
  const { read } = sampleReader();
  const markdown = await loadCommentMarkdown(pr, "all", signal, read);
  for (const text of ["Ordinary **Markdown**", "Review summary", "Resolved text", "Reply text"]) {
    assert.ok(markdown.includes(text));
  }
  assert.ok(markdown.includes(pr + "#discussion_r4"));
  assert.ok(markdown.includes("src/app.ts:10–11"));
  assert.ok(markdown.includes("+second()"));
  assert.doesNotMatch(markdown, /-old\(\)/u);
});

test("unresolved includes replies and uses GitHub resolution state", async () => {
  const { read, calls } = sampleReader();
  const markdown = await loadCommentMarkdown(pr, "unresolved", signal, read);
  assert.ok(markdown.includes("Unresolved text") && markdown.includes("Reply text"));
  assert.doesNotMatch(markdown, /Ordinary|Review summary|Resolved text/);
  assert.ok(!calls.some((url) => url.includes("conversation_comments")));
});

test("a single comment is located by its exact permalink and retains the thread context", async () => {
  const { read } = sampleReader();
  const markdown = await loadCommentMarkdown(pr, "discussion_r6", signal, read);
  assert.ok(markdown.includes("Reply text") && markdown.includes("src/app.ts:10–11"));
  assert.doesNotMatch(markdown, /Unresolved text|Resolved text/);
});
