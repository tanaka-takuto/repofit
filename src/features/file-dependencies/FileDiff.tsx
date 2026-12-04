import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { CopyButton } from "../copy-markdown-link/CopyMarkdownLink";
import { diffPreview, type DiffRow, type FilePatch } from "./diff";
import { NativeReview, useNativeReview } from "./NativeReview";
import { highlightDiff } from "./syntax";

function DiffLines({ path, rows }: { path: string; rows: DiffRow[] }) {
  const syntax = useMemo(() => highlightDiff(rows, path), [rows, path]);

  return (
    <div className="diff-lines" role="region" aria-label="Diff lines" tabIndex={0}>
      <table aria-label="Unified diff">
        <tbody>
          {rows.map(({ kind, text, oldLine, newLine }, index) => (
            <tr className={kind} key={index}>
              <td
                className="old-line"
                aria-label={oldLine === undefined ? undefined : `Original line ${oldLine}`}
              >
                {oldLine}
              </td>
              <td
                className="new-line"
                aria-label={newLine === undefined ? undefined : `New line ${newLine}`}
              >
                {newLine}
              </td>
              <td className="line-text">
                <code>
                  {syntax.has(index) ? (
                    <>
                      {text[0]}
                      {syntax.get(index)?.map(({ text: value, classes }, segment) =>
                        classes.length ? (
                          <span key={segment} className={classes.join(" ")}>
                            {value}
                          </span>
                        ) : (
                          value
                        ),
                      )}
                    </>
                  ) : (
                    text
                  )}
                </code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FileDiff({
  file,
  related,
  onSelect,
  sectionRef,
  onBack,
}: {
  file: FilePatch & { path: string; href: string };
  related: { label: string; paths: string[] }[];
  onSelect: (path: string) => void;
  sectionRef: RefObject<HTMLElement | null>;
  onBack: () => void;
}) {
  const [reviewPath, setReviewPath] = useState<string>();
  const reviewing = reviewPath === file.path;
  const target = useNativeReview(reviewing, file.href);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  useLayoutEffect(() => {
    setReviewPath(undefined);
    if (!focusHeading.current) return;
    focusHeading.current = false;
    heading.current?.focus({ preventScroll: true });
  }, [file.path]);

  const preview = useMemo(() => diffPreview(file), [file]);
  return (
    <section
      id="file-diff"
      className="file-diff"
      aria-labelledby="diff-file-path"
      ref={sectionRef}
      tabIndex={-1}
    >
      <header className="diff-header">
        <div className="diff-heading">
          <div className="diff-title">
            <h3 id="diff-file-path" ref={heading} tabIndex={-1}>
              {file.path}
            </h3>
            <CopyButton
              key={file.path}
              label="Copy file path"
              copied="Copied file path"
              getText={() => file.path}
            />
          </div>
          <div className="diff-actions">
            <button
              className="panel-action"
              type="button"
              onClick={() => {
                setReviewPath(undefined);
                onBack();
              }}
            >
              Back to graph
            </button>
            <button
              className="panel-action"
              type="button"
              onClick={() => setReviewPath(reviewing ? undefined : file.path)}
            >
              {reviewing ? "Back to diff preview" : "Review inline"}
            </button>
            {(!reviewing || !target) && <a href={file.href}>Open GitHub diff</a>}
          </div>
        </div>
        {related.map(({ label, paths }) =>
          paths.length ? (
            <div className="related-files" key={label}>
              <span>{label}</span>
              {paths.map((path) => (
                <button
                  key={path}
                  type="button"
                  title={path}
                  aria-label={`${label}: ${path}`}
                  onClick={() => {
                    focusHeading.current = true;
                    onSelect(path);
                  }}
                >
                  {path.slice(path.lastIndexOf("/") + 1)}
                </button>
              ))}
            </div>
          ) : null,
        )}
      </header>
      {reviewing ? (
        target ? (
          <NativeReview key={file.path} target={target} />
        ) : (
          <p className="diff-status" role="status">
            GitHub’s file diff is unavailable here. Open the GitHub diff to review this file.
          </p>
        )
      ) : (
        <>
          {preview.kind === "empty" && <p className="diff-status">No changed lines.</p>}
          {preview.kind === "unavailable" && (
            <p className="diff-status">GitHub did not provide the diff preview.</p>
          )}
          {preview.kind === "partial" && <p className="diff-status">Partial diff from GitHub.</p>}
          {preview.rows.length > 0 && (
            <DiffLines key={file.path} path={file.path} rows={preview.rows} />
          )}
        </>
      )}
    </section>
  );
}
