import { useLayoutEffect, useRef } from "react";
import { diffPreview, type FilePatch } from "./diff";

export function FileDiff({
  file,
  related,
  onSelect,
}: {
  file: FilePatch & { path: string; href: string };
  related: { label: string; paths: string[] }[];
  onSelect: (path: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  useLayoutEffect(() => {
    if (!focusHeading.current) return;
    focusHeading.current = false;
    heading.current?.focus({ preventScroll: true });
  }, [file.path]);

  const preview = diffPreview(file);
  return (
    <section id="file-diff" className="file-diff" aria-labelledby="diff-file-path">
      <header className="diff-header">
        <div className="diff-heading">
          <h3 id="diff-file-path" ref={heading} tabIndex={-1}>
            {file.path}
          </h3>
          <a href={file.href}>Open GitHub diff</a>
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
        <pre key={file.path} className="diff-lines" tabIndex={0} aria-label="Unified diff">
          {preview.rows.map(({ kind, text }, index) => (
            <code className={kind} key={index}>
              {text}
              {"\n"}
            </code>
          ))}
        </pre>
      )}
    </section>
  );
}
