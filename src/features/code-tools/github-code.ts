import { codePage } from "./code-context";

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
