import { AlertIcon, CheckIcon, CopyIcon } from "@primer/octicons-react";
import { useEffect, useState } from "react";
import type { GithubPage } from "../../github/page";
import { markdownLink } from "./markdown-link";

const feedback = {
  idle: { icon: CopyIcon, text: "" },
  copied: { icon: CheckIcon },
  failed: { icon: AlertIcon, text: "Could not copy. Try again." },
};

export function CopyMarkdownButton({
  label,
  copied,
  markdown,
}: {
  label: string;
  copied: string;
  markdown: () => string;
}) {
  const [status, setStatus] = useState<keyof typeof feedback>("idle");
  const [alignEnd, setAlignEnd] = useState(false);

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  function alignTooltip(button: HTMLButtonElement) {
    const { left, right } = button.getBoundingClientRect();
    setAlignEnd(left > window.innerWidth - right);
  }

  async function copy(button: HTMLButtonElement) {
    alignTooltip(button);
    setStatus("idle");
    try {
      await navigator.clipboard.writeText(markdown());
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  const Icon = feedback[status].icon;
  const text = status === "copied" ? copied : feedback[status].text;
  return (
    <div className="control" data-align-end={alignEnd} data-status={status}>
      <button
        type="button"
        aria-label={label}
        onFocus={(event) => alignTooltip(event.currentTarget)}
        onPointerEnter={(event) => alignTooltip(event.currentTarget)}
        onClick={(event) => void copy(event.currentTarget)}
      >
        <Icon size={16} aria-hidden="true" />
      </button>
      <span className="tooltip" aria-hidden="true">
        {text || label}
      </span>
      <span className="announcement" role="status">
        {text}
      </span>
    </div>
  );
}

export function CopyMarkdownLink({ page, title }: { page: GithubPage; title: Element }) {
  return (
    <CopyMarkdownButton
      label="Copy Markdown link"
      copied="Copied Markdown link"
      markdown={() => {
        const heading = title.textContent?.trim();
        if (!heading || !title.isConnected) throw new Error("The page title is unavailable.");
        return markdownLink(page, heading);
      }}
    />
  );
}
