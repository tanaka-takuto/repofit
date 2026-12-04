import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const diffAnchor = /^diff-[a-f0-9]{64}$/u;
const placement = ["top", "left", "width", "height"] as const;
const fileControls =
  'button[aria-label="Comment on this file"], button[aria-label^="Expand all lines"], button[aria-label="Copy file name to clipboard"], button[aria-label="Viewed"], button[aria-label="Not Viewed"]';

const fileHeading = "h2, h3, h4, [role=heading]";
const fileLinks = ":is(" + fileHeading + ') a[href*="#diff-"]';
const fileBody = 'table, [role="table"], [role="grid"], button[aria-label="Expand file"]';

function isFileRegion(node: HTMLElement, id: string) {
  if (!node.querySelector(fileControls) || !node.querySelector(fileBody)) return false;
  return ![...node.querySelectorAll("[id^=diff-], " + fileLinks)].some((element) => {
    const other = element instanceof HTMLAnchorElement ? element.hash.slice(1) : element.id;
    return diffAnchor.test(other) && other !== id;
  });
}

function fileRegion(marker: HTMLElement, id: string) {
  for (
    let node: HTMLElement | null = marker;
    node && !node.matches("main, react-app, body");
    node = node.parentElement
  ) {
    if (isFileRegion(node, id)) return node;
  }
}

function findNativeDiff(href: string, previous?: HTMLElement) {
  const id = href.slice(1);
  if (!href.startsWith("#") || !diffAnchor.test(id)) return;
  const anchor = document.getElementById(id);
  if (anchor instanceof HTMLElement) {
    if (anchor.matches(".js-file[data-tagsearch-path], [data-file-manifest]")) return anchor;
    if (anchor.matches('[role="region"]') && anchor.querySelector(fileBody)) return anchor;
    const region = fileRegion(anchor, id);
    if (region) return region;
  }

  // GitHub can remove the code anchor when Viewed collapses the file.
  // Its file heading still links to the same exact diff.
  for (const link of document.querySelectorAll<HTMLAnchorElement>(`a[href$="${href}"]`)) {
    if (!link.closest(fileHeading)) continue;
    if (previous?.contains(link) && isFileRegion(previous, id)) return previous;
    const region = fileRegion(link, id);
    if (region) return region;
  }
}

export function useNativeReview(available: boolean, href: string) {
  const [target, setTarget] = useState<{ href: string; element: HTMLElement }>();
  useLayoutEffect(() => {
    if (!available) return;
    let current: HTMLElement | undefined;
    const refresh = () => {
      const element = findNativeDiff(href, current);
      current = element;
      setTarget((previous) =>
        previous?.href === href && previous.element === element
          ? previous
          : element
            ? { href, element }
            : undefined,
      );
    };
    const observer = new MutationObserver(refresh);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["id", "href", "aria-label"],
    });
    refresh();
    return () => observer.disconnect();
  }, [available, href]);
  return available && target?.href === href && target.element.isConnected
    ? target.element
    : undefined;
}

export function NativeReview({ target, fallback }: { target: HTMLElement; fallback: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failedTarget, setFailedTarget] = useState<HTMLElement>();

  useLayoutEffect(() => {
    const slot = ref.current;
    if (!slot || target.hasAttribute("popover")) {
      setFailedTarget(target);
      return;
    }
    const headers = new Set<HTMLElement>();
    const fitHeaders = () => {
      for (const control of target.querySelectorAll<HTMLElement>(fileControls)) {
        for (let node = control.parentElement; node && node !== target; node = node.parentElement) {
          if (headers.has(node)) continue;
          const { position } = getComputedStyle(node);
          if (position === "sticky" || position === "fixed") {
            node.setAttribute("data-repofit-native-header", "");
            headers.add(node);
          }
        }
      }
    };
    let frame = 0;
    const position = () => {
      frame = 0;
      const bounds = slot.getBoundingClientRect();
      const visible =
        bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight;
      for (const side of placement) {
        target.style.setProperty("--repofit-review-" + side, bounds[side] + "px");
      }
      target.toggleAttribute("data-repofit-review-outside", !visible);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(position);
    };
    const restore = () => {
      if (target.matches(":popover-open")) target.hidePopover();
      target.removeAttribute("popover");
      target.removeAttribute("data-repofit-native-review");
      target.removeAttribute("data-repofit-review-outside");
      for (const header of headers) header.removeAttribute("data-repofit-native-header");
      for (const side of placement) target.style.removeProperty("--repofit-review-" + side);
    };
    target.setAttribute("popover", "manual");
    target.setAttribute("data-repofit-native-review", "");
    position();
    try {
      const root = slot.getRootNode();
      const focused = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
      const showPopover: (this: HTMLElement, options: { source: HTMLElement }) => void =
        target.showPopover;
      showPopover.call(target, { source: slot });
      fitHeaders();
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    } catch {
      restore();
      setFailedTarget(target);
      return;
    }
    const mutations = new MutationObserver(fitHeaders);
    mutations.observe(target, { childList: true, subtree: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(slot);
    observer.observe(document.body);
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      mutations.disconnect();
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      restore();
    };
  }, [target]);

  return failedTarget === target ? fallback : <div className="native-review-slot" ref={ref} />;
}
