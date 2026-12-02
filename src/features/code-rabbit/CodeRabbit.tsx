import { useEffect, useRef, useState } from "react";
import {
  codeRabbitCommands,
  codeRabbitConversation,
  postCodeRabbitCommand,
} from "../../github/code-rabbit";
import { fetchCodeRabbitStatus } from "../../github/code-rabbit-status";
import type { GithubPage } from "../../github/page";

export function CodeRabbit({ page, login }: { page: GithubPage; login: string }) {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; comment?: Element }>({ text: "" });
  const [status, setStatus] = useState("Checking…");

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const { comment } = feedback;
    if (!comment) return;
    // Scroll after the confirmation message and the native timeline have updated the layout.
    const frame = window.requestAnimationFrame(() => {
      if (comment.isConnected && codeRabbitConversation(page, location.pathname)) {
        comment.scrollIntoView({ block: "center" });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [feedback, page]);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refresh() {
      if (document.hidden || loading) return;
      loading = true;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]);
      try {
        const next = await fetchCodeRabbitStatus(page, signal);
        if (!controller.signal.aborted) setStatus(next);
      } catch {
        if (!controller.signal.aborted) setStatus("Status unavailable");
      } finally {
        loading = false;
      }
    }
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    void refresh();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [page]);

  async function run(action: keyof typeof codeRabbitCommands) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFeedback({ text: "Posting comment…" });
    try {
      const comment = await postCodeRabbitCommand(page, login, action, controller.signal);
      if (!controller.signal.aborted) setFeedback({ text: "Comment posted.", comment });
    } catch (error) {
      if (!controller.signal.aborted)
        setFeedback({
          text: error instanceof Error ? error.message : "Could not post the comment.",
        });
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <section className="presets" aria-label="CodeRabbit">
      <div className="heading">
        <h3>CodeRabbit</h3>
        <span role="status">{status}</span>
      </div>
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
      {feedback.text && <p role="status">{feedback.text}</p>}
    </section>
  );
}
