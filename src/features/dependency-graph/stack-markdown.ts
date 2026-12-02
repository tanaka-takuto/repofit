import { markdownLink } from "../copy-markdown-link/markdown-link.ts";
import type { DependencyGraph } from "./load-graph.ts";

export function stackMarkdown(stack: NonNullable<DependencyGraph["stack"]>) {
  const base = stack.baseBranch?.trim();
  const sections = ["**Stack merge order**"];
  if (base) {
    const runs = [...base.matchAll(/`+/gu)].map(([run]) => run.length);
    const fence = "`".repeat(Math.max(0, ...runs) + 1);
    const code = fence.length === 1 ? base : ` ${base} `;
    sections.push(`Base: ${fence}${code}${fence}`);
  }
  // GitHub provides the stack from tip to base; merge order starts at the base.
  sections.push(
    stack.entries
      .toSorted((a, b) => b.position - a.position)
      .map(({ node }, index) => {
        const page = { kind: node.kind, repository: node.repository, number: String(node.number) };
        return `[${index + 1}] ${markdownLink(page, `#${node.number} ${node.title}`)}`;
      })
      .join("\n"),
  );
  return sections.join("\n\n");
}
