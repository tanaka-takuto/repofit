import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarDays, initialMonth, milestonePage } from "./calendar.ts";

const repo = "acme/widgets";
const site = "https://github.com/" + repo + "/milestone/";
const row = (id: number, title: string, dueOn: string | null, closed = false) => ({
  node: { id: "node" + id, url: site + id, title, dueOn, closed },
});

test("reads the GitHub calendar date without shifting midnight UTC into the previous day", () => {
  const data = {
    payload: {
      milestonesRoute: {
        data: {
          repository: {
            nameWithOwner: repo,
            milestones: {
              edges: [
                row(1, "Release", "2026-12-07T00:00:00Z"),
                row(2, "Another release", "2026-12-07T00:00:00Z"),
                row(3, "Backlog", null),
                row(4, "Closed release", "2026-12-02T00:00:00Z", true),
              ],
              totalCount: 4,
            },
          },
        },
      },
    },
  };
  const page = milestonePage(data, repo);
  assert.equal(page.total, 4);
  assert.deepEqual(
    page.items.map((m) => [m.id, m.due]),
    [
      ["node1", "2026-12-07"],
      ["node2", "2026-12-07"],
      ["node3", null],
    ],
  );
  assert.throws(() => milestonePage(data, "acme/other"));
});

test("keeps month boundaries and prefers the assigned milestone or the next due date", () => {
  const items = [
    { id: "a", number: "1", title: "Old", due: "2026-09-30" as const },
    { id: "b", number: "2", title: "Next", due: "2027-01-04" as const },
  ];
  assert.equal(initialMonth(items, "2026-11-29", "1"), "2026-09");
  assert.equal(initialMonth(items, "2026-11-29"), "2027-01");
  assert.equal(initialMonth(items.slice(0, 1), "2026-11-29"), "2026-11");
  assert.equal(calendarDays("2028-02").filter((day) => day?.startsWith("2028-02")).length, 29);
  assert.ok(calendarDays("2028-02").includes("2028-02-29"));
});

test("fills the end of November 2026 with December dates through Saturday", () => {
  assert.deepEqual(calendarDays("2026-11").slice(-7), [
    "2026-11-29",
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
  ]);
  assert.deepEqual(calendarDays("2026-12").slice(0, 3), ["2026-11-29", "2026-11-30", "2026-12-01"]);
  assert.equal(calendarDays("2026-11").length % 7, 0);
});
