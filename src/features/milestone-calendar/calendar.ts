export type Milestone = { id: string; number: string; title: string; due: string | null };

type MilestoneNode = {
  id?: string;
  url?: string;
  title?: string;
  dueOn?: string | null;
  closed?: boolean;
};

export function milestonePage(payload: unknown, repo: string) {
  const data = payload as {
    payload?: {
      milestonesRoute?: {
        data?: {
          repository?: {
            nameWithOwner?: string;
            milestones?: { totalCount?: number; edges?: { node?: MilestoneNode }[] };
          };
        };
      };
    };
  } | null;
  const repository = data?.payload?.milestonesRoute?.data?.repository;
  const milestones = repository?.milestones;
  if (
    repository?.nameWithOwner?.toLowerCase() !== repo.toLowerCase() ||
    !Array.isArray(milestones?.edges)
  ) {
    throw new Error("GitHub did not return this repository’s milestones.");
  }
  const items = milestones.edges.flatMap(({ node }): Milestone[] => {
    if (!node || node.closed || typeof node.id !== "string" || typeof node.title !== "string")
      return [];
    const number = node.url && milestoneNumber(node.url, repo);
    if (!number) return [];
    const due = node.dueOn?.match(/^\d{4}-\d{2}-\d{2}(?=T|$)/u)?.[0] ?? null;
    return [{ id: node.id, number, title: node.title, due }];
  });
  return { items, total: milestones.totalCount ?? milestones.edges.length };
}

export function milestoneNumber(href: string, repo: string) {
  const url = URL.parse(href, "https://github.com");
  const match = url?.pathname.match(/^\/([^/]+\/[^/]+)\/milestone\/(\d+)\/?$/u);
  return url?.origin === "https://github.com" && match?.[1]?.toLowerCase() === repo.toLowerCase()
    ? (match[2] ?? null)
    : null;
}

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function initialMonth(items: Milestone[], today: string, active?: string | null) {
  const next = items.flatMap(({ due }) => (due && due >= today ? [due] : [])).sort()[0];
  return (items.find(({ number }) => number === active)?.due ?? next ?? today).slice(0, 7);
}

export function shiftMonth(month: string, offset: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function calendarDays(month: string) {
  const start = new Date(month + "-01T00:00:00Z");
  const end = new Date(shiftMonth(month, 1) + "-01T00:00:00Z");
  end.setUTCDate(0);
  const firstWeekday = start.getUTCDay();
  const days = Math.ceil((firstWeekday + end.getUTCDate()) / 7) * 7;
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(1 - firstWeekday + index);
    return date.toISOString().slice(0, 10);
  });
}
