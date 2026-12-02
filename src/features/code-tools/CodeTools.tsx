import {
  CheckIcon,
  CopyIcon,
  FileIcon,
  FileDirectoryIcon,
  PencilIcon,
  PinIcon,
  XIcon,
} from "@primer/octicons-react";
import { useEffect, useId, useRef, useState } from "react";
import { storage } from "wxt/utils/storage";
import { codeContext, pinHref, validPath, type PinnedPath } from "./code-context";
import { loadCodePage, readCodePage, selectedCodeLines } from "./github-code";

function isPin(value: unknown): value is PinnedPath {
  const pin = value as Partial<PinnedPath> | null;
  return (
    (pin?.kind === "blob" || pin?.kind === "tree") &&
    typeof pin.path === "string" &&
    validPath(pin.path)
  );
}

function readPins(value: unknown) {
  return Array.isArray(value) ? value.filter(isPin) : [];
}

function samePin(left: PinnedPath, right: PinnedPath) {
  return left.kind === right.kind && left.path === right.path;
}

export function CodeTools({
  pathname,
  repository,
  login,
  isFile,
}: {
  pathname: string;
  repository: string;
  login: string;
  isFile: boolean;
}) {
  const key = `local:pinned-paths:${login || "anonymous"}:${repository.toLowerCase()}` as const;
  const [page, setPage] = useState(() => readCodePage(document, pathname));
  const [pageFailure, setPageFailure] = useState(false);
  const [pins, setPins] = useState<PinnedPath[] | null>(null);
  const [storageFailure, setStorageFailure] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "pin" | "copy" | "copied";
    text: string;
  } | null>(null);
  const [editor, setEditor] = useState<{ pin: PinnedPath; open: boolean } | null>(null);
  const [description, setDescription] = useState("");
  const [pinError, setPinError] = useState("");
  const pinMenuId = useId();
  const descriptionField = useRef<HTMLTextAreaElement>(null);
  const pinMenu = useRef<HTMLDivElement>(null);
  const writing = useRef(false);

  useEffect(() => {
    if (page) return;
    const controller = new AbortController();
    void loadCodePage(pathname, controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        if (next) setPage(next);
        else setPageFailure(true);
      },
      () => {
        if (!controller.signal.aborted) setPageFailure(true);
      },
    );
    return () => controller.abort();
  }, [page, pathname]);

  useEffect(() => {
    let current = true;
    let changed = false;
    const unsubscribe = storage.watch<PinnedPath[]>(key, (value) => {
      changed = true;
      setPins(readPins(value));
      setStorageFailure(false);
    });
    void storage.getItem<PinnedPath[]>(key).then(
      (value) => {
        if (current && !changed) setPins(readPins(value));
      },
      () => {
        if (current && !changed) setStorageFailure(true);
      },
    );
    return () => {
      current = false;
      unsubscribe();
    };
  }, [key]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 3000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (editor?.open) descriptionField.current?.focus();
  }, [editor]);

  async function updatePins(change: (current: PinnedPath[]) => PinnedPath[]) {
    if (writing.current) return null;
    writing.current = true;
    setSaving(true);
    setPinError("");
    try {
      return await navigator.locks.request(`repofit:${key}`, async () => {
        const current = readPins(await storage.getItem<PinnedPath[]>(key));
        const next = change(current);
        await storage.setItem(key, next);
        setPins(next);
        return next;
      });
    } catch {
      if (pinMenu.current?.matches(":popover-open")) setPinError("Could not save pinned paths.");
      else setFeedback({ type: "pin", text: "Could not save pinned paths." });
      return null;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  function editDescription(pin: PinnedPath) {
    setEditor({ pin, open: true });
    setDescription(pin.description ?? "");
  }

  function closeEditor() {
    setEditor((current) => (current?.open ? { ...current, open: false } : current));
  }

  function removePin(pin: PinnedPath) {
    return updatePins((current) => current.filter((item) => !samePin(item, pin)));
  }

  async function pinPath({ kind, path }: PinnedPath) {
    const pin = { kind, path };
    const updated = await updatePins((current) =>
      current.some((item) => samePin(item, pin)) ? current : [...current, pin],
    );
    const savedPin = updated?.find((item) => samePin(item, pin));
    if (savedPin && pinMenu.current) {
      if (!pinMenu.current.matches(":popover-open")) pinMenu.current.showPopover();
      editDescription(savedPin);
    }
  }

  async function saveDescription(pin: PinnedPath) {
    const text = description.trim();
    const updated = await updatePins((current) =>
      current.map((item) =>
        samePin(item, pin) ? { ...item, description: text || undefined } : item,
      ),
    );
    if (updated) closeEditor();
  }

  async function copy() {
    const lines = selectedCodeLines();
    const message = codeContext(page, lines);
    setFeedback(null);
    if (!message) {
      setFeedback({ type: "copy", text: "The selected source lines are unavailable." });
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
      setFeedback({ type: "copied", text: "Copied code context." });
    } catch {
      setFeedback({ type: "copy", text: "Could not copy code context. Try again." });
    }
  }

  const pinned = page ? (pins?.some((item) => samePin(item, page)) ?? false) : false;
  const unavailable = pageFailure ? "GitHub did not return the current reference." : "";
  return (
    <div className="toolbar" aria-label="Repository code tools">
      <button type="button" className="pin-trigger" popoverTarget={pinMenuId}>
        <PinIcon size={14} aria-hidden="true" /> Pinned paths
      </button>
      <div
        ref={pinMenu}
        id={pinMenuId}
        className="pin-menu"
        popover="auto"
        role="region"
        aria-label="Pinned paths"
        onBeforeToggle={(event) => {
          if (event.newState === "open") {
            setEditor(null);
            setPinError("");
          }
        }}
      >
        {pinError && <p role="alert">{pinError}</p>}
        {storageFailure || unavailable ? (
          <p role="status">{unavailable || "Could not load pinned paths."}</p>
        ) : !pins || !page ? (
          <p role="status">Loading pinned paths…</p>
        ) : pins.length ? (
          <ul>
            {pins.map((pin) => {
              const Icon = pin.kind === "tree" ? FileDirectoryIcon : FileIcon;
              const hasEditor = editor !== null && samePin(editor.pin, pin);
              const isEditing = hasEditor && editor.open;
              return (
                <li key={`${pin.kind}:${pin.path}`}>
                  <div className="pin-info">
                    <a href={pinHref(page.repository, page.ref, pin)} title={pin.path}>
                      <Icon size={16} aria-hidden="true" />
                      <span>{pin.path}</span>
                    </a>
                    {pin.description && (
                      <div
                        className="pin-disclosure"
                        data-open={!isEditing || undefined}
                        data-animate={hasEditor || undefined}
                        inert={isEditing}
                      >
                        <p className="pin-description">{pin.description}</p>
                      </div>
                    )}
                  </div>
                  <div className="pin-actions">
                    <button
                      type="button"
                      aria-label={`${pin.description ? "Edit" : "Add"} description for ${pin.path}`}
                      title={pin.description ? "Edit description" : "Add description"}
                      disabled={saving}
                      onClick={() => editDescription(pin)}
                    >
                      <PencilIcon size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Unpin ${pin.path}`}
                      title="Unpin"
                      disabled={saving}
                      onClick={() => void removePin(pin)}
                    >
                      <XIcon size={14} aria-hidden="true" />
                    </button>
                  </div>
                  {hasEditor && (
                    <div
                      className="pin-disclosure pin-editor-panel"
                      data-open={isEditing || undefined}
                      data-animate=""
                      inert={!isEditing}
                    >
                      <form
                        className="pin-editor"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void saveDescription(pin);
                        }}
                      >
                        <label>
                          Description
                          <textarea
                            ref={descriptionField}
                            rows={2}
                            value={description}
                            onChange={(event) => setDescription(event.currentTarget.value)}
                            onKeyDown={(event) => {
                              if (event.key !== "Escape") event.stopPropagation();
                            }}
                          />
                        </label>
                        <div>
                          <button type="button" disabled={saving} onClick={closeEditor}>
                            Cancel
                          </button>
                          <button type="submit" disabled={saving}>
                            Save description
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p>Open a file or folder and choose Pin path.</p>
        )}
      </div>
      {((page && page.path) || isFile) && (
        <button
          type="button"
          aria-pressed={pinned}
          disabled={!page || !pins || saving}
          onClick={() => {
            if (page) void (pinned ? removePin(page) : pinPath(page));
          }}
        >
          <PinIcon size={14} aria-hidden="true" /> Pin path
        </button>
      )}
      {isFile && (
        <div className="copy-control">
          <button
            type="button"
            disabled={!page}
            onMouseDown={(event) => {
              if (selectedCodeLines()) event.preventDefault();
            }}
            onClick={() => void copy()}
          >
            {feedback?.type === "copied" ? (
              <CheckIcon size={14} aria-hidden="true" />
            ) : (
              <CopyIcon size={14} aria-hidden="true" />
            )}
            Copy code context
          </button>
          <span className="feedback" role="status">
            {feedback?.type !== "pin" ? feedback?.text : ""}
          </span>
        </div>
      )}
      <span className="feedback" role="status">
        {feedback?.type === "pin" ? feedback.text : unavailable}
      </span>
    </div>
  );
}
