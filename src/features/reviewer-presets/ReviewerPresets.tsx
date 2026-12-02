import { useEffect, useRef, useState } from "react";
import { storage } from "wxt/utils/storage";
import type { GithubPage } from "../../github/page";
import { fetchReviewers, requestReviewers, type Reviewer } from "../../github/reviewers";
import { newPreset, type Preset } from "./presets";

type SavedPreset = Preset & { id: string };
type Editor = { id: string; name: string; reviewers: string[] };
type SearchResult = { term: string } & ({ candidates: Reviewer[] } | { error: string });

export function ReviewerPresets({ page, login }: { page: GithubPage; login: string }) {
  const key = `local:reviewerPresets:${login}:${page.repository.toLowerCase()}` as const;
  const [savedPresets, setPresets] = useState<SavedPreset[] | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [hasOpenedEditor, setHasOpenedEditor] = useState(false);
  const [query, setQuery] = useState("");
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const presets = savedPresets ?? [];
  const editing = editor !== null;
  const term = query.trim();
  const currentSearch = searchResult?.term === term ? searchResult : null;
  const visible = currentSearch && "candidates" in currentSearch ? currentSearch.candidates : null;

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

  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(
      async () => {
        try {
          const candidates = await fetchReviewers(page, signal, term);
          if (!signal.aborted) setSearchResult({ term, candidates });
        } catch {
          if (!signal.aborted)
            setSearchResult({ term, error: "Could not load reviewers from GitHub." });
        }
      },
      term ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [editing, page, term]);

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
    setSearchResult(null);
    setMessage("");
    setHasOpenedEditor(true);
    setEditor(preset ?? { id: crypto.randomUUID(), name: "", reviewers: [] });
  }

  async function write(update: (items: SavedPreset[]) => SavedPreset[]) {
    await navigator.locks.request(`repofit:${key}`, async () => {
      const current = (await storage.getItem<SavedPreset[]>(key)) ?? [];
      await storage.setItem(key, update(current));
    });
  }

  const formatted = editor && newPreset(editor.name, editor.reviewers);

  return (
    <section
      className="presets"
      aria-label="Reviewer presets"
      data-editor-opened={hasOpenedEditor || undefined}
    >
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
            Search reviewers
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <small>
            {editor.reviewers.length} selected
            {editor.reviewers.length > 0 && ` · ${editor.reviewers.join(", ")}`}
          </small>
          <div className="candidates">
            {message && <p role="status">{message}</p>}
            {!currentSearch && (
              <p role="status">{term ? "Searching GitHub…" : "Loading reviewers…"}</p>
            )}
            {currentSearch && "error" in currentSearch && (
              <p role="status">{currentSearch.error}</p>
            )}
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
