import { codePage, lineRange, type LineRange } from "./code-context";

export function readCodePage(root: ParentNode, pathname: string) {
  const app = root.querySelector('react-app[app-name="code-view"]');
  if (!app) return null;
  for (const script of app.querySelectorAll('script[data-target="react-app.embeddedData"]')) {
    try {
      const page = codePage(pathname, JSON.parse(script.textContent ?? "{}")?.payload);
      if (page) return page;
    } catch {
      continue;
    }
  }
  return null;
}

export async function loadCodePage(pathname: string, signal: AbortSignal) {
  const response = await fetch(pathname, {
    headers: { Accept: "text/html" },
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  if (!response.ok) return null;
  const template = document.createElement("template");
  template.innerHTML = await response.text();
  return readCodePage(template.content, pathname);
}

function codeLine(node: Node | null) {
  const element = node instanceof Element ? node : node?.parentElement;
  const cell = element?.closest<HTMLElement>(
    '#repos-split-pane-content :is([data-testid="code-cell"][data-line-number], .react-file-line[id^="LC"])',
  );
  const number = Number(cell?.dataset.lineNumber ?? cell?.id.slice(2));
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function selectedCodeLines(): LineRange | undefined {
  const source = document.activeElement;
  if (
    source instanceof HTMLTextAreaElement &&
    source.matches("#repos-split-pane-content #read-only-cursor-text-area") &&
    source.selectionStart < source.selectionEnd
  ) {
    return {
      start: source.value.slice(0, source.selectionStart).split("\n").length,
      end: source.value.slice(0, source.selectionEnd - 1).split("\n").length,
    };
  }
  const selection = document.getSelection();
  if (selection && !selection.isCollapsed) {
    const start = codeLine(selection.anchorNode);
    const end = codeLine(selection.focusNode);
    if (start !== null && end !== null) {
      return { start: Math.min(start, end), end: Math.max(start, end) };
    }
  }
  return lineRange(location.hash);
}
