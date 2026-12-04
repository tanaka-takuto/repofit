import { useLayoutEffect, useRef, useState } from "react";

const diffAnchor = /^diff-[a-f0-9]{64}$/u;
const placement = ["top", "left", "width", "height"] as const;
const fileControls =
  'button[aria-label="Comment on this file"], button[aria-label^="Expand all lines"], button[aria-label="Copy file name to clipboard"]';

function findNativeDiff(href: string) {
  const id = href.slice(1);
  if (!href.startsWith("#") || !diffAnchor.test(id)) return;
  const anchor = document.getElementById(id);
  if (!(anchor instanceof HTMLElement)) return;
  if (anchor.matches(".js-file[data-tagsearch-path], [data-file-manifest]")) return anchor;

  // The React page can put the anchor on a child within the file region.
  for (
    let node: HTMLElement | null = anchor;
    node && !node.matches("main, react-app, body");
    node = node.parentElement
  ) {
    const controls = node.querySelector(fileControls);
    if (!controls || !node.querySelector('table, [role="table"], [role="grid"]')) continue;
    const files = [...node.querySelectorAll("[id^=diff-]")].filter(({ id }) => diffAnchor.test(id));
    if (files.every((file) => file === anchor)) return node;
    break;
  }
}

export function useNativeReview(available: boolean, href: string) {
  const [target, setTarget] = useState<HTMLElement>();
  useLayoutEffect(() => {
    if (!available) return;
    const refresh = () => setTarget(findNativeDiff(href));
    const observer = new MutationObserver(refresh);
    observer.observe(document.body, { subtree: true, childList: true });
    refresh();
    return () => observer.disconnect();
  }, [available, href]);
  return available && target?.isConnected && target.contains(document.getElementById(href.slice(1)))
    ? target
    : undefined;
}

export function NativeReview({ target }: { target: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const slot = ref.current;
    if (!slot || target.hasAttribute("popover")) {
      setFailed(true);
      return;
    }
    const oldTabIndex = target.getAttribute("tabindex");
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
      if (oldTabIndex === null) target.removeAttribute("tabindex");
      else target.setAttribute("tabindex", oldTabIndex);
      for (const side of placement) target.style.removeProperty("--repofit-review-" + side);
    };
    target.setAttribute("popover", "manual");
    target.setAttribute("data-repofit-native-review", "");
    target.tabIndex = -1;
    position();
    try {
      target.showPopover();
      fitHeaders();
      target.focus({ preventScroll: true });
    } catch {
      restore();
      setFailed(true);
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

  return failed ? (
    <p className="diff-status" role="status">
      GitHub’s review controls could not be opened here.
    </p>
  ) : (
    <div className="native-review-slot" ref={ref} />
  );
}
