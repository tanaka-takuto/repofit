import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { diffPreview, type DiffRow, type FilePatch } from "./diff";
import { ScrollControls, useScrollControls } from "./scroll";
import { highlightDiff } from "./syntax";

function DiffLines({ path, rows }: { path: string; rows: DiffRow[] }) {
  const syntax = useMemo(() => highlightDiff(rows, path), [rows, path]);
  const { ref, ...scroll } = useScrollControls("vertical");

  return (
    <>
      {(scroll.previous || scroll.next) && (
        <div className="diff-toolbar">
          <span>Scroll diff</span>
          <ScrollControls axis="vertical" viewportId="diff-line-viewport" {...scroll} />
        </div>
      )}
      <div
        id="diff-line-viewport"
        className="diff-lines"
        role="region"
        aria-label="Diff lines"
        ref={ref}
        tabIndex={0}
      >
        <table aria-label="Unified diff">
          <thead>
            <tr>
              <th scope="col" className="old-line">
                Old
              </th>
              <th scope="col" className="new-line">
                New
              </th>
              <th scope="col">Code</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ kind, text, oldLine, newLine }, index) => (
              <tr className={kind} key={index}>
                <td className="old-line">{oldLine}</td>
                <td className="new-line">{newLine}</td>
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
    </>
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
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  useLayoutEffect(() => {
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
          <h3 id="diff-file-path" ref={heading} tabIndex={-1}>
            {file.path}
          </h3>
          <div className="diff-actions">
            <button className="panel-action" type="button" onClick={onBack}>
              Back to graph
            </button>
            <a href={file.href}>Open GitHub diff</a>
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
      {preview.kind === "empty" && <p className="diff-status">No changed lines.</p>}
      {preview.kind === "unavailable" && (
        <p className="diff-status">GitHub did not provide the diff preview.</p>
      )}
      {preview.kind === "partial" && <p className="diff-status">Partial diff from GitHub.</p>}
      {preview.rows.length > 0 && (
        <DiffLines key={file.path} path={file.path} rows={preview.rows} />
      )}
    </section>
  );
}
