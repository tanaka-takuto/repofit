import { useEffect, useRef, useState } from "react";
import { codeRabbitCommands, postCodeRabbitCommand } from "../../github/code-rabbit";
import type { GithubPage } from "../../github/page";

export function CodeRabbit({ page, login }: { page: GithubPage; login: string }) {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => () => request.current?.abort(), []);

  async function run(action: keyof typeof codeRabbitCommands) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage("Posting comment…");
    try {
      await postCodeRabbitCommand(page, login, action, controller.signal);
      if (!controller.signal.aborted) setMessage("Comment posted.");
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(error instanceof Error ? error.message : "Could not post the comment.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <section className="presets" aria-label="CodeRabbit">
      <h3>CodeRabbit</h3>
      <div className="preset">
        <div className="actions">
          <button
            type="button"
            title={codeRabbitCommands.review}
            disabled={busy}
            onClick={(event) => {
              if (event.nativeEvent.isTrusted) void run("review");
            }}
          >
            Review
          </button>
          <button
            type="button"
            title={codeRabbitCommands.fullReview}
            disabled={busy}
            onClick={(event) => {
              if (event.nativeEvent.isTrusted) void run("fullReview");
            }}
          >
            Full review
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
