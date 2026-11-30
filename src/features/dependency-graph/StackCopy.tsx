import { useSyncExternalStore } from "react";
import { CopyMarkdownButton } from "../copy-markdown-link/CopyMarkdownLink";
import type { createGraphSession } from "./session";
import { stackMarkdown } from "./stack-markdown";

export function StackCopy({ session }: { session: ReturnType<typeof createGraphSession> }) {
  const stack = useSyncExternalStore(session.subscribe, () => session.getSnapshot().graph?.stack);
  if (!stack?.complete) return null;
  return (
    <CopyMarkdownButton
      label="Copy stack as Markdown"
      copied="Copied stack as Markdown"
      markdown={() => stackMarkdown(stack)}
    />
  );
}
