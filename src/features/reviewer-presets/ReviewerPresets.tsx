import { useEffect, useRef, useState } from "react";
import { storage } from "wxt/utils/storage";
import type { GithubPage } from "../../github/page";
import { fetchReviewers, requestReviewers, type Reviewer } from "../../github/reviewers";
import { newPreset, type Preset } from "./presets";

type SavedPreset = Preset & { id: string };
type Editor = { id: string; name: string; reviewers: string[] };

export function ReviewerPresets({ page, login }: { page: GithubPage; login: string }) {
  const key = `local:reviewerPresets:${login}:${page.repository.toLowerCase()}` as const;
  const [savedPresets, setPresets] = useState<SavedPreset[] | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<Reviewer[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const presets = savedPresets ?? [];

  useEffect(() => {
    let active = true;
    const unsubscribe = storage.watch<SavedPreset[]>(key, (value) => setPresets(value ?? []));
    void storage
      .getItem<SavedPreset[]>(key)
      .then((value) => {
        if (active) setPresets(value ?? []);
      })
      .catch(() => {
        if (active) {
          setPresets([]);
          setMessage("Could not load saved presets.");
        }
      });
    return () => {
      active = false;
      unsubscribe();
      pending.current?.abort();
    };
  }, [key]);

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      await action(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function openEditor(preset?: SavedPreset) {
    setQuery("");
    setCandidates(null);
    setEditor(preset ?? { id: crypto.randomUUID(), name: "", reviewers: [] });
    void run(async (signal) => {
      const reviewers = await fetchReviewers(page, signal);
      if (!signal.aborted) setCandidates(reviewers);
    });
  }

  async function write(update: (items: SavedPreset[]) => SavedPreset[]) {
    await navigator.locks.request(`repofit:${key}`, async () => {
      const current = (await storage.getItem<SavedPreset[]>(key)) ?? [];
      await storage.setItem(key, update(current));
    });
  }

  const formatted = editor && newPreset(editor.name, editor.reviewers);
  const normalizedQuery = query.trim().toLowerCase();
  const visible = candidates?.filter(
    ({ login: user, name }) =>
      user.toLowerCase().includes(normalizedQuery) || name.toLowerCase().includes(normalizedQuery),
  );

  return (
    <section className="presets" aria-label="Reviewer presets">
      <div className="heading">
        <h3>Reviewer presets</h3>
        {!editor && (
          <button type="button" disabled={busy} onClick={() => openEditor()}>
            Add preset
          </button>
        )}
      </div>
      {!editor && (
        <div className="saved-presets">
          {message ? (
            <p role="status">{message}</p>
          ) : savedPresets === null ? (
            <p role="status">Loading presets…</p>
          ) : !presets.length ? (
            <p>No saved presets.</p>
          ) : null}
          {presets.map((preset) => (
            <div className="preset" key={preset.id}>
              <div className="summary">
                <strong>{preset.name}</strong>
                <div className="reviewer-avatars">
                  {preset.reviewers.map((user) => (
                    <span
                      className="reviewer-avatar"
                      key={user}
                      role="img"
                      aria-label={`@${user}`}
                      title={`@${user}`}
                    >
                      {user.slice(0, 1).toUpperCase()}
                      <img
                        src={`https://github.com/${encodeURIComponent(user)}.png?size=48`}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={(event) => {
                          event.currentTarget.hidden = true;
                        }}
                      />
                    </span>
                  ))}
                </div>
              </div>
              <div className="actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openEditor(preset)}
                  aria-label={`Edit ${preset.name}`}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={(event) => {
                    if (!event.nativeEvent.isTrusted) return;
                    void run(async (signal) => {
                      const count = await requestReviewers(page, login, preset.reviewers, signal);
                      if (!signal.aborted)
                        setMessage(
                          count
                            ? `GitHub selected ${count} new reviewer(s). See Reviewers for the current status.`
                            : "These reviewers are already selected.",
                        );
                    });
                  }}
                >
                  Request reviews
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {editor && (
        <form
          onKeyDown={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            if (!formatted || busy) return;
            void run(async (signal) => {
              await write((items) => [
                ...items.filter(({ id }) => id !== editor.id),
                { ...formatted, id: editor.id },
              ]);
              if (!signal.aborted) setEditor(null);
            });
          }}
        >
          <label>
            Preset name
            <input
              required
              maxLength={60}
              value={editor.name}
              onChange={(event) => setEditor({ ...editor, name: event.target.value })}
            />
          </label>
          <label>
            Filter reviewers
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <small>
            {editor.reviewers.length} selected
            {editor.reviewers.length > 0 && ` · ${editor.reviewers.join(", ")}`}
          </small>
          <div className="candidates">
            {message && <p role="status">{message}</p>}
            {busy && !candidates && <p role="status">Loading reviewers…</p>}
            {visible?.length === 0 && <p>No matching reviewers.</p>}
            {visible?.map(({ login: user, name }) => (
              <label className="candidate" key={user}>
                <input
                  type="checkbox"
                  checked={editor.reviewers.includes(user)}
                  onChange={(event) =>
                    setEditor({
                      ...editor,
                      reviewers: event.target.checked
                        ? [...editor.reviewers, user]
                        : editor.reviewers.filter((item) => item !== user),
                    })
                  }
                />
                <span>
                  @{user}
                  {name && name.toLowerCase() !== user.toLowerCase() && <small>{name}</small>}
                </span>
              </label>
            ))}
          </div>
          <div className="actions">
            {presets.some(({ id }) => id === editor.id) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void run(async (signal) => {
                    await write((items) => items.filter(({ id }) => id !== editor.id));
                    if (!signal.aborted) setEditor(null);
                  });
                }}
              >
                Delete
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => setEditor(null)}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={!formatted || busy}>
              Save preset
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
